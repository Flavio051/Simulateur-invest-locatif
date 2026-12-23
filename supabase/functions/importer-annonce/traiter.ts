// Le déroulé d'une demande, sans dépendre de Supabase ni du modèle : tout passe par « Services », remplacé dans les tests.
import { type Entree as Porte, estTesteur, passer } from "../_shared/porte.ts";
import { verifier } from "../_shared/annonce.ts";
import { sansCoordonnees } from "../_shared/coordonnees.ts";
import type { AnnonceCatalogue } from "../_shared/catalogue.ts";
import { type Conso, Illisible, nonServi, type Sortie, TropLong } from "../_shared/ia.ts";
import type { Entree } from "./modele.ts";

export interface Reservation { ok: boolean; id?: string; reste?: number; motif?: string }
export interface Services extends Porte {
  testeurs: string[];
  reserver(user: string, perso?: boolean): Promise<Reservation>;
  terminer(id: string, statut: "ok" | "echec", s?: Conso): Promise<void>;
  annuler(id: string): Promise<void>; // appel que le fournisseur n'a pas servi : il ne compte pour personne
  testSeul: boolean; // conditions du fournisseur : comptes de test seulement
  perso?(user: string): Promise<((e: Entree) => Promise<Sortie>) | null>; // l'IA de la personne, si elle a enregistré sa clé
  extraire: ((e: Entree) => Promise<Sortie>) | null; // null tant que la clé de l'IA n'est pas posée
  lireLien: ((lien: string) => Promise<AnnonceCatalogue | null>) | null;
}

const TAILLE_MAX = 9_000_000, TEXTE_MAX = 30000, PHOTOS_MAX = 6;
const TYPES = ["image/jpeg", "image/png", "image/webp"];
const B64 = /^[A-Za-z0-9+/]+={0,2}$/;

export async function traiter(req: Request, s: Services): Promise<Response> {
  const p = await passer(req, s, TAILLE_MAX, "Fichiers trop lourds : envoie moins de photos ou un PDF plus léger.");
  if (p instanceof Response) return p;
  const { user, corps: d, rep, err } = p, lireLien = s.lireLien && estTesteur(user, s.testeurs) ? s.lireLien : null;
  let perso: Services["extraire"] = null;
  try { perso = await s.perso?.(user.id) ?? null; } catch (e) { console.error("import", e instanceof Error ? e.message : "erreur"); return err(503, "base", "Le service ne répond pas. Réessaie dans un instant. Le copier-coller classique reste disponible."); }
  const extraire = perso ?? s.extraire;
  if (!extraire) return err(503, "ia", "L'import avec l'IA n'est pas encore activé. Le copier-coller classique reste disponible.");
  if (!perso && s.testSeul && !estTesteur(user, s.testeurs)) return err(403, "test", "L'import avec l'IA est en phase de test, réservé à quelques comptes. Le copier-coller classique reste disponible.");

  let texte = typeof d.texte === "string" ? d.texte.trim().slice(0, TEXTE_MAX) : "";
  const photos = (Array.isArray(d.photos) ? d.photos : []).slice(0, PHOTOS_MAX);
  // deno-lint-ignore no-explicit-any
  if (photos.some((p: any) => !p || !TYPES.includes(p.type) || typeof p.data !== "string" || !B64.test(p.data))) return err(400, "photo", "Une photo n'a pas pu être lue.");
  const pdf = typeof d.pdf === "string" && d.pdf ? d.pdf : null;
  if (pdf && (!B64.test(pdf) || !pdf.startsWith("JVBER"))) return err(400, "pdf", "Ce fichier n'est pas un PDF lisible.");
  const url = typeof d.url === "string" && /^https?:\/\/[^\s]+$/.test(d.url) ? d.url.slice(0, 600) : "";
  if (!texte && !photos.length && !pdf && !(url && lireLien)) {
    return url ? err(422, "lien", "Ce lien ne peut pas être lu directement. Ouvre l'annonce, copie toute la page et colle son texte ici.") : err(400, "vide", "Colle le texte de l'annonce, ou ajoute un PDF ou des photos.");
  }

  const res = await s.reserver(user.id, !!perso);
  if (!res.ok || !res.id) {
    return res.motif === "plafond" ? err(503, "plafond", "L'import avec l'IA a atteint sa limite du jour. Le copier-coller classique reste disponible.")
      : res.motif === "essais" ? err(429, "essais", "Trop d'analyses ont échoué sur ton compte aujourd'hui. Réessaie demain, ou utilise le copier-coller classique.")
      : res.motif === "perso" ? err(429, "perso", "Tu as atteint 200 demandes en 24 heures avec ta clé personnelle. Réessaie demain.")
      : err(429, "quota", "Tu as utilisé toutes tes analyses IA du mois. Le copier-coller classique reste gratuit et illimité.");
  }
  const id = res.id;
  try {
    let annonce: AnnonceCatalogue | null = null;
    if (!texte && url && lireLien) {
      annonce = await lireLien(url);
      if (annonce) texte = annonce.texte.slice(0, TEXTE_MAX);
      else if (!photos.length && !pdf) {
        await s.terminer(id, "echec");
        return err(404, "lien", "Annonce introuvable à partir de ce lien. Ouvre-la, copie toute la page et colle son texte ici.");
      }
    }
    texte = sansCoordonnees(texte);
    const sortie = await extraire({ texte, photos, pdf });
    const r = verifier(sortie.brut, texte, { photos: photos.length, pdf: !!pdf });
    await s.terminer(id, "ok", sortie);
    return rep(200, { ...r, annonce: annonce && { titre: annonce.titre, url: annonce.url, photos: annonce.photos, publieLe: annonce.publieLe, texte }, reste: res.reste });
  } catch (e) {
    const refus = nonServi(e, !!perso);
    if (refus) {
      if (refus.statut !== 429) console.error("import", (e as Error).message);
      await s.annuler(id).catch(() => {});
      const garde = refus.code === "epuise" ? " Ton texte est gardé sur cet appareil, et cette analyse" : " Cette analyse";
      return err(refus.statut, refus.code, refus.message + garde + " n'est pas décomptée. Le copier-coller classique reste disponible.");
    }
    await s.terminer(id, "echec", e instanceof Illisible ? e.conso : undefined).catch(() => {});
    if (e instanceof TropLong) return err(413, "taille", "Ce PDF est trop long : garde seulement les pages de l'annonce.");
    if (e instanceof Illisible) return err(502, "illisible", "L'IA n'a pas pu lire cette annonce. Cette analyse n'est pas décomptée.");
    // Demande refusée alors que le texte seul passe : fichier abîmé, ou PDF protégé par un mot de passe
    if ((pdf || photos.length) && e instanceof Error && /^(gemini|openai) 400 /.test(e.message)) return err(422, "fichier", `L'IA n'a pas pu ouvrir ${pdf ? "ce PDF : il est peut-être protégé par un mot de passe" : "ces photos"}. ${pdf ? "Retire-le" : "Retire-les"} ou colle le texte de l'annonce. Cette analyse n'est pas décomptée.`);
    console.error("import", e instanceof Error ? e.name + " " + e.message.slice(0, 200) : "erreur"); // jamais le contenu de l'annonce
    return err(502, "service", "Le service d'analyse ne répond pas. Réessaie dans un instant : cette analyse n'est pas décomptée.");
  }
}

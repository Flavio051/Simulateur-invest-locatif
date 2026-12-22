// Le déroulé d'une demande, sans dépendre de Supabase ni du modèle : tout passe par « Services », remplacé dans les tests.
import { sansCoordonnees, verifier } from "../_shared/annonce.ts";
import type { AnnonceCatalogue } from "../_shared/catalogue.ts";
import { type Entree, Illisible, type Sortie, TropLong } from "./modele.ts";

export interface Reservation { ok: boolean; id?: string; reste?: number; motif?: string }
export interface Services {
  origines: string[];
  utilisateur(jeton: string): Promise<string | null>;
  reserver(user: string): Promise<Reservation>;
  terminer(id: string, statut: "ok" | "echec", s?: Omit<Sortie, "brut">): Promise<void>;
  extraire(e: Entree): Promise<Sortie>;
  lireLien: ((lien: string) => Promise<AnnonceCatalogue | null>) | null;
}

const TAILLE_MAX = 9_000_000, TEXTE_MAX = 30000, PHOTOS_MAX = 6;
const TYPES = ["image/jpeg", "image/png", "image/webp"];
const B64 = /^[A-Za-z0-9+/]+={0,2}$/;

export async function traiter(req: Request, s: Services): Promise<Response> {
  const origine = req.headers.get("origin") || "";
  const entetes: Record<string, string> = { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", Vary: "Origin" };
  if (s.origines.includes(origine)) {
    entetes["Access-Control-Allow-Origin"] = origine;
    entetes["Access-Control-Allow-Headers"] = "authorization, apikey, content-type, x-client-info";
    entetes["Access-Control-Allow-Methods"] = "POST, OPTIONS";
  }
  const rep = (status: number, corps: unknown) => new Response(JSON.stringify(corps), { status, headers: entetes });
  const err = (status: number, code: string, message: string) => rep(status, { erreur: { code, message } });

  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: entetes });
  if (req.method !== "POST") return err(405, "methode", "Méthode non autorisée.");
  if (!s.origines.includes(origine)) return err(403, "origine", "Site non autorisé.");

  const jeton = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  const user = jeton ? await s.utilisateur(jeton) : null;
  if (!user) return err(401, "connexion", "Connecte-toi pour utiliser l'import avec l'IA.");

  if (+(req.headers.get("content-length") || 0) > TAILLE_MAX) return err(413, "taille", "Fichiers trop lourds : envoie moins de photos ou un PDF plus léger.");
  const corps = await req.text();
  if (corps.length > TAILLE_MAX) return err(413, "taille", "Fichiers trop lourds : envoie moins de photos ou un PDF plus léger.");
  // deno-lint-ignore no-explicit-any
  let d: any;
  try { d = JSON.parse(corps); } catch { d = null; }
  if (!d || typeof d !== "object") return err(400, "demande", "Demande illisible.");

  let texte = typeof d.texte === "string" ? d.texte.trim().slice(0, TEXTE_MAX) : "";
  const photos = (Array.isArray(d.photos) ? d.photos : []).slice(0, PHOTOS_MAX);
  // deno-lint-ignore no-explicit-any
  if (photos.some((p: any) => !p || !TYPES.includes(p.type) || typeof p.data !== "string" || !B64.test(p.data))) return err(400, "photo", "Une photo n'a pas pu être lue.");
  const pdf = typeof d.pdf === "string" && d.pdf ? d.pdf : null;
  if (pdf && (!B64.test(pdf) || !pdf.startsWith("JVBER"))) return err(400, "pdf", "Ce fichier n'est pas un PDF lisible.");
  const url = typeof d.url === "string" && /^https?:\/\/[^\s]+$/.test(d.url) ? d.url.slice(0, 600) : "";
  if (!texte && !photos.length && !pdf && !(url && s.lireLien)) {
    return url ? err(422, "lien", "Ce lien ne peut pas être lu directement. Ouvre l'annonce, copie toute la page et colle son texte ici.") : err(400, "vide", "Colle le texte de l'annonce, ou ajoute un PDF ou des photos.");
  }

  const res = await s.reserver(user);
  if (!res.ok || !res.id) {
    return res.motif === "plafond" ? err(503, "plafond", "L'import avec l'IA a atteint sa limite du jour. Le copier-coller classique reste disponible.")
      : res.motif === "essais" ? err(429, "essais", "Trop d'analyses ont échoué sur ton compte aujourd'hui. Réessaie demain, ou utilise le copier-coller classique.")
      : err(429, "quota", "Tu as utilisé toutes tes analyses IA du mois. Le copier-coller classique reste gratuit et illimité.");
  }
  const id = res.id;
  try {
    let annonce: AnnonceCatalogue | null = null;
    if (!texte && url && s.lireLien) {
      annonce = await s.lireLien(url);
      if (annonce) texte = annonce.texte.slice(0, TEXTE_MAX);
      else if (!photos.length && !pdf) {
        await s.terminer(id, "echec");
        return err(404, "lien", "Annonce introuvable à partir de ce lien. Ouvre-la, copie toute la page et colle son texte ici.");
      }
    }
    texte = sansCoordonnees(texte);
    const sortie = await s.extraire({ texte, photos, pdf });
    const r = verifier(sortie.brut, texte, { photos: photos.length > 0, pdf: !!pdf });
    await s.terminer(id, "ok", sortie);
    return rep(200, { ...r, annonce: annonce && { titre: annonce.titre, url: annonce.url, photos: annonce.photos, publieLe: annonce.publieLe, texte }, reste: res.reste });
  } catch (e) {
    await s.terminer(id, "echec", e instanceof Illisible ? e.conso : undefined).catch(() => {});
    if (e instanceof TropLong) return err(413, "taille", "Ce PDF est trop long : garde seulement les pages de l'annonce.");
    if (e instanceof Illisible) return err(502, "illisible", "L'IA n'a pas pu lire cette annonce. Cette analyse n'est pas décomptée.");
    console.error("import", e instanceof Error ? e.name + " " + e.message.slice(0, 200) : "erreur"); // jamais le contenu de l'annonce
    return err(502, "service", "Le service d'analyse ne répond pas. Réessaie dans un instant : cette analyse n'est pas décomptée.");
  }
}

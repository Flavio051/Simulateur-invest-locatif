// Le service, indépendant de l'hébergeur : tout ce dont il a besoin lui est passé (base, IA, catalogue), ce qui permet de le tester.
import { controler, masquerContacts } from "./extraction.ts";
import { ErreurIA, type Lire, type Piece } from "./modele.ts";
import type { Base, Reservation } from "./base.ts";
import { type Bien, type Catalogue, ErreurCatalogue, type Recherche, texteDuBien } from "./catalogue.ts";

export interface Dependances { base: Base; lire: Lire | null; catalogue: Catalogue | null; origines: string[]; journal?: (m: string) => void }

const MAX = { corps: 12_000_000, texte: 30_000, photos: 8, photo: 2_000_000, pdf: 6_000_000 };
const SIGNATURE: Record<Piece["type"], string> = { "image/jpeg": "/9j/", "image/png": "iVBOR", "image/webp": "UklGR", "application/pdf": "JVBER" };

class Refus extends Error { statut: number; code: string; constructor(statut: number, code: string, message: string) { super(message); this.statut = statut; this.code = code; } }

function piece(x: unknown, types: Piece["type"][], max: number, nom: string): Piece {
  const p = (x ?? {}) as Record<string, unknown>, type = p.type as Piece["type"], data = p.data;
  if (!types.includes(type) || typeof data !== "string") throw new Refus(422, "fichier", `${nom} : format non pris en charge.`);
  if (data.length > max) throw new Refus(413, "fichier", `${nom} : fichier trop lourd.`);
  if (!data.startsWith(SIGNATURE[type]) || !/^[A-Za-z0-9+/]+=*$/.test(data)) throw new Refus(422, "fichier", `${nom} : le fichier est illisible.`);
  return { type, data };
}

async function lireCorps(req: Request): Promise<Record<string, unknown>> {
  if (Number(req.headers.get("content-length") ?? 0) > MAX.corps) throw new Refus(413, "taille", "Documents trop lourds : enlève quelques photos.");
  // La taille annoncée peut mentir : on compte ce qui arrive vraiment
  const lecteur = req.body?.getReader(), morceaux: Uint8Array[] = []; let taille = 0;
  while (lecteur) {
    const { done, value } = await lecteur.read(); if (done) break;
    taille += value.length; if (taille > MAX.corps) { await lecteur.cancel(); throw new Refus(413, "taille", "Documents trop lourds : enlève quelques photos."); }
    morceaux.push(value);
  }
  const tout = new Uint8Array(taille); let i = 0; for (const m of morceaux) { tout.set(m, i); i += m.length; }
  try { const c = JSON.parse(new TextDecoder().decode(tout)); if (c && typeof c === "object" && !Array.isArray(c)) return c; } catch { /* réponse commune ci-dessous */ }
  throw new Refus(400, "demande", "Demande illisible.");
}

function verifierReservation(r: Reservation): asserts r is Reservation & { id: string } {
  if (r?.refus === "mois") throw new Refus(429, "quota", `Tu as utilisé tes ${r.quota} analyses du mois. L'import classique reste gratuit et illimité.`);
  if (r?.refus === "jour") throw new Refus(429, "essais", "Trop d'essais aujourd'hui. Reviens demain, ou utilise l'import classique.");
  if (r?.refus === "global") throw new Refus(503, "global", "Le service d'analyse a atteint sa limite du jour. L'import classique reste disponible.");
  if (!r?.id) throw new Error("réservation invalide");
}

function criteres(c: Record<string, unknown>): Recherche {
  const nb = (k: string, max: number) => { const v = c[k]; if (v == null || v === "") return undefined; if (typeof v !== "number" || !Number.isFinite(v) || v < 0 || v > max) throw new Refus(422, "filtre", "Un filtre est invalide."); return v || undefined; };
  const coord = (k: string, max: number) => { const v = c[k]; return typeof v === "number" && Math.abs(v) <= max ? v : undefined; };
  const r: Recherche = {
    communes: Array.isArray(c.communes) ? c.communes.filter((x): x is string => typeof x === "string" && /^(?:\d{5}|2[AB]\d{3})$/.test(x)).slice(0, 50) : undefined,
    departement: typeof c.departement === "string" && /^(?:\d{2,3}|2[AB])$/.test(c.departement) ? c.departement : undefined,
    lat: coord("lat", 90), lon: coord("lon", 180), rayonKm: nb("rayonKm", 50),
    prixMin: nb("prixMin", 1e8), prixMax: nb("prixMax", 1e8), surfaceMin: nb("surfaceMin", 1e5), piecesMin: nb("piecesMin", 100),
    type: ["appartement", "maison", "immeuble"].includes(c.type as string) ? c.type as Recherche["type"] : undefined,
    dpe: Array.isArray(c.dpe) ? c.dpe.filter((x): x is string => typeof x === "string" && /^[A-G]$/.test(x)) : undefined,
    suite: typeof c.suite === "string" ? c.suite.slice(0, 512) : undefined,
  };
  for (const k of ["prixMin", "prixMax", "piecesMin"] as const) if (r[k]) r[k] = Math.round(r[k]!);
  if (r.prixMin && r.prixMax && r.prixMin > r.prixMax) throw new Refus(422, "filtre", "Le prix minimum dépasse le prix maximum.");
  return r;
}

export function creerService(D: Dependances): (req: Request) => Promise<Response> {
  const journal = D.journal ?? (() => {});

  async function analyser(user: string, req: Request) {
    if (!D.lire) throw new Refus(503, "ia_absente", "L'analyse par IA n'est pas encore activée.");
    const c = await lireCorps(req);
    if (c.consentement !== true) throw new Refus(422, "consentement", "Ton accord est nécessaire pour envoyer l'annonce au service d'IA.");
    let texte = typeof c.texte === "string" ? c.texte.trim().slice(0, MAX.texte) : "";
    if (Array.isArray(c.photos) && c.photos.length > MAX.photos) throw new Refus(422, "photos", `${MAX.photos} photos au plus.`);
    const photos = (Array.isArray(c.photos) ? c.photos : []).map((p, i) => piece(p, ["image/jpeg", "image/png", "image/webp"], MAX.photo, `Photo ${i + 1}`));
    const pdf = c.pdf ? piece(c.pdf, ["application/pdf"], MAX.pdf, "PDF") : null;
    const lien = typeof c.lien === "string" && /^https?:\/\/[^\s]{4,590}$/.test(c.lien) ? c.lien : "";
    const idBien = typeof c.bien === "string" && /^[0-9a-f-]{36}$/i.test(c.bien) ? c.bien : "";
    const sansContenu = !texte && !photos.length && !pdf;
    if (sansContenu && !idBien && !lien) throw new Refus(422, "vide", "Colle le texte de l'annonce, ou ajoute un PDF ou des photos.");
    if (sansContenu && !D.catalogue) throw new Refus(422, "lien_seul", "Les portails ne laissent pas lire une annonce depuis son seul lien. Ouvre-la, copie tout le texte et colle-le ici.");

    const resa = await D.base.reserver(user, "analyse"); verifierReservation(resa);
    let fiche: Bien | null = null, ok = false, modele = "", entree = 0, sortie = 0;
    try {
      if (sansContenu) {
        fiche = idBien ? await D.catalogue!.bien(idBien) : await D.catalogue!.parLien(lien);
        if (!fiche) throw new Refus(404, "introuvable", "Cette annonce n'est pas dans le catalogue. Ouvre-la, copie tout le texte et colle-le ici.");
        texte = texteDuBien(fiche).slice(0, MAX.texte);
      }
      texte = masquerContacts(texte);
      const r = await D.lire({ texte, photos, pdf });
      modele = r.modele; entree = r.entree; sortie = r.sortie;
      const res = controler(r.brut, { texte, pdf: !!pdf, photos: photos.length });
      ok = Object.values(res.donnees).some(d => d.statut !== "manquant") || res.photos.length > 0;
      if (!ok) throw new Refus(422, "rien", "Je n'ai rien trouvé d'exploitable. Vérifie que tu as copié toute l'annonce.");
      return { ...res, fiche, fournisseur: fiche ? D.catalogue!.nom : null, modele, reste: resa.reste };
    } catch (e) {
      if (e instanceof ErreurIA) { entree = e.entree; sortie = e.sortie; }
      throw e;
    } finally {
      // Une analyse ratée ne compte pas dans le quota du mois (mais compte dans les essais du jour)
      await D.base.terminer(resa.id, ok, modele, entree, sortie).catch(e => journal(`compteur : ${e.message}`));
    }
  }

  async function chercher(user: string, req: Request) {
    if (!D.catalogue) throw new Refus(503, "catalogue_absent", "Le catalogue d'annonces n'est pas encore activé.");
    const r = criteres(await lireCorps(req));
    const resa = await D.base.reserver(user, "recherche"); verifierReservation(resa);
    let ok = false;
    try { const p = await D.catalogue.chercher(r); ok = true; return p; }
    finally { await D.base.terminer(resa.id, ok, "", 0, 0).catch(e => journal(`compteur : ${e.message}`)); }
  }

  async function fiche(user: string, req: Request) {
    if (!D.catalogue) throw new Refus(503, "catalogue_absent", "Le catalogue d'annonces n'est pas encore activé.");
    const { id } = await lireCorps(req);
    if (typeof id !== "string" || !/^[0-9a-f-]{36}$/i.test(id)) throw new Refus(422, "bien", "Bien inconnu.");
    const resa = await D.base.reserver(user, "recherche"); verifierReservation(resa);
    let ok = false;
    try { const b = await D.catalogue.bien(id); if (!b) throw new Refus(404, "introuvable", "Ce bien n'est plus en ligne."); ok = true; return { bien: b, fournisseur: D.catalogue.nom }; }
    finally { await D.base.terminer(resa.id, ok, "", 0, 0).catch(e => journal(`compteur : ${e.message}`)); }
  }

  return async req => {
    const origine = req.headers.get("origin") ?? "";
    const entetes: Record<string, string> = { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", vary: "Origin" };
    if (D.origines.includes(origine)) Object.assign(entetes, { "access-control-allow-origin": origine, "access-control-allow-headers": "authorization, apikey, content-type", "access-control-allow-methods": "GET, POST, DELETE, OPTIONS", "access-control-max-age": "3600" });
    const rep = (statut: number, corps: unknown) => new Response(JSON.stringify(corps), { status: statut, headers: entetes });
    try {
      if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: entetes });
      if (origine && !D.origines.includes(origine)) throw new Refus(403, "origine", "Site non autorisé.");
      const jeton = (req.headers.get("authorization") ?? "").match(/^Bearer (\S+)$/i)?.[1];
      const u = jeton ? await D.base.utilisateur(jeton) : null;
      if (!u) throw new Refus(401, "connexion", "Connecte-toi pour utiliser cette fonction.");
      const route = `${req.method} /${new URL(req.url).pathname.replace(/\/+$/, "").split("/").pop()}`;
      if (route === "POST /analyser") return rep(200, await analyser(u.id, req));
      if (route === "POST /chercher") return rep(200, await chercher(u.id, req));
      if (route === "POST /bien") return rep(200, await fiche(u.id, req));
      if (route === "GET /compte") return rep(200, { ...(await D.base.etat(u.id)), ia: !!D.lire, catalogue: D.catalogue?.nom ?? null });
      if (route === "DELETE /compte") { await D.base.supprimer(u.id); return rep(200, { ok: true }); }
      throw new Refus(404, "route", "Adresse inconnue.");
    } catch (e) {
      if (e instanceof Refus || e instanceof ErreurIA) { if (e.statut >= 500) journal(`${e.code}`); return rep(e.statut, { erreur: { code: e.code, message: e.message } }); }
      if (e instanceof ErreurCatalogue) return rep(e.statut, { erreur: { code: "catalogue", message: e.message } });
      journal(`erreur : ${e instanceof Error ? e.message : "inconnue"}`); // jamais le contenu de l'annonce
      return rep(500, { erreur: { code: "interne", message: "Le service a rencontré un problème. Réessaie dans un instant." } });
    }
  };
}

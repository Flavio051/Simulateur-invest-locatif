// Le suivi d'un bien dans le temps : reconnaître un même bien, dater ses prix, mesurer leur évolution. Ni réseau ni base ici.
// Règle : aucun événement n'est créé avant la première date connue, et ce qui est déduit est marqué « reconstruit ».
import type { Fiche } from "./catalogue.ts";
import { plat } from "./lieux.ts";

export const GENRES = {
  publication: "Première publication connue", prix_initial: "Premier prix connu", baisse: "Baisse de prix", hausse: "Hausse de prix", retrait: "Annonce retirée", retrait_site: "Retirée d'un site", remise: "Remise en ligne",
  agence: "Changement d'agence", site: "Publiée sur un autre site", annonce: "Autre annonce du même bien", modification: "Annonce modifiée", releve: "Prix relevé",
} as const;
export type Genre = keyof typeof GENRES;
/** Ce que la personne peut demander à surveiller, et les événements concernés. */
export const ALERTES = { baisse: "Le prix baisse", hausse: "Le prix augmente", annonce: "Une autre annonce du même bien est détectée", retrait: "L'annonce est retirée", portail: "Le bien réapparaît, ou paraît sur un autre site" } as const;
export type Alerte = keyof typeof ALERTES;
export const TOUTES = Object.keys(ALERTES) as Alerte[];
const SIGNALE: Partial<Record<Genre, Alerte>> = { baisse: "baisse", hausse: "hausse", annonce: "annonce", retrait: "retrait", site: "portail", remise: "portail" };

export type Certitude = "confirme" | "reconstruit" | "saisi";
export interface Evenement { le: string; genre: Genre; prix: number | null; prix_avant: number | null; site: string; source: string; ref: string; certitude: Certitude; cle: string }
export type Etat = "en_vente" | "retire" | "inconnu";
export interface Bien {
  id: string; projet_id: string | null; origine: "annonce" | "manuel"; nom: string; type: string; ville: string; commune: string; adresse: string; lon: number | null; lat: number | null; precision: "" | "point" | "secteur" | "commune";
  surface: number | null; terrain: number | null; pieces: number | null; chambres: number | null; etage: number | null; annee: number | null; dpe: string | null; travaux: "none" | "light" | "moderate" | "heavy" | null;
  prix: number | null; etat: Etat; photo: string; loyer: number | null; note: string; alertes: Alerte[]; differents: string[]; releve_le: string | null; cree_le: string;
}
export type Confiance = "certain" | "probable" | "possible";
export interface Annonce { id: number; bien_id: string; source: string; ref: string; liens: Array<{ site: string; url: string }>; confiance: Confiance; raisons: string[]; active: boolean | null; prix: number | null; releve_le: string | null }

const mot = (v: unknown, max: number) => typeof v === "string" ? v.replace(/[\s<>]+/g, " ").trim().slice(0, max) : "";
const montant = (v: unknown) => typeof v === "number" && Number.isFinite(v) && v >= 1 && v <= 1e9 ? Math.round(v) : null;
const quand = (v: unknown) => { const t = typeof v === "string" ? Date.parse(v) : NaN; return Number.isFinite(t) ? new Date(t).toISOString() : null; };
/** Une adresse d'annonce sans ce qui change d'une copie à l'autre : protocole, « www », suivi publicitaire. */
export function lienPropre(url: unknown): URL | null {
  try {
    const u = new URL(String(url).trim()); if (!/^https?:$/.test(u.protocol)) return null;
    for (const k of [...u.searchParams.keys()]) if (/^(utm_|xt|at_|gclid|fbclid|mtm_|ref$|src$)/i.test(k)) u.searchParams.delete(k);
    u.hash = ""; return u;
  } catch { return null; }
}
export function adresseNue(url: unknown): string {
  const u = lienPropre(url); return u ? (u.hostname.replace(/^www\.|^m\./, "") + u.pathname.replace(/\/+$/, "") + (u.searchParams.size ? "?" + u.searchParams : "")).slice(0, 500) : "";
}

/* ---------- Historique ---------- */
/** L'historique brut d'une annonce chez Regroupe Immo (GET /listings/{id} et /listings/{id}/history), tel que documenté. Tout est vérifié avant usage. */
// deno-lint-ignore no-explicit-any
export interface Brut { fiche: any; historique: any | null }
export function lireHistorique({ fiche: l, historique: h }: Brut, source: string, ref: string, maintenant: string): Evenement[] {
  const L: Evenement[] = [], nom = (s: { name?: unknown } | null | undefined) => mot(s?.name, 80);
  const passe = (v: unknown) => { const t = quand(v); return t && t <= maintenant ? t : null; }; // une date future est une erreur
  const noter = (le: string, genre: Genre, x: Partial<Evenement> = {}) => {
    const e = { le, genre, prix: null, prix_avant: null, site: "", source, ref, certitude: "confirme" as Certitude, ...x };
    const cle = [genre, le.slice(0, 10), plat(e.site), e.prix ?? ""].join("|").slice(0, 200);
    if (!L.some((y) => y.cle === cle)) L.push({ ...e, cle });
  };
  // deno-lint-ignore no-explicit-any
  const E = (Array.isArray(h?.events) ? h.events : []).map((e: any) => ({ e, le: passe(e?.at) })).filter((x: { le: string | null }) => x.le).sort((a: { le: string }, b: { le: string }) => a.le < b.le ? -1 : a.le > b.le ? 1 : 0) as Array<{ e: any; le: string }>;
  // Prix datés : courbes par site, sinon relevés de la fiche
  // deno-lint-ignore no-explicit-any
  const points = ((Array.isArray(h?.price_series) ? h.price_series : []).flatMap((s: any) => (Array.isArray(s?.points) ? s.points : []).map((p: any) => ({ le: passe(p?.at), prix: montant(p?.price), site: nom(s.source) }))) as Array<{ le: string | null; prix: number | null; site: string }>)
    // deno-lint-ignore no-explicit-any
    .concat((Array.isArray(l?.price_history) ? l.price_history : []).map((p: any) => ({ le: passe(p?.observed_at), prix: montant(p?.price), site: "" })))
    .filter((p): p is { le: string; prix: number; site: string } => !!p.le && !!p.prix).sort((a, b) => a.le < b.le ? -1 : a.le > b.le ? 1 : 0);

  const vente = passe(l?.on_sale_since) ?? passe(h?.on_sale_since), vu = passe(l?.first_seen_at), debut = [vente, vu, points[0]?.le ?? null, E[0]?.le ?? null].filter((x): x is string => !!x).sort()[0];
  if (debut) noter(debut, "publication");
  const changes = E.filter(({ e }) => e.kind === "price" && montant(e.old_price) && montant(e.new_price) && montant(e.old_price) !== montant(e.new_price));
  let actuel: number | null = null;
  if (points[0] && !(changes[0] && changes[0].le < points[0].le)) { actuel = points[0].prix; noter(points[0].le, "prix_initial", { prix: actuel, site: points[0].site }); }
  else if (changes[0]) { // seul le premier changement dit quel était le prix d'avant : sa date de départ n'est pas connue
    actuel = montant(changes[0].e.old_price); noter(changes[0].le, "prix_initial", { prix: actuel, site: nom(changes[0].e.source), certitude: "reconstruit" });
  }
  // Une même baisse arrive souvent sur plusieurs sites à quelques jours d'écart : elle n'est comptée qu'une fois
  const vues = new Set<string>();
  const changer = (le: string, prix: number, site: string, certitude: Certitude) => { if (actuel && prix !== actuel) noter(le, prix < actuel ? "baisse" : "hausse", { prix, prix_avant: actuel, site, certitude }); actuel = prix; };
  const file: Array<{ le: string; avant: number | null; prix: number; site: string }> = changes.length ? changes.map(({ e, le }) => ({ le, avant: montant(e.old_price), prix: montant(e.new_price)!, site: nom(e.source) })) : points.slice(1).map((p) => ({ ...p, avant: null }));
  for (const c of file) {
    if (c.avant !== null) { const k = c.avant + ">" + c.prix; if (vues.has(k) && c.avant !== actuel) continue; vues.add(k); }
    changer(c.le, c.prix, c.site, "confirme");
  }
  const retire = passe(l?.delisted_at), dernier = montant(l?.price), vuLe = passe(l?.last_seen_at) ?? maintenant, lu = retire && vuLe > retire ? retire : vuLe;
  // Le prix lu aujourd'hui ne correspond à aucun changement daté : il a bougé, mais on ne sait pas quand
  if (dernier && actuel === null) noter(lu, "prix_initial", { prix: dernier }); else if (dernier && !retire) changer(lu, dernier, "", "reconstruit");

  for (const [i, { e, le }] of E.entries()) {
    const site = nom(e.source);
    if (e.kind === "new_portal") noter(le, "site", { site });
    else if (e.kind === "merged") noter(le, "annonce", { site, certitude: "reconstruit" }); // rapprochement fait par le fournisseur
    else if (e.kind === "relisted") noter(le, "remise", { site });
    else if (e.kind === "url_removed") noter(le, "retrait_site", { site });
    // Un retrait passé : complet si l'annonce est ensuite revenue, sinon elle est restée visible sur un autre site
    else if (e.kind === "delisted" && le.slice(0, 10) !== retire?.slice(0, 10)) noter(le, E[i + 1]?.e.kind === "relisted" ? "retrait" : "retrait_site", { site });
    else if (["url_replaced", "title", "description", "photo"].includes(e.kind)) noter(le, "modification");
  }
  if (retire) noter(retire, "retrait", { prix: actuel });
  return L.sort(parDate);
}
/** Ce qu'une nouvelle lecture ajoute vraiment à l'historique déjà enregistré pour la même annonce. */
export function nouveaux(lus: Evenement[], connus: Evenement[], avant: Etat, retire: boolean, maintenant: string): Evenement[] {
  const memes = lus[0] ? connus.filter((e) => e.source === lus[0].source && e.ref === lus[0].ref) : [], prix = memes.filter((e) => e.prix !== null).sort(parDate), dernier = prix.at(-1)?.prix ?? null;
  const L = lus.filter((e) => {
    if (memes.some((x) => x.cle === e.cle)) return false;
    if ((e.genre === "publication" || e.genre === "prix_initial") && memes.some((x) => x.genre === e.genre || x.cle.startsWith(e.genre + "|"))) return false; // le point de départ ne change plus
    if (e.genre !== "baisse" && e.genre !== "hausse") return true;
    if (e.certitude === "reconstruit" && dernier === e.prix) return false;
    return !memes.some((x) => x.genre === e.genre && x.prix === e.prix && x.prix_avant === e.prix_avant && Math.abs(Date.parse(x.le) - Date.parse(e.le)) < 45 * 864e5); // constaté d'abord sans date, daté ensuite
  });
  if (lus[0] && avant === "retire" && !retire && !L.some((e) => e.genre === "remise")) L.push({ le: maintenant, genre: "remise", prix: null, prix_avant: null, site: "", source: lus[0].source, ref: lus[0].ref, certitude: "reconstruit", cle: "remise|" + maintenant.slice(0, 10) + "||" });
  return L;
}
const ORDRE = Object.keys(GENRES); // à la même date : publication, premier prix, puis le reste
export const parDate = (a: Pick<Evenement, "le" | "genre">, b: Pick<Evenement, "le" | "genre">) => a.le < b.le ? -1 : a.le > b.le ? 1 : ORDRE.indexOf(a.genre) - ORDRE.indexOf(b.genre);
export const alerteDe = (g: Genre): Alerte | null => SIGNALE[g] ?? null;

export interface Bilan { initial: number | null; initial_le: string | null; actuel: number | null; variation: number | null; pct: number | null; baisses: number; hausses: number; modifications: number; depuis: string | null; retire_le: string | null; jours: number | null; derniere: { le: string; genre: "baisse" | "hausse"; prix: number; prix_avant: number; pct: number } | null; points: Array<{ le: string; prix: number; certitude: Certitude }> }
/** Dans l'ordre des dates. Un prix saisi à la main devient une baisse ou une hausse par rapport au prix connu juste avant. */
export function derouler<T extends Evenement>(evenements: T[]): T[] {
  let avant: number | null = null;
  return evenements.slice().sort(parDate).map((e) => {
    const x = e.genre === "releve" && e.prix && avant && e.prix !== avant ? { ...e, genre: (e.prix < avant ? "baisse" : "hausse") as Genre, prix_avant: avant } : e;
    if (e.prix && e.genre !== "retrait") avant = e.prix;
    return x;
  });
}
/** La même variation relevée sur deux annonces du bien, à quelques semaines d'écart, est un seul changement. */
const memeChangement = (a: Evenement, b: Evenement) => a !== b && a.ref !== b.ref && a.genre === b.genre && a.prix === b.prix && a.prix_avant === b.prix_avant && Math.abs(Date.parse(a.le) - Date.parse(b.le)) < 45 * 864e5;
const pour = (v: number, base: number) => Math.round((v - base) / base * 1000) / 10;
/** Les chiffres d'un bien, calculés sur les seuls événements enregistrés. Un chiffre qu'on ne peut pas établir reste vide. */
export function mesurer(evenements: Evenement[], b: Pick<Bien, "prix" | "etat">, maintenant: string): Bilan {
  const E = derouler(evenements), P = E.filter((e) => e.prix !== null && e.genre !== "retrait"), initial = P[0] ?? null, actuel = b.prix ?? P.at(-1)?.prix ?? null;
  const M = E.filter((e): e is Evenement & { genre: "baisse" | "hausse"; prix: number; prix_avant: number } => (e.genre === "baisse" || e.genre === "hausse") && !!e.prix && !!e.prix_avant).filter((e, i, L) => !L.slice(0, i).some((x) => memeChangement(x, e))), der = M.at(-1);
  const pub = E.find((e) => e.genre === "publication"), retrait = b.etat === "retire" ? E.filter((e) => e.genre === "retrait").at(-1) : undefined, fin = b.etat === "retire" ? retrait?.le : b.etat === "en_vente" ? maintenant : undefined;
  return {
    initial: initial?.prix ?? null, initial_le: initial?.le ?? null, actuel, variation: initial?.prix && actuel ? actuel - initial.prix : null, pct: initial?.prix && actuel ? pour(actuel, initial.prix) : null,
    baisses: M.filter((e) => e.genre === "baisse").length, hausses: M.filter((e) => e.genre === "hausse").length, modifications: E.filter((e) => ["modification", "agence", "site", "annonce"].includes(e.genre)).length,
    depuis: pub?.le ?? null, retire_le: retrait?.le ?? null, jours: pub && fin ? Math.max(0, Math.floor((Date.parse(fin) - Date.parse(pub.le)) / 864e5)) : null,
    derniere: der ? { le: der.le, genre: der.genre, prix: der.prix, prix_avant: der.prix_avant, pct: pour(der.prix, der.prix_avant) } : null,
    points: P.map((e) => ({ le: e.le, prix: e.prix!, certitude: e.certitude })),
  };
}

/* ---------- Même bien ? ---------- */
export type Identite = Pick<Bien, "type" | "commune" | "adresse" | "lon" | "lat" | "precision" | "surface" | "terrain" | "pieces" | "etage" | "annee" | "dpe" | "photo" | "prix"> & { cles?: string[]; reference?: string };
export interface Rapprochement { niveau: Confiance | "non"; score: number; raisons: string[]; contre: string[] }
export const metres = (a: { lon: number; lat: number }, b: { lon: number; lat: number }) => { const r = Math.PI / 180, x = (b.lon - a.lon) * r * Math.cos((a.lat + b.lat) / 2 * r), y = (b.lat - a.lat) * r; return Math.round(Math.hypot(x, y) * 6371000); };
const numero = (t: string) => /^\s*\d/.test(t), voie = (t: string) => plat(t).replace(/[,.]/g, " ").replace(/\b\d{5}\b.*$/, "").replace(/\s+/g, " ").trim();
/** Compare deux biens. « certain » demande la même annonce ; le reste n'est qu'une ressemblance, et la personne décide. */
export function rapprocher(a: Identite, b: Identite): Rapprochement {
  const r: Rapprochement = { niveau: "non", score: 0, raisons: [], contre: [] }, commune = (a.cles ?? []).some((k) => k && (b.cles ?? []).includes(k));
  if (commune) return { niveau: "certain", score: 100, raisons: ["Même annonce"], contre: [] };
  const deux = <K extends keyof Identite>(k: K) => a[k] !== null && a[k] !== "" && a[k] !== undefined && b[k] !== null && b[k] !== "" && b[k] !== undefined;
  const plus = (n: number, t: string) => { r.score += n; r.raisons.push(t); }, moins = (n: number, t: string) => { r.score -= n; r.contre.push(t); }, ecart = (x: number, y: number) => Math.abs(x - y) / Math.max(x, y);
  if (a.type !== b.type) return { ...r, contre: ["Type de bien différent"] };
  if (deux("commune") && a.commune !== b.commune) return { ...r, contre: ["Commune différente"] };
  if (deux("commune")) plus(10, "Même commune");
  if (deux("surface")) { const e = ecart(a.surface!, b.surface!); if (e > 0.08) return { ...r, contre: ["Surface différente"] }; if (e <= 0.01) plus(20, "Même surface"); else if (e <= 0.03) plus(12, "Surface très proche"); }
  if (deux("terrain")) { const e = ecart(a.terrain!, b.terrain!); if (e <= 0.02) plus(15, "Même terrain"); else if (e > 0.15) moins(20, "Terrain différent"); }
  if (deux("pieces")) { if (a.pieces === b.pieces) plus(8, "Même nombre de pièces"); else moins(10, "Nombre de pièces différent"); }
  if (deux("etage")) { if (a.etage === b.etage) plus(10, "Même étage"); else moins(30, "Étage différent"); }
  if (deux("dpe")) { if (a.dpe === b.dpe) plus(5, "Même DPE"); else moins(5, "DPE différent"); }
  if (deux("annee") && a.annee === b.annee) plus(5, "Même année de construction");
  if (deux("adresse") && voie(a.adresse) === voie(b.adresse)) plus(numero(a.adresse) ? 30 : 15, numero(a.adresse) ? "Même adresse" : "Même rue");
  else if (deux("adresse") && numero(a.adresse) && numero(b.adresse)) moins(30, "Adresse différente");
  if (a.precision === "point" && b.precision === "point" && a.lon !== null && a.lat !== null && b.lon !== null && b.lat !== null) { const d = metres({ lon: a.lon, lat: a.lat }, { lon: b.lon, lat: b.lat }); if (d <= 40) plus(20, "Même emplacement"); else if (d > 300) moins(30, "Emplacements éloignés"); }
  if (deux("photo") && adresseNue(a.photo) === adresseNue(b.photo)) plus(35, "Même photo");
  if (deux("reference") && a.reference === b.reference && a.reference!.length >= 4) plus(35, "Même référence d'agence");
  if (deux("prix") && ecart(a.prix!, b.prix!) <= 0.02) plus(7, "Prix proche");
  r.niveau = r.score >= 65 ? "probable" : r.score >= 40 ? "possible" : "non";
  return r;
}

/* ---------- Depuis le fournisseur ---------- */
/** Ce qui est gardé d'une annonce : ses caractéristiques, jamais son texte. */
export function depuisFiche(f: Fiche & { adresse?: string; etage?: number | null }): Omit<Bien, "id" | "projet_id" | "loyer" | "note" | "alertes" | "differents" | "releve_le" | "cree_le"> {
  const n = (v: number | null | undefined, min: number, max: number) => typeof v === "number" && v >= min && v <= max ? v : null, entier = (v: number | null | undefined, min: number, max: number) => { const x = n(v, min, max); return x === null ? null : Math.round(x); };
  const type = mot(f.categorie || f.type, 40) || "autre", p = f.position, precision = (["point", "secteur", "commune"] as const).find((x) => x === p?.precision) ?? "";
  return { origine: "annonce", nom: mot(f.titre, 120) || "Bien suivi", type, ville: mot(f.ville, 80), commune: /^(\d{5}|2[AB]\d{3})$/.test(f.commune) ? f.commune : "", adresse: mot(f.adresse, 200), lon: p && precision ? p.lon : null, lat: p && precision ? p.lat : null, precision: p ? precision : "",
    surface: n(f.surface, 1, 99999), terrain: n(f.terrain, 1, 9e7), pieces: entier(f.pieces, 0, 200), chambres: entier(f.chambres, 0, 200), etage: entier(f.etage, -5, 100), annee: entier(f.annee, 1000, 2100), dpe: f.dpe, travaux: f.travaux, prix: montant(f.prix), etat: f.retire ? "retire" : "en_vente", photo: f.photo.length <= 1000 ? f.photo : "" };
}

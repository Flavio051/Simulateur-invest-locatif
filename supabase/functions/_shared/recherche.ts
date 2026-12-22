// Du projet enregistré à la recherche : filtres, note de chaque bien, et élargissements proposés. Aucune IA ici.
import { type Bien, ErreurCatalogue, PAR_PAGE, TYPES } from "./catalogue.ts";
import { type Lieux, lireLieux, plat } from "./lieux.ts";
import { type Attente, classer, compte, ecarte, juges, lireEvites, NON_COMPARES, type Note, noter } from "./note.ts";
import { CHAMPS, concerne, type Criteres, type Parcours } from "./projet.ts";

/** Ce qu'une source d'annonces doit savoir faire. Une nouvelle source se branche ici, sans toucher à la note. */
export interface Filtres {
  communes?: string[]; departement?: string; lat?: number; lon?: number; rayonKm?: number; types: string[]; neuf?: "neuf" | "ancien";
  prixMin?: number; prixMax?: number; surfaceMin?: number; surfaceMax?: number; piecesMin?: number; limite: number; suite?: string;
}
export interface Page { biens: Bien[]; lus: number; total: number | null; plafonne: boolean; suite: string | null }
export type Source = (f: Filtres) => Promise<Page>;

export const ELARGIR = ["budget", "rayon", "surface", "pieces", "types"] as const;
export type Elargi = typeof ELARGIR[number];
export interface Proposition { cle: Elargi; texte: string }
export interface Resultat {
  biens: Array<Bien & { avis: Note }>; masques: number; ecartes: Record<string, number>; lus: number; total: number | null; plafonne: boolean; suite: Array<string | null> | null;
  lieux: string[]; inconnus: string[]; filtres: string[]; elargi: string[]; propositions: Proposition[]; nonCompares: string[]; aConfirmer: string[]; remarques: string[];
}
// Les critères qui jouent sur la recherche ou sur la note ; les autres (objectif, foyer, apport…) guident seulement la conversation
const JOUENT = ["rayon", "budget_min", "surface_min", "surface_max", "pieces_min", "chambres_min", "etat", "travaux", "redhibitoires", ...NON_COMPARES];
export const LIEUX_MAX = 4, PEU = 5; // quatre requêtes au plus à la fois chez le fournisseur

const fr = (n: number) => n.toLocaleString("fr-FR", { maximumFractionDigits: 1 }).replace(/[\u202f\u00a0]/g, "\u00a0");
const MOTS_TYPES: Array<[string, RegExp]> = [["appartement", /\b(appart(ement)?s?|studios?|duplex|triplex|lofts?|[tf][1-7])\b/], ["maison", /\b(maisons?|villas?|pavillons?|longeres?|fermes?|chalets?)\b/], ["immeuble", /\bimmeubles?\b/]];
export function lireTypes(t: string): { types: string[]; autres: boolean } {
  const L = new Set<string>(); let autres = false;
  for (const m of plat(t).split(/[,;/]| ou | et /)) {
    if (/\b(pas|sauf|sans|hors)\b/.test(m)) { // « maison, pas d'appartement »
      const avant = m.split(/\b(?:pas|sauf|sans|hors)\b/)[0]; MOTS_TYPES.forEach(([k, r]) => r.test(avant) && L.add(k)); continue;
    }
    const n = MOTS_TYPES.filter(([, r]) => r.test(m)); n.forEach(([k]) => L.add(k));
    if (!n.length && m.trim()) autres = true;
  }
  return { types: TYPES.filter((x) => L.has(x)), autres };
}

/** Ce que le projet attend d'un bien, lieux et types compris. Refuse clairement un projet que la recherche ne couvre pas. */
export async function attenteDe(parcours: Parcours, c: Criteres, appel: typeof fetch = fetch): Promise<{ attente: Attente; L: Lieux; autres: boolean }> {
  const k = (cle: string) => compte(c, cle, parcours)?.valeur, rayon = k("rayon");
  const { types, autres } = lireTypes(String(k("type_bien") ?? ""));
  if (!types.length) throw new ErreurCatalogue("La recherche couvre pour l'instant les appartements, les maisons et les immeubles. Précisez le type de bien dans votre projet.", 422);
  const L: Lieux = await lireLieux(String(k("zones") ?? ""), appel);
  if (!L.lieux.length) throw new ErreurCatalogue(`Lieu non reconnu : ${L.inconnus.join(", ") || "aucun"}. Indiquez une ville, un code postal ou un département.`, 422);
  return { attente: { parcours, criteres: c, lieux: L.lieux, types, rayon: typeof rayon === "number" && rayon > 0 ? rayon : null, evites: lireEvites(String(k("redhibitoires") ?? "")) }, L, autres };
}

export async function rechercher(parcours: Parcours, c: Criteres, elargir: Elargi[], suites: Array<string | null> | null, source: Source, appel: typeof fetch = fetch, maintenant = new Date(), retires: Set<string> = new Set()): Promise<Resultat> {
  const k = (cle: string) => compte(c, cle, parcours), n = (cle: string) => { const v = k(cle)?.valeur; return typeof v === "number" && v > 0 ? v : null; };
  const { attente, L, autres } = await attenteDe(parcours, c, appel), { types, rayon, evites } = attente;

  const veut = (e: Elargi) => elargir.includes(e), budget = n("budget_max"), remarques: string[] = [], filtres: string[] = [], elargi: string[] = [];
  // Un critère indispensable filtre à sa valeur, un important à 10 % près ou une pièce près, un souhaité compte seulement dans la note
  const seuil = (cle: string, sens: 1 | -1, souple: boolean) => { const v = n(cle), i = k(cle)?.importance; return v === null || i === "souhaite" ? null : i === "important" || souple ? v * (1 + sens * 0.1) : v; };
  const f: Omit<Filtres, "limite"> = { types: veut("types") ? ["appartement", "maison"].concat(types.includes("immeuble") ? ["immeuble"] : []) : types };
  if (budget) { f.prixMax = Math.floor(veut("budget") ? budget * 1.1 : budget); filtres.push(`prix jusqu'à ${fr(f.prixMax)}\u00a0€`); if (veut("budget")) elargi.push(`budget jusqu'à ${fr(f.prixMax)}\u00a0€`); }
  const pMin = seuil("budget_min", -1, false); if (pMin) { f.prixMin = Math.floor(pMin); filtres.push(`prix à partir de ${fr(f.prixMin)}\u00a0€`); }
  const sMin = seuil("surface_min", -1, veut("surface")); if (sMin) { f.surfaceMin = Math.floor(sMin); filtres.push(`surface à partir de ${fr(f.surfaceMin)}\u00a0m²`); if (veut("surface")) elargi.push(`surface à partir de ${fr(f.surfaceMin)}\u00a0m²`); }
  const sMax = seuil("surface_max", 1, false); if (sMax) { f.surfaceMax = Math.ceil(sMax); filtres.push(`surface jusqu'à ${fr(f.surfaceMax)}\u00a0m²`); }
  const pieces = n("pieces_min"), iP = k("pieces_min")?.importance;
  if (pieces && iP !== "souhaite") { const p = iP === "important" || veut("pieces") ? pieces - 1 : pieces; if (p > 0) { f.piecesMin = p; filtres.push(`${fr(p)}\u00a0pièce${p > 1 ? "s" : ""} ou plus`); } if (veut("pieces")) elargi.push("une pièce de moins"); }
  const etat = k("etat"); if (etat?.valeur === "neuf" && etat.importance === "indispensable") { f.neuf = "neuf"; filtres.push("biens neufs"); }
  if (veut("types") && f.types.length > types.length) elargi.push("maisons et appartements");

  // Lieux : les communes ensemble, sinon un cercle par commune ou une requête par département
  const large = veut("rayon") ? Math.min(50, rayon ? rayon * 2 : 10) : rayon ? Math.min(50, rayon) : null, groupes: Array<Partial<Filtres>> = [], seules: string[] = [];
  for (const l of L.lieux) {
    if (l.departement) groupes.push({ departement: l.departement });
    else if (large && l.centre) groupes.push({ lat: l.centre[1], lon: l.centre[0], rayonKm: large });
    else seules.push(...l.communes!);
  }
  if (seules.length) groupes.unshift({ communes: seules.slice(0, 50) });
  if (groupes.length > LIEUX_MAX) { remarques.push(`Trop de lieux à la fois : seuls ${LIEUX_MAX} sont cherchés. Retirez le rayon ou réduisez la liste.`); groupes.length = LIEUX_MAX; }
  if (veut("rayon") && large) elargi.push(`${fr(large)}\u00a0km autour`);
  if (rayon && rayon > 50) remarques.push("Le rayon est limité à 50\u00a0km par le fournisseur d'annonces.");
  if (rayon && L.lieux.some((l) => l.departement)) remarques.push("Le rayon ne s'applique pas à un département.");
  if (L.autour && !rayon && !veut("rayon")) remarques.push("Pour chercher aussi autour, ajoutez « Rayon autour » à votre projet.");
  if (autres) remarques.push("Une partie du type de bien n'est pas encore couverte : seuls les appartements, maisons et immeubles sont cherchés.");

  const limite = Math.floor(PAR_PAGE / groupes.length);
  const pages = await Promise.all(groupes.map((g, i) => suites && !suites[i] ? null : source({ ...f, ...g, limite, suite: suites?.[i] ?? undefined })));
  const lues = pages.filter((p) => p !== null), ecartes: Record<string, number> = {}, vus = new Set<string>(), biens: Resultat["biens"] = []; let masques = 0;
  for (const b of lues.flatMap((p) => p.biens)) {
    if (vus.has(b.id)) continue; vus.add(b.id);
    if (retires.has(b.id)) { masques++; continue; } // écarté à la main
    const raison = ecarte(b, evites);
    if (raison) { ecartes[raison] = (ecartes[raison] || 0) + 1; continue; }
    const avis = noter(b, { ...attente, neuf: f.neuf === "neuf" }, maintenant);
    biens.push({ ...b, avis });
  }
  classer(biens);

  const compares = new Set(juges(attente, maintenant).map((x) => x.cle)), propositions: Proposition[] = [];
  const bons = biens.filter((b) => b.avis.groupe !== "partiel").length, suite = pages.map((p) => p?.suite ?? null);
  if (!suites && bons < PEU && !suite.some(Boolean)) {
    const p = (cle: Elargi, si: unknown, texte: string) => { if (si && !veut(cle)) propositions.push({ cle, texte }); };
    p("budget", budget, `Budget jusqu'à ${fr(Math.floor((budget || 0) * 1.1))}\u00a0€ (+10\u00a0%)`);
    p("rayon", L.lieux.some((l) => l.centre) && (rayon ?? 0) < 50, `Communes voisines, ${fr(Math.min(50, rayon ? rayon * 2 : 10))}\u00a0km autour`);
    p("surface", k("surface_min")?.importance === "indispensable" && sMin, `Surface à partir de ${fr(Math.floor((n("surface_min") || 0) * 0.9))}\u00a0m²`);
    p("pieces", iP === "indispensable" && (pieces ?? 0) > 1, "Une pièce de moins");
    p("types", types.length === 1 && types[0] !== "immeuble", types[0] === "maison" ? "Appartements aussi" : "Maisons aussi");
  }
  return {
    biens, masques, ecartes, lus: lues.reduce((s, p) => s + p.lus, 0), total: pages.length === 1 ? pages[0]?.total ?? null : null, plafonne: pages.some((p) => p?.plafonne), suite: suite.some(Boolean) ? suite : null,
    lieux: L.lieux.map((l) => l.nom), inconnus: L.inconnus, filtres, elargi, propositions, remarques,
    nonCompares: NON_COMPARES.filter((x) => k(x) && !compares.has(x)).map((x) => CHAMPS[x].nom), aConfirmer: Object.keys(c).filter((x) => concerne(x, parcours) && c[x].origine === "deduit" && JOUENT.includes(x)).map((x) => CHAMPS[x].nom),
  };
}

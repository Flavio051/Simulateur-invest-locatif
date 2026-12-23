// Ventes réelles autour d'un bien : « Demandes de valeurs foncières » géolocalisées, publiées par l'État (Licence Ouverte 2.0).
// Un fichier par commune et par année. Rien n'est estimé à la place d'une vente : trop peu de ventes, pas de chiffre.
// Conditions d'usage : citer la source, ne pas chercher à identifier les personnes, ne pas laisser indexer. Le numéro de rue n'est donc pas gardé.
import { metres } from "./suivi.ts";

export const SOURCE_DVF = { nom: "Demandes de valeurs foncières (DVF), DGFiP", url: "https://explore.data.gouv.fr/immobilier" };
const FICHIERS = "https://files.data.gouv.fr/geo-dvf/latest/csv/", ADRESSES = "https://data.geopf.fr/geocodage/", DELAI = 12000, TAILLE_MAX = 25_000_000;
export type Genre = "appartement" | "maison";
export interface Vente { id: string; le: string; prix: number; surface: number; pieces: number | null; terrain: number | null; voie: string; lon: number | null; lat: number | null; type: Genre }
export interface Comparable { le: string; prix: number; surface: number; pieces: number | null; terrain: number | null; voie: string; prix_m2: number; distance: number | null; lon: number | null; lat: number | null }
export interface Marche {
  etat: "ok" | "peu" | "absent" | "panne"; message: string; commune: string; type: Genre | null;
  comparables: Comparable[]; nombre: number; rayon: number | null; depuis: string; jusqua: string;
  mediane: number | null; bas: number | null; haut: number | null; // € par m² : milieu, et bornes de la moitié centrale des ventes
  estimation: { bas: number; milieu: number; haut: number; fiabilite: "faible" | "moyenne" } | null;
  annees: Array<{ annee: number; mediane: number; nombre: number; partielle: boolean }>; // commune entière, même type de bien
  limites: string[];
}
export const MIN_VENTES = 5, GARDEES = 30;

/** Lit le fichier d'une commune. Une vente n'est gardée que si son prix correspond à un seul logement : un lot de plusieurs biens fausserait le prix au m². */
export function lireVentes(csv: string): Vente[] {
  const lignes = csv.split(/\r?\n/), tete = colonnes(lignes[0] ?? ""), i = Object.fromEntries(tete.map((c, n) => [c, n]));
  for (const c of ["id_mutation", "date_mutation", "nature_mutation", "valeur_fonciere", "type_local", "surface_reelle_bati", "longitude", "latitude"]) if (!(c in i)) throw new Error("colonne absente : " + c);
  const M = new Map<string, string[][]>();
  for (let n = 1; n < lignes.length; n++) { if (!lignes[n]) continue; const c = colonnes(lignes[n]), id = c[i.id_mutation], L = M.get(id); if (L) L.push(c); else M.set(id, [c]); }
  const nb = (v: string | undefined) => { const x = v ? Number(v) : NaN; return Number.isFinite(x) ? x : null; }, V: Vente[] = [];
  for (const [id, L] of M) {
    const c = L[0], prix = nb(c[i.valeur_fonciere]); if (!prix || prix < 1000 || L.some((x) => x[i.nature_mutation] !== "Vente" || x[i.valeur_fonciere] !== c[i.valeur_fonciere])) continue;
    // Une maison revient sur une ligne par nature de terrain : même parcelle, même lot et même surface désignent un seul logement
    const biens = new Map<string, string[]>(); for (const x of L) if (x[i.type_local] && x[i.type_local] !== "Dépendance") biens.set([x[i.id_parcelle], x[i.lot1_numero], x[i.type_local], x[i.surface_reelle_bati], x[i.nombre_pieces_principales]].join("|"), x);
    if (biens.size !== 1) continue;
    const b = [...biens.values()][0], type = b[i.type_local] === "Appartement" ? "appartement" : b[i.type_local] === "Maison" ? "maison" : null, surface = nb(b[i.surface_reelle_bati]);
    if (!type || !surface || surface < 9 || !/^\d{4}-\d{2}-\d{2}$/.test(b[i.date_mutation])) continue;
    const sols = new Map(L.map((x) => [x[i.id_parcelle] + "|" + x[i.nature_culture] + "|" + x[i.surface_terrain], nb(x[i.surface_terrain]) ?? 0])), terrain = [...sols.values()].reduce((s, x) => s + x, 0);
    V.push({ id, le: b[i.date_mutation], prix: Math.round(prix), surface, pieces: nb(b[i.nombre_pieces_principales]), terrain: type === "maison" && terrain ? terrain : null, voie: (b[i.adresse_nom_voie] ?? "").slice(0, 80), lon: nb(b[i.longitude]), lat: nb(b[i.latitude]), type });
  }
  return V;
}
function colonnes(l: string): string[] {
  if (!l.includes('"')) return l.split(",");
  const r: string[] = []; let v = "", dans = false;
  for (let n = 0; n < l.length; n++) { const c = l[n]; if (dans) { if (c === '"') { if (l[n + 1] === '"') { v += c; n++; } else dans = false; } else v += c; } else if (c === '"') dans = true; else if (c === ",") { r.push(v); v = ""; } else v += c; }
  return [...r, v];
}

export const quantile = (L: number[], q: number) => { const T = L.slice().sort((a, b) => a - b), p = (T.length - 1) * q, b = Math.floor(p); return T[b] + (T[Math.min(b + 1, T.length - 1)] - T[b]) * (p - b); };
const m2 = (v: Vente) => v.prix / v.surface, arrondi = (v: number, a: number) => Math.round(v / a) * a;
export interface Cible { type: string; commune: string; surface: number | null; point: { lon: number; lat: number } | null; flou?: boolean }
const vide = (etat: Marche["etat"], message: string, c: Cible): Marche => ({ etat, message, commune: c.commune, type: null, comparables: [], nombre: 0, rayon: null, depuis: "", jusqua: "", mediane: null, bas: null, haut: null, estimation: null, annees: [], limites: [] });

/** Compare un bien aux ventes de sa commune : même type, surface proche, trois dernières années publiées, au plus près possible. */
export function comparer(toutes: Vente[], c: Cible): Marche {
  const type = c.type as Genre, memes = toutes.filter((v) => v.type === type);
  if (!memes.length) return vide("peu", "Aucune vente de ce type de bien n'est publiée dans la commune sur la période.", c);
  // Ventes entre proches, parts ou erreurs de saisie : un prix au m² très loin de tous les autres est écarté
  const centre = quantile(memes.map(m2), 0.5), V = memes.filter((v) => m2(v) >= centre / 4 && m2(v) <= centre * 4), dates = V.map((v) => v.le).sort(), jusqua = dates.at(-1)!, annee = +jusqua.slice(0, 4);
  const annees = [...new Set(V.map((v) => +v.le.slice(0, 4)))].sort().flatMap((a) => { const L = V.filter((v) => +v.le.slice(0, 4) === a); return L.length >= MIN_VENTES ? [{ annee: a, mediane: Math.round(quantile(L.map(m2), 0.5)), nombre: L.length, partielle: (a === annee && jusqua < a + "-12-01") || (a === +dates[0].slice(0, 4) && dates[0] > a + "-02-01") }] : []; });
  const debut = `${annee - 3}${jusqua.slice(4)}`, marge = c.surface ? Math.max(8, c.surface * 0.25) : Infinity;
  const proches = V.filter((v) => v.le >= debut && (!c.surface || Math.abs(v.surface - c.surface) <= marge)).map((v) => ({ v, d: c.point && v.lon !== null && v.lat !== null ? metres(c.point, { lon: v.lon, lat: v.lat }) : null }));
  let choisis = proches, rayon: number | null = null;
  if (c.point) for (const r of c.flou ? [1000, 2000, 5000] : [300, 500, 1000, 2000, 5000]) { const L = proches.filter((x) => x.d !== null && x.d <= r); if (L.length >= 10 || (r === 5000 && L.length >= MIN_VENTES)) { choisis = L; rayon = r; break; } }
  const tri = choisis.slice().sort((a, b) => a.d !== null && b.d !== null ? a.d - b.d : a.v.le < b.v.le ? 1 : -1), P = choisis.map((x) => m2(x.v)), assez = P.length >= MIN_VENTES;
  const [bas, mediane, haut] = assez ? [0.25, 0.5, 0.75].map((q) => Math.round(quantile(P, q))) : [null, null, null];
  const limites = [
    "Une vente passée ne dit rien de l'état du logement, de l'étage, de la vue ni des travaux.",
    rayon ? `Les distances partent de la position donnée${c.flou ? ", volontairement floue dans l'annonce" : ""}.` : "Sans position exacte, les ventes de toute la commune sont comparées.",
    `La dernière vente publiée ici date du ${jusqua.split("-").reverse().join("/")} : l'État publie avec plusieurs mois de retard.`,
    "L'évolution des prix de la commune ne donne pas la variation de valeur de ce bien.",
  ];
  return {
    etat: assez ? "ok" : "peu", message: assez ? "" : `Seulement ${choisis.length === 0 ? "aucune vente comparable" : choisis.length === 1 ? "une vente comparable" : choisis.length + " ventes comparables"} : pas assez pour donner un prix médian ou une fourchette.`.replace("Seulement aucune", "Aucune"),
    commune: c.commune, type, nombre: choisis.length, rayon, depuis: debut, jusqua, mediane, bas, haut,
    comparables: tri.slice(0, GARDEES).map(({ v, d }) => ({ le: v.le, prix: v.prix, surface: v.surface, pieces: v.pieces, terrain: v.terrain, voie: v.voie, prix_m2: Math.round(m2(v)), distance: d, lon: v.lon, lat: v.lat })),
    estimation: assez && c.surface ? { bas: arrondi(bas! * c.surface, 1000), milieu: arrondi(mediane! * c.surface, 1000), haut: arrondi(haut! * c.surface, 1000), fiabilite: P.length >= 15 && rayon !== null && rayon <= 1000 && !c.flou ? "moyenne" : "faible" } : null,
    annees, limites,
  };
}

/** Paris, Lyon et Marseille sont publiés par arrondissement : le code de la ville entière n'a pas de fichier. */
const ENTIERES = ["75056", "69123", "13055"];
export async function marche(c: Cible, appel: typeof fetch = fetch, maintenant = new Date()): Promise<Marche> {
  if (c.type !== "appartement" && c.type !== "maison") return vide("absent", "Les ventes publiées ne permettent une comparaison fiable que pour un appartement ou une maison.", c);
  if (!c.commune) return vide("absent", "Indiquez la commune du bien pour chercher les ventes proches.", c);
  if (/^(57|67|68|976)/.test(c.commune)) return vide("absent", "L'État ne publie pas ces ventes en Alsace, en Moselle et à Mayotte. Demandez des références à un notaire.", c);
  let code = c.commune;
  if (ENTIERES.includes(code)) {
    if (c.point) code = (await placer({ point: c.point }, appel).catch(() => null))?.commune ?? code;
    if (ENTIERES.includes(code)) return vide("absent", "Précisez l'arrondissement ou l'adresse : les ventes de cette ville sont publiées par arrondissement.", c);
  }
  const dep = /^97/.test(code) ? code.slice(0, 3) : code.slice(0, 2), an = maintenant.getFullYear();
  let pannes = 0;
  const lire = async (a: number) => {
    try {
      const r = await appel(`${FICHIERS}${a}/communes/${dep}/${code}.csv`, { signal: AbortSignal.timeout(DELAI) });
      if (r.status === 404) { await r.body?.cancel(); return []; } // aucune vente cette année-là, ou année pas encore publiée
      if (!r.ok || +(r.headers.get("content-length") ?? 0) > TAILLE_MAX) { await r.body?.cancel(); throw new Error("statut " + r.status); }
      return lireVentes(await r.text());
    } catch (e) { pannes++; console.warn("dvf", a, e instanceof Error ? e.message.slice(0, 80) : "erreur"); return []; }
  };
  const V = (await Promise.all([0, 1, 2, 3, 4, 5].map((n) => lire(an - n)))).flat();
  // Une année manquante fausserait la médiane sans que rien ne le montre
  if (pannes) return vide("panne", "Le service des ventes publiées ne répond pas pour l'instant. Réessayez plus tard.", c);
  return comparer(V, { ...c, commune: code });
}

/* ---------- Adresse d'un bien saisi à la main ---------- */
export interface Place { commune: string; ville: string; adresse: string; lon: number; lat: number; precision: "point" | "secteur" | "commune" }
export async function placer(q: { texte: string } | { point: { lon: number; lat: number } }, appel: typeof fetch = fetch): Promise<Place | null> {
  const p = new URLSearchParams("texte" in q ? { q: q.texte, limit: "1" } : { lon: String(q.point.lon), lat: String(q.point.lat), limit: "1" });
  const r = await appel(`${ADRESSES}${"texte" in q ? "search" : "reverse"}?${p}`, { signal: AbortSignal.timeout(7000) });
  if (!r.ok) { await r.body?.cancel(); throw new Error("adresses " + r.status); }
  const f = (await r.json())?.features?.[0], x = f?.properties, g = f?.geometry?.coordinates;
  if (!x || !Array.isArray(g) || !/^(\d{5}|2[AB]\d{3})$/.test(x.citycode ?? "") || ("texte" in q && !(x.score >= 0.5))) return null; // adresse incertaine : la personne la précise
  const genre = x.type === "housenumber" ? "point" : x.type === "municipality" ? "commune" : "secteur";
  return { commune: x.citycode, ville: String(x.city ?? "").slice(0, 80), adresse: genre === "commune" ? "" : String(x.label ?? "").slice(0, 200), lon: +g[0], lat: +g[1], precision: genre };
}

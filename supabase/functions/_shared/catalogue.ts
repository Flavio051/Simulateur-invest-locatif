// Annonces d'un fournisseur sous contrat, Regroupe Immo. Aucun site immobilier n'est lu directement.
// Contrat : https://api.regroupe-immo.fr/v1/openapi.json (version 1.1.0) et https://dev.regroupe-immo.fr/docs/rechercher
export interface AnnonceCatalogue { texte: string; titre: string; url: string; photos: string[]; publieLe: string | null }

const FRAGMENTS: Array<[string, string, string]> = [
  ["price", "Prix affiché : ", " €"], ["surface", "Surface habitable : ", " m²"], ["surface_terrain", "Terrain : ", " m²"], ["rooms", "Pièces : ", ""],
  ["bedrooms", "Chambres : ", ""], ["construction_year", "Année de construction : ", ""], ["dpe_letter", "DPE : ", ""], ["ges_letter", "GES : ", ""], ["property_type", "Type : ", ""],
];

// deno-lint-ignore no-explicit-any
export function versTexte(l: any, lien: string): AnnonceCatalogue {
  const lignes = [String(l.title || "")];
  for (const [k, avant, apres] of FRAGMENTS) if (l[k] != null && l[k] !== "") lignes.push(avant + l[k] + apres);
  if (l.commune?.name) lignes.push("Commune : " + l.commune.name);
  if (l.raw_address) lignes.push("Adresse : " + l.raw_address);
  if (l.facts?.floor != null) lignes.push("Étage : " + l.facts.floor);
  if (l.description) lignes.push("", String(l.description));
  return {
    texte: lignes.filter((x, i) => x || i > 0).join("\n"), titre: String(l.title || "").slice(0, 140), url: lien,
    photos: (Array.isArray(l.photos) ? l.photos : []).filter((u: unknown) => typeof u === "string" && u.startsWith("https://")).slice(0, 20),
    publieLe: l.facts?.published_at || l.on_sale_since || null,
  };
}

export class ErreurCatalogue extends Error { constructor(message: string, readonly statut = 503) { super(message); } }

// deno-lint-ignore no-explicit-any
async function appeler(chemin: string, cle: string, appel: typeof fetch): Promise<any | null> {
  const r = await appel("https://api.regroupe-immo.fr/v1" + chemin, { headers: { Authorization: "Bearer " + cle }, signal: AbortSignal.timeout(15000) });
  if (r.ok) return await r.json();
  await r.body?.cancel();
  if (r.status === 404) return null;
  if (r.status === 400) throw new ErreurCatalogue("Regroupe Immo n'a pas compris cette recherche. Vérifie le lieu et les filtres.", 422);
  if (r.status === 401) throw new ErreurCatalogue("Regroupe Immo refuse la clé : vérifie REGROUPE_IMMO_API_KEY.");
  if (r.status === 402 || r.status === 403) throw new ErreurCatalogue("Accès refusé par Regroupe Immo : l'essai est peut-être terminé, ou ses annonces épuisées.");
  if (r.status === 429) throw new ErreurCatalogue("Trop de recherches d'affilée, ou quota du jour atteint chez Regroupe Immo.");
  throw new ErreurCatalogue("Regroupe Immo ne répond pas (" + r.status + ").");
}

export async function lireLien(lien: string, cle: string, appel: typeof fetch = fetch): Promise<AnnonceCatalogue | null> {
  const j = await appeler("/listings/lookup?url=" + encodeURIComponent(lien), cle, appel);
  return j?.listing ? versTexte(j.listing, lien) : null;
}

export interface Bien {
  id: string; titre: string; type: string; categorie: string; // categorie : mot du fournisseur ; type : à lire
  prix: number; surface: number | null; pieces: number | null; ville: string; dpe: string | null; photo: string; sources: string[]; depuis: string | null; prixM2: number | null;
  chambres: number | null; terrain: number | null; annee: number | null; commune: string;
  travaux: "none" | "light" | "moderate" | "heavy" | null; exterieur: "none" | "balcon" | "loggia" | "terrasse" | "jardin" | null;
  position: { lon: number; lat: number; precision: string } | null; baisse: { pct: number; jours: number | null } | null;
}
export interface Fiche extends Bien { texte: string; description: string; photos: string[]; liens: Array<{ site: string; url: string }>; retire: boolean }
export const TYPES = ["appartement", "maison", "immeuble"]; // logements : la recherche simple et le moteur de calcul s'y limitent
export const TOUS_TYPES = [...TYPES, "terrain", "bureau", "local_commercial", "local_activite", "fonds_de_commerce", "parking"];
const NOMS: Record<string, string> = { local_activite: "local d'activité", autre: "bien" };
export const PAR_PAGE = 20;

const nb = (v: unknown) => typeof v === "number" && Number.isFinite(v) ? v : null;
const lettre = (v: unknown) => typeof v === "string" && /^[A-G]$/.test(v) ? v : null;
const parmi = <T extends string>(v: unknown, L: readonly T[]) => L.includes(v as T) ? v as T : null;
const sur = (v: unknown): v is string => typeof v === "string" && /^https:\/\//.test(v);
// deno-lint-ignore no-explicit-any
function versBien(l: any): Bien {
  const categorie = String(l.property_type || "autre"), type = NOMS[categorie] ?? categorie.replace(/_/g, " "), terrain = nb(l.surface_terrain), aVendre = nb(l.price);
  return {
    id: String(l.id), type, categorie, prix: nb(l.price) ?? 0, surface: nb(l.surface), pieces: nb(l.rooms), prixM2: categorie === "terrain" ? (terrain && aVendre ? Math.round(aVendre / terrain * 100) / 100 : null) : nb(l.price_per_sqm), ville: String(l.commune?.name || ""), dpe: lettre(l.dpe_letter),
    titre: String(l.title || "").slice(0, 140) || type[0].toUpperCase() + type.slice(1), photo: (Array.isArray(l.photos) ? l.photos : []).find(sur) || "",
    // deno-lint-ignore no-explicit-any
    sources: (Array.isArray(l.sources) ? l.sources : []).map((x: any) => String(x?.name || "")).filter(Boolean), depuis: typeof l.on_sale_since === "string" ? l.on_sale_since : null,
    chambres: nb(l.bedrooms), terrain, annee: nb(l.construction_year), commune: String(l.commune?.code || ""),
    travaux: parmi(l.works_needed, ["none", "light", "moderate", "heavy"] as const), exterieur: parmi(l.outdoor_space, ["none", "balcon", "loggia", "terrasse", "jardin"] as const),
    position: nb(l.position?.lon) !== null && nb(l.position?.lat) !== null ? { lon: l.position.lon, lat: l.position.lat, precision: String(l.position.precision || "") } : null,
    baisse: (nb(l.price_drop?.pct) ?? 0) !== 0 ? { pct: Math.abs(l.price_drop.pct), jours: nb(l.price_drop.days_ago) } : null,
  };
}

// Traduit la demande du navigateur en paramètres du fournisseur. Rien d'autre que ces filtres ne lui est transmis.
// deno-lint-ignore no-explicit-any
export function parametres(d: any): URLSearchParams | null {
  const q = new URLSearchParams({ limit: String(Number.isInteger(d.limite) && d.limite > 0 && d.limite < PAR_PAGE ? d.limite : PAR_PAGE), sort: "recent" });
  // Ventes dont le prix ou le bail ne se compare pas à un achat classique
  for (const k of ["viager", "nue_propriete", "encheres", "sous_compromis", "residence_geree", "habitat_leger"]) q.set(k, "exclude");
  const communes = (Array.isArray(d.communes) ? d.communes : []).filter((c: unknown) => typeof c === "string" && /^(\d{5}|2[AB]\d{3})$/.test(c)).slice(0, 50);
  const borne = (v: unknown, max: number) => typeof v === "number" && v > 0 && v <= max ? v : null;
  if (Number.isFinite(d.lat) && Number.isFinite(d.lon) && Math.abs(d.lat) <= 90 && Math.abs(d.lon) <= 180 && borne(d.rayonKm, 50)) {
    q.set("lat", String(d.lat)); q.set("lon", String(d.lon)); q.set("radius_m", String(Math.max(100, Math.round(d.rayonKm * 1000))));
  } else if (communes.length) q.set("commune", communes.join(","));
  else if (typeof d.departement === "string" && /^(\d{2,3}|2[AB])$/.test(d.departement)) q.set("departement", d.departement);
  else return null;
  // Neuf : programmes et maisons à construire, selon le classement du fournisseur
  if (d.neuf === "neuf" || d.neuf === "ancien") q.set("neuf", d.neuf === "neuf" ? "only" : "exclude");
  const types = TOUS_TYPES.filter((t) => Array.isArray(d.types) && d.types.includes(t));
  q.set("property_type", TYPES.includes(d.type) ? d.type : (types.length ? types : TYPES).join(","));
  for (const [k, v, max, entier] of [["min_price", d.prixMin, 5e7, true], ["max_price", d.prixMax, 5e7, true], ["min_surface", d.surfaceMin, 1e5, false], ["max_surface", d.surfaceMax, 1e5, false], ["min_surface_terrain", d.terrainMin, 1e7, false], ["max_surface_terrain", d.terrainMax, 1e7, false], ["min_rooms", d.piecesMin, 50, true]] as const) {
    const n = borne(v, max); if (n) q.set(k, String(entier ? Math.max(1, Math.round(n)) : n));
  }
  if (d.constructible === true) q.set("non_constructible", "exclude"); // classement du fournisseur, sans valeur officielle
  if (typeof d.suite === "string" && d.suite && d.suite.length <= 512) q.set("cursor", d.suite);
  return q;
}

export async function chercher(q: URLSearchParams, dpeMax: string | null, cle: string, appel: typeof fetch = fetch) {
  const j = await appeler("/listings?" + q, cle, appel);
  if (!Array.isArray(j?.data)) throw new ErreurCatalogue("Réponse de Regroupe Immo illisible.", 502);
  const lus: Bien[] = j.data.map(versBien).filter((b: Bien) => b.prix > 0);
  // Le fournisseur ne filtre pas sur le DPE : c'est fait ici, page par page
  const biens = dpeMax ? lus.filter((b) => b.dpe !== null && b.dpe <= dpeMax) : lus;
  return { biens, lus: lus.length, total: nb(j.total), plafonne: j.total_capped === true, suite: typeof j.next_cursor === "string" ? j.next_cursor : null };
}

// deno-lint-ignore no-explicit-any
function versFiche(l: any): Fiche {
  // deno-lint-ignore no-explicit-any
  const liens = (Array.isArray(l.urls) ? l.urls : []).filter((u: any) => sur(u?.url)).map((u: any) => ({ site: String(u.source?.name || "Annonce"), url: u.url }));
  const t = versTexte(l, liens[0]?.url || "");
  return { ...versBien(l), texte: t.texte, description: String(l.description || "").slice(0, 20000), photos: t.photos, liens, retire: !!l.delisted_at };
}
export async function lireFiche(id: string, cle: string, appel: typeof fetch = fetch): Promise<Fiche | null> {
  const l = await appeler("/listings/" + encodeURIComponent(id), cle, appel);
  return l && versFiche(l);
}

/** Une annonce suivie : sa fiche, et de quoi reconstituer son historique (voir suivi.ts). */
// deno-lint-ignore no-explicit-any
export interface Releve { fiche: Fiche & { adresse: string; etage: number | null; reference: string }; brut: { fiche: any; historique: any | null } }
// deno-lint-ignore no-explicit-any
async function versReleve(l: any, cle: string, appel: typeof fetch): Promise<Releve> {
  // Sans historique (droit absent, panne), la fiche donne déjà les prix datés : le suivi continue avec eux
  const historique = await appeler("/listings/" + encodeURIComponent(String(l.id)) + "/history", cle, appel).catch((e) => { console.warn("historique", e instanceof Error ? e.message.slice(0, 80) : "erreur"); return null; });
  return { fiche: { ...versFiche(l), adresse: typeof l.raw_address === "string" ? l.raw_address : "", etage: nb(l.facts?.floor), reference: typeof l.facts?.reference === "string" ? l.facts.reference.slice(0, 60) : "" }, brut: { fiche: l, historique } };
}
export async function releverAnnonce(id: string, cle: string, appel: typeof fetch = fetch): Promise<Releve | null> {
  const l = await appeler("/listings/" + encodeURIComponent(id), cle, appel);
  return l && await versReleve(l, cle, appel);
}
export async function releverLien(lien: string, cle: string, appel: typeof fetch = fetch): Promise<Releve | null> {
  const j = await appeler("/listings/lookup?url=" + encodeURIComponent(lien), cle, appel);
  return j?.listing?.id ? await versReleve(j.listing, cle, appel) : null;
}

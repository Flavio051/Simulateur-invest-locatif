// Du texte libre (« Reims, Tinqueux ou la Marne ») à des lieux précis. Un nom inconnu est signalé, jamais remplacé par le plus ressemblant.
import { ErreurCatalogue } from "./catalogue.ts";

export interface Lieu { nom: string; communes?: string[]; departement?: string; centre?: [number, number] }
export interface Lieux { lieux: Lieu[]; inconnus: string[]; autour: boolean }

const DEPARTEMENTS = "01 Ain|02 Aisne|03 Allier|04 Alpes-de-Haute-Provence|05 Hautes-Alpes|06 Alpes-Maritimes|07 Ardèche|08 Ardennes|09 Ariège|10 Aube|11 Aude|12 Aveyron|13 Bouches-du-Rhône|14 Calvados|15 Cantal|16 Charente|17 Charente-Maritime|18 Cher|19 Corrèze|2A Corse-du-Sud|2B Haute-Corse|21 Côte-d'Or|22 Côtes-d'Armor|23 Creuse|24 Dordogne|25 Doubs|26 Drôme|27 Eure|28 Eure-et-Loir|29 Finistère|30 Gard|31 Haute-Garonne|32 Gers|33 Gironde|34 Hérault|35 Ille-et-Vilaine|36 Indre|37 Indre-et-Loire|38 Isère|39 Jura|40 Landes|41 Loir-et-Cher|42 Loire|43 Haute-Loire|44 Loire-Atlantique|45 Loiret|46 Lot|47 Lot-et-Garonne|48 Lozère|49 Maine-et-Loire|50 Manche|51 Marne|52 Haute-Marne|53 Mayenne|54 Meurthe-et-Moselle|55 Meuse|56 Morbihan|57 Moselle|58 Nièvre|59 Nord|60 Oise|61 Orne|62 Pas-de-Calais|63 Puy-de-Dôme|64 Pyrénées-Atlantiques|65 Hautes-Pyrénées|66 Pyrénées-Orientales|67 Bas-Rhin|68 Haut-Rhin|69 Rhône|70 Haute-Saône|71 Saône-et-Loire|72 Sarthe|73 Savoie|74 Haute-Savoie|75 Paris|76 Seine-Maritime|77 Seine-et-Marne|78 Yvelines|79 Deux-Sèvres|80 Somme|81 Tarn|82 Tarn-et-Garonne|83 Var|84 Vaucluse|85 Vendée|86 Vienne|87 Haute-Vienne|88 Vosges|89 Yonne|90 Territoire de Belfort|91 Essonne|92 Hauts-de-Seine|93 Seine-Saint-Denis|94 Val-de-Marne|95 Val-d'Oise|971 Guadeloupe|972 Martinique|973 Guyane|974 La Réunion|976 Mayotte"
  .split("|").map((x) => { const i = x.indexOf(" "); return { code: x.slice(0, i), nom: x.slice(i + 1) }; });
// Premier code d'arrondissement moins un, et nombre d'arrondissements
const VILLES: Record<string, [string, number, number]> = { paris: ["Paris", 75100, 20], lyon: ["Lyon", 69380, 9], marseille: ["Marseille", 13200, 16] };

export const plat = (t: string) => t.toLowerCase().replace(/œ/g, "oe").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[’'\-]/g, " ").replace(/\s+/g, " ").trim();
const nomPlat = (t: string) => plat(t).replace(/\bst\b/g, "saint").replace(/\bste\b/g, "sainte");
const AUTOUR = /\b(autour|alentours?|environs|agglomeration|agglo|proche|pres|peripherie|metropole|couronne|region|secteur)\b/;
const AVANT = /^(?:(?:à|a|au|aux|sur|dans|vers|en|ou|et|autour|proche|près|environs|alentours|les environs|les alentours|agglomération|agglo|périphérie|métropole|secteur|région|la région|le secteur|l['’]agglomération|la ville|ville|le département|département|tout|toute|du côté|centre|centre-ville|le centre|le centre-ville)(?:\s+(?:de la|de l['’]|du|des|de|d['’]|à))?\s+)+/i;
const APRES = /\s+(?:centre|centre[- ]ville|hyper[- ]centre|ville|et alentours|alentours|environs)$/i;

export const departementDe = (commune: string) => /^97/.test(commune) ? commune.slice(0, 3) : commune.slice(0, 2);

export async function lireLieux(texte: string, appel: typeof fetch = fetch): Promise<Lieux> {
  const r: Lieux = { lieux: [], inconnus: [], autour: AUTOUR.test(plat(texte)) }, vus = new Set<string>();
  const morceaux = texte.split(/[,;/\n]| (?:et|ou|puis) /i).map((x) => x.trim()).filter(Boolean).slice(0, 12);
  const trouves = await Promise.all(morceaux.map(async (brut) => {
    if (!plat(brut).replace(new RegExp(AUTOUR, "g"), "").replace(/\b(ses|ces|les|leurs|son|sa|la|l|en|de|d|a)\b/g, "").trim()) return null; // « et ses alentours »
    return { brut, lieu: await unLieu(brut, appel) };
  }));
  for (const t of trouves) {
    if (!t) continue;
    if (!t.lieu) { r.inconnus.push(t.brut.slice(0, 60)); continue; }
    if (!vus.has(t.lieu.nom)) { vus.add(t.lieu.nom); r.lieux.push(t.lieu); }
  }
  return r;
}

async function unLieu(brut: string, appel: typeof fetch): Promise<Lieu | null> {
  const demandeDep = /d[ée]partement/i.test(brut);
  const code = brut.match(/\b(\d{5})\b/)?.[1], dep = brut.match(/(?:^|[\s(])(\d{2}|97\d|2[ab])\)?$/i)?.[1]?.toUpperCase();
  let nom = brut.replace(/\(.*?\)/g, " ").replace(/\b\d{5}\b/g, " ").replace(/\s+/g, " ").trim().replace(AVANT, "").replace(APRES, "").trim();
  const arr = nomPlat(nom).match(/^(paris|lyon|marseille) (\d{1,2}) ?(?:er|e|eme|ieme)?(?: arrondissement| arr)?$/);
  if (arr) {
    const [ville, base, max] = VILLES[arr[1]], n = +arr[2];
    return n >= 1 && n <= max ? { nom: `${ville} ${n}${n === 1 ? "er" : "e"}`, communes: [String(base + n)] } : null;
  }
  const parCode = dep && DEPARTEMENTS.find((d) => d.code === dep);
  nom = nom.replace(/\s*(?:\d{2,3}|2[ab])$/i, "").trim();
  if (parCode && (!nom || nomPlat(nom) === nomPlat(parCode.nom) || /^d[ée]partement$/i.test(nom))) return { nom: `${parCode.nom} (${parCode.code})`, departement: parCode.code };
  const parNom = DEPARTEMENTS.find((d) => nomPlat(d.nom) === nomPlat(nom).replace(/^(la|le|les|l) /, "") || nomPlat(d.nom) === nomPlat(nom));
  if (demandeDep && parNom) return { nom: `${parNom.nom} (${parNom.code})`, departement: parNom.code };
  if (!nom && !code) return null;
  const L = await communes(code ? { codePostal: code } : { nom: nomPlat(nom), boost: "population", limit: "15" }, appel);
  // Nom exact seulement ; entre homonymes, la plus peuplée d'abord, et le département est affiché
  const memes = L.filter((c) => (!nom || nomPlat(c.nom) === nomPlat(nom)) && (!dep || c.codeDepartement === dep));
  const c = memes[0];
  if (code && c) {
    const n = +code, a = n > 75000 && n <= 75020 ? n + 100 : n === 75116 ? n : n > 69000 && n <= 69009 ? n + 380 : n > 13000 && n <= 13016 ? n + 200 : 0;
    return { nom: memes.length > 1 ? `${memes.length} communes (${code})` : `${c.nom} (${code})`, communes: a ? [String(a)] : memes.map((x) => x.code), centre: c.centre?.coordinates };
  }
  if (c) return { nom: `${c.nom} (${c.codeDepartement})`, communes: [c.code], centre: c.centre?.coordinates };
  return parNom && !code ? { nom: `${parNom.nom} (${parNom.code})`, departement: parNom.code } : null;
}

interface Commune { nom: string; code: string; codeDepartement: string; centre?: { coordinates: [number, number] } }
async function communes(q: Record<string, string>, appel: typeof fetch): Promise<Commune[]> {
  try {
    const r = await appel("https://geo.api.gouv.fr/communes?" + new URLSearchParams({ fields: "nom,code,centre,codeDepartement", ...q }), { signal: AbortSignal.timeout(8000) });
    if (!r.ok) throw 0;
    const L = await r.json();
    if (!Array.isArray(L)) throw 0;
    return L;
  } catch { throw new ErreurCatalogue("Le service public des communes ne répond pas. Réessayez dans un instant."); }
}

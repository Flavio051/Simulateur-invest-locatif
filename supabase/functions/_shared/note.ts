// La note d'un bien sur 100 : une règle fixe, sans IA. Indispensable compte 3, important 2, souhaité 1 ;
// presque respecté compte pour moitié ; une information inconnue n'est pas comptée ; un critère rédhibitoire écarte le bien.
// La note mesure l'accord avec le projet. L'état du bien, sa rentabilité, ses risques et la fiabilité des données sont donnés à part.
import { type Bien, TYPES as LOGEMENTS } from "./catalogue.ts";
import { departementDe, type Lieu, plat } from "./lieux.ts";
import { concerne, nomDe, type Criteres, type Importance, type Parcours } from "./projet.ts";

export type Statut = "ok" | "presque" | "non" | "inconnu";
export interface Point { cle: string; nom: string; importance: Importance; statut: Statut; detail: string; points: number; sur: number }
export type Groupe = "exact" | "verifier" | "partiel";
export interface Note {
  note: number | null; points: number; sur: number; groupe: Groupe; criteres: Point[]; atouts: string[]; attention: string[]; averifier: string[];
  donnees: { connues: number; sur: number; manque: string[]; jours: number | null };
}
export interface Attente { parcours: Parcours; criteres: Criteres; lieux: Lieu[]; types: string[]; rayon: number | null; evites: Evites; neuf?: boolean /* seuls des biens classés neufs par le fournisseur ont été demandés */ }
export interface Evites { travaux: Array<Bien["travaux"]>; dpe: string[]; sansExterieur: boolean; averifier: string[] }

const POIDS: Record<string, number> = { indispensable: 3, important: 2, souhaite: 1 };
const fr = (n: number, d = 0) => n.toLocaleString("fr-FR", { maximumFractionDigits: d }).replace(/[\u202f\u00a0]/g, "\u00a0");
const pct = (n: number) => fr(Math.max(0.1, n * 100), n < 0.1 ? 1 : 0) + "\u00a0%";
const MARGE = 0.1; // « presque » : à 10 % près
const TRAVAUX = ["none", "light", "moderate", "heavy"], NOM_TRAVAUX = ["aucuns travaux signalés", "travaux légers", "travaux moyens", "travaux lourds"];
const EXTERIEURS = ["jardin", "terrasse", "balcon", "loggia"];

/** Seul un critère donné ou confirmé par la personne compte. Une déduction de l'IA attend sa confirmation. */
export const compte = (c: Criteres, k: string, p: Parcours) => c[k] && concerne(k, p) && c[k].origine !== "deduit" ? c[k] : null;

export function distanceKm(a: [number, number], b: [number, number]) {
  const r = Math.PI / 180, h = Math.sin((b[1] - a[1]) * r / 2) ** 2 + Math.cos(a[1] * r) * Math.cos(b[1] * r) * Math.sin((b[0] - a[0]) * r / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}
// Une annonce parisienne peut porter le code de son arrondissement
const memeCommune = (voulue: string, code: string) => voulue === code || (voulue === "75056" && code.startsWith("751")) || (voulue === "69123" && /^6938\d$/.test(code)) || (voulue === "13055" && /^132\d\d$/.test(code));

/** Extérieurs demandés dans un texte libre : null si le texte ne se lit pas sans risque d'erreur. */
export function exterieursVoulus(t: string): string[] | null {
  const p = plat(t);
  if (/\b(non|pas|sans|aucun|peu importe|indifferent)\b/.test(p)) return null;
  const L = EXTERIEURS.filter((x) => p.includes(x));
  return L.length ? L : /\bexterieur|^oui\b/.test(p) ? EXTERIEURS : null;
}

/** « À éviter absolument » : ce qui se vérifie dans les données écarte le bien, le reste est rappelé comme à vérifier. */
export function lireEvites(t: string): Evites {
  const r: Evites = { travaux: [], dpe: [], sansExterieur: false, averifier: [] };
  if (/\b(sauf|accept|possible|ok)/.test(plat(t))) return { ...r, averifier: [t.trim()] }; // « pas de travaux, sauf légers » : une exception ne se devine pas
  const dpe = /\bdpe\s*(?:classe[sé]*\s*)?([a-g])\b((?:\s*(?:,|et|ou|\/)\s*[a-g]\b)*)/gi;
  const reste = t.replace(dpe, (_m, a, b) => { r.dpe.push(...(a + " " + b).toUpperCase().match(/\b[A-G]\b/g)!); return ","; });
  for (const brut of reste.split(/[,;.\n]| (?:et|ou|ni) /i).map((x) => x.trim()).filter(Boolean)) {
    const p = plat(brut);
    if (/^(pas de |pas d |les |des |le |la |un |une |de |en |vente en |sous )*(viagers?|encheres|compromis|residences? (de services?|gerees?)|nue propriete)$/.test(p)) continue; // déjà exclus de toutes les recherches
    else if (/passoires?\b/.test(p)) r.dpe.push("F", "G");
    else if (/^(pas de |pas d |les |des |de |trop de )*(gros |grands |lourds )?(travaux|renovations?)( lourds| importants| a prevoir)?$/.test(p)) r.travaux.push(...(/gros|grand|lourd|important|trop/.test(p) ? ["heavy"] : ["light", "moderate", "heavy"]) as Evites["travaux"]);
    else if (/^(sans|absence d) (aucun )?exterieur$/.test(p)) r.sansExterieur = true;
    else r.averifier.push(brut);
  }
  return r;
}

// Mêmes dates que le simulateur, décalées en outre-mer
function interdit(b: Bien) {
  const dom = b.commune.startsWith("97"), an = b.dpe === "G" ? (dom ? 2028 : 2025) : dom ? 2031 : 2028;
  return an === 2025 ? "location interdite sans travaux" : `location interdite sans travaux à partir de ${an}`;
}

/** Raison d'écarter le bien, ou null. Une information inconnue n'écarte jamais. */
export function ecarte(b: Bien, e: Evites): string | null {
  if (b.travaux && e.travaux.includes(b.travaux)) return "travaux";
  if (b.dpe && e.dpe.includes(b.dpe)) return "DPE " + b.dpe;
  return e.sansExterieur && b.exterieur === "none" ? "sans extérieur" : null;
}

type Avis = [Statut, string];
const inconnu = (t: string): Avis => ["inconnu", t];
function plafond(v: number | null, max: number, quoi: string, unite: string, trop: string): Avis {
  if (v === null) return inconnu(quoi + " non précisé dans l'annonce");
  return v <= max ? ["ok", `${quoi} : ${fr(v, 1)}${unite}, dans la limite`] : [v <= max * (1 + MARGE) ? "presque" : "non", `${trop} de ${pct(v / max - 1)}`];
}
function plancher(v: number | null, min: number, quoi: string, unite: string): Avis {
  if (v === null) return inconnu(`${quoi} non précisée dans l'annonce`);
  return v >= min ? ["ok", `${quoi} : ${fr(v, 1)}${unite}`] : [v >= min * (1 - MARGE) ? "presque" : "non", `${quoi} : ${fr(v, 1)}${unite} pour ${fr(min, 1)}${unite} demandés`];
}
function aumoins(v: number | null, min: number, mot: string): Avis {
  if (v === null) return inconnu(`Nombre de ${mot}s non précisé dans l'annonce`);
  const t = `${fr(v)}\u00a0${mot}${v > 1 ? "s" : ""}`;
  return v >= min ? ["ok", t] : [min >= 3 && v === min - 1 ? "presque" : "non", `${t} pour ${fr(min)} demandée${min > 1 ? "s" : ""}`];
}
/** Vente : une annonce ressemble au bien si sa surface est proche. */
function proche(v: number | null, bien: number): Avis {
  if (v === null) return inconnu("Surface non précisée dans l'annonce");
  const e = Math.abs(v / bien - 1);
  return [e <= MARGE ? "ok" : e <= 2 * MARGE ? "presque" : "non", `Surface : ${fr(v, 1)}\u00a0m², pour ${fr(bien, 1)}\u00a0m² chez vous`];
}
function memesPieces(v: number | null, bien: number): Avis {
  if (v === null) return inconnu("Nombre de pièces non précisé dans l'annonce");
  return [v === bien ? "ok" : Math.abs(v - bien) === 1 ? "presque" : "non", `${fr(v)}\u00a0pièce${v > 1 ? "s" : ""}, pour ${fr(bien)} chez vous`];
}
const superficie = (b: Bien) => b.categorie === "terrain" ? b.terrain : b.surface;
function situation(b: Bien, a: Attente): Avis {
  const ou = b.ville || "Commune inconnue";
  if (a.lieux.some((l) => l.communes?.some((c) => memeCommune(c, b.commune)) || (l.departement && b.commune && departementDe(b.commune) === l.departement))) return ["ok", `Situé à ${ou}`];
  const centres = a.lieux.flatMap((l) => l.centre ? [{ c: l.centre, nom: l.nom }] : []);
  if (!b.position || !centres.length) return b.commune ? ["presque", `${ou}, hors des communes demandées`] : inconnu("Commune non précisée dans l'annonce");
  const [d, nom] = centres.map((x) => [distanceKm(x.c, [b.position!.lon, b.position!.lat]), x.nom] as const).sort((x, y) => x[0] - y[0])[0];
  // Une position approchée laisse un doute au bord du cercle : 1 km de marge
  return a.rayon && d <= a.rayon + 1 ? ["ok", `${ou}, dans le rayon demandé (environ ${fr(d)}\u00a0km)`] : ["presque", `${ou}, à environ ${fr(d)}\u00a0km de ${nom}`];
}
function etat(b: Bien, voulu: string, an: number, neuf?: boolean): Avis {
  if (voulu === "neuf" && neuf) return ["ok", "Classé neuf par le fournisseur d'annonces"];
  if (voulu === "neuf") return b.annee === null ? inconnu("Neuf ou ancien : non précisé dans l'annonce") : b.annee >= an - 5 ? ["ok", `Construit en ${b.annee}`] : ["non", `Construit en ${b.annee}, neuf demandé`];
  if (b.travaux === null) return inconnu("État du bien non précisé dans l'annonce");
  const r = TRAVAUX.indexOf(b.travaux), t = "État : " + NOM_TRAVAUX[r];
  const L: Record<string, Statut[]> = { bon: ["ok", "presque", "non", "non"], rafraichir: ["presque", "ok", "presque", "non"], renover: ["non", "presque", "ok", "ok"] };
  return [L[voulu][r], t];
}
function travaux(b: Bien, max: string): Avis {
  if (b.travaux === null) return inconnu("Travaux non précisés dans l'annonce");
  const r = TRAVAUX.indexOf(b.travaux), m = ["aucun", "legers", "moyens", "lourds"].indexOf(max), t = NOM_TRAVAUX[r];
  return r <= m ? ["ok", t[0].toUpperCase() + t.slice(1)] : [r === m + 1 ? "presque" : "non", `Plus de travaux que souhaité : ${t}`];
}
function exterieur(b: Bien, L: string[]): Avis {
  if (b.exterieur === null) return inconnu("Extérieur non précisé dans l'annonce");
  if (b.exterieur === "none") return ["non", "Pas d'extérieur signalé"];
  return [L.includes(b.exterieur) ? "ok" : "presque", `Extérieur : ${b.exterieur}`];
}
function chambres(b: Bien, min: number): Avis {
  // Sans nombre de chambres, un bien qui a moins de pièces que de chambres demandées ne peut pas convenir
  if (b.chambres === null && b.pieces !== null && b.pieces < min) return ["non", `${fr(b.pieces)}\u00a0pièce${b.pieces > 1 ? "s" : ""} en tout, pour ${fr(min)} chambre${min > 1 ? "s" : ""} demandée${min > 1 ? "s" : ""}`];
  return aumoins(b.chambres, min, "chambre");
}

/** Critères du projet comparables aux données d'une annonce, chacun avec sa façon de juger. */
export function juges(a: Attente, maintenant: Date): Array<{ cle: string; juger: (b: Bien) => Avis }> {
  const v = (k: string) => compte(a.criteres, k, a.parcours)?.valeur, L: Array<{ cle: string; juger: (b: Bien) => Avis }> = [], n = (k: string, f: (x: number) => (b: Bien) => Avis) => { const x = v(k); if (typeof x === "number" && x > 0) L.push({ cle: k, juger: f(x) }); };
  if (v("zones")) L.push({ cle: "zones", juger: (b) => situation(b, a) });
  n("budget_max", (x) => (b) => plafond(b.prix, x, "Prix", "\u00a0€", "Budget dépassé"));
  n("budget_min", (x) => (b) => b.prix >= x ? ["ok", "Prix au-dessus du minimum"] : [b.prix >= x * (1 - MARGE) ? "presque" : "non", `Prix sous le minimum de ${pct(1 - b.prix / x)}`]);
  if (v("type_bien")) L.push({ cle: "type_bien", juger: (b) => [a.types.includes(b.categorie) ? "ok" : "non", b.type[0].toUpperCase() + b.type.slice(1)] });
  n("surface_min", (x) => (b) => plancher(b.surface, x, "Surface", "\u00a0m²"));
  n("surface_max", (x) => (b) => plafond(b.surface, x, "Surface", "\u00a0m²", "Surface maximum dépassée"));
  n("pieces_min", (x) => (b) => aumoins(b.pieces, x, "pièce"));
  n("chambres_min", (x) => (b) => chambres(b, x));
  n("terrain_min", (x) => (b) => plancher(b.terrain, x, "Surface du terrain", "\u00a0m²"));
  n("terrain_max", (x) => (b) => plafond(b.terrain, x, "Surface du terrain", "\u00a0m²", "Surface maximum dépassée"));
  // Aucune annonce ne prouve qu'un terrain est constructible : ce critère n'est jamais compté comme respecté
  if (v("constructible") === "oui") L.push({ cle: "constructible", juger: () => inconnu("Constructibilité : à faire confirmer par la mairie (certificat d'urbanisme)") });
  n("surface_bien", (x) => (b) => proche(superficie(b), x));
  n("pieces_bien", (x) => (b) => memesPieces(b.pieces, x));
  const ext = v("exterieur"), voulus = typeof ext === "string" ? exterieursVoulus(ext) : null;
  if (voulus) L.push({ cle: "exterieur", juger: (b) => exterieur(b, voulus) });
  const e = v("etat"), t = v("travaux");
  if (typeof e === "string") L.push({ cle: "etat", juger: (b) => etat(b, e, maintenant.getFullYear(), a.neuf) });
  if (typeof t === "string") L.push({ cle: "travaux", juger: (b) => travaux(b, t) });
  return L;
}

export function noter(b: Bien, a: Attente, maintenant = new Date()): Note {
  const evalues = juges(a, maintenant), vus = new Set(evalues.map((x) => x.cle));
  const criteres = evalues.map(({ cle, juger }): Point => {
    const [statut, detail] = juger(b), importance = a.criteres[cle].importance, poids = POIDS[importance] ?? 1;
    return { cle, nom: nomDe(cle, a.parcours), importance, statut, detail, sur: statut === "inconnu" ? 0 : poids, points: statut === "ok" ? poids : statut === "presque" ? poids / 2 : 0 };
  });
  const points = criteres.reduce((s, c) => s + c.points, 0), sur = criteres.reduce((s, c) => s + c.sur, 0);
  // Le lieu, le budget et le type comptent toujours ici : un bien trouvé en élargissant n'est jamais dit « exact »
  const forts = criteres.filter((c) => c.importance === "indispensable" || ["zones", "budget_max", "type_bien", "surface_bien"].includes(c.cle));
  // Indispensable mais hors de portée des données (trajet, rendement…), ou refus impossible à vérifier : le bien n'est jamais dit « exact »
  const horsDonnees = NON_COMPARES.some((k) => !vus.has(k) && compte(a.criteres, k, a.parcours)?.importance === "indispensable");
  const averifier = [...a.evites.averifier];
  if (a.evites.travaux.length && b.travaux === null) averifier.push("travaux");
  if (a.evites.dpe.length && b.dpe === null) averifier.push("DPE");
  if (a.evites.sansExterieur && b.exterieur === null) averifier.push("présence d'un extérieur");
  const groupe: Groupe = forts.some((c) => c.statut === "non" || c.statut === "presque") ? "partiel" : horsDonnees || averifier.length || forts.some((c) => c.statut === "inconnu") ? "verifier" : "exact";

  const atouts: string[] = [], attention: string[] = [], dit = (k: string) => vus.has(k);
  if (b.baisse) atouts.push(`Prix baissé de ${fr(b.baisse.pct, 1)}\u00a0%${b.baisse.jours !== null ? ` il y a ${b.baisse.jours || 1}\u00a0jour${b.baisse.jours > 1 ? "s" : ""}` : ""}`);
  if (b.dpe && "ABC".includes(b.dpe)) atouts.push(`Bonne performance énergétique : DPE ${b.dpe}`);
  if (b.dpe && "FG".includes(b.dpe)) attention.push(`DPE ${b.dpe} : ${!["locatif", "patrimoine"].includes(a.parcours) || !LOGEMENTS.includes(b.categorie) ? "chauffage coûteux, travaux d'énergie à prévoir" : interdit(b)}`);
  if (!dit("travaux") && !dit("etat") && (b.travaux === "moderate" || b.travaux === "heavy")) attention.push(`${NOM_TRAVAUX[TRAVAUX.indexOf(b.travaux)]} à chiffrer`.replace(/^t/, "T"));

  if (b.categorie === "fonds_de_commerce") attention.push("Fonds de commerce : les murs ne sont pas compris, un bail est à reprendre");

  const terrain = b.categorie === "terrain", logement = LOGEMENTS.includes(b.categorie);
  const bati: Array<[string, unknown]> = [["surface", b.surface], ...(logement ? [["pièces", b.pieces]] as Array<[string, unknown]> : []), ["DPE", b.dpe], ["travaux", b.travaux], ["année de construction", b.annee]];
  const D: Array<[string, unknown]> = [...(terrain ? [["surface du terrain", b.terrain]] as Array<[string, unknown]> : b.categorie === "parking" ? [] : bati), ["photo", b.photo || null], ["position précise", b.position?.precision === "point" ? 1 : null]];
  const t = b.depuis ? Date.parse(b.depuis) : NaN, manque = D.filter(([, x]) => x === null).map(([k]) => k);
  return { note: sur ? Math.round(points / sur * 100) : null, points, sur, groupe, criteres, atouts, attention, averifier,
    donnees: { connues: D.length - manque.length, sur: D.length, manque, jours: Number.isFinite(t) ? Math.max(0, Math.floor((maintenant.getTime() - t) / 864e5)) : null } };
}

/** Critères que les annonces ne permettent pas de vérifier aujourd'hui. */
export const NON_COMPARES = ["lieu_travail", "trajet_max", "exterieur", "stationnement", "proximite", "rendement_min", "cashflow_min", "emplacement", "viabilise", "acces", "postes", "visibilite", "livraison", "stockage", "equipements", "reglementation", "preferences"];

const RANG: Record<Groupe, number> = { exact: 0, verifier: 1, partiel: 2 };
export const classer = <T extends { avis: Note; depuis: string | null }>(L: T[]) => L.sort((x, y) => RANG[x.avis.groupe] - RANG[y.avis.groupe] || (y.avis.note ?? -1) - (x.avis.note ?? -1) || y.avis.donnees.connues - x.avis.donnees.connues || String(y.depuis).localeCompare(String(x.depuis)));

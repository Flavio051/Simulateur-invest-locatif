// Le projet immobilier : ses critères, leur contrôle et ce qui manque. Aucune IA et aucun réseau ici.
// L'IA propose des valeurs ; ce fichier décide si elles sont gardées, et si elles sont à confirmer.
import { nombresDans } from "./nombres.ts";

export const PARCOURS = {
  locatif: "Investissement locatif", patrimoine: "Investissement patrimonial", residence: "Résidence principale", secondaire: "Résidence secondaire",
  terrain: "Terrain", pro: "Local ou bureau professionnel", vente: "Vente d'un bien", autre: "Autre projet",
} as const;
export type Parcours = keyof typeof PARCOURS;
export const IMPORTANCES = ["indispensable", "important", "souhaite"] as const;
export type Importance = typeof IMPORTANCES[number] | "redhibitoire";
// « dit » : écrit par la personne dans la conversation ; « saisi » : rempli à la main ; « deduit » : proposé par l'IA, à confirmer
export type Origine = "dit" | "saisi" | "deduit";
export interface Critere { valeur: string | number; importance: Importance; origine: Origine; date: string }
export type Criteres = Record<string, Critere>;
/** pour : les parcours qui posent cette question (tous si absent) ; sauf : ceux qui ne la posent pas ; noms : autre libellé selon le parcours */
interface Champ { nom: string; genre: "texte" | "nombre" | "choix"; unite?: string; min?: number; max?: number; choix?: Record<string, string>; pour?: Parcours[]; sauf?: Parcours[]; noms?: Partial<Record<Parcours, string>>; defaut: Importance }
type Portee = Pick<Champ, "pour" | "sauf" | "noms">;

const texte = (nom: string, defaut: Importance = "important", portee: Portee = {}): Champ => ({ nom, genre: "texte", defaut, ...portee });
const nombre = (nom: string, unite: string, max: number, defaut: Importance = "important", portee: Portee = {}, min = 0): Champ => ({ nom, genre: "nombre", unite, min, max, defaut, ...portee });
const choix = (nom: string, liste: Record<string, string>, defaut: Importance = "important", portee: Portee = {}): Champ => ({ nom, genre: "choix", choix: liste, defaut, ...portee });
const VIVRE: Portee = { pour: ["residence", "secondaire"] }, LOUER: Portee = { pour: ["locatif", "patrimoine"] }, TERRAIN: Portee = { pour: ["terrain"] }, PRO: Portee = { pour: ["pro"] }, VENTE: Portee = { pour: ["vente"] };
const ACHAT: Portee = { sauf: ["vente"] }, BATI: Portee = { sauf: ["terrain", "vente"] };

export const CHAMPS: Record<string, Champ> = {
  objectif: texte("Objectif"),
  zones: texte("Lieux recherchés", "indispensable", { noms: { vente: "Lieu du bien" } }),
  rayon: nombre("Rayon autour", "km", 200),
  type_bien: texte("Type de bien", "indispensable", { sauf: ["terrain"], noms: { pro: "Type de local" } }),
  budget_max: nombre("Budget maximum", "€", 1e8, "indispensable", ACHAT),
  budget_min: nombre("Budget minimum", "€", 1e8, "souhaite", ACHAT),
  apport: nombre("Apport", "€", 1e8, "important", ACHAT),
  financement: nombre("Capacité d'emprunt", "€", 1e8, "important", ACHAT),
  surface_min: nombre("Surface minimum", "m²", 1e5, "important", BATI),
  surface_max: nombre("Surface maximum", "m²", 1e5, "souhaite", BATI),
  pieces_min: nombre("Pièces minimum", "", 50, "important", { sauf: ["terrain", "pro", "vente"] }),
  // Y habiter, toute l'année ou une partie
  chambres_min: nombre("Chambres minimum", "", 30, "indispensable", VIVRE),
  lieu_travail: texte("Lieu de travail", "important", { ...VIVRE, noms: { secondaire: "Domicile de départ" } }),
  trajet_max: nombre("Trajet maximum", "min", 600, "important", VIVRE),
  mode_trajet: choix("Moyen de transport", { voiture: "Voiture", transports: "Transports en commun", velo: "Vélo", marche: "À pied" }, "important", VIVRE),
  exterieur: texte("Extérieur", "souhaite", VIVRE),
  stationnement: texte("Stationnement", "souhaite", { pour: ["residence", "secondaire", "pro"] }),
  proximite: texte("À proximité", "souhaite", VIVRE),
  foyer: texte("Personnes à loger", "important", VIVRE),
  usage: texte("Périodes d'occupation", "souhaite", { pour: ["secondaire"] }),
  location_saison: choix("Location une partie de l'année", { oui: "Oui", non: "Non" }, "souhaite", { pour: ["secondaire"] }),
  // Louer, tout de suite ou dans une stratégie de long terme
  strategie: choix("Stratégie", { louer: "Louer et garder", revendre: "Louer puis revendre", occuper: "Y habiter plus tard", transmettre: "Louer et transmettre" }, "important", { pour: ["patrimoine"] }),
  detention: nombre("Durée de détention", "ans", 80, "souhaite", LOUER),
  emplacement: texte("Emplacement recherché", "important", { pour: ["patrimoine"] }),
  diversification: texte("Diversification souhaitée", "souhaite", { pour: ["patrimoine"] }),
  type_location: choix("Type de location", { nue: "Nue", meublee: "Meublée", courte: "Courte durée", colocation: "Colocation" }, "important", LOUER),
  rendement_min: nombre("Rendement brut minimum", "%", 40, "important", LOUER),
  cashflow_min: nombre("Cash-flow minimum", "€/mois", 20000, "important", LOUER, -20000),
  gestion: choix("Gestion", { soi: "Par vous-même", agence: "Par une agence" }, "souhaite", LOUER),
  fiscalite: texte("Fiscalité souhaitée", "souhaite", LOUER),
  // Terrain
  projet_terrain: choix("Projet sur le terrain", { maison: "Construire une maison", division: "Diviser", promotion: "Opération immobilière", activite: "Activité professionnelle", loisirs: "Loisirs", agricole: "Agricole" }, "important", TERRAIN),
  terrain_min: nombre("Surface minimum du terrain", "m²", 1e7, "important", TERRAIN),
  terrain_max: nombre("Surface maximum du terrain", "m²", 1e7, "souhaite", TERRAIN),
  constructible: choix("Terrain constructible", { oui: "Oui", non: "Pas nécessaire" }, "indispensable", TERRAIN),
  viabilise: choix("Terrain viabilisé", { oui: "Oui", non: "Pas nécessaire" }, "souhaite", TERRAIN),
  acces: texte("Accès", "souhaite", TERRAIN),
  // Local, bureau, entrepôt
  operation: choix("Achat ou location", { achat: "Acheter", location: "Louer" }, "indispensable", PRO),
  activite: texte("Activité exercée", "important", PRO),
  loyer_max: nombre("Loyer maximum", "€/mois", 1e6, "important", PRO),
  postes: nombre("Personnes à accueillir", "", 10000, "important", PRO),
  visibilite: texte("Visibilité et passage", "souhaite", PRO),
  livraison: texte("Livraison et accès", "souhaite", PRO),
  stockage: texte("Stockage", "souhaite", PRO),
  equipements: texte("Équipements nécessaires", "important", PRO),
  reglementation: texte("Règles propres à l'activité", "important", PRO),
  // Vente
  surface_bien: nombre("Surface du bien", "m²", 1e7, "indispensable", VENTE),
  pieces_bien: nombre("Pièces du bien", "", 100, "important", VENTE),
  prix_souhaite: nombre("Prix souhaité", "€", 1e8, "important", VENTE),
  documents: texte("Diagnostics et photos disponibles", "important", VENTE),
  accompagnement: choix("Accompagnement", { seul: "Vendre vous-même", agent: "Agent indépendant", agence: "Agence", indecis: "Pas encore décidé" }, "important", VENTE),
  // Commun, en fin de conversation
  etat: choix("État du bien", { neuf: "Neuf", bon: "Bon état", rafraichir: "À rafraîchir", renover: "À rénover" }, "important", { sauf: ["terrain"] }),
  travaux: choix("Travaux acceptés", { aucun: "Aucun", legers: "Légers", moyens: "Moyens", lourds: "Lourds" }, "important", BATI),
  horizon: texte("Date ou délai d'achat", "important", { noms: { vente: "Délai de vente", pro: "Date ou délai" } }),
  risque: choix("Risque accepté", { faible: "Faible", modere: "Modéré", eleve: "Élevé" }, "souhaite", { sauf: ["vente", "terrain", "pro"] }),
  redhibitoires: texte("À éviter absolument", "redhibitoire", ACHAT),
  preferences: texte("Autres préférences", "souhaite"),
};
export const TEXTE_MAX = 300;

const loue = (c: Criteres) => c.operation?.valeur === "location" && c.operation.origine !== "deduit"; // une déduction de l'IA attend sa confirmation
export function essentiels(parcours: Parcours | null, c: Criteres): string[] {
  if (parcours === "terrain") return ["zones", "budget_max"];
  if (parcours === "vente") return ["zones", "type_bien", "surface_bien"];
  if (parcours === "pro") return c.operation ? ["zones", "type_bien", loue(c) ? "loyer_max" : "budget_max", "operation"] : ["zones", "type_bien", "operation"];
  return ["zones", "budget_max", "type_bien"];
}
/** Pourquoi aucune annonce ne peut être cherchée pour ce projet, ou null si la recherche est possible. */
export function sansAnnonce(parcours: Parcours | null, c: Criteres): string | null {
  if (parcours === "autre") return "Ce type de projet n'a pas encore sa recherche d'annonces. Vos critères restent notés. Si un autre type de projet correspond, choisissez-le pour ouvrir la recherche.";
  if (parcours === "pro" && loue(c)) return "Aucune annonce de location n'est disponible pour l'instant : notre fournisseur ne propose que des ventes. Vos critères restent notés, et vous pouvez choisir « Acheter » pour voir les locaux à vendre.";
  return null;
}

export const concerne = (cle: string, parcours: Parcours | null) => {
  if (!Object.hasOwn(CHAMPS, cle)) return false;
  const c = CHAMPS[cle];
  return !c.pour ? !parcours || !c.sauf?.includes(parcours) : !!parcours && c.pour.includes(parcours);
};
export const nomDe = (cle: string, parcours: Parcours | null) => (parcours && CHAMPS[cle].noms?.[parcours]) || CHAMPS[cle].nom;

/** Valeur propre d'un champ, ou null si elle ne convient pas. */
export function valeurDe(cle: string, brut: unknown): string | number | null {
  const c = Object.hasOwn(CHAMPS, cle) ? CHAMPS[cle] : null;
  if (!c || (typeof brut !== "string" && typeof brut !== "number")) return null;
  if (c.genre === "nombre") {
    const t = String(brut).replace(/[\s\u00a0\u202f€%]/g, "").replace(",", ".").replace("−", "-");
    if (!/^-?\d+(\.\d+)?$/.test(t)) return null;
    const v = +t;
    return v >= c.min! && v <= c.max! ? v : null;
  }
  const t = String(brut).replace(/\s+/g, " ").trim();
  if (c.genre === "choix") return Object.hasOwn(c.choix!, t) ? t : null;
  return t ? t.slice(0, TEXTE_MAX) : null;
}
const importanceDe = (cle: string, i: unknown): Importance =>
  cle === "redhibitoires" ? "redhibitoire" : (IMPORTANCES as readonly unknown[]).includes(i) ? i as Importance : CHAMPS[cle].defaut;

const plat = (t: string) => t.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[’']/g, "'").replace(/\s+/g, " ").trim();
const MOTS: Array<[RegExp, number]> = [[/\bun[e]?\b/, 1], [/\bdeux\b/, 2], [/\btrois\b/, 3], [/\bquatre\b/, 4], [/\bcinq\b/, 5], [/\bsix\b/, 6]];
function nombreEcrit(v: number, cle: string, citation: string): boolean {
  const p = plat(citation), abs = Math.abs(v), nb = nombresDans(citation).map(Math.abs);
  for (const m of p.matchAll(/(\d+(?:[.,]\d+)?)\s*(k|mille|m|million|millions)\b(?!²|2)/g)) nb.push(+m[1].replace(",", ".") * (/^m(illions?)?$/.test(m[2]) ? 1e6 : 1000));
  if (nb.some((n) => Math.abs(n - abs) <= Math.max(0.01, abs * 0.001))) return true;
  if (cle === "trajet_max") for (const m of p.matchAll(/(\d+)\s*h(?:eures?)?\s*(\d{1,2})?\b/g)) if (+m[1] * 60 + +(m[2] || 0) === v) return true;
  return abs <= 6 && MOTS.some(([m, n]) => n === abs && m.test(p));
}

const OUI = /\b(oui|ok|exact|exactement|d'accord|parfait|correct|c'est (ca|bien ca|bon|juste)|tout a fait|voila|je confirme)\b/;
const motCommun = (valeur: string, citation: string) => { const p = plat(citation); return (plat(valeur).match(/[a-z0-9]{2,}/g) || []).some((m) => (m.length > 3 || /\d/.test(m)) && p.includes(m.slice(0, 5))) || p.includes(plat(valeur)); };

/** Le passage cité est bien dans le message, et le texte gardé en reprend au moins un mot. */
export const cite = (message: string, citation: unknown, texte: string) => typeof citation === "string" && plat(citation).length > 2 && plat(message).includes(plat(citation)) && motCommun(texte, citation);

export interface Proposition { champ: string; valeur: string | null; importance: string; citation: string }
export interface Changements { poser: Criteres; retirer: string[]; refuser: string[] }

/** Contrôle ce que l'IA propose de changer, à partir du seul dernier message de la personne. */
export function controler(props: unknown, message: string, parcours: Parcours | null, actuels: Criteres, date: string): Changements {
  const r: Changements = { poser: {}, retirer: [], refuser: [] }, source = plat(message);
  for (const p of (Array.isArray(props) ? props : []).slice(0, 40) as Proposition[]) {
    if (!p || typeof p.champ !== "string" || !concerne(p.champ, parcours)) continue;
    const cit = typeof p.citation === "string" ? p.citation : "", cite = plat(cit).length > 0 && source.includes(plat(cit)), avant = actuels[p.champ];
    if (p.valeur === null) { if (cite && avant) { delete r.poser[p.champ]; r.retirer.push(p.champ); } continue; } // jamais d'effacement sans demande écrite
    const valeur = valeurDe(p.champ, p.valeur);
    if (valeur === null) continue;
    // « oui » à une valeur déjà proposée la confirme ; sinon le passage cité doit contenir le nombre, ou un mot du texte
    const dit = cite && ((avant?.valeur === valeur && OUI.test(plat(cit))) || (typeof valeur === "number" ? nombreEcrit(valeur, p.champ, cit) : CHAMPS[p.champ].genre === "choix" || motCommun(String(valeur), cit)));
    if (!dit && avant && avant.origine !== "deduit") { // une déduction ne remplace jamais ce que la personne a donné
      if (avant.valeur !== valeur) r.refuser.push(p.champ);
      continue;
    }
    const importance = importanceDe(p.champ, p.importance);
    if (avant && avant.valeur === valeur && avant.importance === importance && (avant.origine !== "deduit" || !dit)) continue;
    r.poser[p.champ] = { valeur, importance, origine: dit ? "dit" : "deduit", date };
    r.retirer = r.retirer.filter((k) => k !== p.champ);
  }
  return r;
}

/** Modification à la main, depuis le résumé. */
export function saisir(cle: string, brut: unknown, importance: unknown, date: string): Critere | null {
  const valeur = valeurDe(cle, brut);
  return valeur === null ? null : { valeur, importance: importanceDe(cle, importance), origine: "saisi", date };
}

export interface Bilan { manque: string[]; alertes: string[]; aConfirmer: string[]; pret: boolean; sansAnnonce: string | null }
export function bilan(parcours: Parcours | null, c: Criteres): Bilan {
  const n = (k: string) => typeof c[k]?.valeur === "number" ? c[k].valeur as number : null, alertes: string[] = [];
  const dep = (a: string, b: string, t: string) => { const x = n(a), y = n(b); if (x !== null && y !== null && x > y) alertes.push(t); };
  dep("terrain_min", "terrain_max", "La surface minimum du terrain dépasse la surface maximum.");
  dep("budget_min", "budget_max", "Le budget minimum dépasse le budget maximum.");
  dep("surface_min", "surface_max", "La surface minimum dépasse la surface maximum.");
  if (parcours === "residence" || parcours === "secondaire") dep("chambres_min", "pieces_min", "Il y a plus de chambres que de pièces.");
  const apport = n("apport"), pret = n("financement"), max = n("budget_max");
  if (parcours !== "vente" && apport !== null && pret !== null && max !== null && apport + pret < max) alertes.push("L'apport et la capacité d'emprunt ne couvrent pas le budget maximum.");
  if (parcours !== "vente" && c.etat?.valeur === "renover" && c.travaux?.valeur === "aucun") alertes.push("Un bien à rénover est recherché, mais aucuns travaux ne sont acceptés.");
  const requis = essentiels(parcours, c), manque = requis.filter((k) => !c[k]), aConfirmer = Object.keys(c).filter((k) => c[k].origine === "deduit" && concerne(k, parcours));
  return { manque, alertes, aConfirmer, pret: !!parcours && !manque.length && !requis.some((k) => aConfirmer.includes(k)), sansAnnonce: sansAnnonce(parcours, c) };
}

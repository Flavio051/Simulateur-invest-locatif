// Ce que l'application demande à une IA, sans dire laquelle. Un fournisseur de plus : un fichier qui rend un « Fournisseur », et une ligne dans ia-choix.ts.
export interface Tour { auteur: "personne" | "assistant"; texte: string }
export interface Fichier { type: "image/jpeg" | "image/png" | "image/webp" | "application/pdf"; data: string } // data en base64
export interface Demande {
  consigne: string;
  tours: Tour[]; // le dernier est la demande en cours
  fichiers?: Fichier[]; // joints au dernier tour
  schema: unknown; // JSON Schema de la réponse
  effort: "low" | "medium";
  sortieMax: number;
  entreeMax?: number; // au-delà, la demande est refusée avant l'envoi
  cache?: boolean; // consigne et conversation renvoyées à chaque tour
}
export interface Conso { modele: string; entree: number; sortie: number }
export interface Sortie extends Conso { brut: unknown }
export interface Fournisseur {
  nom: string;
  testSeul: boolean; // les conditions du fournisseur interdisent d'ouvrir l'IA au public
  generer(d: Demande): Promise<Sortie>;
}

// Une réponse inutilisable compte quand même dans la consommation : on garde ses jetons
export class Illisible extends Error {
  constructor(motif: string, readonly conso: Conso) { super(motif); }
}
export class TropLong extends Error {}
// Quota du fournisseur atteint : « jour » jusqu'à sa remise à zéro, « minute » si une courte attente suffit
export class Epuise extends Error {
  constructor(readonly periode: "jour" | "minute") { super("quota " + periode); }
}
export const messageEpuise = (e: Epuise) => e.periode === "jour"
  ? "Le quota gratuit de l'IA est épuisé pour aujourd'hui. Il revient vers 9 h (heure de Paris)."
  : "L'IA reçoit trop de demandes en ce moment. Il faut attendre une minute avant de réessayer.";

export function lireJson(texte: string, conso: Conso): Sortie {
  try { return { brut: JSON.parse(texte), ...conso }; } catch { throw new Illisible("json", conso); }
}

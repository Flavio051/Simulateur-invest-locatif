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
// Le fournisseur est débordé ou injoignable : la même demande passera plus tard
export class Surcharge extends Error {}
// Clé fausse ou retirée, ou compte que le fournisseur veut vérifier
export class CleRefusee extends Error {}

/** Le fournisseur n'a pas servi la demande : la vraie cause à afficher, et rien à décompter. Null pour toute autre erreur. */
export function nonServi(e: unknown, perso = false): { statut: number; code: string; message: string } | null {
  if (perso) { // clé de la personne : ni quota du site, ni repli
    if (e instanceof Epuise) return { statut: 429, code: "perso", message: "Le fournisseur d'IA de la clé personnelle refuse la demande : limite atteinte ou crédit épuisé. C'est à vérifier sur le compte du fournisseur." };
    if (e instanceof CleRefusee) return { statut: 503, code: "perso", message: "Le fournisseur d'IA refuse la clé personnelle. Elle est à remplacer ou à retirer dans « Mon compte »." };
  }
  if (e instanceof Epuise) {
    return e.periode === "jour"
      ? { statut: 429, code: "epuise", message: "Le quota gratuit de l'IA est épuisé pour aujourd'hui. Il revient vers 9\u00a0h (heure de Paris)." }
      : { statut: 429, code: "attente", message: "L'IA reçoit trop de demandes en ce moment. Il faut attendre une minute avant de réessayer." };
  }
  if (e instanceof Surcharge) return { statut: 503, code: "surcharge", message: "Le fournisseur de l'IA est surchargé en ce moment. Un nouvel essai dans quelques minutes devrait passer." };
  if (e instanceof CleRefusee) return { statut: 503, code: "cle", message: "Le fournisseur de l'IA refuse la clé du site ou son compte. Réessayer n'y changera rien : c'est à vérifier dans les réglages." };
  return null;
}

export function lireJson(texte: string, conso: Conso): Sortie {
  try { return { brut: JSON.parse(texte), ...conso }; } catch { throw new Illisible("json", conso); }
}

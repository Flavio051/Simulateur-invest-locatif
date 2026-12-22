import { CONSIGNE, SCHEMA } from "../_shared/annonce.ts";
import type { Fichier, Fournisseur, Sortie } from "../_shared/ia.ts";

export interface Entree { texte: string; photos: Array<{ type: "image/jpeg" | "image/png" | "image/webp"; data: string }>; pdf: string | null }

const JETONS_MAX = 60000; // un dossier PDF très long viderait le quota, ou coûterait plus que l'abonnement

export function extraire(ia: Fournisseur, e: Entree): Promise<Sortie> {
  const fichiers: Fichier[] = [...(e.pdf ? [{ type: "application/pdf" as const, data: e.pdf }] : []), ...e.photos.map((p) => ({ type: p.type, data: p.data }))];
  const texte = e.texte ? `<annonce>\n${e.texte}\n</annonce>\n\nExtrais les données de cette annonce.` : "Extrais les données de cette annonce.";
  return ia.generer({ consigne: CONSIGNE, tours: [{ auteur: "personne", texte }], fichiers, schema: SCHEMA, effort: "medium", sortieMax: 16000, entreeMax: e.pdf ? JETONS_MAX : undefined });
}

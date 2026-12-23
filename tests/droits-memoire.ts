// Formule des comptes de test ; les vraies limites sont dans la table « formules » (tests/formules.sql).
import type { Droits } from "../supabase/functions/_shared/formule.ts";
export const DROITS: Droits = { id: "pro", nom: "Pro", projets_max: 10, favoris_max: 20, alertes_max: 10, recherche: true, cle_perso: true, biens_max: 20 };
export const droits = () => Promise.resolve(DROITS);

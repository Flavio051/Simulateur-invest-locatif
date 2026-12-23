// Base en mémoire pour les tests de l'assistant : celle du mode démonstration, avec deux comptes de test.
import { droits } from "./droits-memoire.ts";
import { base, etatVide } from "../demo/base.ts";
import type { Services } from "../supabase/functions/assistant/traiter.ts";

export function memoire(etat = etatVide()): Services {
  return {
    ...base(etat, droits).espace,
    origines: ["https://site.fr"],
    testeurs: ["a@exemple.fr", "b@exemple.fr"],
    utilisateur: (j) => Promise.resolve(["a", "b", "x"].includes(j) ? { id: j, email: j + "@exemple.fr" } : null),
    reserver: () => Promise.resolve({ ok: true, id: "e1" }),
    terminer: () => Promise.resolve(),
    annuler: () => Promise.resolve(),
    converser: null,
  };
}

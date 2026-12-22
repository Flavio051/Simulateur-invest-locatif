// Base en mémoire pour les tests de l'assistant, avec la même règle d'accès que la vraie : tout est rangé par compte.
import { droits } from "./droits-memoire.ts";
import type { Ligne, Projet, Services } from "../supabase/functions/assistant/traiter.ts";

export function memoire(): Services {
  const base: Record<string, Projet[]> = {}, mots: Record<string, Ligne[]> = {};
  let n = 0;
  return {
    origines: ["https://site.fr"],
    testeurs: ["a@exemple.fr", "b@exemple.fr"], droits,
    utilisateur: (j) => Promise.resolve(["a", "b", "x"].includes(j) ? { id: j, email: j + "@exemple.fr" } : null),
    projets: (u) => Promise.resolve([...(base[u] || [])]),
    creer: (u) => {
      const x: Projet = { id: "p" + ++n, parcours: null, criteres: {}, modifie_le: new Date().toISOString() };
      (base[u] ||= []).unshift(x);
      return Promise.resolve(x);
    },
    messages: (_u, q) => Promise.resolve([...(mots[q] || [])]),
    enregistrer: (u, q, e) => {
      const x = (base[u] || []).find((y) => y.id === q);
      if (!x) return Promise.resolve(null);
      x.parcours = e.parcours ?? x.parcours;
      for (const k of e.retirer) delete x.criteres[k];
      Object.assign(x.criteres, e.poser);
      if (e.question) (mots[q] ||= []).push({ auteur: "personne", texte: e.question, choix: [] }, { auteur: "assistant", texte: e.reponse!, choix: e.choix! });
      return Promise.resolve(x);
    },
    effacerMessages: (_u, q) => { delete mots[q]; return Promise.resolve(); },
    supprimer: (u, q) => { base[u] = base[u].filter((x) => x.id !== q); return Promise.resolve(); },
    reserver: () => Promise.resolve({ ok: true, id: "e1" }),
    terminer: () => Promise.resolve(),
    annuler: () => Promise.resolve(),
    converser: null,
  };
}

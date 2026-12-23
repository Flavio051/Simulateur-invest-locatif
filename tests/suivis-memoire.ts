// Biens gardés ou écartés, en mémoire, rangés par compte et par projet comme dans la vraie table.
import type { Analyse, Suivi } from "../supabase/functions/trouver-biens/traiter.ts";
export function suivisMemoire() {
  const base = new Map<string, Suivi[]>(), k = (u: string, p: string) => u + "/" + p, de = (u: string, p: string) => base.get(k(u, p)) ?? [];
  const vues = new Map<string, Analyse[]>();
  return {
    analyses: (u: string, p: string) => Promise.resolve([...vues.get(k(u, p)) ?? []]),
    noterRecherche: () => Promise.resolve(),
    garderAnalyse: (u: string, p: string, a: Omit<Analyse, "date">, max: number) => { vues.set(k(u, p), [{ ...a, date: new Date().toISOString() }, ...(vues.get(k(u, p)) ?? []).filter((x) => x.ref !== a.ref)].slice(0, max)); return Promise.resolve(); },
    suivis: (u: string, p: string) => Promise.resolve([...de(u, p)]),
    suivre: (u: string, p: string, s: Suivi) => { base.set(k(u, p), [s, ...de(u, p).filter((x) => x.ref !== s.ref)]); return Promise.resolve(); },
    oublier: (u: string, p: string, ref: string | null) => { base.set(k(u, p), de(u, p).filter((x) => ref === null ? x.statut !== "ecarte" : x.ref !== ref)); return Promise.resolve(); },
  };
}

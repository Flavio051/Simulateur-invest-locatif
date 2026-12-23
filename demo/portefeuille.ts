// Le portefeuille en mémoire, pour la démonstration et les tests. Mêmes règles que la base : rangé par compte, événements reconnus à leur clé.
import type { Services } from "../supabase/functions/portefeuille/traiter.ts";
import type { Annonce, Bien, Evenement } from "../supabase/functions/_shared/suivi.ts";
import type { Collecte, Signal, Trace } from "../supabase/functions/_shared/portefeuille.ts";

type A<T> = T & { user: string };
export interface Coffre { n: number; biens: A<Bien>[]; annonces: A<Annonce>[]; evenements: A<Trace>[]; signaux: A<Signal>[]; marches: A<Collecte>[] }
export const coffreVide = (): Coffre => ({ n: 0, biens: [], annonces: [], evenements: [], signaux: [], marches: [] });
type DeBase = Pick<Services, "lire" | "signaux" | "creer" | "changer" | "retirer" | "lier" | "detacher" | "noter" | "effacerEvenement" | "fusionner" | "garderMarche" | "oublierMarche" | "vues">;
export function coffre(e: Coffre, maintenant: () => string, change: () => void = () => {}): DeBase {
  const copie = <T>(x: T): T => structuredClone(x), fait = <T>(x: T): Promise<T> => { change(); return Promise.resolve(copie(x)); }, nu = <T extends { user: string }>({ user: _, ...x }: T) => x as Omit<T, "user">;
  const bien = (u: string, id: string) => e.biens.find((b) => b.user === u && b.id === id), parti = <T extends { bien_id: string }>(L: T[], id: string) => L.filter((x) => x.bien_id !== id);
  const sansSignal = () => { e.signaux = e.signaux.filter((x) => e.evenements.some((y) => y.id === x.evenement_id)); };
  const retirer = (id: string) => { e.biens = e.biens.filter((b) => b.id !== id); e.annonces = parti(e.annonces, id); e.evenements = parti(e.evenements, id); e.signaux = parti(e.signaux, id); e.marches = parti(e.marches, id); };
  return {
    lire: (u, id) => {
      const de = <T extends { user: string; bien_id: string }>(L: T[]) => copie(L.filter((x) => x.user === u && (!id || x.bien_id === id)).map(nu));
      return Promise.resolve({ biens: copie(e.biens.filter((b) => b.user === u && (!id || b.id === id)).map(nu)).reverse() as Bien[], annonces: de(e.annonces) as unknown as Annonce[], evenements: de(e.evenements) as unknown as Trace[], marches: de(e.marches) as unknown as Collecte[] });
    },
    signaux: (u) => Promise.resolve(copie(e.signaux.filter((x) => x.user === u).slice(-100).reverse().map(nu)) as Signal[]),
    creer: (u, b) => { const id = `00000000-0000-4000-9000-${String(++e.n).padStart(12, "0")}`; e.biens.push({ user: u, id, ...copie(b), differents: [], releve_le: null, cree_le: maintenant() }); return fait(id); },
    changer: (u, id, x) => { const b = bien(u, id); if (b) Object.assign(b, copie(x)); return fait(undefined); },
    retirer: (u, id) => { if (bien(u, id)) retirer(id); return fait(undefined); },
    lier: (u, id, a) => { if (!bien(u, id) || e.annonces.some((x) => x.user === u && x.source === a.source && x.ref === a.ref)) return Promise.resolve(null); const n = ++e.n; e.annonces.push({ user: u, id: n, bien_id: id, ...copie(a), active: null, prix: null, releve_le: null }); return fait(n); },
    detacher: (u, id, a) => { e.annonces = e.annonces.filter((x) => !(x.user === u && x.bien_id === id && x.id === a)); e.evenements = e.evenements.filter((x) => !(x.user === u && x.annonce_id === a)); sansSignal(); return fait(undefined); },
    noter: (u, id, annonce, L, alerter, etat) => {
      const b = bien(u, id), a = e.annonces.find((x) => x.user === u && x.bien_id === id && x.id === annonce); if (!b || (annonce !== null && !a)) return Promise.resolve(null); let n = 0;
      for (const { alerte, ...x } of L) {
        if (e.evenements.some((y) => y.bien_id === id && y.source === x.source && y.ref === x.ref && y.cle === x.cle)) continue;
        const t = ++e.n; n++; e.evenements.push({ user: u, id: t, bien_id: id, annonce_id: annonce, ...copie(x) as Evenement });
        if (alerter && alerte && b.alertes.includes(alerte)) e.signaux.push({ user: u, id: ++e.n, bien_id: id, evenement_id: t, vu: false, cree_le: maintenant() });
      }
      if (etat) { Object.assign(b, { prix: etat.prix ?? b.prix, etat: etat.etat ?? b.etat, photo: etat.photo ?? b.photo, releve_le: etat.releve_le ?? b.releve_le }); if (a) Object.assign(a, { active: etat.active ?? a.active, prix: etat.prix_annonce ?? a.prix, liens: copie(etat.liens ?? a.liens), releve_le: etat.releve_le ?? a.releve_le }); }
      return fait(n);
    },
    effacerEvenement: (u, id, n) => { e.evenements = e.evenements.filter((x) => !(x.user === u && x.bien_id === id && x.id === n && x.source === "saisie")); sansSignal(); return fait(undefined); },
    fusionner: (u, g, r, confiance, raisons) => {
      const G = bien(u, g), R = bien(u, r); if (!G || !R || g === r) return Promise.resolve(false);
      for (const a of e.annonces) if (a.bien_id === r) Object.assign(a, { bien_id: g, confiance, raisons });
      for (const x of e.evenements.filter((y) => y.bien_id === r)) if (!e.evenements.some((y) => y.bien_id === g && y.source === x.source && y.ref === x.ref && y.cle === x.cle)) x.bien_id = g;
      const pubs = e.evenements.filter((x) => x.bien_id === g && x.genre === "publication").sort((x, y) => x.le < y.le ? -1 : 1); for (const x of pubs.slice(1)) x.genre = "annonce";
      for (const x of e.signaux) if (e.evenements.some((y) => y.id === x.evenement_id && y.bien_id === g)) x.bien_id = g;
      for (const k of ["surface", "terrain", "pieces", "chambres", "etage", "annee", "dpe", "travaux", "loyer", "projet_id"] as const) (G as unknown as Record<string, unknown>)[k] ??= R[k];
      G.adresse ||= R.adresse; G.photo ||= R.photo; retirer(r); return fait(true);
    },
    garderMarche: (u, id, m) => { e.marches = parti(e.marches, id).concat({ user: u, bien_id: id, donnees: copie(m), collecte_le: maintenant() }); return fait(undefined); },
    oublierMarche: (_, id) => { e.marches = parti(e.marches, id); return fait(undefined); },
    vues: (u, id) => { for (const x of e.signaux) if (x.user === u && (!id || x.bien_id === id)) x.vu = true; return fait(undefined); },
  };
}

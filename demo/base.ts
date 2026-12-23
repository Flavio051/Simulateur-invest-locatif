// La base en mémoire du mode démonstration et des tests. Mêmes règles que la vraie : tout est rangé par compte, une discussion a zéro ou un projet.
// « etat » est un simple objet : la démonstration le garde dans le navigateur, les tests le jettent.
import type { Conversation, Dossier, Projet, Services, Souvenir } from "../supabase/functions/assistant/traiter.ts";
import type { Services as Recherche } from "../supabase/functions/trouver-biens/traiter.ts";
import { type Coffre, coffre, coffreVide } from "./portefeuille.ts";
import type { Droits } from "../supabase/functions/_shared/formule.ts";

type A<T> = T & { user: string };
export interface Etat {
  n: number; coffre: Coffre; ancre: number; decalage: number; // ancre et decalage : horloge de la démonstration
  comptes: Record<string, { prenom: string; nom: string }>;
  projets: A<Projet>[]; conversations: A<Conversation>[]; souvenirs: A<Souvenir>[];
  messages: A<{ conversation: string; auteur: "personne" | "assistant"; texte: string; choix: string[] }>[];
  historique: A<{ projet: string; champ: string; critere: Projet["criteres"][string] | null; date: string }>[];
  analyses: A<Dossier["analyses"][number]>[]; recherches: A<Dossier["recherches"][number]>[]; simulations: A<Dossier["simulations"][number]>[];
  suivis: A<Dossier["suivis"][number] & { loyer: number | null }>[];
}
export const etatVide = (): Etat => ({ n: 0, coffre: coffreVide(), ancre: Date.now(), decalage: 0, comptes: {}, projets: [], conversations: [], souvenirs: [], messages: [], historique: [], analyses: [], recherches: [], simulations: [], suivis: [] });

type DeBase = Omit<Services, "origines" | "testeurs" | "utilisateur" | "reserver" | "terminer" | "annuler" | "perso" | "converser">;
type DeRecherche = Pick<Recherche, "projet" | "suivis" | "suivre" | "oublier" | "analyses" | "garderAnalyse" | "noterRecherche">;
export function base(e: Etat, droits: () => Promise<Droits>, change: () => void = () => {}, maintenant: () => string = () => new Date().toISOString()): { espace: DeBase; recherche: DeRecherche; portefeuille: ReturnType<typeof coffre> } {
  const pf = coffre(e.coffre, maintenant, change);
  const copie = <T>(x: T): T => structuredClone(x), le = () => new Date().toISOString();
  const fait = <T>(x: T): Promise<T> => { change(); return Promise.resolve(copie(x)); }, lu = <T>(x: T): Promise<T> => Promise.resolve(copie(x));
  const nu = <T extends { user: string }>({ user: _, ...x }: T) => x as Omit<T, "user">;
  const de = <T extends { user: string }>(L: T[], u: string) => L.filter((x) => x.user === u);
  const recent = <T extends { modifie_le: string }>(L: T[]) => L.map((x, i) => ({ x, i })).sort((a, b) => b.x.modifie_le < a.x.modifie_le ? -1 : b.x.modifie_le > a.x.modifie_le ? 1 : b.i - a.i).map((y) => y.x);
  const projet = (u: string, id: string | null) => e.projets.find((x) => x.user === u && x.id === id), conv = (u: string, id: string | null) => e.conversations.find((x) => x.user === u && x.id === id);
  const noter = (u: string, id: string, poser: Projet["criteres"], retirer: string[]) => { for (const [champ, critere] of Object.entries(poser)) e.historique.unshift({ user: u, projet: id, champ, critere, date: le() }); for (const champ of retirer) e.historique.unshift({ user: u, projet: id, champ, critere: null, date: le() }); };
  const effacer = (u: string, id: string) => { e.conversations = e.conversations.filter((x) => !(x.user === u && x.id === id)); e.messages = e.messages.filter((x) => !(x.user === u && x.conversation === id)); };
  const garder = <T extends { user: string; projet_id: string; date: string }>(L: T[], x: T, meme: (y: T) => boolean, max: number) => { const p = (y: T) => y.user === x.user && y.projet_id === x.projet_id; return [x, ...L.filter((y) => p(y) && !meme(y))].slice(0, max).concat(L.filter((y) => !p(y))); };
  const parDate = <T extends { date: string }>(L: T[]) => L.slice().sort((a, b) => b.date < a.date ? -1 : b.date > a.date ? 1 : 0);
  const espace: DeBase = {
    droits,
    compte: (u) => lu(e.comptes[u] ?? { prenom: "", nom: "" }),
    nommer: (u, c) => { e.comptes[u] = c; return fait(undefined); },
    projets: (u) => lu(recent(de(e.projets, u)).map(nu)),
    creer: (u, p, c) => {
      const d = c ? conv(u, c) : null; if (c && !d) return lu(null);
      const id = "p" + ++e.n; e.projets.push({ user: u, id, ...copie(p), statut: "actif", cree_le: le(), modifie_le: le() }); noter(u, id, p.criteres, []);
      if (d) Object.assign(d, { projet_id: id, parcours: null, criteres: {} });
      return fait(id);
    },
    decrire: (u, id, x) => { const p = projet(u, id); if (p) Object.assign(p, x, { modifie_le: le() }); return fait(undefined); },
    supprimer: (u, id, discussions) => {
      const siens = <T extends { user: string; projet_id: string | null }>(L: T[]) => L.filter((x) => !(x.user === u && x.projet_id === id));
      for (const c of de(e.conversations, u)) if (c.projet_id === id) { if (discussions) effacer(u, c.id); else c.projet_id = null; }
      e.projets = e.projets.filter((x) => !(x.user === u && x.id === id)); e.souvenirs = siens(e.souvenirs); e.analyses = siens(e.analyses); e.recherches = siens(e.recherches); e.simulations = siens(e.simulations); e.suivis = siens(e.suivis);
      e.historique = e.historique.filter((x) => !(x.user === u && x.projet === id));
      return fait(undefined);
    },
    historique: (u, id) => lu(de(e.historique, u).filter((x) => x.projet === id).slice(0, 100).map(({ champ, critere, date }) => ({ champ, critere, date }))),
    conversations: (u) => lu(recent(de(e.conversations, u)).map(nu)),
    portefeuille: (u) => pf.lire(u),
    parlerDe: (u, id, bien) => { const c = conv(u, id); if (c) c.bien_id = bien; return fait(undefined); },
    creerConversation: (u, p, titre, bien) => { const id = "c" + ++e.n; e.conversations.push({ user: u, id, titre, projet_id: p, bien_id: bien ?? null, parcours: null, criteres: {}, cree_le: le(), modifie_le: le() }); return fait(id); },
    renommer: (u, id, titre) => { const c = conv(u, id); if (c) c.titre = titre; return fait(undefined); },
    ranger: (u, id, p, parcours, reprendre) => {
      const c = conv(u, id), q = p ? projet(u, p) : null; if (!c || (p && !q)) return lu(false);
      if (q) { const ajouts = Object.fromEntries(Object.entries(reprendre).filter(([k]) => !q.criteres[k])); q.parcours ??= parcours; Object.assign(q.criteres, copie(ajouts)); if (Object.keys(ajouts).length) q.modifie_le = le(); noter(u, q.id, ajouts, []); }
      Object.assign(c, { projet_id: p, parcours: null, criteres: {} });
      return fait(true);
    },
    supprimerConversation: (u, id) => { effacer(u, id); return fait(undefined); },
    chercher: (u, texte) => {
      const t = texte.toLowerCase();
      return lu(recent(de(e.conversations, u)).flatMap((c) => {
        const m = e.messages.filter((x) => x.user === u && x.conversation === c.id && x.texte.toLowerCase().includes(t)).pop();
        return m || c.titre.toLowerCase().includes(t) ? [{ id: c.id, extrait: m ? m.texte.slice(Math.max(0, m.texte.toLowerCase().indexOf(t) - 41)).slice(0, 120) : "" }] : [];
      }).slice(0, 50));
    },
    messages: (u, id) => lu(de(e.messages, u).filter((x) => x.conversation === id).slice(-200).map(({ auteur, texte, choix }) => ({ auteur, texte, choix }))),
    enregistrer: (u, x) => {
      const c = x.conversation ? conv(u, x.conversation) : null, p = x.projet ? projet(u, x.projet) : null;
      if ((x.conversation && (!c || c.projet_id !== x.projet)) || (x.projet && !p)) return lu(false);
      const z = p ?? c; if (!z) return lu(false);
      z.parcours = x.parcours ?? z.parcours; for (const k of x.retirer) delete z.criteres[k]; Object.assign(z.criteres, copie(x.poser));
      if (p) { p.modifie_le = le(); noter(u, p.id, x.poser, x.retirer); }
      if (x.question && c) { e.messages.push({ user: u, conversation: c.id, auteur: "personne", texte: x.question, choix: [] }, { user: u, conversation: c.id, auteur: "assistant", texte: x.reponse!, choix: x.choix ?? [] }); c.modifie_le = le(); }
      for (const s of x.souvenirs ?? []) if (s.general || p) e.souvenirs.unshift({ user: u, id: ++e.n, projet_id: s.general ? null : p!.id, conversation_id: x.conversation, texte: s.texte, origine: "dit", confirme: !s.general, cree_le: le() });
      return fait(true);
    },
    souvenirs: (u) => lu(de(e.souvenirs, u).map(nu)),
    garderSouvenir: (u, x) => { const s = e.souvenirs.find((y) => y.user === u && y.id === x.id); if (s) Object.assign(s, { texte: x.texte, confirme: x.confirme }); else e.souvenirs.unshift({ user: u, id: ++e.n, projet_id: x.projet, texte: x.texte, origine: "saisi", confirme: x.confirme, cree_le: le() }); return fait(undefined); },
    oublierSouvenir: (u, id) => { e.souvenirs = e.souvenirs.filter((x) => !(x.user === u && x.id === id)); return fait(undefined); },
    dossier: (u, p) => { const L = <T extends { user: string; projet_id: string; date: string }>(M: T[]) => parDate(de(M, u).filter((x) => !p || x.projet_id === p)).map(nu); return lu({ analyses: L(e.analyses), suivis: L(e.suivis), recherches: L(e.recherches), simulations: L(e.simulations) } as Dossier); },
    lierSimulation: (u, p, x) => { e.simulations = garder(e.simulations, { user: u, projet_id: p, ...x, date: le() }, (y) => y.simulation === x.simulation, 100); return fait(undefined); },
    delierSimulation: (u, p, id) => { e.simulations = e.simulations.filter((x) => !(x.user === u && x.projet_id === p && x.simulation === id)); return fait(undefined); },
  };
  const recherche: DeRecherche = {
    projet: (u, id) => lu(projet(u, id) ?? null),
    suivis: (u, p) => lu(de(e.suivis, u).filter((x) => x.projet_id === p).map(({ ref, statut, commentaire, loyer, apercu }) => ({ ref, statut, commentaire, loyer, apercu }))),
    suivre: (u, p, s) => { e.suivis = garder(e.suivis, { user: u, projet_id: p, ...s, apercu: s.apercu ?? {}, date: le() }, (y) => y.ref === s.ref, 1000); return fait(undefined); },
    oublier: (u, p, ref) => { e.suivis = e.suivis.filter((x) => !(x.user === u && x.projet_id === p && (ref === null ? x.statut === "ecarte" : x.ref === ref))); return fait(undefined); },
    analyses: (u, p) => lu(parDate(de(e.analyses, u).filter((x) => x.projet_id === p)).map(({ ref, type, ville, chiffres, date }) => ({ ref, type, ville, chiffres, date }))),
    garderAnalyse: (u, p, a, max) => { e.analyses = garder(e.analyses, { user: u, projet_id: p, ...a, date: le() }, (y) => y.ref === a.ref, max); return fait(undefined); },
    noterRecherche: (u, p, r, max) => { e.recherches = garder(e.recherches, { user: u, projet_id: p, ...r, date: le() }, () => false, max); return fait(undefined); },
  };
  return { espace, recherche, portefeuille: pf };
}

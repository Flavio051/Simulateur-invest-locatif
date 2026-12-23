// L'espace de travail : discussions, projets, mémoire et tableau de bord. Aucune IA et aucun réseau ici, seulement les contrôles et la mise en forme.
import { sansCoordonnees } from "../_shared/coordonnees.ts";
import { type BienEtudie, type Chiffre, nommes } from "../_shared/etude.ts";
import { bilan, cite, concerne, type Criteres, nomDe, PARCOURS, type Parcours, saisir } from "../_shared/projet.ts";

export const STATUTS = { actif: "Actif", pause: "En pause", termine: "Terminé" } as const;
export type Statut = keyof typeof STATUTS;
export interface Projet { id: string; nom: string; description: string; statut: Statut; parcours: Parcours | null; criteres: Criteres; cree_le: string; modifie_le: string }
/** projet_id vide : discussion indépendante. parcours et criteres : ce qui y a été noté, sans projet pour l'accueillir. */
export interface Conversation { id: string; titre: string; projet_id: string | null; bien_id?: string | null; parcours: Parcours | null; criteres: Criteres; cree_le: string; modifie_le: string } // bien_id : bien du portefeuille dont parle la discussion
/** projet_id vide : préférence valable partout, utilisée seulement une fois confirmée. */
export interface Souvenir { id: number; projet_id: string | null; conversation_id?: string | null; texte: string; origine: "dit" | "saisi"; confirme: boolean; cree_le: string }
export interface BienTrouve { ref: string; type: string; ville: string; prix: number; note: number }
export interface Dossier {
  analyses: Array<{ projet_id: string; ref: string; type: string; ville: string; chiffres: BienEtudie["chiffres"]; date: string }>;
  suivis: Array<{ projet_id: string; ref: string; statut: "favori" | "ecarte"; commentaire: string; apercu: { type?: string; ville?: string; prix?: number }; date: string }>;
  recherches: Array<{ projet_id: string; resume: { total: number | null; lus: number; retenus: number; lieux: string[]; filtres: string[] }; biens: BienTrouve[]; date: string }>;
  simulations: Array<{ projet_id: string; simulation: string; nom: string; chiffres: BienEtudie["chiffres"]; date: string }>;
}
export const TITRE_MAX = 80, CONVERSATIONS_MAX = 1000, SOUVENIRS_MAX = 100, NOTE_OPPORTUNITE = 80;

export const estParcours = (p: unknown): p is Parcours => typeof p === "string" && Object.hasOwn(PARCOURS, p);
export const ligne = (v: unknown, max: number) => typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "";
export const vueProjet = (p: Projet) => ({ ...p, bilan: bilan(p.parcours, p.criteres) });
/** Le résumé d'une discussion sans projet : même forme qu'un projet, mais rien n'est partagé avec les autres discussions. */
export const vueLibre = (c: Conversation | null) => ({ id: "libre-" + (c?.id ?? "nouvelle"), libre: true, nom: "", description: "", statut: "actif" as Statut, parcours: c?.parcours ?? null, criteres: c?.criteres ?? {}, cree_le: c?.cree_le ?? "", modifie_le: c?.modifie_le ?? "", bilan: bilan(c?.parcours ?? null, c?.criteres ?? {}) });
export const vueConversation = ({ id, titre, projet_id, bien_id, cree_le, modifie_le }: Conversation) => ({ id, titre, projet_id, bien_id: bien_id ?? null, cree_le, modifie_le });

/** Titre d'une nouvelle discussion : celui de l'IA s'il est court et propre, sinon le début du premier message. */
export function titreDe(question: string, propose: unknown): string {
  const t = ligne(propose, 200).replace(/^[«"\s]+|[»".\s]+$/g, "");
  if (t.length >= 3 && t.length <= 60) return sansCoordonnees(t);
  const q = sansCoordonnees(ligne(question, 400));
  return q.length <= 60 ? q : q.slice(0, 60).replace(/\s+\S*$/, "") + "…";
}

/** Les champs d'un formulaire de projet. Texte d'erreur si une valeur ne convient pas ; une valeur vide retire l'information. */
export function lireCriteres(brut: unknown, parcours: Parcours | null, actuels: Criteres, date: string): { poser: Criteres; retirer: string[] } | string {
  const r = { poser: {} as Criteres, retirer: [] as string[] };
  if (brut === undefined || brut === null) return r;
  if (typeof brut !== "object" || Array.isArray(brut)) return "Informations illisibles.";
  for (const [k, v] of Object.entries(brut)) {
    if (!concerne(k, parcours)) continue; // champ d'un autre type de projet
    if (v === null || v === "") { if (actuels[k]) r.retirer.push(k); continue; }
    const c = saisir(k, v, actuels[k]?.importance, date);
    if (!c) return `« ${nomDe(k, parcours)} » : cette valeur ne convient pas.`;
    if (actuels[k]?.valeur !== c.valeur || actuels[k]?.origine === "deduit") r.poser[k] = c;
  }
  return r;
}
/** Ce qu'une discussion a noté et qui peut rejoindre un projet : jamais ce que le projet contient déjà. */
export const aReprendre = (c: Conversation, p: { parcours: Parcours | null; criteres: Criteres }) => Object.fromEntries(Object.entries(c.criteres).filter(([k]) => !p.criteres[k] && concerne(k, p.parcours ?? c.parcours)));

export interface ARetenir { texte: string; general: boolean }
const nu = (t: string) => t.toLowerCase().normalize("NFD").replace(/[^a-z0-9]+/g, " ").trim();
/** Ce que l'IA propose de retenir. Gardé seulement si le passage cité est dans le dernier message et n'est pas déjà connu. */
export function lireMemoire(brut: unknown, message: string, projet: string | null, connus: Souvenir[]): ARetenir[] {
  const L: ARetenir[] = [];
  for (const x of (Array.isArray(brut) ? brut : []).slice(0, 5)) {
    const texte = sansCoordonnees(ligne(x?.texte, 200)), general = x?.portee === "general";
    if (texte.length < 3 || (!general && !projet) || !cite(message, x?.citation, texte)) continue;
    const memes = connus.filter((s) => s.projet_id === (general ? null : projet));
    if (memes.length >= SOUVENIRS_MAX || memes.some((s) => nu(s.texte) === nu(texte)) || L.some((s) => nu(s.texte) === nu(texte))) continue;
    L.push({ texte, general });
  }
  return L.slice(0, 2);
}

const UTILES: Chiffre[] = ["prix", "surface", "cout_total", "mensualite", "loyer", "loyer_equilibre", "cashflow", "rendement_net"];
const court = (c: BienEtudie["chiffres"]) => nommes(Object.fromEntries(UTILES.filter((k) => c[k] !== undefined).map((k) => [k, c[k]])));
/** Ce que l'IA reçoit de la mémoire : le projet de la discussion et les préférences confirmées. Jamais un autre projet, ni une autre discussion. */
export function contextePourIA(p: Projet | null, souvenirs: Souvenir[], d: Dossier | null) {
  const generales = souvenirs.filter((s) => !s.projet_id && s.confirme).slice(0, 20).map((s) => s.texte), sien = (x: { projet_id: string }) => x.projet_id === p?.id;
  if (!p) return { discussion: "sans projet", ...(generales.length ? { preferences_generales: generales } : {}) };
  const decisions = souvenirs.filter((s) => s.projet_id === p.id).slice(0, 20).map((s) => s.texte);
  const analyses = (d?.analyses ?? []).filter(sien).slice(0, 5).map((a) => ({ bien: `${a.type} à ${a.ville}`, le: a.date.slice(0, 10), chiffres: court(a.chiffres) }));
  const simulations = (d?.simulations ?? []).filter(sien).slice(0, 5).map((s) => ({ nom: s.nom, chiffres: court(s.chiffres) }));
  const favoris = (d?.suivis ?? []).filter((x) => sien(x) && x.statut === "favori").slice(0, 8).map((x) => ({ type: x.apercu.type ?? "", ville: x.apercu.ville ?? "", prix: x.apercu.prix ?? null, note_personnelle: x.commentaire.slice(0, 200) }));
  const r = (d?.recherches ?? []).find(sien);
  return {
    discussion: "dans un projet", projet: { nom: p.nom, description: p.description, statut: STATUTS[p.statut] },
    ...(decisions.length ? { decisions_du_projet: decisions } : {}), ...(generales.length ? { preferences_generales: generales } : {}),
    ...(analyses.length ? { analyses_precedentes: analyses } : {}), ...(simulations.length ? { simulations_du_projet: simulations } : {}), ...(favoris.length ? { favoris } : {}),
    ...(r ? { derniere_recherche: { le: r.date.slice(0, 10), biens_notes: r.resume.retenus, lieux: r.resume.lieux } } : {}),
  };
}

/** Le tableau de bord : ce qui a été enregistré, et les biens bien notés de la dernière recherche de chaque projet, sans ceux écartés. */
export function tableau(d: Dossier) {
  const vus = new Set<string>(), opportunites: Array<BienTrouve & { projet_id: string; date: string }> = [];
  for (const r of d.recherches) {
    if (vus.has(r.projet_id)) continue; // les plus récentes d'abord
    vus.add(r.projet_id);
    for (const b of r.biens) if (b.note >= NOTE_OPPORTUNITE && !d.suivis.some((s) => s.projet_id === r.projet_id && s.ref === b.ref && s.statut === "ecarte")) opportunites.push({ ...b, projet_id: r.projet_id, date: r.date });
  }
  return { analyses: d.analyses, favoris: d.suivis.filter((s) => s.statut === "favori").map(({ statut: _, ...s }) => s), recherches: d.recherches.map(({ biens: _, ...r }) => r), simulations: d.simulations, opportunites: opportunites.sort((a, b) => b.note - a.note).slice(0, 12), seuil: NOTE_OPPORTUNITE };
}

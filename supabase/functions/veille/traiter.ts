// Le passage des alertes, lancé par une tâche planifiée et jamais par le navigateur. Éteint par défaut. Aucune IA ici.
import { ErreurCatalogue, PAR_PAGE } from "../_shared/catalogue.ts";
import { bilan, CHAMPS, type Criteres, type Parcours } from "../_shared/projet.ts";
import type { Resultat } from "../_shared/recherche.ts";

export interface Alerte { id: string; user_id: string; projet_id: string; note_min: number; depuis_le: string; parcours: Parcours | null; criteres: Criteres }
export interface Passage { alertes: number; lues: number; trouvees: number; erreurs: number }
export interface Services {
  secret: string; active: boolean; plafond: number; cle: string;
  ouvrir(): Promise<number>;
  lues(): Promise<number>; // annonces lues par la veille depuis 24 heures
  noterPassage(id: number, b: Passage): Promise<void>;
  prendre(): Promise<Alerte | null>;
  dejaVus(a: Alerte): Promise<string[]>;
  chercher(a: Alerte, depuis: string, suites: Array<string | null> | null, retires: Set<string>): Promise<Resultat>;
  terminer(id: string, debut: string, biens: Array<{ ref: string; note: number }>, probleme: string | null): Promise<number>;
  maintenant?: () => number;
}
export const PAGES_MAX = 3, DUREE_MAX = 90_000;
const RECUL = 48 * 3600_000; // une annonce peut arriver chez le fournisseur après sa mise en vente ; les biens déjà signalés ne reviennent pas

// Comparaison en temps constant : la durée de la réponse n'aide pas à deviner le secret
async function egal(a: string, b: string) {
  const h = async (t: string) => new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(t))), [x, y] = await Promise.all([h(a), h(b)]);
  return x.reduce((s, v, i) => s | (v ^ y[i]), 0) === 0;
}
const rep = (status: number, corps: unknown) => Response.json(corps, { status, headers: { "Cache-Control": "no-store" } });

export async function traiter(req: Request, s: Services): Promise<Response> {
  if (req.method !== "POST") return rep(405, { erreur: "methode" });
  if (s.secret.length < 32 || !await egal(req.headers.get("x-veille-secret") || "", s.secret)) return rep(401, { erreur: "secret" });
  if (!s.active) return rep(200, { etat: "eteinte" });
  if (!s.cle) return rep(503, { erreur: "cle" });
  const heure = s.maintenant ?? Date.now, debut = heure(), b: Passage = { alertes: 0, lues: 0, trouvees: 0, erreurs: 0 };
  let etat = "fini";
  try {
    const id = await s.ouvrir(), avant = await s.lues();
    try {
      while (true) {
        if (avant + b.lues + PAR_PAGE > s.plafond) { etat = "plafond"; break; }
        if (heure() - debut > DUREE_MAX) { etat = "temps"; break; }
        const a = await s.prendre(); if (!a) break;
        b.alertes++;
        try {
          const p = a.parcours ? bilan(a.parcours, a.criteres) : null;
          if (!p?.pret) { await s.terminer(a.id, new Date(heure()).toISOString(), [], p?.manque.length ? `Il manque dans le projet : ${p.manque.map((k) => CHAMPS[k].nom.toLowerCase()).join(", ")}.` : "Le lieu, le budget et le type de bien du projet sont à confirmer."); continue; }
          const moment = new Date(heure()).toISOString(), depuis = new Date(Date.parse(a.depuis_le) - RECUL).toISOString(), retires = new Set(await s.dejaVus(a)), biens: Array<{ ref: string; note: number }> = [];
          let suites: Array<string | null> | null = null;
          for (let page = 0; page < PAGES_MAX; page++) {
            if (page && avant + b.lues + PAR_PAGE > s.plafond) break;
            const r = await s.chercher(a, depuis, suites, retires); b.lues += r.lus;
            for (const x of r.biens) if (x.avis.note !== null && x.avis.note >= a.note_min && x.avis.groupe !== "partiel") biens.push({ ref: x.id, note: x.avis.note });
            suites = r.suite; if (!suites) break;
          }
          b.trouvees += await s.terminer(a.id, moment, biens, null);
        } catch (e) {
          if (e instanceof ErreurCatalogue && e.statut === 422) { await s.terminer(a.id, new Date(heure()).toISOString(), [], e.message.slice(0, 300)); continue; } // à corriger dans le projet
          b.erreurs++; console.error("veille", e instanceof Error ? e.message.slice(0, 200) : "erreur"); // l'alerte sera reprise dans une heure
          if (e instanceof ErreurCatalogue) { etat = "fournisseur"; break; } // clé, quota ou panne : inutile d'insister
        }
      }
    } finally { await s.noterPassage(id, b); }
  } catch (e) { console.error("veille base", e instanceof Error ? e.message.slice(0, 200) : "erreur"); return rep(503, { erreur: "base", ...b }); }
  return rep(200, { etat, ...b });
}

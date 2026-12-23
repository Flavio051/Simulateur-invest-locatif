// Le relevé quotidien des biens suivis, lancé par une tâche planifiée et jamais par le navigateur. Éteint par défaut. Aucune IA ici.
import { ErreurCatalogue } from "../_shared/catalogue.ts";
import type { Droits } from "../_shared/formule.ts";
import { estTesteur } from "../_shared/porte.ts";
import type { Portefeuille } from "../_shared/portefeuille.ts";
import { egal } from "../_shared/secret.ts";
import { relireBien, type Services as Relecture } from "../portefeuille/traiter.ts";

export interface Suivi { user: string; bien: string }
export interface Services extends Pick<Relecture, "cle" | "appel" | "noter"> {
  secret: string; active: boolean; plafond: number; testeurs: string[];
  aRelever(avant: string, max: number): Promise<Suivi[]>; // biens suivis chez le fournisseur, pas relus depuis cette date, les plus anciens d'abord
  compte(user: string): Promise<{ email: string; droits: Droits }>;
  lire(user: string, bien: string): Promise<Portefeuille>;
  maintenant?: () => number;
}
export const LUS = 1000; // plus que le plafond : un compte sans accès ne prend la place de personne
export const DUREE_MAX = 90_000, ECART = 20 * 3600_000; // un peu moins d'un jour : l'heure de passage peut varier
const rep = (status: number, corps: unknown) => Response.json(corps, { status, headers: { "Cache-Control": "no-store" } });

export async function traiter(req: Request, s: Services): Promise<Response> {
  if (req.method !== "POST") return rep(405, { erreur: "methode" });
  if (s.secret.length < 32 || !await egal(req.headers.get("x-suivi-secret") || "", s.secret)) return rep(401, { erreur: "secret" });
  if (!s.active) return rep(200, { etat: "eteint" });
  if (!s.cle) return rep(503, { erreur: "cle" });
  const heure = s.maintenant ?? Date.now, debut = heure(), b = { relus: 0, changements: 0, passes: 0, erreurs: 0 }; let etat = "fini";
  try {
    const L = await s.aRelever(new Date(debut - ECART).toISOString(), LUS), acces = new Map<string, boolean>();
    for (const { user, bien } of L) {
      if (b.relus + b.erreurs >= s.plafond) { etat = "plafond"; break; }
      if (heure() - debut > DUREE_MAX) { etat = "temps"; break; } // le reste sera en tête demain
      try {
        // Même accès que dans le site : un compte qui ne peut pas lire d'annonce n'est pas relevé non plus
        if (!acces.has(user)) { const c = await s.compte(user); acces.set(user, estTesteur({ id: user, email: c.email }, s.testeurs) && c.droits.recherche); }
        if (!acces.get(user)) { b.passes++; continue; }
        const p = await s.lire(user, bien), x = p.biens[0]; if (!x) continue; // retiré entre-temps
        b.changements += (await relireBien(user, p, x, s, new Date(heure()).toISOString())).nouveaux; b.relus++;
      } catch (e) {
        b.erreurs++; console.error("suivi-prix", e instanceof Error ? e.message.slice(0, 200) : "erreur");
        if (e instanceof ErreurCatalogue) { etat = "fournisseur"; break; } // clé, quota ou panne : inutile d'insister
      }
    }
  } catch (e) { console.error("suivi-prix base", e instanceof Error ? e.message.slice(0, 200) : "erreur"); return rep(503, { erreur: "base", ...b }); }
  return rep(200, { etat, ...b });
}

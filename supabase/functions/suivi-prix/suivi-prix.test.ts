// deno test supabase/functions/suivi-prix — biens inventés (ceux de la démonstration), aucun appel réseau
import assert from "node:assert/strict";
import { fournisseur } from "../../../demo/annonces.ts";
import { coffre, coffreVide } from "../../../demo/portefeuille.ts";
import { HORLOGE, SUIVIS } from "../../../demo/suivis.ts";
import { DROITS } from "../../../tests/droits-memoire.ts";
import { SOURCE, traiter as portefeuille } from "../portefeuille/traiter.ts";
import { type Services, traiter } from "./traiter.ts";

const SECRET = "x".repeat(40), M = "2026-12-20T10:00:00.000Z";
async function banc(x: Partial<Services> = {}) {
  HORLOGE.ancre = Date.parse(M); HORLOGE.decalage = 0; const c = coffreVide(), heure = () => new Date(HORLOGE.maintenant()).toISOString(), base = coffre(c, heure), appels: string[] = [];
  const appel = ((u: string, o?: RequestInit) => { appels.push(String(u)); return fournisseur(u, o); }) as typeof fetch;
  const s0 = { ...base, origines: ["https://x"], testeurs: ["a@x.fr", "b@x.fr"], cle: "essai", appel, maintenant: heure, droits: () => Promise.resolve(DROITS), projets: () => Promise.resolve([]), utilisateur: (j: string) => Promise.resolve({ id: j, email: j + "@x.fr" }) };
  const site = async (user: string, corps: unknown) => await (await portefeuille(new Request("https://f", { method: "POST", headers: { origin: "https://x", authorization: "Bearer " + user, "content-type": "application/json" }, body: JSON.stringify(corps) }), s0)).json();
  const passer = async (secret = SECRET) => { const r = await traiter(new Request("https://f", { method: "POST", headers: { "x-suivi-secret": secret } }), {
    secret: SECRET, active: true, plafond: 100, testeurs: ["a@x.fr"], cle: "essai", appel, noter: base.noter, lire: base.lire, maintenant: () => HORLOGE.maintenant(),
    compte: (user) => Promise.resolve({ email: user + "@x.fr", droits: DROITS }),
    aRelever: (avant, max) => Promise.resolve(c.biens.filter((b) => c.annonces.some((a) => a.bien_id === b.id && a.source === SOURCE) && (!b.releve_le || b.releve_le < avant)).slice(0, max).map((b) => ({ user: b.user, bien: b.id }))), ...x,
  }); return { statut: r.status, ...await r.json() }; };
  return { c, site, passer, appels };
}
Deno.test("relevé du jour : la baisse est notée et signalée sans que personne n'ouvre le site, une seule fois", async () => {
  const { site, passer, c } = await banc(); await site("a", { action: "ajouter", ref: SUIVIS[0].id }); await site("a", { action: "ajouter", saisie: { type: "maison", ville: "Reims", prix: 100000 } });
  assert.equal((await passer()).relus, 0); // lu à l'instant
  HORLOGE.decalage = 11; const r = await passer(); assert.deepEqual([r.etat, r.relus, r.erreurs], ["fini", 1, 0]); assert.ok(r.changements > 0); assert.equal(c.signaux.length, 1);
  assert.equal((await site("a", { action: "liste" })).alertes[0].prix, 159000);
  HORLOGE.decalage = 12; const n = await passer(); assert.deepEqual([n.relus, n.changements], [1, 0]); assert.equal(c.signaux.length, 1); HORLOGE.decalage = 0;
});
Deno.test("éteint, sans bon secret ou hors phase de test : aucune annonce lue", async () => {
  for (const [x, secret, statut] of [[{ active: false }, SECRET, 200], [{}, "faux", 401], [{ secret: "court" }, "court", 401], [{ cle: "" }, SECRET, 503], [{ testeurs: [] }, SECRET, 200]] as const) {
    const { site, passer, appels } = await banc(x as Partial<Services>); await site("a", { action: "ajouter", ref: SUIVIS[0].id }); HORLOGE.decalage = 11; const n = appels.length; assert.equal((await passer(secret)).statut, statut); assert.equal(appels.length, n); HORLOGE.decalage = 0;
  }
});
Deno.test("plafond, et panne du fournisseur : le passage s'arrête, rien n'est noté comme retiré", async () => {
  const { site, passer } = await banc({ plafond: 1 }); for (const i of [0, 2]) await site("a", { action: "ajouter", ref: SUIVIS[i].id }); HORLOGE.decalage = 3; const r = await passer(); assert.deepEqual([r.etat, r.relus], ["plafond", 1]);
  const p = await banc({ appel: (() => Promise.resolve(new Response("", { status: 503 }))) as typeof fetch }); for (const i of [0, 2]) await p.site("a", { action: "ajouter", ref: SUIVIS[i].id }); HORLOGE.decalage = 3;
  const q = await p.passer(); assert.deepEqual([q.etat, q.relus, q.erreurs], ["fournisseur", 0, 1]); assert.ok(p.c.biens.every((b) => b.etat !== "retire")); HORLOGE.decalage = 0;
});

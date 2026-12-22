// deno test supabase/functions/veille — la base et le fournisseur sont remplacés, aucun appel réseau
import assert from "node:assert/strict";
import { ErreurCatalogue } from "../_shared/catalogue.ts";
import type { Criteres } from "../_shared/projet.ts";
import { type Alerte, PAGES_MAX, type Passage, type Services, traiter } from "./traiter.ts";

const SECRET = "x".repeat(40), T0 = Date.parse("2026-12-23T08:00:00Z");
const c = (valeur: string | number) => ({ valeur, importance: "indispensable" as const, origine: "saisi" as const, date: "2026-12-22" });
const PROJET: Criteres = { zones: c("Reims"), budget_max: c(200000), type_bien: c("appartement") };
const A = (id: string, x: Partial<Alerte> = {}): Alerte => ({ id, user_id: "u", projet_id: "p" + id, note_min: 80, depuis_le: "2026-12-22T08:00:00Z", parcours: "locatif", criteres: PROJET, ...x });
const B = (id: string, note: number | null, groupe = "exact") => ({ id, avis: { note, groupe } });
// deno-lint-ignore no-explicit-any
const page = (biens: any[], suite: string | null = null): any => ({ biens, lus: 20, suite: suite && [suite] });
function banc(L: Alerte[], o: Partial<Services> = {}) {
  const j = { finis: [] as unknown[][], cherches: [] as unknown[][], passage: null as Passage | null, ouverts: 0 }, file = [...L];
  const s: Services = { secret: SECRET, active: true, plafond: 1000, cle: "k", maintenant: () => T0, ouvrir: () => { j.ouverts++; return Promise.resolve(1); }, lues: () => Promise.resolve(0), noterPassage: (_, b) => { j.passage = b; return Promise.resolve(); },
    prendre: () => Promise.resolve(file.shift() ?? null), dejaVus: () => Promise.resolve(["vu"]), terminer: (id, _, b, p) => { j.finis.push([id, b.map((x) => x.ref).join(), p]); return Promise.resolve(b.length); },
    chercher: (a, depuis, suites, retires) => { j.cherches.push([a.id, depuis, suites, [...retires]]); return Promise.resolve(page([B("a", 92), B("b", 70), B("c", null), B("d", 95, "partiel")])); }, ...o };
  const go = async (secret = SECRET, method = "POST") => { const r = await traiter(new Request("https://f.test", { method, headers: { "x-veille-secret": secret } }), s); return { statut: r.status, d: await r.json() }; };
  return { j, go };
}
Deno.test("fermée sans le bon secret, éteinte par défaut : aucune lecture", async () => {
  const x = banc([A("1")]); assert.equal((await x.go("faux")).statut, 401); assert.equal((await x.go("")).statut, 401); assert.equal((await x.go(SECRET, "GET")).statut, 405);
  const court = banc([A("1")], { secret: "" }); assert.equal((await court.go("")).statut, 401, "secret non posé : fermée");
  const off = banc([A("1")], { active: false }); assert.deepEqual((await off.go()).d, { etat: "eteinte" });
  for (const b of [x, court, off]) { assert.equal(b.j.ouverts, 0); assert.deepEqual(b.j.cherches, []); }
});
Deno.test("garde les biens à la note voulue, sans revenir sur ceux déjà vus", async () => {
  const { j, go } = banc([A("1"), A("2", { note_min: 100 })]), r = await go();
  assert.deepEqual(r.d, { etat: "fini", alertes: 2, lues: 40, trouvees: 1, erreurs: 0 }); assert.deepEqual(j.finis, [["1", "a", null], ["2", "", null]]);
  assert.deepEqual(j.cherches[0], ["1", "2026-12-20T08:00:00.000Z", null, ["vu"]]); assert.deepEqual(j.passage, { alertes: 2, lues: 40, trouvees: 1, erreurs: 0 });
});
Deno.test("pages suivantes, et plafonds", async () => {
  const p = banc([A("1")], { chercher: () => Promise.resolve(page([], "s")) }); assert.equal((await p.go()).d.lues, 20 * PAGES_MAX);
  const q = banc([A("1"), A("2")], { plafond: 100, lues: () => Promise.resolve(70) }), r = await q.go(); assert.equal(r.d.etat, "plafond"); assert.equal(r.d.lues, 20); assert.equal(q.j.finis.length, 1);
  const z = banc([A("1")], { plafond: 10 }); assert.equal((await z.go()).d.etat, "plafond"); assert.deepEqual(z.j.cherches, []);
});
Deno.test("projet à compléter : dit à la personne ; panne : reprise plus tard", async () => {
  const i = banc([A("1", { criteres: { zones: c("Reims") } })]); await i.go(); assert.match(String(i.j.finis[0][2]), /budget maximum, type de bien/); assert.deepEqual(i.j.cherches, []);
  const l = banc([A("1"), A("2")], { chercher: (a) => a.id === "1" ? Promise.reject(new ErreurCatalogue("Lieu non reconnu : Reimz.", 422)) : Promise.resolve(page([])) }); assert.equal((await l.go()).d.erreurs, 0); assert.deepEqual(l.j.finis, [["1", "", "Lieu non reconnu : Reimz."], ["2", "", null]]);
  const f = banc([A("1"), A("2")], { chercher: () => Promise.reject(new ErreurCatalogue("quota")) }), r = await f.go(); assert.equal(r.d.etat, "fournisseur"); assert.equal(r.d.erreurs, 1); assert.deepEqual(f.j.finis, []); assert.equal(f.j.passage?.erreurs, 1);
  const d = banc([], { ouvrir: () => Promise.reject(new Error("base")) }); assert.equal((await d.go()).statut, 503);
});

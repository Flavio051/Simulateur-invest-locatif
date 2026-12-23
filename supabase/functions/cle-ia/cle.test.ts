// cd supabase/functions/cle-ia && deno test --allow-env .
import assert from "node:assert/strict";
import { DROITS } from "../../../tests/droits-memoire.ts";
import { essayerCle, iaDuCompte } from "../_shared/cle.ts";
import { type Services, traiter } from "./traiter.ts";

const CLAUDE = "sk-ant-api03-" + "a".repeat(30) + "WXYZ", OPENAI = "sk-proj-" + "b".repeat(30) + "1234";
function banc(x: Partial<Services> = {}) {
  const j: string[] = [], s: Services = {
    origines: ["https://site.fr"], utilisateur: (t) => Promise.resolve(t === "a" ? { id: "a", email: "a@exemple.fr" } : null), droits: () => Promise.resolve(DROITS),
    essayer: (f) => { j.push("essai " + f); return Promise.resolve("ok"); }, poser: (_u, f) => { j.push("pose " + f); return Promise.resolve(true); }, retirer: (u) => { j.push("retire " + u); return Promise.resolve(); }, ...x,
  };
  const go = async (corps: unknown, jeton = "a") => { const r = await traiter(new Request("https://f/", { method: "POST", headers: { origin: "https://site.fr", authorization: "Bearer " + jeton }, body: JSON.stringify(corps) }), s), t = await r.text(); return { statut: r.status, t, d: JSON.parse(t) }; };
  return { j, go };
}
Deno.test("clé vérifiée puis enregistrée, jamais renvoyée en entier", async () => {
  for (const [f, cle] of [["anthropic", CLAUDE], ["openai", OPENAI]]) {
    const { j, go } = banc(), r = await go({ action: "poser", fournisseur: f, cle: ` ${cle}\n` });
    assert.equal(r.statut, 200); assert.deepEqual(r.d, { fournisseur: f, fin: cle.slice(-4) }); assert.ok(!r.t.includes(cle)); assert.deepEqual(j, ["essai " + f, "pose " + f]);
  }
});
Deno.test("refus : formule, forme, fournisseur, clé refusée ou non vérifiable, visiteur", async () => {
  const sans = banc({ droits: () => Promise.resolve({ ...DROITS, cle_perso: false }) }); assert.equal((await sans.go({ action: "poser", fournisseur: "openai", cle: OPENAI })).statut, 403); assert.deepEqual(sans.j, []);
  assert.equal((await sans.go({ action: "retirer" })).statut, 200, "retirer reste permis"); assert.deepEqual(sans.j, ["retire a"]);
  const b = banc();
  for (const [f, cle, code] of [["openai", CLAUDE, "forme"], ["anthropic", OPENAI, "forme"], ["openai", "bonjour", "forme"], ["autre", OPENAI, "fournisseur"], ["toString", OPENAI, "fournisseur"]]) assert.equal((await b.go({ action: "poser", fournisseur: f, cle })).d.erreur.code, code);
  assert.deepEqual(b.j, []); assert.equal((await b.go({ action: "retirer" }, "z")).statut, 401);
  for (const x of ["refusee", "injoignable"] as const) { const r = banc({ essayer: () => Promise.resolve(x) }), q = await r.go({ action: "poser", fournisseur: "openai", cle: OPENAI }); assert.equal(q.d.erreur.code, x); assert.deepEqual(r.j, []); }
  const p = await banc({ poser: () => Promise.reject(new Error("poser 500")) }).go({ action: "poser", fournisseur: "openai", cle: OPENAI }); assert.equal(p.statut, 503); assert.ok(!p.t.includes(OPENAI));
});
Deno.test("essai de la clé : une lecture gratuite, clé en en-tête", async () => {
  const vu: Array<[string, Headers]> = [], f = (statut: number) => ((u: string, o: RequestInit) => { vu.push([u, new Headers(o.headers)]); return Promise.resolve(new Response("{}", { status: statut })); }) as unknown as typeof fetch;
  assert.equal(await essayerCle("anthropic", CLAUDE, "claude-opus-5-6", f(200)), "ok"); assert.equal(await essayerCle("openai", OPENAI, "gpt-6.2-sol", f(401)), "refusee"); assert.equal(await essayerCle("openai", OPENAI, "gpt-6.2-sol", f(500)), "injoignable");
  assert.equal(vu[0][0], "https://api.anthropic.com/v1/models/claude-opus-5-6"); assert.equal(vu[0][1].get("x-api-key"), CLAUDE); assert.equal(vu[1][0], "https://api.openai.com/v1/models/gpt-6.2-sol"); assert.equal(vu[1][1].get("authorization"), "Bearer " + OPENAI);
});
Deno.test("lecture de la clé : une panne de la base n'est jamais prise pour « pas de clé »", async () => {
  const base = (r: unknown) => ({ rpc: () => Promise.resolve(r) }), creer = (f: string, cle: string) => ({ nom: f + cle, testSeul: false, generer: () => Promise.reject(new Error()) });
  assert.equal(await iaDuCompte(base({ data: null, error: null }), "a", creer), null); assert.equal((await iaDuCompte(base({ data: { fournisseur: "openai", cle: "x" }, error: null }), "a", creer))!.nom, "openaix");
  await assert.rejects(iaDuCompte(base({ data: null, error: { code: "57014" } }), "a", creer));
});

// deno test supabase/functions/trouver-biens — le fournisseur est remplacé, aucun appel réseau
import assert from "node:assert/strict";
import { DROITS, droits } from "../../../tests/droits-memoire.ts";
import { suivisMemoire } from "../../../tests/suivis-memoire.ts";
import { parametres } from "../_shared/catalogue.ts";
import { type Services, traiter } from "./traiter.ts";

const ID = "0b8f3a52-1111-4222-8333-444455556666";
const L = (x = {}) => ({ id: ID, title: "", property_type: "appartement", price: 120000, price_per_sqm: 3000, surface: 40, rooms: 2, dpe_letter: "D", commune: { code: "51454", name: "Reims" }, photos: ["http://x.fr/a.jpg", "https://x.fr/b.jpg"], sources: [{ id: "a", name: "Site A" }], on_sale_since: "2026-12-01T00:00:00Z", ...x });
function banc(reponse: unknown, status = 200, o: Partial<Services> = {}) {
  const vus: string[] = [];
  const s: Services = {
    origines: ["https://site.test"], testeurs: ["moi@exemple.fr"], cle: "cle-test", droits, projet: () => Promise.resolve(null), ...suivisMemoire(),
    utilisateur: (t) => Promise.resolve(t === "moi" ? { id: "u1", email: "Moi@exemple.fr" } : t === "autre" ? { id: "u2", email: "autre@exemple.fr" } : t === "vide" ? { id: "u3", email: "" } : null),
    appel: ((u: string, i: RequestInit) => { vus.push(u); assert.equal(new Headers(i.headers).get("authorization"), "Bearer cle-test"); return Promise.resolve(Response.json(reponse, { status })); }) as unknown as typeof fetch, ...o,
  };
  const go = (corps: unknown, jeton = "moi", origin = "https://site.test") => traiter(new Request("https://f.test", { method: "POST", headers: { origin, authorization: "Bearer " + jeton }, body: JSON.stringify(corps) }), s);
  return { vus, go };
}

Deno.test("recherche : filtres traduits, réponse réduite à l'utile", async () => {
  const { vus, go } = banc({ data: [L(), L({ price: 0 })], next_cursor: "abc", total: 57, total_capped: false });
  const r = await go({ communes: ["51454", "x"], prixMax: 150000, surfaceMin: 30.5, piecesMin: 2, type: "appartement" }), d = await r.json(), q = new URL(vus[0]).searchParams;
  assert.equal(r.status, 200); assert.equal(q.get("commune"), "51454"); assert.equal(q.get("max_price"), "150000"); assert.equal(q.get("min_surface"), "30.5"); assert.equal(q.get("min_rooms"), "2"); assert.equal(q.get("viager"), "exclude"); assert.equal(q.get("limit"), "20");
  assert.equal(d.biens.length, 1); assert.equal(d.biens[0].photo, "https://x.fr/b.jpg"); assert.equal(d.biens[0].titre, "Appartement"); assert.equal(d.suite, "abc"); assert.equal(d.total, 57);
});
Deno.test("DPE : filtré ici, un DPE inconnu est écarté", async () => {
  const { go } = banc({ data: [L(), L({ dpe_letter: "F" }), L({ dpe_letter: null })], next_cursor: null }), d = await (await go({ departement: "51", dpe: "E" })).json();
  assert.equal(d.biens.length, 1); assert.equal(d.lus, 3); assert.equal(d.suite, null); assert.equal(d.total, null);
});
Deno.test("un seul secteur envoyé, et jamais de recherche sans lieu", () => {
  const q = parametres({ lat: 49.2, lon: 4, rayonKm: 10, communes: ["51454"], departement: "51" })!;
  assert.equal(q.get("radius_m"), "10000"); assert.equal(q.has("commune"), false); assert.equal(q.has("departement"), false);
  assert.equal(parametres({ prixMax: 100000 }), null); assert.equal(parametres({ departement: "51&x=1" }), null);
  assert.equal(parametres({ communes: ["2A004"] })!.get("commune"), "2A004");
});
Deno.test("neuf ou ancien : filtre du fournisseur, sinon les deux", () => {
  const n = (neuf?: unknown) => parametres({ departement: "51", neuf })!.get("neuf");
  assert.equal(n("neuf"), "only"); assert.equal(n("ancien"), "exclude"); assert.equal(n(), null); assert.equal(n("x"), null);
});
Deno.test("réservé aux comptes de test, fermé par défaut", async () => {
  const { vus, go } = banc({ data: [] });
  assert.equal((await go({ departement: "51" }, "autre")).status, 403); assert.equal((await go({ departement: "51" }, "vide")).status, 403);
  assert.equal((await go({ departement: "51" }, "faux")).status, 401); assert.equal((await go({ departement: "51" }, "moi", "https://autre.test")).status, 403);
  assert.equal((await banc({}, 200, { testeurs: [] }).go({ departement: "51" })).status, 403); assert.equal((await banc({}, 200, { cle: "" }).go({ departement: "51" })).status, 503);
  assert.equal((await go({})).status, 400); assert.equal((await go({ id: "../me" })).status, 400); assert.deepEqual(vus, []);
});
Deno.test("formule sans recherche : refusée avant tout appel ; formule illisible : fermée", async () => {
  const g = banc({ data: [] }, 200, { droits: () => Promise.resolve({ ...DROITS, id: "gratuit", nom: "Gratuit", recherche: false }) });
  for (const x of [{ departement: "51" }, { id: ID }, { projet: "p1", action: "favoris" }]) { const r = await g.go(x); assert.equal(r.status, 403); assert.equal((await r.json()).erreur.code, "formule"); }
  assert.deepEqual(g.vus, []);
  const p = banc({ data: [] }, 200, { droits: () => Promise.reject(new Error("x")) }); assert.equal((await p.go({ departement: "51" })).status, 503); assert.deepEqual(p.vus, []);
});
Deno.test("fiche : liens d'origine gardés, coordonnées retirées", async () => {
  const { vus, go } = banc(L({ description: "Charges 95 € par mois. Appelez le 06 12 34 56 78.", urls: [{ source: { id: "a", name: "Site A" }, url: "https://a.fr/1" }, { source: null, url: "javascript:alert(1)" }], delisted_at: null }));
  const { bien } = await (await go({ id: ID })).json();
  assert.equal(vus[0], "https://api.regroupe-immo.fr/v1/listings/" + ID); assert.deepEqual(bien.liens, [{ site: "Site A", url: "https://a.fr/1" }]);
  assert.match(bien.texte, /Prix affiché : 120000 €/); assert.doesNotMatch(bien.texte + bien.description, /06 12/); assert.equal(bien.retire, false);
});
Deno.test("erreurs du fournisseur dites clairement", async () => {
  for (const [st, attendu, mot] of [[401, 503, /clé/], [402, 503, /essai/], [429, 503, /quota/], [400, 422, /lieu/], [500, 503, /500/]] as const) {
    const r = await banc({}, st).go({ departement: "51" }); assert.equal(r.status, attendu); assert.match((await r.json()).erreur.message, mot);
  }
  assert.equal((await banc({}, 404).go({ id: ID })).status, 404); assert.equal((await banc({ data: "x" }).go({ departement: "51" })).status, 502);
});

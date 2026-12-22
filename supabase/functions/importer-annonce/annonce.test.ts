// deno test --allow-env supabase/functions/importer-annonce
import assert from "node:assert/strict";
import Anthropic from "@anthropic-ai/sdk";
import { nombresDans, sansCoordonnees, verifier } from "../_shared/annonce.ts";
import { lireLien } from "../_shared/catalogue.ts";
import { extraire, Illisible, type Sortie } from "./modele.ts";
import { type Services, traiter } from "./traiter.ts";

const T = "Appartement 3 pièces 62 m² - Nantes (44000)\n215 000 €\nHonoraires : 7,5 % TTC à la charge de l'acquéreur.\nCharges : 110 € par mois. Taxe foncière : 980 € par an. DPE E.";
const c = (cle: string, valeur: string, citation: string, x = {}) => ({ cle, valeur, citation, statut: "extrait", confiance: "haute", origine: "texte", ...x });
const v = (champs: unknown[], avec = { photos: false, pdf: false }, texte = T) => verifier({ champs, observations: [] }, texte, avec);

Deno.test("nombres à la française", () => {
  assert.deepEqual(nombresDans("215 000 € et 7,5 %"), [215000, 7.5]);
  assert.deepEqual(nombresDans("165.000 € pour 85,83 m²"), [165000, 85.83]);
  assert.deepEqual(nombresDans("1 800,00 €"), [1800]);
});
Deno.test("valeur écrite dans l'annonce : gardée", () => {
  const r = v([c("surface", "62", "62 m²"), c("tf", "980", "Taxe foncière : 980 € par an"), c("dpe", "E", "DPE E")]);
  assert.equal(r.champs.surface.valeur, 62); assert.equal(r.champs.surface.statut, "extrait"); assert.equal(r.champs.dpe.valeur, "E"); assert.ok(r.manquants.includes("loyer"));
});
Deno.test("valeur inventée : écartée", () => {
  const r = v([c("loyer", "750", "Loyer : 750 € par mois"), c("tf", "1200", "Taxe foncière : 980 € par an"), c("surface", "62", "")]);
  assert.deepEqual(r.champs, {}); assert.deepEqual(r.ecartes, ["loyer", "tf", "surface"]);
});
Deno.test("charges par mois ramenées à l'an, avec la note", () => {
  const r = v([c("copro", "1320", "Charges : 110 € par mois")]);
  assert.equal(r.champs.copro.valeur, 1320); assert.match(r.champs.copro.note!, /mois × 12/);
});
Deno.test("prix hors honoraires calculé : estimé, jamais « extrait »", () => {
  const r = v([c("prixAffiche", "215000", "215 000 €"), c("prix", "200000", "7,5 % TTC à la charge de l'acquéreur"), c("agence", "15000", "7,5 % TTC à la charge de l'acquéreur")]);
  assert.equal(r.champs.prix.statut, "estime"); assert.equal(r.champs.prix.confiance, "moyenne");
  const faux = v([c("prixAffiche", "215000", "215 000 €"), c("prix", "180000", "7,5 % TTC"), c("agence", "15000", "7,5 % TTC")]);
  assert.equal(faux.champs.prix.confiance, "faible");
});
Deno.test("photo : seulement l'état apparent, toujours estimé", () => {
  const p = { origine: "photo" }, l = [c("etat", "renover", "cuisine ancienne", p), c("surface", "62", "grand salon", p)];
  const r = v(l, { photos: true, pdf: false });
  assert.equal(r.champs.etat.statut, "estime"); assert.equal(r.champs.etat.confiance, "moyenne"); assert.equal(r.champs.surface, undefined);
  assert.deepEqual(v(l).champs, {}, "aucune photo envoyée");
});
Deno.test("PDF : pas de confiance haute, et rien sans PDF", () => {
  const l = [c("tf", "980", "Taxe foncière 980 €", { origine: "pdf" })];
  assert.equal(v(l, { photos: false, pdf: true }).champs.tf.confiance, "moyenne"); assert.deepEqual(v(l).champs, {});
});
Deno.test("valeurs hors bornes et réponses abîmées", () => {
  assert.deepEqual(v([c("dpe", "H", "DPE E"), c("prix", "-5", "215 000 €"), c("cp", "440", "44000"), null, { cle: "x" }]).champs, {});
  assert.deepEqual(verifier(null, T, { photos: false, pdf: false }).champs, {});
});
Deno.test("coordonnées du vendeur retirées, prix intacts", () => {
  const t = sansCoordonnees("Appelez le 06 12 34 56 78 ou +33 6 12 34 56 78, a.b@agence.fr. Prix 215 000 €, réf 3302402853");
  assert.doesNotMatch(t, /12 34|agence\.fr/); assert.match(t, /215 000 €, réf 3302402853/);
});

const cat = { match: "url", listing: { title: "T2 Reims", price: 120000, surface: 40, rooms: 2, dpe_letter: "D", commune: { code: "51454", name: "Reims" }, facts: { floor: 0, published_at: "2026-12-01T00:00:00Z" }, photos: ["https://x.fr/a.jpg", "http://x.fr/b.jpg"], description: "Bel appartement." } };
Deno.test("lien : lu chez le fournisseur, jamais sur le site de l'annonce", async () => {
  let vu = "", cle = "";
  const f = ((u: string, o: RequestInit) => { vu = u; cle = new Headers(o.headers).get("authorization")!; return Promise.resolve(Response.json(cat)); }) as unknown as typeof fetch;
  const a = await lireLien("https://www.seloger.com/a?b=1&c=2", "cle-test", f);
  assert.equal(vu, "https://api.regroupe-immo.fr/v1/listings/lookup?url=https%3A%2F%2Fwww.seloger.com%2Fa%3Fb%3D1%26c%3D2"); assert.equal(cle, "Bearer cle-test");
  assert.match(a!.texte, /Prix affiché : 120000 €/); assert.match(a!.texte, /Étage : 0/); assert.deepEqual(a!.photos, ["https://x.fr/a.jpg"]);
  assert.equal(await lireLien("https://x.fr", "k", (() => Promise.resolve(new Response("", { status: 404 }))) as unknown as typeof fetch), null);
});

Deno.test("requête envoyée à Claude", async () => {
  // deno-lint-ignore no-explicit-any
  let corps: any, beta = "", stop = "end_turn";
  const client = new Anthropic({ apiKey: "test", maxRetries: 0, fetch: async (u: string | URL | Request, o?: RequestInit) => {
    const url = String(u instanceof Request ? u.url : u);
    if (url.includes("count_tokens")) return Response.json({ input_tokens: 5000 });
    corps = JSON.parse(String(o!.body)); beta = new Headers(o!.headers).get("anthropic-beta") || "";
    return await Promise.resolve(Response.json({ id: "m", type: "message", role: "assistant", model: "claude-opus-5-6", stop_reason: stop, content: [{ type: "text", text: JSON.stringify({ champs: [], observations: [] }) }], usage: { input_tokens: 10, output_tokens: 5 } }));
  } });
  const s = await extraire(client, "claude-opus-5-6", { texte: T, photos: [{ type: "image/jpeg", data: "AAAA" }], pdf: "JVBERi0=" });
  assert.deepEqual(s.brut, { champs: [], observations: [] }); assert.equal(s.entree, 10);
  assert.deepEqual(corps.messages[0].content.map((x: { type: string }) => x.type), ["document", "image", "text"]);
  assert.equal(corps.output_config.format.type, "json_schema"); assert.equal(corps.fallbacks, "default"); assert.match(beta, /server-side-fallback-2026-07-01/);
  assert.equal(corps.thinking, undefined); assert.equal(corps.tool_choice, undefined);
  stop = "refusal";
  await assert.rejects(extraire(client, "claude-opus-5-6", { texte: T, photos: [], pdf: null }), Illisible);
});

function banc(o: Partial<Services> = {}) {
  const j: string[] = [];
  const s: Services = {
    origines: ["https://site.test"], utilisateur: (t) => Promise.resolve(t === "bon" ? "u1" : null),
    reserver: () => { j.push("reserver"); return Promise.resolve({ ok: true, id: "a1", reste: 2 }); },
    terminer: (_, st) => { j.push(st); return Promise.resolve(); },
    extraire: (e) => { j.push("ia:" + e.texte); return Promise.resolve({ brut: { champs: [c("surface", "62", "62 m²")], observations: [] }, modele: "m", entree: 1, sortie: 1 } as Sortie); },
    lireLien: null, ...o,
  };
  const go = (corps: unknown, h: Record<string, string> = {}) => traiter(new Request("https://f.test", { method: "POST", headers: { origin: "https://site.test", authorization: "Bearer bon", ...h }, body: JSON.stringify(corps) }), s);
  return { j, go };
}
Deno.test("demande normale", async () => {
  const { j, go } = banc(), r = await go({ texte: T + " Tél 06 12 34 56 78" }), d = await r.json();
  assert.equal(r.status, 200); assert.equal(d.champs.surface.valeur, 62); assert.equal(d.reste, 2); assert.equal(r.headers.get("access-control-allow-origin"), "https://site.test");
  assert.equal(j[0], "reserver"); assert.equal(j[2], "ok"); assert.doesNotMatch(j[1], /06 12/);
});
Deno.test("refus avant toute dépense : compte, origine, contenu", async () => {
  const { j, go } = banc();
  assert.equal((await go({ texte: T }, { authorization: "Bearer faux" })).status, 401);
  assert.equal((await go({ texte: T }, { origin: "https://autre.test" })).status, 403);
  assert.equal((await go({})).status, 400);
  assert.equal((await go({ url: "https://www.leboncoin.fr/ad/x/1" })).status, 422);
  assert.equal((await go({ texte: T, pdf: "PGh0bWw+" })).status, 400);
  assert.equal((await go({ texte: T, photos: [{ type: "image/svg+xml", data: "AAAA" }] })).status, 400);
  assert.deepEqual(j, []);
});
Deno.test("quota atteint : le modèle n'est pas appelé", async () => {
  const { j, go } = banc({ reserver: () => Promise.resolve({ ok: false, motif: "quota" }) });
  assert.equal((await go({ texte: T })).status, 429); assert.deepEqual(j, []);
});
Deno.test("panne du modèle ou lien inconnu : analyse rendue", async () => {
  const a = banc({ extraire: () => Promise.reject(new Error("x")) }); assert.equal((await a.go({ texte: T })).status, 502); assert.deepEqual(a.j, ["reserver", "echec"]);
  const b = banc({ lireLien: () => Promise.resolve(null) }); assert.equal((await b.go({ url: "https://x.fr/1" })).status, 404); assert.deepEqual(b.j, ["reserver", "echec"]);
});

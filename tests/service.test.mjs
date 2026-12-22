// Le service complet, avec une base, une IA et un catalogue de remplacement (aucun appel réseau).
import { test } from "node:test";
import assert from "node:assert/strict";
import Anthropic from "@anthropic-ai/sdk";
import { creerService } from "../supabase/functions/bilan/service.ts";
import { lecteurClaude, ErreurIA } from "../supabase/functions/bilan/modele.ts";
import { baseSupabase } from "../supabase/functions/bilan/base.ts";
import { regroupeImmo, catalogueDepuis } from "../supabase/functions/bilan/catalogue.ts";

const ORIGINE = "https://exemple.test", JPEG = { type: "image/jpeg", data: "/9j/4AAQSkZJRg==" };
const REPONSE = { donnees: [{ champ: "prix", valeur: "149000", citation: "149 000 €", origine: "texte", nature: "ecrit", confiance: "elevee", periode: "sans_objet" }], photos: [], vigilance: [] };
function monter(o = {}) {
  const J = { reserve: [], fini: [], lu: [], journal: [], supprime: [] };
  const base = { utilisateur: async t => t === "bon" ? { id: "u1" } : null, reserver: async (u, g) => { J.reserve.push(g); return o.resa ?? { id: "r1", reste: 2, quota: 3 }; }, terminer: async (...a) => { J.fini.push(a); }, etat: async () => ({ quota: 3, reste: 2 }), supprimer: async u => { J.supprime.push(u); } };
  const lire = o.sansIA ? null : async x => { J.lu.push(x); if (o.erreur) throw o.erreur; return { brut: o.brut ?? REPONSE, modele: "m", entree: 10, sortie: 5 }; };
  const s = creerService({ base, lire, catalogue: o.catalogue ?? null, origines: [ORIGINE], journal: m => J.journal.push(m) });
  const appel = async (route, corps, { jeton = "bon", origine = ORIGINE, methode = "POST" } = {}) => {
    const r = await s(new Request("https://x.test/functions/v1/bilan" + route, { method: methode, headers: { ...(jeton ? { authorization: "Bearer " + jeton } : {}), ...(origine ? { origin: origine } : {}) }, ...(corps === undefined ? {} : { body: typeof corps === "string" ? corps : JSON.stringify(corps) }) }));
    return { statut: r.status, entetes: r.headers, corps: r.status === 204 ? null : await r.json() };
  };
  return { appel, J };
}
const bonne = { texte: "Prix 149 000 €", consentement: true };

test("analyse réussie : comptée, sans contact personnel envoyé à l'IA", async () => {
  const { appel, J } = monter(); const r = await appel("/analyser", { ...bonne, texte: "Prix 149 000 €, tél 06 12 34 56 78", photos: [JPEG] });
  assert.equal(r.statut, 200); assert.equal(r.corps.donnees.prix.valeur, 149000); assert.equal(r.corps.reste, 2); assert.equal(r.corps.donnees.loyer.statut, "manquant");
  assert.ok(!J.lu[0].texte.includes("06 12")); assert.deepEqual(J.fini, [["r1", true, "m", 10, 5]]); assert.equal(r.entetes.get("access-control-allow-origin"), ORIGINE);
});
test("sans connexion ou depuis un autre site : refusé avant toute dépense", async () => {
  for (const [o, st] of [[{ jeton: null }, 401], [{ jeton: "faux" }, 401], [{ origine: "https://pirate.test" }, 403]]) { const { appel, J } = monter(); const r = await appel("/analyser", bonne, o); assert.equal(r.statut, st); assert.equal(J.reserve.length + J.lu.length, 0); }
  const { appel } = monter(); assert.equal((await appel("/analyser", undefined, { methode: "OPTIONS", jeton: null })).statut, 204);
  assert.equal((await appel("/analyser", undefined, { methode: "OPTIONS", jeton: null, origine: "https://pirate.test" })).entetes.get("access-control-allow-origin"), null);
});
test("demandes invalides : refusées sans consommer de quota", async () => {
  const pdf = data => ({ type: "application/pdf", data });
  for (const [c, code] of [[{ texte: "x" }, "consentement"], [{ consentement: true }, "vide"], [{ lien: "https://www.leboncoin.fr/ad/1", consentement: true }, "lien_seul"], [{ ...bonne, photos: Array(9).fill(JPEG) }, "photos"], [{ ...bonne, photos: [{ type: "image/svg+xml", data: "PHN2Zz4=" }] }, "fichier"],
    [{ ...bonne, photos: [{ type: "image/jpeg", data: "iVBORw0KGgo=" }] }, "fichier"], [{ ...bonne, pdf: pdf("PHNjcmlwdD4=") }, "fichier"], [{ ...bonne, pdf: pdf("JVBER" + "A".repeat(6_000_001)) }, "fichier"], ["pas du json", "demande"], ["[]", "demande"]]) {
    const { appel, J } = monter(); const r = await appel("/analyser", c); assert.equal(r.corps.erreur?.code, code); assert.equal(J.reserve.length, 0);
  }
  const { appel } = monter(); assert.equal((await appel("/analyser", "x".repeat(12_000_001))).statut, 413);
});
test("quotas atteints : l'IA n'est pas appelée", async () => {
  for (const [refus, statut, code] of [["mois", 429, "quota"], ["jour", 429, "essais"], ["global", 503, "global"]]) { const { appel, J } = monter({ resa: { refus, quota: 3 } }); const r = await appel("/analyser", bonne); assert.equal(r.statut, statut); assert.equal(r.corps.erreur.code, code); assert.equal(J.lu.length, 0); }
});
test("analyse ratée : rendue au quota, coût gardé, aucun contenu dans le journal", async () => {
  const a = monter({ erreur: new ErreurIA("ia_refus", "Refus", 422, { input_tokens: 7, output_tokens: 3 }) }); assert.equal((await a.appel("/analyser", bonne)).corps.erreur.code, "ia_refus"); assert.deepEqual(a.J.fini, [["r1", false, "", 7, 3]]);
  const b = monter({ brut: { donnees: [] } }); assert.equal((await b.appel("/analyser", bonne)).corps.erreur.code, "rien"); assert.equal(b.J.fini[0][1], false);
  const c = monter({ erreur: new Error("panne") }); const r = await c.appel("/analyser", bonne); assert.equal(r.statut, 500); assert.ok(!JSON.stringify(r.corps).includes("panne")); assert.ok(!c.J.journal.join().includes("149"));
});
test("services absents : dits absents, jamais simulés", async () => {
  assert.equal((await monter({ sansIA: true }).appel("/analyser", bonne)).corps.erreur.code, "ia_absente");
  assert.equal((await monter().appel("/chercher", { departement: "51" })).corps.erreur.code, "catalogue_absent");
  assert.deepEqual((await monter().appel("/compte", undefined, { methode: "GET" })).corps, { quota: 3, reste: 2, ia: true, catalogue: null });
  assert.equal(catalogueDepuis(() => undefined), null); assert.equal(catalogueDepuis(k => k === "FOURNISSEUR_ANNONCES" ? "regroupe-immo" : undefined), null);
});
test("suppression du compte", async () => { const { appel, J } = monter(); assert.equal((await appel("/compte", undefined, { methode: "DELETE" })).statut, 200); assert.deepEqual(J.supprime, ["u1"]); });

/* Catalogue : réponses fabriquées au format du contrat OpenAPI de Regroupe Immo (1.1.0, relevé le 22/12/2026) */
const BIEN = { id: "0f8fad5b-d9cb-469f-a165-70867728950e", title: "", property_type: "appartement", price: 120000, price_per_sqm: 2400, surface: 50, rooms: 2, bedrooms: 1, dpe_letter: "D", ges_letter: null, construction_year: null, seller_type: "pro", commune: { code: "51454", name: "Reims" }, photos: ["https://img.test/a.jpg", "javascript:alert(1)"], sources: [{ id: "x", name: "Portail" }], on_sale_since: "2026-12-01T00:00:00Z" };
const faux = (statut, corps) => { const vus = []; const f = async (u, o) => { vus.push({ u: new URL(u), o }); return new Response(JSON.stringify(corps), { status: statut }); }; return { f, vus }; };
test("catalogue : filtres traduits, DPE filtré chez nous, clé en en-tête", async () => {
  const { f, vus } = faux(200, { data: [BIEN, { ...BIEN, dpe_letter: "F" }, { ...BIEN, dpe_letter: null }], next_cursor: "s2", total: 3 }), { appel, J } = monter({ catalogue: regroupeImmo("ri_test", f) });
  const r = await appel("/chercher", { lat: 49.25, lon: 4.05, rayonKm: 10, prixMin: 50000, prixMax: 150000.4, surfaceMin: 30, piecesMin: 2, type: "appartement", dpe: ["D"] });
  assert.equal(r.statut, 200); assert.equal(r.corps.biens.length, 1); assert.equal(r.corps.filtreDpe, true); assert.equal(r.corps.suite, "s2"); assert.deepEqual(r.corps.biens[0].photos, ["https://img.test/a.jpg"]); assert.equal(r.corps.biens[0].titre, "Appartement 2 pièces 50 m²");
  const q = Object.fromEntries(vus[0].u.searchParams); assert.equal(q.radius_m, "10000"); assert.equal(q.max_price, "150000"); assert.equal(q.min_rooms, "2"); assert.equal(q.commune, undefined); assert.equal(vus[0].o.headers.authorization, "Bearer ri_test"); assert.deepEqual(J.reserve, ["recherche"]);
});
test("catalogue : lieu obligatoire, pannes expliquées", async () => {
  assert.equal((await monter({ catalogue: regroupeImmo("k", faux(200, {}).f) }).appel("/chercher", { prixMax: 1 })).statut, 422);
  assert.equal((await monter({ catalogue: regroupeImmo("k", faux(402, {}).f) }).appel("/chercher", { departement: "51" })).statut, 503);
  assert.equal((await monter({ catalogue: regroupeImmo("k", faux(200, {}).f) }).appel("/chercher", { departement: "51", prixMin: 5, prixMax: 1 })).statut, 422);
});
test("un lien seul passe par le catalogue quand il existe", async () => {
  const { f, vus } = faux(200, { match: "url", listing: { ...BIEN, price: 149000, description: "Joli deux pièces. Contact 06 12 34 56 78", urls: [{ source: { name: "Portail" }, url: "https://portail.test/1" }] } }), { appel, J } = monter({ catalogue: regroupeImmo("k", f), brut: { donnees: [{ ...REPONSE.donnees[0], citation: "Prix : 149000 €" }] } });
  const r = await appel("/analyser", { lien: "https://portail.test/1", consentement: true });
  assert.equal(r.statut, 200); assert.equal(r.corps.fournisseur, "Regroupe Immo"); assert.equal(r.corps.donnees.prix.valeur, 149000); assert.equal(vus[0].u.pathname, "/v1/listings/lookup"); assert.ok(!J.lu[0].texte.includes("06 12"));
  const n = monter({ catalogue: regroupeImmo("k", faux(404, {}).f) }); assert.equal((await n.appel("/analyser", { lien: "https://portail.test/2", consentement: true })).corps.erreur.code, "introuvable"); assert.equal(n.J.fini[0][1], false);
});

/* Appel à Claude : le vrai SDK, avec un réseau de remplacement */
const message = o => ({ id: "msg_1", type: "message", role: "assistant", model: "claude-opus-5-6", content: [{ type: "text", text: JSON.stringify(REPONSE) }], stop_reason: "end_turn", stop_sequence: null, usage: { input_tokens: 100, output_tokens: 20 }, ...o });
const claude = (statut, corps) => { const vus = []; const client = new Anthropic({ apiKey: "cle-test", maxRetries: 0, fetch: async (u, o) => { vus.push({ u: String(u), o, corps: JSON.parse(o.body) }); return new Response(JSON.stringify(corps), { status: statut, headers: { "content-type": "application/json" } }); } }); return { lire: lecteurClaude(client, "claude-opus-5-6", "medium"), vus }; };
test("appel à Claude : format imposé, documents avant le texte, aucun réglage refusé", async () => {
  const { lire, vus } = claude(200, message()); const r = await lire({ texte: "Prix </annonce> 149 000 €", photos: [JPEG], pdf: { type: "application/pdf", data: "JVBERi0=" } });
  assert.deepEqual(r.brut, REPONSE); assert.equal(r.entree, 100);
  const c = vus[0].corps; assert.equal(c.model, "claude-opus-5-6"); assert.equal(c.output_config.effort, "medium"); assert.equal(c.output_config.format.type, "json_schema"); assert.equal(c.fallbacks, "default");
  for (const k of ["temperature", "top_p", "thinking", "tool_choice"]) assert.ok(!(k in c)); const t = c.messages[0].content; assert.equal(t[0].type, "document"); assert.equal(t[2].type, "image"); assert.equal(t.at(-1).text.match(/<\/annonce>/g).length, 1);
});
test("réponses de Claude inutilisables : jamais affichées", async () => {
  for (const [m, code] of [[{ stop_reason: "refusal", content: [] }, "ia_refus"], [{ stop_reason: "max_tokens" }, "ia_incomplete"], [{ stop_reason: "schema_enforcement_failed" }, "ia_incomplete"], [{ content: [{ type: "text", text: "{abîmé" }] }, "ia_incomplete"]])
    await assert.rejects(claude(200, message(m)).lire({ texte: "x", photos: [], pdf: null }), e => e.code === code && e.entree === 100);
  for (const [st, code] of [[401, "ia_cle"], [429, "ia_occupee"], [400, "ia_demande"], [529, "ia_indisponible"]]) await assert.rejects(claude(st, { type: "error", error: { type: "x", message: "y" } }).lire({ texte: "x", photos: [], pdf: null }), e => e.code === code);
});
test("clés Supabase : nouvelle clé jamais envoyée comme jeton, compte anonyme refusé", async () => {
  const L = { mois: 3, moisPremium: 60, essaisJour: 15, globalJour: 50, recherchesJour: 40 }, { f, vus } = faux(200, { id: "u", is_anonymous: true });
  const b = baseSupabase("https://b.test", "pub", "sb_secret_x", L, f); assert.equal(await b.utilisateur("j"), null); await b.reserver("u", "analyse"); assert.equal(vus[1].o.headers.authorization, undefined); assert.equal(vus[1].o.headers.apikey, "sb_secret_x");
  await baseSupabase("https://b.test", "pub", "eyJx", L, f).reserver("u", "analyse"); assert.equal(vus[2].o.headers.authorization, "Bearer eyJx");
});

// cd supabase/functions/assistant && deno test --allow-env . ../_shared
import assert from "node:assert/strict";
import { ANNONCE, ATTENDU_ANNONCE, LECTURE, SCENARIOS } from "../../../tests/ia-scenarios.ts";
import { memoire } from "../../../tests/assistant-memoire.ts";
import { converser } from "../assistant/modele.ts";
import { traiter } from "../assistant/traiter.ts";
import { extraire } from "../importer-annonce/modele.ts";
import { type Services as Import, traiter as importer } from "../importer-annonce/traiter.ts";
import { choisirIA } from "./ia-choix.ts";
import { gemini, MODELES } from "./ia-gemini.ts";
import { CleRefusee, type Demande, Epuise, Illisible, Surcharge, TropLong } from "./ia.ts";

// deno-lint-ignore no-explicit-any
type Appel = { url: string; cle: string | null; corps: any };
// Un faux serveur Google : mêmes formes de réponse que la vraie API, aucun appel réseau
function google(...reponses: Array<Response | Error | ((a: Appel) => Response)>) {
  const appels: Appel[] = [];
  const f = ((u: string, o: RequestInit) => {
    const a = { url: String(u), cle: new Headers(o.headers).get("x-goog-api-key"), corps: JSON.parse(String(o.body)) }; appels.push(a);
    const r = reponses.length > 1 ? reponses.shift()! : reponses[0];
    return r instanceof Error ? Promise.reject(r) : Promise.resolve(typeof r === "function" ? r(a) : r.clone());
  }) as unknown as typeof fetch;
  return { appels, ia: (x = {}) => gemini({ cle: "cle-test", fetch: f, attente: 0, ...x }) };
}
const ok = (brut: unknown, x = {}) => Response.json({ candidates: [{ content: { role: "model", parts: [{ text: "réflexion", thought: true }, { text: JSON.stringify(brut) }] }, finishReason: "STOP" }], usageMetadata: { promptTokenCount: 100, candidatesTokenCount: 20, thoughtsTokenCount: 30 }, modelVersion: "gemini-3.8-flash", ...x });
const quota = (id: string) => Response.json({ error: { code: 429, status: "RESOURCE_EXHAUSTED", message: "You exceeded your current quota", details: [{ "@type": "type.googleapis.com/google.rpc.QuotaFailure", violations: [{ quotaId: id }] }, { "@type": "type.googleapis.com/google.rpc.RetryInfo", retryDelay: "38s" }] } }, { status: 429 });
const surcharge = () => Response.json({ error: { code: 503, status: "UNAVAILABLE", message: "The model is overloaded." } }, { status: 503 });
const JOUR = "GenerateRequestsPerDayPerProjectPerModel-FreeTier", MINUTE = "GenerateRequestsPerMinutePerProjectPerModel-FreeTier";
const D: Demande = { consigne: "Consigne", tours: [{ auteur: "personne", texte: "a" }, { auteur: "assistant", texte: "b" }, { auteur: "personne", texte: "c" }], schema: { type: "object" }, effort: "low", sortieMax: 500 };

Deno.test("Gemini : forme de la demande, clé en en-tête, réflexion écartée", async () => {
  const g = google(ok({ a: 1 })), s = await g.ia().generer({ ...D, fichiers: [{ type: "application/pdf", data: "JVBERi0=" }, { type: "image/jpeg", data: "AAAA" }] }), a = g.appels[0];
  assert.deepEqual(s, { brut: { a: 1 }, modele: "gemini-3.8-flash", entree: 100, sortie: 50 });
  assert.equal(a.url, "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash:generateContent"); assert.equal(a.cle, "cle-test"); assert.doesNotMatch(a.url + JSON.stringify(a.corps), /cle-test/);
  assert.deepEqual(a.corps.contents.map((c: { role: string }) => c.role), ["user", "model", "user"]);
  assert.deepEqual(a.corps.contents[2].parts, [{ inlineData: { mimeType: "application/pdf", data: "JVBERi0=" } }, { inlineData: { mimeType: "image/jpeg", data: "AAAA" } }, { text: "c" }]);
  assert.deepEqual(a.corps.generationConfig, { maxOutputTokens: 500, thinkingConfig: { thinkingLevel: "LOW" }, responseFormat: { text: { mimeType: "APPLICATION_JSON", schema: { type: "object" } } } });
  assert.equal(a.corps.store, false); assert.equal(a.corps.systemInstruction.parts[0].text, "Consigne");
});
Deno.test("Gemini : quota du jour, le modèle suivant prend le relais, puis arrêt clair", async () => {
  const relais = google(quota(JOUR), ok({ a: 1 })); await relais.ia().generer(D);
  assert.deepEqual(relais.appels.map((a) => a.url.match(/models\/(.+):/)![1]), MODELES);
  const est = (periode: string) => (e: unknown) => e instanceof Epuise && e.periode === periode;
  const vide = google(quota(JOUR)); await assert.rejects(vide.ia().generer(D), est("jour")); assert.equal(vide.appels.length, 2, "aucune insistance");
  await assert.rejects(google(quota(JOUR), quota(MINUTE)).ia().generer(D), est("minute"));
  await assert.rejects(google(quota(MINUTE), quota(JOUR)).ia().generer(D), est("minute"));
});
Deno.test("Gemini : pannes, refus et document trop long", async () => {
  const noms = (g: ReturnType<typeof google>) => g.appels.map((a) => a.url.match(/models\/(.+):/)![1]);
  const p = google(surcharge(), ok({ a: 1 })); await p.ia().generer(D); assert.deepEqual(noms(p), MODELES, "le second modèle répond quand le premier est surchargé");
  const c = google(new TypeError("coupure"), ok({ a: 1 })); await c.ia().generer(D); assert.deepEqual(noms(c), MODELES);
  const deux = google(surcharge(), surcharge(), ok({ a: 1 })); await deux.ia().generer(D); assert.deepEqual(noms(deux), [...MODELES, MODELES[0]], "second tour");
  const tout = google(surcharge()); await assert.rejects(tout.ia().generer(D), Surcharge); assert.equal(tout.appels.length, 4, "deux tours au plus");
  const mixte = google(quota(JOUR), surcharge()); await assert.rejects(mixte.ia().generer(D), Surcharge); assert.deepEqual(noms(mixte), [...MODELES, MODELES[1]], "un modèle épuisé n'est pas rappelé");
  const faux = google(Response.json({ error: { status: "INVALID_ARGUMENT", details: [{ reason: "API_KEY_INVALID" }] } }, { status: 400 })); await assert.rejects(faux.ia().generer(D), CleRefusee); assert.equal(faux.appels.length, 1);
  const k = google(Response.json({ error: { status: "PERMISSION_DENIED", message: "secret" } }, { status: 403 })); await assert.rejects(k.ia().generer(D), (e) => e instanceof CleRefusee && e.message === "gemini 403 PERMISSION_DENIED"); assert.equal(k.appels.length, 1);
  await assert.rejects(google(ok({}, { candidates: [{ finishReason: "SAFETY" }] })).ia().generer(D), (e) => e instanceof Illisible && e.message === "SAFETY" && e.conso.entree === 100);
  await assert.rejects(google(ok({}, { candidates: [], promptFeedback: { blockReason: "OTHER" } })).ia().generer(D), (e) => e instanceof Illisible && e.message === "OTHER");
  await assert.rejects(google(ok({}, { candidates: [{ finishReason: "STOP", content: { parts: [{ text: "{" }] } }] })).ia().generer(D), Illisible);
  const l = google(Response.json({ totalTokens: 70000 })); await assert.rejects(l.ia().generer({ ...D, entreeMax: 60000 }), TropLong); assert.match(l.appels[0].url, /:countTokens$/); assert.equal(l.appels[0].corps.generateContentRequest.model, "models/gemini-3.8-flash"); assert.equal(l.appels.length, 1);
});
Deno.test("Gemini : un modèle lent n'est plus attendu, la première réponse gagne", async () => {
  const appels: string[] = []; let coupe = false;
  const ia = (lent: string) => gemini({ cle: "x", attente: 0, relais: 20, fetch: ((u: string, o: RequestInit) => {
    const m = u.match(/models\/(.+):/)![1]; appels.push(m);
    if (m !== lent) return new Promise((r) => setTimeout(() => r(ok({ m })), 40));
    return new Promise((_, ko) => o.signal!.addEventListener("abort", () => { coupe = true; ko(new DOMException("", "AbortError")); }));
  }) as unknown as typeof fetch });
  assert.deepEqual((await ia(MODELES[0]).generer(D)).brut, { m: MODELES[1] }); assert.deepEqual(appels, MODELES); assert.ok(coupe, "l'appel lent est coupé");
  appels.length = 0; const vite = google(ok({ a: 1 })); await vite.ia().generer(D); assert.equal(vite.appels.length, 1, "un modèle rapide répond seul");
  await assert.rejects(google(ok({}, { candidates: [{ finishReason: "SAFETY" }] })).ia({ relais: 0 }).generer(D), Illisible);
});
Deno.test("choix du fournisseur : Gemini par défaut, jamais de repli vers un autre", () => {
  const ia = (o: Record<string, string>) => choisirIA((k) => o[k] || "", "MODELE_IA");
  assert.equal(ia({}), null);
  assert.equal(ia({ ANTHROPIC_API_KEY: "x" }), null, "une clé payante posée ne suffit pas");
  const g = ia({ GEMINI_API_KEY: "x", ANTHROPIC_API_KEY: "y" })!; assert.equal(g.nom, "Google (Gemini)"); assert.equal(g.testSeul, true);
  assert.equal(ia({ GEMINI_API_KEY: "x", GEMINI_PALIER: "payant" })!.testSeul, false);
  assert.equal(ia({ IA_FOURNISSEUR: "anthropic", ANTHROPIC_API_KEY: "y" })!.nom, "Anthropic (Claude)");
  assert.equal(ia({ IA_FOURNISSEUR: "anthropic", GEMINI_API_KEY: "x" }), null); assert.equal(ia({ IA_FOURNISSEUR: "autre", GEMINI_API_KEY: "x" }), null);
});

const post = (corps: unknown) => new Request("https://f/", { method: "POST", headers: { origin: "https://site.fr", authorization: "Bearer a" }, body: JSON.stringify(corps) });
for (const sc of SCENARIOS) {
  Deno.test("conversation avec Gemini : " + sc.nom, async () => {
    const g = google((a) => { const q = a.corps.contents.at(-1).parts[0].text; return ok(sc.echange.find((x) => q.includes(x.dit))!.ia); }), ia = g.ia();
    const s = { ...memoire(), converser: (e: Parameters<typeof converser>[1]) => converser(ia, e) }, dem = async (c: unknown) => await (await traiter(post(c), s)).json();
    const projet = (await dem({ action: "creer" })).projet.id; let r;
    for (const x of sc.echange) { r = await dem({ action: "message", projet, conversation: r?.conversation.id, texte: x.dit }); assert.equal(r.message?.texte, x.ia.reponse, JSON.stringify(r)); }
    assert.equal(r.projet.parcours, sc.parcours);
    for (const [k, m] of Object.entries(sc.attendu)) { assert.match(String(r.projet.criteres[k]?.valeur), m, k); assert.equal(r.projet.criteres[k].origine, "dit", k); }
    assert.equal(g.appels.at(-1)!.corps.contents.length, 2 + 2 * (sc.echange.length - 1) + 1, "la conversation passée est transmise");
  });
}
Deno.test("conversation : coordonnées retirées avant l'envoi", async () => {
  const g = google(ok({ parcours: null, reponse: "Bien.", choix: [], changements: [] }));
  await converser(g.ia(), { parcours: null, criteres: {}, bilan: { manque: [], alertes: [], aConfirmer: [], pret: false, sansAnnonce: null }, messages: [{ auteur: "personne", texte: "Mon mail : a.b@exemple.fr" }], question: "Appelez-moi au 06 12 34 56 78, budget 215 000 €", date: "2026-12-22" });
  const t = JSON.stringify(g.appels[0].corps.contents); assert.doesNotMatch(t, /12 34|exemple\.fr/); assert.match(t, /215 000 €/);
});
Deno.test("conversation : quota épuisé, rien de perdu et rien de décompté", async () => {
  const g = google(quota(JOUR)), ia = g.ia(), annules: string[] = [], fins: unknown[] = [];
  const s = { ...memoire(), annuler: (id: string) => { annules.push(id); return Promise.resolve(); }, terminer: (...a: unknown[]) => { fins.push(a); return Promise.resolve(); }, converser: (e: Parameters<typeof converser>[1]) => converser(ia, e) };
  const o = await (await traiter(post({ action: "creer" }), s)).json(); await traiter(post({ action: "modifier", projet: o.projet.id, champ: "zones", valeur: "Reims" }), s);
  const r = await traiter(post({ action: "message", projet: o.projet.id, texte: "Bonjour" }), s), d = await r.json();
  assert.equal(r.status, 429); assert.equal(d.erreur.code, "epuise"); assert.match(d.erreur.message, /quota gratuit.*épuisé.*9\sh.*gardés/); assert.deepEqual([annules, fins], [["e1"], []]);
  const apres = await (await traiter(post({ action: "ouvrir", projet: o.projet.id }), s)).json(); assert.equal(apres.projet.criteres.zones.valeur, "Reims"); assert.equal(apres.conversations.length, 0);
});

Deno.test("conversation et import : surcharge ou clé refusée, la vraie cause est dite et rien n'est décompté", async () => {
  for (const [rep, code, mot] of [[surcharge(), "surcharge", /surchargé.*quelques minutes/], [Response.json({ error: { status: "PERMISSION_DENIED" } }, { status: 403 }), "cle", /refuse la clé/]] as const) {
    const ia = google(rep).ia(), annules: string[] = [];
    const s = { ...memoire(), annuler: (id: string) => { annules.push(id); return Promise.resolve(); }, converser: (e: Parameters<typeof converser>[1]) => converser(ia, e) };
    const o = await (await traiter(post({ action: "creer" }), s)).json(), r = await traiter(post({ action: "message", projet: o.projet.id, texte: "Bonjour" }), s), d = await r.json();
    assert.equal(r.status, 503); assert.equal(d.erreur.code, code); assert.match(d.erreur.message, mot); assert.deepEqual(annules, ["e1"]);
    const b = banc(ia), i = await b.go(); assert.equal(i.statut, 503); assert.equal(i.erreur.code, code); assert.match(i.erreur.message, /pas décomptée/); assert.deepEqual(b.j, ["reserver", "annule"]);
  }
});

function banc(ia: ReturnType<typeof gemini>, o: Partial<Import> = {}) {
  const j: string[] = [];
  const s: Import = { origines: ["https://site.fr"], utilisateur: () => Promise.resolve({ id: "u", email: "a@exemple.fr" }), testeurs: ["a@exemple.fr"], reserver: () => { j.push("reserver"); return Promise.resolve({ ok: true, id: "x", reste: 2 }); }, terminer: (_, st) => { j.push(st); return Promise.resolve(); }, annuler: () => { j.push("annule"); return Promise.resolve(); }, testSeul: ia.testSeul, extraire: (e) => extraire(ia, e), lireLien: null, ...o };
  return { j, go: async () => { const r = await importer(post({ texte: ANNONCE }), s); return { statut: r.status, ...await r.json() }; } };
}
Deno.test("import d'annonce avec Gemini : JSON contrôlé, valeur inventée écartée", async () => {
  const g = google(ok(LECTURE)), b = banc(g.ia()), r = await b.go();
  assert.equal(r.statut, 200); for (const [k, v] of Object.entries(ATTENDU_ANNONCE)) assert.equal(r.champs[k].valeur, v, k);
  assert.equal(r.champs.loyer, undefined); assert.ok(r.ecartes.includes("loyer")); assert.deepEqual(b.j, ["reserver", "ok"]);
  assert.doesNotMatch(JSON.stringify(g.appels[0].corps), /06 12/); assert.equal(g.appels[0].corps.generationConfig.thinkingConfig.thinkingLevel, "MEDIUM");
});
Deno.test("import : quota épuisé non décompté, accès de test, IA pas encore activée", async () => {
  const q = banc(google(quota(JOUR)).ia()), r = await q.go(); assert.equal(r.statut, 429); assert.equal(r.erreur.code, "epuise"); assert.deepEqual(q.j, ["reserver", "annule"]);
  const g = google(ok(LECTURE)), hors = banc(g.ia(), { testeurs: [] }); assert.equal((await hors.go()).statut, 403); assert.deepEqual(hors.j, []); assert.equal(g.appels.length, 0);
  assert.equal((await banc(g.ia({ payant: true }), { testeurs: [] }).go()).statut, 200, "palier payant : ouvert à tous les comptes");
  assert.equal((await banc(g.ia(), { extraire: null }).go()).statut, 503);
});

// OpenAI et clés personnelles
import { openai } from "./ia-openai.ts";
const faux = (r: Response | Error, vu: Appel[] = []) => openai({ cle: "sk-test", modele: "gpt-6.2-sol", fetch: ((u: string, o: RequestInit) => { vu.push({ url: u, cle: new Headers(o.headers).get("authorization"), corps: JSON.parse(String(o.body)) }); return r instanceof Error ? Promise.reject(r) : Promise.resolve(r); }) as unknown as typeof fetch });
const dit = (content: unknown[], x = {}) => Response.json({ status: "completed", model: "gpt-6.2-sol", output: [{ type: "reasoning", summary: [] }, { type: "message", role: "assistant", content }], usage: { input_tokens: 90, output_tokens: 20 }, ...x });
const ko = (status: number, code: string) => Response.json({ error: { code, message: "secret" } }, { status });
Deno.test("OpenAI : forme de la demande et lecture de la réponse", async () => {
  const vu: Appel[] = [], s = await faux(dit([{ type: "output_text", text: '{"a":1}' }]), vu).generer({ ...D, fichiers: [{ type: "application/pdf", data: "JVBERi0=" }, { type: "image/png", data: "AAAA" }] }), c = vu[0].corps;
  assert.deepEqual(s, { brut: { a: 1 }, modele: "gpt-6.2-sol", entree: 90, sortie: 20 }); assert.equal(vu[0].cle, "Bearer sk-test"); assert.doesNotMatch(JSON.stringify(c), /sk-test/);
  assert.equal(c.store, false); assert.equal(c.max_output_tokens, 500); assert.deepEqual(c.reasoning, { effort: "low" }); assert.deepEqual(c.text.format, { type: "json_schema", name: "reponse", schema: { type: "object" }, strict: true });
  assert.deepEqual(c.input, [{ role: "system", content: "Consigne" }, { role: "user", content: "a" }, { role: "assistant", content: "b" }, { role: "user", content: [{ type: "input_file", filename: "annonce.pdf", file_data: "data:application/pdf;base64,JVBERi0=" }, { type: "input_image", image_url: "data:image/png;base64,AAAA" }, { type: "input_text", text: "c" }] }]);
});
Deno.test("OpenAI : refus, coupure, crédit épuisé et clé refusée", async () => {
  await assert.rejects(faux(dit([{ type: "refusal", refusal: "non" }])).generer(D), (e) => e instanceof Illisible && e.conso.entree === 90);
  await assert.rejects(faux(dit([], { status: "incomplete", incomplete_details: { reason: "max_output_tokens" } })).generer(D), (e) => e instanceof Illisible && e.message === "max_output_tokens");
  await assert.rejects(faux(ko(401, "invalid_api_key")).generer(D), (e) => e instanceof CleRefusee && !/secret/.test(e.message)); await assert.rejects(faux(ko(404, "model_not_found")).generer(D), CleRefusee);
  await assert.rejects(faux(ko(429, "credit_balance_exhausted")).generer(D), (e) => e instanceof Epuise && e.periode === "jour"); await assert.rejects(faux(ko(429, "slow_down")).generer(D), (e) => e instanceof Epuise && e.periode === "minute");
  await assert.rejects(faux(ko(503, "server_is_overloaded")).generer(D), Surcharge); await assert.rejects(faux(new TypeError("coupure")).generer(D), Surcharge); await assert.rejects(faux(ko(400, "invalid_request_error")).generer(D), /^Error: openai 400/);
});
Deno.test("nos schémas de réponse respectent les règles d'OpenAI : tout est requis, rien en plus", async () => {
  // deno-lint-ignore no-explicit-any
  const voir = (s: any) => { if (s.type === "object") { assert.equal(s.additionalProperties, false); assert.deepEqual([...s.required].sort(), Object.keys(s.properties).sort()); Object.values(s.properties).forEach(voir); } if (s.items) voir(s.items); (s.anyOf || []).forEach(voir); };
  voir((await import("./annonce.ts")).SCHEMA); voir((await import("../assistant/modele.ts")).SCHEMA);
});
Deno.test("clé personnelle : utilisée à la place de celle du site, décomptée à part, sans repli en cas d'échec", async () => {
  const j: unknown[] = [], site = () => { j.push("site"); return Promise.reject(new Error()); };
  const suite = (perso: () => Promise<never>) => ({ ...memoire(), converser: site, perso: () => Promise.resolve(perso), reserver: (_u: string, p?: boolean) => { j.push(p); return Promise.resolve({ ok: true, id: "e1" }); }, annuler: () => { j.push("annule"); return Promise.resolve(); } });
  for (const [e, mot] of [[new CleRefusee("x"), /clé personnelle.*Mon compte/], [new Epuise("jour"), /crédit épuisé/]] as const) {
    j.length = 0; const s = suite(() => Promise.reject(e)), o = await (await traiter(post({ action: "creer" }), s)).json(), r = await (await traiter(post({ action: "message", projet: o.projet.id, texte: "Bonjour" }), s)).json();
    assert.equal(r.erreur.code, "perso"); assert.match(r.erreur.message, mot); assert.deepEqual(j, [true, "annule"]);
  }
  const imp = { origines: ["https://site.fr"], testeurs: [], utilisateur: () => Promise.resolve({ id: "z", email: "z@exemple.fr" }), testSeul: true, extraire: site, lireLien: null, terminer: () => Promise.resolve(), annuler: () => { j.push("annule"); return Promise.resolve(); }, reserver: (_u: string, p?: boolean) => { j.push(p); return Promise.resolve({ ok: true, id: "e1" }); } } as unknown as Import;
  j.length = 0; assert.equal((await importer(post({ texte: ANNONCE }), imp)).status, 403, "hors phase de test"); assert.deepEqual(j, []);
  const a = await importer(post({ texte: ANNONCE }), { ...imp, perso: () => Promise.resolve(() => Promise.resolve({ brut: LECTURE, modele: "m", entree: 1, sortie: 1 })) }); assert.equal(a.status, 200); assert.deepEqual(j, [true]);
  assert.equal((await importer(post({ texte: ANNONCE }), { ...imp, perso: () => Promise.reject(new Error("cle 57014")) })).status, 503);
});

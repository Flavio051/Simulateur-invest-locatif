// deno test --allow-env supabase/functions/assistant
import assert from "node:assert/strict";
import Anthropic from "@anthropic-ai/sdk";
import { bilan, controler, type Criteres, type Parcours, saisir, valeurDe } from "../_shared/projet.ts";
import { anthropic } from "../_shared/ia-anthropic.ts";
import { Illisible } from "../_shared/ia.ts";
import { converser } from "./modele.ts";
import { memoire } from "../../../tests/assistant-memoire.ts";
import { type Services, traiter } from "./traiter.ts";

const J = "2026-12-22T10:00:00.000Z";
const p = (champ: string, valeur: string | null, citation = "", importance = "important") => ({ champ, valeur, citation, importance });
const crit = (valeur: string | number, origine: "dit" | "saisi" | "deduit" = "dit") => ({ valeur, importance: "important" as const, origine, date: J });
const ctl = (props: unknown, message: string, avant: Criteres = {}, parcours: Parcours | null = "residence") => controler(props, message, parcours, avant, J);
const origines = (r: { poser: Criteres }) => Object.values(r.poser).map((c) => c.origine);

Deno.test("valeurs : format français, bornes et choix", () => {
  assert.equal(valeurDe("budget_max", "250 000 €"), 250000);
  assert.equal(valeurDe("rendement_min", "7,5 %"), 7.5);
  assert.equal(valeurDe("cashflow_min", "-100"), -100);
  for (const [k, v] of [["budget_max", "beaucoup"], ["budget_max", "-5"], ["trajet_max", "9999"], ["etat", "moyen"], ["etat", "constructor"], ["zones", "  "], ["inconnu", "1"], ["zones", { a: 1 }]] as const) assert.equal(valeurDe(k, v), null, k);
});
Deno.test("ce que la personne a écrit est gardé comme tel", () => {
  const r = ctl([p("zones", "Reims", "à Reims"), p("budget_max", "250000", "250 k€ maximum"), p("chambres_min", "2", "deux chambres"), p("trajet_max", "90", "moins d'1h30 de trajet")], "Je cherche à Reims, 250 k€ maximum, deux chambres et moins d'1h30 de trajet");
  assert.deepEqual(origines(r), ["dit", "dit", "dit", "dit"]);
  assert.equal(ctl([p("budget_max", "1200000", "1,2 million")], "Disons 1,2 million").poser.budget_max.origine, "dit");
});
Deno.test("nombre ou lieu absent du passage cité : à confirmer", () => {
  const r = ctl([p("budget_max", "300000", "250 k€"), p("zones", "Paris", "à Reims"), p("chambres_min", "4", "trois enfants"), p("apport", "20000", "20 000 € d'apport"), p("type_bien", "Maison"), p("foyer", "2 adultes", "trois enfants")], "250 k€ à Reims, avec trois enfants");
  assert.deepEqual(origines(r), Array(6).fill("deduit"));
});
Deno.test("une déduction ne remplace jamais une information donnée", () => {
  const avant = { budget_max: crit(200000), surface_min: crit(50, "saisi"), pieces_min: crit(3, "deduit") };
  const r = ctl([p("budget_max", "260000"), p("surface_min", "70"), p("pieces_min", "4")], "on verra", avant);
  assert.deepEqual([Object.keys(r.poser), r.refuser], [["pieces_min"], ["budget_max", "surface_min"]]);
  assert.equal(ctl([p("budget_max", "230000", "230 000 €")], "Finalement 230 000 €", avant).poser.budget_max.valeur, 230000);
});
Deno.test("« oui » confirme une valeur proposée, et seulement elle", () => {
  const avant = { chambres_min: crit(4, "deduit") };
  assert.equal(ctl([p("chambres_min", "4", "Oui")], "Oui, c'est ça", avant).poser.chambres_min.origine, "dit");
  assert.equal(ctl([p("chambres_min", "5", "Oui")], "Oui, c'est ça", avant).poser.chambres_min.origine, "deduit");
  assert.deepEqual(ctl([p("chambres_min", "4", "trois enfants")], "J'ai trois enfants", avant).poser, {});
});
Deno.test("retrait : seulement si la personne l'écrit", () => {
  const avant = { exterieur: crit("Balcon") };
  assert.deepEqual(ctl([p("exterieur", null, "peu importe le balcon")], "Peu importe le balcon", avant).retirer, ["exterieur"]);
  assert.deepEqual(ctl([p("exterieur", null)], "Merci", avant).retirer, []);
});
Deno.test("champs d'un autre parcours et données abîmées : ignorés", () => {
  assert.deepEqual(ctl([p("rendement_min", "7", "7 %"), null, 3, p("__proto__", "x", "7"), p("constructor", "x", "7")], "7 %"), { poser: {}, retirer: [], refuser: [] });
  assert.deepEqual(ctl("rien", "7 %"), { poser: {}, retirer: [], refuser: [] });
  assert.equal(ctl([p("redhibitoires", "Rez-de-chaussée", "pas de rez-de-chaussée")], "pas de rez-de-chaussée").poser.redhibitoires.importance, "redhibitoire");
});
Deno.test("bilan : manques, incohérences, projet utilisable", () => {
  assert.deepEqual(bilan(null, {}).manque, ["zones", "budget_max", "type_bien"]);
  const c = { zones: crit("Reims"), budget_max: crit(200000), type_bien: crit("Maison") };
  assert.equal(bilan("residence", c).pret, true);
  assert.equal(bilan(null, c).pret, false);
  assert.equal(bilan("residence", { ...c, zones: crit("Reims", "deduit") }).pret, false);
  assert.equal(bilan("residence", { ...c, budget_min: crit(300000), apport: crit(20000), financement: crit(100000), chambres_min: crit(4), pieces_min: crit(3) }).alertes.length, 3);
  assert.equal(saisir("etat", "bon", "n'importe quoi", J)!.importance, "important");
});

const IA = { reponse: "Très bien. Quel est votre budget ?", choix: ["Moins de 200 000 €", "", 4, "Plus"], parcours: "residence", changements: [p("zones", "Reims", "à Reims")] };
function monde(o: Partial<Services> = {}) {
  const fins: unknown[] = [], recu: Parameters<NonNullable<Services["converser"]>>[0][] = [];
  const s: Services = {
    ...memoire(),
    terminer: (...a) => { fins.push(a); return Promise.resolve(); },
    converser: (e) => { recu.push(structuredClone(e)); return Promise.resolve({ brut: IA, modele: "m", entree: 10, sortie: 5 }); },
    ...o,
  };
  const dem = async (corps: unknown, jeton = "a") => {
    const r = await traiter(new Request("https://f/", { method: "POST", headers: { origin: "https://site.fr", authorization: "Bearer " + jeton }, body: JSON.stringify(corps) }), s);
    return { statut: r.status, ...await r.json() };
  };
  return { dem, fins, recu };
}
Deno.test("échange complet : projet rempli, conversation gardée", async () => {
  const { dem, fins, recu } = monde(), o = await dem({ action: "ouvrir" }), projet = o.projet.id;
  assert.equal(o.statut, 200); assert.equal(o.ia, true); assert.ok(o.champs.zones);
  const r = await dem({ action: "message", projet, texte: "Une maison à Reims" });
  assert.equal(r.projet.criteres.zones.valeur, "Reims"); assert.equal(r.projet.parcours, "residence");
  assert.deepEqual(r.message.choix, ["Moins de 200 000 €", "Plus"]); assert.deepEqual(r.projet.bilan.manque, ["budget_max", "type_bien"]);
  await dem({ action: "message", projet, texte: "250 000 €" });
  assert.equal(recu[1].messages.length, 2); assert.equal(fins.length, 2);
  assert.equal((await dem({ action: "ouvrir" })).messages.length, 4);
  assert.deepEqual((await dem({ action: "effacer", projet })).messages, []);
  assert.equal((await dem({ action: "ouvrir" })).projet.criteres.zones.valeur, "Reims");
});
Deno.test("un compte n'atteint jamais le projet d'un autre", async () => {
  const { dem } = monde(), o = await dem({ action: "ouvrir" });
  for (const action of ["ouvrir", "message", "modifier", "effacer", "supprimer"]) assert.equal((await dem({ action, projet: o.projet.id, texte: "x", champ: "zones", valeur: "Y" }, "b")).statut, 404, action);
});
Deno.test("fermé aux inconnus et aux comptes hors test", async () => {
  const { dem } = monde();
  assert.equal((await dem({ action: "ouvrir" }, "z")).statut, 401);
  assert.equal((await dem({ action: "ouvrir" }, "x")).statut, 403);
  assert.equal((await monde({ testeurs: [] }).dem({ action: "ouvrir" })).statut, 403);
});
Deno.test("résumé modifiable à la main, même sans IA", async () => {
  const { dem } = monde({ converser: null }), o = await dem({ action: "ouvrir" }), projet = o.projet.id;
  assert.equal(o.ia, false);
  assert.equal((await dem({ action: "message", projet, texte: "Bonjour" })).erreur.code, "ia");
  await dem({ action: "modifier", projet, champ: "parcours", valeur: "locatif" });
  const c = (await dem({ action: "modifier", projet, champ: "rendement_min", valeur: "7,5", importance: "indispensable" })).projet.criteres.rendement_min;
  assert.deepEqual([c.valeur, c.origine, c.importance], [7.5, "saisi", "indispensable"]);
  assert.equal((await dem({ action: "modifier", projet, champ: "rendement_min", valeur: "beaucoup" })).statut, 422);
  assert.equal((await dem({ action: "modifier", projet, champ: "lieu_travail", valeur: "Reims" })).statut, 400);
  assert.deepEqual((await dem({ action: "modifier", projet, champ: "rendement_min", valeur: "" })).projet.criteres, {});
  await dem({ action: "supprimer", projet });
  assert.notEqual((await dem({ action: "ouvrir" })).projet.id, projet);
});
Deno.test("limites et pannes : message clair, rien d'enregistré", async () => {
  const q = monde({ reserver: () => Promise.resolve({ ok: false, motif: "quota" }) }), a = await q.dem({ action: "ouvrir" });
  assert.equal((await q.dem({ action: "message", projet: a.projet.id, texte: "x" })).statut, 429); assert.equal(q.recu.length, 0);
  const f = monde({ converser: () => Promise.reject(new Illisible("refusal", { modele: "m", entree: 9, sortie: 1 })) }), b = await f.dem({ action: "ouvrir" });
  assert.equal((await f.dem({ action: "message", projet: b.projet.id, texte: "x" })).statut, 502);
  assert.deepEqual(f.fins, [["e1", "echec", { modele: "m", entree: 9, sortie: 1 }]]);
  assert.equal((await f.dem({ action: "ouvrir" })).messages.length, 0);
  assert.equal((await f.dem({ action: "message", projet: b.projet.id, texte: "x".repeat(2001) })).statut, 413);
  const l = monde();
  for (let i = 0; i < 10; i++) assert.equal((await l.dem({ action: "creer" })).statut, 200);
  assert.equal((await l.dem({ action: "creer" })).statut, 409);
});
Deno.test("appel au modèle : forme de la demande et arrêts anormaux", async () => {
  // deno-lint-ignore no-explicit-any
  let corps: any;
  const rep = (stop: string, text: string) => new Anthropic({ apiKey: "x", maxRetries: 0, fetch: (_u: unknown, i?: RequestInit) => {
    corps = JSON.parse(String(i!.body));
    return Promise.resolve(new Response(JSON.stringify({ id: "m", type: "message", role: "assistant", model: "claude-opus-5-6", content: [{ type: "text", text }], stop_reason: stop, stop_sequence: null, usage: { input_tokens: 10, output_tokens: 5 } }), { headers: { "content-type": "application/json" } }));
  } });
  const e = { parcours: null, criteres: { zones: crit("Reims") }, bilan: bilan(null, {}), messages: [], question: "Bonjour", date: J };
  assert.deepEqual((await converser(anthropic(rep("end_turn", JSON.stringify(IA)), "claude-opus-5-6"), e)).brut, IA);
  assert.deepEqual(corps.messages.map((m: { role: string }) => m.role), ["user", "assistant", "user"]);
  assert.match(corps.messages[2].content[0].text, /"zones":\{"valeur":"Reims"/); assert.equal(corps.thinking, undefined);
  assert.deepEqual([corps.system[0], corps.messages[1].content[0], corps.messages[2].content[0]].map((b) => b.cache_control?.type), ["ephemeral", "ephemeral", undefined]);
  for (const [stop, t] of [["schema_enforcement_failed", "{}"], ["max_tokens", "{"], ["refusal", ""], ["end_turn", "{"]]) await assert.rejects(converser(anthropic(rep(stop, t), "claude-opus-5-6"), e), Illisible);
});

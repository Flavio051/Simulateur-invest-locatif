// Parler d'un bien : données réduites à l'utile, écarts calculés ici, chiffres de l'IA relus
import assert from "node:assert/strict";
import { lireBiens, lireSimulation, pourIA, sansChiffreInvente, simulationPourIA } from "../_shared/etude.ts";
import { toursDe } from "./modele.ts";
import { type Services, traiter } from "./traiter.ts";
import { memoire } from "../../../tests/assistant-memoire.ts";

const A = { type: "maison", ville: "Reims", dpe: "D", chiffres: { prix: 239000, surface: 96, mensualite: 1247, cashflow: -182, rendement_brut: 5.4, note: 88 }, points: ["Respecté : Prix"], hypotheses: ["Prêt sur 25 ans"] };
const BB = { ...A, chiffres: { ...A.chiffres, prix: 210000, cashflow: 35 } };

Deno.test("demande du navigateur : seuls les champs prévus passent", () => {
  const [b] = lireBiens([{ ...A, dpe: "Z", description: "secret", chiffres: { ...A.chiffres, inconnu: 5, taux: "3", duree: NaN }, points: ["<x>", 4, "a".repeat(900)] }])!;
  assert.equal(b.dpe, ""); assert.equal(b.chiffres.duree, undefined); assert.equal(b.chiffres.taux, undefined); assert.deepEqual(b.points.map((x) => x.length), [1, 200]);
  assert.ok(!/secret|inconnu/.test(JSON.stringify(pourIA([b]))));
  assert.deepEqual(lireBiens(undefined), []);
  for (const x of ["a", [A, A, A], [null], [{}], [{ chiffres: { surface: 5 } }]]) assert.equal(lireBiens(x), null);
});
Deno.test("comparaison : les écarts sont calculés par le serveur", () => {
  const e = (pourIA(lireBiens([A, BB])!) as unknown as Record<string, Record<string, number>>)["écarts, bien B moins bien A"];
  assert.equal(e["prix affiché, €"], -29000); assert.equal(Object.values(e).includes(217), true);
});
Deno.test("un chiffre absent des calculs fait retirer la phrase", () => {
  const src = [JSON.stringify(pourIA(lireBiens([A])!))], v = (t: string) => sansChiffreInvente(t, src);
  const bon = "Il manque 182 € par mois, pour un rendement brut de 5,4 %. Le prix est de 239\u202f000 €, soit 239 k€ pour 96 m². Sa note est de 88 sur 100.";
  assert.deepEqual(v(bon), { texte: bon, retirees: 0 });
  assert.deepEqual(v("Il manque 182 € par mois. Le quartier se vend 3 100 € le m². À vérifier."), { texte: "Il manque 182 € par mois. À vérifier.", retirees: 1 });
  assert.equal(v("Il prendra 12 % en dix ans.").texte, ""); assert.equal(v("Comptez 45 000 euros.").retirees, 1); assert.equal(v("Rendement de 7,4 %.").retirees, 1);
});
Deno.test("l'IA reçoit les biens étudiés, et sa réponse enregistrée est relue", async () => {
  const recu: string[] = [];
  const s: Services = { ...memoire(), converser: (e) => { recu.push(toursDe(e).at(-1)!.texte); return Promise.resolve({ brut: { reponse: "Le reste est de -182 € par mois. Il vaudra 300 000 € plus tard.", choix: [], parcours: null, changements: [] }, modele: "m", entree: 1, sortie: 1 }); } };
  const dem = async (c: unknown) => { const r = await traiter(new Request("https://f/", { method: "POST", headers: { origin: "https://site.fr", authorization: "Bearer a" }, body: JSON.stringify(c) }), s); return { statut: r.status, ...await r.json() }; };
  const projet = (await dem({ action: "creer" })).projet.id, r = await dem({ action: "message", projet, texte: "Est-ce une bonne affaire ?", biens: [A] });
  assert.match(recu[0], /biens_etudies.*Reims.*-182/); assert.match(r.message.texte, /-182 €.*\n\nJ'ai retiré/s); assert.ok(!/300 000/.test((await dem({ action: "ouvrir", conversation: r.conversation.id })).messages[1].texte));
  await dem({ action: "message", projet, texte: "Merci" }); assert.ok(!/biens_etudies/.test(recu[1]));
  assert.equal((await dem({ action: "message", projet, texte: "x", biens: [{}] })).statut, 400); assert.equal(recu.length, 2);
});

const RG = { actuel: "lmnpReel", annees: 10, sortieComptee: true, liste: [
  { regime: "lmnpReel", conditions: false, cashflow: 22, avant_impot: 22, impot: 0, imposable: 0, comptable: 450, impot_revente: 8930, enrichissement: 48275, tri: 6.8 },
  { regime: "sciIs", conditions: false, cashflow: 40, avant_impot: 40, impot: 0, imposable: 0, comptable: 1500, impot_revente: 9399, enrichissement: 31005, tri: 4.6, sortie: 14192, note: "secret" },
  { regime: "jeanbrun", conditions: true, cashflow: 63, impot: 5677, enrichissement: 56160 }] };
Deno.test("régimes : relus, nommés par le serveur, et un régime sous conditions n'est jamais le meilleur", () => {
  const s = simulationPourIA(lireSimulation({ chiffres: { prix: 187000, loyer: 1100 }, hypotheses: ["Tranche d'impôt de 30 %"], regimes: RG, nom: "secret" })!) as unknown as Record<string, Record<string, unknown>>, c = s.comparaison_des_regimes;
  assert.equal(c.meilleur_cashflow, "SCI à l'IS"); assert.equal(c.meilleur_gain_total, "Meublé, LMNP au régime réel"); assert.ok(!/secret/.test(JSON.stringify(s)));
  assert.match(JSON.stringify(c), /pas de l'argent dans la poche.*31,4 %.*compté une seule fois/);
  assert.match(JSON.stringify(simulationPourIA(lireSimulation({ chiffres: { prix: 1 }, regimes: { ...RG, sortieComptee: false } })!)), /trop favorable/);
  for (const x of [undefined, null, 4, {}, { chiffres: { loyer: 5 } }]) assert.equal(lireSimulation(x), null);
  for (const r of [{ ...RG, actuel: "x" }, { ...RG, annees: 0 }, { ...RG, liste: [RG.liste[0], RG.liste[0]] }, { ...RG, liste: [{ regime: "sciIs" }] }]) assert.equal(lireSimulation({ chiffres: { prix: 1 }, regimes: r })!.regimes, null);
});
Deno.test("simulation seule : l'IA la reçoit, et un chiffre absent est retiré", async () => {
  const recu: string[] = [], s: Services = { ...memoire(), converser: (e) => { recu.push(toursDe(e).at(-1)!.texte); return Promise.resolve({ brut: { parcours: null, changements: [], choix: [], reponse: "Le cash-flow de la SCI est de 40 € par mois. L'impôt de sortie de 31,4 % n'y est pas. Il monterait à 900 € par mois." }, modele: "m", entree: 1, sortie: 1 }); } };
  const dem = async (d: unknown) => await (await traiter(new Request("https://f/", { method: "POST", headers: { origin: "https://site.fr", authorization: "Bearer a" }, body: JSON.stringify(d) }), s)).json();
  const projet = (await dem({ action: "creer" })).projet.id, r = await dem({ action: "message", projet, texte: "Pourquoi la SCI ?", simulation: { chiffres: { prix: 187000 }, hypotheses: [], regimes: RG } });
  assert.match(recu[0], /"simulation".*comparaison_des_regimes/); assert.match(r.message.texte, /40 € par mois\. L'impôt de sortie de 31,4 % n'y est pas\.\n\nJ'ai retiré/s); assert.ok(!/900/.test(r.message.texte));
});

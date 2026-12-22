// Parler d'un bien : données réduites à l'utile, écarts calculés ici, chiffres de l'IA relus
import assert from "node:assert/strict";
import { lireBiens, pourIA, sansChiffreInvente } from "../_shared/etude.ts";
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
  const projet = (await dem({ action: "ouvrir" })).projet.id, r = await dem({ action: "message", projet, texte: "Est-ce une bonne affaire ?", biens: [A] });
  assert.match(recu[0], /biens_etudies.*Reims.*-182/); assert.match(r.message.texte, /-182 €.*\n\nJ'ai retiré/s); assert.ok(!/300 000/.test((await dem({ action: "ouvrir" })).messages[1].texte));
  await dem({ action: "message", projet, texte: "Merci" }); assert.ok(!/biens_etudies/.test(recu[1]));
  assert.equal((await dem({ action: "message", projet, texte: "x", biens: [{}] })).statut, 400); assert.equal(recu.length, 2);
});

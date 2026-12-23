// De vraies questions, avec des réponses d'IA écrites d'avance : fiches choisies, chiffres relus, calculs faits par le moteur, sources affichées
import assert from "node:assert/strict";
import { calculer, detailsPourIA, lireReglages } from "../_shared/calcul.ts";
import { choisirFiches, FICHES, FICHES_MAX, fichesPourIA, lignesSources, sansSources } from "../_shared/fiches.ts";
import { NOUVELLE_SIM, RULES, simuler } from "../_shared/moteur.js";
import { CONSIGNE, toursDe } from "./modele.ts";
import { type Services, traiter } from "./traiter.ts";
import { memoire } from "../../../tests/assistant-memoire.ts";

// Ce que les gens demandent vraiment, et la fiche qui doit arriver chez l'IA
const QUESTIONS: Array<[string, string]> = [
  ["C'est quoi les frais de notaire et combien ça coûte ?", "frais-notaire"], ["Combien je peux emprunter avec 3 000 € par mois ?", "credit-regles"], ["La banque m'a refusé mon prêt, que faire ?", "condition-pret"],
  ["Est-ce que je peux changer l'assurance de mon prêt ?", "assurance-emprunteur"], ["Je veux rembourser mon crédit par anticipation, y a-t-il des pénalités ?", "remboursement-anticipe"], ["Ai-je droit au PTZ ?", "ptz"],
  ["J'ai signé un compromis, je peux encore changer d'avis ?", "compromis"], ["Peut-on louer un logement classé G ?", "dpe"], ["Quels diagnostics pour vendre ?", "diagnostics"], ["Quels papiers demander pour un appartement en copropriété ?", "copropriete"],
  ["Quel préavis pour mon locataire en meublé ?", "bail-habitation"], ["L'encadrement des loyers s'applique à Lyon ?", "encadrement"], ["Je peux augmenter le loyer de combien ?", "revision-loyer"], ["Mon locataire ne paie plus", "impayes"],
  ["LMNP ou location nue, quel régime choisir ?", "meuble-fiscalite"], ["Comment marche le déficit foncier ?", "location-nue"], ["Vaut-il mieux une SCI à l'IS ?", "sci"], ["Quel impôt si je revends mon appartement loué ?", "plus-value"],
  ["La plus-value de ma résidence principale est-elle exonérée ?", "plus-value-exoneration"], ["Je veux faire du Airbnb", "tourisme"], ["À partir de combien paie-t-on l'IFI ?", "ifi"], ["Combien je peux donner à mes enfants sans payer ?", "transmission"], ["Le Pinel existe encore ?", "jeanbrun"], ["Quelles aides pour des travaux d'isolation ?", "aides-travaux"],
  ["Comment savoir si un terrain est constructible ?", "terrain-urbanisme"], ["Qui paie la viabilisation d'un terrain ?", "terrain-achat"], ["Faut-il un architecte pour faire construire une maison ?", "construire"], ["Comment fonctionne un bail commercial 3-6-9 ?", "bail-commercial"],
  ["Qui paie les charges d'un local commercial ?", "loyer-commercial"], ["Quel bail pour mon cabinet de kiné ?", "bail-professionnel"], ["Qu'est-ce qui change en 2027 ?", "budget-2027"], ["C'est quoi le taux d'usure ?", "taux-usure"],
];
Deno.test("chaque question reçoit sa fiche, et jamais trop de fiches", () => {
  for (const [q, id] of QUESTIONS) { const L = choisirFiches(q); assert.ok(L.some((x) => x.id === id), `${q} → ${L.map((x) => x.id)}`); assert.ok(L.length <= FICHES_MAX + 1); }
  assert.deepEqual(choisirFiches("Bonjour, merci beaucoup !"), []);
  assert.ok(choisirFiches("Et en SCI ?", "Quel impôt sur mes loyers en meublé ?").some((x) => x.id === "meuble-fiscalite"), "une question courte suit la précédente");
  assert.ok(choisirFiches("Comment marche l'amortissement en LMNP ?").some((x) => x.id === "budget-2027"), "le meublé au réel prévient toujours du budget 2027");
});
Deno.test("fiches : une source officielle, une date, un identifiant unique, et les mêmes règles que le moteur", () => {
  assert.equal(new Set(FICHES.map((x) => x.id)).size, FICHES.length);
  for (const x of FICHES) { assert.match(x.url, /^https:\/\/([\w-]+\.)*(gouv\.fr|anil\.org|banque-france\.fr|assemblee-nationale\.fr)\//, x.id); assert.match(x.verifie, /^20\d\d-\d\d-\d\d$/); assert.ok(x.texte.length > 150 && x.texte.length < 1300, `${x.id} ${x.texte.length}`); }
  const t = (id: string) => FICHES.find((x) => x.id === id)!.texte;
  assert.match(t("meuble-fiscalite"), new RegExp(`83 600 €.*15 000 €`)); assert.deepEqual([RULES.microBIC.plafond, RULES.microBICnc.plafond, RULES.microFoncier.plafond, RULES.deficitGlobal, RULES.deficitGlobalReno, RULES.is.seuil], [83600, 15000, 15000, 10700, 21400, 42500]);
  const [x] = fichesPourIA([FICHES[0]], "2027-08-01"); assert.match(x.attention!, /ancienne/); assert.equal(fichesPourIA([FICHES[0]], "2027-01-10")[0].attention, undefined);
  const l = lignesSources([FICHES[0]]); assert.match(l, /^Source :\nFrais de notaire, impots\.gouv\.fr, vérifié le 23\/12\/2026 : https:/); assert.equal(sansSources("Bonjour\n\n" + l), "Bonjour");
});

const SIM = { ...NOUVELLE_SIM, prix: 187000, surface: 45, loyer: 1100, regime: "lmnpReel", ville: "Reims", name: "secret", adresse: "https://secret", note: "secret" };
Deno.test("simulateur : l'IA reçoit tous les résultats, sans nom, adresse ni note", () => {
  const s = lireReglages({ ...SIM, inconnu: "secret", copro: { mode: "an", v: 1200, x: "secret" } })!, d = detailsPourIA(s)!, t = JSON.stringify(d), r = simuler(s);
  assert.ok(!/secret/.test(JSON.stringify(s) + t)); assert.ok(t.length < 9000, String(t.length));
  for (const m of [/frais de notaire/, /taxe foncière/, /capital restant dû/, /gain total depuis l'achat/, /Prudent/, /Difficile/, /Négocier le prix/, /calcul_de_l_impot/, /valeurs_estimees/]) assert.match(t, m);
  assert.ok(t.includes(String(Math.round(r.rv.enrichissement))));
  for (const x of [null, [], "a", {}, { prix: "x" }, { prix: -4 }]) assert.equal(lireReglages(x), null);
  assert.equal(detailsPourIA(lireReglages({ ...SIM, loyer: null })!), null);
  assert.ok(simuler(lireReglages({ ...SIM, duree: 1e9, detention: 1e9 })!).H <= 60, "le moteur borne les durées");
});
// Écriture courte des essais : { outil, apport: 30000, regime } devient la forme que l'IA renvoie
const demande = ({ outil, neuf = false, regime = "aucun", ...v }: Record<string, unknown>) => ({ outil, neuf, regime, valeurs: Object.entries(v).map(([nom, valeur]) => ({ nom, valeur })) });
Deno.test("calculs : faits par le moteur, avec les seuls nombres de la personne", () => {
  const c = (d: Record<string, unknown>, q: string, reglages?: Record<string, unknown>) => calculer(d && typeof d === "object" ? demande(d) : d, { sources: [q], reglages: reglages ? lireReglages(reglages) : null }).replace(/[\u202f\u00a0]/g, " ");
  assert.match(c({ outil: "mensualite", montant: 200000, duree: 20, taux: 3.5 }, "200 000 € sur 20 ans à 3,5 %"), /Prêt de 200 000 € sur 20 ans à 3,5 %, assurance 0,25 % comprise\n• Mensualité : 1 202 €/);
  assert.match(c({ outil: "mensualite", prix: 200000, apport: 20000 }, "200 000 € avec 20 000 d'apport"), /180 000 €.*durée supposée.*taux moyen.*notaire et de garantie non compris/s);
  assert.match(c({ outil: "capacite", revenus: 3000, duree: 25, taux: 3.5 }, "je gagne 3 000 € net, sur 25 ans à 3,5 %"), /Mensualité possible, à 35 % des revenus : 1 050 €\n• Emprunt possible : environ 20\d 000 €/);
  assert.match(c({ outil: "capacite", revenus: 3000 }, "je gagne 36 000 € par an"), /3 000 € par mois/, "un revenu annuel ramené au mois reste celui de la personne");
  assert.match(c({ outil: "capacite", revenus: 3000, duree: 30 }, "3 000 € sur 30 ans"), /dépasse 25 ans/);
  assert.match(c({ outil: "frais_notaire", prix: 200000 }, "200 000 €"), /l'ancien : environ 16 \d{3} €/); assert.match(c({ outil: "frais_notaire", prix: 200000, neuf: true }, "200 000 €"), /le neuf : environ [45] \d{3} €/);
  assert.match(c({ outil: "rentabilite", prix: 150000, loyer: 800, surface: 40 }, "150 000 €, 40 m², loué 800 €"), /Hypothèses : prix 150 000 €.*Cash-flow après impôt : -?\d.*scénario prudent.*Gain total.*tranche d'impôt de 30 %/s);
  const e = c({ outil: "rentabilite", apport: 30000 }, "et avec 30 000 € d'apport ?", SIM); assert.match(e, /votre simulation avec : apport 30 000 €\n• Cash-flow après impôt : -\d+ € par mois \(aujourd'hui : -\d+ € par mois\).*n'a pas été modifiée/s);
  // deno-lint-ignore no-explicit-any
  const cf = (s: unknown) => Math.round((simuler(s) as any).Y[1].cf / 12), s = lireReglages(SIM)!; assert.ok(e.includes(`${cf({ ...s, apport: 30000 })} € par mois (aujourd'hui : ${cf(s)} €`));
  assert.match(c({ outil: "rentabilite", regime: "sciIs" }, "et en SCI ?", SIM), /SCI à l'IS/);
  // Un nombre que la personne n'a pas donné, ou un manque : pas de calcul
  assert.match(c({ outil: "capacite", revenus: 4200 }, "combien je peux emprunter ?"), /précisez les revenus/); assert.match(c({ outil: "rentabilite", prix: 150000 }, "150 000 €"), /il me manque le loyer et la surface/);
  for (const x of [null, undefined, "a", {}, { outil: "autre" }]) assert.equal(c(x as Record<string, unknown>, "1"), "");
});

const parler = async (reponse: Record<string, unknown>, ...demandes: Array<Record<string, unknown>>) => {
  const recu: string[] = [], s: Services = { ...memoire(), converser: (e) => { recu.push(toursDe(e).map((t) => t.texte).join("\n---\n")); return Promise.resolve({ brut: { parcours: null, changements: [], choix: [], sources: [], calcul: { outil: "aucun", valeurs: [], neuf: false, regime: "aucun" }, ...reponse }, modele: "m", entree: 1, sortie: 1 }); } };
  const dem = async (d: unknown) => await (await traiter(new Request("https://f/", { method: "POST", headers: { origin: "https://site.fr", authorization: "Bearer a" }, body: JSON.stringify(d) }), s)).json();
  const projet = (await dem({ action: "creer" })).projet.id; let r, conversation; for (const d of demandes) { r = await dem({ action: "message", projet, conversation, ...d }); conversation = r.conversation?.id; }
  return { recu, texte: r.message.texte as string };
};
Deno.test("conversation : question libre, réponse complète, source ajoutée par le serveur", async () => {
  const r = await parler({ reponse: "Oui, pendant 10 jours. Ensuite, vous pouvez perdre la somme versée, souvent 5 à 10 % du prix.", sources: ["compromis", "inventee", "ifi"] }, { texte: "J'ai signé un compromis, je peux changer d'avis ?" });
  assert.match(r.recu[0], /"fiches":\[.*10 jours calendaires/); assert.match(r.texte, /^Oui, pendant 10 jours\..*10 % du prix\.\n\nSource :\nPromesse, compromis.*service-public\.gouv\.fr\/particuliers\/vosdroits\/F2965$/s);
  // La source est ajoutée même si l'IA oublie de la déclarer, et n'est pas renvoyée à l'IA au tour suivant
  const o = await parler({ reponse: "La plus-value est imposée à 19 %, plus 17,2 %." }, { texte: "Quel impôt sur ma plus-value ?" }, { texte: "Merci" }); assert.match(o.recu[1], /imposée à 19 %/); assert.ok(!/Source :/.test(o.recu[1]));
  assert.match((await parler({ reponse: "La plus-value est imposée à 19 %." }, { texte: "Quel impôt sur ma plus-value ?" })).texte, /Source :\nImpôt sur la plus-value/);
});
Deno.test("conversation : un taux inventé est retiré, même sans bien ni simulation", async () => {
  const r = await parler({ reponse: "Les banques regardent vos revenus. Les taux sont à 2,1 % en ce moment. Comparez-en plusieurs." }, { texte: "Quel taux pour mon prêt ?" });
  assert.match(r.texte, /^Les banques regardent vos revenus\. Comparez-en plusieurs\.\n\nJ'ai retiré/); assert.ok(!/2,1/.test(r.texte));
});
Deno.test("conversation : l'essai sur la simulation est calculé par le serveur", async () => {
  const r = await parler({ reponse: "Un apport plus élevé réduit le prêt, donc la mensualité.", calcul: demande({ outil: "rentabilite", apport: 30000 }) }, { texte: "Et avec 30 000 € d'apport ?", simulation: { chiffres: { prix: 187000, loyer: 1100 }, hypotheses: [] }, reglages: SIM });
  assert.match(r.recu[0], /details_du_simulateur.*Négocier le prix/); assert.ok(!/secret/.test(r.recu[0])); assert.match(r.texte, /mensualité\.\n\nCalcul du simulateur, votre simulation avec : apport 30\u202f000\u00a0€\n• Cash-flow/);
});
Deno.test("consigne : elle demande de répondre, sans renvoyer ailleurs", () => {
  assert.ok(!/Pas de conseil fiscal|Reste sur le projet immobilier|Hors de « biens_etudies »/.test(CONSIGNE)); assert.match(CONSIGNE, /réponds-y vraiment/); assert.match(CONSIGNE, /N'affirme jamais qu'un terrain est ou sera constructible/);
});

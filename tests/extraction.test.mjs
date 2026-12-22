// Contrôle des réponses de l'IA : une donnée non prouvée par l'annonce ne doit jamais passer.
import { test } from "node:test";
import assert from "node:assert/strict";
import { controler, nombresDe, masquerContacts, CHAMPS, SCHEMA, aplatir } from "../supabase/functions/bilan/extraction.ts";

// Annonce écrite pour les tests, elle ne correspond à aucun bien réel
const TEXTE = "Appartement T3 de 62,40 m² à Reims (51100), au 2e étage sans ascenseur.\nPrix : 149\u202f000 € honoraires compris, dont 6 % à la charge de l’acquéreur.\nCharges de copropriété : 95 € par mois. Taxe foncière 1 120 €.\nDeux chambres. DPE : E. À rafraîchir. Loyer potentiel estimé 650 €.";
const d = (champ, valeur, citation, o = {}) => ({ champ, valeur, citation, origine: "texte", nature: "ecrit", confiance: "elevee", periode: "sans_objet", ...o });
const lire = (donnees, ctx = {}, reste = {}) => controler({ donnees, photos: [], vigilance: [], ...reste }, { texte: TEXTE, pdf: false, photos: 0, ...ctx });

test("les données prouvées passent, avec leur source et leur statut", () => {
  const r = lire([d("prix", "149000", "Prix : 149 000 €"), d("surface", "62.4", "62,40 m²"), d("dpe", "E", "DPE : E"), d("chambres", "2", "Deux chambres"), d("ville", "Reims", "à Reims (51100)"), d("code_postal", "51100", "Reims (51100)"),
    d("ascenseur", "non", "sans ascenseur"), d("honoraires_charge", "acquereur", "à la charge de l'acquéreur"), d("etage", "2", "au 2e étage")]).donnees;
  assert.deepEqual(r.prix, { valeur: 149000, source: "texte", confiance: "elevee", statut: "extrait", citation: "Prix : 149 000 €" });
  assert.equal(r.surface.valeur, 62.4); assert.equal(r.dpe.valeur, "E"); assert.equal(r.chambres.valeur, 2); assert.equal(r.ville.valeur, "Reims");
  assert.equal(r.code_postal.valeur, "51100"); assert.equal(r.ascenseur.valeur, false); assert.equal(r.honoraires_charge.valeur, "acquereur"); assert.equal(r.etage.valeur, 2);
});
test("tout ce qui manque est dit manquant, champ par champ", () => {
  const r = lire([]).donnees;
  assert.deepEqual(Object.keys(r).sort(), Object.keys(CHAMPS).sort());
  for (const x of Object.values(r)) assert.deepEqual(x, { valeur: null, source: null, confiance: null, statut: "manquant", citation: "" });
});
test("une donnée inventée est écartée", () => {
  for (const x of [d("annee", "1975", "Construit en 1975"), d("prix", "139000", "Prix : 149 000 €"), d("dpe", "C", "DPE : E"), d("ville", "Paris", "à Reims (51100)"), d("surface", "99999", "62,40 m²"), d("surface", "soixante", "62,40 m²"),
    d("vendeur", "Agence du Centre", "Appartement T3"), d("loyer", "650", ""), d("etat", "superbe", "À rafraîchir")]) {
    const r = lire([x]); assert.equal(r.donnees[x.champ].statut, "manquant", JSON.stringify(x)); assert.equal(r.ecartes.length, 1);
  }
});
test("une source non fournie ne peut pas justifier une donnée", () => {
  assert.equal(lire([d("annee", "1975", "Construit en 1975", { origine: "pdf" })]).donnees.annee.statut, "manquant");
  const r = lire([d("annee", "1975", "Construit en 1975", { origine: "pdf" })], { pdf: true }).donnees.annee;
  assert.equal(r.valeur, 1975); assert.equal(r.confiance, "moyenne", "un PDF n'est pas recoupé : confiance plafonnée");
});
test("les photos n'estiment que l'état du bien", () => {
  const p = { origine: "photo", nature: "apparence" };
  const r = lire([d("etat", "renover", "Cuisine ancienne, carrelage cassé", p), d("surface", "62.4", "Pièce d'environ 62,4 m²", p), d("prix", "149000", "149000", { nature: "apparence" })], { photos: 2 });
  assert.equal(r.donnees.etat.statut, "estime"); assert.equal(r.donnees.etat.confiance, "moyenne");
  assert.equal(r.donnees.surface.statut, "manquant"); assert.equal(r.donnees.prix.statut, "manquant");
});
test("les périodes ne sont retenues que si elles sont écrites", () => {
  const m = lire([d("charges_copro", "95", "Charges de copropriété : 95 € par mois", { periode: "mois" })]).donnees.charges_copro; assert.equal(m.periode, "mois"); assert.equal(m.valeur, 95);
  const i = lire([d("charges_copro", "95", "copropriété : 95 €", { periode: "an" })]).donnees.charges_copro; assert.equal(i.periode, "inconnue"); assert.equal(i.confiance, "faible");
});
test("photos et points de vigilance sont contrôlés aussi", () => {
  const ph = n => ({ photo: n, zone: "Cuisine", constat: "Meubles anciens", travaux: "remplacement", confiance: "elevee" });
  const r = lire([], { photos: 1 }, { photos: [ph(1), ph(2), ph(0)], vigilance: [{ point: "Loyer seulement estimé", citation: "Loyer potentiel estimé 650 €", origine: "texte" }, { point: "Procédure en cours", citation: "procédure judiciaire", origine: "texte" }] });
  assert.equal(r.photos.length, 1); assert.equal(r.photos[0].confiance, "moyenne"); assert.deepEqual(r.vigilance.map(v => v.point), ["Loyer seulement estimé"]);
});
test("une réponse abîmée ne casse rien", () => {
  for (const x of [null, "texte", [], { donnees: "non" }, { donnees: [null, 3, { champ: "__proto__", valeur: "1" }, { champ: "constructor" }] }]) assert.equal(controler(x, { texte: TEXTE, pdf: false, photos: 0 }).donnees.prix.statut, "manquant");
  assert.equal(lire([d("prix", "149000", "Prix : 149 000 €"), d("prix", "149", "149 000 €")]).donnees.prix.valeur, 149000, "la première valeur prouvée reste");
});
test("nombres français", () => {
  const a = (t, v) => assert.ok(nombresDe(t).includes(v), `${t} doit contenir ${v} : ${nombresDe(t)}`);
  a("199 000 €", 199000); a("199.000 €", 199000); a("1 234 567 €", 1234567); a("85,83 m²", 85.83); a("50.3 m2", 50.3); a("199 k€", 199000); a("199K€", 199000); a("T3 120 000 €", 120000); a("3 120 000 €", 3120000); a("1 120,50 €", 1120.5); a("6%", 6);
  assert.ok(!nombresDe("149 000 €").includes(139000));
});
test("téléphones et adresses électroniques masqués, prix intacts", () => {
  const t = masquerContacts("Appelez le 06 12 34 56 78, +33 6 12 34 56 78 ou 0326000000, contact.vente@exemple.fr. Prix 149 000 €, réf 51100.");
  assert.ok(!/12 34|0326|exemple/.test(t), t); assert.ok(t.includes("149 000 €") && t.includes("51100")); assert.equal(aplatir("L’Été\u00a0à  CŒUR"), "l'ete a coeur");
});
test("le schéma respecte les limites des réponses structurées", () => {
  const voir = s => { if (!s || typeof s !== "object") return; if (s.type === "object") { assert.equal(s.additionalProperties, false); assert.deepEqual(s.required, Object.keys(s.properties)); }
    for (const k of ["minimum", "maximum", "minLength", "maxLength", "nullable", "maxItems"]) assert.ok(!(k in s)); Object.values(s).forEach(voir); };
  voir(SCHEMA);
});

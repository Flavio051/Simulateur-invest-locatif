// node tests/catalogue.test.js : une fiche du catalogue vers l'écran de vérification
const assert = require("assert"), path = require("path"), R = path.join(__dirname, "..");
const { depuisFiche, arrondissement } = require(path.join(R, "ia.js")), { lireAnnonce } = require("./charge.js")(path.join(R, "index.html"));
const hote = u => { try { return new URL(u).hostname; } catch (e) { return ""; } };
const f = (description, x) => Object.assign({ id: "1", titre: "T2 centre", type: "appartement", prix: 120000, surface: 40, pieces: 2, ville: "Reims", dpe: "D", description, texte: "T2 centre\nPrix affiché : 120000 €\nSurface habitable : 40 m²\nPièces : 2\nDPE : D\nCommune : Reims\n\n" + description, photos: ["https://x.fr/a.jpg"], liens: [{ site: "Site A", url: "https://a.fr/1" }], depuis: null }, x);
const v = (r, k) => r.champs[k] && r.champs[k].v;
let r = depuisFiche(f("Charges de copropriété : 95 € par mois. Taxe foncière : 980 €."), lireAnnonce, hote);
assert.strictEqual(v(r, "prix"), 120000); assert.strictEqual(v(r, "surface"), 40); assert.strictEqual(v(r, "dpe"), "D"); assert.strictEqual(v(r, "ville"), "Reims"); assert.strictEqual(v(r, "copro"), 1140); assert.strictEqual(v(r, "tf"), 980); assert.strictEqual(r.url, "https://a.fr/1"); assert.strictEqual(r.champs.prix.src, "site");
assert.strictEqual(v(r, "loyer"), undefined, "rien d'inventé");
r = depuisFiche(f("Autre bien à 250 000 €. Surface 90 m². DPE : F."), lireAnnonce, hote);
assert.strictEqual(v(r, "prix"), 120000, "le fournisseur prime"); assert.strictEqual(v(r, "surface"), 40); assert.strictEqual(v(r, "dpe"), "D");
r = depuisFiche(f("", { type: "immeuble", surface: null, liens: [] }), lireAnnonce, hote);
assert.strictEqual(v(r, "typeBien"), undefined); assert.strictEqual(r.url, "");
assert.strictEqual(v(depuisFiche(f("Bel appartement."), lireAnnonce, hote, "neuf"), "etat"), "neuf");
assert.strictEqual(v(depuisFiche(f("Programme neuf à proximité."), lireAnnonce, hote, "ancien"), "etat"), undefined, "classé ancien par le fournisseur");
assert.strictEqual(v(depuisFiche(f("Bel appartement."), lireAnnonce, hote), "etat"), undefined);
assert.deepStrictEqual(r.depart, { regime: "lmnpReel", duree: 25, gerance: { mode: "pct", v: 0 } });
assert.deepStrictEqual(["75011", "75116", "69003", "13016", "51100", "75000"].map(arrondissement), ["75111", "75116", "69383", "13216", "", ""]);
console.log("ok  catalogue");

// node tests/analyse.test.js : l'analyse de l'assistant donne exactement les chiffres du simulateur, et n'invente rien
const fs = require("fs"), path = require("path"), assert = require("assert"), R = path.join(__dirname, ".."), src = fs.readFileSync(path.join(R, "index.html"), "utf8");
const { analyser } = require(path.join(R, "analyse.js")), { depuisFiche } = require(path.join(R, "ia.js")), { lireAnnonce } = require("./charge.js")(path.join(R, "index.html"));
const fonction = n => { const a = src.indexOf(`\nfunction ${n}(`); assert.ok(a > 0, n); return src.slice(a, src.indexOf("\n}\n", a) + 3); };
const M = new Function(src.slice(src.indexOf("/*CORE-START*/"), src.indexOf("/*CORE-END*/")) + `const clone = o => JSON.parse(JSON.stringify(o));\n` + src.slice(src.indexOf("const EQ_CACHE"), src.indexOf("function loyerEquilibreDe")) + ["loyerEquilibreDe", "prixEquilibreDe", "poserChamps"].map(fonction).join("") + "\nreturn { simuler, scenarios, NOUVELLE_SIM, loyerEquilibreDe, prixEquilibreDe, poserChamps };")();
const f = (x = {}) => { const d = x.description || ""; return Object.assign({ id: "1", titre: "T2 centre", type: "appartement", prix: 120000, surface: 40, pieces: 2, ville: "Reims", dpe: "D", travaux: "none", texte: `T2 centre\nPrix affiché : 120000 €\nSurface habitable : 40 m²\n\n${d}`, description: d, photos: [], liens: [] }, x); };
const va = (x, criteres, loyer, parcours = "locatif") => { const b = f(x); return analyser(M, b, depuisFiche(b, lireAnnonce, () => ""), { parcours, criteres: criteres || {} }, loyer || null); };
const c = (valeur, origine = "dit") => ({ valeur, origine, importance: "important" });

let a = va(); // sans loyer : aucun rendement, seulement le loyer nécessaire
for (const k of ["loyer", "cashflow", "rendement_brut", "prix_equilibre", "cashflow_prudent"]) assert.strictEqual(a.chiffres[k], undefined, k);
const le = a.chiffres.loyer_equilibre; assert.ok(le > 300 && le < 2000, String(le)); assert.ok(a.chiffres.mensualite > 0);
assert.ok(va({}, {}, le).chiffres.cashflow >= 0 && va({}, {}, le - 20).chiffres.cashflow <= 0, "le loyer d'équilibre est bien l'équilibre");

// Mêmes chiffres qu'une simulation faite à la main avec les mêmes réglages
a = va({ description: "Charges de copropriété : 95 € par mois. Taxe foncière : 980 €." }, { apport: c(15000) }, 700);
const s = M.simuler(Object.assign(JSON.parse(JSON.stringify(M.NOUVELLE_SIM)), { regime: "lmnpReel", duree: 25, gerance: { mode: "pct", v: 0 }, prix: 120000, surface: 40, ville: "Reims", dpe: "D", etat: "bon", copro: { mode: "an", v: 1140 }, tf: { mode: "an", v: 980 }, apport: 15000, loyer: 700 })), an = s.Y[1];
assert.deepStrictEqual([a.chiffres.cashflow, a.chiffres.mensualite, a.chiffres.cout_total, a.chiffres.emprunt, a.chiffres.rendement_brut], [Math.round(an.cf / 12), Math.round(s.mensualite), Math.round(s.coutTotal), Math.round(s.emprunt), Math.round(s.k.brut * 1000) / 10]);
assert.ok(a.chiffres.cashflow_difficile < a.chiffres.cashflow_prudent && a.chiffres.cashflow_prudent < a.chiffres.cashflow); assert.match(a.hypotheses.join("|"), /annonce.*annonce/);

assert.match(va({}, { apport: c(15000, "deduit") }).hypotheses.join("|"), /Sans apport/, "une déduction non confirmée ne compte pas");
assert.match(va({ travaux: null }).hypotheses.join("|"), /n'est pas précisé/); assert.ok(va({ travaux: "moderate" }).chiffres.travaux > 0);
assert.match(va({ dpe: "G" }).alertes.join("|"), /interdit à la location/); assert.match(va({}, { rendement_min: c(20) }, 700).alertes.join("|"), /sous les 20 % voulus/);
assert.ok(va({ surface: null, texte: "T2 centre", description: "" }).bloque, "sans surface, pas d'analyse");
a = va({}, {}, 700, "residence"); assert.ok(a.chiffres.mensualite > 0); for (const k of ["loyer", "cashflow", "loyer_equilibre", "mobilier", "rendement_brut"]) assert.strictEqual(a.chiffres[k], undefined, "résidence : " + k);
// Autres projets : le moteur ne sert qu'aux logements, et rien n'est affirmé sur un terrain
const { verifications, loue } = require(path.join(R, "analyse.js"));
a = va({}, { strategie: c("louer") }, 700, "patrimoine"); assert.deepStrictEqual(a.chiffres, va({}, {}, 700).chiffres); assert.match(a.alertes.join(), /plus-value/); assert.ok(!loue({ parcours: "patrimoine", criteres: { strategie: c("occuper") } }));
a = va({ type: "terrain", categorie: "terrain", surface: null, terrain: 500, prix: 60000 }, {}, null, "terrain"); assert.deepStrictEqual(a.chiffres, { prix: 60000, prix_m2: 120, terrain: 500 }); assert.ok(a.sansCalcul && !a.bloque);
a = va({ categorie: "bureau", type: "bureau" }, {}, 700, "patrimoine"); assert.ok(a.sansCalcul); assert.strictEqual(a.chiffres.cashflow, undefined);
const ve = (categorie, parcours, criteres = {}) => { const v = verifications({ categorie, type: categorie }, { parcours, criteres }); assert.ok(v.points.length && v.documents.length && v.points.length + v.documents.length <= 15 && v.liens.every(l => /^https:\/\//.test(l[1])), categorie); return v.points.concat(v.documents).join("|"); };
assert.match(ve("terrain", "terrain"), /Certificat d'urbanisme/); assert.match(ve("local_commercial", "pro", { activite: c("Restaurant italien") }), /extraction/); assert.doesNotMatch(ve("bureau", "pro"), /extraction|quai/); assert.match(ve("local_activite", "pro"), /quai/); assert.match(ve("appartement", "secondaire"), /Taxe d'habitation/); ve("parking", "patrimoine"); ve("fonds_de_commerce", "pro"); ve("immeuble", "locatif"); assert.match(ve("maison", "vente"), /diagnostics/);
console.log("ok  analyse");

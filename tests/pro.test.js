// node tests/pro.test.js : le calcul des locaux professionnels, refait à la main, et ses règles propres
const fs = require("fs"), path = require("path"), assert = require("assert"), R = path.join(__dirname, ".."), src = fs.readFileSync(path.join(R, "index.html"), "utf8");
const M = new Function(src.slice(src.indexOf("/*CORE-START*/"), src.indexOf("/*CORE-END*/")) + "\nreturn { simuler, NOUVELLE_SIM };")(), { calculer, DEPART } = require(path.join(R, "pro.js"));
const c = x => calculer(M, Object.assign({}, DEPART, x)), base = { prix: 200000, loyer: 1500, taxeFonciere: 2000, charges: 1000, vacance: 0, taux: 3.5, apport: 40000 }, reg = (x, id) => x.regimes.find(r => r.id === id), pres = (a, b, d, m) => assert.ok(Math.abs(a - b) <= d, `${m} : ${a} au lieu de ${b}`);

// Tout payé comptant, au réel : chaque montant se refait à la main
let x = c(Object.assign({}, base, { apport: 1e6 })); const net = 18000 - 3000, impose = net - 20;
assert.strictEqual(x.emprunt, 0); assert.strictEqual(x.mensualite, 0); pres(reg(x, "reelFoncier").impot, impose * (0.30 + 0.172), 1, "impôt au réel"); pres(reg(x, "reelFoncier").cashflow, (net - impose * 0.472) / 12, 1, "cash-flow au réel"); pres(x.brut, 18000 / x.coutTotal * 100, 0.06, "brut"); pres(x.net, 15000 / x.coutTotal * 100, 0.06, "net");
// Micro-foncier : 30 % d'abattement, et seulement jusqu'à 15 000 € de loyers
assert.strictEqual(reg(x, "microFoncier").possible, false); x = c(Object.assign({}, base, { apport: 1e6, loyer: 1000 })); assert.ok(reg(x, "microFoncier").possible); pres(reg(x, "microFoncier").impot, 12000 * 0.7 * 0.472, 1, "micro-foncier");
assert.ok(reg(c(Object.assign({}, base, { loyer: 1250 })), "microFoncier").possible, "15 000 € tout juste"); assert.ok(reg(c(Object.assign({}, base, { loyer: 1300, vacance: 2 })), "microFoncier").possible, "loyers encaissés, pas théoriques");
// Mensualité : formule du prêt
x = c(base); const t = 0.035 / 12, n = 240; pres(x.mensualite, x.emprunt * t / (1 - Math.pow(1 + t, -n)) + x.emprunt * x.assurance / 1200, 1, "mensualité");
// Contribution sur les revenus locatifs : SCI et bâtiment de plus de 15 ans seulement
assert.strictEqual(reg(x, "sciIs").crl, 450); assert.strictEqual(reg(x, "reelFoncier").crl, 0); const neuf = c(Object.assign({}, base, { ancien: false })); assert.strictEqual(reg(neuf, "sciIs").crl, 0); pres(reg(neuf, "sciIs").gain - reg(x, "sciIs").gain, 4500, 1, "sur 10 ans"); assert.strictEqual(reg(neuf, "reelFoncier").gain, reg(x, "reelFoncier").gain);
assert.strictEqual(reg(c(Object.assign({}, base, { loyer: 150 })), "sciIs").crl, 0, "sous 1 830 € par an");
// Taxe foncière au locataire : retirée quand le local est loué, due quand il est vide
const refac = c(Object.assign({}, base, { apport: 1e6, tfLocataire: true })), sans = c(Object.assign({}, base, { apport: 1e6, taxeFonciere: 0 })); assert.strictEqual(reg(refac, "reelFoncier").cashflow, reg(sans, "reelFoncier").cashflow);
const vide = c(Object.assign({}, base, { tfLocataire: true, vacance: 12 })); assert.strictEqual(vide.loyerAn, 0); pres(-vide.regimes[1].cashflow * 12, vide.anVide, 1500, "année vide, à l'économie d'impôt près"); assert.strictEqual(vide.anVide, c(Object.assign({}, base, { tfLocataire: true })).anVide);
// Travaux : l'amélioration d'un local professionnel n'est pas déductible, l'entretien l'est
const am = c(Object.assign({}, base, { travaux: 20000 })), rep = c(Object.assign({}, base, { travaux: 20000, reparations: true })); assert.ok(reg(rep, "reelFoncier").impot < reg(am, "reelFoncier").impot); assert.strictEqual(reg(rep, "microFoncier").impot, reg(am, "microFoncier").impot);
// Aucun repère de logement : la surface et le DPE n'entrent pas dans le calcul, et une saisie impossible est refusée
for (const [k, v] of [["prix", null], ["loyer", null], ["loyer", NaN], ["vacance", 13], ["duree", 0], ["apport", -1]]) assert.strictEqual(c(Object.assign({}, base, { [k]: v })).erreur, k);
const d = M.simuler(Object.assign({}, M.NOUVELLE_SIM)); assert.deepStrictEqual(d.manque, ["surface", "prix", "loyer"], "le simulateur de logements est inchangé");
console.log("ok  local professionnel");

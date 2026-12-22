// Calculs de la page agence : node tests/agence.test.js
const fs = require("fs"), path = require("path"), assert = require("assert");
const src = fs.readFileSync(path.join(__dirname, "../agence/index.html"), "utf8");
const a = src.indexOf("/* CALCUL:DEBUT */"), b = src.indexOf("/* CALCUL:FIN */");
if (a < 0 || b < 0) throw new Error("marqueurs absents");
const { projeter, clientsPour, moisPour } = new Function(src.slice(a, b) + "\nreturn { projeter, clientsPour, moisPour };")();
let ok = 0, ko = 0;
const t = (nom, f) => { try { f(); ok++; } catch (e) { ko++; console.log("ÉCHEC", nom, e.message); } };
const base = { prix: 900, install: 2000, nouveaux: 2, perte: 0, depart: 0 };

t("tableau du document : MRR à 900 € par client", () => {
  for (const [n, mrr] of [[3, 2700], [5, 4500], [6, 5400], [8, 7200], [10, 9000], [12, 10800]])
    assert.strictEqual(projeter({ ...base, nouveaux: 0, depart: n }, 1)[0].mrr, mrr);
});
t("clients nécessaires aux deux objectifs", () => {
  assert.strictEqual(clientsPour(5000, 900), 6);
  assert.strictEqual(clientsPour(10000, 900), 12);
  assert.strictEqual(clientsPour(5000, 1000), 5);
});
t("mois où l'objectif est atteint", () => {
  assert.strictEqual(moisPour(5000, base), 3);
  assert.strictEqual(moisPour(10000, base), 6);
});
t("installations comptées le mois de la signature", () => {
  assert.deepStrictEqual(projeter(base, 1)[0], { m: 1, clients: 2, mrr: 1800, inst: 4000, ca: 5800 });
});
t("départs appliqués aux clients déjà présents", () => {
  const l = projeter({ ...base, perte: 10, depart: 10 }, 2);
  assert.strictEqual(l[0].clients, 11);
  assert.ok(Math.abs(l[1].clients - 11.9) < 1e-9);
});
t("objectif hors de portée", () => {
  assert.strictEqual(moisPour(10000, { ...base, nouveaux: 1, perte: 15 }), null);
  assert.strictEqual(moisPour(5000, { ...base, nouveaux: 0 }), null);
});
console.log(`${ok} réussis, ${ko} échoués`);
process.exit(ko ? 1 : 0);

// node tests/cloud.test.js : les décisions de la sauvegarde en ligne, sans réseau
const assert = require("assert"), path = require("path");
const { canon, empreinte, decider } = require(path.join(__dirname, "..", "cloud.js"));
assert.strictEqual(empreinte({ a: 1, b: { c: [1, null], d: "é" } }), empreinte({ b: { d: "é", c: [1, null] }, a: 1 })); assert.notStrictEqual(empreinte({ a: 1 }), empreinte({ a: 2 })); assert.strictEqual(canon({ a: undefined, b: 1 }), '{"b":1}');
const L = (v, h) => ({ v, h, supprime: false }), X = v => ({ v, h: null, supprime: true }), B = (v, h) => ({ v, h });
const cas = [ // ici, supprimé ici, dernier échange, en ligne, attendu
  ["A", false, null, null, "ajouter"], [null, false, null, L(1, "A"), "recevoir"], ["A", false, null, L(1, "A"), "noter"], ["A", false, null, L(1, "B"), "deux"], [null, false, null, X(2), "rien"],
  ["A", false, B(1, "A"), L(1, "A"), "rien"], ["B", false, B(1, "A"), L(1, "A"), "envoyer"], ["A", false, B(1, "A"), L(2, "B"), "recevoir"], ["C", false, B(1, "A"), L(2, "B"), "deux"], ["B", false, B(1, "A"), L(2, "B"), "noter"],
  [null, true, B(1, "A"), L(1, "A"), "effacer"], [null, true, B(1, "A"), L(2, "B"), "recevoir"], [null, true, B(1, "A"), X(2), "oublier"], ["A", false, B(1, "A"), X(2), "retirer"], ["B", false, B(1, "A"), X(2), "envoyer"],
  [null, false, B(1, "A"), L(1, "A"), "recevoir"], ["A", false, B(1, "A"), null, "disparu"], [null, false, B(2, null), X(2), "oublier"], [null, false, B(2, null), L(3, "A"), "recevoir"],
];
for (const [ici, ef, b, r, attendu] of cas) assert.strictEqual(decider(ici, ef, b, r), attendu, JSON.stringify([ici, ef, b, r]));
console.log("ok  cloud : " + cas.length + " situations");

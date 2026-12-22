// Filet de sécurité du moteur de calcul : compare ses résultats à ceux enregistrés, cas par cas.
// node tests/moteur.test.js            vérifie
// node tests/moteur.test.js --ecrire   enregistre de nouveaux résultats (seulement après un changement de calcul voulu)
const fs = require("fs"), path = require("path"), assert = require("assert");
const src = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8"), a = src.indexOf("/*CORE-START*/"), b = src.indexOf("/*CORE-END*/");
assert.ok(a > 0 && b > a, "marqueurs du moteur absents");
const { simuler, DEFAULT_SIM, NOUVELLE_SIM } = new Function(src.slice(a, b) + "\nreturn { simuler, DEFAULT_SIM, NOUVELLE_SIM };")();
const an = v => ({ mode: "an", v });
const BASE = { prix: 180000, surface: 48, ville: "Lyon", loyer: 850, apport: 20000, duree: 25, taux: 3.4, travaux: 12000, mobilier: 4000, agence: 6000, copro: an(1100), tf: an(900), comptable: an(400), pno: an(150), evolLoyer: 1, evolCharges: 2 };
const CAS = { exemple: {}, base: BASE };
for (const regime of ["microbic", "lmnpReel", "microFoncier", "reelFoncier", "jeanbrun", "sciIs"]) CAS["regime " + regime] = { ...BASE, regime };
Object.assign(CAS, {
  "courte durée": { ...BASE, location: "courte", nuitee: 90, occupationCD: 65 },
  "courte durée non classée": { ...BASE, location: "courte", tourisme: "nonClasse" },
  "sans prêt": { ...BASE, pret: false },
  "différé partiel": { ...BASE, differe: "partiel", differeMois: 12 },
  "différé total": { ...BASE, differe: "total", differeMois: 12 },
  "neuf": { ...BASE, notaireType: "neuf", etat: "neuf" },
  "tranche 0": { ...BASE, regime: "lmnpReel", tmi: 0 },
  "tranche 45": { ...BASE, regime: "reelFoncier", tmi: 45 },
  "revente après 5 ans": { ...BASE, regime: "lmnpReel", detention: 5 },
  "revente après 30 ans": { ...BASE, regime: "lmnpReel", detention: 30 },
  "vacance": { ...BASE, occupation: 90, gerance: { mode: "pct", v: 7 }, gli: { mode: "pct", v: 3 } },
  "travaux lourds": { ...BASE, travaux: 60000, travauxMois: 6, etat: "renover", dpe: "G" },
});
// Nombres arrondis au millionième : on détecte un euro, pas le bruit d'arrondi d'une version de Node à l'autre
const net = o => JSON.parse(JSON.stringify(o, (k, v) => typeof v === "number" ? (Number.isFinite(v) ? +v.toFixed(6) : String(v)) : v));
const res = {};
for (const [nom, x] of Object.entries(CAS)) res[nom] = net(simuler({ ...JSON.parse(JSON.stringify(DEFAULT_SIM)), ...x }));
res["simulation incomplète"] = net(simuler({ ...JSON.parse(JSON.stringify(NOUVELLE_SIM)), prix: 150000, surface: 40 }));
// Les tableaux complets seraient illisibles dans le dépôt : on garde les chiffres clés en clair et une empreinte de tout le reste
const empreinte = o => require("crypto").createHash("sha256").update(JSON.stringify(o)).digest("hex").slice(0, 16);
const cle = r => ({ coutTotal: r.coutTotal, emprunt: r.emprunt, mensualite: r.mensualite, totInterets: r.totInterets, cashflows: r.Y.map(y => y.cf), revente: r.rv, empreinte: empreinte(r) });
const obtenu = JSON.parse(JSON.stringify(Object.fromEntries(Object.entries(res).map(([k, r]) => [k, cle(r)]))));
const fichier = path.join(__dirname, "reference", "moteur.json");
if (process.argv.includes("--ecrire")) { fs.writeFileSync(fichier, JSON.stringify(obtenu, null, 1) + "\n"); console.log(Object.keys(obtenu).length + " cas enregistrés"); process.exit(); }
const attendu = JSON.parse(fs.readFileSync(fichier, "utf8")); let ko = 0;
assert.deepStrictEqual(Object.keys(obtenu), Object.keys(attendu), "liste des cas différente");
for (const k of Object.keys(attendu)) try { assert.deepStrictEqual(obtenu[k], attendu[k]); } catch (e) { ko++; console.error("ÉCHEC " + k + "\n" + e.message.slice(0, 600)); }
console.log(`${Object.keys(attendu).length - ko} réussis, ${ko} échoués`); if (ko) process.exit(1);

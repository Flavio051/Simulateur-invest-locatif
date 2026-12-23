// Le serveur de l'assistant calcule avec le moteur du simulateur. Ce fichier en fait une copie exacte, jamais modifiée à la main.
// node tests/copier-moteur.js            refait la copie (après un changement voulu du moteur dans index.html)
// node tests/copier-moteur.js --verifier échoue si la copie n'est plus identique
const fs = require("fs"), path = require("path"), assert = require("assert");
const src = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8"), a = src.indexOf("/*CORE-START*/"), b = src.indexOf("/*CORE-END*/");
assert.ok(a > 0 && b > a, "marqueurs du moteur absents");
const cible = path.join(__dirname, "..", "supabase", "functions", "_shared", "moteur.js");
const copie = `// deno-lint-ignore-file
// Copie exacte du moteur de calcul d'index.html, faite par tests/copier-moteur.js. Ne rien modifier ici.
${src.slice(a, b)}/*CORE-END*/
export { simuler, scenarios, leviers, seuilOccupation, capaciteEmprunt, tauxMarche, NOUVELLE_SIM, REGIMES, RULES, HCSF };
`;
if (process.argv.includes("--verifier")) { assert.strictEqual(fs.readFileSync(cible, "utf8"), copie, "la copie du moteur n'est plus à jour : node tests/copier-moteur.js"); console.log("copie du moteur identique"); }
else { fs.writeFileSync(cible, copie); console.log("copie du moteur écrite"); }

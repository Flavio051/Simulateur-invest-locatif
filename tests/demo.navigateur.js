// Le mode démonstration (?demo=1) : annoncé comme tel, sans compte, sans aucun appel vers un autre serveur. node tests/demo.navigateur.js ; CAPTURES=dossier enregistre les écrans.
const assert = require("assert"), fs = require("fs"), path = require("path"), http = require("http"), { chromium, devices } = require("playwright");
const racine = path.join(__dirname, ".."), cap = process.env.CAPTURES, TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".woff2": "font/woff2" };
(async () => {
  const srv = http.createServer((q, r) => { const u = q.url.split(/[?#]/)[0], f = path.join(racine, u === "/" ? "index.html" : u); if (!fs.existsSync(f)) { r.writeHead(404); return r.end(); } r.writeHead(200, { "Content-Type": TYPES[path.extname(f)] || "application/octet-stream" }); r.end(fs.readFileSync(f)); });
  await new Promise(ok => srv.listen(0, ok)); const U = `http://localhost:${srv.address().port}/`, nav = await chromium.launch();
  const parcours = async (nom, o) => {
    const ctx = await nav.newContext(o), p = await ctx.newPage(), ailleurs = [], erreurs = [], tel = nom === "telephone"; p.setDefaultTimeout(9000); p.on("pageerror", e => erreurs.push(e.stack));
    await ctx.route(u => u.origin + "/" !== U && u.protocol !== "data:", r => { ailleurs.push(r.request().url()); r.abort(); });
    const vue = async n => { if (cap) await p.screenshot({ path: `${cap}/demo-${nom}-${n}.png` }); assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "débordement : " + n); }, menu = () => tel ? p.click(".es-barre [data-es-tiroir]") : null;
    // Entrée : aucun mot de passe utilisable, et le vrai écran est montré éteint
    await p.goto(U + "?demo=1"); await p.waitForSelector("[data-cx-demo]"); assert.match(await p.textContent(".es-demo"), /Démonstration/); assert.strictEqual(await p.locator("#espace input[type=password]:enabled").count(), 0); await vue("entree");
    await p.click("[data-cx-demo='0']"); await p.waitForSelector(".es-pas"); await vue("vide");
    // Discussion libre, projet à partir d'elle, recherche, favori, analyse
    await p.click(".es-pas [data-es-aller=discussion]"); await p.fill("#as-texte", "Je veux investir dans un appartement à Reims pour 150 000 €"); await p.click(".as-form [type=submit]"); await p.waitForSelector(".as-m:not(.moi) >> text=Réponse d'exemple, écrite sans IA."); assert.match(await p.textContent(".as-ia"), /sans IA/);
    await p.locator("[data-es-projet-depuis]:visible").first().click(); await p.fill("#es-pn", "Studio rémois"); await p.click("#dialog [type=submit]"); await p.waitForSelector(".as-ou >> text=Studio rémois");
    await p.click("[data-as-onglet=biens]"); await p.locator("[data-as-chercher]:visible").first().click(); await p.waitForSelector(".as-b"); assert.match(await p.textContent(".as-biens"), /Exemple : /); assert.match(await p.locator(".as-b img").first().getAttribute("src"), /^data:image/); await vue("biens");
    await p.locator("[data-as-garder]").first().click(); await p.waitForFunction(() => /Favoris \(1\)/.test(document.querySelector(".as-sous").textContent)); await p.locator("[data-as-etudier]").first().click(); await p.waitForSelector(".as-et"); assert.match(await p.textContent(".as-biens"), /de loyer par mois/);
    // Tout est retrouvé après rechargement, dans ce navigateur seulement
    await p.reload(); await p.waitForSelector(".as-m.moi"); await menu(); await p.click("#es-cote [data-es-aller=tableau]"); await p.waitForSelector(".es-chiffres"); assert.match(await p.textContent("#es-page"), /1 discussion/); await vue("tableau");
    await p.click(".es-demo [data-es-recommencer]"); await p.click("#dialog [type=submit]"); await p.waitForSelector("[data-cx-demo]"); await p.click("[data-cx-demo='1']"); await p.waitForSelector("text=Bonjour Camille"); assert.ok(!/rémois/.test(await p.textContent("#espace"))); assert.match(await p.textContent("#es-listes"), /Hier/); await vue("exemple");
    assert.deepStrictEqual(ailleurs, []); assert.deepStrictEqual(erreurs, []); await ctx.close(); console.log("ok  démonstration,", nom);
  };
  try { await Promise.all([parcours("ordinateur", { viewport: { width: 1280, height: 800 } }), parcours("telephone", Object.assign({}, devices["iPhone 13"], { defaultBrowserType: undefined }))]); }
  catch (e) { console.error("ÉCHEC", e); process.exitCode = 1; } finally { await nav.close(); srv.close(); }
})();

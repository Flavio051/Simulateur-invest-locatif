// Ouvrir le site ne contacte aucun autre serveur : node tests/tiers.navigateur.js (demande Playwright) ; CAPTURES=dossier enregistre les écrans.
const assert = require("assert"), fs = require("fs"), path = require("path"), http = require("http");
const { chromium } = require("playwright");
const racine = path.join(__dirname, ".."), cap = process.env.CAPTURES, TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".woff2": "font/woff2", ".jpg": "image/jpeg" };
(async () => {
  const srv = http.createServer((q, r) => { const u = q.url.split(/[?#]/)[0], f = path.join(racine, u === "/" ? "index.html" : u); if (!fs.existsSync(f)) { r.writeHead(404); return r.end(); } r.writeHead(200, { "Content-Type": TYPES[path.extname(f)] || "application/octet-stream" }); r.end(fs.readFileSync(f)); });
  await new Promise(ok => srv.listen(0, ok)); const U = `http://localhost:${srv.address().port}/`, nav = await chromium.launch();
  try {
    for (const [nom, o] of [["ordinateur", { viewport: { width: 1280, height: 900 } }], ["telephone", { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }]]) for (const mode of ["", "?test=1"]) {
      const ctx = await nav.newContext(o), p = await ctx.newPage(), ailleurs = [], manquants = [], erreurs = [];
      await ctx.route(u => u.origin + "/" !== U, r => { ailleurs.push(r.request().url()); r.abort(); });
      p.on("response", r => { if (r.status() >= 400 && !/favicon/.test(r.url())) manquants.push(r.url()); }); p.on("pageerror", e => erreurs.push(e.message));
      await p.goto(U + mode); await p.waitForFunction(() => window.BilanLocatif && window.Chart); await p.evaluate(() => document.fonts.ready);
      assert.deepStrictEqual(await p.evaluate(() => ['700 20px "Bricolage Grotesque"', '400 14px "Figtree"', '600 14px "Figtree"'].map(f => document.fonts.check(f) && Array.from(document.fonts).some(x => f.includes(x.family.replace(/"/g, "")) && x.status === "loaded"))), [true, true, true], "polices chargées");
      if (mode) { await p.evaluate(() => document.querySelector("[data-tr-ouvrir]").click()); await p.waitForFunction(() => window.supabase); }
      assert.deepStrictEqual(ailleurs.filter(x => !/^https:\/\/[a-z]+\.supabase\.co\/auth\/v1\/settings$/.test(x)), []); // la demande de connexion, ouverte par la personne, lit les moyens acceptés
      if (!mode) assert.deepStrictEqual(ailleurs, []); assert.deepStrictEqual(manquants, []); assert.deepStrictEqual(erreurs, []);
      if (cap && !mode) await p.screenshot({ path: `${cap}/tiers-${nom}.png` });
      await ctx.close();
    }
    console.log("ok  aucun autre site contacté à l'ouverture, polices et bibliothèques chargées");
  } catch (e) { console.error("ÉCHEC", e); process.exitCode = 1; } finally { await nav.close(); srv.close(); }
})();

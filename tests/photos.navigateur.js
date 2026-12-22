// Photos en grand format dans un vrai navigateur : node tests/photos.navigateur.js (demande Playwright) ; SUPABASE_JS=chemin/vers/supabase.js sert la bibliothèque depuis le disque ; CAPTURES=dossier enregistre les écrans.
const assert = require("assert"), fs = require("fs"), path = require("path"), http = require("http");
const { chromium } = require("playwright");
const racine = path.join(__dirname, ".."), cap = process.env.CAPTURES, TEL = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true };
const PH = Array.from({ length: 8 }, (_, i) => `https://photos.test/${i + 1}.svg?a=1&b="2"`);
const FICHE = { id: "b1", titre: "T2", type: "appartement", prix: 120000, prixM2: 3000, surface: 40, pieces: 2, ville: "Reims", dpe: "D", photo: PH[0], sources: ["Site A"], depuis: null, description: "Un T2.", texte: "T2", photos: PH, liens: [{ site: "Site A", url: "https://a.exemple/1" }], retire: false };

(async () => {
  const srv = http.createServer((q, r) => { const f = path.join(racine, q.url.split(/[?#]/)[0] === "/" ? "index.html" : q.url.split(/[?#]/)[0]); if (!fs.existsSync(f)) { r.writeHead(404); return r.end(); } r.writeHead(200, { "Content-Type": f.endsWith(".js") ? "text/javascript" : "text/html; charset=utf-8" }); r.end(fs.readFileSync(f)); });
  await new Promise(ok => srv.listen(0, ok)); const U = `http://localhost:${srv.address().port}/`, nav = await chromium.launch();
  try {
    for (const [nom, o] of [["ordinateur", {}], ["telephone", TEL]]) {
      const ctx = await nav.newContext(Object.assign({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2 }, o)), p = await ctx.newPage(), erreurs = []; let casse = ""; p.on("pageerror", e => erreurs.push(e.message));
      await ctx.route("https://photos.test/**", r => { const n = +r.request().url().match(/(\d+)\.svg/)[1]; if (casse === "tout" || casse === n) return r.abort(); r.fulfill({ contentType: "image/svg+xml", body: `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="800" viewBox="0 0 400 267"><rect width="400" height="267" fill="hsl(${n * 40} 35% 60%)"/><path d="M90 150 200 70l110 80v90H90z" fill="#f3efe6"/><text x="200" y="200" text-anchor="middle" font-size="40" font-family="sans-serif">${n}</text></svg>` }); });
      const ouvert = () => p.evaluate(() => document.querySelector(".vis").open), rang = () => p.textContent(".vis-n"), attendre = t => p.waitForFunction(t => document.querySelector(".vis-n").textContent === t, t);
      // La photo affichée est bien celle annoncée par le compteur
      const visible = () => p.evaluate(() => { const t = document.querySelector(".vis-track"); return Array.from(t.children).findIndex(x => Math.abs(x.getBoundingClientRect().left) < 2) + 1; });
      const toucher = s => o.hasTouch ? p.locator(s).first().tap() : p.locator(s).first().click();
      await p.goto(U); await p.waitForFunction(() => window.BilanLocatif);

      // Relecture d'une annonce importée : 6 vignettes, mais les 8 photos se parcourent
      await p.evaluate(ph => { const B = BilanLocatif, r = B.lireAnnonce({ url: "https://a.exemple/1", host: "a.exemple", texte: "Appartement 2 pièces 40 m²\n120 000 €", titre: "T2", photos: [] }); r.photos = ph; B.ouvrirRevue(r); }, PH);
      await toucher(".rv-ph img >> nth=2"); assert.strictEqual(await rang(), "3 / 8");
      await p.keyboard.press("Escape"); assert.ok(!await ouvert()); assert.ok(await p.isVisible("[data-rv-ok]"), "Échap ne ferme que la photo");
      await toucher(".rv-ph span"); assert.strictEqual(await rang(), "7 / 8"); await p.click(".vis-x"); await p.click("[data-rv-ok]");

      // Fiche du bien : ouverture, navigation, fermeture
      if (nom === "telephone") await p.evaluate(() => document.querySelector("#m-nav button[data-vue=bien], #m-nav button:nth-child(1)").click());
      await p.locator(".fp-track").scrollIntoViewIfNeeded(); await toucher(".fp-track img"); assert.ok(await ouvert()); assert.strictEqual(await rang(), "1 / 8");
      await p.waitForFunction(() => document.querySelector(".vis-track img").naturalWidth > 0); if (cap) await p.screenshot({ path: `${cap}/photos-${nom}.png` });
      const v = p.viewportSize(), b = await p.locator(".vis-track img").first().boundingBox(); assert.ok(Math.abs(b.width - v.width) < 2 && Math.abs(b.height - v.height) < 2, "plein écran");
      await p.keyboard.press("ArrowRight"); await p.keyboard.press("ArrowRight"); await attendre("3 / 8"); assert.strictEqual(await visible(), 3);
      if (nom === "ordinateur") { await p.click(".vis-s"); await p.click(".vis-p"); await attendre("3 / 8"); }
      else { assert.ok(!await p.isVisible(".vis-s")); await p.evaluate(() => { const t = document.querySelector(".vis-track"); t.scrollLeft = 3 * t.clientWidth; }); await attendre("4 / 8"); await p.keyboard.press("ArrowLeft"); }
      await p.mouse.click(v.width / 2, v.height / 2); assert.ok(await ouvert(), "clic sur la photo : reste ouverte");
      await p.mouse.click(v.width / 2, 8); assert.ok(!await ouvert(), "clic autour : ferme"); await p.waitForFunction(() => document.querySelector(".fp-n").textContent === "3 / 8"); // la fiche reste sur la photo regardée
      await p.focus(".fp-track"); await p.keyboard.press("Enter"); assert.strictEqual(await rang(), "3 / 8", "au clavier"); for (let i = 0; i < 6; i++) await p.keyboard.press("ArrowRight"); assert.strictEqual(await rang(), "1 / 8", "la dernière revient à la première"); await p.keyboard.press("Escape");

      // Annonce supprimée : photos retirées, sans écran noir
      const essai = ph => p.evaluate(ph => { const B = BilanLocatif; B.openModal(B.mHead("Essai") + `<div data-photos="${B.esc(JSON.stringify(ph))}"><span data-photo="0">Voir</span></div>`); }, ph);
      casse = 2; await essai(PH.map(u => u + "&c")); await toucher("#dialog [data-photo]"); await attendre("1 / 7"); await p.click(".vis-x");
      casse = "tout"; await essai(PH.slice(0, 2).map(u => u + "&d")); await toucher("#dialog [data-photo]"); await p.waitForFunction(() => !document.querySelector(".vis").open);
      assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "pas de débordement"); assert.deepStrictEqual(erreurs, []); await ctx.close(); console.log("ok  photos en grand, " + nom);
    }
    { // Recherche : la vignette s'agrandit, et la fiche donne accès à toutes les photos
      const ctx = await nav.newContext(TEL), p = await ctx.newPage(), h = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "*" };
      await ctx.route("**/config.js", r => r.fulfill({ contentType: "text/javascript", body: `window.BILAN_CONFIG={supabaseUrl:"https://projet.supabase.co",supabaseClePublique:"sb_publishable_test",lienActif:false,catalogueActif:true}` }));
      if (process.env.SUPABASE_JS) await ctx.route("**/npm/@supabase/**", r => r.fulfill({ contentType: "text/javascript", headers: h, body: fs.readFileSync(process.env.SUPABASE_JS) }));
      await ctx.route("https://photos.test/**", r => r.fulfill({ contentType: "image/svg+xml", body: `<svg xmlns="http://www.w3.org/2000/svg" width="900" height="600"><rect width="900" height="600" fill="#8fb3c9"/></svg>` }));
      await ctx.route("https://projet.supabase.co/**", r => r.request().method() === "OPTIONS" ? r.fulfill({ status: 204, headers: h }) : r.fulfill({ status: 200, headers: h, contentType: "application/json", body: JSON.stringify(/trouver-biens/.test(r.request().url()) ? r.request().postDataJSON().id ? { bien: FICHE } : { biens: [FICHE], lus: 1, total: 1, suite: null } : {}) }));
      await ctx.route("https://geo.api.gouv.fr/**", r => r.fulfill({ status: 200, headers: h, contentType: "application/json", body: JSON.stringify([{ nom: "Reims", code: "51454", codeDepartement: "51", centre: { type: "Point", coordinates: [4.03, 49.25] } }]) }));
      await p.goto(U); await p.evaluate(() => { const b = o => btoa(JSON.stringify(o)).replace(/=/g, ""), exp = Math.floor(Date.now() / 1000) + 3600; localStorage.setItem("sb-projet-auth-token", JSON.stringify({ access_token: b({ alg: "HS256", typ: "JWT" }) + "." + b({ sub: "u1", exp }) + ".c2ln", refresh_token: "r", token_type: "bearer", expires_in: 3600, expires_at: exp, user: { id: "u1", email: "test@exemple.fr" } })); }); await p.reload();
      await p.evaluate(() => document.querySelector("header [data-tr-ouvrir]").click()); await p.fill("#tr-lieu", "51100"); await p.click("[data-tr-form] [type=submit]"); await p.waitForSelector("img.tr-p");
      await p.tap("img.tr-p"); assert.ok(await p.isVisible(".vis-x")); assert.ok(!await p.isVisible(".vis-n"), "une seule photo : ni compteur ni flèches"); await p.tap(".vis-x");
      await p.click("[data-tr-voir]"); await p.waitForSelector("text=Voir les 8 photos"); await p.tap("text=Voir les 8 photos"); assert.strictEqual(await p.textContent(".vis-n"), "1 / 8"); await p.tap(".vis-x"); assert.ok(await p.isVisible("[data-tr-simuler]")); await ctx.close(); console.log("ok  photos depuis la recherche");
    }
  } finally { await nav.close(); srv.close(); }
})().catch(e => { console.error("ÉCHEC", e); process.exit(1); });

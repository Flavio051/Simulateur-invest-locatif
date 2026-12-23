// Parcours complet dans un vrai navigateur, serveur simulé : node tests/import-ia.navigateur.js (demande Playwright)
// SUPABASE_JS=chemin/vers/supabase.js sert la bibliothèque depuis le disque au lieu du CDN ; CAPTURES=dossier enregistre les écrans.
const assert = require("assert"), fs = require("fs"), path = require("path"), http = require("http");
const { chromium } = require("playwright");
const racine = path.join(__dirname, ".."), cap = process.env.CAPTURES;
const TEXTE = "Appartement 3 pièces 62 m² - Nantes (44000)\n215 000 €\nCharges : 110 € par mois. Taxe foncière : 980 € par an. DPE E. Cuisine à revoir.";
const ch = (valeur, citation, x) => Object.assign({ valeur, citation, statut: "extrait", confiance: "haute", origine: "texte" }, x);
const REPONSE = { champs: { prix: ch(215000, "215 000 €"), surface: ch(62, "62 m²"), typeBien: ch("appartement", "Appartement"), ville: ch("Nantes", "Nantes"), cp: ch("44000", "44000"), dpe: ch("E", "DPE E"), pieces: ch(3, "3 pièces"), etage: ch(2, "2e", { confiance: "faible", note: "Vérifie l'étage." }), adresse: ch("12 rue <i>Kervégan</i>", "12 rue Kervégan"), annee: ch(1962, "1962"),
  copro: ch(1320, "Charges : 110 € par mois", { note: "Calculé : montant par mois × 12." }), tf: ch(1980, "Taxe foncière : 980 € par an"), etat: ch("renover", "cuisine ancienne", { origine: "photo", statut: "estime", confiance: "moyenne", note: "Estimé d'après les photos : à confirmer en visite." }) },
  manquants: ["loyer"], ecartes: [], observationsRetirees: 1, observations: [{ element: "Cuisine", constat: "Meubles anciens, <b>plan de travail</b> usé", travaux: "probable", photo: 1, prudence: false }, { element: "Tableau électrique", constat: "Modèle ancien visible", travaux: "possible", photo: 2, prudence: true }], annonce: null, reste: 2 };
const BIEN = i => ({ id: "b" + i, titre: i === 1 ? "T2 <i>centre</i>" : "Appartement " + i, type: "appartement", prix: 120000, prixM2: 3000, surface: 40, pieces: 2, ville: "Reims", dpe: "D", photo: "", sources: ["Site A", "Site B"], depuis: null });
const FICHE = Object.assign(BIEN(1), { description: "Charges de copropriété : 95 € par mois. Taxe foncière : 980 €.", texte: "T2 centre\nPrix affiché : 120000 €\n\nCharges de copropriété : 95 € par mois. Taxe foncière : 980 €.", photos: [], liens: [{ site: "Site A", url: "https://a.exemple/1" }], retire: false });
const SOL = { id: "t1", titre: "Terrain <i>viabilisé</i>", type: "terrain", categorie: "terrain", prix: 60000, prixM2: 120, surface: null, terrain: 500, pieces: null, ville: "Reims", dpe: null, photo: "", sources: ["Site A"], depuis: null }, LOCAL = Object.assign({}, SOL, { id: "l1", titre: "Boutique", type: "local commercial", categorie: "local_commercial", surface: 80, terrain: null, prixM2: 750 });
const DETAIL = b => Object.assign({}, b, { description: "Description.", texte: b.titre, photos: [], liens: [{ site: "Site A", url: "https://a.exemple/2" }], retire: false });

const IMG = (() => { const { deflateSync, crc32 } = require("zlib"), W = 320, H = 240, bloc = (t, d) => { const x = Buffer.concat([Buffer.from(t), d]), n = Buffer.alloc(4), c = Buffer.alloc(4); n.writeUInt32BE(d.length); c.writeUInt32BE(crc32(x) >>> 0); return Buffer.concat([n, x, c]); }, e = Buffer.alloc(13); e.writeUInt32BE(W); e.writeUInt32BE(H, 4); e[8] = 8; e[9] = 2;
  const px = Buffer.alloc((W * 3 + 1) * H, 170); for (let y = 0; y < H; y++) px[y * (W * 3 + 1)] = 0; return Buffer.concat([Buffer.from("89504e470d0a1a0a", "hex"), bloc("IHDR", e), bloc("IDAT", deflateSync(px)), bloc("IEND", Buffer.alloc(0))]); })();
(async () => {
  const srv = http.createServer((q, r) => { const f = path.join(racine, q.url.split(/[?#]/)[0] === "/" ? "index.html" : q.url.split(/[?#]/)[0]); if (!fs.existsSync(f)) { r.writeHead(404); return r.end(); } r.writeHead(200, { "Content-Type": f.endsWith(".js") ? "text/javascript" : "text/html; charset=utf-8" }); r.end(fs.readFileSync(f)); });
  await new Promise(ok => srv.listen(0, ok)); const U = `http://localhost:${srv.address().port}/`;
  const nav = await chromium.launch();
  const ouvrir = async (config, o = {}) => {
    const ctx = await nav.newContext(Object.assign({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2 }, o)), p = await ctx.newPage(), erreurs = [], envois = [];
    p.on("pageerror", e => erreurs.push(e.message));
    if (config) await ctx.route("**/config.js", r => r.fulfill({ contentType: "text/javascript", body: `window.BILAN_CONFIG={supabaseUrl:"https://projet.supabase.co",supabaseClePublique:"sb_publishable_test",lienActif:false,catalogueActif:${!!o.catalogue}}` }));
    if (process.env.SUPABASE_JS) await ctx.route("**/npm/@supabase/**", r => r.fulfill({ contentType: "text/javascript", headers: { "Access-Control-Allow-Origin": "*" }, body: fs.readFileSync(process.env.SUPABASE_JS) }));
    await ctx.route("https://projet.supabase.co/**", r => {
      const q = r.request(), h = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "*" };
      if (q.method() === "OPTIONS") return r.fulfill({ status: 204, headers: h });
      envois.push({ url: q.url(), corps: q.postDataJSON(), auth: q.headers().authorization });
      r.fulfill({ status: 200, headers: h, contentType: "application/json", body: JSON.stringify(/functions/.test(q.url()) ? (/trouver-biens/.test(q.url()) ? (q.postDataJSON().id ? { bien: { t1: DETAIL(SOL), l1: DETAIL(LOCAL) }[q.postDataJSON().id] || FICHE } : q.postDataJSON().types ? { biens: [q.postDataJSON().types[0] === "terrain" ? SOL : LOCAL], lus: 1, total: 1, plafonne: false, suite: null } : q.postDataJSON().suite ? { biens: [BIEN(3)], lus: 1, total: null, suite: null } : { biens: [BIEN(1), BIEN(2)], lus: 2, total: 3, plafonne: false, suite: "s2" }) : REPONSE) : {}) });
    });
    await ctx.route("https://geo.api.gouv.fr/**", r => { envois.push({ url: r.request().url() }); r.fulfill({ status: 200, headers: { "Access-Control-Allow-Origin": "*" }, contentType: "application/json", body: JSON.stringify([{ nom: "Reims", code: "51454", codeDepartement: "51", centre: { type: "Point", coordinates: [4.03, 49.25] } }]) }); });
    return { ctx, p, erreurs, envois };
  };
  const connecte = p => p.evaluate(() => { const b = o => btoa(JSON.stringify(o)).replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_"), exp = Math.floor(Date.now() / 1000) + 3600;
    localStorage.setItem("sb-projet-auth-token", JSON.stringify({ access_token: b({ alg: "HS256", typ: "JWT" }) + "." + b({ sub: "u1", exp }) + ".c2ln", refresh_token: "r", token_type: "bearer", expires_in: 3600, expires_at: exp, user: { id: "u1", email: "test@exemple.fr" } })); });
  try {
    { // Non configuré : rien de nouveau, et l'import classique marche
      const { p, erreurs, envois, ctx } = await ouvrir(false); await p.goto(U);
      await p.click("#btn-imp"); assert.strictEqual(await p.locator("[data-ia-ouvrir]").count(), 0);
      await p.fill("#dialog .im-zone", TEXTE); await p.locator("#dialog .im-zone").blur(); await p.waitForSelector("[data-rv-ok]");
      assert.strictEqual(await p.locator("[data-tr-ouvrir]:visible").count(), 0, "recherche cachée");
      assert.strictEqual(await p.locator("#dialog .s-ia").count(), 0); assert.strictEqual(await p.locator("#dialog [data-rv-on]:not(:checked)").count(), 0);
      await p.click("[data-rv-ok]"); assert.strictEqual(await p.locator("[data-act=ann-sources]").count(), 0);
      assert.deepStrictEqual(erreurs, []); assert.deepStrictEqual(envois, []); await ctx.close(); console.log("ok  non configuré : simulateur inchangé");
    }
    { // Vrai config.js, phase de test : ?test=1 affiche la recherche et l'import IA, et s'en souvient, ?test=0 la masque
      const { p, erreurs, ctx } = await ouvrir(false, { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }); const vus = async () => { await p.evaluate(() => document.querySelector("#btn-imp").click()); return [await p.locator("#dialog [data-tr-ouvrir]").count(), await p.locator("#dialog [data-ia-ouvrir]").count()]; };
      await p.goto(U + "?test=1"); assert.deepStrictEqual(await vus(), [1, 1]); await p.goto(U); assert.deepStrictEqual(await vus(), [1, 1]);
      await p.goto(U + "?test=0"); assert.deepStrictEqual(await vus(), [0, 0]); await p.goto(U); assert.deepStrictEqual(await vus(), [0, 0]);
      assert.deepStrictEqual(erreurs, []); await ctx.close(); console.log("ok  phase de test : affichée et masquée par l'adresse");
    }
    { // Lien de connexion déjà utilisé : retour sur la recherche, avec l'explication
      const { p, erreurs, ctx } = await ouvrir(false); await p.goto(U + "#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid");
      await p.waitForFunction(() => /déjà servi/.test((document.querySelector("#dialog .ia-msg") || {}).textContent || "")); assert.match(await p.textContent("#dialog"), /Trouver un investissement/); assert.ok(!/error/.test(p.url()));
      if (cap) await p.screenshot({ path: `${cap}/lien-utilise.png` });
      assert.deepStrictEqual(erreurs, []); await ctx.close(); console.log("ok  lien déjà utilisé : expliqué dans la fenêtre de recherche");
    }
    { // Connexion par e-mail
      const { p, erreurs, envois, ctx } = await ouvrir(true); await p.goto(U); await p.click("#btn-imp"); await p.click("#dialog [data-ia-ouvrir]");
      await p.fill("#ia-mail", "test@exemple.fr"); await p.click("[data-ia-mail] button"); await p.waitForFunction(() => /Lien envoyé/.test(document.querySelector(".ia-msg").textContent));
      assert.match(envois[0].url, /\/auth\/v1\/otp/); assert.deepStrictEqual(erreurs, []); await ctx.close(); console.log("ok  lien de connexion demandé");
    }
    for (const [nom, o] of [["ordinateur", {}], ["telephone", { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }]]) {
      const { p, erreurs, envois, ctx } = await ouvrir(true, o); await p.goto(U); await connecte(p); await p.reload();
      await p.evaluate(() => document.querySelector("[data-act=ann-favori]").click()); await p.click("#dialog [data-ia-ouvrir]"); await p.waitForSelector("#ia-texte");
      await p.fill("#ia-texte", "https://www.leboncoin.fr/ad/ventes_immobilieres/1"); await p.click("[data-ia-go]"); assert.match(await p.textContent(".ia-msg"), /Un lien ne suffit pas/);
      await p.fill("#ia-texte", TEXTE); await p.setInputFiles("#ia-fich", [{ name: "cuisine.png", mimeType: "image/png", buffer: IMG }, { name: "tableau.png", mimeType: "image/png", buffer: IMG }, { name: "annonce.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4") }]); await p.waitForFunction(() => document.querySelectorAll("#ia-liste li").length === 3); assert.strictEqual(await p.locator("#ia-liste img").count(), 2);
      if (cap) await p.screenshot({ path: `${cap}/${nom}-1-import.png` });
      await p.click("[data-ia-go]"); await p.waitForSelector("[data-rv-ok]");
      const e = envois.find(x => /importer-annonce/.test(x.url)); assert.deepStrictEqual(Object.keys(e.corps).sort(), ["pdf", "photos", "texte", "url"]); assert.strictEqual(e.corps.texte, TEXTE); assert.strictEqual(e.corps.photos[0].type, "image/jpeg"); assert.match(e.auth, /^Bearer .+/);
      const coche = k => p.isChecked(`[data-rv-on="${k}"]`);
      assert.ok(await coche("prix")); assert.ok(await coche("copro")); assert.ok(!(await coche("etat")), "estimé : pas coché"); assert.ok(!(await coche("tf")), "désaccord avec la lecture classique : pas coché");
      assert.strictEqual(await p.locator("#dialog .list b b").count(), 0, "texte de l'IA échappé");
      // Photos numérotées, remarques prudentes, autres informations et données manquantes
      assert.strictEqual(await p.locator(".rv-ph figure img").count(), 2); const D = await p.textContent("#dialog"); assert.match(D, /Tableau électrique \(photo 2\).*professionnel/); assert.match(D, /Une remarque de l'IA a été retirée/); assert.match(D, /Rien n'a été inventé/);
      assert.ok(await p.isChecked('[data-ri-on="pieces"]')); assert.ok(!(await p.isChecked('[data-ri-on="etage"]')), "étage peu sûr : pas coché"); assert.strictEqual(await p.inputValue('[data-ri="adresse"]'), "12 rue <i>Kervégan</i>"); assert.deepStrictEqual(await p.locator("[data-rm]").evaluateAll(L => L.map(x => x.dataset.rm)), ["loyer"]);
      assert.ok(await p.evaluate(() => { const d = document.querySelector("#dialog"); return d.scrollWidth <= d.clientWidth && document.documentElement.scrollWidth <= innerWidth; }), "pas de débordement");
      await p.fill('[data-ri="annee"]', "1965"); await p.uncheck('[data-ri-on="adresse"]'); await p.fill('[data-rm="loyer"]', "850");
      if (cap) { await p.screenshot({ path: `${cap}/${nom}-2-verification.png` }); await p.locator("#dialog [data-rv-ok]").scrollIntoViewIfNeeded(); await p.screenshot({ path: `${cap}/${nom}-3-verification-bas.png` }); }
      await p.fill('[data-rv="prix"]', "210 000"); await p.click("[data-rv-ok]");
      await p.waitForTimeout(500); await p.reload(); await p.waitForSelector("[data-act=ann-sources]");
      const s = await p.evaluate(() => { const d = JSON.parse(localStorage.getItem("bilan-locatif-v1")); return d.sims[d.cur].s; });
      assert.strictEqual(s.prix, 210000); assert.strictEqual(s.surface, 62); assert.strictEqual(s.copro.v, 1320); assert.strictEqual(s.tf.v, null); assert.strictEqual(s.annonce.infos.pieces, 3);
      assert.strictEqual(s.loyer, 850); assert.strictEqual(s.annonce.infos.annee, 1965, "corrigée"); assert.strictEqual(s.annonce.infos.etage, undefined); assert.strictEqual(s.annonce.infos.adresse, undefined, "décochée"); assert.strictEqual(s.annonce.observations.length, 2); assert.ok(!JSON.stringify(s).includes("base64"), "photos jamais enregistrées");
      await p.click("[data-act=ann-sources]"); assert.match(await p.textContent("#dialog"), /Corrigé par toi \(lu : 215/); assert.match(await p.textContent("#dialog"), /ajouté par toi.*Vu sur tes photos, à contrôler en visite.*Cuisine/s);
      if (cap) await p.screenshot({ path: `${cap}/${nom}-4-sources.png` });
      assert.deepStrictEqual(erreurs, []); await ctx.close(); console.log("ok  import complet, " + nom);
    }
    for (const [nom, o] of [["ordinateur", {}], ["telephone", { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }]]) { // Terrain et local professionnel, depuis le simulateur
      const { p, erreurs, envois, ctx } = await ouvrir(true, Object.assign({ catalogue: true }, o)), dernier = () => envois.filter(x => /trouver-biens/.test(x.url)).pop().corps; await p.goto(U); await connecte(p); await p.reload();
      if (nom === "telephone") await p.evaluate(() => { const b = [...document.querySelectorAll("nav button, .tabs button, [data-vue]")].find(x => /Le bien|Mon projet/.test(x.textContent)); if (b) b.click(); });
      if (cap && await p.locator(".tr-lien[data-tr-ouvrir]").isVisible()) { await p.locator(".tr-lien[data-tr-ouvrir]").scrollIntoViewIfNeeded(); await p.screenshot({ path: `${cap}/${nom}-8-lien.png` }); }
      await p.evaluate(() => document.querySelector(".tr-lien[data-tr-ouvrir]").click()); await p.waitForSelector("#tr-type"); assert.strictEqual(await p.inputValue("#tr-type"), "terrain");
      assert.ok(!(await p.isVisible("#tr-piecesMin")) && !(await p.isVisible("#tr-dpe")) && !(await p.isVisible("#tr-neuf"))); assert.match(await p.textContent("label[for=tr-surfaceMin]"), /du terrain/); if (cap) await p.screenshot({ path: `${cap}/${nom}-9-terrain.png` });
      await p.fill("#tr-lieu", "51100"); await p.fill("#tr-surfaceMin", "400"); await p.click("[data-tr-form] [type=submit]"); await p.waitForSelector(".tr-b"); assert.deepStrictEqual(dernier(), { communes: ["51454"], types: ["terrain"], terrainMin: 400 });
      assert.match(await p.textContent(".tr-b"), /500 m²/); assert.strictEqual(await p.locator(".tr-b i").count(), 0); assert.strictEqual((await p.textContent("[data-tr-voir]")).trim(), "Voir le bien"); await p.click("[data-tr-voir]"); await p.waitForSelector(".tr-v");
      const D = await p.textContent("#dialog"); assert.match(D, /ne sont pas calculés/); assert.match(D, /Constructibilité.*mairie/); assert.match(D, /Certificat d'urbanisme/); assert.strictEqual(await p.locator("[data-tr-simuler], [data-tr-ia]").count(), 0, "jamais de faux rendement"); assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); if (cap) await p.screenshot({ path: `${cap}/${nom}-10-fiche-terrain.png` });
      await p.click("#dialog [data-tr-ouvrir]"); await p.selectOption("#tr-type", "appartement"); assert.ok(await p.isVisible("#tr-dpe")); await p.selectOption("#tr-dpe", "C"); await p.selectOption("#tr-type", "pro"); await p.click("[data-tr-form] [type=submit]"); await p.waitForFunction(() => /Boutique/.test(document.querySelector("#tr-res").textContent));
      assert.deepStrictEqual(dernier(), { communes: ["51454"], types: ["bureau", "local_commercial", "local_activite", "fonds_de_commerce"], surfaceMin: 400 }, "un filtre caché n'est pas envoyé"); await p.click("[data-tr-voir]"); await p.waitForSelector(".tr-v"); assert.match(await p.textContent("#dialog"), /Activité autorisée.*Passage devant le local/);
      await p.click("[data-pr-ouvrir='60000']"); await p.waitForSelector("[data-pr-form]"); assert.match(await p.inputValue("#pr-prix"), /^60\s000$/); const avant = await p.evaluate(() => localStorage.getItem("bilan-locatif-v1")), appels = envois.length; await p.click("[data-pr-form] [type=submit]"); assert.match(await p.textContent(".pr-msg"), /À vérifier : loyer/); if (cap) await p.screenshot({ path: `${cap}/${nom}-11-local-saisie.png` });
      await p.fill("#pr-loyer", "600"); await p.fill("#pr-taxeFonciere", "900,50"); await p.press("#pr-taxeFonciere", "Enter"); await p.waitForSelector("#pr-res table"); const P = await p.textContent("#pr-res"); assert.match(P, /Coût total.*micro-foncier.*SCI à l'IS.*TVA n'est pas calculée/s); assert.ok(!/NaN|undefined|null/.test(P)); await p.waitForTimeout(600); if (cap) await p.screenshot({ path: `${cap}/${nom}-12-local-resultat.png` });
      assert.ok(await p.evaluate(() => { const d = document.querySelector("#dialog"); return d.scrollWidth <= d.clientWidth && document.documentElement.scrollWidth <= innerWidth; }), "pas de débordement"); assert.strictEqual(envois.length, appels, "rien n'est envoyé"); assert.strictEqual(await p.evaluate(() => localStorage.getItem("bilan-locatif-v1")), avant, "simulation inchangée"); assert.match(P, /1 mois sans locataire/); await p.click("#dialog summary"); await p.fill("#pr-vacance", "20"); await p.click("#dialog summary"); await p.click("[data-pr-form] [type=submit]"); assert.match(await p.textContent(".pr-msg"), /mois sans locataire/); assert.ok(await p.isVisible("#pr-vacance")); await p.fill("#pr-vacance", "1"); await p.fill("#pr-loyer", "abc"); await p.click("[data-pr-form] [type=submit]"); assert.match(await p.textContent(".pr-msg"), /loyer/); assert.strictEqual(await p.locator("#pr-res table").count(), 0);
      assert.deepStrictEqual(erreurs, []); await ctx.close(); console.log("ok  terrain et local professionnel, " + nom);
    }
    for (const [nom, o] of [["ordinateur", {}], ["telephone", { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }]]) {
      const { p, erreurs, envois, ctx } = await ouvrir(true, Object.assign({ catalogue: true }, o)); await p.goto(U); await connecte(p); await p.reload();
      if (nom === "ordinateur") await p.click("header [data-tr-ouvrir]"); else { await p.evaluate(() => document.querySelector("#btn-imp").click()); await p.click("#dialog [data-tr-ouvrir]"); }
      await p.fill("#tr-lieu", "51100"); await p.selectOption("#tr-rayon", "10"); await p.fill("#tr-prixMax", "150 000"); await p.selectOption("#tr-neuf", "ancien"); await p.click("[data-tr-form] [type=submit]"); await p.waitForSelector(".tr-b");
      const e = envois.find(x => /trouver-biens/.test(x.url)).corps; assert.deepStrictEqual(e, { lon: 4.03, lat: 49.25, rayonKm: 10, neuf: "ancien", prixMax: 150000 });
      assert.strictEqual(await p.locator(".tr-b i").count(), 0, "titre échappé"); assert.match(await p.textContent("#tr-res"), /2 biens sur 3/);
      if (cap) await p.screenshot({ path: `${cap}/${nom}-5-recherche.png` });
      assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "pas de débordement");
      await p.click("[data-tr-suite]"); await p.waitForFunction(() => document.querySelectorAll(".tr-b").length === 3); assert.strictEqual(await p.locator("[data-tr-suite]").count(), 0);
      await p.click('[data-tr-voir="0"]'); await p.waitForSelector("[data-tr-simuler]"); assert.strictEqual(await p.getAttribute('#dialog a[href^="https://a.exemple"]', "rel"), "noopener noreferrer");
      if (cap) await p.screenshot({ path: `${cap}/${nom}-6-fiche.png` });
      await p.click("#dialog [data-tr-ouvrir]"); await p.waitForFunction(() => document.querySelectorAll(".tr-b").length === 3); assert.strictEqual(await p.inputValue("#tr-lieu"), "51100");
      await p.click('[data-tr-voir="0"]'); await p.click("[data-tr-ia]"); await p.waitForSelector("#ia-texte"); assert.match(await p.inputValue("#ia-texte"), /^https:\/\/a\.exemple\/1\nT2 centre/);
      await p.evaluate(() => document.querySelector("header [data-tr-ouvrir]").click()); await p.waitForSelector(".tr-b"); await p.click('[data-tr-voir="0"]'); await p.click("[data-tr-simuler]"); await p.waitForSelector("[data-rv-ok]"); await p.click("[data-rv-ok]"); await p.waitForTimeout(500);
      const s = await p.evaluate(() => { const d = JSON.parse(localStorage.getItem("bilan-locatif-v1")); return d.sims[d.cur].s; }); assert.strictEqual(s.prix, 120000); assert.strictEqual(s.copro.v, 1140); assert.strictEqual(s.annonce.url, "https://a.exemple/1");
      // Réglages de départ : sur la nouvelle simulation seulement, jamais sur une simulation déjà remplie ni sur un import classique
      const lireSims = () => p.evaluate(() => { const d = JSON.parse(localStorage.getItem("bilan-locatif-v1")); return { cur: d.cur, sims: Object.fromEntries(Object.entries(d.sims).map(([k, x]) => [k, [x.s.regime, x.s.duree, x.s.gerance.v]])) }; });
      const apres = await lireSims(); assert.deepStrictEqual(apres.sims[apres.cur], ["lmnpReel", 25, 0]); for (const k of Object.keys(apres.sims)) if (k !== apres.cur) assert.notStrictEqual(apres.sims[k][0], "lmnpReel", "autres simulations inchangées");
      await p.evaluate(() => { const d = JSON.parse(localStorage.getItem("bilan-locatif-v1")); Object.assign(d.sims[d.cur].s, { regime: "microbic", duree: 15 }); window.addEventListener("pagehide", () => localStorage.setItem("bilan-locatif-v1", JSON.stringify(d))); }); await p.reload();
      const ouvrirFiche = async () => { await p.evaluate(() => document.querySelector("header [data-tr-ouvrir]").click()); await p.fill("#tr-lieu", "51100"); await p.click("[data-tr-form] [type=submit]"); await p.click('[data-tr-voir="0"]'); await p.click("[data-tr-simuler]"); await p.waitForSelector("[data-rv-ok]"); };
      await ouvrirFiche(); if (cap) { await p.locator("[data-rv-ok]").scrollIntoViewIfNeeded(); await p.screenshot({ path: `${cap}/${nom}-7-depart.png` }); } await p.check("#dialog input[name=rv-cible][value=actuelle]"); await p.click("[data-rv-ok]"); await p.waitForTimeout(500);
      const maj = await lireSims(); assert.deepStrictEqual(maj.sims[maj.cur].slice(0, 2), ["microbic", 15], "mise à jour : réglages gardés"); assert.strictEqual(Object.keys(maj.sims).length, Object.keys(apres.sims).length);
      await p.evaluate(() => document.querySelector("#btn-imp").click()); await p.fill("#dialog .im-zone", TEXTE); await p.locator("#dialog .im-zone").blur(); await p.waitForSelector("[data-rv-ok]"); await p.click("[data-rv-ok]"); await p.waitForTimeout(500);
      const colle = await lireSims(); assert.strictEqual(colle.sims[colle.cur][0], "microbic", "import classique : réglages habituels");
      assert.deepStrictEqual(erreurs, []); await ctx.close(); console.log("ok  recherche et simulation, " + nom);
    }
  } finally { await nav.close(); srv.close(); }
})().catch(e => { console.error("ÉCHEC", e); process.exit(1); });

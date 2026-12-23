// Le portefeuille à l'écran, en mode démonstration : le vrai code du serveur, des biens inventés. node tests/portefeuille.navigateur.js ; CAPTURES=dossier enregistre les écrans.
const assert = require("assert"), fs = require("fs"), path = require("path"), http = require("http"), { chromium, devices } = require("playwright");
const racine = path.join(__dirname, ".."), cap = process.env.CAPTURES, TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".woff2": "font/woff2" };
(async () => {
  const srv = http.createServer((q, r) => { const u = q.url.split(/[?#]/)[0], f = path.join(racine, u === "/" ? "index.html" : u); if (!fs.existsSync(f)) { r.writeHead(404); return r.end(); } r.writeHead(200, { "Content-Type": TYPES[path.extname(f)] || "application/octet-stream" }); r.end(fs.readFileSync(f)); });
  await new Promise(ok => srv.listen(0, ok)); const U = `http://localhost:${srv.address().port}/`, nav = await chromium.launch();
  const parcours = async (nom, o) => {
    const ctx = await nav.newContext(o), p = await ctx.newPage(), ailleurs = [], erreurs = [], tel = nom === "telephone"; p.setDefaultTimeout(9000); p.on("pageerror", e => erreurs.push(e.stack));
    await ctx.route(u => u.origin + "/" !== U && u.protocol !== "data:", r => { ailleurs.push(r.request().url()); r.abort(); });
    const page = () => p.textContent("#es-page"), attendre = t => p.waitForFunction(t => document.querySelector("#es-page").textContent.replace(/[\u00a0\u202f]/g, " ").includes(t), t), nu = async () => (await page()).replace(/[\u00a0\u202f]/g, " ");
    const vue = async n => { assert.ok(await p.evaluate(() => { const e = document.querySelector("#es-page"); return document.documentElement.scrollWidth <= innerWidth && e.scrollWidth <= e.clientWidth; }), "débordement : " + n); if (!cap) return; const v = p.viewportSize(), h = await p.evaluate(() => document.querySelector("#es-page").scrollHeight); await p.setViewportSize({ width: v.width, height: h + 130 }); await p.waitForTimeout(350); await p.screenshot({ path: `${cap}/portefeuille-${nom}-${n}.png` }); await p.setViewportSize(v); };
    const pf = () => p.click(tel ? ".es-bas [data-page=portefeuille]" : ".es-cote [data-es-aller=portefeuille]"), fiche = async t => { await p.click(`.pf-b [data-pf-ouvrir] >> text=${t}`); await p.waitForSelector("#pf-m [data-pf-nuage] svg"); await p.waitForFunction(() => !/Lecture du prix/.test(document.querySelector("#es-page").textContent)); };
    const combien = n => p.waitForFunction(n => document.querySelectorAll(".pf-b").length === n, n);
    const envoyer = () => p.click("#dialog [data-es-fen] [type=submit]"), ferme = () => p.waitForFunction(() => document.querySelector("#modal").hidden);
    await p.goto(U + "?demo=1"); await p.click("[data-cx-demo='1']"); await p.waitForSelector("text=Bonjour Camille"); await p.waitForFunction(() => [...document.querySelectorAll("[data-pf-n]")].some(x => x.textContent === "3")); // alertes comptées sans ouvrir le portefeuille

    // Liste : alertes, filtres, cartes ; un retrait n'est jamais une vente
    await pf(); await p.waitForSelector(".pf-b"); assert.strictEqual(await p.locator(".pf-b").count(), 6); assert.match(await page(), /Biens, prix et ventes inventés/); await vue("liste");
    await p.click("[data-pf-filtre=retire]"); await combien(1); assert.ok(!/vendu\b/i.test(await page())); await p.click("[data-pf-filtre=hausse]"); await p.waitForSelector(".pf-b .hausse"); await combien(1); assert.match(await p.textContent(".pf-b"), /▲/); await p.click("[data-pf-filtre=tous]"); await combien(6);
    await fiche("studio près des facultés"); assert.match(await nu(), /rien ne permet de le dire/); await vue("retire"); await pf(); await combien(6);

    // Fiche : les cinq parties, la courbe lue au clavier, les alertes marquées comme lues
    await fiche("trois pièces avec balcon"); const T = await nu(); for (const x of ["Historique du prix", "Ventes réelles autour", "Analyse financière", "Assistant", "Alertes", "Premier prix connu", "Rien n'est connu avant", "Repère indicatif", "Ce n'est ni une estimation d'expert", "Fournisseur d'exemple"]) assert.ok(T.includes(x), x); assert.ok(!/Regroupe Immo/.test(T));
    await p.focus("[data-pf-courbe] svg"); await p.keyboard.press("ArrowRight"); assert.match(await p.textContent("[data-pf-courbe] .pf-bulle"), /189.000/); await vue("fiche");
    await p.fill("#pf-loyer", "850"); await p.click("[data-pf-loyer] button"); await attendre("Reste par mois après impôts"); await attendre("Au premier prix connu, le reste par mois"); await p.waitForFunction(() => [...document.querySelectorAll("[data-pf-n]")].every(x => x.textContent === "1"));
    await p.click("[data-pf-alertes] input[value=hausse]"); await p.waitForSelector("text=Alertes enregistrées."); assert.strictEqual(await p.isChecked("[data-pf-alertes] input[value=hausse]"), false);

    // Un changement noté à la main est signalé comme tel, et se retire
    await p.click("[data-pf-noter]"); await p.selectOption("[data-c=genre]", "agence"); assert.ok(!await p.isVisible("[data-c=prix]")); await p.fill("[data-c=site]", "Agence du Centre"); await envoyer(); await ferme(); await attendre("Agence du Centre"); assert.match(await p.textContent(".pf-ch"), /Indiqué par vous/); await p.click("[data-pf-effacer]"); await p.waitForFunction(() => !/Agence du Centre/.test(document.querySelector(".pf-ch").textContent));

    // Le temps passe : la démonstration avance d'une semaine, puis revient à la liste
    await p.click("[data-pf-temps]"); await p.waitForSelector("text=7 jours d'avance"); await pf(); await p.waitForSelector(".pf-b"); await fiche("studio près des facultés"); assert.match(await nu(), /Remise en ligne/);

    // Ajouter : un lien reconnu, le même lien une seconde fois, un lien inconnu à compléter
    await pf(); await p.waitForSelector(".pf-b"); await p.click(".es-tete [data-pf-ajouter]"); if (cap) await p.screenshot({ path: `${cap}/portefeuille-${nom}-ajout.png` }); await p.fill("#pf-lien", "https://inconnu.exemple.invalid/annonce/77?utm_source=x"); await envoyer(); await p.waitForSelector("#dialog >> text=Compléter ce bien"); if (cap) await p.screenshot({ path: `${cap}/portefeuille-${nom}-saisie.png` });
    await p.selectOption("[data-c=type]", "appartement"); await p.fill("[data-c=ville]", "Reims"); await p.fill("[data-c=prix]", "120 000"); await envoyer(); await p.waitForSelector("text=Bien ajouté à votre portefeuille."); await p.waitForSelector("#pf-h"); assert.match(await nu(), /120 000 €/); assert.match(await page(), /suivi à la main/);
    await p.click("[data-pf-noter]"); await p.fill("[data-c=prix]", "115000"); await envoyer(); await ferme(); await attendre("115 000 €");
    await p.click("[data-pf-retirer]"); await envoyer(); await p.waitForSelector(".pf-b"); assert.strictEqual(await p.locator(".pf-b").count(), 6);

    // L'assistant connaît le bien, le dit, et cite ses sources ; on peut changer de sujet
    await fiche("trois pièces avec balcon"); await p.click("[data-pf-question='1']"); await p.waitForSelector(".as-sujet >> text=trois pièces avec balcon"); await p.waitForSelector(".as-src"); const R = (await p.textContent(".as-suite")).replace(/[\u00a0\u202f]/g, " "); assert.match(R, /165 000|189 000/); assert.match(R, /DVF/); if (cap) await p.screenshot({ path: `${cap}/portefeuille-${nom}-assistant.png` });
    await p.click("[data-as-sujet]"); assert.strictEqual(await p.textContent(".as-sujet"), "");
    await p.fill("#as-texte", "Surveille ce bien : https://annonces.exemple.invalid/bien/2"); await p.click(".as-form [type=submit]"); await p.waitForSelector("#pf-lien"); assert.strictEqual(await p.inputValue("#pf-lien"), "https://annonces.exemple.invalid/bien/2"); await p.click("#dialog [data-es-annuler]");
    await p.fill("#as-texte", "Quel bien a connu la plus forte baisse ?"); await p.click(".as-form [type=submit]"); await p.waitForFunction(() => document.querySelectorAll(".as-m:not(.moi):not(.as-attend)").length === 2); assert.match(await p.locator(".as-m:not(.moi)").last().textContent(), /12,7|13|baisse/);

    // Tout est retrouvé après rechargement
    await pf(); await p.waitForSelector(".pf-b"); await p.reload(); await p.waitForSelector(".pf-b"); assert.strictEqual(await p.locator(".pf-b").count(), 6);
    assert.deepStrictEqual(ailleurs, []); assert.deepStrictEqual(erreurs, []); await ctx.close(); console.log("ok  portefeuille,", nom);
  };
  const R = await Promise.allSettled([parcours("ordinateur", { viewport: { width: 1280, height: 800 } }), parcours("telephone", Object.assign({}, devices["iPhone 13"], { defaultBrowserType: undefined })), cap ? parcours("sombre", { viewport: { width: 1280, height: 800 }, colorScheme: "dark" }) : null]);
  for (const r of R) if (r.status === "rejected") { console.error("ÉCHEC", r.reason); process.exitCode = 1; } await nav.close(); srv.close();
})();

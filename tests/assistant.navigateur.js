// L'assistant dans un vrai navigateur, avec le vrai déroulé du serveur, une base en mémoire et une IA écrite d'avance.
// SUPABASE_JS=chemin/vers/supabase.js node tests/assistant.navigateur.js ; DENO=chemin/vers/deno s'il n'est pas installé ; CAPTURES=dossier enregistre les écrans.
const assert = require("assert"), fs = require("fs"), path = require("path"), http = require("http"), { spawn } = require("child_process");
const { chromium } = require("playwright");
const { SUPABASE_JS, DENO = "deno", CAPTURES: cap } = process.env, racine = path.join(__dirname, "..");
if (!SUPABASE_JS) { console.error("SUPABASE_JS est nécessaire."); process.exit(1); }
const TEL = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true };

(async () => {
  const deno = spawn(DENO, ["run", "--allow-net", "--allow-env", "--config", "supabase/functions/assistant/deno.json", "tests/assistant-serveur.ts"], { cwd: racine, stdio: ["ignore", "pipe", "inherit"] });
  const port = await new Promise((ok, ko) => { deno.stdout.on("data", d => { const m = String(d).match(/PORT (\d+)/); if (m) ok(m[1]); }); deno.on("error", ko); deno.on("exit", c => ko(new Error("serveur arrêté : " + c))); });
  const srv = http.createServer((q, r) => { const f = path.join(racine, q.url.split(/[?#]/)[0] === "/" ? "index.html" : q.url.split(/[?#]/)[0]); if (!fs.existsSync(f)) { r.writeHead(404); return r.end(); } r.writeHead(200, { "Content-Type": f.endsWith(".js") ? "text/javascript" : "text/html; charset=utf-8" }); r.end(fs.readFileSync(f)); });
  await new Promise(ok => srv.listen(0, ok)); const U = `http://localhost:${srv.address().port}/`, nav = await chromium.launch();
  const appareil = async (monde, o = {}) => {
    const ctx = await nav.newContext(Object.assign({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2 }, o)), p = await ctx.newPage(), A = { ctx, p, mode: o.mode || "", erreurs: [], appels: [] };
    p.on("pageerror", e => A.erreurs.push(e.message));
    await ctx.route("**/config.js", r => r.fulfill({ contentType: "text/javascript", body: `window.BILAN_CONFIG={supabaseUrl:"https://projet.supabase.co",supabaseClePublique:"sb_publishable_test",importActif:false,catalogueActif:true,cloudActif:true,assistantActif:${!o.sans},fournisseurIA:"Google (Gemini)"}` }));
    await ctx.route("**/npm/@supabase/**", r => r.fulfill({ contentType: "text/javascript", headers: { "Access-Control-Allow-Origin": "*" }, body: fs.readFileSync(SUPABASE_JS) }));
    await ctx.route("https://projet.supabase.co/**", async r => {
      const q = r.request(), h = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "*" }, u = new URL(q.url());
      if (q.method() === "OPTIONS") return r.fulfill({ status: 204, headers: h });
      A.appels.push({ u: u.pathname, corps: q.postDataJSON() });
      if (A.mode === "coupe") return r.abort();
      if (u.pathname.startsWith("/rest/")) return r.fulfill({ status: 200, headers: h, contentType: "application/json", body: JSON.stringify([{ id: 1, table: u.pathname.split("/").pop() }]) });
      if (!/functions\/v1\/(assistant|trouver-biens)$/.test(u.pathname)) return r.fulfill({ status: 200, headers: h, contentType: "application/json", body: "{}" });
      const x = await fetch(`http://localhost:${port}/${u.pathname.split("/").pop()}?monde=${monde}&mode=${A.mode}`, { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer a", Origin: "https://site.fr" }, body: q.postData() });
      await r.fulfill({ status: x.status, headers: h, contentType: "application/json", body: await x.text() }).catch(() => {});
    });
    await ctx.route("https://photos.test/**", r => r.fulfill({ contentType: "image/svg+xml", body: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300"><rect width="400" height="300" fill="#8fb3c9"/><path d="M90 160 200 80l110 80v90H90z" fill="#f3efe6"/><text x="200" y="285" text-anchor="middle" font-size="20" font-family="sans-serif" fill="#123">Image d'essai</text></svg>` }));
    Object.assign(A, {
      compte: async () => { await p.evaluate(() => { const b = o => btoa(JSON.stringify(o)).replace(/=/g, ""), exp = Math.floor(Date.now() / 1000) + 3600; localStorage.setItem("sb-projet-auth-token", JSON.stringify({ access_token: b({ alg: "HS256", typ: "JWT" }) + "." + b({ sub: "u1", exp }) + ".c2ln", refresh_token: "r", token_type: "bearer", expires_in: 3600, expires_at: exp, user: { id: "u1", email: "a@exemple.fr" } })); }); await p.reload(); },
      ouvrir: async () => { await p.click(".as-bulle"); await p.waitForSelector(".as"); },
      dire: async t => { const n = await p.locator(".as-m:not(.moi)").count(); await p.fill("#as-texte", t); await p.click("[data-as-form] button"); await p.waitForSelector(".as-attend"); await p.waitForSelector(".as-attend", { state: "detached" }); assert.ok(await p.locator(".as-m:not(.moi)").count() > n); },
      photo: async n => { if (cap) await p.screenshot({ path: `${cap}/assistant-${n}.png` }); assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "débordement : " + n); },
      critere: k => p.locator(`.as-l:has([data-as-modifier="${k}"])`),
      fin: async () => { assert.deepStrictEqual(A.erreurs, []); await ctx.close(); }
    });
    await p.goto(U); if (!o.anonyme) await A.compte(); return A;
  };
  try { // parcours indépendants, chacun avec sa base : menés en même temps
    await Promise.all([
    (async () => { // Désactivé : aucune trace. Sans compte : l'e-mail d'abord, rien n'est envoyé
      const Z = await appareil("z", { sans: true, anonyme: true }); assert.strictEqual(await Z.p.locator("[data-as-ouvrir]").count(), 0); await Z.fin();
      const A = await appareil("z", { anonyme: true }); await A.p.click(".as-bulle"); await A.p.waitForSelector("#ia-mail"); assert.ok(!A.appels.some(x => /assistant/.test(x.u))); await A.fin(); console.log("ok  désactivé, puis sans compte");
    })(),
    (async () => { // Conversation complète sur ordinateur
      const A = await appareil("un"), { p } = A; await A.photo("ordi-accueil-site"); await A.ouvrir(); assert.match(await p.textContent(".as-fil"), /intelligence artificielle/); await A.photo("ordi-1");
      await p.click("[data-as-choix='Je veux acheter pour y habiter']"); await p.waitForFunction(() => /quel secteur/.test(document.querySelector(".as-fil").textContent)); assert.strictEqual(await p.inputValue("#as-parcours"), "residence");
      await p.fill("#as-texte", "Une maison à Reims ou Tinqueux, 250 k€ maximum, nous sommes quatre"); await p.press("#as-texte", "Enter"); await p.waitForSelector(".as-attend"); assert.ok(await p.isDisabled("[data-as-form] button")); await p.waitForSelector("[data-as-choix='Oui, 3 chambres']");
      assert.match(await A.critere("budget_max").textContent(), /250\s000 €/); assert.match(await A.critere("zones").textContent(), /indispensable.*Reims, Tinqueux/);
      await p.click("[data-as-choix='Oui, 3 chambres']"); await p.waitForFunction(() => /jardin/.test(document.querySelector(".as-fil").textContent)); assert.match(await p.textContent(".as-fil"), /<b>jardin<\/b>/, "le texte de l'IA n'est jamais du HTML");
      assert.match(await A.critere("pieces_min").textContent(), /à confirmer/); await A.photo("ordi-2");
      await p.click("[data-as-confirmer=pieces_min]"); await p.waitForSelector("[data-as-confirmer=pieces_min]", { state: "detached" }); assert.match(await p.textContent("[data-as-bilan]"), /L'essentiel est là\. Tout/);
      // Retour plus tard : tout est là
      await p.keyboard.press("Escape"); await p.reload(); await A.ouvrir(); assert.strictEqual(await p.locator(".as-m.moi").count(), 3); assert.match(await A.critere("zones").textContent(), /Reims/); console.log("ok  conversation, confirmation et reprise");
      // Correction à la main, y compris pendant une réponse
      await p.click("[data-as-modifier=budget_max]"); await p.fill("#as-v", "beaucoup"); await p.click("[data-as-edit] [type=submit]"); await p.waitForSelector("[data-as-edit] .msg:visible"); await A.photo("ordi-saisie"); await p.fill("#as-v", "230 000"); await p.click("[data-as-edit] [type=submit]"); await p.waitForSelector("[data-as-edit]", { state: "detached" }); assert.match(await A.critere("budget_max").textContent(), /230\s000/);
      await p.click("[data-as-modifier=budget_min]"); await p.fill("#as-v", "300000"); await A.dire("Autre chose"); assert.strictEqual(await p.inputValue("#as-v"), "300000", "saisie gardée"); await p.click("[data-as-edit] [type=submit]"); await p.waitForSelector(".as-al"); assert.match(await p.textContent(".as-al"), /dépasse le budget maximum/);
      await p.click("[data-as-modifier=budget_min]"); await p.click("[data-as-retirer=budget_min]"); await p.waitForSelector(".as-al", { state: "detached" }); console.log("ok  corrections à la main");
      await A.dire("finalement un duplex"); assert.match(await p.textContent(".as-fil .as-al"), /Non modifié.*type de bien/); assert.match(await A.critere("type_bien").textContent(), /Maison/);
      // Pannes : le message n'est pas perdu
      A.mode = "surcharge"; await A.dire("Avec un garage"); assert.match(await p.textContent(".as-m.err"), /surchargé/); assert.strictEqual(await p.locator(".as-m.moi:has-text('Avec un garage')").count(), 1, "le message refusé reste visible"); A.mode = "panne"; await p.click("[data-as-renvoi]"); await p.waitForFunction(() => /ne répond pas/.test((document.querySelector(".as-m.err") || {}).textContent)); A.mode = ""; await A.photo("ordi-panne"); await p.click("[data-as-renvoi]"); await p.waitForFunction(() => !document.querySelector(".as-m.err") && !document.querySelector(".as-attend")); assert.strictEqual(await p.locator(".as-m.moi:has-text('Avec un garage')").count(), 1);
      A.mode = "quota"; await A.dire("Et une cave"); assert.match(await p.textContent(".as-m.err"), /limite de messages/); assert.strictEqual(await p.inputValue("#as-texte"), "Et une cave"); A.mode = "coupe"; await p.click("[data-as-form] button"); await p.waitForFunction(() => /réseau/.test((document.querySelector(".as-m.err") || {}).textContent)); A.mode = ""; console.log("ok  pannes, quota et coupure");
      // Fenêtre fermée pendant la réponse
      await p.fill("#as-texte", "Une cave aussi"); await p.click("[data-as-form] button"); await p.keyboard.press("Escape"); await p.waitForTimeout(700); await A.ouvrir(); assert.strictEqual(await p.locator(".as-m.moi:has-text('Une cave aussi')").count(), 1);
      // Données : télécharger, second projet, effacer, supprimer
      await p.click(".as-resume summary"); const [d] = await Promise.all([p.waitForEvent("download"), p.click("[data-as-telecharger]")]), j = JSON.parse(fs.readFileSync(await d.path(), "utf8")); for (const t of ["projets", "messages", "criteres_historique", "echanges_ia", "biens_suivis"]) assert.strictEqual(j[t][0].table, t);
      await p.click("[data-as-effacer]"); await p.click("button:has-text('Oui, supprimer')"); await p.waitForFunction(() => !document.querySelector(".as-m.moi")); assert.match(await A.critere("zones").textContent(), /Reims/);
      await p.click("[data-as-nouveau]"); await p.waitForSelector("#as-projet"); assert.strictEqual(await p.locator(".as-l").count(), 0); await p.selectOption("#as-projet", "p1"); await p.waitForSelector("[data-as-modifier=zones].lnk"); if (!await p.locator(".as-resume details[open]").count()) await p.click(".as-resume summary");
      await p.click("[data-as-supprimer]"); await p.click("button:has-text('Oui, supprimer')"); await p.waitForFunction(() => document.querySelector(".as") && !document.querySelector(".as-l")); assert.strictEqual(await p.locator("#as-projet").count(), 0); await A.fin(); console.log("ok  données et projets");
    })(),
    (async () => { // Téléphone : conversation et résumé en deux onglets, menu
      const A = await appareil("deux", TEL), { p } = A; await A.photo("tel-accueil-site"); await p.click("#m-menu"); await p.click(".mlist [data-as-ouvrir]"); await p.waitForSelector(".as"); await A.photo("tel-1");
      await p.tap("[data-as-choix='Je veux acheter pour y habiter']"); await p.waitForFunction(() => /quel secteur/.test(document.querySelector(".as-fil").textContent)); await A.dire("Une maison à Reims ou Tinqueux, 250 k€ maximum, nous sommes quatre"); await A.photo("tel-2");
      assert.match(await p.textContent(".as-conv > .hint"), /par Google \(Gemini\)/);
      // Quota gratuit épuisé : message clair, et tout est retrouvé après avoir fermé la page
      A.mode = "epuise"; await A.dire("Avec un garage si possible"); assert.match(await p.textContent(".as-m.err"), /quota gratuit de l'IA est épuisé.*vers 9\sh/); assert.strictEqual(await p.locator("[data-as-renvoi]").count(), 0); await A.photo("tel-quota-epuise");
      A.mode = ""; await p.reload(); await A.ouvrir(); assert.strictEqual(await p.inputValue("#as-texte"), "Avec un garage si possible"); assert.strictEqual(await p.locator(".as-m.moi").count(), 2); assert.match(await A.critere("zones").textContent(), /Reims/);
      await p.tap("[data-as-form] button"); await p.waitForFunction(() => document.querySelectorAll(".as-m.moi").length === 3 && !document.querySelector(".as-attend")); assert.strictEqual(await p.evaluate(() => localStorage.getItem("bilan-locatif-assistant-message")), null);
      assert.ok(!await p.isVisible(".as-resume")); await p.tap("[data-as-onglet=resume]"); assert.ok(await p.isVisible(".as-resume")); assert.ok(!await p.isVisible(".as-conv")); await A.photo("tel-resume");
      await p.selectOption("#as-parcours", "locatif"); await p.waitForSelector("[data-as-modifier=rendement_min]"); assert.strictEqual(await p.locator("[data-as-modifier=foyer]").count(), 0); await A.fin(); console.log("ok  téléphone");
    })(),
    (async () => { // Recherche personnalisée : note, manques, élargissement sur accord, fiche, retour
      const A = await appareil("cinq"), { p } = A, envois = () => A.appels.filter(x => /trouver-biens/.test(x.u) && x.corps.projet); await A.ouvrir();
      await p.click("[data-as-onglet=biens]"); assert.match(await p.textContent(".as-biens"), /dès que le type de projet/); assert.strictEqual(await p.locator("[data-as-chercher]").count(), 0); await p.click("[data-as-onglet=conversation]");
      await A.dire("Je veux acheter pour y habiter"); await A.dire("Une maison à Reims ou Tinqueux, 250 k€ maximum, nous sommes quatre"); await A.dire("Oui, 3 chambres"); assert.strictEqual(envois().length, 0, "aucune annonce consommée sans clic"); await A.photo("biens-conversation");
      await p.click(".as-fil [data-as-chercher]"); await p.waitForSelector(".as-b"); const t = await p.textContent(".as-biens"); assert.strictEqual(await p.locator(".as-b").count(), 3); assert.match(t, /<b>sans chambres/, "le titre n'est jamais du HTML");
      assert.deepStrictEqual(await p.locator(".as-n").allTextContents(), ["100sur 1004 critèresvérifiés", "100sur 1003 critères sur 4vérifiés", "88sur 1004 critèresvérifiés"]); assert.match(t, /À vérifier : une information indispensable manque/); assert.match(t, /Nombre de chambres non précisé/); assert.match(t, /À confirmer dans votre projet.*pièces minimum/); assert.deepStrictEqual(envois()[0].corps, { projet: "p1", elargir: [] }); await A.photo("biens-ordi");
      await p.click(".as-b summary >> nth=2"); assert.match(await p.locator(".as-b").nth(2).textContent(), /2 chambres pour 3 demandées.*presque|1,5 sur 3/); await A.photo("biens-calcul");
      await p.click("[data-as-elargir=budget]"); await p.waitForFunction(() => /élargie avec votre accord/.test(document.querySelector(".as-biens").textContent)); assert.strictEqual(await p.locator(".as-b").count(), 4); assert.match(await p.textContent(".as-biens"), /Budget dépassé de 5\s%/); assert.match(await A.critere("budget_max").textContent(), /250\s000/, "projet intact"); await A.photo("biens-elargi");
      await p.locator("[data-as-voir]").nth(2).click(); await p.waitForSelector("[data-as-retour]"); const f = await p.textContent("#dialog"); assert.match(f, /sur 100 selon votre projet/); assert.match(f, /Annonce d'origine : Exemple/); assert.strictEqual(await p.locator("[data-tr-simuler]").count(), 0, "pas de rendement pour une résidence"); await A.photo("biens-fiche");
      const n = envois().length; await p.click("[data-as-retour]"); await p.waitForSelector(".as-b"); assert.strictEqual(envois().length, n, "le retour ne relance rien");
      await p.click("[data-as-modifier=chambres_min]"); await p.fill("#as-v", "2"); await p.click("[data-as-edit] [type=submit]"); await p.waitForFunction(() => /a changé depuis/.test(document.querySelector(".as-biens").textContent)); assert.strictEqual(envois().length, n);
      A.mode = "sans-cle"; await p.click(".as-biens .as-al [data-as-chercher]"); await p.waitForFunction(() => /clé/.test((document.querySelector("[data-as-bmsg]") || {}).textContent)); assert.strictEqual(await p.locator(".as-b").count(), 4, "les résultats restent en cas de panne"); A.mode = "";
      await A.fin(); console.log("ok  recherche personnalisée");
    })(),
    (async () => { // Téléphone, locatif rempli à la main sans IA : la recherche marche, et la fiche mène au simulateur
      const A = await appareil("six", Object.assign({ mode: "sans-ia" }, TEL)), { p } = A; await A.ouvrir(); await p.tap("[data-as-onglet=resume]"); await p.selectOption("#as-parcours", "locatif"); await p.waitForSelector("[data-as-modifier=rendement_min]");
      for (const [k, v] of [["zones", "Reims"], ["budget_max", "250000"], ["type_bien", "Maison"], ["rendement_min", "7"]]) { await p.tap(`[data-as-modifier=${k}]`); await p.fill("#as-v", v); await p.tap("[data-as-edit] [type=submit]"); await p.waitForSelector("[data-as-edit]", { state: "detached" }); }
      await A.photo("biens-tel-projet"); await p.tap(".as-resume [data-as-chercher]"); await p.waitForSelector(".as-b"); const t = await p.textContent(".as-biens"); assert.match(t, /hors de la note : rendement brut minimum/); assert.match(t, /DPE F : location interdite sans travaux à partir de 2028/); await A.photo("biens-tel");
      await p.locator(".as-b:has(h4:has-text('avec jardin')) [data-as-voir]").tap(); await p.waitForSelector("[data-tr-simuler]"); await A.photo("biens-tel-fiche"); await p.tap("[data-tr-simuler]"); await p.waitForFunction(() => /239\s?000/.test(document.querySelector("#dialog").textContent + [...document.querySelectorAll("#dialog input")].map(x => x.value).join(" "))); await A.fin(); console.log("ok  recherche sur téléphone et simulation");
    })(),
    (async () => { // Favoris, analyse, comparaison et avis de l'assistant
      const A = await appareil("sept"), { p } = A, envoi = f => A.appels.filter(x => x.u.endsWith(f)).pop().corps, ligne = t => p.locator(`.as-et tr:has(th:text-is("${t}")) td`).allTextContents(); await A.ouvrir(); await p.selectOption("#as-parcours", "locatif"); await p.waitForSelector("[data-as-modifier=rendement_min]");
      for (const [k, v] of [["zones", "Reims"], ["budget_max", "250000"], ["type_bien", "Maison"], ["apport", "20000"]]) { await p.click(`[data-as-modifier=${k}]`); await p.fill("#as-v", v); await p.click("[data-as-edit] [type=submit]"); await p.waitForSelector("[data-as-edit]", { state: "detached" }); }
      await p.click(".as-resume [data-as-chercher]"); await p.waitForSelector(".as-b"); const carte = t => p.locator(`.as-b:has(h4:has-text("${t}"))`);
      const ordre = () => p.locator(".as-b h4").allTextContents().then(L => L.map(x => (x.match(/jardin|sans|rénover/) || [])[0]));
      assert.match(await p.textContent(".as-biens"), /3 biens ont la même note de 100 : elle compare 3 critères/); assert.deepStrictEqual(await ordre(), ["sans", "jardin", "rénover"], "à note égale, le bien aux points faibles passe après"); await A.photo("tri-note");
      await p.selectOption("#as-tri", "m2"); assert.deepStrictEqual(await ordre(), ["rénover", "sans", "jardin"]); await p.selectOption("#as-tri", "loyer"); assert.strictEqual(await p.locator("text=/Se paie seul à partir de.*de loyer par mois.*€ \\/ m²/").count(), 3); assert.strictEqual((await ordre()).pop(), "rénover", "les travaux pèsent dans le loyer nécessaire"); assert.deepStrictEqual([...new Set(await p.locator(".as-n b").allTextContents())], ["100"], "note inchangée"); await A.photo("tri-loyer"); await p.selectOption("#as-tri", "note");
      await carte("à rénover").locator("[data-as-ecarter]").click(); await p.waitForSelector("[data-as-reprendre]"); assert.strictEqual(await p.locator(".as-b").count(), 2); await A.photo("suivi-ecarte");
      await p.click(".as-resume [data-as-chercher]"); await p.waitForSelector("[data-as-reafficher]"); assert.match(await p.textContent(".as-biens"), /1 bien masqué, que vous avez écarté/); await p.click("[data-as-reafficher]"); await p.waitForFunction(() => document.querySelectorAll(".as-b").length === 3);
      await carte("avec jardin").locator("[data-as-garder]").click(); await p.waitForFunction(() => /Favoris \(1\)/.test(document.querySelector(".as-sous").textContent)); await carte("à rénover").locator("[data-as-garder]").click(); await p.waitForFunction(() => /Favoris \(2\)/.test(document.querySelector(".as-sous").textContent));
      // Retour plus tard : favoris, note personnelle
      await p.reload(); await A.ouvrir(); await p.click("[data-as-onglet=biens]"); await p.click("[data-as-sous=favoris]"); await p.waitForSelector(".as-note"); assert.strictEqual(await p.locator(".as-b").count(), 2); const n = carte("avec jardin").locator(".as-note"); await n.locator("textarea").fill("Visite <b>lundi</b>"); await n.locator("button").click(); await p.waitForSelector("text=Note enregistrée"); await A.photo("favoris");
      // Analyse : sans loyer, aucun rendement ; avec un loyer, les chiffres du simulateur
      await carte("avec jardin").locator("[data-as-etudier]").click(); await p.waitForSelector(".as-et"); assert.match(await p.textContent(".as-biens"), /Il se paie seul à partir de [\d\s]+€ de loyer/); assert.deepStrictEqual(await ligne("Rendement brut"), []); assert.match((await ligne("Apport"))[0], /20\s000/);
      await p.fill("[data-as-loyer]", "abc"); await p.press("[data-as-loyer]", "Tab"); await p.waitForFunction(() => /ne convient pas/.test(document.querySelector("[data-as-bmsg]").textContent)); await p.fill("[data-as-loyer]", "950"); await p.press("[data-as-loyer]", "Tab"); await p.waitForFunction(() => /Vous complétez/.test(document.querySelector(".as-biens").textContent)); assert.strictEqual((await ligne("Rendement brut")).length, 1); await A.photo("analyse");
      await p.click("[data-as-demander='Est-ce une bonne affaire ?']"); await p.waitForFunction(() => /J'ai retiré une partie/.test(document.querySelector(".as-fil").textContent)); const t = await p.textContent(".as-fil"), m = envoi("/assistant"); assert.match(t, /239 000 € reste dans votre budget/); assert.ok(!/3 100/.test(t), "prix inventé retiré"); assert.match(await p.textContent(".as-sujet"), /Maison à Reims, 239\s000/); await A.photo("avis");
      assert.strictEqual(m.biens.length, 1); assert.strictEqual(m.biens[0].chiffres.loyer, 950); assert.ok(m.biens[0].chiffres.cashflow < 0); assert.ok(!/Description inventée|photos|https/.test(JSON.stringify(m)), "ni texte de l'annonce, ni photo");
      // Comparaison
      await p.click("[data-as-onglet=biens]"); await p.selectOption("#as-comparer", { index: 1 }); await p.waitForFunction(() => document.querySelectorAll(".as-et thead th").length === 2); assert.strictEqual((await ligne("Coût total")).length, 2); await A.photo("comparaison"); await p.click("[data-as-demander='Lequel me conseillez-vous ?']"); await p.waitForFunction(() => /moins de travaux/.test(document.querySelector(".as-fil").textContent)); assert.strictEqual(envoi("/assistant").biens.length, 2);
      await p.click("[data-as-sujet]"); assert.strictEqual(await p.textContent(".as-sujet"), ""); await A.dire("Merci"); assert.deepStrictEqual(envoi("/assistant").biens, []);
      // Le loyer saisi et la note sont retrouvés après rechargement ; retirer des favoris
      await p.reload(); await A.ouvrir(); await p.click("[data-as-onglet=biens]"); await p.click("[data-as-sous=favoris]"); await p.waitForSelector(".as-note"); assert.strictEqual(await carte("avec jardin").locator("textarea").inputValue(), "Visite <b>lundi</b>"); await carte("avec jardin").locator("[data-as-etudier]").click(); await p.waitForSelector(".as-et"); assert.strictEqual(await p.inputValue("[data-as-loyer]"), "950"); await p.click("[data-as-fermer-etude]");
      await carte("à rénover").locator("[data-as-garder]").click(); await p.waitForFunction(() => document.querySelectorAll(".as-note").length === 1); await A.fin(); console.log("ok  favoris, analyse et comparaison");
    })(),
    (async () => { // Téléphone, résidence, sans IA : analyse sans loyer ni rendement, sans bouton d'avis
      const A = await appareil("huit", Object.assign({ mode: "sans-ia" }, TEL)), { p } = A; await A.ouvrir(); await p.tap("[data-as-onglet=resume]"); await p.selectOption("#as-parcours", "residence"); await p.waitForSelector("[data-as-modifier=foyer]");
      for (const [k, v] of [["zones", "Reims"], ["budget_max", "250000"], ["type_bien", "Maison"]]) { await p.tap(`[data-as-modifier=${k}]`); await p.fill("#as-v", v); await p.tap("[data-as-edit] [type=submit]"); await p.waitForSelector("[data-as-edit]", { state: "detached" }); }
      await p.tap(".as-resume [data-as-chercher]"); await p.waitForSelector(".as-b"); await A.photo("tel-cartes"); await p.locator("[data-as-etudier]").first().tap(); await p.waitForSelector(".as-et"); const t = await p.textContent(".as-biens"); assert.match(t, /par mois pendant 25 ans/); assert.ok(!/Rendement|Loyer/.test(t)); assert.strictEqual(await p.locator("[data-as-demander]").count(), 0);
      await p.selectOption("#as-comparer", { index: 1 }); await p.waitForFunction(() => document.querySelectorAll(".as-et thead th").length === 2); assert.ok(await p.evaluate(() => { const z = document.querySelector(".as-biens"); return z.scrollWidth <= z.clientWidth; }), "débordement du tableau"); await A.photo("tel-comparaison"); await A.fin(); console.log("ok  analyse sur téléphone, résidence");
    })(),
    (async () => { // Clé de l'IA absente : le résumé se remplit à la main. Compte hors test : refus clair. Thème sombre
      const A = await appareil("trois", Object.assign({ mode: "sans-ia", colorScheme: "dark" }, TEL)), { p } = A; await A.ouvrir(); assert.strictEqual(await p.locator("#as-texte").count(), 0); await A.photo("tel-sans-ia"); await p.tap("[data-as-main]"); await p.selectOption("#as-parcours", "locatif"); await p.tap("[data-as-modifier=rendement_min]"); await p.fill("#as-v", "7,5"); await A.photo("tel-saisie"); await p.tap("[data-as-edit] [type=submit]"); await p.waitForSelector("[data-as-edit]", { state: "detached" }); assert.match(await A.critere("rendement_min").textContent(), /7,5 %/); await A.fin();
      const X = await appareil("quatre", { mode: "refuse" }); await X.p.click(".as-bulle"); await X.p.waitForFunction(() => /phase de test/.test(document.querySelector("#dialog").textContent)); await X.fin(); console.log("ok  sans IA, et compte hors test");
    })(),
    ]);
  } finally { await nav.close(); srv.close(); deno.removeAllListeners("exit"); deno.kill(); }
})().catch(e => { console.error(e); process.exit(1); });

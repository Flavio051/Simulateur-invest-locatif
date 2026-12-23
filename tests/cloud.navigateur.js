// Sauvegarde en ligne sur plusieurs appareils simulés, avec une vraie base : voir « Tests » dans docs/DEPLOIEMENT.md
// POSTGREST=http://localhost:3999 SECRET=… (jwt-secret de PostgREST) node tests/cloud.navigateur.js ; CAPTURES=dossier enregistre les écrans.
const assert = require("assert"), fs = require("fs"), path = require("path"), http = require("http"), { createHmac } = require("crypto");
const { chromium } = require("playwright");
const { POSTGREST, SECRET, CAPTURES: cap } = process.env, racine = path.join(__dirname, "..");
if (!POSTGREST || !SECRET) { console.error("POSTGREST et SECRET sont nécessaires."); process.exit(1); }
const U1 = "00000000-0000-0000-0000-000000000001", U2 = "00000000-0000-0000-0000-000000000002", b64 = o => Buffer.from(JSON.stringify(o)).toString("base64url");
const jeton = (sub, role = "authenticated") => { const t = b64({ alg: "HS256", typ: "JWT" }) + "." + b64({ sub, role, exp: Math.floor(Date.now() / 1000) + 3600 }); return t + "." + createHmac("sha256", SECRET).update(t).digest("base64url"); };
const base = async (user, q = "", o = {}) => { const r = await fetch(`${POSTGREST}/sauvegardes${q}`, Object.assign({ headers: { Authorization: "Bearer " + jeton(user), "Content-Type": "application/json" } }, o)); assert.ok(r.ok, r.status + ""); const t = await r.text(); return t ? JSON.parse(t) : null; };
const BIEN = { id: "r1", titre: "T2 <i>centre</i>", type: "appartement", prix: 120000, surface: 40, pieces: 2, ville: "Reims", dpe: "D", description: "Calme.", texte: "T2", photos: [], liens: [], retire: false };
const ecrire = async (table, corps) => { const r = await fetch(`${POSTGREST}/${table}`, { method: "POST", headers: { Authorization: "Bearer " + jeton(U2, "service_role"), "Content-Type": "application/json", Prefer: "return=representation" }, body: JSON.stringify(corps) }); assert.ok(r.ok); return (await r.json())[0]; };
const formule = async (id, jours) => { const r = await fetch(`${POSTGREST}/abonnements`, { method: "POST", headers: { Authorization: "Bearer " + jeton(U2, "service_role"), "Content-Type": "application/json", Prefer: "resolution=merge-duplicates" }, body: JSON.stringify({ user_id: U1, formule: id, fin: new Date(Date.now() + jours * 864e5).toISOString() }) }); assert.ok(r.ok, await r.text()); };
const rpc = async (nom, corps) => { const r = await fetch(`${POSTGREST}/rpc/${nom}`, { method: "POST", headers: { Authorization: "Bearer " + jeton(U2, "service_role"), "Content-Type": "application/json" }, body: JSON.stringify(corps) }); assert.ok(r.ok, await r.text()); };
const TEL = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true };

// La page servie donne en plus aux tests l'accès aux fonctions internes du simulateur
const source = fs.readFileSync(path.join(racine, "index.html"), "utf8"), page = source.replace("window.BilanLocatif = {", "window.T = { get S() { return S; }, get db() { return db; }, get PR() { return PR; }, save, saveProfils, profilPropre, newSim, switchTo, openSims };\nwindow.BilanLocatif = {");
assert.notStrictEqual(page, source);

(async () => {
  const srv = http.createServer((q, r) => { const f = path.join(racine, q.url.split(/[?#]/)[0] === "/" ? "index.html" : q.url.split(/[?#]/)[0]); if (!fs.existsSync(f)) { r.writeHead(404); return r.end(); } r.writeHead(200, { "Content-Type": f.endsWith(".js") ? "text/javascript" : "text/html; charset=utf-8" }); r.end(f.endsWith("index.html") ? page : fs.readFileSync(f)); });
  await new Promise(ok => srv.listen(0, ok)); const U = `http://localhost:${srv.address().port}/`, nav = await chromium.launch();
  // Un appareil : son propre navigateur, relié à la vraie base par la vraie bibliothèque
  const appareil = async (user, o = {}) => {
    const ctx = await nav.newContext(Object.assign({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2 }, o)), p = await ctx.newPage(), A = { ctx, p, erreurs: [], appels: [], coupe: false, avant: null };
    p.on("pageerror", e => A.erreurs.push(e.message));
    await ctx.route("**/config.js", r => r.fulfill({ contentType: "text/javascript", body: `window.BILAN_CONFIG={supabaseUrl:"https://projet.supabase.co",supabaseClePublique:"sb_publishable_test",importActif:false,catalogueActif:true,cloudActif:${!o.sans},compteActif:true,clePersoActif:true,alertesActif:${!!o.alertes}}` }));
    await ctx.route("https://geo.api.gouv.fr/**", r => r.abort());
    await ctx.route("https://projet.supabase.co/**", async r => {
      const q = r.request(), h = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "*", "Access-Control-Allow-Methods": "*" }, u = new URL(q.url());
      if (A.coupe) return r.abort(); if (q.method() === "OPTIONS") return r.fulfill({ status: 204, headers: h });
      A.appels.push({ m: q.method(), u: u.pathname + u.search, corps: q.postData() });
      if (/trouver-biens/.test(u.pathname)) return r.fulfill({ status: 200, headers: h, contentType: "application/json", body: JSON.stringify({ bien: BIEN }) });
      if (/cle-ia/.test(u.pathname)) { // la vraie base, seul l'essai chez le fournisseur est simulé
        const d = q.postDataJSON(), dire = (status, corps) => r.fulfill({ status, headers: h, contentType: "application/json", body: JSON.stringify(corps) }); A.cles = (A.cles || []).concat(d);
        if (d.action === "poser" && /mauvaise/.test(d.cle)) return dire(422, { erreur: { code: "refusee", message: "Le fournisseur refuse cette clé." } });
        await rpc(d.action === "poser" ? "poser_cle_ia" : "retirer_cle_ia", d.action === "poser" ? { p_user: U1, p_fournisseur: d.fournisseur, p_cle: d.cle } : { p_user: U1 }); return dire(200, { ok: true });
      }
      if (!u.pathname.startsWith("/rest/v1")) return r.fulfill({ status: 200, headers: h, contentType: "application/json", body: "{}" });
      if (A.avant && await A.avant(q.method())) A.avant = null;
      const H = Object.fromEntries(["authorization", "content-type", "accept", "prefer"].filter(k => q.headers()[k]).map(k => [k, q.headers()[k]]));
      const x = await fetch(POSTGREST + u.pathname.slice(8) + u.search, { method: q.method(), headers: H, body: q.postData() || undefined });
      await r.fulfill({ status: x.status, headers: h, contentType: "application/json", body: await x.text() }).catch(() => {});
    });
    Object.assign(A, {
      compte: async id => { await p.evaluate(([t, id]) => localStorage.setItem("sb-projet-auth-token", JSON.stringify({ access_token: t, refresh_token: "r", token_type: "bearer", expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, user: { id, email: "compte" + id.slice(-1) + "@exemple.fr" } })), [jeton(id), id]); await p.reload(); },
      ecran: async () => { await p.evaluate(() => { BilanCompte.avecCompte("cloud"); }); await p.waitForSelector("#dialog .cl-d"); },
      fermer: () => p.keyboard.press("Escape"),
      activer: async profils => { await A.ecran(); if (profils) await p.check("#cl-profils"); await p.click("[data-cl-active]"); await p.waitForSelector("[data-cl-sync]"); await A.fermer(); },
      sync: () => p.evaluate(() => BilanCloud.synchroniser()),
      etat: () => p.evaluate(() => JSON.parse(localStorage.getItem("bilan-locatif-cloud"))),
      sims: () => p.evaluate(() => Object.fromEntries(Object.values(BilanLocatif.donnees.lire().sims).map(x => [x.s.name, x.s.prix]))),
      profils: () => p.evaluate(() => Object.values(BilanLocatif.donnees.lire().profils).map(x => x.nom).sort()),
      ouvrir: nom => p.evaluate(n => T.switchTo(Object.keys(T.db.sims).find(k => T.db.sims[k].s.name === n)), nom),
      modifier: (prix, nom) => p.evaluate(([v, n]) => { T.S.prix = v; if (n) T.S.name = n; T.save(); }, [prix, nom]),
      nouvelle: (nom, prix) => p.evaluate(([n, v]) => { T.newSim(); T.S.name = n; T.S.prix = v; T.save(); }, [nom, prix]),
      supprimer: async nom => { const id = await p.evaluate(n => { T.openSims(); return Object.keys(T.db.sims).find(k => T.db.sims[k].s.name === n); }, nom); await p.click(`[data-del="${id}"]`); await p.click(`[data-delok="${id}"]`); await A.fermer(); },
      fin: async () => { assert.deepStrictEqual(A.erreurs, []); await ctx.close(); }
    });
    await p.goto(U); if (user) await A.compte(user); return A;
  };
  const vide = () => Promise.all([U1, U2].map(u => base(u, "?genre=neq.x", { method: "DELETE" })));
  const ecrits = A => A.appels.filter(x => /sauvegardes/.test(x.u) && x.m !== "GET");
  try {
    await vide(); await formule("premium", 30);
    { // Désactivée, ou pas encore activée : rien ne part
      const Z = await appareil(U1, { sans: true }); await Z.p.evaluate(() => T.openSims()); assert.strictEqual(await Z.p.locator("[data-cl-ouvrir]").count(), 0); await Z.fin();
      const A = await appareil(U1); await A.nouvelle("Lyon", 150000); await A.p.waitForTimeout(3600); assert.deepStrictEqual(A.appels, []); await A.fin(); console.log("ok  rien n'est envoyé avant l'activation");
    }
    { // Sans compte : la fenêtre de connexion, et le lien reçu ramène ici
      const A = await appareil(null, TEL); await A.p.evaluate(() => T.openSims()); await A.p.click("[data-cl-ouvrir]"); await A.p.click("[data-cx-mode=lien]"); await A.p.fill("#cx-mail", "a@exemple.fr"); await A.p.click("#dialog [data-cx-form] [type=submit]"); await A.p.waitForFunction(() => /Lien envoyé/.test(document.querySelector("#dialog .cx-msg").textContent));
      await A.p.goto(U + "?r#error=access_denied&error_description=expire"); await A.p.waitForFunction(() => /Sauvegarde en ligne/.test(document.querySelector("#dialog").textContent)); await A.fin(); console.log("ok  connexion, puis retour sur la sauvegarde");
    }
    const A = await appareil(U1), B = await appareil(U1, TEL);
    { // Premier envoi, puis réception sur le téléphone
      await A.nouvelle("Lyon", 150000); await A.activer(); let L = await base(U1); assert.deepStrictEqual(L.map(x => x.contenu.s.name), ["Lyon"], "l'exemple d'accueil n'est pas envoyé"); assert.ok(L.every(x => x.genre === "simulation"));
      await B.activer(); assert.deepStrictEqual(await B.sims(), { Lyon: 150000 }, "l'exemple du téléphone est remplacé"); assert.strictEqual(await B.p.evaluate(() => T.S.name), "Lyon");
      const n = ecrits(A).length + ecrits(B).length; await A.sync(); await B.sync(); await A.p.reload(); await A.sync(); await B.ouvrir("Lyon"); await B.sync(); assert.strictEqual(ecrits(A).length + ecrits(B).length, n, "rien à renvoyer sans changement"); console.log("ok  envoi, puis réception sur un autre appareil");
    }
    { // Modification : envoyée toute seule, reçue de l'autre côté
      await B.modifier(140000); for (let i = 0; i < 40 && (await base(U1))[0].version < 2; i++) await B.p.waitForTimeout(200);
      assert.strictEqual((await base(U1))[0].contenu.s.prix, 140000); await A.sync(); assert.strictEqual((await A.sims()).Lyon, 140000); console.log("ok  modification envoyée seule");
    }
    { // Même simulation changée des deux côtés, dont un hors ligne
      await A.ouvrir("Lyon"); B.coupe = true; await B.modifier(111000); await B.sync(); await B.ecran(); assert.match(await B.p.textContent("[data-cl-etat]"), /pas de connexion/); if (cap) await B.p.screenshot({ path: `${cap}/cloud-tel-hors-ligne.png` }); await B.fermer();
      await A.modifier(222000); await A.sync(); B.coupe = false; await B.sync(); await A.sync(); const attendu = { Lyon: 222000, "Lyon (version de cet appareil)": 111000 };
      assert.deepStrictEqual(await B.sims(), attendu); const a = await A.sims(); for (const k in attendu) assert.strictEqual(a[k], attendu[k]); console.log("ok  changée des deux côtés : les deux versions gardées");
    }
    { // Les deux envoient au même moment : la base refuse le second, qui relit
      await A.ouvrir("Lyon"); await A.modifier(1000); A.avant = async m => { if (m !== "PATCH") return false; const [x] = (await base(U1)).filter(x => x.contenu && x.contenu.s.name === "Lyon"); x.contenu.s.prix = 2000; await base(U1, `?id=eq.${x.id}`, { method: "PATCH", body: JSON.stringify({ contenu: x.contenu }) }); return true; };
      await A.sync(); const a = await A.sims(); assert.strictEqual(a.Lyon, 2000); assert.ok(Object.values(a).includes(1000)); assert.strictEqual(A.avant, null); await B.sync(); console.log("ok  envois simultanés : rien n'est écrasé");
    }
    { // Saisie pendant une réception
      await B.ouvrir("Lyon"); await B.modifier(3000); await B.sync(); await A.nouvelle("Saisie", 10); A.avant = async m => { if (m !== "GET") return false; await A.p.evaluate(() => { T.S.prix = 77; }); return true; }; await A.p.evaluate(() => { T.save(); }); await A.sync();
      const a = await A.sims(); assert.strictEqual(a.Saisie, 77); assert.strictEqual(a.Lyon, 3000); await A.sync(); console.log("ok  saisie en cours conservée");
    }
    { // Suppressions
      await B.sync(); await A.supprimer("Saisie"); await A.sync(); await B.sync(); assert.ok(!("Saisie" in await B.sims())); const x = (await base(U1)).filter(x => x.supprime); assert.strictEqual(x.length, 1); assert.strictEqual(x[0].contenu, null, "contenu effacé en ligne");
      await A.supprimer("Lyon"); await B.ouvrir("Lyon"); await B.modifier(4000); await B.sync(); await A.sync(); assert.strictEqual((await A.sims()).Lyon, 4000, "supprimée ici, modifiée ailleurs : gardée");
      await A.p.evaluate(() => { const k = "bilan-locatif-v1", d = JSON.parse(localStorage.getItem(k)); d.sims = {}; localStorage.setItem(k, JSON.stringify(d)); }); await A.p.reload(); await A.sync(); assert.strictEqual((await A.sims()).Lyon, 4000, "mémoire du navigateur vidée : tout revient"); assert.ok((await base(U1)).filter(x => !x.supprime).length >= 2); console.log("ok  suppressions");
    }
    { // Profils emprunteurs : seulement si la case est cochée, et retirés en ligne si on la décoche
      await A.p.evaluate(() => { T.PR.list = { pa: T.profilPropre({ nom: "Marie" }) }; T.PR.dernier = "pa"; T.saveProfils(); }); await A.sync(); assert.strictEqual((await base(U1, "?genre=eq.profil_emprunteur")).length, 0);
      await A.ecran(); await A.p.check("#cl-profils"); await A.sync(); await A.sync(); assert.strictEqual((await base(U1, "?genre=eq.profil_emprunteur")).length, 1); assert.deepStrictEqual(await B.profils(), []); await B.sync(); assert.deepStrictEqual(await B.profils(), []);
      await B.ecran(); await B.p.check("#cl-profils"); await B.sync(); await B.sync(); assert.deepStrictEqual(await B.profils(), ["Marie"]); await B.fermer();
      await A.p.uncheck("#cl-profils"); await A.p.waitForFunction(() => /ne sont plus en ligne/.test(document.querySelector(".ia-msg").textContent)); assert.strictEqual((await base(U1, "?genre=eq.profil_emprunteur")).length, 0); await B.sync(); assert.strictEqual((await base(U1, "?genre=eq.profil_emprunteur")).length, 0, "l'autre appareil ne les renvoie pas"); assert.deepStrictEqual(await B.profils(), ["Marie"]); assert.strictEqual((await B.etat()).profils, false); await A.fermer(); console.log("ok  profils emprunteurs au choix");
    }
    { // Écrans, téléchargement
      for (const [n, X] of [["ordi", A], ["tel", B]]) {
        await X.p.evaluate(() => T.openSims()); assert.match(await X.p.textContent("[data-cl-etat]"), /À jour/); if (cap) await X.p.screenshot({ path: `${cap}/cloud-${n}-sims.png` });
        await X.p.click("[data-cl-ouvrir]"); await X.p.click(".cl-d summary"); await X.p.waitForSelector("#cl-liste .r"); assert.match(await X.p.textContent("#cl-liste"), /Lyon/); if (cap) await X.p.screenshot({ path: `${cap}/cloud-${n}-compte.png` });
        assert.ok(await X.p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "pas de débordement");
      }
      const [d] = await Promise.all([A.p.waitForEvent("download"), A.p.click("[data-cl-telecharger]")]), j = JSON.parse(fs.readFileSync(await d.path(), "utf8")); assert.ok(j.sims.some(s => s.name === "Lyon")); await A.fermer(); await B.fermer(); console.log("ok  écrans et téléchargement");
    }
    { // Mon compte : formule, consommation et toutes les données. L'abonnement est terminé : rien n'est perdu
      await formule("premium", -1);
      for (const [n, X] of [["ordi", A], ["tel", B]]) {
        await X.p.evaluate(() => T.openSims()); await X.p.click("[data-cl-ouvrir]"); await X.p.click("[data-cp-ouvrir]"); await X.p.waitForSelector("#cp-formule .list"); assert.match(await X.p.textContent("#cp-formule"), /Formule Gratuit.*Simulations sauvegardées en ligne3 sur 3/s);
        await X.p.click(".cp-d summary"); if (cap) await X.p.screenshot({ path: `${cap}/compte-${n}.png` }); assert.ok(await X.p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      }
      const [d] = await Promise.all([A.p.waitForEvent("download"), A.p.click("[data-cp-tout]")]), j = JSON.parse(fs.readFileSync(await d.path(), "utf8")); assert.strictEqual(j.sauvegardes.filter(x => x.contenu).length, 3); assert.deepStrictEqual(j.messages, []); assert.ok(!JSON.stringify(j).includes(U2)); await A.fermer(); await B.fermer();
      await A.nouvelle("De trop", 5); await A.sync(); await A.ecran(); assert.match(await A.p.textContent("[data-cl-etat]"), /limite de ta formule/); await A.fermer(); assert.strictEqual((await A.sims())["De trop"], 5); await A.supprimer("De trop"); await A.sync(); console.log("ok  mon compte, et limite de la formule");
    }
    { // Clé d'IA personnelle : seulement en Pro ; refusée, posée, puis retirée. Elle n'est ni affichée, ni gardée sur l'appareil, ni dans l'export
      const CLE = "sk-proj-" + "x".repeat(24) + "9876", mon = async X => { await X.p.evaluate(() => { BilanCompte.avecCompte("compte"); }); await X.p.waitForSelector("#cp-formule .list"); };
      await mon(A); assert.strictEqual(await A.p.locator("#cp-cle").count(), 0, "pas en Gratuit"); await A.fermer(); await formule("pro", 30);
      for (const [n, X] of [["ordi", A], ["tel", B]]) {
        await mon(X); await X.p.click("#cp-cle summary"); await X.p.selectOption("#cp-four", "openai"); assert.match(await X.p.getAttribute("#cp-lien", "href"), /openai/);
        await X.p.fill("#cp-val", "sk-mauvaise-cle"); if (cap) await X.p.screenshot({ path: `${cap}/cle-${n}.png` }); await X.p.click("#cp-cle-f [type=submit]"); await X.p.waitForSelector("#dialog .ia-msg.err"); assert.match(await X.p.textContent("#dialog .ia-msg"), /refuse cette clé/);
        await X.p.fill("#cp-val", CLE); await X.p.click("#cp-cle-f [type=submit]"); await X.p.waitForSelector("[data-cp-cle-retirer]"); assert.match(await X.p.textContent("#cp-cle"), /OpenAI.*9876/s); if (cap) await X.p.screenshot({ path: `${cap}/cle-posee-${n}.png` });
        assert.ok(await X.p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
        const [d] = await Promise.all([X.p.waitForEvent("download"), X.p.click("[data-cp-tout]")]), t = fs.readFileSync(await d.path(), "utf8"); assert.strictEqual(JSON.parse(t).cle_ia.fin, "9876");
        assert.ok(!(t + await X.p.content() + await X.p.evaluate(() => JSON.stringify(localStorage))).includes(CLE), "clé jamais gardée ici");
        await X.p.click("[data-cp-cle-retirer]"); await X.p.waitForSelector("#cp-cle-f", { state: "attached" }); await X.fermer();
      }
      await formule("premium", -1); console.log("ok  clé d'IA personnelle");
    }
    { // Autre compte sur le même appareil : rien n'est envoyé ni mélangé sans nouvelle activation
      const n = (await base(U1)).length; await B.compte(U2); await B.sync(); assert.strictEqual((await base(U2)).length, 0); await B.ecran(); assert.strictEqual(await B.p.locator("[data-cl-active]").count(), 1); if (cap) await B.p.screenshot({ path: `${cap}/cloud-tel-activation.png` }); assert.strictEqual((await base(U1)).length, n); await B.fermer(); await B.compte(U1); await B.sync(); console.log("ok  changement de compte");
    }
    { // Tout effacer en ligne : les appareils gardent tout, et ne renvoient rien
      const a = await A.sims(), b = await B.sims(); await A.ecran(); await A.p.click(".cl-d summary"); await A.p.click("[data-cl-effacer]"); await A.p.click("#dialog .btn.danger:has-text('Oui')"); await A.p.waitForFunction(() => /sont effacées/.test(document.querySelector(".ia-msg").textContent)); await A.fermer();
      await A.sync(); await B.sync(); assert.strictEqual((await base(U1)).length, 0); assert.deepStrictEqual(await A.sims(), a); assert.deepStrictEqual(await B.sims(), b); assert.strictEqual((await B.etat()).actif, false); console.log("ok  tout effacer en ligne");
    }
    { // Alertes : création, réglages, biens trouvés ; dans la fenêtre et dans l'espace projet
      await formule("premium", 30); const c = v => ({ valeur: v, importance: "important", origine: "saisi", date: "" }), P = await ecrire("projets", { user_id: U1, parcours: "locatif", criteres: { zones: c("Reims <b>"), type_bien: c("appartement") } });
      const X = await appareil(U1, { ...TEL, alertes: true }), zone = "[data-espace-alertes]";
      await X.p.evaluate(id => { const s = document.createElement("section"); s.dataset.espaceAlertes = ""; s.dataset.projet = id; document.body.prepend(s); dispatchEvent(new CustomEvent("bilan-espace", { detail: { projet: id } })); }, P.id);
      await X.p.click(`${zone} [data-al-creer]`); await X.p.waitForSelector(`${zone} [data-al-note]`); assert.match(await X.p.textContent(zone), /n'a pas encore eu lieu.*Aucun nouveau bien/s);
      const lire = () => X.p.evaluate(async () => (await (await BilanCompte.charger()).from("alertes").select("*")).data), [A1] = await lire(); await ecrire("correspondances", [{ alerte_id: A1.id, user_id: U1, ref: "r1", note: 92 }, { alerte_id: A1.id, user_id: U1, ref: "r2", note: 81 }]);
      await X.p.evaluate(() => { dispatchEvent(new CustomEvent("bilan-espace")); }); await X.p.waitForFunction(z => /2 nouveaux biens/.test(document.querySelector(z).textContent), zone); await X.p.click(`${zone} [data-al-ouvrir]`); await X.p.waitForSelector("#dialog [data-al-voir=r1]");
      assert.match(await X.p.textContent("#dialog"), /appartement, Reims <b>/); assert.ok(await X.p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); if (cap) await X.p.screenshot({ path: `${cap}/alertes-tel.png` });
      await X.p.selectOption("#dialog [data-al-note]", "90"); await X.p.waitForTimeout(400); assert.strictEqual((await lire())[0].note_min, 90); await X.p.click("#dialog [data-al-voir=r1]"); await X.p.waitForSelector("[data-tr-simuler]"); assert.match(await X.p.textContent("#dialog"), /T2 <i>centre/); await X.p.click("#dialog [data-al-ouvrir]"); await X.p.waitForSelector("#dialog [data-al-voir=r1]"); assert.strictEqual((await X.p.textContent("#dialog")).match(/Nouveau ·/g).length, 1);
      await X.p.click("#dialog [data-al-pause]"); await X.p.waitForFunction(() => /En pause/.test(document.querySelector("#dialog").textContent)); await X.p.click("#dialog [data-al-suppr]"); assert.strictEqual((await lire()).length, 1, "demande confirmation"); await X.p.click("#dialog [data-al-suppr]"); await X.p.waitForSelector("#dialog [data-al-creer]"); assert.deepStrictEqual(await lire(), []);
      await formule("premium", -1); await X.p.click("#dialog [data-al-creer]"); await X.p.waitForFunction(() => /limite d'alertes/.test(document.querySelector("#dialog").textContent)); await X.fin();
      await A.p.evaluate(() => BilanCompte.avecCompte("compte")); await A.p.waitForSelector("#cp-formule .list"); assert.strictEqual(await A.p.locator("[data-al-ouvrir]").count(), 0, "éteint : rien d'affiché"); await A.fermer(); console.log("ok  alertes");
    }
    { // Suppression du compte
      const C = await appareil(U2); await C.nouvelle("Metz", 9); await C.activer(); assert.strictEqual((await base(U2)).length, 1); await C.ecran(); await C.p.click(".cl-d summary"); await C.p.click("[data-cl-compte]"); await C.p.click("#dialog .btn.danger:has-text('Oui')"); await C.p.waitForFunction(() => /sont supprimés/.test(document.querySelector("#dialog").textContent));
      assert.strictEqual((await base(U2)).length, 0); assert.strictEqual((await C.sims()).Metz, 9); assert.strictEqual(await C.p.evaluate(() => localStorage.getItem("sb-projet-auth-token")), null); await C.fin(); console.log("ok  suppression du compte");
    }
    await A.fin(); await B.fin();
  } finally { await nav.close(); srv.close(); }
})().catch(e => { console.error(e); process.exit(1); });

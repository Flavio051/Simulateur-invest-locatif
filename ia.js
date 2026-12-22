/* Import par IA, compte et catalogue. Le simulateur marche sans ce fichier : il ne fait qu'ajouter des entrées.
   Les calculs n'ont pas lieu ici : l'IA lit une annonce, tu vérifies, puis le moteur existant calcule. */
(function (racine) {
"use strict";
const CLE_SESSION = "bilan-locatif-compte";

/* ---------- Réglages ---------- */
function reglages(c) {
  c = c || {}; const url = String(c.supabaseUrl || "").trim().replace(/\/+$/, ""), cle = String(c.clePublique || "").trim();
  if (/sk-ant-|sb_secret_|ri_live_/.test(cle + url)) { console.error("config.js contient une clé secrète : retire-la et remplace-la tout de suite."); return null; }
  return /^https:\/\/|^http:\/\/(localhost|127\.0\.0\.1)(:|$)/.test(url) && cle ? { url, cle, catalogue: c.catalogue === true } : null;
}

/* ---------- Compte et appels au serveur ---------- */
class ErreurService extends Error { constructor(code, message) { super(message); this.code = code; } }
function client(cfg, stock, f) {
  let session = null; try { session = JSON.parse(stock.getItem(CLE_SESSION)); } catch (e) {}
  const garder = d => {
    session = d && d.access_token && d.refresh_token ? { jeton: d.access_token, relance: d.refresh_token, fin: Date.now() + (Number(d.expires_in) || 3600) * 1000, email: (d.user && d.user.email) || (session && session.email) || "" } : null;
    try { if (session) stock.setItem(CLE_SESSION, JSON.stringify(session)); else stock.removeItem(CLE_SESSION); } catch (e) {}
  };
  const reseau = async (u, o) => { try { return await f(u, o); } catch (e) { if (e && e.name === "AbortError") throw e; throw new ErreurService("reseau", "Pas de réponse du serveur. Vérifie ta connexion internet."); } };
  const auth = async (chemin, corps) => {
    const r = await reseau(cfg.url + "/auth/v1/" + chemin, { method: "POST", headers: { apikey: cfg.cle, "content-type": "application/json" }, body: JSON.stringify(corps) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new ErreurService(r.status === 429 ? "attente" : "connexion", r.status === 429 ? "Trop de demandes. Attends quelques minutes avant de réessayer." : "refus");
    return d;
  };
  let relance = null; // une seule relance à la fois : le jeton de relance ne sert qu'une fois
  const jeton = async () => {
    if (!session) throw new ErreurService("connexion", "Connecte-toi pour continuer.");
    if (session.fin - Date.now() > 60000) return session.jeton;
    try { const s = JSON.parse(stock.getItem(CLE_SESSION)); if (s && s.fin - Date.now() > 60000) { session = s; return s.jeton; } } catch (e) {} // déjà relancé par un autre onglet
    relance = relance || auth("token?grant_type=refresh_token", { refresh_token: session.relance }).then(garder, e => { if (e.code === "connexion") { garder(null); throw new ErreurService("connexion", "Ta connexion a expiré. Reconnecte-toi."); } throw e; }).finally(() => { relance = null; });
    await relance; return session.jeton;
  };
  return {
    connecte: () => !!session, email: () => session ? session.email : "",
    async demanderCode(email, retour) { try { await auth("otp?redirect_to=" + encodeURIComponent(retour), { email, create_user: true }); } catch (e) { throw e.message === "refus" ? new ErreurService("connexion", "L'e-mail n'a pas pu partir. Vérifie l'adresse, ou réessaie plus tard.") : e; } },
    async verifierCode(email, code) { try { garder(await auth("verify", { type: "email", email, token: code })); } catch (e) { throw e.message === "refus" ? new ErreurService("connexion", "Ce code est faux ou périmé. Demande-en un nouveau.") : e; } },
    // Retour depuis le lien reçu par e-mail : #access_token=…&refresh_token=…
    async retour(hash) {
      const p = new URLSearchParams(String(hash).replace(/^#/, "")); if (p.get("error_code") || p.get("error_description")) throw new ErreurService("connexion", "Ce lien de connexion a expiré. Demande-en un nouveau.");
      if (!p.get("access_token") || !p.get("refresh_token")) return false;
      const r = await reseau(cfg.url + "/auth/v1/user", { headers: { apikey: cfg.cle, authorization: "Bearer " + p.get("access_token") } });
      if (!r.ok) throw new ErreurService("connexion", "Ce lien de connexion n'est plus valable. Demande-en un nouveau.");
      garder({ access_token: p.get("access_token"), refresh_token: p.get("refresh_token"), expires_in: p.get("expires_in"), user: await r.json() }); return true;
    },
    async sortir() { const s = session; garder(null); if (s) await f(cfg.url + "/auth/v1/logout?scope=local", { method: "POST", headers: { apikey: cfg.cle, authorization: "Bearer " + s.jeton } }).catch(() => {}); },
    async appel(methode, route, corps, signal) {
      const j = await jeton();
      const r = await reseau(cfg.url + "/functions/v1/bilan" + route, { method: methode, signal, headers: { apikey: cfg.cle, authorization: "Bearer " + j, ...(corps ? { "content-type": "application/json" } : {}) }, ...(corps ? { body: JSON.stringify(corps) } : {}) });
      const d = await r.json().catch(() => null);
      if (r.ok && d) return d;
      if (r.status === 401) { garder(null); throw new ErreurService("connexion", "Ta connexion a expiré. Reconnecte-toi."); }
      throw new ErreurService((d && d.erreur && d.erreur.code) || "interne", (d && d.erreur && d.erreur.message) || "Le service ne répond pas. Réessaie dans un instant.");
    }
  };
}

/* ---------- Réponse de l'IA → écran de vérification existant ---------- */
const NOMS = { prix: "Prix affiché", prix_hors_honoraires: "Prix hors honoraires", honoraires_montant: "Honoraires d'agence", honoraires_pct: "Honoraires (%)", honoraires_charge: "Honoraires à la charge de", surface: "Surface habitable", surface_exterieure: "Surface extérieure", pieces: "Pièces", chambres: "Chambres",
  type_bien: "Type de bien", adresse: "Adresse", ville: "Ville", code_postal: "Code postal", etage: "Étage", ascenseur: "Ascenseur", annee: "Année de construction", etat: "État général", copropriete: "Copropriété", lots: "Nombre de lots", meuble: "Meublé", vendu_loue: "Vendu loué", vendeur: "Vendeur",
  charges_copro: "Charges de copropriété", taxe_fonciere: "Taxe foncière", loyer: "Loyer en place", loyer_type: "Type de loyer", travaux: "Travaux chiffrés", dpe: "DPE", ges: "GES" };
const PAR_AN = { mois: 12, trimestre: 4, an: 1 }, ETATS = { neuf: "Neuf", bon: "Bon état", rafraichir: "À rafraîchir", renover: "À rénover", lourd: "Rénovation lourde" };
// base : ce que le lecteur classique a trouvé dans le même texte. On ne perd rien, et un désaccord est signalé.
function versRevue(rep, base, lien) {
  const D = rep.donnees || {}, F = rep.fiche || null, b = base || {}, champs = {}, infos = Object.assign({}, b.infos);
  const lu = k => D[k] && D[k].statut !== "manquant" && D[k].valeur !== null ? D[k] : null, val = k => { const x = lu(k); return x ? x.valeur : null; };
  const pose = (k, v, d, plus) => { champs[k] = Object.assign({ v, src: "ia", statut: d.statut, confiance: d.confiance, citation: d.citation, origine: d.source }, plus); };

  const prix = lu("prix"), phh = lu("prix_hors_honoraires"), mt = val("honoraires_montant"), pc = val("honoraires_pct"), charge = val("honoraires_charge");
  if (charge === "vendeur") { if (prix) pose("prix", prix.valeur, prix); pose("agence", 0, lu("honoraires_charge")); infos.honoraires = { charge: "vendeur" }; }
  else {
    const ttc = prix && prix.valeur, hors = phh ? phh.valeur : charge === "acquereur" && ttc ? (mt ? ttc - mt : pc ? Math.round(ttc / (1 + pc / 100)) : null) : null;
    if (hors && ttc && hors < ttc && hors > ttc * 0.75) { pose("prix", hors, phh || prix, { note: "hors honoraires" }); pose("agence", ttc - hors, lu("honoraires_montant") || lu("honoraires_pct") || phh); infos.prixAffiche = ttc; }
    else if (prix) pose("prix", ttc, prix); else if (phh) pose("prix", phh.valeur, phh);
  }
  for (const [k, c] of [["surface", "surface"], ["ville", "ville"], ["code_postal", "cp"], ["dpe", "dpe"], ["etat", "etat"], ["travaux", "travaux"], ["taxe_fonciere", "tf"]]) if (lu(k)) pose(c, val(k), lu(k));
  if (["appartement", "maison"].includes(val("type_bien"))) pose("typeBien", val("type_bien"), lu("type_bien"));
  const co = lu("charges_copro"); if (co) { const p = co.periode; pose("copro", Math.round(co.valeur * (PAR_AN[p] || 1)), co, { lu: co.valeur, sur: PAR_AN[p] ? p : null, devine: !PAR_AN[p] }); }
  const lo = lu("loyer"); if (lo) { pose("loyer", Math.round(lo.valeur * (PAR_AN[lo.periode] || 12) / 12), lo, { cc: val("loyer_type") === "charges_comprises" }); infos.venduLoue = true; }

  for (const [k, c] of [["pieces", "pieces"], ["chambres", "chambres"], ["etage", "etage"], ["ascenseur", "ascenseur"], ["annee", "annee"], ["ges", "ges"], ["meuble", "meuble"], ["vendu_loue", "venduLoue"], ["surface_exterieure", "exterieur"], ["lots", "lots"], ["vendeur", "vendeur"]]) if (val(k) !== null) infos[c] = val(k);

  // Le lecteur classique complète ce que l'IA n'a pas relevé, et signale ce qu'il a lu autrement.
  // Exception : prix et honoraires vont ensemble, on ne mélange pas les deux lectures.
  for (const [k, c] of Object.entries(b.champs || {})) {
    if (!champs[k]) { if (k !== "agence" || !champs.prix) champs[k] = c; }
    else if (typeof c.v === "number" ? Math.abs(c.v - champs[k].v) > Math.max(1, c.v * 0.005) : String(c.v).toLowerCase() !== String(champs[k].v).toLowerCase()) champs[k].autre = c.v;
  }
  const L = F && F.liens && F.liens[0];
  return { url: (L && L.url) || lien || b.url || "", site: (L && L.site) || b.site || "", titre: (F && F.titre) || b.titre || "", desc: (F && F.description) || b.desc || "", photos: (F && F.photos) || b.photos || [], publieLe: (F && F.publieLe) || b.publieLe || null, modifieLe: b.modifieLe || null,
    champs, infos, ia: { le: new Date().toISOString(), modele: rep.modele || "", fournisseur: rep.fournisseur || "", donnees: D, photos: rep.photos || [], vigilance: rep.vigilance || [] } };
}
// L'analyse gardée avec la simulation : remise au propre à chaque ouverture, comme le reste de l'annonce
const CONF = ["elevee", "moyenne", "faible"], STATUTS = ["verifie", "extrait", "estime", "manquant"];
function analysePropre(a) {
  if (!a || typeof a !== "object" || !a.donnees || typeof a.donnees !== "object") return null;
  const t = (v, n) => typeof v === "string" ? v.slice(0, n) : "", L = (v, n) => (Array.isArray(v) ? v : []).filter(x => x && typeof x === "object").slice(0, n), donnees = {};
  for (const k of Object.keys(NOMS)) { const d = a.donnees[k]; if (!d || typeof d !== "object" || !STATUTS.includes(d.statut)) continue; const v = d.valeur;
    donnees[k] = { valeur: typeof v === "string" ? v.slice(0, 160) : typeof v === "boolean" || Number.isFinite(v) ? v : null, source: ["texte", "pdf", "photo", "toi"].includes(d.source) ? d.source : null, confiance: CONF.includes(d.confiance) ? d.confiance : null, statut: d.statut, citation: t(d.citation, 300), ...(typeof d.periode === "string" ? { periode: t(d.periode, 12) } : {}) }; }
  return { le: Number.isFinite(Date.parse(a.le)) ? new Date(a.le).toISOString() : null, modele: t(a.modele, 60), fournisseur: t(a.fournisseur, 60), donnees, photos: L(a.photos, 24).map(p => ({ photo: +p.photo || 0, zone: t(p.zone, 60), constat: t(p.constat, 300), travaux: t(p.travaux, 40), confiance: CONF.includes(p.confiance) ? p.confiance : "faible" })), vigilance: L(a.vigilance, 8).map(v => ({ point: t(v.point, 300), citation: t(v.citation, 300) })) };
}
// Ce que tu as validé à l'écran devient « vérifié », avec ta valeur ; ce que tu as décoché est retiré
const CHAMP_IA = { prix: ["prix", "prix_hors_honoraires"], agence: ["honoraires_montant"], surface: ["surface"], typeBien: ["type_bien"], ville: ["ville"], cp: ["code_postal"], dpe: ["dpe"], etat: ["etat"], copro: ["charges_copro"], tf: ["taxe_fonciere"], loyer: ["loyer"], travaux: ["travaux"] };
function valider(ia, r, choisis) {
  const a = JSON.parse(JSON.stringify(ia)), D = a.donnees;
  for (const [k, noms] of Object.entries(CHAMP_IA)) {
    const c = r.champs[k]; if (!c) continue;
    const nom = k === "prix" && c.note === "hors honoraires" ? "prix_hors_honoraires" : noms[0], garde = k in choisis;
    if (!garde) { for (const n of noms) if (D[n] && D[n].statut !== "manquant") D[n] = { valeur: null, source: null, confiance: null, statut: "manquant", citation: "" }; continue; }
    if (k === "agence" && !choisis.agence) continue; // payés par le vendeur : déjà dit par « à la charge de »
    const avant = D[nom] || {}, change = choisis[k] !== c.v;
    D[nom] = { valeur: choisis[k], source: change ? "toi" : avant.source || "texte", confiance: "elevee", statut: "verifie", citation: change ? "" : avant.citation || "", ...(k === "copro" || k === "tf" ? { periode: "an" } : k === "loyer" ? { periode: "mois" } : {}) };
  }
  return a;
}
const lienSeul = t => { const m = String(t).trim().match(/^(\S{0,60}\s+)?(https?:\/\/\S+)$/); return m ? m[2] : ""; };

/* ---------- Fichiers : photos réduites (et débarrassées de leurs données GPS) avant l'envoi ---------- */
const enBase64 = blob => new Promise((ok, ko) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(",")[1] || ""); r.onerror = () => ko(new ErreurService("fichier", "Ce fichier est illisible.")); r.readAsDataURL(blob); });
async function preparerPhoto(f) {
  let img; try { img = await createImageBitmap(f); } catch (e) { throw new ErreurService("fichier", `« ${f.name} » n'est pas une image lisible (JPEG, PNG ou WebP).`); }
  const k = Math.min(1, 1100 / Math.max(img.width, img.height)), c = document.createElement("canvas"); c.width = Math.max(1, Math.round(img.width * k)); c.height = Math.max(1, Math.round(img.height * k));
  const g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height); if (img.close) img.close();
  const b = await new Promise(ok => c.toBlob(ok, "image/jpeg", 0.82)); if (!b) throw new ErreurService("fichier", `« ${f.name} » n'a pas pu être préparée.`);
  return { type: "image/jpeg", data: await enBase64(b) };
}

/* ---------- Interface ---------- */
function installer(app) {
  const cfg = reglages(racine.BILAN_CONFIG); if (!cfg) return null;
  const { $, $$, esc, eur, nf, plural, openModal, closeModal, mHead, toast, mob, dialog, modal, lireAnnonce, hoteDe, ouvrirRevue, dpeBadge, jourLabel } = app;
  const C = client(cfg, racine.localStorage, racine.fetch.bind(racine));
  let E = { texte: "", fichiers: [], bien: null }, suite = null, enCours = null, reste = null, email = "", trouve = null;
  const MAXPH = 8, retour = () => location.origin + location.pathname;
  const msg = (t, err) => { const m = $("#ia-msg"); if (m) { m.className = "msg" + (err ? " err" : ""); m.textContent = t; } };
  const occupe = (b, oui, t) => { if (!b) return; if (oui) { b.dataset.t = b.textContent; b.textContent = t; } else if (b.dataset.t) b.textContent = b.dataset.t; b.disabled = oui; };
  const erreur = e => { if (e.code === "connexion" && !C.connecte()) { ouvrirCompte(suite || ouvrir, e.message); return; } msg(e instanceof ErreurService ? e.message : "Une erreur est survenue. Réessaie.", true); };

  /* Connexion : un code (ou un lien) par e-mail, sans mot de passe */
  function ouvrirCompte(apres, texte) {
    suite = apres || null;
    if (C.connecte()) {
      openModal(mHead("Mon compte") + `<p class="hint" style="margin-top:0">Connecté avec <b>${esc(C.email())}</b>.</p><p id="ia-quota" class="note">Lecture de tes analyses restantes…</p>
        <p class="note">Le compte garde ton adresse e-mail et le nombre d'analyses utilisées. Tes simulations, elles, restent dans ce navigateur.</p><p class="msg" id="ia-msg" aria-live="polite"></p>
        <div class="ctas"><button type="button" class="btn" data-ia="sortir">Me déconnecter</button><button type="button" class="btn danger" data-ia="supprimer">Supprimer mon compte</button></div>`);
      C.appel("GET", "/compte").then(d => { const q = $("#ia-quota"); if (q) q.textContent = `Il te reste ${plural(d.reste, "analyse")} sur ${d.quota} ce mois-ci.`; }, erreur);
      return;
    }
    openModal(mHead("Me connecter") + `<p class="hint" style="margin-top:0">${texte ? esc(texte) + " " : ""}L'analyse par IA a un coût : un compte gratuit permet de compter tes analyses. Pas de mot de passe, tu reçois un e-mail.</p>
      <form id="ia-f-mail"><label class="lab" for="ia-mail">Ton adresse e-mail</label><input class="txt" id="ia-mail" type="email" autocomplete="email" required maxlength="200" value="${esc(email)}"><div class="ctas"><button class="btn primary">Recevoir mon code</button></div></form>
      <form id="ia-f-code" hidden><p class="hint">E-mail envoyé. Clique sur le lien qu'il contient ou, s'il affiche un code, recopie-le ici.</p><label class="lab" for="ia-code">Code reçu</label><input class="txt" id="ia-code" inputmode="numeric" autocomplete="one-time-code" maxlength="10"><div class="ctas"><button class="btn primary">Valider</button><button type="button" class="btn" data-ia="autre-mail">Changer d'adresse</button></div></form>
      <p class="msg" id="ia-msg" aria-live="polite"></p>`);
  }
  async function soumettre(e) {
    const f = e.target; if (!["ia-f-mail", "ia-f-code", "ia-f-trouver"].includes(f.id)) return; e.preventDefault();
    const b = f.querySelector(".btn.primary"); if (b.disabled) return; msg("");
    if (f.id === "ia-f-trouver") return chercher(b);
    occupe(b, true, "Un instant…");
    try {
      if (f.id === "ia-f-mail") { email = $("#ia-mail").value.trim(); await C.demanderCode(email, retour()); if (!f.isConnected) return; f.hidden = true; $("#ia-f-code").hidden = false; $("#ia-code").focus(); }
      else { await C.verifierCode(email, $("#ia-code").value.replace(/\D/g, "")); if (!f.isConnected) return; const s = suite; suite = null; closeModal(); toast("Tu es connecté."); if (s) s(); }
    } catch (x) { erreur(x); } finally { occupe(b, false); }
  }

  /* Importer une annonce avec l'IA */
  function ouvrir(o) {
    if (o && typeof o === "object" && !o.type) E = { texte: o.texte || "", fichiers: [], bien: o.bien || null, base: o.base || null };
    if (!C.connecte()) return ouvrirCompte(() => ouvrir());
    openModal(mHead("Importer une annonce avec l'IA") + `<p class="hint" style="margin-top:0">${E.bien ? `Annonce choisie : <b>${esc(E.bien.titre)}</b>.` : "Colle tout le texte de l'annonce, ajoute ses photos ou un PDF. L'IA relève les chiffres, cite l'annonce pour chacun, et tu vérifies avant de remplir le simulateur."}</p>
      ${E.bien ? "" : `<label class="lab" for="ia-txt">Texte de l'annonce</label><textarea class="txt ia-txt" id="ia-txt" rows="6" maxlength="30000" placeholder="${mob() ? "Sur l'annonce : appui long, « Tout sélectionner », « Copier »" : "Sur l'annonce : Ctrl + A puis Ctrl + C (Cmd sur Mac)"}">${esc(E.texte)}</textarea>
      <label class="ia-depot" id="ia-depot"><input type="file" id="ia-fic" multiple accept="image/jpeg,image/png,image/webp,application/pdf"><b>Ajouter des photos ou un PDF</b><span>${MAXPH} photos et 1 PDF au plus${mob() ? "" : ", ou glisse-les ici"}</span></label><ul class="ia-fics" id="ia-fics"></ul>`}
      <label class="ia-accord"><input type="checkbox" id="ia-ok"><span>J'accepte que cette annonce soit envoyée à Anthropic (l'IA Claude), qui peut la conserver 30 jours. Mes chiffres personnels (revenus, apport, crédits) ne sont pas envoyés.</span></label>
      <p class="msg" id="ia-msg" aria-live="polite"></p>
      <div class="ctas"><button type="button" class="btn primary" data-ia="analyser">Analyser avec l'IA</button><button type="button" class="btn" data-ia="fermer">Annuler</button></div>
      <p class="note">N'ajoute que des documents que tu as le droit d'utiliser. L'IA peut se tromper : elle ne remplace ni une visite ni un diagnostic.${reste != null ? ` Il te reste ${plural(reste, "analyse")} ce mois-ci.` : ""}</p>`);
    if (!E.bien) listeFichiers();
  }
  function listeFichiers() { const u = $("#ia-fics"); if (u) u.innerHTML = E.fichiers.map((f, i) => `<li><span>${esc(f.name)}</span><button type="button" class="lnk" data-ia="oter" data-i="${i}" aria-label="Retirer ${esc(f.name)}">Retirer</button></li>`).join(""); }
  function ajouter(L) {
    msg("");
    for (const f of L) {
      const pdf = f.type === "application/pdf";
      if (!pdf && !/^image\/(jpeg|png|webp)$/.test(f.type)) { msg(`« ${f.name} » : choisis une photo JPEG, PNG, WebP ou un PDF.`, true); continue; }
      if (pdf && f.size > 4400000) { msg(`« ${f.name} » dépasse 4 Mo.`, true); continue; }
      if (E.fichiers.filter(x => (x.type === "application/pdf") === pdf).length >= (pdf ? 1 : MAXPH)) { msg(pdf ? "Un seul PDF par analyse." : `${MAXPH} photos au plus.`, true); continue; }
      E.fichiers.push(f);
    }
    listeFichiers();
  }
  async function analyser(b) {
    const z = $("#ia-txt"); if (z) E.texte = z.value;
    if (!E.bien && !E.texte.trim() && !E.fichiers.length) return msg("Colle le texte de l'annonce, ou ajoute un PDF ou des photos.", true);
    if (!$("#ia-ok").checked) { msg("Coche la case d'accord pour lancer l'analyse.", true); return $("#ia-ok").focus(); }
    const moi = enCours = new AbortController(); suite = () => ouvrir();
    occupe(b, true, "Lecture en cours…"); msg("L'IA lit l'annonce. Cela prend en général moins d'une minute.");
    try {
      const texte = E.texte.trim(), lien = E.bien ? "" : lienSeul(texte), photos = [], u = texte.match(/https?:\/\/[^\s<>"']+/);
      for (const f of E.fichiers) if (f.type !== "application/pdf") photos.push(await preparerPhoto(f));
      const p = E.fichiers.find(f => f.type === "application/pdf"), pdf = p ? { type: "application/pdf", data: await enBase64(p) } : null;
      const rep = await C.appel("POST", "/analyser", { consentement: true, ...(E.bien ? { bien: E.bien.id } : lien ? { lien } : { texte }), ...(photos.length ? { photos } : {}), ...(pdf ? { pdf } : {}) }, moi.signal);
      if (enCours !== moi) return;
      if (Number.isFinite(rep.reste)) reste = rep.reste;
      const url = lien || (E.base && E.base.url) || (u && u[0]) || "", base = E.base || (texte && !lien ? lireAnnonce({ url, host: hoteDe(url), texte, photos: [] }) : null);
      E = { texte: "", fichiers: [], bien: null }; ouvrirRevue(versRevue(rep, base, url));
    } catch (x) { if (enCours === moi) erreur(x); } finally { if (enCours === moi) enCours = null; occupe(b, false); }
  }

  /* Trouver un investissement : seulement quand un fournisseur est branché côté serveur */
  function ouvrirTrouver() {
    if (!C.connecte()) return ouvrirCompte(ouvrirTrouver);
    const ch = (id, lab, u) => `<div><label class="lab" for="${id}">${lab}</label><div class="ia-u"><input class="txt" id="${id}" inputmode="numeric" maxlength="9">${u ? `<span class="u">${u}</span>` : ""}</div></div>`;
    openModal(mHead("Trouver un investissement") + `<form id="ia-f-trouver" class="ia-grille"><div class="ia-l2"><label class="lab" for="t-lieu">Ville, code postal ou numéro de département</label><input class="txt" id="t-lieu" required maxlength="80" placeholder="Reims, 51100 ou 51"></div>
      <div><label class="lab" for="t-ray">Autour</label><select class="selbox" id="t-ray"><option value="0">Cette commune</option>${[5, 10, 20, 50].map(k => `<option value="${k}">${k} km</option>`).join("")}</select></div>
      <div><label class="lab" for="t-type">Type de bien</label><select class="selbox" id="t-type"><option value="">Tous</option><option value="appartement">Appartement</option><option value="maison">Maison</option><option value="immeuble">Immeuble</option></select></div>
      ${ch("t-pmin", "Prix minimum", "€")}${ch("t-pmax", "Prix maximum", "€")}${ch("t-smin", "Surface minimum", "m²")}${ch("t-pieces", "Pièces minimum", "")}
      <div><label class="lab" for="t-dpe">DPE</label><select class="selbox" id="t-dpe"><option value="">Tous</option>${"BCDEF".split("").map(l => `<option value="${l}">${l} ou mieux</option>`).join("")}</select></div>
      <div class="ctas ia-l2"><button class="btn primary">Chercher</button></div></form><p class="msg" id="ia-msg" aria-live="polite"></p><div id="t-res" aria-live="polite"></div>`, { large: true });
  }
  async function lieu(t) {
    t = t.trim(); if (/^(\d{2,3}|2[ab])$/i.test(t)) return { nom: "Département " + t.toUpperCase(), q: { departement: t.toUpperCase() } };
    const cp = /^\d{5}$/.test(t); let L = [];
    try { const r = await fetch("https://geo.api.gouv.fr/communes?" + new URLSearchParams({ [cp ? "codePostal" : "nom"]: t, fields: "nom,code,centre,codeDepartement", boost: "population", limit: cp ? "50" : "1" })); if (r.ok) L = await r.json(); else throw 0; } catch (e) { throw new ErreurService("lieu", "La recherche de commune ne répond pas. Réessaie dans un instant."); }
    if (!L.length) throw new ErreurService("lieu", "Commune introuvable. Vérifie l'orthographe ou le code postal.");
    return { nom: L.length > 1 ? L.length + " communes (" + t + ")" : `${L[0].nom} (${L[0].codeDepartement})`, q: { communes: L.map(c => c.code) }, centre: L[0].centre && L[0].centre.coordinates };
  }
  async function chercher(b, plus) {
    occupe(b, true, "Recherche…"); suite = ouvrirTrouver;
    try {
      if (!plus) {
        const n = id => { const v = parseFloat($("#" + id).value.replace(/\s/g, "").replace(",", ".")); return v > 0 ? v : undefined; }, l = await lieu($("#t-lieu").value), km = +$("#t-ray").value, d = $("#t-dpe").value;
        trouve = { nom: l.nom, biens: [], q: Object.assign({}, km && l.centre ? { lon: l.centre[0], lat: l.centre[1], rayonKm: km } : l.q, { prixMin: n("t-pmin"), prixMax: n("t-pmax"), surfaceMin: n("t-smin"), piecesMin: n("t-pieces"), type: $("#t-type").value || undefined, dpe: d ? "ABCDEFG".slice(0, "ABCDEFG".indexOf(d) + 1).split("") : undefined }) };
      }
      const r = await C.appel("POST", "/chercher", Object.assign({}, trouve.q, plus ? { suite: trouve.suite } : {}));
      trouve.biens.push(...r.biens); trouve.suite = r.suite; const z = $("#t-res"); if (!z) return;
      z.innerHTML = `<p class="hint">${esc(trouve.nom)} : ${trouve.biens.length ? plural(trouve.biens.length, "annonce") + " à vendre" : "aucune annonce ne correspond" + (r.suite ? " pour l'instant" : "")}${r.total && !r.filtreDpe ? ` sur ${nf(0).format(r.total)}` : ""}. Source : ${esc(r.fournisseur)}.${r.filtreDpe ? " Les biens sans DPE connu sont écartés." : ""}</p>
        <div class="ia-biens">${trouve.biens.map((x, i) => `<article class="ia-bien">${x.photos[0] ? `<img src="${esc(x.photos[0])}" alt="" loading="lazy" referrerpolicy="no-referrer">` : `<div class="ia-sans">Pas de photo</div>`}<div><h3>${esc(x.titre)}</h3><p><b>${eur(x.prix)}</b>${x.prixM2 ? ` · ${eur(x.prixM2)} / m²` : ""}</p><p>${esc([x.ville, x.surface ? nf(1).format(x.surface) + " m²" : "", x.pieces ? plural(x.pieces, "pièce") : ""].filter(Boolean).join(" · "))} ${dpeBadge(x.dpe)}</p><p class="ia-src">${esc([x.vendeur === "pro" ? "Professionnel" : x.vendeur === "particulier" ? "Particulier" : "", x.sources.join(", "), x.publieLe ? jourLabel(x.publieLe) : ""].filter(Boolean).join(" · "))}</p><div class="ia-act"><button type="button" class="btn sm primary" data-ia="bien-ia" data-i="${i}">Analyser avec l'IA</button><button type="button" class="btn sm" data-ia="bien-voir" data-i="${i}">Voir l'annonce</button></div></div></article>`).join("")}</div>${r.suite ? `<div class="ctas"><button type="button" class="btn" data-ia="suite">Voir la suite</button></div>` : ""}`;
    } catch (x) { erreur(x); } finally { occupe(b, false); }
  }
  async function voirBien(x) {
    try { const { bien, fournisseur } = await C.appel("POST", "/bien", { id: x.id });
      openModal(mHead(bien.titre) + `<p class="hint" style="margin-top:0"><b>${eur(bien.prix)}</b> · ${esc(bien.ville)} · via ${esc(fournisseur)}</p><div class="desc-ann">${esc(bien.description || "Pas de description.")}</div><div class="ctas"><button type="button" class="btn primary" data-ia="bien-ia" data-i="${trouve.biens.indexOf(x)}">Analyser avec l'IA</button>${(bien.liens || []).slice(0, 4).map(l => `<a class="btn" href="${esc(l.url)}" target="_blank" rel="noopener noreferrer">${esc(l.site || "Annonce")} ↗</a>`).join("")}<button type="button" class="btn" data-ia="trouver">Nouvelle recherche</button></div>`);
    } catch (e) { erreur(e); }
  }

  /* L'analyse gardée avec le bien */
  const SOURCES = { texte: "annonce", pdf: "PDF", photo: "photos", toi: "corrigé par toi" }, LIB = { verifie: "vérifié", extrait: "extrait", estime: "estimé", manquant: "manquant" }, CONFL = { elevee: "confiance élevée", moyenne: "confiance moyenne", faible: "confiance faible" };
  const TRAV = { rafraichissement: "à rafraîchir", remplacement: "à remplacer", a_verifier_par_un_professionnel: "à faire vérifier" };
  const EUROS = ["prix", "prix_hors_honoraires", "honoraires_montant", "charges_copro", "taxe_fonciere", "loyer", "travaux"], PERIODES = { mois: " / mois", trimestre: " / trimestre", an: " / an", inconnue: " (période non précisée)" };
  const afficher = (k, d) => d.valeur === null ? "—" : typeof d.valeur === "boolean" ? (d.valeur ? "Oui" : "Non") : EUROS.includes(k) ? eur(d.valeur) + (PERIODES[d.periode] || "") : k.startsWith("surface") ? nf(2).format(d.valeur) + " m²" : k === "honoraires_pct" ? nf(2).format(d.valeur) + " %" : k === "etat" ? ETATS[d.valeur] || d.valeur : k === "honoraires_charge" ? (d.valeur === "vendeur" ? "vendeur" : "acquéreur") : k === "loyer_type" ? (d.valeur === "hors_charges" ? "hors charges" : "charges comprises") : String(d.valeur);
  function detailHTML(a) {
    return (a.vigilance.length ? `<div class="rt">À éclaircir avant d'acheter</div><ul class="ia-vig">${a.vigilance.map(v => `<li>${esc(v.point)}<small>« ${esc(v.citation)} »</small></li>`).join("")}</ul>` : "") +
      (a.photos.length ? `<div class="rt">Ce que montrent les photos</div><ul class="ia-vig">${a.photos.map(p => `<li><b>Photo ${p.photo}${p.zone ? ", " + esc(p.zone) : ""} :</b> ${esc(p.constat)}${TRAV[p.travaux] ? ` <span class="rv-l s-estime">${TRAV[p.travaux]}</span>` : ""}</li>`).join("")}</ul><p class="hint">État apparent seulement. Une photo ne montre ni l'électricité, ni la plomberie, ni la structure, ni l'humidité dans les murs.</p>` : "");
  }
  function ouvrirDetail(a) {
    if (!a) return; const L = Object.entries(a.donnees), vus = L.filter(([, d]) => d.statut !== "manquant"), abs = L.filter(([, d]) => d.statut === "manquant");
    openModal(mHead("Analyse de l'annonce") + detailHTML(a) + `<div class="rt">Données relevées</div><div class="ia-don">${vus.map(([k, d]) => `<div><span>${esc(NOMS[k])}</span><b>${esc(afficher(k, d))}</b><span class="rv-l s-${d.statut}">${LIB[d.statut]}</span><small>${esc([SOURCES[d.source], d.statut === "verifie" ? "" : CONFL[d.confiance]].filter(Boolean).join(", "))}${d.citation ? ` : « ${esc(d.citation)} »` : ""}</small></div>`).join("")}</div>
      ${abs.length ? `<p class="note"><b>Manquant dans l'annonce :</b> ${esc(abs.map(([k]) => NOMS[k].toLowerCase()).join(", "))}.</p>` : ""}<p class="hint">Lecture par IA${a.le ? " du " + new Date(a.le).toLocaleDateString("fr-FR") : ""}. Elle peut contenir des erreurs : recoupe avec les diagnostics et le compromis.</p>`);
  }

  dialog.addEventListener("submit", soumettre);
  dialog.addEventListener("change", e => { if (e.target.id === "ia-fic") { ajouter(Array.from(e.target.files)); e.target.value = ""; } });
  dialog.addEventListener("dragover", e => { if (e.target.closest("#ia-depot")) e.preventDefault(); });
  dialog.addEventListener("drop", e => { if (e.target.closest("#ia-depot")) { e.preventDefault(); ajouter(Array.from(e.dataTransfer.files)); } });
  dialog.addEventListener("error", e => { if (e.target.matches && e.target.matches(".ia-bien img")) e.target.remove(); }, true);
  document.addEventListener("click", async e => {
    const b = e.target.closest("[data-ia]"); if (!b) return; const a = b.dataset.ia, x = trouve && trouve.biens[+b.dataset.i];
    if (a === "ouvrir") ouvrir({}); else if (a === "trouver") ouvrirTrouver(); else if (a === "compte") ouvrirCompte(); else if (a === "fermer") closeModal();
    else if (a === "analyser") analyser(b); else if (a === "oter") { E.fichiers.splice(+b.dataset.i, 1); listeFichiers(); }
    else if (a === "suite") chercher(b, true); else if (a === "bien-ia" && x) ouvrir({ bien: x }); else if (a === "bien-voir" && x) voirBien(x);
    else if (a === "autre-mail") ouvrirCompte(suite); else if (a === "sortir") { closeModal(); await C.sortir(); reste = null; toast("Tu es déconnecté."); }
    else if (a === "supprimer") { b.dataset.ia = "supprimer-oui"; b.textContent = "Confirmer la suppression"; msg("Ton compte sera effacé. Tes simulations restent dans ce navigateur."); }
    else if (a === "supprimer-oui") { occupe(b, true, "Suppression…"); try { await C.appel("DELETE", "/compte"); await C.sortir(); closeModal(); toast("Compte supprimé."); } catch (z) { erreur(z); } finally { occupe(b, false); } }
  });
  // Fenêtre fermée pendant une lecture : la réponse n'a plus à s'afficher
  new MutationObserver(() => { if (modal.hidden && enCours) { enCours.abort(); enCours = null; } }).observe(modal, { attributes: true, attributeFilter: ["hidden"] });
  $$("[data-ia-si]").forEach(n => { n.hidden = n.dataset.iaSi === "catalogue" && !cfg.catalogue; });

  return { ouvrir, ouvrirDetail, detailHTML, catalogue: cfg.catalogue,
    retour(hash) { if (!/^#(access_token|error)=|[#&](access_token|error_code)=/.test(hash)) return false; C.retour(hash).then(ok => { if (ok) { toast("Tu es connecté."); } }, e => toast(e.message)); return true; } };
}

const API = { installer, versRevue, valider, analysePropre, reglages, client, lienSeul, NOMS, ErreurService };
if (typeof module === "object" && module.exports) module.exports = API; else racine.BilanIA = API;
})(typeof window === "object" ? window : globalThis);

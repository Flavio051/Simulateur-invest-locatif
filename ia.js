/* Import d'annonce avec l'IA : fenêtre, connexion par e-mail, envoi au serveur, puis écran de vérification du simulateur.
   Ne fait rien tant que config.js n'est pas rempli. Le moteur de calcul n'est jamais appelé d'ici. */
(function (racine) {
"use strict";
const SUPABASE_JS = "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.120.1/dist/umd/supabase.js";
const SUPABASE_SRI = "sha384-FwcSWLQVADltHPNUvAcFYVAWQOxfo21+ooyn1d4/w2k41CctUzs4Fn9o3nO11RE7";
const CHIFFRES = ["prix", "agence", "surface", "copro", "tf", "loyer", "travaux"], CHOIX = ["typeBien", "dpe", "etat", "ville", "cp"], INFOS = ["pieces", "chambres", "etage", "annee", "ges", "ascenseur", "surfaceExterieure", "adresse"];
const PHOTOS_MAX = 6, PDF_MAX = 5e6;

/* Réunit la lecture classique (r) et celle de l'IA (rep). Les données fournies par le site gagnent toujours ; un désaccord est signalé. */
function fusionner(r, rep) {
  const C = rep.champs || {}, champs = Object.assign({}, r.champs), infos = Object.assign({}, r.infos);
  for (const k of CHIFFRES.concat(CHOIX)) {
    const x = C[k]; if (!x || (champs[k] && champs[k].src === "site")) continue;
    const avant = champs[k], c = { v: x.valeur, src: "ia", statut: x.statut, confiance: x.confiance, origine: x.origine, citation: x.citation || "", note: x.note || "" };
    if (avant && CHIFFRES.includes(k) && Math.abs(avant.v - x.valeur) > Math.max(1, Math.abs(x.valeur) * 0.005)) c.autre = avant.v;
    champs[k] = c;
  }
  for (const k of INFOS) if (C[k] && infos[k] == null) infos[k] = C[k].valeur;
  if (C.prixAffiche && C.agence && +C.agence.valeur > 0 && !infos.prixAffiche) infos.prixAffiche = C.prixAffiche.valeur;
  return Object.assign({}, r, { champs, infos, observations: rep.observations || [], ia: true });
}
if (typeof module === "object" && module.exports) { module.exports = { fusionner }; return; }

const conf = racine.BILAN_CONFIG || {}, B = racine.BilanLocatif;
if (!conf.supabaseUrl || !conf.supabaseClePublique || !B) return;
const { esc } = B, $ = s => document.querySelector("#dialog " + s);
const BROUILLON = "bilan-locatif-ia-texte";
let client = null, fichiers = [], occupe = false, ouverture = 0;

function charger() {
  if (client) return client;
  client = new Promise((ok, ko) => {
    const s = document.createElement("script"); s.src = SUPABASE_JS; s.integrity = SUPABASE_SRI; s.crossOrigin = "anonymous";
    s.onload = () => ok(racine.supabase.createClient(conf.supabaseUrl, conf.supabaseClePublique)); s.onerror = () => { s.remove(); client = null; ko(new Error("reseau")); };
    document.head.appendChild(s);
  });
  return client;
}
const session = async () => (await (await charger()).auth.getSession()).data.session;
const lire = () => { try { return localStorage.getItem(BROUILLON) || ""; } catch (e) { return ""; } };
const garder = t => { try { t ? localStorage.setItem(BROUILLON, t.slice(0, 30000)) : localStorage.removeItem(BROUILLON); } catch (e) {} };
const dire = (t, err) => { const m = $(".ia-msg"); if (m) { m.className = "msg ia-msg" + (err ? " err" : ""); m.textContent = t; } };

async function ouvrir() {
  const n = ++ouverture;
  B.openModal(B.mHead("Importer une annonce avec l'IA") + `<p class="hint">Chargement…</p>`);
  let s = null;
  try { s = await session(); } catch (e) { if (n === ouverture) B.openModal(B.mHead("Importer une annonce avec l'IA") + `<p class="msg err">Connexion impossible. Vérifie ton réseau, ou utilise le copier-coller classique.</p>`); return; }
  if (n !== ouverture || document.querySelector("#modal").hidden) return;
  s ? formulaire(s) : connexion();
}
function connexion() {
  B.openModal(B.mHead("Importer une annonce avec l'IA") + `<p class="hint" style="margin-top:0">Entre ton e-mail : tu reçois un lien pour te connecter. Pas de mot de passe, et aucun compte Claude ou ChatGPT à avoir.</p>
    <form data-ia-mail><label class="rt" for="ia-mail">Ton e-mail</label><input class="txt" id="ia-mail" type="email" autocomplete="email" required>
    <p class="msg ia-msg" aria-live="polite"></p><div class="ctas"><button type="submit" class="btn primary">Recevoir le lien</button></div></form>
    <p class="note">Le simulateur et le copier-coller classique restent gratuits et sans compte.</p>`);
}
function formulaire(s) {
  fichiers = [];
  B.openModal(B.mHead("Importer une annonce avec l'IA") + `<p class="hint" style="margin-top:0">Colle ${conf.lienActif ? "le lien ou le texte" : "le texte"} de l'annonce. Tu vérifies chaque chiffre avant de remplir le simulateur.</p>
    <textarea class="txt" id="ia-texte" rows="6" placeholder="${conf.lienActif ? "Lien de l'annonce, ou texte copié depuis sa page" : "Sur l'annonce : tout sélectionner, copier, puis coller ici"}" aria-label="${conf.lienActif ? "Lien ou texte" : "Texte"} de l'annonce">${esc(lire())}</textarea>
    <label class="rt" for="ia-fich" style="display:block;margin-top:12px">Photos ou PDF (facultatif)</label>
    <input type="file" id="ia-fich" multiple accept="image/jpeg,image/png,image/webp,application/pdf"><p class="hint">Jusqu'à ${PHOTOS_MAX} photos et un PDF. L'IA décrit ce qui se voit, pas les défauts cachés.</p><ul class="ia-l" id="ia-liste"></ul>
    <p class="msg ia-msg" aria-live="polite"></p>
    <div class="ctas"><button type="button" class="btn primary" data-ia-go>Analyser avec l'IA</button></div>
    <p class="note">L'annonce et tes fichiers sont envoyés à notre serveur puis au fournisseur d'IA (Anthropic). Tes simulations, ton salaire et ton profil ne sont pas envoyés. Connecté : ${esc(s.user.email || "")} · <button type="button" class="lnk" data-ia-sortir>Se déconnecter</button></p>`);
}
function listeFichiers() { $("#ia-liste").innerHTML = fichiers.map((f, i) => `<li>${esc(f.nom)} <button type="button" class="lnk" data-ia-oter="${i}">Retirer</button></li>`).join(""); }
const base64 = b => new Promise((ok, ko) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(",")[1]); r.onerror = ko; r.readAsDataURL(b); });
// Photo réduite avant l'envoi ; le passage par le canvas retire aussi la position GPS et les autres métadonnées
async function reduire(f) {
  const im = await createImageBitmap(f), k = Math.min(1, 1024 / Math.max(im.width, im.height)), c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(im.width * k)); c.height = Math.max(1, Math.round(im.height * k)); c.getContext("2d").drawImage(im, 0, 0, c.width, c.height);
  return base64(await new Promise((ok, ko) => c.toBlob(b => b ? ok(b) : ko(new Error("photo")), "image/jpeg", 0.8)));
}
async function ajouter(liste) {
  dire("");
  for (const f of liste) {
    const pdf = f.type === "application/pdf";
    if (pdf && f.size > PDF_MAX) { dire("Ce PDF dépasse 5 Mo.", true); continue; }
    if (pdf ? fichiers.some(x => x.pdf) : fichiers.filter(x => !x.pdf).length >= PHOTOS_MAX) { dire(pdf ? "Un seul PDF à la fois." : `${PHOTOS_MAX} photos au plus.`, true); continue; }
    try { fichiers.push({ nom: f.name, pdf, data: pdf ? await base64(f) : await reduire(f) }); } catch (e) { dire(`« ${f.name} » n'a pas pu être lu.`, true); }
  }
  if ($("#ia-liste")) listeFichiers();
}
async function analyser() {
  if (occupe) return;
  const t = $("#ia-texte").value.trim(), lien = (t.match(/https?:\/\/[^\s<>"']+/) || [""])[0], seul = !!lien && t.replace(lien, "").trim().length < 40;
  if (!t && !fichiers.length) return dire("Colle d'abord l'annonce, ou ajoute un fichier.", true);
  if (seul && !conf.lienActif && !fichiers.length) return dire("Un lien ne suffit pas : ouvre l'annonce, copie toute la page et colle son texte ici.", true);
  const n = ouverture, bouton = $("[data-ia-go]"); occupe = true; bouton.disabled = true; garder(t); dire("Lecture de l'annonce… Compte jusqu'à une minute avec des photos.");
  try {
    const s = await session(); if (!s) { occupe = false; return connexion(); }
    const pdf = fichiers.find(x => x.pdf), q = await fetch(conf.supabaseUrl + "/functions/v1/importer-annonce", {
      method: "POST", headers: { "Content-Type": "application/json", apikey: conf.supabaseClePublique, Authorization: "Bearer " + s.access_token },
      body: JSON.stringify({ texte: seul ? "" : t, url: lien, photos: fichiers.filter(x => !x.pdf).map(x => ({ type: "image/jpeg", data: x.data })), pdf: pdf ? pdf.data : null }) });
    const rep = await q.json().catch(() => null);
    if (n !== ouverture || !$("#ia-texte")) return; // fenêtre fermée entre-temps
    if (!q.ok || !rep || !rep.champs) return dire(rep && rep.erreur && rep.erreur.message || "Le service ne répond pas. Réessaie dans un instant.", true);
    const A = rep.annonce, texte = A ? A.texte : seul ? "" : t, url = lien;
    const r = B.lireAnnonce({ url, host: B.hoteDe(url), texte, titre: A ? A.titre : "", photos: [] });
    if (A) { r.photos = A.photos || []; r.publieLe = r.publieLe || A.publieLe; }
    const f = fusionner(r, rep);
    if (!Object.keys(f.champs).length) return dire("Aucune donnée d'annonce trouvée dans ce contenu.", true);
    garder(""); fichiers = [];
    B.ouvrirRevue(f);
  } catch (e) { dire("Le service ne répond pas. Vérifie ton réseau et réessaie.", true); }
  finally { occupe = false; bouton.disabled = false; }
}
document.addEventListener("click", async e => {
  const c = s => e.target.closest && e.target.closest(s);
  if (c("[data-ia-ouvrir]")) ouvrir();
  else if (c("[data-ia-go]")) analyser();
  else if (c("[data-ia-oter]")) { fichiers.splice(+c("[data-ia-oter]").dataset.iaOter, 1); listeFichiers(); }
  else if (c("[data-ia-sortir]")) { await (await charger()).auth.signOut({ scope: "local" }); connexion(); }
});
document.addEventListener("change", e => { if (e.target.id === "ia-fich") { ajouter(Array.from(e.target.files)); e.target.value = ""; } });
document.addEventListener("submit", async e => {
  if (!e.target.matches("[data-ia-mail]")) return;
  e.preventDefault(); const b = e.target.querySelector("button"), email = $("#ia-mail").value.trim(); b.disabled = true;
  try {
    const { error } = await (await charger()).auth.signInWithOtp({ email, options: { emailRedirectTo: location.origin + location.pathname } });
    dire(error ? (error.status === 429 ? "Trop de demandes : réessaie dans quelques minutes." : "Le lien n'a pas pu être envoyé. Vérifie l'adresse.") : "Lien envoyé. Ouvre-le sur cet appareil : tu reviendras ici connecté.", !!error);
  } catch (x) { dire("Connexion impossible. Vérifie ton réseau.", true); }
  b.disabled = false;
});
// Retour depuis le lien reçu par e-mail
if (/[#&](access_token|error_description)=/.test(location.hash)) {
  const echec = /error_description=/.test(location.hash);
  charger().then(c => c.auth.getSession()).then(() => { if (echec) B.toast("Ce lien de connexion a expiré : demandes-en un nouveau."); history.replaceState(null, "", location.pathname + location.search); ouvrir(); }).catch(() => {});
}
})(typeof window === "undefined" ? {} : window);

/* Connexion et inscription : Google, e-mail et mot de passe, ou lien reçu par e-mail. Tout passe par Supabase Auth ; aucun mot de passe n'est gardé ni lu ici.
   Le même bloc sert dans une page et dans une fenêtre. Google n'apparaît que si le fournisseur est vraiment allumé dans Supabase. */
(function (racine) {
"use strict";
const conf = racine.BILAN_CONFIG || {}, B = racine.BilanLocatif, C = racine.BilanCompte;
if (!B || !C) return;
const { esc } = B, MIN = 8;
let email = "", google = null, avis = null; // email : gardé d'un écran à l'autre ; google : null tant que la réponse n'est pas connue ; avis : message à montrer sur le prochain écran

const style = document.createElement("style");
style.textContent = `
.cx{display:grid;gap:12px;max-width:420px}
.cx form{display:grid;gap:12px;margin:0}
.cx label{display:block;font-weight:600;font-size:13.5px}
.cx .txt{min-height:44px;font-size:16px}
.cx .btn{min-height:44px;font-size:14.5px;width:100%}
.cx .deux{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:12px}
.cx-g{font-weight:700}.cx-g svg{width:18px;height:18px}
.cx-ou{display:flex;align-items:center;gap:10px;color:var(--muted);font-size:13px}.cx-ou::before,.cx-ou::after{content:"";flex:1;border-top:1px solid var(--line)}
.cx-l{display:flex;flex-wrap:wrap;gap:8px 18px;font-size:13.5px}.cx-l .lnk{min-height:32px}
.cx-vrai fieldset{border:1px dashed var(--line);border-radius:12px;padding:14px;margin:10px 0 0;display:grid;gap:12px;opacity:.75;min-width:0}.cx-vrai summary{cursor:pointer;font-size:13.5px;min-height:32px}
.cx .msg{margin:0;font-size:14px}.cx .hint{margin:0;font-size:13px;color:var(--muted)}`;
document.head.appendChild(style);

const G = `<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="#4285F4" d="M23 12.3c0-.8-.1-1.6-.2-2.3H12v4.4h6.2a5.3 5.3 0 0 1-2.3 3.5v2.9h3.7c2.2-2 3.4-5 3.4-8.5z"/><path fill="#34A853" d="M12 23.5c3.1 0 5.7-1 7.6-2.8l-3.7-2.9c-1 .7-2.3 1.1-3.9 1.1-3 0-5.5-2-6.4-4.7H1.8v3A11.5 11.5 0 0 0 12 23.5z"/><path fill="#FBBC05" d="M5.6 14.2a6.9 6.9 0 0 1 0-4.4v-3H1.8a11.5 11.5 0 0 0 0 10.4z"/><path fill="#EA4335" d="M12 5.1c1.7 0 3.2.6 4.4 1.7l3.3-3.3A11.5 11.5 0 0 0 1.8 6.8l3.8 3C6.5 7.1 9 5.1 12 5.1z"/></svg>`;
const mail = () => `<div><label for="cx-mail">Adresse e-mail</label><input class="txt" id="cx-mail" name="email" type="email" autocomplete="email" inputmode="email" autocapitalize="off" spellcheck="false" required maxlength="200" value="${esc(email)}"></div>`;
const secret = (id, nom, neuf) => `<div><label for="${id}">${nom}</label><input class="txt" id="${id}" name="${id}" type="password" autocomplete="${neuf ? "new-password" : "current-password"}" required maxlength="72"${neuf ? ` minlength="${MIN}"` : ""}></div>`;
const lien = (mode, t) => `<button type="button" class="lnk" data-cx-mode="${mode}">${t}</button>`, bouton = t => `<button type="submit" class="btn primary">${t}</button>`, message = `<p class="msg cx-msg" role="status" aria-live="polite"></p>`;
const parGoogle = () => google ? `<button type="button" class="btn cx-g" data-cx-google>${G}Continuer avec Google</button><div class="cx-ou">ou</div>` : conf.googleAide ? `<button type="button" class="btn cx-g" disabled>${G}Continuer avec Google</button><p class="hint">${esc(conf.googleAide)}</p><div class="cx-ou">ou</div>` : "";
const ECRANS = {
  connexion: () => `${parGoogle()}<form data-cx-form="connexion">${mail()}${secret("cx-mdp", "Mot de passe")}${message}${bouton("Se connecter")}</form>
    <div class="cx-l">${lien("inscription", "Créer un compte")}${lien("oubli", "Mot de passe oublié")}${lien("lien", "Recevoir un lien par e-mail")}</div>`,
  inscription: () => `${parGoogle()}<form data-cx-form="inscription"><div class="deux"><div><label for="cx-prenom">Prénom</label><input class="txt" id="cx-prenom" autocomplete="given-name" required maxlength="60"></div><div><label for="cx-nom">Nom</label><input class="txt" id="cx-nom" autocomplete="family-name" required maxlength="60"></div></div>
    ${mail()}${secret("cx-mdp", "Mot de passe", true)}<p class="hint">Au moins ${MIN} caractères.</p>${secret("cx-mdp2", "Confirmer le mot de passe", true)}${message}${bouton("Créer mon compte")}</form>
    <div class="cx-l">${lien("connexion", "J'ai déjà un compte")}</div>`,
  oubli: () => `<p class="hint">Un e-mail permet de choisir un nouveau mot de passe.</p><form data-cx-form="oubli">${mail()}${message}${bouton("Recevoir l'e-mail")}</form><div class="cx-l">${lien("connexion", "Retour")}</div>`,
  lien: () => `<p class="hint">Un e-mail contient un lien qui connecte directement, sans mot de passe.</p><form data-cx-form="lien">${mail()}${message}${bouton("Recevoir le lien")}</form><div class="cx-l">${lien("connexion", "Utiliser un mot de passe")}</div>`,
  confirmer: () => `<p style="margin:0"><b>Vérifiez votre boîte mail.</b></p><p class="hint">Si cette adresse n'avait pas encore de compte, un message vient d'y partir : <b>${esc(email)}</b>. Ouvrez son lien sur cet appareil pour activer le compte. Il peut se trouver dans les indésirables.</p>${message}
    <div class="cx-l"><button type="button" class="lnk" data-cx-renvoyer>Renvoyer l'e-mail</button>${lien("connexion", "Se connecter")}</div>`,
  nouveau: () => `<form data-cx-form="nouveau">${secret("cx-mdp", "Nouveau mot de passe", true)}<p class="hint">Au moins ${MIN} caractères.</p>${secret("cx-mdp2", "Confirmer le mot de passe", true)}${message}${bouton("Enregistrer le mot de passe")}</form>`
};
/* Démonstration : aucun compte n'est simulé. On entre directement, et les vrais écrans sont montrés éteints. */
if (conf.demo) {
  const vrais = { connexion: ECRANS.connexion, inscription: ECRANS.inscription }, demo = mode => () => `<p style="margin:0"><b>Vous êtes dans la démonstration.</b></p><p class="hint">Elle ne demande ni adresse ni mot de passe. Tout reste dans ce navigateur, avec des annonces inventées et des réponses d'exemple.</p>${message}
    <button type="button" class="btn primary" data-cx-demo="1">Découvrir avec un exemple rempli</button><button type="button" class="btn" data-cx-demo="0">${racine.BilanDemo.commencee() ? "Reprendre où j'en étais" : "Commencer avec un espace vide"}</button>
    <details class="cx-vrai"><summary>Voir le vrai écran de ${mode === "inscription" ? "création de compte" : "connexion"}</summary><fieldset disabled><p class="hint">Aperçu éteint. Sur le vrai site, la connexion passe par Supabase et ces champs fonctionnent.</p><button type="button" class="btn cx-g">${G}Continuer avec Google</button><div class="cx-ou">ou</div>${vrais[mode]()}</fieldset></details>
    <div class="cx-l">${mode === "inscription" ? lien("connexion", "Voir l'écran de connexion") : lien("inscription", "Voir l'écran de création de compte")}</div>`;
  ECRANS.connexion = demo("connexion"); ECRANS.inscription = demo("inscription");
}
const dire = (z, t, err) => { const m = z && z.querySelector(".cx-msg"); if (m) { m.className = "msg cx-msg" + (err ? " err" : ""); m.textContent = t; } };
function poser(z, mode) {
  z.dataset.cx = mode; z.innerHTML = ECRANS[mode](); if (avis) { dire(z, avis[0], avis[1]); avis = null; }
  if (google === null && !conf.googleAide && !conf.demo) sonder().then(() => { if (google && z.isConnected && z.querySelector("form") && ["connexion", "inscription"].includes(z.dataset.cx) && !z.querySelector("[data-cx-google]")) z.insertAdjacentHTML("afterbegin", parGoogle()); });
}
/* Ce que Supabase accepte vraiment : un bouton Google qui mènerait à une erreur n'est jamais montré. */
async function sonder() {
  try { const q = await fetch(conf.supabaseUrl + "/auth/v1/settings", { headers: { apikey: conf.supabaseClePublique } }), d = await q.json(); google = !!(d.external && d.external.google); } catch (e) { google = false; }
}
const bloc = mode => `<div class="cx" data-cx="${mode}">${ECRANS[mode]()}</div>`;
function animer(racineBloc, mode, alerte) { const z = racineBloc.querySelector(".cx"); if (!z) return; if (alerte) avis = [alerte, true]; poser(z, mode || z.dataset.cx); }

const ERREURS = {
  invalid_credentials: "Adresse ou mot de passe incorrect.", email_not_confirmed: "Cette adresse n'est pas encore confirmée : ouvrez le lien reçu par e-mail.", weak_password: "Ce mot de passe est trop simple. Choisissez-en un plus long, qui ne sert nulle part ailleurs.",
  same_password: "C'est déjà votre mot de passe actuel.", over_email_send_rate_limit: "Trop d'e-mails demandés. Réessayez dans une heure.", over_request_rate_limit: "Trop de tentatives. Réessayez dans quelques minutes.", signup_disabled: "Les inscriptions sont fermées pour le moment.",
  email_address_invalid: "Cette adresse e-mail n'est pas acceptée.", email_address_not_authorized: "Le service d'e-mails n'est pas encore ouvert aux nouvelles adresses.", user_already_exists: "", reauthentication_needed: "Par sécurité, déconnectez-vous puis reconnectez-vous avant de changer le mot de passe."
};
const clair = e => ERREURS[e.code] || (e.status === 429 ? ERREURS.over_request_rate_limit : e.status ? "Cela n'a pas marché. Vérifiez les informations et réessayez." : "Connexion impossible. Vérifiez votre réseau et réessayez.");
const retour = () => location.origin + location.pathname;
/* Connecté : la fenêtre reprend ce qui était demandé, la page mène au tableau de bord. */
const reussi = z => { const fenetre = !!z.closest("#dialog"); racine.dispatchEvent(new CustomEvent("bilan-connexion", { detail: { fenetre } })); if (fenetre) C.reprendre(); };

const ACTIONS = {
  async connexion(a, z, v) { const { error } = await a.signInWithPassword({ email, password: v("cx-mdp") }); if (error) throw error; reussi(z); },
  async inscription(a, z, v) {
    const { data, error } = await a.signUp({ email, password: v("cx-mdp"), options: { emailRedirectTo: retour(), data: { prenom: v("cx-prenom").trim(), nom: v("cx-nom").trim() } } });
    if (error && error.code !== "user_already_exists") throw error;
    if (data && data.session) return reussi(z); // confirmation par e-mail désactivée dans Supabase
    C.noterRetour(); poser(z, "confirmer");
  },
  async oubli(a, z) { const { error } = await a.resetPasswordForEmail(email, { redirectTo: retour() }); if (error) throw error; dire(z, "Si un compte existe à cette adresse, l'e-mail vient de partir. Ouvrez son lien sur cet appareil."); },
  async lien(a, z) { const { error } = await a.signInWithOtp({ email, options: { emailRedirectTo: retour() } }); if (error) throw error; C.noterRetour(); dire(z, "Lien envoyé. Ouvrez-le sur cet appareil pour revenir ici, déjà connecté."); },
  async nouveau(a, z, v) { const { error } = await a.updateUser({ password: v("cx-mdp") }); if (error) throw error; B.fermer(); B.toast("Mot de passe enregistré."); racine.dispatchEvent(new CustomEvent("bilan-connexion", { detail: { fenetre: false, mdp: true } })); }
};
document.addEventListener("submit", async ev => {
  const f = ev.target; if (!f.matches("[data-cx-form]")) return; ev.preventDefault();
  const z = f.closest(".cx"), v = id => f.querySelector("#" + id).value, b = f.querySelector("[type=submit]"); if (b.disabled) return;
  if (f.querySelector("#cx-mail")) email = v("cx-mail").trim();
  if (f.querySelector("#cx-mdp2")) { if (v("cx-mdp").length < MIN) return dire(z, `Le mot de passe doit faire au moins ${MIN} caractères.`, true); if (v("cx-mdp") !== v("cx-mdp2")) return dire(z, "Les deux mots de passe sont différents.", true); }
  b.disabled = true; dire(z, "Un instant…");
  try { await ACTIONS[f.dataset.cxForm]((await C.charger()).auth, z, v); } catch (e) { dire(z, clair(e || {}), true); }
  b.disabled = false;
});
document.addEventListener("click", async ev => {
  const c = s => ev.target.closest && ev.target.closest(s), z = c(".cx"); let b; if (!z) return;
  if (b = c("[data-cx-demo]")) { z.querySelectorAll("[data-cx-demo]").forEach(x => x.disabled = true); dire(z, "Un instant…"); await racine.BilanDemo.entrer(b.dataset.cxDemo === "1"); return reussi(z); }
  if (b = c("[data-cx-mode]")) { const m = z.querySelector("#cx-mail"); if (m) email = m.value.trim(); poser(z, b.dataset.cxMode); const i = z.querySelector("input"); if (i) i.focus(); return; }
  if (b = c("[data-cx-google]")) {
    b.disabled = true; C.noterRetour();
    try { const { error } = await (await C.charger()).auth.signInWithOAuth({ provider: "google", options: { redirectTo: retour() } }); if (error) throw error; } catch (e) { b.disabled = false; dire(z, clair(e || {}), true); }
    return;
  }
  if (b = c("[data-cx-renvoyer]")) {
    b.disabled = true; try { const { error } = await (await C.charger()).auth.resend({ type: "signup", email, options: { emailRedirectTo: retour() } }); if (error) throw error; dire(z, "E-mail renvoyé."); } catch (e) { dire(z, clair(e || {}), true); }
    b.disabled = false;
  }
});
function fenetre(titre, mode, alerte) {
  B.openModal(B.mHead(titre) + bloc(mode || "connexion") + (mode === "nouveau" ? "" : `<p class="note">Le simulateur et le copier-coller d'une annonce restent gratuits et sans compte.</p>`));
  animer(document.querySelector("#dialog"), mode, alerte);
}
racine.BilanConnexion = { bloc, animer, fenetre };
})(typeof window === "undefined" ? {} : window);

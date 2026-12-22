/* Assistant immobilier : la conversation, et le résumé du projet que la personne peut corriger à tout moment.
   Le serveur contrôle ce que l'IA propose et enregistre. Si l'IA ne répond pas, le résumé se remplit à la main. */
(function (racine) {
"use strict";
const conf = racine.BILAN_CONFIG || {}, B = racine.BilanLocatif, C = racine.BilanCompte;
if (!conf.assistantActif || !B || !C) return;
const { esc } = B, $ = s => document.querySelector("#dialog " + s), TITRE = "Assistant immobilier", MAX = 2000;
const tel = () => matchMedia("(max-width:760px)").matches;
const ACCUEIL = `Bonjour ! Je suis l'assistant de Bilan Locatif, une intelligence artificielle.\n\nQuel est votre projet immobilier aujourd'hui ? Expliquez-le simplement, avec vos mots : je pose ensuite mes questions une par une.`;
const DEPARTS = ["Je veux acheter pour louer", "Je veux acheter pour y habiter", "J'ai un autre projet"];
const IMPORTANCES = { indispensable: "Indispensable", important: "Important", souhaite: "Souhaité" };
const GROUPES = [["Le projet", ["objectif", "horizon", "risque"]], ["Le lieu", ["zones", "rayon", "lieu_travail", "trajet_max", "mode_trajet", "proximite"]], ["Le budget", ["budget_max", "budget_min", "apport", "financement"]],
  ["Le bien", ["type_bien", "surface_min", "surface_max", "pieces_min", "chambres_min", "foyer", "exterieur", "stationnement", "etat", "travaux"]],
  ["La location", ["type_location", "rendement_min", "cashflow_min", "gestion", "detention", "fiscalite"]], ["Vos préférences", ["redhibitoires", "preferences"]]];
let E = null, vue = 0, attente = null, edition = "", panneau = "conversation", brouillon = "", souci = null, refuses = [];
/* E : dernier état reçu du serveur ; vue : numéro de la fenêtre ouverte ; attente : message en cours d'envoi ; souci : { texte, renvoi } */

const style = document.createElement("style");
style.textContent = `
.dialog:has(.as){display:flex;flex-direction:column;overflow:hidden}
.as{display:grid;grid-template-columns:minmax(0,1fr) minmax(300px,380px);gap:18px;height:min(720px,calc(100vh - 110px));min-height:0}
.as-onglets{display:none}
.as-conv,.as-resume{min-height:0;min-width:0;display:flex;flex-direction:column}
.as-fil{flex:1;overflow:auto;display:flex;flex-direction:column;gap:10px;padding:4px 6px 12px 0;overscroll-behavior:contain}
.as-m{max-width:min(85%,60ch);padding:11px 14px;border-radius:16px;white-space:pre-line;overflow-wrap:anywhere;line-height:1.5;background:var(--surface-3);align-self:flex-start;border-bottom-left-radius:5px}
.as-m.moi{align-self:flex-end;background:var(--accent);color:var(--on-accent);border-radius:16px 16px 5px 16px}
.as-m.err{background:var(--neg-soft);color:var(--ink)}
.as-choix{display:flex;flex-wrap:wrap;gap:8px}
.as-choix .btn{white-space:normal;text-align:left;border-radius:18px;border-color:var(--accent);color:var(--accent-ink)}
.as-attend span{display:inline-block;width:7px;height:7px;margin-right:4px;border-radius:50%;background:var(--muted);animation:as-p 1.2s infinite}
.as-attend span:nth-child(2){animation-delay:.2s}.as-attend span:nth-child(3){animation-delay:.4s}
@keyframes as-p{0%,60%,100%{opacity:.25}30%{opacity:1}}
@media (prefers-reduced-motion:reduce){.as-attend span{animation:none}}
.as-form{display:flex;gap:8px;align-items:flex-end;border-top:1px solid var(--line);padding-top:12px}
.as-form .txt{margin:0;min-height:46px;max-height:140px;resize:none;flex:1}
.as-form .btn{min-height:46px}
.as-conv .hint,.as-resume .hint{max-width:none}
.as-resume{overflow:auto;background:var(--surface-2);border:1px solid var(--line);border-radius:12px;padding:14px;overscroll-behavior:contain}
.as-resume h3{font-family:var(--f-display);font-size:16px;margin:0 0 8px}
.as-resume h4{font-size:12.5px;color:var(--muted);margin:16px 0 2px}
.as-resume label{font-size:13px;font-weight:600;display:block}
.as-l{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:2px 10px;align-items:start;padding:9px 0;border-bottom:1px solid var(--line)}
.as-l b{display:block;overflow-wrap:anywhere}
.as-l small{color:var(--muted);font-size:12.5px}
.as-l .as-c{grid-column:1/-1;display:flex;gap:8px;align-items:center;flex-wrap:wrap;color:var(--warn);font-size:12.5px;font-weight:600}
.as-e{display:grid;gap:10px;padding:12px;margin:8px 0;border:1px solid var(--accent);border-radius:10px;background:var(--surface)}
.as-e .ctas,.as-resume .ctas{margin-top:4px}
.as-al{background:var(--warn-soft);color:var(--ink);border-radius:10px;padding:9px 12px;margin:8px 0;font-size:13.5px}
.as-plus{display:flex;flex-wrap:wrap;gap:7px;margin-top:10px}
.as-resume summary{cursor:pointer;font-weight:600;margin-top:16px}
.as-bulle{position:fixed;right:20px;bottom:20px;z-index:40;display:inline-flex;align-items:center;gap:8px;border:0;border-radius:999px;padding:13px 18px;font:inherit;font-weight:700;cursor:pointer;background:var(--accent);color:var(--on-accent);box-shadow:0 8px 26px rgba(8,15,25,.28)}
.as-bulle:hover{filter:brightness(1.08)}
.as-bulle svg{width:20px;height:20px}
@media print{.as-bulle{display:none}}
@media (max-width:760px){
  .as-bulle{right:max(14px,env(safe-area-inset-right,0px));bottom:calc(var(--nav-h) + env(safe-area-inset-bottom,0px) + 14px);padding:14px}
  .as-bulle span{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
  .as{grid-template-columns:minmax(0,1fr);grid-template-rows:auto minmax(0,1fr);gap:10px;height:calc(100vh - 150px);height:calc(100dvh - 150px)}
  .as-onglets{display:grid;grid-template-columns:1fr 1fr;gap:4px;background:var(--surface-3);border-radius:12px;padding:4px}
  .as-onglets button{border:0;border-radius:9px;min-height:42px;background:none;color:var(--muted);font:inherit;font-weight:700;cursor:pointer}
  .as-onglets button[aria-selected=true]{background:var(--surface);color:var(--ink)}
  .as[data-panneau=conversation] .as-resume,.as[data-panneau=resume] .as-conv{display:none}
  .as-m{max-width:90%}
}`;
document.head.appendChild(style);

const dite = (message, code) => Object.assign(new Error(message), { dite: true, code });
async function serveur(corps) {
  let s; try { s = await C.session(); } catch (e) { throw dite("Connexion impossible. Vérifiez votre réseau et réessayez."); }
  if (!s) throw dite("Votre connexion a expiré. Reconnectez-vous pour continuer.", "connexion");
  let q, rep = null;
  try { q = await fetch(conf.supabaseUrl + "/functions/v1/assistant", { method: "POST", headers: { "Content-Type": "application/json", apikey: conf.supabaseClePublique, Authorization: "Bearer " + s.access_token }, body: JSON.stringify(corps) }); rep = await q.json(); }
  catch (e) { if (!q) throw dite("Le service ne répond pas. Vérifiez votre réseau et réessayez."); }
  if (q.status === 401) throw dite("Votre connexion a expiré. Reconnectez-vous pour continuer.", "connexion");
  if (!q.ok || !rep) throw dite(rep && rep.erreur && rep.erreur.message || "Le service ne répond pas. Réessayez dans un instant.", rep && rep.erreur && rep.erreur.code);
  return rep;
}
const ouverte = v => v === vue && !!$(".as");

async function ouvrirEcran(s, projet) {
  const v = ++vue; edition = ""; souci = null; refuses = []; if (!projet) panneau = "conversation";
  B.openModal(B.mHead(TITRE) + `<p class="hint" data-as-charge>Ouverture de votre projet…</p>`, { large: true });
  try {
    const r = await serveur({ action: "ouvrir", projet: projet || undefined }); if (v !== vue || !$("[data-as-charge]")) return;
    E = r; dessiner();
  } catch (e) {
    if (v !== vue || !$("[data-as-charge]")) return;
    B.openModal(B.mHead(TITRE) + `<p class="msg err">${esc(e.message)}</p><div class="ctas"><button type="button" class="btn primary" data-as-ouvrir>${e.code === "connexion" ? "Me reconnecter" : "Réessayer"}</button></div>`);
  }
}
function dessiner() {
  B.openModal(B.mHead(TITRE) + `<div class="as" data-panneau="${panneau}">
    <div class="as-onglets" role="tablist"><button type="button" role="tab" data-as-onglet="conversation" aria-selected="${panneau === "conversation"}">Conversation</button><button type="button" role="tab" data-as-onglet="resume" aria-selected="${panneau === "resume"}">Votre projet</button></div>
    <section class="as-conv" aria-label="Conversation"><div class="as-fil" role="log" aria-live="polite" tabindex="0"></div>
      ${E.ia ? `<form class="as-form" data-as-form><textarea class="txt" id="as-texte" rows="1" maxlength="${MAX}" placeholder="Écrivez votre message" aria-label="Votre message"${tel() ? "" : ` autofocus`}></textarea><button type="submit" class="btn primary">Envoyer</button></form>` : ""}
      <p class="hint">Une IA peut se tromper : vérifiez le résumé. Vos messages passent par notre serveur et par Anthropic, le fournisseur d'IA. N'écrivez pas d'information sensible.</p></section>
    <section class="as-resume" aria-label="Votre projet"></section></div>`, { large: true });
  fil(); resume();
  const t = $("#as-texte"); if (t) { t.value = brouillon; if (tel()) document.activeElement && document.activeElement.blur(); else t.focus(); }
}
const bulle = (texte, qui) => `<div class="as-m${qui ? " " + qui : ""}">${esc(texte)}</div>`;
function fil() {
  const z = $(".as-fil"); if (!z) return; const M = E.messages, der = M[M.length - 1], libre = E.ia && !attente && !souci;
  const choix = !libre ? [] : !M.length ? (E.projet.parcours ? [] : DEPARTS) : der.auteur === "assistant" ? der.choix || [] : [];
  z.innerHTML = bulle(ACCUEIL) + M.map(m => bulle(m.texte, m.auteur === "personne" ? "moi" : "")).join("")
    + (attente && attente.projet === E.projet.id ? bulle(attente.texte, "moi") + `<div class="as-m as-attend" role="status" aria-label="L'assistant écrit"><span></span><span></span><span></span></div>` : "")
    + (refuses.length ? `<div class="as-al">Non modifié, faute de certitude : ${esc(refuses.map(k => E.champs[k].nom.toLowerCase()).join(", "))}. Précisez-le dans un message, ou changez-le dans le résumé.</div>` : "")
    + (souci ? `<div class="as-m err">${esc(souci.texte)}</div><div class="as-choix">${souci.renvoi ? `<button type="button" class="btn sm" data-as-renvoi>Réessayer</button>` : ""}<button type="button" class="btn sm" data-as-main>Remplir le résumé à la main</button></div>` : "")
    + (!E.ia ? `<div class="as-m err">La conversation n'est pas encore activée. Vous pouvez déjà décrire votre projet dans le résumé.</div><div class="as-choix"><button type="button" class="btn sm" data-as-main>Remplir le résumé à la main</button></div>` : "")
    + (choix.length ? `<div class="as-choix">${choix.map(c => `<button type="button" class="btn sm" data-as-choix="${esc(c)}">${esc(c)}</button>`).join("")}</div>` : "");
  z.scrollTop = z.scrollHeight;
  const b = $("[data-as-form] button"); if (b) b.disabled = !!attente;
}

const lisible = (k, v) => { const c = E.champs[k]; return c.genre === "choix" ? c.choix[v] || v : c.genre === "nombre" ? B.nf(2).format(v) + (c.unite ? " " + c.unite : "") : v; };
const utile = k => E.champs[k] && (!E.champs[k].pour || E.champs[k].pour === E.projet.parcours);
function formulaire(k) {
  const c = E.champs[k], x = E.projet.criteres[k], v = x ? x.valeur : "", imp = x ? x.importance : c.defaut;
  return `<form class="as-e" data-as-edit="${k}" novalidate><div><label for="as-v">${esc(c.nom)}${c.unite ? ` (${c.unite})` : ""}</label>${c.genre === "choix" ? `<select class="selbox" id="as-v">${Object.entries(c.choix).map(([a, t]) => `<option value="${a}"${a === v ? " selected" : ""}>${esc(t)}</option>`).join("")}</select>` : `<input class="txt" id="as-v" maxlength="300"${c.genre === "nombre" ? ` inputmode="${c.min < 0 ? "text" : "decimal"}"` : ""} value="${esc(c.genre === "nombre" && v !== "" ? String(v).replace(".", ",") : String(v))}">`}</div>
    ${k === "redhibitoires" ? "" : `<div><label for="as-i">Importance</label><select class="selbox" id="as-i">${Object.entries(IMPORTANCES).map(([a, t]) => `<option value="${a}"${a === imp ? " selected" : ""}>${t}</option>`).join("")}</select></div>`}
    <p class="msg err" role="alert" hidden></p><div class="ctas"><button type="submit" class="btn sm primary">Enregistrer</button><button type="button" class="btn sm" data-as-annuler>Annuler</button>${x ? `<button type="button" class="btn sm danger" data-as-retirer="${k}">Retirer</button>` : ""}</div></form>`;
}
function ligne(k) {
  if (edition === k) return formulaire(k); const x = E.projet.criteres[k];
  return `<div class="as-l"><div><small>${esc(E.champs[k].nom)}${IMPORTANCES[x.importance] ? " · " + IMPORTANCES[x.importance].toLowerCase() : ""}</small><b>${esc(lisible(k, x.valeur))}</b></div><button type="button" class="lnk" data-as-modifier="${k}" aria-label="Modifier : ${esc(E.champs[k].nom)}">Modifier</button>${x.origine === "deduit" ? `<div class="as-c">Déduit par l'IA, à confirmer <button type="button" class="btn sm" data-as-confirmer="${k}">Confirmer</button></div>` : ""}</div>`;
}
function resume() {
  const z = $(".as-resume"); if (!z) return; const P = E.projet, haut = z.scrollTop, noms = L => L.map(k => E.champs[k].nom.toLowerCase()).join(", ");
  const saisie = edition && $("#as-v") && $("[data-as-edit]").dataset.asEdit === edition ? [$("#as-v").value, $("#as-i") && $("#as-i").value] : null; // une réponse arrivée pendant la saisie ne l'efface pas
  const plein = GROUPES.map(([t, L]) => [t, L.filter(k => utile(k) && P.criteres[k])]).filter(([, L]) => L.length), vides = GROUPES.flatMap(([, L]) => L).filter(k => utile(k) && !P.criteres[k]);
  const essentiel = P.bilan.manque.length ? `Pour l'essentiel, il manque : ${noms(P.bilan.manque)}.` : !P.parcours ? "Il manque le type de projet." : P.bilan.pret ? "L'essentiel est là. Tout le reste est facultatif." : "L'essentiel est là : confirmez ce que l'IA a déduit.";
  z.innerHTML = `<h3>Votre projet</h3>${E.projets.length > 1 ? `<label for="as-projet">Projet affiché</label><select class="selbox" id="as-projet">${E.projets.map(p => `<option value="${esc(p.id)}"${p.id === P.id ? " selected" : ""}>${esc(titre(p))}</option>`).join("")}</select>` : ""}
    <label for="as-parcours" style="margin-top:10px">Type de projet</label><select class="selbox" id="as-parcours">${P.parcours ? "" : `<option value="">À préciser</option>`}${Object.entries(E.parcours).map(([k, t]) => `<option value="${k}"${k === P.parcours ? " selected" : ""}>${esc(t)}</option>`).join("")}</select>
    ${P.parcours === "autre" ? `<p class="hint">Ce type de projet n'a pas encore ses propres questions : seules les grandes lignes sont notées.</p>` : ""}<p class="hint" data-as-bilan>${esc(essentiel)}</p>${P.bilan.alertes.map(a => `<div class="as-al">${esc(a)}</div>`).join("")}
    ${plein.map(([t, L]) => `<h4>${t}</h4>${L.map(ligne).join("")}`).join("")}
    <h4>Ajouter une information</h4>${edition && vides.includes(edition) ? formulaire(edition) : ""}<div class="as-plus">${vides.filter(k => k !== edition).map(k => `<button type="button" class="btn sm" data-as-modifier="${k}">${esc(E.champs[k].nom)}</button>`).join("")}</div>
    <details${z.querySelector("details") && z.querySelector("details").open ? " open" : ""}><summary>Mes projets et mes données</summary><div class="ctas"><button type="button" class="btn sm" data-as-nouveau>Nouveau projet</button><button type="button" class="btn sm" data-as-telecharger>Télécharger mes données</button></div>
      <div class="ctas"><button type="button" class="btn sm danger" data-as-effacer>Effacer la conversation</button><button type="button" class="btn sm danger" data-as-supprimer>Supprimer ce projet</button></div></details><p class="msg" data-as-msg aria-live="polite"></p>`;
  if (saisie && $("#as-v")) { $("#as-v").value = saisie[0]; if ($("#as-i")) $("#as-i").value = saisie[1]; }
  z.scrollTop = haut;
}
const titre = p => [E.parcours[p.parcours] || "Projet à préciser", p.criteres.zones && p.criteres.zones.valeur].filter(Boolean).join(", ").slice(0, 70);
const dire = (t, err) => { const m = $("[data-as-msg]"); if (m) { m.className = "msg" + (err ? " err" : ""); m.textContent = t; } };
function poser(p) { E.projet = p; const i = E.projets.findIndex(x => x.id === p.id); if (i < 0) E.projets.unshift(p); else E.projets[i] = p; }

async function envoyer(texte) {
  texte = texte.trim(); if (!texte || attente) return;
  const a = attente = { projet: E.projet.id, texte }; souci = null; refuses = []; brouillon = ""; if ($("#as-texte")) $("#as-texte").value = $("#as-texte").style.height = ""; fil();
  let r = null, err = null; try { r = await serveur({ action: "message", projet: a.projet, texte }); } catch (e) { err = e; }
  attente = null;
  if (!E || E.projet.id !== a.projet || !$(".as")) return; // fenêtre fermée ou autre projet : la réponse est enregistrée, elle s'affichera à la prochaine ouverture
  if (err) {
    souci = { texte: err.message, renvoi: ["quota", "plafond", "ia", "connexion"].includes(err.code) ? "" : texte };
    if (!souci.renvoi) { brouillon = brouillon || texte; const t = $("#as-texte"); if (t && !t.value) t.value = brouillon; } // rien de ce qui a été écrit n'est perdu
    return fil();
  }
  E.messages.push({ auteur: "personne", texte, choix: [] }, r.message); refuses = r.refuses; poser(r.projet); fil(); resume();
}
async function modifier(champ, valeur, importance) {
  const v = vue, id = E.projet.id;
  try { const r = await serveur({ action: "modifier", projet: id, champ, valeur, importance }); if (!ouverte(v) || E.projet.id !== id) return; if (edition === champ) edition = ""; poser(r.projet); resume(); fil(); }
  catch (e) {
    if (!ouverte(v)) return; const m = $("[data-as-edit] .msg");
    if (m && edition === champ) { m.hidden = false; m.textContent = e.message; } else { resume(); dire(e.message, true); }
  }
}
function confirmer(bouton, texte, action) {
  const z = document.createElement("div"), zone = bouton.closest(".ctas"); z.innerHTML = `<p class="hint">${texte}</p><div class="ctas"><button type="button" class="btn sm danger">Oui, supprimer</button><button type="button" class="btn sm">Annuler</button></div>`;
  const [oui, non] = z.querySelectorAll("button"); zone.hidden = true; zone.after(z);
  non.onclick = () => { z.remove(); zone.hidden = false; };
  oui.onclick = async () => { oui.disabled = non.disabled = true; try { await action(); } catch (e) { z.remove(); zone.hidden = false; dire(e.dite ? e.message : "Cela n'a pas marché. Réessayez.", true); } };
}
async function telecharger() {
  try {
    const c = await C.charger(), sortie = { app: "bilan-locatif", contenu: "assistant immobilier" };
    for (const t of ["projets", "messages", "criteres_historique", "echanges_ia"]) {
      sortie[t] = [];
      for (let i = 0; ; i += 1000) { const { data, error } = await c.from(t).select("*").order("id").range(i, i + 999); if (error) throw error; sortie[t].push(...data); if (data.length < 1000) break; }
    }
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([JSON.stringify(sortie, null, 1)], { type: "application/json" })); a.download = "bilan-locatif-projets.json";
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  } catch (e) { dire("Téléchargement impossible. Vérifiez votre connexion.", true); }
}
const montrer = p => { panneau = p; const z = $(".as"); z.dataset.panneau = p; for (const b of z.querySelectorAll("[data-as-onglet]")) b.setAttribute("aria-selected", b.dataset.asOnglet === p); if (p === "conversation") fil(); };

const ouvrir = () => C.avecCompte("assistant");
document.addEventListener("click", async ev => {
  const c = s => ev.target.closest && ev.target.closest(s); let b;
  if (c("[data-as-ouvrir]")) return ouvrir();
  if (!c(".as")) return;
  if (b = c("[data-as-onglet]")) return montrer(b.dataset.asOnglet);
  if (b = c("[data-as-choix]")) return envoyer(b.dataset.asChoix);
  if (c("[data-as-renvoi]")) return envoyer(souci.renvoi);
  if (c("[data-as-main]")) { montrer("resume"); const s = $("#as-parcours"); if (s) s.focus(); return; }
  if (b = c("[data-as-modifier]")) { edition = b.dataset.asModifier; resume(); const i = $("#as-v"); if (i) { i.focus(); i.closest("form").scrollIntoView({ block: "nearest" }); } return; }
  if (c("[data-as-annuler]")) { edition = ""; return resume(); }
  if (b = c("[data-as-retirer]")) { b.disabled = true; return modifier(b.dataset.asRetirer, null); }
  if (b = c("[data-as-confirmer]")) { b.disabled = true; const x = E.projet.criteres[b.dataset.asConfirmer]; return modifier(b.dataset.asConfirmer, x.valeur, x.importance); }
  if (c("[data-as-telecharger]")) return telecharger();
  if (b = c("[data-as-nouveau]")) {
    b.disabled = true; const v = vue;
    try { const r = await serveur({ action: "creer" }); if (!ouverte(v)) return; poser(r.projet); E.messages = []; edition = ""; souci = null; panneau = "conversation"; dessiner(); } catch (e) { b.disabled = false; dire(e.message, true); }
    return;
  }
  if (b = c("[data-as-effacer]")) return confirmer(b, "Effacer toute la conversation de ce projet ? Le résumé est gardé.", async () => { const v = vue; await serveur({ action: "effacer", projet: E.projet.id }); if (!ouverte(v)) return; E.messages = []; souci = null; fil(); resume(); dire("La conversation est effacée."); });
  if (b = c("[data-as-supprimer]")) return confirmer(b, "Supprimer ce projet, sa conversation et son historique ? C'est définitif.", async () => { const v = vue; await serveur({ action: "supprimer", projet: E.projet.id }); if (ouverte(v)) await ouvrirEcran(); });
});
document.addEventListener("change", ev => {
  if (!ev.target.closest(".as")) return;
  if (ev.target.id === "as-projet") { const p = panneau; ouvrirEcran(null, ev.target.value); panneau = p; }
  else if (ev.target.id === "as-parcours" && ev.target.value) modifier("parcours", ev.target.value);
});
document.addEventListener("input", ev => { if (ev.target.id === "as-texte") { brouillon = ev.target.value; ev.target.style.height = "auto"; ev.target.style.height = ev.target.scrollHeight + 2 + "px"; } });
document.addEventListener("keydown", ev => { if (ev.target.id === "as-texte" && ev.key === "Enter" && !ev.shiftKey && !ev.isComposing && !tel()) { ev.preventDefault(); envoyer(ev.target.value); } });
document.addEventListener("submit", ev => {
  if (ev.target.matches("[data-as-form]")) { ev.preventDefault(); envoyer($("#as-texte").value); }
  else if (ev.target.matches("[data-as-edit]")) { ev.preventDefault(); const k = ev.target.dataset.asEdit; ev.target.querySelector("[type=submit]").disabled = true; modifier(k, $("#as-v").value, $("#as-i") ? $("#as-i").value : undefined).then(() => { const b = $("[data-as-edit] [type=submit]"); if (b) b.disabled = false; }); }
});

const lanceur = document.createElement("button"); lanceur.type = "button"; lanceur.className = "as-bulle"; lanceur.dataset.asOuvrir = "";
lanceur.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h16v11H10l-5 4v-4H4z" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"/></svg><span>Assistant immobilier</span>`;
document.body.appendChild(lanceur);
C.ecrans.assistant = { titre: TITRE, ouvrir: s => ouvrirEcran(s) };
racine.BilanAssistant = { ouvrir };
})(typeof window === "undefined" ? {} : window);

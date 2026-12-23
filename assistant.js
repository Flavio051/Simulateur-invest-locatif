/* Assistant immobilier : la conversation, et le résumé du projet que la personne peut corriger à tout moment.
   Le serveur contrôle ce que l'IA propose et enregistre. Si l'IA ne répond pas, le résumé se remplit à la main. */
(function (racine) {
"use strict";
const conf = racine.BILAN_CONFIG || {}, B = racine.BilanLocatif, C = racine.BilanCompte;
if (!conf.assistantActif || !B || !C) return;
const { esc } = B, $ = s => document.querySelector("#dialog " + s), TITRE = "Assistant immobilier", MAX = 2000;
const tel = () => matchMedia("(max-width:760px)").matches;
const ACCUEIL = `Bonjour ! Je suis l'assistant de Bilan Locatif, une intelligence artificielle.\n\nQuel est votre projet immobilier aujourd'hui ? Expliquez-le simplement, avec vos mots : je pose ensuite mes questions une par une.`;
const DEPARTS = ["Je veux acheter pour louer", "Je veux acheter pour y habiter", "Je cherche une résidence secondaire", "Je veux me constituer un patrimoine", "Je cherche un terrain", "Je cherche un local pour mon activité", "Je veux vendre un bien"];
const IMPORTANCES = { indispensable: "Indispensable", important: "Important", souhaite: "Souhaité" };
const GROUPES = [["Le projet", ["objectif", "strategie", "operation", "activite", "projet_terrain", "horizon", "detention", "risque", "accompagnement"]], ["Le lieu", ["zones", "rayon", "lieu_travail", "trajet_max", "mode_trajet", "proximite"]], ["Le budget", ["budget_max", "budget_min", "loyer_max", "prix_souhaite", "apport", "financement"]],
  ["Le bien", ["type_bien", "surface_bien", "pieces_bien", "surface_min", "surface_max", "terrain_min", "terrain_max", "constructible", "viabilise", "acces", "pieces_min", "chambres_min", "foyer", "usage", "emplacement", "postes", "visibilite", "exterieur", "stationnement", "livraison", "stockage", "equipements", "reglementation", "etat", "travaux", "documents"]],
  ["La location", ["type_location", "location_saison", "rendement_min", "cashflow_min", "gestion", "fiscalite"]], ["Vos préférences", ["redhibitoires", "diversification", "preferences"]]];
const GROUPES_BIENS = [["exact", "Correspondent à vos critères indispensables"], ["verifier", "À vérifier : une information indispensable manque"], ["partiel", "Correspondance partielle"]];
const GROUPES_VENTE = { exact: "Annonces proches de votre bien", verifier: "Une information manque pour comparer", partiel: "Annonces moins comparables" };
/* Résultats gardés en mémoire par projet, avec les critères utilisés : revenir sur l'écran ne relance pas de recherche. */
const recherches = {}, POSITION = {};
/* Par projet : suivis = { référence: { statut, commentaire, loyer } } ; favoris = { biens, pour } relus chez le fournisseur ; etudes = biens analysés à l'écran ;
   sujets = biens joints aux messages ; parle = la simulation affichée est jointe aux messages ; loyers saisis. fiches : annonces complètes déjà lues. */
const suivis = {}, favoris = {}, etudes = {}, sujets = {}, loyers = {}, fiches = {}, secteurs = {}, parle = {}, analyses = {}; // analyses : les plus récentes, relues sur le serveur
/* La page « Votre projet immobilier » (espace.js) se redessine à chaque changement. */
const signaler = () => racine.dispatchEvent(new Event("bilan-assistant"));
let onglet = "resultats", charge = false, tri = "note";
let E = null, vue = 0, attente = null, edition = "", cherche = false, panneau = "conversation", brouillon = "", souci = null, refuses = [];
/* E : dernier état reçu du serveur ; vue : numéro de la fenêtre ouverte ; attente : message en cours d'envoi ; souci : { texte, renvoi } */

const style = document.createElement("style");
style.textContent = `
.dialog:has(.as){display:flex;flex-direction:column;overflow:hidden}
.as{display:grid;grid-template-columns:minmax(0,1fr) minmax(300px,380px);gap:18px;height:min(720px,calc(100vh - 110px));min-height:0}
.as{grid-template-rows:auto minmax(0,1fr)}
.as-onglets{grid-column:1;display:flex;gap:4px;background:var(--surface-3);border-radius:12px;padding:4px}
.as-onglets button{flex:1;border:0;border-radius:9px;min-height:38px;background:none;color:var(--muted);font:inherit;font-weight:700;cursor:pointer}
.as-onglets button[aria-selected=true]{background:var(--surface);color:var(--ink)}
.as-onglets [data-as-onglet=resume]{display:none}
.as-conv,.as-biens{grid-column:1;grid-row:2}
.as-resume{grid-column:2;grid-row:1/3}
.as-biens{min-height:0;min-width:0;overflow:auto;overscroll-behavior:contain;padding-right:6px}
.as[data-panneau=biens] .as-conv,.as:not([data-panneau=biens]) .as-biens{display:none}
.as-biens h3{font-family:var(--f-display);font-size:16px;margin:22px 0 4px}
.as-biens h3 small{color:var(--muted);font:500 13px var(--f-body,inherit)}
.as-biens .ia-msg:not(:empty){position:sticky;bottom:0;margin:0;padding:10px 12px;border-radius:10px;background:var(--surface-3)}
.as-b{display:grid;grid-template-columns:150px minmax(0,1fr);gap:14px;border:1px solid var(--line);border-radius:14px;padding:12px;margin:10px 0;background:var(--surface)}
.as-b .ph{width:100%;aspect-ratio:4/3;object-fit:cover;border-radius:10px;background:var(--surface-3);display:grid;place-items:center;color:var(--muted);font-size:12.5px}
.as-b h4{margin:0;font-size:15.5px;color:var(--ink);overflow-wrap:anywhere}
.as-b p{margin:3px 0}
.as-bt{display:flex;gap:12px;justify-content:space-between;align-items:flex-start}
.as-n{flex:none;text-align:center;border-radius:12px;padding:6px 10px;background:var(--surface-3);line-height:1.1}
.as-n b{font-size:21px;font-variant-numeric:tabular-nums}.as-n small{display:block;font-size:11.5px;color:var(--muted)}
.as-n.exact{background:var(--pos-soft)}.as-n.exact b{color:var(--pos)}
.as-pts{list-style:none;margin:8px 0;padding:0;display:grid;gap:4px;font-size:13.5px}
.as-pts li{display:grid;grid-template-columns:18px minmax(0,1fr);gap:4px}
.as-pts .s{font-weight:800;text-align:center}.as-pts .plus .s{color:var(--pos)}.as-pts .moins .s{color:var(--neg)}.as-pts .doute .s{color:var(--warn)}
.as-b details,.as-av details{font-size:13px}.as-b summary,.as-av summary{cursor:pointer;color:var(--accent-ink);font-weight:600}
.as-cal{width:100%;border-collapse:collapse;margin:8px 0}.as-cal td{padding:5px 6px 5px 0;border-bottom:1px solid var(--line);vertical-align:top}.as-cal td:last-child{text-align:right;white-space:nowrap;padding-right:0}
.as-sous{display:flex;gap:8px;margin:0 0 10px}
.as-sous [aria-pressed=true]{background:var(--surface-3);border-color:var(--accent);color:var(--accent-ink)}
.as-b .ctas .btn[aria-pressed=true]{background:var(--pos-soft);border-color:var(--pos)}
.as-tri{display:flex;gap:10px;align-items:center;margin:12px 0 4px}.as-tri label{font-weight:600;flex:none}.as-tri .selbox{flex:1;min-width:0;max-width:340px}
.as-note{display:grid;gap:8px;margin-top:10px}.as-note .txt{margin:0;min-height:60px;resize:vertical}
.as-sujet{display:flex;gap:8px;align-items:center;justify-content:space-between;background:var(--surface-3);border-radius:10px;padding:7px 12px;margin-bottom:8px;font-size:13.5px}
.as-sujet:empty{display:none}
.as-et{width:100%;border-collapse:collapse;table-layout:fixed;margin:10px 0}
.as-et th,.as-et td{padding:8px 8px 8px 0;border-bottom:1px solid var(--line);text-align:left;vertical-align:top;overflow-wrap:anywhere;font-size:14px}
.as-et thead th{font-size:14.5px;color:var(--ink)}.as-et tbody th{font-weight:500;color:var(--muted)}
.as-et td{font-variant-numeric:tabular-nums}.as-et td b.non{color:var(--neg)}.as-et td b.oui{color:var(--pos)}
.as-et .txt{margin:0;width:100%;min-width:0}
.as-of{border-top:1px solid var(--line);padding:12px 0}.as-of h4{margin:0 0 3px;font-size:15px}.as-of p{margin:4px 0}.as-of ul{margin:6px 0;padding-left:20px;font-size:14px}.as-of summary{cursor:pointer;color:var(--accent-ink);font-weight:600}
.as-biens a{color:var(--accent-ink)}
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
.as-src{display:grid;gap:4px;margin-top:10px;padding-top:8px;border-top:1px solid var(--line);font-size:13px;white-space:normal}
.as-src a{color:inherit}
.as-e .ctas,.as-resume .ctas{margin-top:4px}
.as-al{background:var(--warn-soft);color:var(--ink);border-radius:10px;padding:9px 12px;margin:8px 0;font-size:13.5px}
.as-plus{display:flex;flex-wrap:wrap;gap:7px;margin-top:10px}
.as-resume summary{cursor:pointer;font-weight:600;margin-top:16px}
.as-bulle{position:fixed;right:20px;bottom:64px;z-index:40;display:inline-flex;align-items:center;gap:8px;border:0;border-radius:999px;padding:13px 18px;font:inherit;font-weight:700;cursor:pointer;background:var(--accent);color:var(--on-accent);box-shadow:0 8px 26px rgba(8,15,25,.28)}
.as-bulle:hover{filter:brightness(1.08)}
.as-bulle svg{width:20px;height:20px}
@media print{.as-bulle{display:none}}
@media (max-width:760px){
  .as-bulle{right:max(14px,env(safe-area-inset-right,0px));bottom:calc(var(--nav-h) + env(safe-area-inset-bottom,0px) + 14px);padding:14px}
  .as-bulle span{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
  .as{grid-template-columns:minmax(0,1fr);grid-template-rows:auto minmax(0,1fr);gap:10px;height:calc(100vh - 150px);height:calc(100dvh - 150px)}
  .as-onglets button{min-height:42px;padding:4px;font-size:14px}
  .as-onglets [data-as-onglet=resume]{display:block}
  .as-resume{grid-column:1;grid-row:2}
  .as-b{grid-template-columns:minmax(0,1fr)}
  .as-b .ph{aspect-ratio:16/9}
  .as[data-panneau=conversation] .as-resume,.as[data-panneau=biens] .as-resume,.as[data-panneau=resume] .as-conv{display:none}
  .as-m{max-width:90%}
}`;
document.head.appendChild(style);

/* Message refusé (quota épuisé, connexion perdue) : gardé sur cet appareil pour le renvoyer plus tard, même après avoir fermé la page. */
const GARDE = "bilan-locatif-assistant-message";
const garder = texte => { try { texte ? localStorage.setItem(GARDE, JSON.stringify({ projet: E.projet.id, texte })) : localStorage.removeItem(GARDE); } catch (e) {} };
const garde = () => { try { const x = JSON.parse(localStorage.getItem(GARDE)); return x && x.projet === E.projet.id && typeof x.texte === "string" ? x.texte : ""; } catch (e) { return ""; } };

const dite = (message, code) => Object.assign(new Error(message), { dite: true, code });
async function serveur(corps, fonction) {
  let s; try { s = await C.session(); } catch (e) { throw dite("Connexion impossible. Vérifiez votre réseau et réessayez."); }
  if (!s) throw dite("Votre connexion a expiré. Reconnectez-vous pour continuer.", "connexion");
  let q, rep = null;
  try { q = await fetch(conf.supabaseUrl + "/functions/v1/" + (fonction || "assistant"), { method: "POST", headers: { "Content-Type": "application/json", apikey: conf.supabaseClePublique, Authorization: "Bearer " + s.access_token }, body: JSON.stringify(corps) }); rep = await q.json(); }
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
    E = r; dessiner(); signaler();
  } catch (e) {
    if (v !== vue || !$("[data-as-charge]")) return;
    B.openModal(B.mHead(TITRE) + `<p class="msg err">${esc(e.message)}</p><div class="ctas"><button type="button" class="btn primary" data-as-ouvrir>${e.code === "connexion" ? "Me reconnecter" : "Réessayer"}</button></div>`);
  }
}
function dessiner() {
  B.openModal(B.mHead(TITRE) + `<div class="as" data-panneau="${panneau}">
    <div class="as-onglets" role="tablist"><button type="button" role="tab" data-as-onglet="conversation" aria-selected="${panneau === "conversation"}">Conversation</button>${conf.catalogueActif ? `<button type="button" role="tab" data-as-onglet="biens" aria-selected="${panneau === "biens"}">Biens</button>` : ""}<button type="button" role="tab" data-as-onglet="resume" aria-selected="${panneau === "resume"}">Votre projet</button></div>
    <section class="as-conv" aria-label="Conversation"><div class="as-fil" role="log" aria-live="polite" tabindex="0"></div>
      ${E.ia ? `<div class="as-sujet"></div><form class="as-form" data-as-form><textarea class="txt" id="as-texte" rows="1" maxlength="${MAX}" placeholder="Écrivez votre message" aria-label="Votre message"${tel() ? "" : ` autofocus`}></textarea><button type="submit" class="btn primary">Envoyer</button></form>` : ""}
      <p class="hint">Une IA peut se tromper : vérifiez le résumé. Vos messages, et les chiffres du bien ou de la simulation dont vous parlez, passent par notre serveur et par ${esc(conf.fournisseurIA || "notre fournisseur d'IA")}${conf.clePersoActif ? " (ou par le vôtre, si vous avez enregistré votre clé dans Mon compte)" : ""}, qui fait fonctionner l'IA. N'écrivez pas d'information sensible.</p></section>
    <section class="as-biens" aria-label="Biens recommandés" tabindex="0"></section>
    <section class="as-resume" aria-label="Votre projet"></section></div>`, { large: true });
  fil(); resume(); biens();
  const t = $("#as-texte"); if (t) { t.value = brouillon = brouillon || garde(); if (tel()) document.activeElement && document.activeElement.blur(); else t.focus(); }
}
/* Les sources écrites par le serveur sous une réponse : seules ces lignes deviennent des liens, et seulement vers des sites officiels */
const OFFICIEL = /^https:\/\/([\w-]+\.)*(gouv\.fr|anil\.org|banque-france\.fr|assemblee-nationale\.fr)\//;
function sources(texte) {
  const [t, L] = texte.split(/\n\nSources? :\n(?=[^]*$)/); if (!L) return esc(texte);
  return esc(t) + `<span class="as-src">${L.split("\n").map(l => { const m = l.match(/^(.*) : (https:\/\/\S+)$/); return m && OFFICIEL.test(m[2]) ? `<a href="${esc(m[2])}" target="_blank" rel="noopener noreferrer">${esc(m[1])}</a>` : esc(l); }).join("")}</span>`;
}
const bulle = (texte, qui) => `<div class="as-m${qui ? " " + qui : ""}">${qui ? esc(texte) : sources(texte)}</div>`;
function fil() {
  const z = $(".as-fil"); if (!z) return; const M = E.messages, der = M[M.length - 1], libre = E.ia && !attente && !souci;
  const choix = !libre ? [] : !M.length ? (E.projet.parcours ? [] : DEPARTS) : der.auteur === "assistant" ? der.choix || [] : [];
  z.innerHTML = bulle(ACCUEIL) + M.map(m => bulle(m.texte, m.auteur === "personne" ? "moi" : "")).join("")
    + (attente && attente.projet === E.projet.id ? bulle(attente.texte, "moi") + `<div class="as-m as-attend" role="status" aria-label="L'assistant écrit"><span></span><span></span><span></span></div>` : "")
    + (refuses.length ? `<div class="as-al">Non modifié, faute de certitude : ${esc(refuses.map(k => nom(k).toLowerCase()).join(", "))}. Précisez-le dans un message, ou changez-le dans le résumé.</div>` : "")
    + (souci && souci.renvoi ? bulle(souci.renvoi, "moi") : "") + (souci ? `<div class="as-m err">${esc(souci.texte)}</div><div class="as-choix">${souci.renvoi ? `<button type="button" class="btn sm" data-as-renvoi>Réessayer</button>` : ""}<button type="button" class="btn sm" data-as-main>Remplir le résumé à la main</button></div>` : "")
    + (!E.ia ? `<div class="as-m err">La conversation n'est pas encore activée. Vous pouvez déjà décrire votre projet dans le résumé.</div><div class="as-choix"><button type="button" class="btn sm" data-as-main>Remplir le résumé à la main</button></div>` : "")
    + (libre && M.length && cherchable() && !recherches[E.projet.id] ? `<div class="as-choix"><button type="button" class="btn sm primary" data-as-chercher>${CHERCHER()}</button></div>` : "")
    + (choix.length ? `<div class="as-choix">${choix.map(c => `<button type="button" class="btn sm" data-as-choix="${esc(c)}">${esc(c)}</button>`).join("")}</div>` : "");
  z.scrollTop = z.scrollHeight;
  const b = $("[data-as-form] button"); if (b) b.disabled = !!attente;
  const q = $(".as-sujet"), S = sujets[E.projet.id], sim = simJointe(); if (!q) return;
  q.innerHTML = S || sim ? `<span>À propos de : <b>${esc((S ? S.map(nomBien) : []).concat(sim ? `votre simulation « ${sim.nom} »` : []).join(" et de "))}</b></span><button type="button" class="lnk" data-as-sujet>Ne plus en parler</button>` : "";
}
/* La simulation réglée dans le simulateur : celle du bien dont on parle, reconnue à l'adresse de son annonce, ou celle affichée si la personne en parle. */
const adresse = u => String(u || "").replace(/^https?:\/\/(www\.)?/, "").replace(/#.*$/, "").replace(/\/$/, "");
const simDe = id => { const L = (fiches[id] && fiches[id].liens || []).map(l => adresse(l.url)).filter(Boolean); return L.length && B.simulations().find(x => L.includes(adresse(x.url))) || null; };
const simAffichee = () => B.simulations().find(x => x.affichee && !B.moteur.simuler(x.s).manque.length) || null;
const simJointe = () => { const S = sujets[E.projet.id]; return S ? S.length === 1 && loue() ? simDe(S[0]) : null : parle[E.projet.id] ? simAffichee() : null; };
const reglages = s => { if (!s) return null; const o = {}; for (const k in B.moteur.NOUVELLE_SIM) if (k in s && !["name", "adresse", "note", "justifLoyer", "marche", "profil"].includes(k)) o[k] = s[k]; return o; }; // de quoi refaire le calcul sur le serveur : ni nom, ni adresse, ni notes
const PARLE_SIM = /simul|r[ée]gime|cash|\blmnp\b|\bsci\b|micro|fiscal|imp[ôo]t|rendement|rentab|enrichi|amorti|revente|plus-value|\btri\b|mensualit|apport|charges|sc[ée]nario|et si\b/i; // sans bien choisi, ces mots parlent de la simulation affichée

const lisible = (k, v) => { const c = E.champs[k]; return c.genre === "choix" ? c.choix[v] || v : c.genre === "nombre" ? B.nf(2).format(v) + (c.unite ? " " + c.unite : "") : v; };
const utile = k => { const c = E.champs[k], p = E.projet.parcours; return !!c && (c.pour ? c.pour.includes(p) : !(c.sauf || []).includes(p)); };
const nom = k => { const c = E.champs[k]; return c.noms && c.noms[E.projet.parcours] || c.nom; }, vend = () => E.projet.parcours === "vente", loue = () => racine.BilanAnalyse.loue(E.projet), CHERCHER = () => vend() ? "Voir les annonces comparables" : "Chercher des biens";
function formulaire(k) {
  const c = E.champs[k], x = E.projet.criteres[k], v = x ? x.valeur : "", imp = x ? x.importance : c.defaut;
  return `<form class="as-e" data-as-edit="${k}" novalidate><div><label for="as-v">${esc(nom(k))}${c.unite ? ` (${c.unite})` : ""}</label>${c.genre === "choix" ? `<select class="selbox" id="as-v">${Object.entries(c.choix).map(([a, t]) => `<option value="${a}"${a === v ? " selected" : ""}>${esc(t)}</option>`).join("")}</select>` : `<input class="txt" id="as-v" maxlength="300"${c.genre === "nombre" ? ` inputmode="${c.min < 0 ? "text" : "decimal"}"` : ""} value="${esc(c.genre === "nombre" && v !== "" ? String(v).replace(".", ",") : String(v))}">`}</div>
    ${k === "redhibitoires" || vend() ? "" : `<div><label for="as-i">Importance</label><select class="selbox" id="as-i">${Object.entries(IMPORTANCES).map(([a, t]) => `<option value="${a}"${a === imp ? " selected" : ""}>${t}</option>`).join("")}</select></div>`}
    <p class="msg err" role="alert" hidden></p><div class="ctas"><button type="submit" class="btn sm primary">Enregistrer</button><button type="button" class="btn sm" data-as-annuler>Annuler</button>${x ? `<button type="button" class="btn sm danger" data-as-retirer="${k}">Retirer</button>` : ""}</div></form>`;
}
function ligne(k) {
  if (edition === k) return formulaire(k); const x = E.projet.criteres[k];
  return `<div class="as-l"><div><small>${esc(nom(k))}${IMPORTANCES[x.importance] && !vend() ? " · " + IMPORTANCES[x.importance].toLowerCase() : ""}</small><b>${esc(lisible(k, x.valeur))}</b></div><button type="button" class="lnk" data-as-modifier="${k}" aria-label="Modifier : ${esc(nom(k))}">Modifier</button>${x.origine === "deduit" ? `<div class="as-c">Déduit par l'IA, à confirmer <button type="button" class="btn sm" data-as-confirmer="${k}">Confirmer</button></div>` : ""}</div>`;
}
function resume() {
  const z = $(".as-resume"); if (!z) return; const P = E.projet, haut = z.scrollTop, noms = L => L.map(k => nom(k).toLowerCase()).join(", ");
  const saisie = edition && $("#as-v") && $("[data-as-edit]").dataset.asEdit === edition ? [$("#as-v").value, $("#as-i") && $("#as-i").value] : null; // une réponse arrivée pendant la saisie ne l'efface pas
  const plein = GROUPES.map(([t, L]) => [t, L.filter(k => utile(k) && P.criteres[k])]).filter(([, L]) => L.length), vides = GROUPES.flatMap(([, L]) => L).filter(k => utile(k) && !P.criteres[k]);
  const essentiel = P.bilan.manque.length ? `Pour l'essentiel, il manque : ${noms(P.bilan.manque)}.` : !P.parcours ? "Il manque le type de projet." : P.bilan.pret ? "L'essentiel est là. Tout le reste est facultatif." : "L'essentiel est là : confirmez ce que l'IA a déduit.";
  z.innerHTML = `<h3>Votre projet</h3>${E.projets.length > 1 ? `<label for="as-projet">Projet affiché</label><select class="selbox" id="as-projet">${E.projets.map(p => `<option value="${esc(p.id)}"${p.id === P.id ? " selected" : ""}>${esc(titre(p))}</option>`).join("")}</select>` : ""}
    <label for="as-parcours" style="margin-top:10px">Type de projet</label><select class="selbox" id="as-parcours">${P.parcours ? "" : `<option value="">À préciser</option>`}${Object.entries(E.parcours).map(([k, t]) => `<option value="${k}"${k === P.parcours ? " selected" : ""}>${esc(t)}</option>`).join("")}</select>
    ${P.bilan.sansAnnonce ? `<div class="as-al" data-as-sans>${esc(P.bilan.sansAnnonce)}</div>` : ""}<p class="hint" data-as-bilan>${esc(essentiel)}</p>${P.bilan.alertes.map(a => `<div class="as-al">${esc(a)}</div>`).join("")}${cherchable() ? `<div class="ctas"><button type="button" class="btn primary" data-as-chercher${cherche ? " disabled" : ""}>${CHERCHER()}</button></div>` : ""}
    ${plein.map(([t, L]) => `<h4>${t}</h4>${L.map(ligne).join("")}`).join("")}
    <h4>Ajouter une information</h4>${edition && vides.includes(edition) ? formulaire(edition) : ""}<div class="as-plus">${vides.filter(k => k !== edition).map(k => `<button type="button" class="btn sm" data-as-modifier="${k}">${esc(nom(k))}</button>`).join("")}</div>
    <details${z.querySelector("details") && z.querySelector("details").open ? " open" : ""}><summary>Mes projets et mes données</summary><div class="ctas"><button type="button" class="btn sm" data-as-nouveau>Nouveau projet</button><button type="button" class="btn sm" data-as-telecharger>Télécharger mes données</button></div>
      <div class="ctas"><button type="button" class="btn sm danger" data-as-effacer>Effacer la conversation</button><button type="button" class="btn sm danger" data-as-supprimer>Supprimer ce projet</button></div></details><p class="msg" data-as-msg aria-live="polite"></p>`;
  if (saisie && $("#as-v")) { $("#as-v").value = saisie[0]; if ($("#as-i")) $("#as-i").value = saisie[1]; }
  z.scrollTop = haut;
}
const titre = p => [E.parcours[p.parcours] || "Projet à préciser", p.criteres.zones && p.criteres.zones.valeur].filter(Boolean).join(", ").slice(0, 70);
const dire = (t, err) => { const m = $("[data-as-msg]"); if (m) { m.className = "msg" + (err ? " err" : ""); m.textContent = t; } };
function poser(p) {
  if (E.projet.id === p.id && E.projet.parcours !== p.parcours) for (const M of [recherches, etudes, sujets, parle]) delete M[p.id]; // autre type de projet : ni les mêmes biens, ni la même analyse
  E.projet = p; const i = E.projets.findIndex(x => x.id === p.id); if (i < 0) E.projets.unshift(p); else E.projets[i] = p; signaler(); }

async function envoyer(texte) {
  texte = texte.trim(); if (!texte || attente) return; const ids = sujets[E.projet.id] || [];
  if (!ids.length && PARLE_SIM.test(texte) && simAffichee()) parle[E.projet.id] = true;
  const sim = simJointe();
  const a = attente = { projet: E.projet.id, texte }; souci = null; refuses = []; brouillon = ""; if ($("#as-texte")) $("#as-texte").value = $("#as-texte").style.height = ""; fil(); signaler();
  let r = null, err = null; try { r = await serveur({ action: "message", projet: a.projet, texte, biens: ids.map(id => pourAssistant(id, ids.length === 1 && !sim)), simulation: sim ? racine.BilanAnalyse.simulation(B.moteur, sim.s) : null, reglages: reglages(sim ? sim.s : ids.length === 1 ? analyse(ids[0]).sim : null) }); } catch (e) { err = e; }
  attente = null;
  if (!E || E.projet.id !== a.projet) return signaler(); // autre projet : la réponse est enregistrée, elle s'affichera à la prochaine ouverture
  if (err) {
    signaler();
    souci = { texte: err.message, renvoi: ["quota", "plafond", "epuise", "ia", "cle", "connexion"].includes(err.code) ? "" : texte };
    if (!souci.renvoi) { brouillon = brouillon || texte; const t = $("#as-texte"); if (t && !t.value) t.value = brouillon; garder(texte); } // rien de ce qui a été écrit n'est perdu
    return fil();
  }
  garder(""); E.messages.push({ auteur: "personne", texte, choix: [] }, r.message); refuses = r.refuses; poser(r.projet); fil(); resume(); biens();
}
async function modifier(champ, valeur, importance) {
  const v = vue, id = E.projet.id;
  try { const r = await serveur({ action: "modifier", projet: id, champ, valeur, importance }); if (!ouverte(v) || E.projet.id !== id) return; if (edition === champ) edition = ""; poser(r.projet); resume(); fil(); biens(); }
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
    for (const t of ["projets", "messages", "criteres_historique", "echanges_ia", "biens_suivis", "analyses_biens"]) {
      sortie[t] = [];
      for (let i = 0; ; i += 1000) { const { data, error } = await c.from(t).select("*").order("id").range(i, i + 999); if (error) throw error; sortie[t].push(...data); if (data.length < 1000) break; }
    }
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([JSON.stringify(sortie, null, 1)], { type: "application/json" })); a.download = "bilan-locatif-projets.json";
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  } catch (e) { dire("Téléchargement impossible. Vérifiez votre connexion.", true); }
}
/* ---------- Biens recommandés : filtres et note viennent du serveur, cet écran ne calcule rien ---------- */
const cherchable = () => !!conf.catalogueActif && E.projet.bilan.pret && !E.projet.bilan.sansAnnonce;
const empreinte = p => JSON.stringify([p.parcours, p.criteres]), liste = L => L.map(x => `<li class="${x[0]}"><span class="s" aria-hidden="true">${{ plus: "+", moins: "−", doute: "?" }[x[0]]}</span><span>${esc(x[1])}</span></li>`).join("");
const min1 = t => t[0].toLowerCase() + t.slice(1);
function calcul(a) {
  const n = v => B.nf(1).format(v);
  return `<details><summary>Comment la note est calculée</summary><table class="as-cal"><tbody>${a.criteres.map(c => `<tr><td>${esc(c.nom)}<br><small>${esc(IMPORTANCES[c.importance].toLowerCase())}</small></td><td>${esc(c.detail)}</td><td>${c.statut === "inconnu" ? "non compté" : `${n(c.points)} sur ${n(c.sur)}`}</td></tr>`).join("")}<tr><td><b>Total</b></td><td></td><td><b>${n(a.points)} sur ${n(a.sur)}</b></td></tr></tbody></table>
    <p class="hint">Indispensable compte 3, important 2, souhaité 1. Presque respecté compte pour moitié. Cette note mesure l'accord avec vos critères, pas la qualité du bien ni sa rentabilité.</p></details>`;
}
function points(a) {
  const de = s => a.criteres.filter(c => c.statut === s).map(c => c.detail), doute = a.criteres.filter(c => c.statut === "inconnu").map(c => c.detail).concat(a.averifier.map(t => `À vérifier, vous voulez l'éviter : ${t}`));
  return `<ul class="as-pts">${liste(de("ok").concat(a.atouts).map(t => ["plus", t]))}${liste(de("non").concat(de("presque"), a.attention).map(t => ["moins", t]))}${liste(doute.map(t => ["doute", t]))}</ul>`;
}
const manquants = a => { const n = a.criteres.length, k = n - a.criteres.filter(c => c.statut === "inconnu").length; return `<small>${k < n ? `${k} critère${k > 1 ? "s" : ""} sur ${n}<br>vérifié${k > 1 ? "s" : ""}` : `${n} critère${n > 1 ? "s" : ""}<br>vérifié${n > 1 ? "s" : ""}`}</small>`; };
/* Classement à l'intérieur de chaque groupe. La note n'est jamais modifiée : à note égale, moins de points faibles d'abord, puis le prix au m². */
const TRIS = { note: "Accord avec le projet", m2: "Prix au m², du plus bas", prix: "Prix, du plus bas", loyer: "Loyer pour se payer seul, du plus bas" };
const haut = v => v === null || v === undefined ? Infinity : v, cmp = (a, b) => a === b ? 0 : a - b;
const faibles = b => b.avis.attention.length + b.avis.criteres.filter(c => c.statut === "non" || c.statut === "presque").length;
const departage = (x, y) => cmp(faibles(x), faibles(y)) || cmp(haut(x.prixM2), haut(y.prixM2));
function trier(L) {
  const cle = { m2: b => b.prixM2, prix: b => b.prix, loyer: b => loyerM2(b) }[tri], note = (x, y) => (y.avis.note === null ? -1 : y.avis.note) - (x.avis.note === null ? -1 : x.avis.note);
  return L.slice().sort((x, y) => (cle ? cmp(haut(cle(x)), haut(cle(y))) : 0) || note(x, y) || departage(x, y));
}
/* Loyer d'équilibre par mois, et au m² pour classer des biens de tailles différentes, par le moteur du simulateur, avec les seules données de la liste. Gardé avec le projet utilisé : 20 biens se calculent une fois. */
const LOYERS = new Map(), loyerM2 = b => { const v = loyerSeul(b); return v && Math.round(v / b.surface * 10) / 10; };
function loyerSeul(b) {
  if (!loue() || !b.surface || !racine.BilanAnalyse.calculable(b, E.projet)) return null; const k = b.id + b.prix + empreinte(E.projet);
  if (!LOYERS.has(k)) { const f = Object.assign({ description: "", texte: "", photos: [], liens: [] }, b), v = racine.BilanAnalyse.analyser(B.moteur, f, C.depuisFiche(f, B.lireAnnonce, B.hoteDe), E.projet, null).chiffres.loyer_equilibre; LOYERS.set(k, v || null); }
  return LOYERS.get(k);
}
function barreTri(R) {
  if (tri === "loyer" && !loue()) tri = "note";
  const notes = R.biens.filter(b => b.avis.note !== null).map(b => b.avis.note), max = Math.max(...notes), n = notes.filter(x => x === max).length, k = R.biens[0].avis.criteres.length;
  return `<div class="as-tri"><label for="as-tri">Classer par</label><select class="selbox" id="as-tri">${Object.entries(TRIS).filter(([t]) => t !== "loyer" || loue()).map(([t, x]) => `<option value="${t}"${t === tri ? " selected" : ""}>${t === "note" && vend() ? "Ressemblance avec votre bien" : x}</option>`).join("")}</select></div>`
    + (n > 1 && tri === "note" && !vend() ? `<p class="hint">${n} biens ont la même note de ${max} : elle compare ${k} critère${k > 1 ? "s" : ""} seulement. À note égale, les biens avec le moins de points faibles passent d'abord, puis le prix au m² le plus bas. Pour mieux les départager, ajoutez des critères à votre projet, comme la surface${E.projet.parcours === "terrain" ? "" : " ou les travaux acceptés"}.</p>` : "")
    + (tri === "loyer" ? `<p class="hint">C'est le loyer qu'il faut demander pour que le bien se paie seul, travaux estimés compris, sans rien ajouter chaque mois. Les biens sont classés par loyer au m², pour comparer des tailles différentes : plus il est bas, plus c'est facile à atteindre. Copropriété et taxe foncière sont des repères : « Analyser » reprend celles de l'annonce.</p>` : "");
}
const donnees = a => `Données : ${a.donnees.connues} sur ${a.donnees.sur} renseignées${a.donnees.manque.length ? `, sans ${a.donnees.manque.join(", ")}` : ""}.${a.donnees.jours === null ? "" : ` En vente depuis ${a.donnees.jours < 1 ? "moins d'un jour" : B.plural(a.donnees.jours, "jour")}.`}`;
const suivi = id => (suivis[E.projet.id] || {})[id];
const simulable = b => loue() && racine.BilanAnalyse.calculable(b, E.projet);
const boutons = b => { const f = suivi(b.id), garde = f && f.statut === "favori"; return `<div class="ctas"><button type="button" class="btn sm primary" data-as-etudier="${esc(b.id)}">Analyser</button><button type="button" class="btn sm" data-as-voir="${esc(b.id)}">${simulable(b) ? "Voir et simuler" : "Voir l'annonce"}</button><button type="button" class="btn sm" data-as-garder="${esc(b.id)}" aria-pressed="${!!garde}">${garde ? "♥ Gardé" : "♡ Garder"}</button>${garde ? "" : `<button type="button" class="btn sm" data-as-ecarter="${esc(b.id)}">Écarter</button>`}</div>`; };
const carte = (b, plus) => suivi(b.id) && suivi(b.id).statut === "ecarte" ? `<div class="as-al">Écarté : ${esc(b.titre)}. Il ne sera plus proposé pour ce projet. <button type="button" class="btn sm" data-as-reprendre="${esc(b.id)}">Annuler</button></div>` : `<article class="as-b">${b.photo ? `<img class="ph" data-photo tabindex="0" role="button" src="${esc(b.photo)}" alt="Agrandir la photo" loading="lazy" referrerpolicy="no-referrer">` : `<div class="ph">Sans photo</div>`}<div><div class="as-bt"><div><h4>${esc(b.titre)}</h4>
  <p><b>${B.eur(b.prix)}</b>${b.prixM2 ? ` · ${B.nf(b.prixM2 < 100 ? 2 : 0).format(b.prixM2)} € / m²` : ""} ${B.dpeBadge(b.dpe)}</p>${tri === "loyer" && onglet === "resultats" && loyerM2(b) ? `<p>Se paie seul à partir de <b>${B.eur(loyerSeul(b))} de loyer par mois</b>, soit ${B.nf(1).format(loyerM2(b))} € / m²</p>` : ""}<p>${esc([b.type[0].toUpperCase() + b.type.slice(1), b.ville, b.surface ? B.nf(1).format(b.surface) + " m²" : "", b.terrain ? `terrain de ${B.nf(0).format(b.terrain)} m²` : "", b.pieces ? B.plural(b.pieces, "pièce") : "", b.chambres ? B.plural(b.chambres, "chambre") : ""].filter(Boolean).join(" · "))}</p></div>
  ${!b.avis ? "" : `<div class="as-n ${b.avis.groupe}">${b.avis.note === null ? "<small>Pas de note</small>" : `<b>${b.avis.note}</b><small>sur 100</small>`}${manquants(b.avis)}</div>`}</div>
  ${b.avis ? points(b.avis) + calcul(b.avis) : ""}<p class="hint">${b.avis ? esc(donnees(b.avis)) : ""}${b.sources.length ? ` Source : ${esc(b.sources.join(", "))}.` : ""}</p>
  ${boutons(b)}${typeof plus === "string" ? plus : ""}</div></article>`;
function biens() {
  const z = $(".as-biens"); if (!z) return; const P = E.projet, R = recherches[P.id];
  if (etudes[P.id]) return etude(z);
  const nf = Object.values(suivis[P.id] || {}).filter(x => x.statut === "favori").length, sous = `<div class="as-sous"><button type="button" class="btn sm" data-as-sous="resultats" aria-pressed="${onglet === "resultats"}">Résultats</button><button type="button" class="btn sm" data-as-sous="favoris" aria-pressed="${onglet === "favoris"}">Favoris${nf ? ` (${nf})` : ""}</button></div>`;
  if (onglet === "favoris") return ecranFavoris(z, sous);
  if (cherche) { z.innerHTML = `<p class="hint" role="status">Recherche des biens et calcul des notes…</p>`; return; }
  const bouton = (t, x) => `<div class="ctas"><button type="button" class="btn primary" data-as-chercher>${t}</button></div>${x || ""}`, quota = `<p class="hint">Annonces fournies par Regroupe Immo. Pendant l'essai, une recherche utilise jusqu'à 20 annonces du quota.</p>`;
  if (!cherchable()) { z.innerHTML = sous + `<p class="hint">${P.bilan.sansAnnonce ? esc(P.bilan.sansAnnonce) : P.bilan.manque.length && P.parcours ? `La recherche s'ouvrira dès que ces informations seront connues : ${esc(P.bilan.manque.map(k => nom(k).toLowerCase()).join(", "))}.` : `La recherche s'ouvre dès que le type de projet, le lieu, le budget et le type de bien sont connus et confirmés.`}</p><div class="ctas"><button type="button" class="btn" data-as-main>Compléter mon projet</button></div>`; return; }
  if (!R) { z.innerHTML = sous + `<p>${vend() ? "Regardez les annonces comparables à votre bien : même secteur, même type, surface proche. Vous verrez à quels prix les autres vendeurs proposent le leur." : "Votre projet contient l'essentiel. Chaque bien trouvé recevra une note sur 100 selon vos critères."}</p>${bouton(CHERCHER(), quota)}`; return; }
  if (R.erreur) { z.innerHTML = sous + `<div class="as-m err">${esc(R.erreur)}</div>${bouton("Réessayer")}`; return; }
  const n = R.biens.length, ecartes = Object.entries(R.ecartes), nb = ecartes.reduce((s, [, x]) => s + x, 0);
  z.innerHTML = sous + (R.pour !== empreinte(P) ? `<div class="as-al">Votre projet a changé depuis cette recherche. <button type="button" class="btn sm" data-as-chercher>Relancer</button></div>` : "")
    + `<p><b>${n ? `${B.plural(n, vend() ? "annonce" : "bien")} ${vend() ? "comparée" : "noté"}${n > 1 ? "s" : ""}` : vend() ? "Aucune annonce comparable" : "Aucun bien à vous proposer"}</b> · ${esc(R.lieux.join(", "))}${R.total > R.lus ? `, parmi ${R.plafonne ? "plus de " : ""}${B.nf(0).format(R.total)} annonces. Les plus récentes d'abord` : ""}.</p>
    <p class="hint">Filtres utilisés : ${esc(R.filtres.join(", ") || "aucun")}.${nb ? ` ${B.plural(nb, "bien")} écarté${nb > 1 ? "s" : ""}, à éviter selon vous (${esc(ecartes.map(([k]) => k).join(", "))}).` : ""}${R.masques ? ` ${B.plural(R.masques, "bien")} masqué${R.masques > 1 ? "s" : ""}, que vous avez écarté${R.masques > 1 ? "s" : ""}. <button type="button" class="lnk" data-as-reafficher>Réafficher</button>` : ""}</p>`
    + (R.elargi.length ? `<div class="as-al">Recherche élargie avec votre accord : ${esc(R.elargi.join(", "))}. Votre projet n'est pas modifié, et les notes suivent toujours vos critères de départ. <button type="button" class="btn sm" data-as-chercher>Revenir à mes critères</button></div>` : "")
    + (R.inconnus.length ? `<div class="as-al">Lieu non reconnu, laissé de côté : ${esc(R.inconnus.join(", "))}.</div>` : "") + R.remarques.map(t => `<div class="as-al">${esc(t)}</div>`).join("")
    + (R.nonCompares.length || R.aConfirmer.length ? `<p class="hint">${R.nonCompares.length ? `Pas encore vérifiable dans les annonces, donc hors de la note : ${esc(R.nonCompares.map(min1).join(", "))}. ` : ""}${R.aConfirmer.length ? `À confirmer dans votre projet pour être pris en compte : ${esc(R.aConfirmer.map(min1).join(", "))}.` : ""}</p>` : "")
    + (vend() ? repere(R) : "") + (n > 1 ? barreTri(R) : "") + GROUPES_BIENS.map(([g, t]) => { const L = R.biens.filter(b => b.avis.groupe === g); return L.length ? `<h3>${vend() ? GROUPES_VENTE[g] : t} <small>${L.length}</small></h3>${trier(L).map(b => carte(b)).join("")}` : ""; }).join("")
    + (R.propositions.length ? `<h3>Élargir la recherche ?</h3><p class="hint">Peu de biens correspondent. Choisissez ce que vous acceptez d'assouplir, pour cette recherche seulement.</p><div class="as-choix">${R.propositions.map(p => `<button type="button" class="btn sm" data-as-elargir="${esc(p.cle)}">${esc(p.texte)}</button>`).join("")}</div>` : "")
    + (R.suite ? `<div class="ctas"><button type="button" class="btn" data-as-suite>Voir d'autres annonces</button></div>` : "") + `<p class="msg ia-msg err" data-as-bmsg role="alert"></p>` + quota;
}
/* Vente : prix demandés autour, calculés par le serveur. Jamais présentés comme la valeur du bien. */
function repere(R) {
  const r = R.repere, x = E.projet.criteres.prix_souhaite, lien = `<a href="https://explore.data.gouv.fr/immobilier" target="_blank" rel="noopener noreferrer">prix des ventes passées</a>, publiés par l'État`;
  if (!r) return R.biens.length ? `<div class="as-al">Moins de cinq annonces vraiment comparables : pas assez pour donner un repère de prix. Consultez les ${lien}.</div>` : "";
  const m2 = v => `${B.nf(0).format(v)} €`, tot = v => B.eur(Math.round(v * r.surface / 1000) * 1000), mien = x && x.origine !== "deduit" ? x.valeur / r.surface : null;
  return `<h3>Prix demandés autour</h3><p>Sur ${r.annonces} annonces proches, la moitié demande entre <b>${m2(r.bas)}</b> et <b>${m2(r.haut)}</b> par m². Le milieu est à <b>${m2(r.milieu)}</b>. Pour ${B.nf(0).format(r.surface)} m², cela ferait de ${tot(r.bas)} à ${tot(r.haut)}.</p>${mien ? `<p>Votre prix souhaité revient à <b>${m2(mien)}</b> par m² : ${mien > r.haut ? "au-dessus de la plupart de ces annonces" : mien < r.bas ? "en dessous de la plupart de ces annonces" : "dans la même zone que ces annonces"}.</p>` : ""}
    <p class="hint">Ce sont des prix affichés, pas une estimation de votre bien : l'état, l'étage et la rue comptent beaucoup. Comparez avec les ${lien}.</p>`;
}
async function chercher(elargir, suite) {
  if (cherche || !cherchable()) return; const v = vue, P = E.projet, avant = recherches[P.id], pour = empreinte(P), haut = $(".as-biens").scrollTop;
  onglet = "resultats"; delete etudes[P.id]; cherche = true; if (panneau !== "biens") montrer("biens"); if (suite) $("[data-as-suite]").disabled = true; else { biens(); resume(); }
  let r, err = ""; try { r = await serveur({ projet: P.id, elargir, suite: suite ? avant.suite : undefined }, "trouver-biens"); } catch (e) { err = e.message; }
  cherche = false;
  if (err) { if (!suite && (!avant || avant.erreur)) recherches[P.id] = { erreur: err }; }
  else if (suite) {
    noterSuivis(P.id, r.favoris); avant.masques += r.masques;
    const rang = g => GROUPES_BIENS.findIndex(x => x[0] === g); avant.biens = avant.biens.concat(r.biens.filter(b => !avant.biens.some(x => x.id === b.id))).sort((x, y) => rang(x.avis.groupe) - rang(y.avis.groupe) || (y.avis.note === null ? -1 : y.avis.note) - (x.avis.note === null ? -1 : x.avis.note));
    avant.lus += r.lus; avant.suite = r.suite; for (const k in r.ecartes) avant.ecartes[k] = (avant.ecartes[k] || 0) + r.ecartes[k];
  } else { recherches[P.id] = Object.assign(r, { pour, cles: elargir }); noterSuivis(P.id, r.favoris); }
  signaler(); if (!ouverte(v)) return; resume(); fil(); biens();
  if (E.projet.id === P.id) { $(".as-biens").scrollTop = suite || err ? haut : 0; if (err && $("[data-as-bmsg]")) $("[data-as-bmsg]").textContent = err; }
}
function voir(id) {
  const b = trouver(id), a = b.avis; POSITION[E.projet.id] = $(".as-biens").scrollTop;
  C.voirBien(id, { retour: "data-as-retour", simuler: simulable(b), avis: !a ? "" : `<div class="as-av"><p><b>${a.note === null ? "Pas de note" : `${a.note} sur 100`}</b> selon votre projet</p>${points(a)}${calcul(a)}</div>` });
}
/* ---------- Favoris : seule la référence est enregistrée ; l'annonce est relue à chaque ouverture ---------- */
function noterSuivis(id, L) { // les biens écartés à l'instant restent annulables
  const avant = suivis[id] || {}, S = suivis[id] = {}; for (const k in avant) if (avant[k].statut === "ecarte") S[k] = avant[k];
  for (const x of L) S[x.ref] = { statut: "favori", commentaire: x.commentaire, loyer: x.loyer };
}
const perime = (liste, P) => liste.pour !== empreinte(P);
/* Un bien déjà affiché, résultat ou favori. Sa note est retirée si le projet a changé depuis. */
function trouver(id) {
  const P = E.projet; let vu = null;
  for (const L of [recherches[P.id], favoris[P.id]]) { const b = L && (L.biens || []).find(x => x && x.id === id); if (b && !perime(L, P)) return b; vu = vu || b; }
  return vu && Object.assign({}, vu, { avis: null });
}
const nomBien = id => { const b = trouver(id); return b ? `${b.type[0].toUpperCase() + b.type.slice(1)}${b.ville ? " à " + b.ville : ""}, ${B.eur(b.prix)}` : "ce bien"; };
const direB = t => { let m = $("[data-as-bmsg]"); if (!m && t && $(".as-biens")) { $(".as-biens").insertAdjacentHTML("beforeend", `<p class="msg ia-msg err" data-as-bmsg role="alert"></p>`); m = $("[data-as-bmsg]"); } if (m) m.textContent = t; };
async function suivre(id, corps, dire = direB) {
  const P = E.projet, v = vue; if (!suivis[P.id]) suivis[P.id] = {};
  try {
    const r = await serveur(Object.assign({ projet: P.id, action: "suivre", bien: id }, corps), "trouver-biens"), avant = suivis[P.id][id];
    if (r.suivi) suivis[P.id][id] = r.suivi; else delete suivis[P.id][id];
    if (!(avant && r.suivi && avant.statut === r.suivi.statut)) delete favoris[P.id];
    signaler(); return true;
  } catch (e) { if (dire !== direB || ouverte(v)) dire(e.message); return false; }
}
async function basculer(b, id, corps) { b.disabled = true; const v = vue, P = E.projet.id, z = $(".as-biens"), haut = z.scrollTop, ok = await suivre(id, corps); if (!ouverte(v) || E.projet.id !== P) return; b.disabled = false; if (ok) { biens(); $(".as-biens").scrollTop = haut; } }
async function lireFavoris() {
  const P = E.projet, v = vue, pour = empreinte(P); charge = true; let r = null, err = "";
  try { r = await serveur({ projet: P.id, action: "favoris" }, "trouver-biens"); } catch (e) { err = e.message; }
  charge = false; if (r) noterSuivis(P.id, r.favoris);
  favoris[P.id] = { pour, erreur: err, biens: r ? r.favoris.map(x => x.bien) : [], partis: r ? r.favoris.filter(x => !x.bien).map(x => x.ref) : [] };
  for (const b of favoris[P.id].biens) if (b) fiches[b.id] = Object.assign({}, b, { avis: null });
  signaler(); if (ouverte(v)) biens();
}
function ecranFavoris(z, sous) {
  const P = E.projet, F = favoris[P.id];
  if (!F || (!F.erreur && perime(F, P))) { z.innerHTML = sous + `<p class="hint" role="status">Lecture de vos favoris…</p>`; if (!charge) lireFavoris(); return; }
  if (F.erreur) { z.innerHTML = sous + `<div class="as-m err">${esc(F.erreur)}</div><div class="ctas"><button type="button" class="btn" data-as-relire>Réessayer</button></div>`; return; }
  const L = F.biens.filter(Boolean);
  const note = b => `<form class="as-note" data-as-commenter="${esc(b.id)}"><label for="as-co-${esc(b.id)}">Votre note</label><textarea class="txt" id="as-co-${esc(b.id)}" maxlength="1000" placeholder="Visite prévue, questions au vendeur…">${esc(suivi(b.id) ? suivi(b.id).commentaire : "")}</textarea><div class="ctas"><button type="submit" class="btn sm">Enregistrer la note</button></div></form>`;
  z.innerHTML = sous + (!L.length && !F.partis.length ? `<p>Aucun favori pour ce projet. Touchez « Garder » sur un bien pour le retrouver ici.</p>` : `<p class="hint">Annonces relues à l'instant : prix et disponibilité du jour.</p>`)
    + L.map(b => (b.retire ? `<div class="as-al">Le bien suivant n'est plus en vente.</div>` : "") + carte(b, note(b))).join("")
    + F.partis.map(id => `<div class="as-al">Une annonce gardée n'existe plus chez le fournisseur. <button type="button" class="btn sm" data-as-garder="${esc(id)}" aria-pressed="true">Retirer</button></div>`).join("") + `<p class="msg ia-msg err" data-as-bmsg role="alert"></p>`;
}
/* ---------- Analyse d'un bien, ou comparaison de deux : les chiffres viennent du moteur du simulateur (analyse.js) ---------- */
const loyerDe = id => { const k = E.projet.id + id; return k in loyers ? loyers[k] : suivi(id) && suivi(id).loyer || loyerSim(id); };
const loyerSim = id => { const x = loue() && simDe(id); return x && x.s.location !== "courte" && x.s.loyer > 0 ? Math.round(x.s.loyer) : null; }; // le loyer réglé dans la simulation de ce bien
function analyse(id) { const f = fiches[id], b = trouver(id) || f; return racine.BilanAnalyse.analyser(B.moteur, Object.assign({}, f, { avis: b.avis }), C.depuisFiche(f, B.lireAnnonce, B.hoteDe), E.projet, loyerDe(id)); }
function pourAssistant(id, comparer) {
  const b = trouver(id) || fiches[id], a = analyse(id), av = b.avis, S = secteurs[id], W = S && S.ventes, v = racine.BilanAnalyse.verifications(b, E.projet), mots = { ok: "Respecté", presque: "Presque respecté", non: "Non respecté", inconnu: "Non précisé" };
  return { type: b.type, ville: b.ville, dpe: b.dpe, officiel: S && S.pourIA || [], chiffres: W ? Object.assign({ ventes_mediane: W.mediane, ventes_nombre: W.nombre }, W.ecart === null ? {} : { ventes_ecart: W.ecart }, a.chiffres) : a.chiffres, regimes: comparer && a.sim ? racine.BilanAnalyse.regimes(B.moteur, a.sim) : null, hypotheses: a.hypotheses.concat(loyerSim(id) && loyerSim(id) === a.chiffres.loyer ? "Loyer repris de la simulation de ce bien" : [], a.bloque || []), points: (av ? av.criteres.map(c => `${mots[c.statut]} : ${c.detail}`).concat(av.atouts, av.attention, av.averifier.map(t => "À vérifier, la personne veut l'éviter : " + t)) : []).concat(a.alertes), averifier: v.points.concat(v.documents.map(t => "À demander : " + t)) };
}
async function etudier(ids) {
  const P = E.projet, v = vue; if (!etudes[P.id]) POSITION[P.id] = $(".as-biens").scrollTop; direB("");
  try { for (const id of ids) if (!fiches[id]) fiches[id] = (await serveur({ id }, "trouver-biens")).bien; } catch (e) { if (ouverte(v)) { biens(); direB(e.message); } return; }
  if (!ouverte(v) || E.projet.id !== P.id) return; etudes[P.id] = ids; biens(); $(".as-biens").scrollTop = 0; ids.forEach(retenir); ids.forEach(lireSecteur);
}
/* Données publiques autour du bien (ventes passées, risques, urbanisme), lues par le serveur. La position ne sert que si l'annonce la donne au point près. */
async function lireSecteur(id) {
  if (secteurs[id] && !secteurs[id].erreur && !secteurs[id].blocs.some(x => x.etat === "panne")) return;
  const f = fiches[id], p = f.position, v = vue; delete secteurs[id]; montrerSecteur(id);
  try { if (!f.commune) throw dite("L'annonce ne précise pas la commune."); secteurs[id] = await serveur({ action: "secteur", commune: f.commune, categorie: f.categorie, prixM2: f.prixM2, point: p && p.precision === "point" ? { lon: p.lon, lat: p.lat } : null }, "trouver-biens"); }
  catch (e) { secteurs[id] = { erreur: e.message, blocs: [], pourIA: [], ventes: null }; }
  if (ouverte(v)) montrerSecteur(id);
}
const montrerSecteur = id => { for (const z of document.querySelectorAll("#dialog [data-as-secteur]")) if (z.dataset.asSecteur === id) z.innerHTML = officiel(id); };
function officiel(id) {
  const S = secteurs[id], encore = `<button type="button" class="btn sm" data-as-resecteur="${esc(id)}">Réessayer</button>`; if (!S) return `<p class="hint" role="status">Lecture des données officielles…</p>`;
  if (S.erreur) return `<div class="as-al">${esc(S.erreur)} ${encore}</div>`;
  return S.blocs.map(x => `<div class="as-of"><h4>${esc(x.titre)}</h4><p>${esc(x.phrase)}${x.etat === "panne" ? " " + encore : ""}</p>${x.points.length > 3 ? `<details><summary>${B.plural(x.points.length, "point")} à lire</summary>${puces(x.points)}</details>` : puces(x.points)}${x.limite ? `<p class="hint">${esc(x.limite)}</p>` : ""}
    <p class="hint">Source : <a href="${esc(/^https:\/\//.test(x.source.url) ? x.source.url : "")}" target="_blank" rel="noopener noreferrer">${esc(x.source.nom)}</a>${x.date ? `. ${esc(x.date)}` : ""}.${x.fiabilite ? ` Fiabilité pour ce bien : <b>${x.fiabilite}</b>.` : ""}</p></div>`).join("");
}
const puces = L => L.length ? `<ul>${L.map(t => `<li>${esc(t)}</li>`).join("")}</ul>` : "";
/* Garde les chiffres de l'analyse pour la retrouver plus tard. Un échec ne gêne pas la lecture : l'analyse est déjà à l'écran. */
async function retenir(id) {
  const P = E.projet.id, b = fiches[id], a = analyse(id); if (a.bloque) return;
  try { await serveur({ projet: P, action: "analyse", bien: id, type: b.type, ville: b.ville, chiffres: a.chiffres }, "trouver-biens"); delete analyses[P]; signaler(); } catch (e) {}
}
async function lireAnalyses() {
  const P = E.projet.id; if (analyses[P]) return; analyses[P] = { charge: true, liste: [] };
  try { analyses[P] = { liste: (await serveur({ projet: P, action: "analyses" }, "trouver-biens")).analyses }; } catch (e) { analyses[P] = { erreur: e.message, liste: [] }; }
  signaler();
}
const LIGNES = [["note", "Accord avec votre projet", v => v + " sur 100"], ["prix", "Prix affiché"], ["prix_m2", "Prix au m²", v => B.nf(v < 100 ? 2 : 0).format(v) + " €"], ["surface", "Surface", v => B.nf(1).format(v) + " m²"], ["terrain", "Surface du terrain", v => B.nf(0).format(v) + " m²"], ["frais_notaire", "Frais de notaire"], ["agence", "Honoraires d'agence"], ["travaux", "Travaux"], ["mobilier", "Mobilier"], ["cout_total", "Coût total"], ["apport", "Apport"], ["emprunt", "À emprunter"], ["mensualite", "Mensualité, assurance comprise"], ["cout_credit", "Coût total du crédit"]];
const LOCATIF = [["loyer_equilibre", "Loyer à partir duquel il se paie seul"], ["cashflow", "Reste chaque mois, après impôts"], ["cashflow_prudent", "Si ça se passe moins bien"], ["cashflow_difficile", "Si ça se passe mal"], ["rendement_brut", "Rendement brut", v => B.nf(1).format(v) + " %"], ["rendement_net", "Rendement net de charges", v => B.nf(1).format(v) + " %"], ["prix_equilibre", "Prix auquel il se paierait seul"]];
function bref(a) {
  const c = a.chiffres; if (a.bloque) return a.bloque;
  if (a.sansCalcul) return c.prix_m2 ? `Soit ${B.nf(c.prix_m2 < 100 ? 2 : 0).format(c.prix_m2)} € par m²${c.terrain ? " de terrain" : ""}.` : "";
  if (!loue()) return `${B.eur(c.mensualite)} par mois pendant ${c.duree} ans, pour un coût total de ${B.eur(c.cout_total)}.`;
  if (c.cashflow === undefined) return c.loyer_equilibre ? `Il se paie seul à partir de ${B.eur(c.loyer_equilibre)} de loyer par mois. Saisissez un loyer pour voir le résultat.` : "Saisissez un loyer pour voir le résultat.";
  return c.cashflow >= 0 ? `Il se paie seul : il reste ${B.eur(c.cashflow)} par mois.` : `Vous complétez ${B.eur(-c.cashflow)} par mois.`;
}
function etude(z) {
  const P = E.projet, ids = etudes[P.id], L = ids.map(id => ({ id, b: trouver(id) || fiches[id], a: analyse(id), v: racine.BilanAnalyse.verifications(trouver(id) || fiches[id], P) })), loc = loue() && L.some(x => !x.a.sansCalcul), deux = L.length === 2;
  const range = ([k, nom, f]) => L.some(x => x.a.chiffres[k] !== undefined) ? `<tr><th scope="row">${nom}</th>${L.map(({ a }) => { const v = a.chiffres[k]; return `<td>${v === undefined ? "Non connu" : `<b${/^cashflow/.test(k) ? ` class="${v < 0 ? "non" : "oui"}"` : ""}>${f ? f(v) : B.eur(v)}</b>`}</td>`; }).join("")}</tr>` : "";
  const saisie = loc ? `<tr><th scope="row">Loyer par mois, hors charges</th>${L.map(({ id, a }) => `<td><input class="txt" inputmode="numeric" maxlength="7" data-as-loyer="${esc(id)}" aria-label="Loyer par mois, ${esc(nomBien(id))}" placeholder="À saisir" value="${loyerDe(id) || a.chiffres.loyer || ""}"></td>`).join("")}</tr>` : "";
  const autres = []; for (const M of [favoris[P.id], recherches[P.id]]) for (const b of M && M.biens || []) if (b && !ids.includes(b.id) && !autres.some(x => x.id === b.id) && !(suivi(b.id) && suivi(b.id).statut === "ecarte")) autres.push(b);
  z.innerHTML = `<div class="ctas" style="margin-top:0"><button type="button" class="btn sm" data-as-fermer-etude>Retour aux biens</button></div><h3>${deux ? "Comparaison de deux biens" : "Analyse du bien"}</h3>
    ${L.map(({ id, a }) => `<div class="as-al"><b>${esc(nomBien(id))}.</b> ${esc(bref(a))}</div>${loc && loyerSim(id) && loyerSim(id) !== a.chiffres.loyer ? `<div class="as-al">Votre simulation de ce bien utilise un loyer de ${B.eur(loyerSim(id))}. <button type="button" class="btn sm" data-as-loyer-sim="${esc(id)}">Utiliser ce loyer</button></div>` : loc && loyerSim(id) ? `<p class="hint">Loyer repris de votre simulation de ce bien.</p>` : ""}`).join("")}
    ${E.ia ? `<h3>Demander l'avis de l'assistant</h3><p class="hint">Il reçoit ces chiffres, les données officielles et votre projet, pas le texte de l'annonce ni les photos.</p><div class="as-choix">${(deux ? ["Lequel me conseillez-vous ?", "Quelles sont les différences importantes ?"] : vend() ? ["En quoi ce bien ressemble-t-il au mien ?", "Comment préparer ma vente ?"] : ["Est-ce une bonne affaire ?", "Quels sont les risques ?", "Que vérifier avant une visite ?", "Quels documents demander ?"]).map(q => `<button type="button" class="btn sm" data-as-demander="${esc(q)}"${attente ? " disabled" : ""}>${esc(q)}</button>`).join("")}</div>` : ""}
    <table class="as-et"><thead><tr><td></td>${L.map(({ id, b }) => `<th scope="col">${esc(b.titre)} ${B.dpeBadge(b.dpe)}</th>`).join("")}</tr></thead><tbody>${saisie}${loc ? LOCATIF.map(range).join("") : ""}${LIGNES.map(range).join("")}</tbody></table>
    ${loc ? `<p class="hint">Le loyer n'est jamais inventé : relevez deux ou trois annonces de location semblables dans le quartier. « Moins bien » : loyer 5 % plus bas et un mois vide de plus par an. « Mal » : loyer 10 % plus bas, deux mois vides de plus, charges et taux plus élevés.</p>` : ""}
    ${deux ? `<div class="ctas"><button type="button" class="btn sm" data-as-seul>Ne garder que le premier</button></div>` : autres.length ? `<h3><label for="as-comparer">Comparer avec un autre bien</label></h3><select class="selbox" id="as-comparer"><option value="">Choisir</option>${autres.map(b => `<option value="${esc(b.id)}">${esc(nomBien(b.id) + (b.surface ? `, ${B.nf(1).format(b.surface)} m²` : ""))}</option>`).join("")}</select>` : ""}
    ${L.map(({ id }) => `<h3>Données officielles${deux ? ` : ${esc(nomBien(id))}` : ""}</h3><div data-as-secteur="${esc(id)}">${officiel(id)}</div>`).join("")}
    ${L.map(({ id, a }) => a.hypotheses.length || a.alertes.length ? `<h3>${deux ? esc(nomBien(id)) : "Ce qui a servi au calcul"}</h3><ul class="as-pts">${liste(a.alertes.map(t => ["doute", t]))}</ul><ul class="hint">${a.hypotheses.map(t => `<li>${esc(t)}</li>`).join("")}</ul>` : "").join("")}
    ${L.filter((x, i) => !i || x.v.points.join() !== L[0].v.points.join()).map(({ id, v }) => `<h3>${v.titre}${deux && L[1].v.points.join() !== L[0].v.points.join() ? ` : ${esc(nomBien(id))}` : ""}</h3><ul class="as-pts">${liste(v.points.map(t => ["doute", t]))}</ul><details><summary>${vend() ? "Documents à préparer" : "Documents à demander"}</summary><ul class="hint">${v.documents.map(t => `<li>${esc(t)}</li>`).join("")}</ul></details><p class="hint">Sites officiels : ${v.liens.map(([t, u]) => `<a href="${u}" target="_blank" rel="noopener noreferrer">${esc(t)}</a>`).join(" · ")}</p>`).join("")}
    <p class="hint">Estimation, pas un conseil en investissement. ${loc && L.every(x => simulable(x.b)) ? "Pour tout régler, ouvrez « Voir et simuler »." : ""}</p><p class="msg ia-msg err" data-as-bmsg role="alert"></p>`;
}
async function poserLoyer(champ) {
  const id = champ.dataset.asLoyer, n = Math.round(parseFloat(champ.value.replace(/[\s\u00a0\u202f€]/g, "").replace(",", "."))), v = champ.value.trim() ? n : null;
  if (v !== null && !(v > 0 && v <= 100000)) return direB("Ce loyer ne convient pas : indiquez un montant par mois.");
  const garde = suivi(id) && suivi(id).statut === "favori"; loyers[E.projet.id + id] = v; const haut = $(".as-biens").scrollTop; biens(); $(".as-biens").scrollTop = haut; retenir(id);
  if (garde) await suivre(id, { loyer: v });
}
function demander(q) {
  const ids = etudes[E.projet.id], noms = ids.map(nomBien); if (attente) return; sujets[E.projet.id] = ids.slice(); montrer("conversation");
  envoyer(ids.length === 2 ? `${q} Bien A : ${noms[0]}. Bien B : ${noms[1]}.` : `${q} ${noms[0]}.`);
}
const montrer = p => { panneau = p; const z = $(".as"); z.dataset.panneau = p; for (const b of z.querySelectorAll("[data-as-onglet]")) b.setAttribute("aria-selected", b.dataset.asOnglet === p); if (p === "conversation") fil(); if (p === "biens") biens(); };

const ouvrir = () => C.avecCompte("assistant");
document.addEventListener("click", async ev => {
  const c = s => ev.target.closest && ev.target.closest(s); let b;
  if (c("[data-as-ouvrir]")) return ouvrir();
  if (c("[data-as-retour]")) { vue++; dessiner(); $(".as-biens").scrollTop = POSITION[E.projet.id] || 0; return; }
  if (!c(".as")) return;
  if (c("[data-as-chercher]")) return chercher([]);
  if (b = c("[data-as-elargir]")) return chercher(recherches[E.projet.id].cles.concat(b.dataset.asElargir));
  if (b = c("[data-as-sous]")) { onglet = b.dataset.asSous; return biens(); }
  if (c("[data-as-relire]")) { delete favoris[E.projet.id]; return biens(); }
  if (b = c("[data-as-garder]")) return basculer(b, b.dataset.asGarder, { statut: b.getAttribute("aria-pressed") === "true" ? null : "favori" });
  if (b = c("[data-as-ecarter]")) return basculer(b, b.dataset.asEcarter, { statut: "ecarte" });
  if (b = c("[data-as-reprendre]")) return basculer(b, b.dataset.asReprendre, { statut: null });
  if (b = c("[data-as-reafficher]")) { b.disabled = true; const P = E.projet.id; if (await suivre(null, { statut: null })) { for (const k in suivis[P]) if (suivis[P][k].statut === "ecarte") delete suivis[P][k]; if (E.projet.id === P) chercher(recherches[P].cles); } else b.disabled = false; return; }
  if (b = c("[data-as-etudier]")) { b.disabled = true; return etudier([b.dataset.asEtudier]); }
  if (b = c("[data-as-resecteur]")) return lireSecteur(b.dataset.asResecteur);
  if (c("[data-as-fermer-etude]")) { delete etudes[E.projet.id]; biens(); $(".as-biens").scrollTop = POSITION[E.projet.id] || 0; return; }
  if (c("[data-as-seul]")) return etudier(etudes[E.projet.id].slice(0, 1));
  if (b = c("[data-as-demander]")) return demander(b.dataset.asDemander);
  if (c("[data-as-sujet]")) { delete sujets[E.projet.id]; delete parle[E.projet.id]; return fil(); }
  if (b = c("[data-as-loyer-sim]")) return poserLoyer({ dataset: { asLoyer: b.dataset.asLoyerSim }, value: String(loyerSim(b.dataset.asLoyerSim)) });
  if (c("[data-as-suite]")) return chercher(recherches[E.projet.id].cles, true);
  if (b = c("[data-as-voir]")) return voir(b.dataset.asVoir);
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
    try { const r = await serveur({ action: "creer" }); if (!ouverte(v)) return; poser(r.projet); E.messages = []; edition = ""; souci = null; panneau = "conversation"; dessiner(); signaler(); } catch (e) { b.disabled = false; dire(e.message, true); }
    return;
  }
  if (b = c("[data-as-effacer]")) return confirmer(b, "Effacer toute la conversation de ce projet ? Le résumé est gardé.", async () => { const v = vue; await serveur({ action: "effacer", projet: E.projet.id }); if (!ouverte(v)) return; garder(""); E.messages = []; souci = null; fil(); resume(); dire("La conversation est effacée."); });
  if (b = c("[data-as-supprimer]")) return confirmer(b, "Supprimer ce projet, sa conversation, ses favoris et son historique ? C'est définitif.", async () => { const v = vue; await serveur({ action: "supprimer", projet: E.projet.id }); garder(""); if (ouverte(v)) await ouvrirEcran(); });
});
document.addEventListener("change", ev => {
  if (!ev.target.closest(".as")) return;
  if (ev.target.id === "as-projet") { const p = panneau; ouvrirEcran(null, ev.target.value); panneau = p; }
  else if (ev.target.id === "as-tri") { tri = ev.target.value; const h = $(".as-biens").scrollTop; biens(); $(".as-biens").scrollTop = h; $("#as-tri").focus(); }
  else if (ev.target.id === "as-comparer" && ev.target.value) etudier(etudes[E.projet.id].concat(ev.target.value));
  else if (ev.target.dataset.asLoyer) poserLoyer(ev.target);
  else if (ev.target.id === "as-parcours" && ev.target.value) modifier("parcours", ev.target.value);
});
document.addEventListener("input", ev => { if (ev.target.id === "as-texte") { brouillon = ev.target.value; ev.target.style.height = "auto"; ev.target.style.height = ev.target.scrollHeight + 2 + "px"; } });
document.addEventListener("keydown", ev => { if (ev.target.id === "as-texte" && ev.key === "Enter" && !ev.shiftKey && !ev.isComposing && !tel()) { ev.preventDefault(); envoyer(ev.target.value); } });
document.addEventListener("submit", ev => {
  if (ev.target.matches("[data-as-form]")) { ev.preventDefault(); envoyer($("#as-texte").value); }
  else if (ev.target.matches("[data-as-commenter]")) { ev.preventDefault(); const b = ev.target.querySelector("[type=submit]"); b.disabled = true; suivre(ev.target.dataset.asCommenter, { commentaire: ev.target.querySelector("textarea").value }).then(ok => { b.disabled = false; if (ok) b.textContent = "Note enregistrée"; }); }
  else if (ev.target.matches("[data-as-edit]")) { ev.preventDefault(); const k = ev.target.dataset.asEdit; ev.target.querySelector("[type=submit]").disabled = true; modifier(k, $("#as-v").value, $("#as-i") ? $("#as-i").value : undefined).then(() => { const b = $("[data-as-edit] [type=submit]"); if (b) b.disabled = false; }); }
});

const lanceur = document.createElement("button"); lanceur.type = "button"; lanceur.className = "as-bulle"; lanceur.dataset.asOuvrir = "";
lanceur.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h16v11H10l-5 4v-4H4z" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"/></svg><span>Assistant immobilier</span>`;
document.body.appendChild(lanceur);
C.ecrans.assistant = { titre: TITRE, ouvrir: s => ouvrirEcran(s) };
/* Ce que la page « Votre projet immobilier » utilise. Elle affiche ; tout ce qui agit reste ici. */
const fenetre = (p, sous) => { vue++; edition = ""; panneau = p; if (sous) { onglet = sous; delete etudes[E.projet.id]; } dessiner(); };
racine.BilanAssistant = {
  ouvrir, etat: () => E, titre, nom, lisible, cherchable, vend, loue, trier, points, suivi, departs: DEPARTS, libelle: CHERCHER, essentielGroupes: GROUPES, enCours: () => ({ message: !!attente, recherche: cherche }),
  charger: async projet => { const r = await serveur({ action: "ouvrir", projet: projet || undefined }); if ($(".as")) return; E = r; souci = null; refuses = []; signaler(); },
  creer: async () => { const r = await serveur({ action: "creer" }); poser(r.projet); E.messages = []; souci = null; signaler(); },
  montrer: fenetre, dire: t => { fenetre("conversation"); envoyer(t); }, chercher: () => { fenetre("biens", "resultats"); chercher([]); }, etudier: id => { fenetre("biens", "resultats"); etudier([id]); }, voir: id => { fenetre("biens", "resultats"); voir(id); },
  garder: (id, oui, dire) => suivre(id, { statut: oui ? "favori" : null }, dire),
  resultats: () => { const R = recherches[E.projet.id]; return R && Object.assign({ perime: !R.erreur && R.pour !== empreinte(E.projet) }, R); },
  favoris: () => { const F = favoris[E.projet.id]; if ((!F || (!F.erreur && perime(F, E.projet))) && !charge) lireFavoris(); return F && !perime(F, E.projet) ? F : null; }, relireFavoris: () => { delete favoris[E.projet.id]; signaler(); },
  analyses: () => { const A = analyses[E.projet.id]; if (!A) lireAnalyses(); return A && !A.charge ? A : null; }, relireAnalyses: () => { delete analyses[E.projet.id]; signaler(); }
};
})(typeof window === "undefined" ? {} : window);

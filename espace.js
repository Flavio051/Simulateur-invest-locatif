/* « Votre projet immobilier » : la page d'accueil de l'assistant. Résumé du projet, biens recommandés, favoris et analyses récentes au même endroit.
   Cette page affiche seulement. Les données et les actions viennent d'assistant.js ; aucune recherche ne part sans un clic, car elle utilise le quota d'annonces. */
(function (racine) {
"use strict";
const B = racine.BilanLocatif, C = racine.BilanCompte, A = racine.BilanAssistant;
if (!B || !C || !A) return;
const { esc } = B, PAGE = "bilan-locatif-page", corps = document.body, $ = s => zone.querySelector(s), nf = (v, n) => B.nf(n || 0).format(v), maj = t => t ? t[0].toUpperCase() + t.slice(1) : "";
let etat = "vide", souci = "", brouillon = "", message = "", annonce = ""; // annonce : dernier projet signalé aux alertes ; etat : vide, charge, connexion, erreur, pret

const style = document.createElement("style");
style.textContent = `
.es-nav{display:inline-flex;gap:3px;background:var(--surface-3);border-radius:11px;padding:3px}
.es-nav button{border:0;background:none;border-radius:9px;padding:7px 13px;font:inherit;font-size:13.5px;font-weight:700;color:var(--muted);cursor:pointer;white-space:nowrap}
.es-nav [aria-current=page]{background:var(--surface);color:var(--ink);box-shadow:var(--shadow)}
.en-espace .simname,.en-espace .top .actions,.en-espace .m-hello,.en-espace .m-live,.en-espace .band,.en-espace .estbar,.en-espace .bench,.en-espace .foot{display:none!important}
.en-espace .top{justify-content:flex-start}
.es{display:grid;grid-template-columns:minmax(0,1fr) 340px;gap:18px;align-items:start}
.es>*{min-width:0}
.es h1{font-family:var(--f-display);font-size:clamp(23px,2.6vw,31px);letter-spacing:-.015em;line-height:1.15;margin:0}
.es h2{font-family:var(--f-display);font-size:18px;margin:0}
.es-tete{grid-column:1/-1;display:flex;flex-wrap:wrap;gap:10px 16px;align-items:end;justify-content:space-between;padding-top:6px}
.es-tete .es-choix{display:flex;gap:8px;align-items:center;flex-wrap:wrap}.es-tete .selbox{width:auto;max-width:min(320px,100%)}
.es-col{display:grid;gap:18px}
.es .card{padding:18px}
.es-t{display:flex;gap:10px;align-items:center;justify-content:space-between;margin-bottom:12px}
.es-t .lnk{flex:none}
.es .es-ia{background:var(--band);color:var(--band-ink);border-color:transparent}
.es-ia p{margin:8px 0 12px;white-space:pre-line;line-height:1.5;overflow-wrap:anywhere;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:5;overflow:hidden;max-width:75ch}
.es .es-ia .as-choix .btn{background:transparent;color:var(--band-ink);border-color:var(--band-muted)}
.es .es-ia .as-choix .btn:hover{border-color:var(--band-ink)}
.es-ia .lnk{color:var(--band-ink)}
.es-ia form{display:flex;gap:8px;margin-top:14px}.es-ia .txt{margin:0;flex:1;min-width:0;min-height:46px;background:var(--surface);color:var(--ink)}
.es-ia .hint{color:var(--band-muted);display:block;font-size:12.5px;margin:10px 0 0}
.es-g{display:grid;grid-template-columns:repeat(auto-fill,minmax(235px,1fr));gap:14px}
.es-b{border:1px solid var(--line);border-radius:14px;overflow:hidden;display:flex;flex-direction:column;background:var(--surface)}
.es-b .ph{width:100%;aspect-ratio:16/10;object-fit:cover;background:var(--surface-3);display:grid;place-items:center;color:var(--muted);font-size:12.5px}
.es-b .es-c{padding:12px;display:flex;flex-direction:column;gap:6px;flex:1}
.es-b h3{margin:0;font-size:15px;overflow-wrap:anywhere;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden}
.es-b p{margin:0}.es-b .as-bt{align-items:flex-start}.es-b .prix{font-size:17px;font-weight:700;font-variant-numeric:tabular-nums}
.es-b .as-pts{margin:2px 0 4px;font-size:13px}.es-b .ctas{margin-top:auto;padding-top:6px;flex-wrap:nowrap}.es-b [data-es-garder]{flex:none}
.es-an{list-style:none;margin:0;padding:0}
.es-an li{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:4px 12px;align-items:center;padding:11px 0;border-bottom:1px solid var(--line)}
.es-an li:last-child{border:0;padding-bottom:0}.es-an li:first-child{padding-top:0}
.es-an b{overflow-wrap:anywhere}.es-an small{display:block;color:var(--muted);font-size:13px}
.es-l{margin:0}.es-l div{padding:8px 0;border-bottom:1px solid var(--line)}
.es-l dt{color:var(--muted);font-size:12.5px}.es-l dd{margin:0;font-weight:600;overflow-wrap:anywhere}
.es-vide{color:var(--muted);margin:0 0 10px;max-width:60ch}
[data-espace-alertes]:empty{display:none}
.es-seul{max-width:560px;padding:22px!important;margin:12px 0}
@media (max-width:1000px){.es{grid-template-columns:minmax(0,1fr)}}
@media (max-width:760px){
  .es-nav{display:none}
  .es .card{padding:15px}
  .m-nav.es-4{grid-template-columns:repeat(4,1fr)}.m-nav.es-4 .pi{width:50px}
  .en-espace .top{justify-content:space-between}
  .es-tete .es-choix,.es-tete .selbox{width:100%;max-width:none}
  .es-g{display:flex;gap:12px;overflow-x:auto;scroll-snap-type:x mandatory;margin:0 -15px;padding:0 15px 6px;scroll-padding:0 15px}
  .es-b{flex:0 0 min(84%,320px);scroll-snap-align:start}.es-b:only-child{flex-basis:100%}
}`;
document.head.appendChild(style);

/* ---------- La page et sa navigation ---------- */
const zone = document.createElement("main"); zone.className = "es"; zone.id = "espace"; zone.hidden = true;
document.querySelector(".bench").after(zone);
const nav = document.createElement("nav"); nav.className = "es-nav"; nav.setAttribute("aria-label", "Pages");
nav.innerHTML = `<button type="button" data-es-page="espace">Votre projet immobilier</button><button type="button" data-es-page="simulateur">Simulateur</button>`;
document.querySelector(".top .brand").after(nav);
const bas = document.querySelector("#m-nav"); bas.classList.add("es-4");
bas.insertAdjacentHTML("afterbegin", `<button type="button" data-es-page="espace"><span class="pi"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 4.5h7v8H4zM13.5 4.5H20v5h-6.5zM13.5 12H20v7.5h-6.5zM4 15h7v4.5H4z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg></span><span>Mon espace</span></button>`);
bas.querySelector("button[data-vue=saisie] > span:last-child").textContent = "Le bien"; // « Mon projet » désignerait deux choses
const ici = () => corps.classList.contains("en-espace");
function page(oui, debut) {
  corps.classList.toggle("en-espace", oui); zone.hidden = !oui;
  for (const b of document.querySelectorAll("[data-es-page]")) if ((b.dataset.esPage === "espace") === oui) b.setAttribute("aria-current", "page"); else b.removeAttribute("aria-current");
  for (const b of bas.querySelectorAll("[data-vue]")) if (!oui && b.dataset.vue === corps.dataset.vue) b.setAttribute("aria-current", "page"); else b.removeAttribute("aria-current");
  if (debut && !oui) return;
  try { oui ? localStorage.setItem(PAGE, "espace") : localStorage.removeItem(PAGE); } catch (e) {}
  scrollTo(0, 0); annonce = ""; if (oui) charger(); else dispatchEvent(new Event("resize"));
}
async function charger(projet) {
  if (etat === "charge") return; if (A.etat() && !projet) { etat = "pret"; return dessiner(); }
  etat = "charge"; dessiner(); let s = null;
  try { s = await C.session(); if (!s) etat = "connexion"; else { await A.charger(projet); etat = "pret"; } }
  catch (e) { etat = e.code === "connexion" ? "connexion" : "erreur"; souci = e.dite ? e.message : "Connexion impossible. Vérifiez votre réseau et réessayez."; }
  dessiner();
}

/* ---------- Les blocs ---------- */
const seul = (texte, bouton) => `<div class="es-tete"><h1>Votre projet immobilier</h1></div><section class="card es-seul"><p style="margin-top:0">${texte}</p>${bouton}</section>`;
function dessiner() {
  if (!ici()) return;
  if (etat === "connexion") { zone.innerHTML = seul("Décrivez votre projet, l'assistant cherche avec vous. Votre projet, vos favoris et vos analyses se retrouvent ici, sur tous vos appareils.", `<button type="button" class="btn primary" data-es-connexion>Me connecter</button>`); return; }
  if (etat === "erreur") { zone.innerHTML = seul(esc(souci), `<button type="button" class="btn primary" data-es-relire>Réessayer</button>`); return; }
  if (etat !== "pret" || !A.etat()) { zone.innerHTML = seul("Ouverture de votre projet…", ""); zone.setAttribute("aria-busy", "true"); return; }
  const E = A.etat(), P = E.projet, champ = $("#es-texte"), actif = champ && document.activeElement === champ ? [champ.selectionStart, champ.selectionEnd] : null, garde = $("[data-espace-alertes]");
  const focus = document.activeElement && zone.contains(document.activeElement) && [...document.activeElement.attributes].filter(x => /^data-es-/.test(x.name)).map(x => `[${x.name}="${CSS.escape(x.value)}"]`).join("");
  zone.removeAttribute("aria-busy");
  zone.innerHTML = `<div class="es-tete"><h1>Votre projet immobilier</h1><div class="es-choix">${E.projets.length > 1 ? `<label for="es-projet" class="hint">Projet affiché</label><select class="selbox" id="es-projet">${E.projets.map(p => `<option value="${esc(p.id)}"${p.id === P.id ? " selected" : ""}>${esc(A.titre(p))}</option>`).join("")}</select>` : ""}<button type="button" class="btn" data-es-nouveau>Nouveau projet</button></div></div>
    <div class="es-col">${message ? `<p class="msg err" role="alert" style="margin:0">${esc(message)}</p>` : ""}${assistant(E)}<section class="card" data-espace-alertes data-projet="${esc(P.id)}"></section>${E.projet.parcours ? recommandes(P) + favoris() + analyses() : ""}</div>
    <aside class="es-col">${resume(E)}</aside>`;
  if (garde && garde.dataset.projet === P.id) $("[data-espace-alertes]").replaceWith(garde); // contenu rempli par une autre partie du site
  const t = $("#es-texte"); if (t) { t.value = brouillon; if (actif) { t.focus(); t.setSelectionRange(actif[0], actif[1]); } }
  if (focus && $(focus)) $(focus).focus({ preventScroll: true });
  const z = P.criteres.zones ? P.criteres.zones.valeur : ""; if (annonce !== P.id + z) { annonce = P.id + z; racine.dispatchEvent(new CustomEvent("bilan-espace", { detail: { projet: P.id, zone: z } })); }
}
function assistant(E) {
  const M = E.messages, der = M.filter(m => m.auteur === "assistant").pop(), occupe = A.enCours().message, choix = occupe ? [] : !M.length ? (E.projet.parcours ? [] : A.departs) : M[M.length - 1].auteur === "assistant" ? der.choix || [] : [];
  return `<section class="card es-ia"><div class="es-t" style="margin:0"><h2>Votre assistant</h2>${M.length ? `<button type="button" class="lnk" data-es-montrer="conversation">Voir la conversation</button>` : ""}</div>
    <p>${occupe ? "L'assistant prépare sa réponse…" : der ? esc(der.texte) : E.ia ? "Quel est votre projet immobilier ? Dites-le simplement, avec vos mots : je pose ensuite mes questions une par une." : "La conversation n'est pas encore activée. Vous pouvez déjà décrire votre projet dans le résumé."}</p>
    ${E.ia && choix.length ? `<div class="as-choix">${choix.map(c => `<button type="button" class="btn sm" data-es-dire="${esc(c)}">${esc(c)}</button>`).join("")}</div>` : ""}
    ${E.ia ? `<form data-es-form><input class="txt" id="es-texte" maxlength="2000" autocomplete="off" placeholder="${M.length ? "Répondez, ou posez une question" : "Je cherche une maison à Reims…"}" aria-label="Votre message à l'assistant"><button type="submit" class="btn primary"${occupe ? " disabled" : ""}>Envoyer</button></form><span class="hint">Une IA peut se tromper. N'écrivez pas d'information sensible.</span>` : ""}</section>`;
}
const LIGNES = 7;
function resume(E) {
  const P = E.projet, L = A.essentielGroupes.flatMap(([, x]) => x).filter(k => P.criteres[k] && E.champs[k]), ordre = { indispensable: 0, important: 1, redhibitoire: 1 };
  L.sort((a, b) => { const r = k => ordre[P.criteres[k].importance] === undefined ? 2 : ordre[P.criteres[k].importance]; return r(a) - r(b); });
  const manque = P.bilan.manque.map(k => A.nom(k).toLowerCase()), plus = L.length - LIGNES;
  return `<section class="card"><div class="es-t"><h2>Résumé du projet</h2><button type="button" class="lnk" data-es-montrer="resume">Modifier</button></div>
    <dl class="es-l"><div><dt>Type de projet</dt><dd>${esc(E.parcours[P.parcours] || "À préciser")}</dd></div>${L.slice(0, LIGNES).map(k => `<div><dt>${esc(A.nom(k))}${P.criteres[k].origine === "deduit" ? " · à confirmer" : ""}</dt><dd>${esc(A.lisible(k, P.criteres[k].valeur))}</dd></div>`).join("")}</dl>
    ${plus > 0 ? `<p class="hint">Et ${plus > 1 ? plus + " autres informations" : "une autre information"}.</p>` : ""}${P.parcours && manque.length ? `<p class="hint">Il manque encore : ${esc(manque.join(", "))}.</p>` : ""}${P.bilan.alertes.map(t => `<div class="as-al">${esc(t)}</div>`).join("")}</section>`;
}
const bloc = (titre, corps, lien) => `<section class="card"><div class="es-t"><h2>${titre}</h2>${lien || ""}</div>${corps}</section>`;
function carte(b) {
  const a = b.avis, s = A.suivi(b.id), garde = !!s && s.statut === "favori", li = (c, x, t) => `<li class="${c}"><span class="s" aria-hidden="true">${x}</span><span>${esc(t)}</span></li>`;
  const de = st => a.criteres.filter(c => c.statut === st).map(c => c.detail), forts = a ? de("ok").concat(a.atouts).slice(0, 2) : [], faibles = a ? de("non").concat(de("presque"), a.attention).slice(0, 2) : [], doute = a && !faibles.length ? de("inconnu").slice(0, 1) : [];
  return `<article class="es-b">${b.photo ? `<img class="ph" data-photo tabindex="0" role="button" src="${esc(b.photo)}" alt="Agrandir la photo" loading="lazy" referrerpolicy="no-referrer">` : `<div class="ph">Sans photo</div>`}<div class="es-c">
    <div class="as-bt"><div><p class="prix">${B.eur(b.prix)}</p><p>${esc([maj(b.type), b.surface ? nf(b.surface, 1) + " m²" : b.terrain ? nf(b.terrain) + " m²" : "", b.ville].filter(Boolean).join(" · "))}</p></div>${a && a.note !== null ? `<div class="as-n ${a.groupe}"><b>${a.note}</b><small>sur 100</small></div>` : ""}</div>
    <h3>${esc(b.titre)}</h3>${b.retire ? `<div class="as-al" style="margin:0">Ce bien n'est plus en vente.</div>` : ""}
    <ul class="as-pts">${forts.map(t => li("plus", "+", t)).join("")}${faibles.map(t => li("moins", "−", t)).join("")}${doute.map(t => li("doute", "?", t)).join("")}</ul>
    <div class="ctas"><button type="button" class="btn sm primary" data-es-etudier="${esc(b.id)}">Analyser</button><button type="button" class="btn sm" data-es-voir="${esc(b.id)}">Voir l'annonce</button><button type="button" class="btn sm" data-es-garder="${esc(b.id)}" aria-pressed="${garde}" aria-label="${garde ? "Retirer des favoris" : "Garder dans mes favoris"}">${garde ? "♥" : "♡"}</button></div></div></article>`;
}
const RANG = { exact: 0, verifier: 1, partiel: 2 }, TROIS = 3;
function recommandes(P) {
  const R = A.resultats(), titre = A.vend() ? "Annonces comparables" : "Biens recommandés", bouton = t => `<button type="button" class="btn primary" data-es-chercher>${t}</button>`;
  if (P.bilan.sansAnnonce) return bloc(titre, `<p class="es-vide" style="margin:0">${esc(P.bilan.sansAnnonce)}</p>`);
  if (!A.cherchable()) return bloc(titre, `<p class="es-vide">La recherche s'ouvrira dès que l'essentiel de votre projet sera connu et confirmé.</p><button type="button" class="btn" data-es-montrer="resume">Compléter mon projet</button>`);
  if (A.enCours().recherche) return bloc(titre, `<p class="es-vide" role="status">Recherche des biens et calcul des notes…</p>`);
  if (!R) return bloc(titre, `<p class="es-vide">Votre projet contient l'essentiel. ${A.vend() ? "Regardez à quels prix se proposent les biens proches du vôtre." : "Chaque bien trouvé recevra une note sur 100 selon vos critères."}</p>${bouton(A.libelle())}`);
  if (R.erreur) return bloc(titre, `<p class="es-vide">${esc(R.erreur)}</p>${bouton("Réessayer")}`);
  const L = R.biens.filter(b => !(A.suivi(b.id) && A.suivi(b.id).statut === "ecarte")), T = A.trier(L).sort((x, y) => RANG[x.avis.groupe] - RANG[y.avis.groupe]).slice(0, TROIS);
  return bloc(titre, (R.perime ? `<div class="as-al" style="margin-top:0">Votre projet a changé depuis cette recherche. <button type="button" class="btn sm" data-es-chercher>Relancer</button></div>` : "") + (T.length ? `<div class="es-g">${T.map(carte).join("")}</div>` : `<p class="es-vide">Aucun bien ne correspond pour l'instant. Ouvrez la recherche pour voir ce que vous pouvez assouplir.</p>`),
    `<button type="button" class="lnk" data-es-montrer="biens" data-sous="resultats">${L.length > TROIS ? `Voir les ${L.length} biens` : "Ouvrir la recherche"}</button>`);
}
function favoris() {
  const F = A.favoris(), L = F ? F.biens.filter(Boolean) : [], tous = `<button type="button" class="lnk" data-es-montrer="biens" data-sous="favoris">${L.length > TROIS ? `Voir les ${L.length} favoris` : "Ouvrir mes favoris"}</button>`;
  if (!F) return bloc("Vos favoris", `<p class="es-vide" role="status" style="margin:0">Lecture de vos favoris…</p>`);
  if (F.erreur) return bloc("Vos favoris", `<p class="es-vide">${esc(F.erreur)}</p><button type="button" class="btn sm" data-es-favoris>Réessayer</button>`);
  if (!L.length && !F.partis.length) return bloc("Vos favoris", `<p class="es-vide" style="margin:0">Touchez ♡ sur un bien pour le retrouver ici, avec son prix du jour.</p>`);
  return bloc("Vos favoris", `<div class="es-g">${L.slice(0, TROIS).map(carte).join("")}</div>${F.partis.length ? `<p class="hint">${F.partis.length > 1 ? F.partis.length + " annonces gardées n'existent" : "Une annonce gardée n'existe"} plus chez le fournisseur.</p>` : ""}`, tous);
}
function resultat(c) {
  if (c.cashflow !== undefined) return c.cashflow >= 0 ? `Il reste ${B.eur(c.cashflow)} par mois` : `À compléter : ${B.eur(-c.cashflow)} par mois`;
  if (c.loyer_equilibre !== undefined) return `Se paie seul à partir de ${B.eur(c.loyer_equilibre)} de loyer`;
  if (c.mensualite !== undefined) return `Mensualité de ${B.eur(c.mensualite)}`;
  return c.prix_m2 !== undefined ? `${nf(c.prix_m2, c.prix_m2 < 100 ? 2 : 0)} € par m²` : "";
}
function analyses() {
  const X = A.analyses(); if (!X) return bloc("Analyses récentes", `<p class="es-vide" role="status" style="margin:0">Lecture de vos analyses…</p>`);
  if (X.erreur) return bloc("Analyses récentes", `<p class="es-vide">${esc(X.erreur)}</p><button type="button" class="btn sm" data-es-analyses>Réessayer</button>`);
  if (!X.liste.length) return bloc("Analyses récentes", `<p class="es-vide" style="margin:0">Les biens que vous analysez apparaîtront ici.</p>`);
  return bloc("Analyses récentes", `<ul class="es-an">${X.liste.slice(0, 5).map(a => `<li><div><b>${esc(maj(a.type) + (a.ville ? " à " + a.ville : ""))}, ${B.eur(a.chiffres.prix)}</b><small>${esc([resultat(a.chiffres), "le " + new Date(a.date).toLocaleDateString("fr-FR", { day: "numeric", month: "long" })].filter(Boolean).join(" · "))}</small></div><button type="button" class="btn sm" data-es-etudier="${esc(a.ref)}">Revoir</button></li>`).join("")}</ul>`);
}

/* ---------- Actions ---------- */
document.addEventListener("click", async ev => {
  const c = s => ev.target.closest && ev.target.closest(s); let b;
  if (b = c("[data-es-page]")) return page(b.dataset.esPage === "espace");
  if (ici() && c("#m-nav [data-vue],#m-nav [data-mnav],[data-mm]:not([data-mm='']),[data-tr-simuler]")) { page(false); return; } // ces boutons agissent sur le simulateur : on l'affiche
  if (!c("#espace")) return;
  message = "";
  if (c("[data-es-connexion]")) return C.avecCompte("espace");
  if (c("[data-es-relire]")) { etat = "vide"; return charger(); }
  if (b = c("[data-es-montrer]")) return A.montrer(b.dataset.esMontrer, b.dataset.sous);
  if (b = c("[data-es-dire]")) return A.dire(b.dataset.esDire);
  if (c("[data-es-chercher]")) return A.chercher();
  if (b = c("[data-es-etudier]")) return A.etudier(b.dataset.esEtudier);
  if (b = c("[data-es-voir]")) return A.voir(b.dataset.esVoir);
  if (c("[data-es-favoris]")) return A.relireFavoris();
  if (c("[data-es-analyses]")) return A.relireAnalyses();
  if (b = c("[data-es-garder]")) { b.disabled = true; await A.garder(b.dataset.esGarder, b.getAttribute("aria-pressed") !== "true", t => { message = t; dessiner(); }); return; }
  if (b = c("[data-es-nouveau]")) { b.disabled = true; try { await A.creer(); } catch (e) { message = e.message; dessiner(); } }
});
document.addEventListener("change", ev => { if (ev.target.id === "es-projet") charger(ev.target.value); });
document.addEventListener("input", ev => { if (ev.target.id === "es-texte") brouillon = ev.target.value; });
document.addEventListener("submit", ev => { if (!ev.target.matches("[data-es-form]")) return; ev.preventDefault(); const t = brouillon.trim(); if (!t || A.enCours().message) return; brouillon = ""; A.dire(t); });
let prevu = 0; racine.addEventListener("bilan-assistant", () => { if (prevu) return; prevu = setTimeout(() => { prevu = 0; if (A.etat()) etat = "pret"; dessiner(); }, 0); });

C.ecrans.espace = { titre: "Votre projet immobilier", ouvrir: () => { const x = document.querySelector("#dialog .x"); if (x) x.click(); if (etat === "connexion") etat = "vide"; page(true); } };
let der = ""; try { der = localStorage.getItem(PAGE); } catch (e) {}
page(der === "espace" && !/^#./.test(location.hash), true); // un lien partagé ou un retour de connexion garde sa page
})(typeof window === "undefined" ? {} : window);

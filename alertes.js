/* Alertes : prévenir quand un nouveau bien correspond à un projet. Les réglages sont écrits directement dans le compte de la personne ; la recherche se fait côté serveur (supabase/functions/veille).
   Éteint tant que « alertesActif » n'est pas à true dans config.js. */
(function () {
"use strict";
const conf = window.BILAN_CONFIG || {}, B = window.BilanLocatif, C = window.BilanCompte;
if (!conf.alertesActif || !B || !C) return;
const { esc } = B, TITRE = "Alertes nouveaux biens", PARCOURS = { locatif: "Investissement locatif", residence: "Résidence principale" };
const NOTES = [70, 80, 90, 100], VUS_MAX = 50;
let lecture = 0;
const jour = d => new Date(d).toLocaleDateString("fr-FR", { day: "numeric", month: "long" });
const verifie = r => { if (r.error) throw r.error; return r.data; };

async function lire(projet) {
  const c = await C.charger(), qp = c.from("projets").select("id,parcours,criteres").order("modifie_le", { ascending: false }).limit(50), qa = c.from("alertes").select("id,projet_id,active,note_min,frequence,derniere_le,probleme,cree_le").order("cree_le").limit(50);
  const [p, a, b] = (await Promise.all([projet ? qp.eq("id", projet) : qp, projet ? qa.eq("projet_id", projet) : qa, c.from("correspondances").select("id,alerte_id,ref,note,vu,trouve_le").order("id", { ascending: false }).limit(500)])).map(verifie);
  return p.map(x => { const al = a.find(y => y.projet_id === x.id) || null; return { projet: x, alerte: al, biens: al ? b.filter(y => y.alerte_id === al.id) : [] }; });
}
function nomDe(p) {
  const v = k => p.criteres && p.criteres[k] && String(p.criteres[k].valeur) || "";
  return [v("type_bien") || PARCOURS[p.parcours] || "Projet", v("zones")].filter(Boolean).join(", ");
}
function etat(a) {
  if (!a.active) return "En pause.";
  if (a.probleme) return a.probleme;
  return a.derniere_le ? "Dernière recherche : " + jour(a.derniere_le) + "." : "La première recherche n'a pas encore eu lieu.";
}
function reglages({ projet: p, alerte: a, biens }, liste) {
  if (!a) return `<p class="hint">Être prévenu ici, dans l'application, quand un nouveau bien correspond à ce projet.</p><div class="ctas"><button type="button" class="btn sm" data-al-creer="${esc(p.id)}">Créer l'alerte</button></div>`;
  const neufs = biens.filter(x => !x.vu).length, choix = (v, nom, x) => `<option value="${v}"${v === x ? " selected" : ""}>${nom}</option>`;
  return `<p class="hint${a.active && a.probleme ? " err" : ""}">${esc(etat(a))}</p>
    <div style="display:flex;flex-wrap:wrap;gap:10px;align-items:end"><label class="rt">Note minimum<br><select class="selbox" data-al-note="${esc(a.id)}">${(NOTES.includes(a.note_min) ? NOTES : NOTES.concat(a.note_min).sort((x, y) => x - y)).map(n => choix(n, n + " sur 100", a.note_min)).join("")}</select></label>
      <label class="rt">Fréquence<br><select class="selbox" data-al-freq="${esc(a.id)}">${choix("jour", "Chaque jour", a.frequence)}${choix("semaine", "Chaque semaine", a.frequence)}</select></label></div>
    ${liste ? (biens.length ? `<div class="list" style="margin-top:8px">${biens.slice(0, VUS_MAX).map(x => `<div class="r"><span>${x.vu ? "" : "<b>Nouveau</b> · "}Trouvé le ${jour(x.trouve_le)}, ${x.note} sur 100</span><button type="button" class="btn sm" data-al-voir="${esc(x.ref)}" data-al-id="${x.id}">Voir l'annonce</button></div>`).join("")}</div>` : `<p class="hint">Aucun bien trouvé pour l'instant.</p>`)
      : `<p>${neufs ? `<b>${neufs} nouveau${neufs > 1 ? "x" : ""} bien${neufs > 1 ? "s" : ""}</b>` : "Aucun nouveau bien."}</p>`}
    <div class="ctas">${liste ? "" : `<button type="button" class="btn sm primary" data-al-ouvrir>Voir les biens trouvés</button>`}<button type="button" class="btn sm" data-al-pause="${esc(a.id)}" data-al-actif="${a.active ? 1 : ""}">${a.active ? "Mettre en pause" : "Reprendre"}</button><button type="button" class="btn sm danger" data-al-suppr="${esc(a.id)}">Supprimer l'alerte</button></div>`;
}
const zoneMsg = `<p class="msg al-msg" aria-live="polite"></p>`;
// Une zone affiche un seul projet (dans l'espace projet) ou tous (dans la fenêtre)
async function dessiner(z) {
  const n = z.alLecture = ++lecture, projet = z.dataset.projet || "", liste = z.hasAttribute("data-al-tout");
  try {
    if (!await C.session()) { z.innerHTML = ""; return; }
    const L = await lire(projet); if (z.alLecture !== n || !z.isConnected) return;
    z.innerHTML = (liste ? "" : `<h3>${TITRE}</h3>`) + (L.length ? L.map(x => liste ? `<section style="border-top:1px solid var(--line);padding:12px 0"><h3 style="margin:0">${esc(nomDe(x.projet))}</h3>${reglages(x, true)}</section>` : reglages(x, false)).join("") : `<p class="hint">Une alerte suit un projet : crée d'abord un projet avec l'assistant.</p>`) + zoneMsg;
  } catch (e) { if (z.alLecture === n) z.innerHTML = `<p class="hint">Les alertes ne peuvent pas être affichées. Vérifie la connexion et réessaie.</p>`; }
}
const zones = () => [...document.querySelectorAll("[data-espace-alertes],[data-al-tout]")];
async function agir(el, action) {
  const z = el.closest("[data-espace-alertes],[data-al-tout]"); el.disabled = true;
  let err = ""; try { verifie(await action((await C.charger()).from("alertes"))); } catch (e) { err = e && e.code === "23514" ? "La limite d'alertes de ta formule est atteinte." : "Rien n'a changé : vérifie la connexion et réessaie."; }
  await Promise.all(zones().map(dessiner));
  const m = z && z.querySelector(".al-msg"); if (err && m) { m.className = "msg al-msg err"; m.textContent = err; }
}
function ecran() {
  B.openModal(B.mHead(TITRE) + `<div data-al-tout><p class="hint">Chargement…</p></div><p class="msg ia-msg" aria-live="polite"></p><p class="note">Une alerte cherche des biens mis en vente récemment, avec les critères du projet. Seules la référence et la note de chaque bien sont gardées. Aucun e-mail n'est envoyé.</p>`);
  dessiner(document.querySelector("#dialog [data-al-tout]"));
}
document.addEventListener("click", async ev => {
  const c = s => ev.target.closest && ev.target.closest(s); let b;
  if (c("[data-al-ouvrir]")) return C.avecCompte("alertes");
  if (b = c("[data-al-creer]")) return agir(b, t => t.insert({ projet_id: b.dataset.alCreer }));
  if (b = c("[data-al-pause]")) return agir(b, t => t.update({ active: !b.dataset.alActif }).eq("id", b.dataset.alPause));
  if (b = c("[data-al-suppr]")) { if (!b.dataset.sur) { b.dataset.sur = 1; b.textContent = "Confirmer la suppression"; return; } return agir(b, t => t.delete().eq("id", b.dataset.alSuppr)); }
  if (b = c("[data-al-voir]")) {
    C.voirBien(b.dataset.alVoir, { retour: "data-al-ouvrir" });
    try { await (await C.charger()).from("correspondances").update({ vu: true }).eq("id", b.dataset.alId); zones().forEach(dessiner); } catch (e) { /* restera marqué « Nouveau » */ }
  }
});
document.addEventListener("change", ev => {
  const e = ev.target; if (!e.dataset) return;
  if (e.dataset.alNote) agir(e, t => t.update({ note_min: +e.value }).eq("id", e.dataset.alNote));
  if (e.dataset.alFreq) agir(e, t => t.update({ frequence: e.value }).eq("id", e.dataset.alFreq));
});
addEventListener("bilan-espace", () => document.querySelectorAll("[data-espace-alertes]").forEach(dessiner));
C.ecrans.alertes = { titre: TITRE, ouvrir: ecran };
})();

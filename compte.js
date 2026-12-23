/* Mon compte : la formule, ce qui est utilisé, et toutes les données enregistrées en ligne. Les limites sont décidées et contrôlées par le serveur.
   Aucun paiement ici : les formules sont décrites, pas vendues. */
(function () {
"use strict";
const conf = window.BILAN_CONFIG || {}, B = window.BilanLocatif, C = window.BilanCompte;
if (!conf.compteActif || !B || !C) return;
const { esc, nf } = B, TITRE = "Mon compte", $ = s => document.querySelector("#dialog " + s);
const LIMITES = [ // colonne de la table « formules », nom, période
  ["analyses_mois", "Annonces lues par l'IA", "par mois"], ["messages_jour", "Messages à l'assistant", "en 24 heures"], ["projets_max", "Projets immobiliers", ""],
  ["simulations_max", "Simulations sauvegardées en ligne", ""], ["recherche", "Recherche de biens", ""], ["favoris_max", "Biens favoris par projet", ""], ["alertes_max", "Alertes nouveaux biens", ""]
].concat(conf.portefeuilleActif ? [["biens_max", "Biens suivis dans le portefeuille", ""]] : [], conf.clePersoActif ? [["cle_perso", "Utiliser sa propre clé d'IA", ""]] : []);
// Tout ce qui est enregistré pour un compte, avec la colonne qui sert à le lire page par page
const TABLES = [["comptes", "user_id"], ["sauvegardes", "id"], ["projets", "id"], ["conversations", "id"], ["messages", "id"], ["souvenirs", "id"], ["recherches", "id"], ["projets_simulations", "id"], ["criteres_historique", "id"], ["biens_suivis", "id"], ["analyses_biens", "id"], ["analyses_ia", "id"], ["echanges_ia", "id"], ["abonnements", "user_id"]].concat(conf.portefeuilleActif ? [["biens", "id"], ["biens_annonces", "id"], ["biens_evenements", "id"], ["biens_alertes", "id"], ["biens_marche", "bien_id"]] : [], conf.alertesActif ? [["alertes", "id"], ["correspondances", "id"]] : []);
// Clé d'IA personnelle : elle part une fois au serveur, qui la vérifie et la garde chiffrée. Elle ne revient jamais ici.
const PERSO = { anthropic: ["Claude (Anthropic)", "https://platform.claude.com/settings/keys"], openai: ["OpenAI (ChatGPT)", "https://platform.openai.com/api-keys"] };
function blocCle(d, f) {
  if (!conf.clePersoActif || !(f.cle_perso || d.cle)) return "";
  if (d.cle) return `<div class="note" id="cp-cle"><b>Ma propre IA : ${esc(PERSO[d.cle.fournisseur][0])}</b><p class="hint">Clé enregistrée, qui finit par ${esc(d.cle.fin)}. ${f.cle_perso ? "L'import et l'assistant passent par ton compte chez ce fournisseur, qui te facture. Tes limites ci-dessus ne bougent pas." : "Ta formule ne permet plus de l'utiliser : elle ne sert plus."}</p>
    <div class="ctas"><button type="button" class="btn sm" data-cp-cle-retirer>Retirer ma clé</button></div></div>`;
  return `<details class="cp-d" id="cp-cle"><summary>Utiliser ma propre IA</summary>
    <p class="hint">Facultatif : sans clé, l'IA du site fonctionne déjà. Avec ta clé, les annonces importées et tes messages à l'assistant sont envoyés à ton fournisseur, qui te facture directement. Un abonnement Claude ou ChatGPT ne suffit pas : il faut un compte développeur avec du crédit, et mieux vaut y fixer un plafond de dépense.</p>
    <form id="cp-cle-f"><label class="rt" for="cp-four">Fournisseur</label><br><select class="selbox" id="cp-four">${Object.entries(PERSO).map(([k, v]) => `<option value="${k}">${v[0]}</option>`).join("")}</select>
      <p class="hint"><a id="cp-lien" href="${PERSO.anthropic[1]}" target="_blank" rel="noopener noreferrer">Créer une clé chez ce fournisseur</a></p>
      <label class="rt" for="cp-val">Clé</label><input class="txt" id="cp-val" type="password" autocomplete="off" autocapitalize="off" spellcheck="false" required maxlength="320">
      <div class="ctas"><button type="submit" class="btn">Vérifier et enregistrer</button></div></form></details>`;
}
async function serveur(corps) {
  const s = await C.session(); if (!s) throw new Error("Ta connexion a expiré. Reconnecte-toi.");
  let q, d;
  try { q = await fetch(conf.supabaseUrl + "/functions/v1/cle-ia", { method: "POST", headers: { "Content-Type": "application/json", apikey: conf.supabaseClePublique, Authorization: "Bearer " + s.access_token }, body: JSON.stringify(corps) }); d = await q.json(); }
  catch (e) { throw new Error("Le serveur ne répond pas. Vérifie ta connexion et réessaie."); }
  if (!q.ok) throw new Error((d.erreur && d.erreur.message) || "Le serveur a refusé la demande.");
  return d;
}
const valeur = v => v === true ? "Oui" : v === false || v === 0 ? "Non" : nf(0).format(v);
const nombre = v => nf(0).format(v);

function contenu(d) {
  const f = d.formules.find(x => x.id === d.formule) || d.formules[0], fin = d.fin ? new Date(d.fin).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" }) : "";
  return `<p style="margin-top:0"><b>Formule ${esc(f.nom)}</b>${fin ? ` jusqu'au ${esc(fin)}` : ""}</p>
    <div class="list">${LIMITES.filter(([k]) => k in d.utilise).map(([k, nom, periode]) => `<div class="r"><span>${nom}${periode ? ", " + periode : ""}</span><b>${nombre(d.utilise[k])} sur ${nombre(f[k])}</b></div>`).join("")}</div>
    <details class="cp-d"><summary>Comparer les formules</summary><div style="overflow-x:auto"><table class="tbl" style="min-width:0"><thead><tr><th scope="col"></th>${d.formules.map(x => `<th scope="col">${esc(x.nom)}</th>`).join("")}</tr></thead>
      <tbody>${LIMITES.map(([k, nom, periode]) => `<tr><th scope="row" style="text-align:left;font-weight:400;white-space:normal">${nom}${periode ? ", " + periode : ""}</th>${d.formules.map(x => `<td>${valeur(x[k])}</td>`).join("")}</tr>`).join("")}</tbody></table></div>
      <p class="hint">Le simulateur et le copier-coller d'une annonce restent gratuits et sans limite. Les formules Premium et Pro ne sont pas encore en vente.</p></details>${blocCle(d, f)}`;
}
async function ecran(s) {
  B.openModal(B.mHead(TITRE) + `<p class="hint" style="margin-top:0">Connecté : ${esc(s.user.email || "")}</p><div id="cp-formule"><p class="hint">Chargement…</p></div>
    <p class="msg ia-msg" aria-live="polite"></p>
    <div class="ctas"><button type="button" class="btn" data-cp-tout>Télécharger toutes mes données</button>${C.ecrans.alertes ? `<button type="button" class="btn" data-al-ouvrir>Mes alertes</button>` : ""}${C.ecrans.cloud ? `<button type="button" class="btn" data-cl-ouvrir>Sauvegarde et suppression du compte</button>` : ""}</div>`);
  await remplir();
}
async function remplir() {
  const z = $("#cp-formule"); if (!z) return;
  try { const { data, error } = await (await C.charger()).rpc("mon_compte"); if (error || !data) throw error; z.innerHTML = contenu(data); }
  catch (e) { z.innerHTML = `<p class="hint">Ta formule ne peut pas être affichée pour l'instant. Vérifie ta connexion et réessaie.</p>`; }
}
async function toutLire(c, table, ordre) {
  const L = [];
  for (let i = 0; ; i += 500) {
    const { data, error } = await c.from(table).select("*").order(ordre).range(i, i + 499); if (error) throw error;
    L.push(...data); if (data.length < 500) return L;
  }
}
document.addEventListener("click", async ev => {
  const b = ev.target.closest && ev.target.closest("[data-cp-tout]"); if (!b) return;
  const m = $(".ia-msg"), dire = (t, err) => { m.className = "msg ia-msg" + (err ? " err" : ""); m.textContent = t; }; b.disabled = true; dire("Préparation du fichier…");
  try {
    const c = await C.charger(), s = await C.session(); if (!s) return void C.avecCompte("compte");
    const tout = { app: "bilan-locatif", compte: { email: s.user.email, cree_le: s.user.created_at }, le: new Date().toISOString() };
    for (const [t, ordre] of TABLES) tout[t] = await toutLire(c, t, ordre);
    if (conf.clePersoActif) { const { data, error } = await c.rpc("mon_compte"); if (error) throw error; tout.cle_ia = data.cle || null; } // jamais la clé elle-même
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([JSON.stringify(tout, null, 1)], { type: "application/json" })); a.download = "bilan-locatif-mes-donnees.json";
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); dire("Fichier téléchargé.");
  } catch (e) { dire("Téléchargement impossible : rien n'a été enregistré. Vérifie ta connexion et réessaie.", true); }
  b.disabled = false;
});
const dire = (t, err) => { const m = $(".ia-msg"); if (m) { m.className = "msg ia-msg" + (err ? " err" : ""); m.textContent = t; } };
async function changerCle(b, corps, attente, fait) {
  b.disabled = true; dire(attente);
  try { await serveur(corps); await remplir(); dire(fait); } catch (e) { dire(e.message, true); b.disabled = false; }
}
document.addEventListener("change", ev => { if (ev.target.id === "cp-four") $("#cp-lien").href = PERSO[ev.target.value][1]; });
document.addEventListener("submit", ev => {
  if (ev.target.id !== "cp-cle-f") return; ev.preventDefault();
  changerCle(ev.target.querySelector("[type=submit]"), { action: "poser", fournisseur: $("#cp-four").value, cle: $("#cp-val").value }, "Vérification de la clé…", "Clé vérifiée et enregistrée.");
});
document.addEventListener("click", ev => {
  const b = ev.target.closest && ev.target.closest("[data-cp-cle-retirer]");
  if (b) changerCle(b, { action: "retirer" }, "Retrait de la clé…", "Clé retirée et effacée. L'IA du site reprend.");
});
C.ecrans.compte = { titre: TITRE, ouvrir: ecran };
document.addEventListener("click", ev => { if (ev.target.closest && ev.target.closest("[data-cp-ouvrir]")) C.avecCompte("compte"); });
})();

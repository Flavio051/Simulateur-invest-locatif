/* Sauvegarde en ligne : garde les simulations dans le compte de la personne, et les retrouve sur ses autres appareils.
   Rien n'est envoyé avant qu'elle l'active. Le navigateur garde toujours sa propre copie : hors ligne, le simulateur marche comme avant.
   Règle : une modification n'est jamais perdue. Si deux appareils ont changé la même simulation, les deux versions sont gardées. */
(function (racine) {
"use strict";
/* ---------- Décider quoi faire, sans réseau ni écran (testé par tests/cloud.test.js) ---------- */
// Texte identique pour un contenu identique, quel que soit l'ordre des champs (la base de données ne le conserve pas)
function canon(x) {
  if (Array.isArray(x)) return "[" + x.map(v => canon(v === undefined ? null : v)).join(",") + "]";
  if (x && typeof x === "object") return "{" + Object.keys(x).filter(k => x[k] !== undefined).sort().map(k => JSON.stringify(k) + ":" + canon(x[k])).join(",") + "}";
  return JSON.stringify(x === undefined ? null : x);
}
function empreinte(x) { // 53 bits : sert à voir qu'un contenu a changé, pas à le protéger
  let a = 0xdeadbeef, b = 0x41c6ce57; const t = canon(x);
  for (let i = 0; i < t.length; i++) { const c = t.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909); b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
}
/* ici : empreinte de l'objet sur cet appareil (null s'il n'y est pas) ; efface : supprimé ici par la personne
   base : { v, h } au dernier échange (null si jamais échangé) ; enLigne : { v, h, supprime } (null si absent ; h inconnu tant que non lu) */
function decider(ici, efface, base, enLigne) {
  if (!enLigne) return base ? "disparu" : ici ? "ajouter" : "rien";
  const change = !base || enLigne.v !== base.v;
  if (!base) return !ici ? (enLigne.supprime ? "rien" : "recevoir") : enLigne.supprime ? "envoyer" : enLigne.h === ici ? "noter" : "deux";
  if (!ici && !efface) return enLigne.supprime ? "oublier" : "recevoir"; // absent sans suppression volontaire : on le remet
  const modifie = !ici || ici !== base.h;
  if (!change) return !modifie ? "rien" : ici ? "envoyer" : "effacer";
  if (enLigne.supprime) return !ici ? "oublier" : modifie ? "envoyer" : "retirer"; // modifié ici, supprimé ailleurs : la modification gagne
  if (!modifie || !ici) return "recevoir"; // supprimé ici, modifié ailleurs : la modification gagne
  return enLigne.h === ici ? "noter" : "deux";
}
if (typeof module === "object" && module.exports) { module.exports = { canon, empreinte, decider }; return; }

const conf = racine.BILAN_CONFIG || {}, B = racine.BilanLocatif, C = racine.BilanCompte;
if (!conf.cloudActif || !B || !B.donnees || !C) return;
const D = B.donnees, { esc } = B, $ = s => document.querySelector("#dialog " + s), TABLE = "sauvegardes", TITRE = "Sauvegarde en ligne";
const ETAT = "bilan-locatif-cloud", GENRES = { simulation: "sims", profil_emprunteur: "profils" }, ID_OK = /^[A-Za-z0-9_-]{1,40}$/;
const neuf = user => ({ user, actif: false, profils: false, base: {}, effaces: {}, le: 0 });
const lireEtat = () => { try { const e = JSON.parse(localStorage.getItem(ETAT)); return e && typeof e === "object" && e.base && e.effaces ? e : neuf(""); } catch (e) { return neuf(""); } };
const ecrireEtat = e => { try { localStorage.setItem(ETAT, JSON.stringify(e)); return true; } catch (x) { return false; } };
const cle = (g, id) => g + ":" + id;
let minuteur = null, encours = null, relance = false, souci = "", applique = false;

const contenuDe = (g, x) => g === "simulation" ? { s: x.s, updated: x.updated } : x;
const coeur = (g, c) => g === "simulation" ? c.s : c; // la date de dernière ouverture n'est pas une modification
const valide = (g, c) => !!c && typeof c === "object" && (g !== "simulation" || (!!c.s && typeof c.s === "object" && "prix" in c.s));

async function lireTout(c, colonnes) {
  const { data, error } = await c.from(TABLE).select(colonnes || "genre,id,version,supprime,contenu").order("genre").order("id").limit(1000);
  if (error) throw error;
  return data.filter(r => GENRES[r.genre] && ID_OK.test(r.id));
}
// Seuls les contenus inconnus de cet appareil sont téléchargés
async function lireUtile(c, e) {
  const lignes = await lireTout(c, "genre,id,version,supprime"), local = D.lire();
  const utiles = lignes.filter(r => { const b = e.base[cle(r.genre, r.id)]; return !r.supprime && (r.genre === "simulation" || e.profils) && (!b || b.v !== r.version || !local[GENRES[r.genre]][r.id]); });
  for (const g of Object.keys(GENRES)) {
    const L = utiles.filter(r => r.genre === g);
    for (let i = 0; i < L.length; i += 50) {
      const { data, error } = await c.from(TABLE).select("id,version,supprime,contenu").eq("genre", g).in("id", L.slice(i, i + 50).map(r => r.id)); if (error) throw error;
      for (const x of data) Object.assign(L.find(r => r.id === x.id), x);
    }
  }
  return lignes;
}
/* Un échange complet. Tout ce qui lit puis modifie l'appareil se fait d'un seul tenant, sans attente : une saisie en cours ne peut pas être perdue. */
async function echanger() {
  const s = await C.session(); if (!s) { souci = "connexion"; return; }
  let e = lireEtat(); if (!e.actif || e.user !== s.user.id) return;
  const c = await C.charger(), lignes = await lireUtile(c, e), moi = await C.session();
  e = lireEtat(); if (!e.actif || !moi || e.user !== moi.user.id) return; // arrêté ou changé de compte pendant la lecture
  const local = D.lire(), recus = { sims: {}, profils: {} }, envois = []; let disparu = false, deux = 0, retard = false;
  for (const [g, L] of Object.entries(GENRES)) {
    if (g === "profil_emprunteur" && !e.profils) continue;
    const enLigne = Object.fromEntries(lignes.filter(r => r.genre === g).map(r => [r.id, r])), prefixe = g + ":";
    const connus = Object.keys(e.base).filter(k => k.startsWith(prefixe)).map(k => k.slice(prefixe.length));
    // Effacé en ligne depuis un autre appareil : on ne renvoie rien, et cet appareil garde ses copies
    if (connus.some(id => !enLigne[id])) { if (g === "simulation") { disparu = true; break; } e.profils = false; for (const id of connus) { delete e.base[cle(g, id)]; delete e.effaces[cle(g, id)]; } continue; }
    for (const id of new Set([...Object.keys(local[L]), ...Object.keys(enLigne), ...connus])) {
      const k = cle(g, id), x = local[L][id], r = enLigne[id], b = e.base[k] || null; if (!ID_OK.test(id)) continue;
      if (r && !r.supprime && r.contenu !== undefined && !valide(g, r.contenu)) continue; // format d'une version plus récente du site : on n'y touche pas
      if (x && g === "simulation" && !r && D.exemple(x.s)) continue; // l'exemple d'accueil, jamais modifié
      const h = x ? empreinte(coeur(g, contenuDe(g, x))) : null, recu = r && !r.supprime && r.contenu ? D.propre(L, r.contenu) : null;
      const rh = recu ? empreinte(coeur(g, recu)) : null, quoi = decider(h, !!e.effaces[k], b, r ? { v: r.version, h: rh, supprime: r.supprime } : null);
      if (!recu && (quoi === "recevoir" || quoi === "deux")) { retard = true; continue; } // contenu pas encore lu : au prochain tour
      if (quoi === "ajouter" || quoi === "envoyer") envois.push({ g, id, k, h, v: r ? r.version : 0, contenu: contenuDe(g, x) });
      else if (quoi === "effacer") envois.push({ g, id, k, h: null, v: r.version, contenu: null });
      else if (quoi === "noter") e.base[k] = { v: r.version, h };
      else if (quoi === "recevoir") { recus[L][id] = recu; e.base[k] = { v: r.version, h: rh }; delete e.effaces[k]; }
      else if (quoi === "retirer") { recus[L][id] = null; e.base[k] = { v: r.version, h: null }; }
      else if (quoi === "oublier") { e.base[k] = { v: r.version, h: null }; delete e.effaces[k]; }
      else if (quoi === "deux") {
        const id2 = D.uid(), copie = JSON.parse(JSON.stringify(contenuDe(g, x))), marque = " (version de cet appareil)";
        if (g === "simulation") copie.s.name = String(copie.s.name || "Simulation").slice(0, 80 - marque.length) + marque; else copie.nom = String(copie.nom || "Profil").slice(0, 40 - marque.length) + marque;
        const p = D.propre(L, copie); recus[L][id] = recu; recus[L][id2] = p; e.base[k] = { v: r.version, h: rh }; deux++;
        envois.push({ g, id: id2, k: cle(g, id2), h: empreinte(coeur(g, p)), v: 0, contenu: p });
      }
    }
  }
  if (disparu) { ecrireEtat(neuf(e.user)); souci = ""; B.toast("Tes données en ligne ont été effacées depuis un autre appareil. Tes simulations restent ici."); return; }
  if (Object.keys(recus.sims).length || Object.keys(recus.profils).length) { applique = true; try { D.appliquer(recus); } finally { applique = false; } }
  ecrireEtat(e);
  if (deux) B.toast(deux > 1 ? `${deux} simulations ou profils avaient changé sur deux appareils : les deux versions sont gardées.` : "Une simulation ou un profil avait changé sur deux appareils : les deux versions sont gardées.");
  let refus = null;
  for (const x of envois) {
    let version = 0;
    if (x.v) {
      const { data, error } = await c.from(TABLE).update({ contenu: x.contenu }).eq("genre", x.g).eq("id", x.id).eq("version", x.v).select("version");
      if (error) { if (error.code !== "23514") throw error; refus = error; continue; }
      if (!data.length) { retard = true; continue; } // un autre appareil est passé avant : on relit
      version = data[0].version;
    } else {
      const { data, error } = await c.from(TABLE).insert({ genre: x.g, id: x.id, contenu: x.contenu }).select("version");
      if (error) { if (error.code === "23505") { retard = true; continue; } if (error.code !== "23514") throw error; refus = error; continue; }
      version = data[0].version;
    }
    const f = lireEtat(); if (!f.actif || f.user !== e.user) return;
    f.base[x.k] = { v: version, h: x.h }; if (x.contenu === null) delete f.effaces[x.k]; ecrireEtat(f);
  }
  if (refus) { souci = "limite"; return; }
  const f = lireEtat(); f.le = Date.now(); ecrireEtat(f); souci = "";
  return retard;
}
function synchroniser() {
  clearTimeout(minuteur); minuteur = null;
  if (encours) { relance = true; return encours; }
  const faire = async () => { for (let i = 0; i < 3 && await echanger(); i++); };
  // Un seul onglet à la fois
  const tour = navigator.locks ? navigator.locks.request("bilan-locatif-cloud", faire) : faire();
  encours = Promise.resolve(tour).catch(() => { souci = "reseau"; }).then(() => { encours = null; rafraichir(); if (relance) { relance = false; plusTard(1000); } });
  rafraichir();
  return encours;
}
const plusTard = ms => { if (applique || !lireEtat().actif) return; clearTimeout(minuteur); minuteur = setTimeout(synchroniser, ms); };

/* ---------- Écrans ---------- */
function etatTexte() {
  const e = lireEtat();
  if (!e.actif) return "Pas activée sur cet appareil.";
  if (encours) return "Sauvegarde en cours…";
  if (souci === "connexion") return "En pause : reconnecte-toi pour reprendre.";
  if (souci === "limite") return "Une partie n'a pas pu être sauvegardée : simulation trop lourde, ou limite de ta formule atteinte. Tout reste enregistré sur cet appareil.";
  if (souci) return "En pause : pas de connexion. Tout reste enregistré sur cet appareil, l'envoi reprendra tout seul.";
  return e.le ? "À jour. Dernière sauvegarde : " + new Date(e.le).toLocaleString("fr-FR", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" }) + "." : "Activée.";
}
function rafraichir() { for (const x of document.querySelectorAll("[data-cl-etat]")) x.textContent = etatTexte(); }
const bandeau = () => `<div class="note" style="display:flex;flex-wrap:wrap;gap:8px 14px;align-items:center;justify-content:space-between;margin:0 0 12px"><span><b>${TITRE}</b><br><span data-cl-etat>${esc(etatTexte())}</span></span><button type="button" class="btn sm" data-cl-ouvrir>${lireEtat().actif ? "Gérer" : "Activer"}</button></div>`;
function ouvrir() { return C.avecCompte("cloud"); }
function ecran(s) {
  let e = lireEtat(); if (e.user !== s.user.id) { e = neuf(s.user.id); }
  const n = Object.values(D.lire().sims).filter(x => !D.exemple(x.s)).length, coche = `<label class="hint" style="display:flex;gap:8px;align-items:flex-start;margin:10px 0"><input type="checkbox" id="cl-profils"${e.profils ? " checked" : ""}><span>Sauvegarder aussi mes profils emprunteurs (revenus, crédits, apport et épargne). Sans cette case, ils restent sur cet appareil.</span></label>`;
  B.openModal(B.mHead(TITRE) + (e.actif ? `<p class="hint" style="margin-top:0">Connecté : ${esc(s.user.email || "")}</p><p data-cl-etat aria-live="polite">${esc(etatTexte())}</p>${coche}
    <div class="ctas"><button type="button" class="btn primary" data-cl-sync>Synchroniser maintenant</button><button type="button" class="btn" data-cl-arret>Arrêter sur cet appareil</button></div>`
    : `<p class="hint" style="margin-top:0">Connecté : ${esc(s.user.email || "")}</p><p>Retrouve tes simulations sur ton ordinateur et ton téléphone. ${n ? `${n > 1 ? `Les ${n} simulations` : "La simulation"} de cet appareil ${n > 1 ? "seront envoyées" : "sera envoyée"} dans ton compte, et celles déjà en ligne arriveront ici.` : "Les simulations de ton compte arriveront ici."}</p>${coche}
    <div class="ctas"><button type="button" class="btn primary" data-cl-active>Activer la sauvegarde</button></div>`) + `<p class="msg ia-msg" aria-live="polite"></p>
    <details class="cl-d"><summary>Mes données en ligne</summary><div id="cl-liste"><p class="hint">Chargement…</p></div>
      <div class="ctas"><button type="button" class="btn sm" data-cl-telecharger>Télécharger mes données</button><button type="button" class="btn sm danger" data-cl-effacer>Effacer mes données en ligne</button><button type="button" class="btn sm danger" data-cl-compte>Supprimer mon compte</button></div></details>
    <div class="ctas">${C.ecrans.compte ? `<button type="button" class="btn sm" data-cp-ouvrir>Ma formule et mes données</button>` : ""}<button type="button" class="btn sm" data-cl-sortir>Se déconnecter</button></div>
    <p class="note">Hébergé à Paris par Supabase, et lisible seulement avec ton compte. Le responsable du site y a un accès technique.</p>`);
}
const dire = (t, err) => { const m = $(".ia-msg"); if (m) { m.className = "msg ia-msg" + (err ? " err" : ""); m.textContent = t; } };
async function lister() {
  const z = $("#cl-liste"); if (!z) return;
  try {
    const L = (await lireTout(await C.charger())).filter(r => !r.supprime);
    z.innerHTML = L.length ? `<div class="list">${L.map(r => `<div class="r"><span>${esc(r.genre === "simulation" ? r.contenu.s && r.contenu.s.name || "Simulation" : r.contenu.nom || "Profil")}</span><b>${r.genre === "simulation" ? "Simulation" : "Profil emprunteur"}</b></div>`).join("")}</div><p class="hint">Pour modifier ou supprimer une simulation, passe par « Mes simulations » : le changement est repris en ligne.</p>` : `<p class="hint">Rien en ligne pour l'instant.</p>`;
  } catch (e) { z.innerHTML = `<p class="hint">Liste indisponible : vérifie ta connexion.</p>`; }
}
function confirmer(bouton, texte, action) {
  const z = document.createElement("div"); z.className = "ctas"; z.innerHTML = `<span class="hint">${texte}</span><button type="button" class="btn sm danger">Oui, effacer</button><button type="button" class="btn sm">Annuler</button>`;
  const [oui, non] = z.querySelectorAll("button"), zone = bouton.closest(".ctas"); zone.hidden = true; zone.after(z);
  non.onclick = () => { z.remove(); zone.hidden = false; };
  oui.onclick = async () => { oui.disabled = non.disabled = true; try { await action(); } catch (e) { z.remove(); zone.hidden = false; dire("Ça n'a pas marché : rien n'a été confirmé. Vérifie ta connexion et réessaie.", true); } };
}
const verifie = r => { if (r.error) throw r.error; return r; };
// On arrête d'abord l'envoi sur cet appareil, pour qu'il ne renvoie pas ce qui vient d'être effacé
async function arreter() { const e = lireEtat(); e.actif = false; ecrireEtat(e); clearTimeout(minuteur); if (encours) await encours; }

document.addEventListener("click", async ev => {
  const c = s => ev.target.closest && ev.target.closest(s);
  if (c("[data-cl-ouvrir]")) return ouvrir();
  if (c("[data-cl-sync]")) return synchroniser();
  if (c("[data-cl-active]")) {
    const s = await C.session(); if (!s) return ouvrir();
    let e = lireEtat(); if (e.user !== s.user.id) e = neuf(s.user.id);
    e.actif = true; e.profils = $("#cl-profils").checked; if (!ecrireEtat(e)) return dire("Ce navigateur refuse d'enregistrer des données : la sauvegarde ne peut pas démarrer.", true);
    souci = ""; await synchroniser(); if ($("[data-cl-active]")) ecran(s); return;
  }
  if (c("[data-cl-arret]")) { await arreter(); const s = await C.session(); if (s) ecran(s); return; }
  if (c("[data-cl-sortir]")) { await arreter(); await (await C.charger()).auth.signOut({ scope: "local" }); B.toast("Déconnecté. Tes simulations restent sur cet appareil."); return ouvrir(); }
  if (c("[data-cl-telecharger]")) {
    try { const L = await lireTout(await C.charger()), a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([JSON.stringify({ app: "bilan-locatif", version: 1, profils: Object.fromEntries(L.filter(r => r.genre === "profil_emprunteur" && !r.supprime).map(r => [r.id, r.contenu])), sims: L.filter(r => r.genre === "simulation" && !r.supprime).map(r => r.contenu.s) }, null, 1)], { type: "application/json" }));
      a.download = "bilan-locatif-en-ligne.json"; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); }
    catch (e) { dire("Téléchargement impossible. Vérifie ta connexion.", true); }
    return;
  }
  const eff = c("[data-cl-effacer]"), cpt = c("[data-cl-compte]");
  if (eff) return confirmer(eff, "Effacer toutes tes données en ligne ? Les simulations de cet appareil restent.", async () => {
    await arreter(); const s = await C.session(); if (!s) throw 0; verifie(await (await C.charger()).from(TABLE).delete().eq("user_id", s.user.id));
    ecrireEtat(neuf(s.user.id)); ecran(s); dire("Tes données en ligne sont effacées. La sauvegarde est arrêtée.");
  });
  if (cpt) return confirmer(cpt, "Supprimer ton compte et toutes tes données en ligne ? Les simulations de cet appareil restent.", async () => {
    await arreter(); const k = await C.charger(); verifie(await k.rpc("supprimer_mon_compte")); ecrireEtat(neuf("")); await k.auth.signOut({ scope: "local" });
    B.openModal(B.mHead(TITRE) + `<p>Ton compte et tes données en ligne sont supprimés. Tes simulations restent sur cet appareil.</p>`);
  });
});
document.addEventListener("change", async ev => {
  if (ev.target.id !== "cl-profils" || !lireEtat().actif) return; const oui = ev.target.checked, e = lireEtat();
  if (oui) { e.profils = true; ecrireEtat(e); return synchroniser(); }
  // Case décochée : les profils sont effacés en ligne, et restent sur chaque appareil
  ev.target.disabled = true; if (encours) await encours; const f = lireEtat(); f.profils = false; for (const k of Object.keys(f.base)) if (k.startsWith("profil_emprunteur:")) delete f.base[k]; ecrireEtat(f);
  try { verifie(await (await C.charger()).from(TABLE).delete().eq("genre", "profil_emprunteur")); dire("Tes profils emprunteurs ne sont plus en ligne."); lister(); } catch (x) { dire("Les profils n'ont pas pu être effacés en ligne. Vérifie ta connexion, puis coche et décoche la case.", true); }
  ev.target.disabled = false;
});
document.addEventListener("toggle", ev => { if (ev.target.classList && ev.target.classList.contains("cl-d") && ev.target.open) lister(); }, true);
// Suppression volontaire dans le simulateur : la seule qui supprime aussi en ligne
addEventListener("bl:supprime", ev => { const { genre, id } = ev.detail, e = lireEtat(), k = cle(genre, id); if (e.base[k]) { e.effaces[k] = 1; ecrireEtat(e); } });
addEventListener("bl:enregistre", () => plusTard(3000));
addEventListener("online", () => plusTard(500));
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") plusTard(300); });
C.ecrans.cloud = { titre: TITRE, ouvrir: ecran };
racine.BilanCloud = { bandeau, synchroniser };
plusTard(200);
})(typeof window === "undefined" ? {} : window);

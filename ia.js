/* Import d'annonce avec l'IA et recherche de biens : fenêtre, connexion par e-mail, envoi au serveur, puis écran de vérification du simulateur.
   Ne fait rien tant que config.js n'est pas rempli. Le moteur de calcul n'est jamais appelé d'ici. */
(function (racine) {
"use strict";
const SUPABASE_JS = "lib/supabase-2.120.1.js";
const SUPABASE_SRI = "sha384-FwcSWLQVADltHPNUvAcFYVAWQOxfo21+ooyn1d4/w2k41CctUzs4Fn9o3nO11RE7";
const CHIFFRES = ["prix", "agence", "surface", "copro", "tf", "loyer", "travaux"], CHOIX = ["typeBien", "dpe", "etat", "ville", "cp"], INFOS = ["pieces", "chambres", "etage", "annee", "ges", "ascenseur", "surfaceExterieure", "adresse"];
const PHOTOS_MAX = 6, PDF_MAX = 5e6;

/* Réunit la lecture classique (r) et celle de l'IA (rep). Les données fournies par le site gagnent toujours ; un désaccord est signalé. */
function fusionner(r, rep) {
  const C = rep.champs || {}, champs = Object.assign({}, r.champs), infos = Object.assign({}, r.infos), infosIA = {};
  for (const k of CHIFFRES.concat(CHOIX)) {
    const x = C[k]; if (!x || (champs[k] && champs[k].src === "site")) continue;
    const avant = champs[k], c = { v: x.valeur, src: "ia", statut: x.statut, confiance: x.confiance, origine: x.origine, citation: x.citation || "", note: x.note || "" };
    if (avant && CHIFFRES.includes(k) && Math.abs(avant.v - x.valeur) > Math.max(1, Math.abs(x.valeur) * 0.005)) c.autre = avant.v;
    champs[k] = c;
  }
  for (const k of INFOS) if (C[k]) {
    const x = C[k], avant = infos[k], differe = avant != null && String(avant).toLowerCase() !== String(x.valeur).toLowerCase();
    if (avant == null || !differe) { infos[k] = x.valeur; infosIA[k] = { v: x.valeur, src: "ia", statut: x.statut, confiance: x.confiance, origine: x.origine, citation: x.citation || "", note: x.note || "" }; }
    else infosIA[k] = { v: avant, src: "texte", autre: x.valeur };
  }
  if (C.prixAffiche && C.agence && +C.agence.valeur > 0 && !infos.prixAffiche) infos.prixAffiche = C.prixAffiche.valeur;
  return Object.assign({}, r, { champs, infos, infosIA, observations: rep.observations || [], observationsRetirees: rep.observationsRetirees || 0, ia: true });
}
/* Réglages de départ d'une nouvelle simulation issue de la recherche, choisis par Flavio ; tout reste modifiable ensuite. */
const DEPART = { regime: "lmnpReel", duree: 25, gerance: { mode: "pct", v: 0 } };
/* Une fiche du catalogue, prête pour l'écran de vérification : la description est lue par le lecteur classique, les données du fournisseur priment. */
function depuisFiche(b, lireAnnonce, hoteDe, neuf) {
  const lien = b.liens[0], url = lien ? lien.url : "", r = lireAnnonce({ url, host: hoteDe(url), texte: b.texte, titre: b.titre, photos: [] });
  const C = r.champs, pose = (k, v) => { if (v != null && v !== "") C[k] = { v, src: "site" }; };
  const net = C.prix && C.agence && C.agence.v > 0 && Math.abs(C.prix.v + C.agence.v - b.prix) <= b.prix * 0.005; // prix hors honoraires lu dans la description
  if (!net) { pose("prix", b.prix); if (C.agence && C.agence.v > 0) delete C.agence; }
  pose("surface", b.surface); pose("ville", b.ville); pose("dpe", b.dpe);
  if (b.type === "appartement" || b.type === "maison") pose("typeBien", b.type); else delete C.typeBien;
  // Recherche « neuf » ou « ancien » : le classement du fournisseur prime sur les mots de la description
  if (neuf === "neuf") pose("etat", "neuf"); else if (neuf === "ancien" && C.etat && C.etat.v === "neuf") delete C.etat;
  if (b.pieces) r.infos.pieces = b.pieces;
  if (net) r.infos.prixAffiche = b.prix;
  return Object.assign(r, { site: r.site || (lien ? lien.site : ""), titre: b.titre, desc: b.description, photos: b.photos, publieLe: b.depuis || r.publieLe, depart: DEPART });
}
/* Paris, Lyon et Marseille : le code postal désigne un arrondissement, que la recherche connaît par son propre code */
function arrondissement(cp) {
  const n = +cp; if (cp === "75116") return "75116";
  return n > 75000 && n <= 75020 ? String(n + 100) : n > 69000 && n <= 69009 ? String(n + 380) : n > 13000 && n <= 13016 ? String(n + 200) : "";
}
if (typeof module === "object" && module.exports) { module.exports = { fusionner, depuisFiche, arrondissement }; return; }

const conf = racine.BILAN_CONFIG || {}, B = racine.BilanLocatif;
if (!conf.supabaseUrl || !conf.supabaseClePublique || !B) return;
const { esc } = B, $ = s => document.querySelector("#dialog " + s);
const BROUILLON = "bilan-locatif-ia-texte";
let client = null, fichiers = [], occupe = false, ouverture = 0;

const ecouter = c => { c.auth.onAuthStateChange(ev => { if (ev === "SIGNED_OUT") racine.dispatchEvent(new Event("bilan-deconnexion")); }); return c; };
function charger() {
  if (client) return client;
  client = conf.demo ? racine.BilanDemo.client().then(ecouter) : new Promise((ok, ko) => {
    const s = document.createElement("script"); s.src = SUPABASE_JS; s.integrity = SUPABASE_SRI;
    s.onload = () => ok(ecouter(racine.supabase.createClient(conf.supabaseUrl, conf.supabaseClePublique))); s.onerror = () => { s.remove(); client = null; ko(new Error("reseau")); };
    document.head.appendChild(s);
  });
  return client;
}
/* Déjà connecté sur cet appareil, sans attendre le réseau : sert seulement à choisir la première page. */
const connu = () => { if (conf.demo) return racine.BilanDemo.connu(); try { return Object.keys(localStorage).some(k => /^sb-.+-auth-token$/.test(k)); } catch (e) { return false; } };
const session = async () => (await (await charger()).auth.getSession()).data.session;
const lire = () => { try { return localStorage.getItem(BROUILLON) || ""; } catch (e) { return ""; } };
const garder = t => { try { t ? localStorage.setItem(BROUILLON, t.slice(0, 30000)) : localStorage.removeItem(BROUILLON); } catch (e) {} };
const dire = (t, err) => { const m = $(".ia-msg"); if (m) { m.className = "msg ia-msg" + (err ? " err" : ""); m.textContent = t; } };

// Fenêtres qui demandent un compte. Le lien reçu par e-mail ramène à celle d'où il a été demandé.
const ecrans = { import: { titre: "Importer une annonce avec l'IA", ouvrir: s => formulaire(s) }, recherche: { titre: "Trouver un investissement", ouvrir: () => ecranTrouver() } };
const RETOUR = "bilan-locatif-retour";
let demande = "";
const ouvrir = () => avecCompte("import");
async function avecCompte(nom, alerte) { // nom : l'écran demandé, retrouvé après la connexion
  const { titre, ouvrir: suite } = ecrans[nom]; demande = nom;
  const n = ++ouverture;
  B.openModal(B.mHead(titre) + `<p class="hint">Chargement…</p>`);
  let s = null;
  try { s = await session(); } catch (e) { if (n === ouverture) B.openModal(B.mHead(titre) + `<p class="msg err">Connexion impossible. Vérifie ton réseau, ou utilise le copier-coller classique.</p>`); return; }
  if (n !== ouverture || document.querySelector("#modal").hidden) return;
  if (s) return suite(s);
  connexion(titre, alerte);
}
const connexion = (titre, alerte) => racine.BilanConnexion.fenetre(titre || ecrans.import.titre, "connexion", alerte);
const noterRetour = () => { try { localStorage.setItem(RETOUR, demande || "espace"); } catch (e) {} };
const reprendre = () => avecCompte(ecrans[demande] ? demande : ecrans.espace ? "espace" : "cloud");
function formulaire(s) {
  fichiers = [];
  B.openModal(B.mHead("Importer une annonce avec l'IA") + `<p class="hint" style="margin-top:0">Colle ${conf.lienActif ? "le lien ou le texte" : "le texte"} de l'annonce. Tu vérifies chaque chiffre avant de remplir le simulateur.</p>
    <textarea class="txt" id="ia-texte" rows="6" placeholder="${conf.lienActif ? "Lien de l'annonce, ou texte copié depuis sa page" : "Sur l'annonce : tout sélectionner, copier, puis coller ici"}" aria-label="${conf.lienActif ? "Lien ou texte" : "Texte"} de l'annonce">${esc(lire())}</textarea>
    <label class="rt" for="ia-fich" style="display:block;margin-top:12px">Photos ou PDF (facultatif)</label>
    <input type="file" id="ia-fich" multiple accept="image/jpeg,image/png,image/webp,application/pdf"><p class="hint">Jusqu'à ${PHOTOS_MAX} photos et un PDF. L'IA décrit ce qui se voit, pas les défauts cachés. Un PDF peut être l'annonce, un diagnostic ou un devis. Tes fichiers ne sont pas gardés après l'analyse.</p><ul class="ia-l" id="ia-liste"></ul>
    <p class="msg ia-msg" aria-live="polite"></p>
    <div class="ctas"><button type="button" class="btn primary" data-ia-go>Analyser avec l'IA</button></div>
    <p class="note">L'annonce et tes fichiers sont envoyés à notre serveur puis au fournisseur d'IA${conf.fournisseurIA ? ` : ${esc(conf.fournisseurIA)}` : ""}${conf.clePersoActif ? ", ou au tien si tu as enregistré ta clé dans Mon compte" : ""}. Tes simulations, ton salaire et ton profil ne sont pas envoyés. Connecté : ${esc(s.user.email || "")} · <button type="button" class="lnk" data-ia-sortir>Se déconnecter</button></p>`);
}
function listeFichiers() { let n = 0; $("#ia-liste").innerHTML = fichiers.map((f, i) => `<li>${f.pdf ? `<span class="ia-pdf" aria-hidden="true">PDF</span>` : `<img src="data:image/jpeg;base64,${f.data}" alt="Photo ${++n}">`}<span>${esc(f.nom)}</span><button type="button" class="lnk" data-ia-oter="${i}" aria-label="Retirer ${esc(f.nom)}">Retirer</button></li>`).join(""); }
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
    f.apercus = fichiers.filter(x => !x.pdf).map(x => "data:image/jpeg;base64," + x.data); // montrées pendant la vérification, jamais enregistrées
    garder(""); fichiers = [];
    B.ouvrirRevue(f);
  } catch (e) { dire("Le service ne répond pas. Vérifie ton réseau et réessaie.", true); }
  finally { occupe = false; bouton.disabled = false; }
}
/* ---------- Trouver un investissement (phase de test, comptes autorisés côté serveur) ---------- */
const TROUVER = ecrans.recherche.titre;
/* Le simulateur calcule des logements loués. Terrains et locaux professionnels se cherchent et se vérifient, sans rendement affiché. */
const LOGEMENTS = [["appartement", "Appartement"], ["maison", "Maison"], ["immeuble", "Immeuble"]], PROS = [["bureau", "Bureau"], ["local_commercial", "Local commercial, boutique"], ["local_activite", "Entrepôt, atelier, local d'activité"], ["fonds_de_commerce", "Fonds de commerce"]];
const TYPES_PRO = PROS.map(x => x[0]), calculable = t => !t || LOGEMENTS.some(x => x[0] === t);
let rech = null, fiche = null, ficheNeuf;
const erreurLieu = t => Object.assign(new Error(t), { dite: true });
async function serveur(fonction, corps) {
  const s = await session(); if (!s) { connexion(TROUVER); throw erreurLieu("Connecte-toi pour continuer."); }
  const q = await fetch(conf.supabaseUrl + "/functions/v1/" + fonction, { method: "POST", headers: { "Content-Type": "application/json", apikey: conf.supabaseClePublique, Authorization: "Bearer " + s.access_token }, body: JSON.stringify(corps) });
  const rep = await q.json().catch(() => null);
  if (!q.ok || !rep) throw erreurLieu(rep && rep.erreur && rep.erreur.message || "Le service ne répond pas. Réessaie dans un instant.");
  return rep;
}
async function lieu(t) {
  t = t.trim();
  if (/^(\d{2}|97\d|2[ab])$/i.test(t)) return { nom: "Département " + t.toUpperCase(), q: { departement: t.toUpperCase() } };
  const cp = /^\d{5}$/.test(t), arr = cp && arrondissement(t); let L;
  try {
    const r = await fetch("https://geo.api.gouv.fr/communes?" + new URLSearchParams(Object.assign({ fields: "nom,code,centre,codeDepartement" }, cp ? { codePostal: t } : { nom: t, boost: "population", limit: "1" })));
    if (!r.ok) throw 0; L = await r.json();
  } catch (e) { throw erreurLieu("La recherche de commune ne répond pas. Réessaie, ou indique un numéro de département."); }
  if (!L.length) throw erreurLieu("Commune introuvable. Vérifie l'orthographe ou le code postal.");
  const c = L[0].centre && L[0].centre.coordinates;
  return { nom: arr ? `${L[0].nom} (${t})` : L.length > 1 ? `${L.length} communes (${t})` : `${L[0].nom} (${L[0].codeDepartement})`, q: { communes: arr ? [arr] : L.map(x => x.code) }, centre: c };
}
function ecranTrouver() {
  const f = rech ? rech.saisie : {}, op = ([v, t]) => `<option value="${v}"${f.type === v ? " selected" : ""}>${t}</option>`, champ = (id, lab, ex) => `<div><label for="tr-${id}">${lab}</label><input class="txt" id="tr-${id}" inputmode="decimal" maxlength="10" value="${esc(f[id] || "")}" placeholder="${ex}"></div>`;
  const choix = (id, lab, L) => `<div><label for="tr-${id}">${lab}</label><select class="selbox" id="tr-${id}">${L.map(([v, t]) => `<option value="${v}"${f[id] === v ? " selected" : ""}>${t}</option>`).join("")}</select></div>`;
  B.openModal(B.mHead(TROUVER) + `<form data-tr-form class="tr-f"><div class="tr-2"><label for="tr-lieu">Ville, code postal ou département</label><input class="txt" id="tr-lieu" required maxlength="80" value="${esc(f.lieu || "")}" placeholder="Reims, 51100 ou 51"></div>
    ${choix("rayon", "Autour", [["", "Ce lieu seulement"], ["5", "5 km"], ["10", "10 km"], ["20", "20 km"], ["50", "50 km"]])}<div><label for="tr-type">Type de bien</label><select class="selbox" id="tr-type"><optgroup label="Logement">${op(["", "Tous les logements"])}${LOGEMENTS.map(op).join("")}</optgroup><optgroup label="Terrain">${op(["terrain", "Terrain"])}</optgroup><optgroup label="Immobilier professionnel">${op(["pro", "Tous les locaux professionnels"])}${PROS.map(op).join("")}</optgroup></select></div>
    ${champ("prixMin", "Prix minimum (€)", "")}${champ("prixMax", "Prix maximum (€)", "")}${champ("surfaceMin", "Surface minimum (m²)", "")}${champ("surfaceMax", "Surface maximum (m²)", "")}${champ("piecesMin", "Pièces minimum", "")}${choix("neuf", "Neuf ou ancien", [["", "Les deux"], ["ancien", "Ancien"], ["neuf", "Neuf"]])}
    ${choix("dpe", "DPE", [["", "Tous"]].concat("BCDEF".split("").map(l => [l, l + " ou mieux"])))}
    <div class="ctas tr-2"><button type="submit" class="btn primary">Chercher</button></div></form><p class="msg ia-msg" aria-live="polite"></p><div id="tr-res"></div>
    <p class="note">${conf.demo ? "Annonces inventées pour la démonstration" : "Annonces fournies par Regroupe Immo"}, sans viager, enchères, résidences gérées ni biens sous compromis. « Neuf » regroupe les programmes neufs et les maisons à construire. Seuls ces filtres sont transmis, jamais tes simulations.</p>`, { large: true });
  adapterForm(); if (rech && rech.biens) afficher();
}
/* Pièces, neuf et DPE n'ont de sens que pour un logement ; pour un terrain, la surface est celle du terrain */
function adapterForm() {
  const t = $("#tr-type").value, bloc = id => $("#tr-" + id).parentElement;
  for (const id of ["piecesMin", "neuf", "dpe"]) bloc(id).hidden = !calculable(t);
  for (const [id, m] of [["surfaceMin", "minimum"], ["surfaceMax", "maximum"]]) bloc(id).querySelector("label").textContent = `Surface${t === "terrain" ? " du terrain" : ""} ${m} (m²)`;
}
const surfaceDe = b => b.categorie === "terrain" ? b.terrain : b.surface;
function afficher() {
  const z = $("#tr-res"); if (!z) return; const R = rech, n = R.biens.length;
  const tete = n ? `${B.plural(n, "bien")}${R.dpe ? ` avec un DPE ${R.dpe} ou mieux, parmi ${B.plural(R.lus, "annonce")}` : R.total > n ? ` sur ${R.plafonne ? "plus de " : ""}${B.nf(0).format(R.total)}` : ""}` : R.suite ? "Aucun bien sur ces premières annonces" : "Aucun bien ne correspond";
  z.innerHTML = `<p class="hint">${esc(R.nom)} : ${tete}.</p>` + R.biens.map((b, i) => `<article class="tr-b">${b.photo ? `<img class="tr-p" data-photo tabindex="0" role="button" src="${esc(b.photo)}" alt="Agrandir la photo" loading="lazy" referrerpolicy="no-referrer">` : `<div class="tr-p">Sans photo</div>`}<div><h3>${esc(b.titre)}</h3>
    <p><b>${B.eur(b.prix)}</b>${b.prixM2 ? ` · ${B.eur(b.prixM2)} / m²` : ""} ${B.dpeBadge(b.dpe)}</p><p>${esc([b.ville, surfaceDe(b) ? B.nf(1).format(surfaceDe(b)) + " m²" : "", b.pieces ? B.plural(b.pieces, "pièce") : ""].filter(Boolean).join(" · "))}</p>
    <p class="hint">${esc([b.sources.join(", "), B.jourLabel(b.depuis)].filter(Boolean).join(" · "))}</p><div class="ctas"><button type="button" class="btn sm" data-tr-voir="${i}">${calculable(b.categorie || b.type) ? "Voir et simuler" : "Voir le bien"}</button></div></div></article>`).join("") + (R.suite ? `<div class="ctas"><button type="button" class="btn" data-tr-suite>Voir la suite</button></div>` : "");
}
async function chercherBiens(suite) {
  if (occupe) return; occupe = true;
  const n = ouverture, b = suite ? $("[data-tr-suite]") : $("[data-tr-form] [type=submit]"); b.disabled = true; dire("Recherche…");
  try {
    if (!suite) {
      const v = id => $("#tr-" + id).value.trim(), nb = id => { const x = parseFloat(v(id).replace(/\s/g, "").replace(",", ".")); return x > 0 ? x : undefined; }, saisie = {};
      for (const k of ["lieu", "rayon", "type", "prixMin", "prixMax", "surfaceMin", "surfaceMax", "piecesMin", "neuf", "dpe"]) saisie[k] = v(k);
      const loge = calculable(saisie.type), sol = saisie.type === "terrain"; if (!loge) saisie.piecesMin = saisie.neuf = saisie.dpe = ""; // filtres cachés : jamais appliqués
      if (nb("prixMin") > nb("prixMax") || nb("surfaceMin") > nb("surfaceMax")) throw erreurLieu("Un minimum dépasse son maximum.");
      if (saisie.rayon && /^(\d{2}|97\d|2[ab])$/i.test(saisie.lieu)) throw erreurLieu("Pour chercher autour, indique une ville ou un code postal.");
      const l = await lieu(saisie.lieu), autour = saisie.rayon && l.centre;
      const q = Object.assign({}, autour ? { lon: l.centre[0], lat: l.centre[1], rayonKm: +saisie.rayon } : l.q, { type: loge && saisie.type || undefined, types: loge ? undefined : saisie.type === "pro" ? TYPES_PRO : [saisie.type], neuf: saisie.neuf || undefined, prixMin: nb("prixMin"), prixMax: nb("prixMax"), [sol ? "terrainMin" : "surfaceMin"]: nb("surfaceMin"), [sol ? "terrainMax" : "surfaceMax"]: nb("surfaceMax"), piecesMin: loge ? nb("piecesMin") : undefined, dpe: saisie.dpe || undefined });
      const r = await serveur("trouver-biens", q);
      rech = { saisie, q, nom: l.nom + (autour ? ` et ${saisie.rayon} km autour` : ""), dpe: saisie.dpe, biens: r.biens, lus: r.lus, total: r.total, plafonne: r.plafonne, suite: r.suite };
    } else {
      const r = await serveur("trouver-biens", Object.assign({}, rech.q, { suite: rech.suite }));
      rech.biens = rech.biens.concat(r.biens.filter(x => !rech.biens.some(y => y.id === x.id))); rech.lus += r.lus; rech.suite = r.suite;
    }
    if (n === ouverture) { dire(""); afficher(); }
  } catch (e) { if (n === ouverture) dire(e.dite ? e.message : "Le service ne répond pas. Vérifie ton réseau et réessaie.", true); }
  finally { occupe = false; b.disabled = false; }
}
/* Terrain ou local : ce qu'il faut vérifier, avec la même liste que l'assistant */
function controles(b) {
  const V = racine.BilanAnalyse.verifications(b, { parcours: b.categorie === "terrain" ? "terrain" : "pro", criteres: {} }), ul = L => `<ul class="tr-v">${L.map(t => `<li>${esc(t)}</li>`).join("")}</ul>`;
  const louable = ["bureau", "local_commercial", "local_activite"].includes(b.categorie); // un terrain ou un fonds de commerce ne se calcule pas comme des murs loués
  return `${louable ? `<p><button type="button" class="btn primary" data-pr-ouvrir="${+b.prix || ""}">Calculer la rentabilité</button></p>` : `<p class="hint">Rendement et cash-flow ne sont pas calculés pour ce type de bien.</p>`}<h3>À vérifier</h3>${ul(V.points)}<h3>Documents à demander</h3>${ul(V.documents)}<p>${V.liens.map(([t, u]) => `<a href="${u}" target="_blank" rel="noopener noreferrer">${esc(t)}</a>`).join("<br>")}</p>`;
}
/* o : { retour, simuler, note } quand la fiche est ouverte depuis l'assistant, qui revient à sa propre liste */
async function voirBien(id, o) {
  if (occupe) return; occupe = true; o = o || {}; dire("Lecture de l'annonce…");
  const n = ouverture;
  try {
    const { bien: b } = await serveur("trouver-biens", { id }); if (n !== ouverture || document.querySelector("#modal").hidden) return; fiche = b; if (!calculable(b.categorie || b.type)) o = Object.assign({}, o, { simuler: false, horsCalcul: true }); ficheNeuf = o.retour ? o.neuf : rech && rech.q.neuf;
    B.openModal(B.mHead(b.titre) + (b.photos[0] ? `<div style="position:relative" data-photos="${esc(JSON.stringify(b.photos))}"><img data-photo tabindex="0" role="button" src="${esc(b.photos[0])}" alt="Agrandir la photo" referrerpolicy="no-referrer" style="display:block;width:100%;max-height:280px;object-fit:cover;border-radius:12px">${b.photos.length > 1 ? `<span class="fp-n" data-photo="0">Voir les ${b.photos.length} photos</span>` : ""}</div>` : "") + `<p><b>${B.eur(b.prix)}</b> · ${esc(b.ville)}${surfaceDe(b) ? ` · ${B.nf(1).format(surfaceDe(b))} m²` : ""} ${B.dpeBadge(b.dpe)}</p>${b.retire ? `<p class="msg err">Ce bien n'est plus en vente.</p>` : ""}
      <div class="tr-d">${esc(b.description || "Pas de description.")}</div>
      ${o.avis || (o.horsCalcul ? controles(b) : "")}<div class="ctas">${o.simuler === false ? "" : `<button type="button" class="btn primary" data-tr-simuler>Simuler ce bien</button>`}${conf.importActif === false || o.retour || o.horsCalcul ? "" : `<button type="button" class="btn" data-tr-ia>Analyser avec l'IA</button>`}${racine.BilanPortefeuille && !b.retire ? `<button type="button" class="btn" data-pf-suivre="${esc(b.id)}">Suivre le prix</button>` : ""}<button type="button" class="btn" ${o.retour || "data-tr-ouvrir"}>Retour aux résultats</button></div>
      <p class="note">Annonce d'origine : ${b.liens.map(l => `<a href="${esc(l.url)}" target="_blank" rel="noopener noreferrer">${esc(l.site)}</a>`).join(", ") || "lien non fourni"}.${o.simuler === false ? "" : ` « Simuler » n'utilise pas d'analyse IA : ${o.retour ? "vous vérifiez" : "tu vérifies"} les chiffres, puis le simulateur calcule.`}</p>`, { large: true });
  } catch (e) { if (n === ouverture) dire(e.dite ? e.message : "Le service ne répond pas. Réessaie.", true); }
  finally { occupe = false; }
}
if (conf.catalogueActif) for (const b of document.querySelectorAll("[data-tr-ouvrir]")) b.hidden = false;
document.addEventListener("click", async e => {
  const c = s => e.target.closest && e.target.closest(s);
  if (c("[data-ia-ouvrir]")) ouvrir();
  else if (c("[data-tr-ouvrir]")) { const t = c("[data-tr-ouvrir]").dataset.trOuvrir; if (t && !(rech && !calculable(rech.saisie.type))) rech = { saisie: { type: t, lieu: rech ? rech.saisie.lieu : "" } }; avecCompte("recherche"); }
  else if (c("[data-tr-suite]")) chercherBiens(true);
  else if (c("[data-tr-voir]")) voirBien(rech.biens[+c("[data-tr-voir]").dataset.trVoir].id);
  else if (c("[data-tr-simuler]")) B.ouvrirRevue(depuisFiche(fiche, B.lireAnnonce, B.hoteDe, ficheNeuf));
  else if (c("[data-tr-ia]")) { garder((fiche.liens[0] ? fiche.liens[0].url + "\n" : "") + fiche.texte); ouvrir(); }
  else if (c("[data-ia-go]")) analyser();
  else if (c("[data-ia-oter]")) { fichiers.splice(+c("[data-ia-oter]").dataset.iaOter, 1); listeFichiers(); }
  else if (c("[data-ia-sortir]")) { await (await charger()).auth.signOut({ scope: "local" }); connexion(); }
});
document.addEventListener("change", e => { if (e.target.id === "tr-type") adapterForm(); if (e.target.id === "ia-fich") { ajouter(Array.from(e.target.files)); e.target.value = ""; } });
document.addEventListener("submit", e => {
  if (e.target.matches("[data-tr-form]")) { e.preventDefault(); chercherBiens(false); }
});
// Retour depuis Google, ou depuis un lien reçu par e-mail : connexion, confirmation d'inscription ou nouveau mot de passe
if (/[#&](access_token|error_description)=/.test(location.hash)) {
  const h = location.hash, echec = /error_description=/.test(h), mdp = /[#&]type=recovery(&|$)/.test(h);
  charger().then(c => c.auth.getSession()).then(({ data }) => {
    history.replaceState(null, "", location.pathname + location.search);
    if (mdp && !echec && data.session) { demande = "espace"; return racine.BilanConnexion.fenetre("Choisir un nouveau mot de passe", "nouveau"); }
    const alerte = !echec ? "" : /otp_expired/.test(h) ? "Ce lien a déjà servi ou a expiré. Demandez un nouvel e-mail, et n'ouvrez que le dernier reçu." : "La connexion n'a pas abouti. Réessayez, ou choisissez un autre moyen.";
    let nom = ""; try { nom = localStorage.getItem(RETOUR) || ""; } catch (e) {}
    const defaut = ecrans.espace ? "espace" : conf.catalogueActif ? "recherche" : conf.importActif !== false ? "import" : "cloud"; avecCompte(ecrans[nom] ? nom : defaut, alerte);
  }).catch(() => {});
}
racine.BilanCompte = { charger, connu, session, avecCompte, noterRetour, reprendre, ecrans, voirBien, depuisFiche };
})(typeof window === "undefined" ? {} : window);

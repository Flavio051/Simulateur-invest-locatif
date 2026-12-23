/* Le portefeuille immobilier : biens suivis, prix datés, ventes réelles autour, analyse et questions à l'assistant.
   Ce fichier affiche. L'historique, les écarts et les ventes viennent de la fonction « portefeuille » ; les calculs financiers, du moteur du simulateur.
   Une annonce retirée n'est jamais présentée comme vendue, ni une fourchette comme un prix de vente. */
(function (racine) {
"use strict";
const conf = racine.BILAN_CONFIG || {}, B = racine.BilanLocatif, C = racine.BilanCompte, A = racine.BilanAssistant;
if (!B || !C || !A || !conf.portefeuilleActif) return;
const { esc, eur } = B, nf = (v, n) => B.nf(n || 0).format(v), maj = t => t ? t[0].toUpperCase() + t.slice(1) : "", S = () => racine.BilanEspace;
let L = null, F = {}, souci = "", charge = false, lit = false, relu = false, filtre = "tous", candidats = null, tousVentes = false, visite = 0; // L : liste ; F : fiches ouvertes ; lit : relecture des prix en cours
const vues = {}; // alertes à montrer encore comme nouvelles pendant cette visite
const TYPES = { appartement: "Appartement", maison: "Maison", immeuble: "Immeuble", terrain: "Terrain", bureau: "Bureau", local_commercial: "Local commercial", local_activite: "Local d'activité", parking: "Parking", autre: "Autre bien" }, TRAVAUX = { none: "Bon état", light: "À rafraîchir", moderate: "À rénover", heavy: "Gros travaux" };
const ETATS = { en_vente: "En vente", retire: "Annonce retirée", inconnu: "État inconnu" }, SURS = { confirme: "", reconstruit: "Date approximative", saisi: "Noté par vous" }, NIVEAUX = { certain: "Même annonce", probable: "Très ressemblant", possible: "Peut-être le même" };
const VARIE = { baisse: 1, hausse: 1 };

const style = document.createElement("style");
style.textContent = `
.pf-f{display:flex;gap:6px;overflow-x:auto;margin:0 0 16px;padding:2px}
.pf-f button{flex:none;border:1px solid var(--line);border-radius:999px;background:var(--surface);padding:7px 14px;min-height:38px;font-size:13.5px!important;font-weight:600!important;color:var(--muted)!important;cursor:pointer}
.pf-f button[aria-pressed=true]{background:var(--ink);border-color:var(--ink);color:var(--surface)!important}
.pf-l{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,290px),1fr));gap:16px}
.pf-b{position:relative;display:flex;flex-direction:column;border:1px solid var(--line);border-radius:16px;overflow:hidden;background:var(--surface);box-shadow:var(--shadow)}
.pf-b:hover{border-color:var(--accent)}
.pf-b .ph{width:100%;aspect-ratio:16/9;object-fit:cover;background:var(--surface-3);display:grid;place-items:center;color:var(--muted);font-size:13px}
.pf-b.parti .ph{filter:grayscale(1);opacity:.75}
.pf-c{padding:14px 15px 15px;display:flex;flex-direction:column;gap:9px;flex:1}
.pf-b h2{font-size:15.5px;line-height:1.3;overflow-wrap:anywhere}.pf-b h2 button{border:0;background:none;padding:0;text-align:left;cursor:pointer;font:inherit}
.pf-b h2 button::after{content:"";position:absolute;inset:0}
.pf-b .es-ic{position:absolute;z-index:1;right:8px;top:8px;background:var(--surface);box-shadow:var(--shadow)}
.pf-lieu{color:var(--muted);font-size:13px;margin:-5px 0 0}
.pf-p{display:flex;align-items:flex-end;justify-content:space-between;gap:12px}
.pf-prix{font-family:var(--f-display);font-weight:700;font-size:23px;line-height:1.1;font-variant-numeric:tabular-nums;letter-spacing:-.01em}.pf-prix small{display:block;font:500 13px var(--f-body);color:var(--muted);margin-top:3px;letter-spacing:0}
.pf-v{display:inline-flex;gap:5px;align-items:center;font-size:13.5px;font-weight:700;font-variant-numeric:tabular-nums}.pf-v.baisse{color:var(--pos)}.pf-v.hausse{color:var(--neg)}.pf-v.stable{color:var(--muted)}
.pf-mini{flex:none;width:104px;height:38px}.pf-mini path{fill:none;stroke:var(--accent);stroke-width:2;stroke-linejoin:round;stroke-linecap:round}.pf-mini circle{fill:var(--accent)}
.pf-pied{margin-top:auto;padding-top:9px;border-top:1px solid var(--line);color:var(--muted);font-size:13px;display:grid;gap:3px}
.pf-e{position:absolute;left:10px;top:10px;font-size:12px;font-weight:700;border-radius:999px;padding:4px 10px;background:var(--surface);color:var(--ink);box-shadow:var(--shadow)}
.pf-neuf{display:inline-block;width:8px;height:8px;border-radius:50%;background:var(--accent);margin-right:7px;vertical-align:1px}
.pf-n{margin-left:auto;min-width:20px;height:20px;border-radius:10px;padding:0 6px;background:var(--accent);color:var(--on-accent);font-size:12px;font-weight:700;display:grid;place-items:center}.pf-n:empty{display:none}
.es-bas button{position:relative}.es-bas .pf-n{position:absolute;top:3px;left:50%;margin-left:6px;min-width:17px;height:17px;padding:0 4px;font-size:11px}
.pf-lu{color:var(--muted);font-size:13px;margin:0 0 14px}
.pf-retour{border:0;background:none;padding:4px 0;margin:0 0 8px;color:var(--muted)!important;font-weight:600!important;font-size:14px!important;cursor:pointer}.pf-retour:hover{color:var(--ink)!important}
.pf-haut{display:grid;grid-template-columns:minmax(0,1.15fr) minmax(0,1fr);gap:22px;align-items:start;margin-bottom:18px}
.pf-ph{position:relative;margin:0}.pf-ph img,.pf-ph .ph{width:100%;aspect-ratio:16/10;object-fit:cover;border-radius:14px;background:var(--surface-3);display:grid;place-items:center;color:var(--muted)}
.pf-haut h1{margin:10px 0 4px}.pf-haut .pf-prix{font-size:clamp(28px,3.4vw,38px);margin:16px 0 8px}.pf-haut .ctas{margin:16px 0 0}
.pf-k{display:grid;grid-template-columns:repeat(auto-fit,minmax(118px,1fr));gap:12px 18px;margin:0 0 16px}.pf-k div{min-width:0}.pf-k dt{color:var(--muted);font-size:13px}.pf-k dd{margin:1px 0 0;font-weight:700;font-size:17px;font-variant-numeric:tabular-nums;overflow-wrap:anywhere}.pf-k dd small{display:block;font-weight:500;font-size:12.5px;color:var(--muted)}
.pf-i{display:grid;grid-template-columns:repeat(auto-fit,minmax(120px,1fr));gap:10px 18px;margin:14px 0 0;padding-top:14px;border-top:1px solid var(--line)}.pf-i dt{color:var(--muted);font-size:12.5px}.pf-i dd{margin:0;font-weight:600}.pf-i .lnk{text-align:left}
.pf-g{position:relative;margin:6px 0 4px;min-height:210px}.pf-g svg{display:block;width:100%;touch-action:pan-y;outline-offset:3px;border-radius:8px}
.pf-g text{font:500 12px var(--f-body);fill:var(--muted);font-variant-numeric:tabular-nums}.pf-g text.fort{fill:var(--ink);font-weight:700}
.pf-bulle{position:absolute;pointer-events:none;z-index:2;background:var(--tip-bg);color:var(--tip-ink);border-radius:9px;padding:7px 10px;font-size:12.5px;line-height:1.4;white-space:nowrap;box-shadow:var(--shadow)}.pf-bulle b{display:block;font-size:14px}.pf-bulle[hidden]{display:none}
.pf-leg{display:flex;flex-wrap:wrap;gap:5px 16px;margin:6px 0 12px;font-size:13px;color:var(--muted)}.pf-leg span{display:inline-flex;align-items:center;gap:7px}.pf-leg i{flex:none;width:11px;height:11px;border-radius:50%;background:var(--faint)}.pf-leg i.ici{background:var(--accent)}.pf-leg i.zone{border-radius:3px;width:18px;background:var(--accent-soft);border:1px solid var(--line-strong)}
.pf-ch{list-style:none;margin:14px 0 0;padding:0}
.pf-ch li{position:relative;display:grid;grid-template-columns:minmax(0,1fr) auto;gap:2px 12px;padding:0 0 16px 24px}
.pf-ch li::before{content:"";position:absolute;left:4px;top:6px;width:10px;height:10px;border-radius:50%;background:var(--surface);border:2px solid var(--line-strong);box-sizing:border-box}
.pf-ch li::after{content:"";position:absolute;left:8px;top:18px;bottom:-4px;width:2px;background:var(--line)}.pf-ch li:last-child::after{display:none}.pf-ch li:last-child{padding-bottom:0}
.pf-ch li.baisse::before{background:var(--pos);border-color:var(--pos)}.pf-ch li.hausse::before{background:var(--neg);border-color:var(--neg)}.pf-ch li.prix_initial::before{background:var(--accent);border-color:var(--accent)}
.pf-ch b{font-size:14.5px}.pf-ch small{display:block;color:var(--muted);font-size:13px}.pf-ch .d{text-align:right;font-variant-numeric:tabular-nums;font-weight:600}
.pf-s{border-top:1px solid var(--line);padding-top:16px;margin-top:18px}.pf-s h3{font-family:var(--f-display);font-size:15.5px;margin:0 0 4px}
.pf-ventes{width:100%;border-collapse:collapse;font-size:13.5px;margin-top:10px}.pf-ventes th{text-align:left;font-weight:600;color:var(--muted);font-size:12.5px}.pf-ventes th,.pf-ventes td{padding:7px 8px 7px 0;border-bottom:1px solid var(--line);vertical-align:top}.pf-ventes .n{text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}.pf-ventes td:first-child{white-space:nowrap}
.pf-carte{position:relative;overflow:hidden;border-radius:12px;border:1px solid var(--line);background:var(--surface-2);height:300px;margin-top:10px}.pf-carte img{position:absolute;width:256px;height:256px;max-width:none}.pf-carte svg{position:absolute;inset:0;width:100%;height:100%}.pf-carte text{font:600 12px var(--f-body);fill:var(--ink);paint-order:stroke;stroke:var(--surface);stroke-width:3px}
.pf-carte .attrib{position:absolute;right:0;bottom:0;background:var(--surface);color:var(--muted);font-size:11px;padding:2px 6px;border-radius:6px 0 0 0}
.pf-lim{font-size:13px;color:var(--muted);margin:10px 0 0;padding-left:18px}.pf-lim li{margin:3px 0}
.pf-loyer{display:flex;gap:8px;align-items:flex-end;flex-wrap:wrap;margin:0 0 14px}.pf-loyer>div{flex:1 1 170px}.pf-loyer label{font-weight:600;font-size:13.5px;display:block;margin-bottom:4px}.pf-loyer .txt{margin:0;min-height:44px}.pf-loyer .btn{min-height:44px}
.pf-q{display:grid;gap:7px;margin-bottom:12px}.pf-q button{text-align:left;border:1px solid var(--line);border-radius:11px;background:var(--surface);padding:10px 13px;min-height:44px;font-weight:600!important;font-size:14px!important;cursor:pointer}.pf-q button:hover{border-color:var(--accent);color:var(--accent-ink)}
.pf-r{border:1px solid var(--accent);border-radius:14px;padding:14px;margin-bottom:18px;background:var(--surface)}.pf-r p{margin:4px 0 10px;font-size:14px}.pf-r .ctas{margin:0}
.pf-x{display:grid;grid-template-columns:84px minmax(0,1fr);gap:12px;align-items:start;padding:11px 0;border-bottom:1px solid var(--line)}.pf-x img,.pf-x .ph{width:84px;height:63px;border-radius:8px;object-fit:cover;background:var(--surface-3)}.pf-x .ctas{margin:8px 0 0}.pf-x p{margin:2px 0;font-size:13.5px}
.pf-choix{display:grid;gap:8px}.pf-choix button{text-align:left;border:1px solid var(--line);border-radius:12px;background:var(--surface);color:var(--ink);padding:12px 14px;font:inherit;cursor:pointer;min-height:48px}.pf-choix button:hover{border-color:var(--accent)}.pf-choix small{display:block;color:var(--muted)}
.es-col .card a{color:var(--accent-ink)}
@media (max-width:860px){.pf-haut{grid-template-columns:minmax(0,1fr);gap:4px}.pf-f{margin-inline:-16px;padding-inline:16px;scrollbar-width:none}.pf-ph img,.pf-ph .ph{aspect-ratio:16/9}.pf-loyer .txt{font-size:16px}.pf-ventes .lieu{display:none}}`;
document.head.appendChild(style);

/* ---------- Échanges avec le serveur ---------- */
const demande = corps => A.serveur(corps, "portefeuille"), redessiner = () => racine.dispatchEvent(new Event("bilan-assistant"));
const poser = r => { if (!r || !r.bien) return r; const avant = F[r.bien.id]; F[r.bien.id] = Object.assign({ direct: avant && avant.direct }, r, r.direct ? {} : { direct: avant && avant.direct }); if (L) { const i = L.biens.findIndex(b => b.id === r.bien.id), x = Object.assign({}, r.bien, { annonces: r.annonces.length, suivi_auto: r.suivi_auto }); if (i < 0) L.biens.unshift(x); else L.biens[i] = x; L.alertes = r.alertes.concat(L.alertes.filter(a => a.bien !== r.bien.id)).sort((a, b) => b.id - a.id); } return r; };
const agir = async corps => { const r = poser(await demande(corps)); redessiner(); return r; };
async function lireListe() {
  if (charge) return; charge = true; const v = visite; souci = "";
  try {
    const r = await demande({ action: "liste" }); if (v !== visite) return; L = r;
  } catch (e) { if (v === visite) souci = e.message; } finally { if (v === visite) charge = false; }
  redessiner();
}
/* Les prix du jour sont lus à l'ouverture du portefeuille seulement, une fois par visite : chaque annonce lue compte dans un quota. */
async function rafraichir() {
  if (relu || !L || !L.lecture || !L.biens.some(b => b.suivi_auto && (!b.releve_le || Date.parse(L.maintenant) - Date.parse(b.releve_le) > 12 * 36e5))) return;
  relu = lit = true; const v = visite;
  try { const n = await demande({ action: "relire" }); if (v === visite) { L = n; F = {}; } } catch (e) { if (v === visite) B.toast("Les prix n'ont pas pu être relus. Ils datent de la dernière lecture."); }
  if (v === visite) lit = false; redessiner();
}
/* La fiche s'affiche avec ce qui est enregistré, puis le prix du jour et les ventes proches la complètent. */
async function lireFiche(id) {
  const v = visite; F[id] = { charge: true }; let r; // la page est redessinée à chaque étape
  try { r = await demande({ action: "ouvrir", bien: id }); } catch (e) { if (v !== visite) return; F[id] = { erreur: e.message, code: e.code }; return redessiner(); }
  if (v !== visite) return; delete F[id]; vues[id] = r.alertes.filter(a => !a.vu).map(a => a.id); poser(r); F[id].vu = Date.now(); redessiner();
  if (vues[id].length) demande({ action: "vues", bien: id }).then(() => { if (L) for (const a of L.alertes) if (a.bien === id) a.vu = true; pastille(); }).catch(() => {});
  if (r.suivi_auto && r.lecture) { F[id].lit = true; redessiner(); try { const n = await demande({ action: "relire", bien: id }); if (v !== visite || !F[id]) return; vues[id] = vues[id].concat(n.alertes.filter(a => !a.vu).map(a => a.id)); poser(n); } catch (e) { if (F[id]) F[id].retard = e.message; } if (F[id]) F[id].lit = false; redessiner(); }
  if (!r.marche && F[id]) chercherMarche(id);
}
async function chercherMarche(id) { const f = F[id]; if (!f || f.cherche) return; f.cherche = true; f.panne = ""; redessiner(); try { const r = await demande({ action: "marche", bien: id }); if (F[id]) poser(r); } catch (e) { if (F[id]) F[id].panne = e.message; } if (F[id]) F[id].cherche = false; redessiner(); }

/* ---------- Petits textes ---------- */
const jour = d => new Date(d).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" }), chiffre = d => new Date(d).toLocaleDateString("fr-FR", { month: "2-digit", year: "numeric" }), mois = d => new Date(d).toLocaleDateString("fr-FR", { month: "short", year: "numeric" });
const lieu = b => [TYPES[b.type] || maj(b.type), (b.type === "terrain" ? b.terrain : b.surface) ? nf(b.type === "terrain" ? b.terrain : b.surface, 1) + " m²" : "", b.ville].filter(Boolean).join(" · ");
const pc = v => (v > 0 ? "+" : v < 0 ? "−" : "") + nf(Math.abs(v), 1) + " %", ecartEur = v => (v > 0 ? "+" : "−") + eur(Math.abs(v));
const variation = (m, long) => !m.initial || m.variation === null ? `<span class="pf-v stable">Un seul prix connu</span>` : !m.variation ? `<span class="pf-v stable">Prix stable${long ? " depuis le premier prix connu" : ""}</span>` : `<span class="pf-v ${m.variation < 0 ? "baisse" : "hausse"}"><span aria-hidden="true">${m.variation < 0 ? "▼" : "▲"}</span><span>${pc(m.pct)}, ${ecartEur(m.variation)}${long ? " depuis le premier prix connu" : ""}</span></span>`;
const prixM2 = b => b.prix_m2 ? `${nf(b.prix_m2, b.prix_m2 < 100 ? 2 : 0)} € par m²` : "", ecartTexte = b => b.ecart === null ? "" : b.ecart === 0 ? "Au niveau du prix médian des ventes proches" : `${Math.abs(b.ecart)} % ${b.ecart > 0 ? "au-dessus" : "en dessous"} du prix médian des ventes proches`;
const photo = (u, alt) => u ? `<img class="ph" src="${esc(u)}" alt="${esc(alt || "")}" loading="lazy" referrerpolicy="no-referrer">` : `<div class="ph">Sans photo</div>`;
const phrase = a => a.genre === "baisse" || a.genre === "hausse" ? `${a.genre === "baisse" ? "Baisse" : "Hausse"} de ${eur(a.prix_avant)} à ${eur(a.prix)}` : a.genre === "retrait" ? "Annonce retirée" : a.genre === "remise" ? "Remise en ligne" + (a.site ? " sur " + a.site : "") : a.genre === "site" ? `Publiée aussi sur ${a.site || "un autre site"}` : a.titre;
/* Petite courbe de la carte : seulement s'il y a eu au moins un changement */
function mini(m) {
  const P = m.points; if (P.length < 2) return ""; const t = P.map(p => +new Date(p.le)), a = t[0], z = t[t.length - 1], v = P.map(p => p.prix), bas = Math.min(...v), haut = Math.max(...v), x = i => 3 + (t[i] - a) / (z - a || 1) * 84, y = i => 33 - (v[i] - bas) / (haut - bas || 1) * 28;
  return `<svg class="pf-mini" viewBox="0 0 104 38" aria-hidden="true"><path d="M${x(0)} ${y(0)}${P.slice(1).map((_, i) => `H${x(i + 1)}V${y(i + 1)}`).join("")}H98"/><circle cx="98" cy="${y(P.length - 1)}" r="3.5"/></svg>`;
}

/* ---------- Liste ---------- */
const FILTRES = { tous: ["Tous", () => true], baisse: ["En baisse", b => b.bilan.variation < 0], hausse: ["En hausse", b => b.bilan.variation > 0], retire: ["Annonces retirées", b => b.etat === "retire"], recent: ["Récemment ajoutés", b => Date.parse(L.maintenant) - Date.parse(b.cree_le) < 14 * 864e5] };
function carte(b) {
  const m = b.bilan, neuves = L.alertes.filter(a => a.bien === b.id && !a.vu).length, p = b.projet_id && (L.projets.find(x => x.id === b.projet_id) || {}).nom;
  return `<article class="pf-b${b.etat === "retire" ? " parti" : ""}">${photo(b.photo)}<span class="pf-e">${ETATS[b.etat]}</span><button type="button" class="es-ic" data-pf-menu="${esc(b.id)}" aria-label="Actions : ${esc(b.nom)}" aria-haspopup="menu"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5.5 12h.01M12 12h.01M18.5 12h.01" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round"/></svg></button>
    <div class="pf-c"><h2><button type="button" data-pf-ouvrir="${esc(b.id)}">${neuves ? `<span class="pf-neuf" role="img" aria-label="Du nouveau"></span>` : ""}${esc(b.nom)}</button></h2><p class="pf-lieu">${esc(lieu(b))}</p>
      <div class="pf-p"><div class="pf-prix">${b.prix ? eur(b.prix) : "Prix inconnu"}<small>${prixM2(b)}</small></div>${mini(m)}</div>${variation(m)}
      <div class="pf-pied"><span>${m.jours !== null ? `${B.plural(m.jours, "jour")} en vente connus` : "Date de mise en vente inconnue"}${m.baisses ? ` · ${B.plural(m.baisses, "baisse")}` : ""}${m.hausses ? ` · ${B.plural(m.hausses, "hausse")}` : ""}</span>${b.ecart === null ? "" : `<span>${ecartTexte(b)}</span>`}${p ? `<span>Projet : ${esc(p)}</span>` : ""}</div></div></article>`;
}
const ligneAlerte = (a, nom) => `<li><button type="button" class="plein" data-pf-ouvrir="${esc(a.bien)}"><b>${a.vu ? "" : `<span class="pf-neuf" role="img" aria-label="Nouveau"></span>`}${esc(phrase(a))}</b><small>${nom ? esc(a.nom) + " · " : ""}${jour(a.le)}</small></button></li>`;
const temps = () => conf.demo && racine.BilanDemo && racine.BilanDemo.avancer ? `<div class="as-al" style="margin:0 0 18px">Biens, prix et ventes inventés. Pour voir les prix bouger : <button type="button" class="lnk" data-pf-temps>avancer d'une semaine</button>${racine.BilanDemo.avance() ? ` (${B.plural(racine.BilanDemo.avance(), "jour")} d'avance)` : ""}</div>` : "";
function pageListe() {
  if (!L) { if (!souci) lireListe(); return `<h1>Portefeuille</h1>` + (souci ? `<p class="es-vide" style="margin-top:14px">${esc(souci)}</p><button type="button" class="btn" data-pf-relire>Réessayer</button>` : `<p class="es-vide" role="status" style="margin-top:14px">Ouverture de votre portefeuille…</p>`); }
  rafraichir(); const tete = `<div class="es-tete"><div><h1>Portefeuille</h1><p>Vos biens suivis dans le temps : prix datés, retraits, et ventes réelles autour.</p></div><div class="ctas"><button type="button" class="btn primary" data-pf-ajouter>Ajouter un bien</button></div></div>` + temps();
  if (!L.biens.length) return tete + `<section class="card"><h2>Suivez votre premier bien</h2><p class="es-vide" style="margin:8px 0 14px">Donnez le lien d'une annonce, choisissez un bien dans la recherche, ou saisissez-le à la main. Le site garde chaque prix avec sa date.</p><button type="button" class="btn primary" data-pf-ajouter>Ajouter un bien</button></section>`;
  const M = L.biens.filter(FILTRES[filtre][1]), neuves = L.alertes.filter(a => !a.vu).length, lus = L.biens.map(b => b.releve_le).filter(Boolean).sort();
  return tete + `${L.alertes.length ? `<section class="card" style="margin-bottom:18px"><div class="es-t"><h2>Dernières alertes</h2>${neuves ? `<button type="button" class="lnk" data-pf-vues>Tout marquer comme lu</button>` : ""}</div><ul class="es-an">${L.alertes.slice().sort((a, b) => a.vu - b.vu || (a.le < b.le ? 1 : -1)).slice(0, 4).map(a => ligneAlerte(a, true)).join("")}</ul></section>` : ""}
    <div class="pf-f" role="group" aria-label="Filtrer les biens">${Object.entries(FILTRES).map(([k, [t, f]]) => `<button type="button" data-pf-filtre="${k}" aria-pressed="${k === filtre}">${t} (${L.biens.filter(f).length})</button>`).join("")}</div>
    <p class="pf-lu" role="status">${lit ? "Lecture des prix du jour…" : lus.length ? `Annonces relues le ${jour(lus[lus.length - 1])}. ${conf.suiviPrixActif ? "Les prix sont relus chaque jour." : "Les prix sont relus quand vous ouvrez cette page."}` : "Biens saisis à la main : notez les nouveaux prix dans leur fiche."}</p>
    ${M.length ? `<div class="pf-l">${M.map(carte).join("")}</div>` : `<p class="es-vide">Aucun bien dans cette catégorie.</p>`}`;
}

/* ---------- Fiche ---------- */
const bloc = (id, titre, dedans, lien) => `<section class="card" id="${id}"><div class="es-t"><h2>${titre}</h2>${lien || ""}</div>${dedans}</section>`;
const k = L => `<dl class="pf-k">${L.filter(Boolean).map(([t, v, s]) => `<div><dt>${t}</dt><dd>${v}${s ? `<small>${s}</small>` : ""}</dd></div>`).join("")}</dl>`;
function infos(f) {
  const b = f.bien, m = b.bilan, P = f.direct && f.direct.photos.length ? f.direct.photos : b.photo ? [b.photo] : [], D = [["Type", TYPES[b.type] || maj(b.type)], ["Surface", b.surface && nf(b.surface, 1) + " m²"], ["Terrain", b.terrain && nf(b.terrain) + " m²"], ["Pièces", b.pieces], ["Chambres", b.chambres], ["Étage", b.etage === 0 ? "Rez-de-chaussée" : b.etage], ["Construction", b.annee], ["DPE", b.dpe], ["État", TRAVAUX[b.travaux]]].filter(x => x[1]);
  return `<button type="button" class="pf-retour" data-es-aller="portefeuille">‹ Portefeuille</button>${temps()}
  <section class="card" id="pf-a" style="margin-bottom:18px"><div class="pf-haut" style="margin:0"><figure class="pf-ph"${P.length ? ` data-photos="${esc(JSON.stringify(P))}"` : ""}>${P.length ? `<img data-photo tabindex="0" role="button" src="${esc(P[0])}" alt="Agrandir la photo" referrerpolicy="no-referrer">${P.length > 1 ? `<span class="fp-n" data-photo="0">Voir les ${P.length} photos</span>` : ""}` : `<div class="ph">${f.lit ? "Lecture des photos…" : "Sans photo"}</div>`}</figure>
    <div><span class="es-st ${b.etat === "retire" ? "pause" : b.etat === "inconnu" ? "termine" : ""}">${ETATS[b.etat]}</span><h1>${esc(b.nom)}</h1><p class="pf-lieu" style="margin:0">${esc([b.adresse, b.ville].filter((x, i, T) => x && !(i && String(T[0]).includes(x))).join(", ") || "Lieu non précisé")}</p>
      <div class="pf-prix">${b.prix ? eur(b.prix) : "Prix inconnu"}<small>${prixM2(b)}</small></div>${variation(m, true)}
      ${b.etat === "retire" ? `<p class="hint" style="margin:10px 0 0">L'annonce n'est plus en ligne${m.retire_le ? ` depuis le ${jour(m.retire_le)}` : ""}. Le bien peut être vendu, retiré par son propriétaire ou confié à une autre agence : rien ne permet de le dire.</p>` : ""}
      <div class="ctas"><button type="button" class="btn" data-pf-modifier>Modifier</button><button type="button" class="btn" data-pf-projet>${b.projet_id ? "Changer de projet" : "Associer à un projet"}</button><button type="button" class="btn danger" data-pf-retirer="${esc(b.id)}">Ne plus suivre</button></div></div></div>
    <dl class="pf-i">${D.map(([t, v]) => `<div><dt>${t}</dt><dd>${esc(String(v))}</dd></div>`).join("")}${b.projet_id ? `<div><dt>Projet</dt><dd><button type="button" class="lnk" data-es-projet="${esc(b.projet_id)}">${esc((f.projets.find(p => p.id === b.projet_id) || {}).nom || "Projet")}</button></dd></div>` : ""}</dl>
    ${b.note ? `<p style="margin:14px 0 0;white-space:pre-line"><b>Votre note :</b> ${esc(b.note)}</p>` : ""}</section>
  ${f.ressemblants.map(r => `<section class="pf-r"><b>${r.niveau === "probable" ? "Ce bien ressemble beaucoup à un autre de votre portefeuille" : "Est-ce le même bien ?"}</b><p>« ${esc(r.nom)} »${r.prix ? `, ${eur(r.prix)}` : ""}. Points communs : ${esc(r.raisons.join(", ").toLowerCase())}.${r.contre.length ? ` À vérifier : ${esc(r.contre.join(", ").toLowerCase())}.` : ""} Si c'est le même, leurs deux historiques seront réunis ici.</p><div class="ctas"><button type="button" class="btn sm primary" data-pf-fusionner="${esc(r.id)}">C'est le même bien</button><button type="button" class="btn sm" data-pf-differents="${esc(r.id)}">Ce sont deux biens différents</button><button type="button" class="btn sm" data-pf-ouvrir="${esc(r.id)}">Voir l'autre</button></div></section>`).join("")}`;
}
function historique(f) {
  const b = f.bien, m = b.bilan, prix = m.points;
  return bloc("pf-h", "Historique du prix", `${k([["Premier prix connu", m.initial ? eur(m.initial) : "Inconnu", m.initial_le && jour(m.initial_le)], ["Dernier prix", b.prix ? eur(b.prix) : "Inconnu", b.releve_le ? "lu le " + jour(b.releve_le) : ""], ["Baisses et hausses", `${m.baisses} et ${m.hausses}`], m.derniere && ["Dernier changement", pc(m.derniere.pct), jour(m.derniere.le)], ["En vente depuis", m.jours !== null ? B.plural(m.jours, "jour") : "Inconnu", m.depuis ? "au moins, depuis le " + jour(m.depuis) : "première publication non connue"]])}
    ${prix.length ? `<div class="pf-g" data-pf-courbe></div>${prix.some(p => p.certitude === "reconstruit") ? `<p class="hint" style="margin:0">Rond vide : changement constaté, mais sa date exacte n'est pas connue.</p>` : ""}` : `<p class="es-vide">Aucun prix enregistré. Notez le prix affiché pour commencer l'historique.</p>`}
    <div class="pf-s"><h3>Chronologie</h3><ol class="pf-ch">${f.evenements.map(e => `<li class="${e.genre}"><div><b>${esc(e.titre)}</b><small>${jour(e.le)}${e.site ? " · " + esc(e.site) : ""}</small><small>Source : ${esc(e.fournisseur)}${SURS[e.certitude] && e.certitude !== "saisi" ? `. ${SURS[e.certitude]}` : ""}${e.source === "saisie" ? ` · <button type="button" class="lnk" data-pf-effacer="${e.id}" aria-label="Supprimer : ${esc(e.titre)}, ${jour(e.le)}">Supprimer</button>` : ""}</small></div><div class="d">${e.prix && e.genre !== "retrait" ? eur(e.prix) : ""}${VARIE[e.genre] && e.prix_avant ? `<small class="pf-v ${e.genre}" style="justify-content:flex-end">${e.genre === "baisse" ? "▼" : "▲"} ${pc(Math.round((e.prix - e.prix_avant) / e.prix_avant * 1000) / 10)}</small>` : ""}</div></li>`).join("")}</ol>
    <p class="hint">Rien n'est connu avant ${f.evenements.length ? "le " + jour(f.evenements[f.evenements.length - 1].le) : "le début du suivi"}. ${f.suivi_auto ? "Un changement d'agence n'est pas signalé par le fournisseur : vous pouvez le noter." : "Ce bien est suivi à la main."}</p></div>`, `<button type="button" class="lnk" data-pf-noter>Noter un changement</button>`);
}
function marche(f) {
  const b = f.bien, m = f.marche, titre = "Ventes réelles autour";
  if (f.cherche || (!m && !f.panne)) return bloc("pf-m", titre, `<p class="es-vide" role="status">Lecture des ventes publiées par l'État…</p>`);
  if (!m) return bloc("pf-m", titre, `<p class="es-vide">${esc(f.panne)}</p><button type="button" class="btn sm" data-pf-marche>Réessayer</button>`);
  if (m.etat === "absent") return bloc("pf-m", titre, `<p class="es-vide">${esc(m.message)}</p>`);
  const e = m.estimation, source = `<p class="hint">Source : <a href="${esc(m.source.url)}" target="_blank" rel="noopener noreferrer">${esc(m.source.nom)}</a>${conf.demo ? ". Dans cette démonstration, ces ventes sont inventées" : `, lues le ${jour(m.collecte_le)}`}.</p>`, V = tousVentes ? m.comparables : m.comparables.slice(0, 6), geo = m.comparables.some(c => c.lon !== null), genre = m.type === "maison" ? "maisons" : "appartements";
  const ventes = m.comparables.length ? `<div class="pf-s"><h3>Les ventes comparées</h3><p class="hint" style="margin:0">${m.nombre > m.comparables.length ? `Les ${m.comparables.length} plus proches sur ${m.nombre}. ` : ""}Rue indiquée sans numéro.</p><table class="pf-ventes"><thead><tr><th scope="col">Date</th><th scope="col" class="lieu">Rue</th><th scope="col" class="n">Surface</th><th scope="col" class="n">Prix</th><th scope="col" class="n">€ par m²</th>${m.rayon ? `<th scope="col" class="n">Distance</th>` : ""}</tr></thead><tbody>${V.map(c => `<tr><td>${mois(c.le)}</td><td class="lieu">${esc(maj(c.voie.toLowerCase()))}</td><td class="n">${nf(c.surface)} m²</td><td class="n">${eur(c.prix)}</td><td class="n">${nf(c.prix_m2)}</td>${m.rayon ? `<td class="n">${c.distance === null ? "" : c.distance < 1000 ? nf(c.distance / 10) * 10 + " m" : nf(c.distance / 1000, 1) + " km"}</td>` : ""}</tr>`).join("")}</tbody></table>${m.comparables.length > 6 ? `<button type="button" class="btn sm" style="margin-top:10px" data-pf-ventes>${tousVentes ? "Voir moins" : `Voir les ${m.comparables.length} ventes`}</button>` : ""}${geo && b.lon !== null && m.rayon ? `<div class="pf-carte" data-pf-carte></div><div class="pf-leg"><span><i class="ici"></i>${b.precision === "secteur" ? "Secteur du bien, sa place exacte n'est pas connue" : "Ce bien"}</span><span><i style="background:var(--muted)"></i>Une vente réelle</span></div>` : ""}</div>` : "";
  const ans = m.annees.length > 1 ? `<div class="pf-s"><h3>Prix médian dans la commune, par année</h3><p class="hint" style="margin:0">${maj(genre)} de toute la commune, en € par m². ${m.annees.some(a => a.partielle) ? "Année avec une étoile : ventes de quelques mois seulement. " : ""}Ce n'est pas l'évolution de la valeur de ce bien.</p><div class="pf-g" style="min-height:150px" data-pf-annees></div></div>` : "";
  if (m.etat !== "ok") return bloc("pf-m", titre, `<p class="es-vide">${esc(m.message)}</p>${ventes}${ans}${source}`);
  return bloc("pf-m", titre, `${k([["Prix médian des ventes", nf(m.mediane) + " € par m²", `${m.nombre} ${genre} de surface proche${m.rayon ? `, à moins de ${m.rayon < 1000 ? m.rayon + " m" : m.rayon / 1000 + " km"}` : ", dans la commune"}`], b.prix_m2 && ["Prix demandé ici", nf(b.prix_m2) + " € par m²", b.ecart === 0 ? "au niveau du prix médian" : `${Math.abs(b.ecart)} % ${b.ecart > 0 ? "au-dessus" : "en dessous"}`], ["Période des ventes", `${chiffre(m.depuis)} à ${chiffre(m.jusqua)}`]])}
    <div class="pf-g" style="min-height:120px" data-pf-nuage></div><div class="pf-leg"><span><i></i>Une vente réelle</span><span><i class="zone"></i>Moitié centrale des ventes</span><span><i class="ici"></i>Prix demandé ici</span></div>
    ${e ? `<div class="as-al" style="margin:0"><b>Repère indicatif : entre ${eur(e.bas)} et ${eur(e.haut)}</b><br>La moitié des ventes comparables, rapportées à ${nf(b.surface, 1)} m², se situe dans cette fourchette. Fiabilité ${e.fiabilite}. Ce n'est ni une estimation d'expert, ni le prix auquel ce bien se vendra.</div>` : ""}
    <ul class="pf-lim">${m.limites.map(t => `<li>${esc(t)}</li>`).join("")}</ul>${ventes}${ans}${source}`);
}

/* Analyse financière : les chiffres de l'annonce suivie, passés tels quels au moteur du simulateur */
const fiche = b => ({ id: b.id, titre: b.nom, type: b.type, categorie: b.type, prix: b.prix, surface: b.surface, terrain: b.terrain, pieces: b.pieces, ville: b.ville, commune: b.commune, dpe: b.dpe, travaux: b.travaux, annee: b.annee, texte: "", description: "", photos: [], liens: [], depuis: b.bilan.depuis, avis: null });
const lue = (b, f) => C.depuisFiche(Object.assign(fiche(b), { liens: (f.annonces || []).flatMap(a => a.liens) }), B.lireAnnonce, B.hoteDe);
const projetDe = b => { const E = A.etat(), p = E && E.projets.find(x => x.id === b.projet_id); return p && p.parcours ? p : { parcours: "locatif", criteres: {} }; };
const simulation = f => { const nue = u => String(u || "").replace(/^https?:\/\/(www\.)?/, "").replace(/[?#].*$/, "").replace(/\/$/, ""), U = f.annonces.flatMap(a => a.liens).map(l => nue(l.url)).filter(Boolean); return B.simulations().find(s => s.url && U.includes(nue(s.url))) || null; };
function analyser(f, prix) { const b = prix ? Object.assign({}, f.bien, { prix }) : f.bien; if (!b.prix) return null; try { return racine.BilanAnalyse.analyser(B.moteur, fiche(b), lue(b, f), projetDe(b), b.loyer); } catch (e) { return null; } }
function finance(f) {
  const b = f.bien, titre = "Analyse financière", a = analyser(f), p = projetDe(b), loue = racine.BilanAnalyse.loue(p), sim = simulation(f), ouvrir = sim ? `<button type="button" class="btn" data-pf-sim="${esc(sim.id)}">Ouvrir ma simulation « ${esc(sim.nom)} »</button>` : "";
  if (!b.prix) return bloc("pf-d", titre, `<p class="es-vide">Il manque le prix pour calculer.</p>`);
  if (!a || a.sansCalcul || a.bloque) return bloc("pf-d", titre, `<p class="es-vide">${esc(a && a.bloque || "Le simulateur calcule le coût et le rendement des appartements, des maisons et des immeubles d'habitation. Pour ce bien, seul le prix est suivi.")}</p>${ouvrir}`);
  const c = a.chiffres, avant = c.cashflow !== undefined && b.bilan.initial && b.bilan.initial !== b.prix ? analyser(f, b.bilan.initial) : null, reste = v => v >= 0 ? eur(v) : "−" + eur(-v);
  return bloc("pf-d", titre, `${loue ? `<form class="pf-loyer" data-pf-loyer><div><label for="pf-loyer">Loyer mensuel attendu, hors charges</label><input class="txt" id="pf-loyer" inputmode="numeric" maxlength="6" placeholder="À saisir" value="${b.loyer || ""}"></div><button type="submit" class="btn">Calculer</button></form>` : ""}
    ${k([["Coût total", eur(c.cout_total), `dont ${eur(c.frais_notaire)} de frais de notaire`], ["Mensualité du prêt", eur(c.mensualite), `${c.duree} ans à ${nf(c.taux, 2)} %`], ["Travaux comptés", eur(c.travaux), b.travaux ? "repère du simulateur, sans devis" : "état non précisé"], c.cashflow !== undefined && ["Reste par mois après impôts", reste(c.cashflow), c.cashflow < 0 ? "à compléter de votre poche" : "dans votre poche"], c.rendement_brut !== undefined && ["Rendement brut", nf(c.rendement_brut, 1) + " %", `net : ${nf(c.rendement_net, 1)} %`], c.loyer_equilibre !== undefined && ["Se paie seul à partir de", eur(c.loyer_equilibre), "de loyer par mois"], c.prix_equilibre !== undefined && ["S'équilibre à un prix de", eur(c.prix_equilibre), "avec ce loyer"]])}
    ${avant && avant.chiffres.cashflow !== undefined ? `<p style="margin:0 0 12px">Au premier prix connu, le reste par mois aurait été de <b>${reste(avant.chiffres.cashflow)}</b>. Au prix actuel, il est de <b>${reste(c.cashflow)}</b>.</p>` : ""}
    ${loue && !b.loyer ? `<p class="hint" style="margin:0 0 12px">Sans loyer, aucun rendement n'est affiché : relevez ceux des annonces de location voisines.</p>` : ""}
    <details id="pf-hyp"><summary>Hypothèses du calcul</summary><ul class="pf-lim">${a.hypotheses.concat(a.alertes).map(t => `<li>${esc(t)}</li>`).join("")}</ul></details>
    <div class="ctas">${ouvrir || `<button type="button" class="btn" data-pf-simuler>Ouvrir dans le simulateur</button>`}</div>`);
}
const QUESTIONS = [["Analyser ce bien", "Analyse ce bien : prix, évolution et rentabilité."], ["Préparer une négociation", "Prépare-moi une stratégie de négociation pour ce bien."], ["Expliquer l'évolution du prix", "Explique-moi l'évolution du prix de ce bien."], ["Comparer au marché", "Compare ce bien aux ventes réelles proches."], ["Points de vigilance", "Quels sont les points de vigilance pour ce bien ?"]];
function assistant(f) {
  const E = A.etat(), D = E.conversations.filter(c => c.bien_id === f.bien.id);
  return bloc("pf-e", "Assistant", (E.ia ? `<div class="pf-q">${QUESTIONS.map(([t], i) => `<button type="button" data-pf-question="${i}">${t}</button>`).join("")}</div><form class="es-dire" data-pf-dire><input class="txt" id="pf-texte" maxlength="2000" autocomplete="off" placeholder="Une question sur ce bien" aria-label="Votre question sur ce bien"><button type="submit" class="btn primary">Envoyer</button></form><p class="hint">Il répond avec les données de cette fiche, et cite leur source.</p>` : `<p class="es-vide">L'assistant est en phase de test, réservé à quelques comptes.</p>`)
    + (D.length ? `<div class="pf-s"><h3>Discussions sur ce bien</h3><ul class="es-an">${D.slice(0, 5).map(c => `<li><button type="button" class="plein" data-es-conv="${esc(c.id)}"><b style="font-weight:500">${esc(c.titre)}</b></button></li>`).join("")}</ul></div>` : ""));
}
function annonces(f) {
  const L = f.annonces.map(a => `<li><div><b>${a.liens.length ? a.liens.map(l => /^https?:/.test(l.url) ? `<a href="${esc(l.url)}" target="_blank" rel="noopener noreferrer">${esc(l.site)}</a>` : esc(l.site)).join(", ") : esc(a.fournisseur)}</b><small>${a.source === "lien" ? "Lien donné par vous, prix non lus automatiquement" : `Suivie par ${esc(a.fournisseur)}${a.active === false ? ", plus en ligne" : ""}${a.prix ? ", " + eur(a.prix) : ""}`}</small>${a.confiance === "certain" ? "" : `<small>${NIVEAUX[a.confiance]} : ${esc(a.raisons.join(", ").toLowerCase())}</small>`}</div>${f.annonces.length > 1 ? `<button type="button" class="btn sm" data-pf-detacher="${a.id}">Détacher</button>` : ""}</li>`);
  return bloc("pf-an", "Annonces de ce bien", (L.length ? `<ul class="es-an">${L.join("")}</ul>` : `<p class="es-vide">Aucune annonce rattachée.</p>`) + (f.lecture && f.bien.commune ? `<button type="button" class="btn sm" style="margin-top:12px" data-pf-chercher>Chercher d'autres annonces de ce bien</button>` : ""));
}
const alertes = f => bloc("pf-al", "Alertes", `${f.alertes.length ? `<ul class="es-an" style="margin-bottom:14px">${f.alertes.slice(0, 5).map(a => `<li><div><b>${(vues[a.bien] || []).includes(a.id) ? `<span class="pf-neuf" role="img" aria-label="Nouveau"></span>` : ""}${esc(phrase(a))}</b><small>${jour(a.le)}</small></div></li>`).join("")}</ul>` : ""}<div class="es-f" data-pf-alertes>${Object.entries(f.choix_alertes).map(([c, t]) => `<label class="es-coche" style="margin:0"><input type="checkbox" value="${c}"${f.bien.alertes.includes(c) ? " checked" : ""}><span>${esc(t)}</span></label>`).join("")}</div><p class="hint">${conf.suiviPrixActif ? "Vérifié chaque jour." : "Vérifié quand vous ouvrez votre portefeuille."} Les alertes s'affichent ici, sans e-mail.</p>`);
function pageFiche(id) {
  const f = F[id]; if (!L && !charge && !souci) lireListe();
  if (!f) { tousVentes = false; candidats = null; lireFiche(id); }
  if (!f || f.charge) return `<button type="button" class="pf-retour" data-es-aller="portefeuille">‹ Portefeuille</button><p class="es-vide" role="status">Ouverture de la fiche…</p>`;
  if (f.erreur) return `<button type="button" class="pf-retour" data-es-aller="portefeuille">‹ Portefeuille</button><p class="es-vide">${esc(f.erreur)}</p>${f.code === "bien" ? "" : `<button type="button" class="btn" data-pf-rouvrir>Réessayer</button>`}`;
  return infos(f) + `<p class="pf-lu" role="status">${f.lit ? "Lecture du prix du jour…" : f.retard ? "Le prix du jour n'a pas pu être lu : " + esc(f.retard) : ""}</p><div class="es-grille"><div class="es-col">${historique(f)}${marche(f)}${finance(f)}</div><aside class="es-col">${assistant(f)}${alertes(f)}${annonces(f)}</aside></div>`;
}

/* ---------- Graphiques : dessinés à la largeur réelle, avec lecture au doigt, à la souris et au clavier ---------- */
const pas = (min, max, n) => { const e = (max - min) / n || 1, p = 10 ** Math.floor(Math.log10(e)), s = [1, 2, 2.5, 5, 10].map(x => x * p).find(x => x >= e); return s; };
const milliers = v => v >= 1000 ? nf(v / 1000, 1) + " k€" : nf(v) + " €";
function lire(hote, points, cible) { // points : { x, y, html } ; le plus proche du doigt est décrit dans une bulle
  const svg = hote.querySelector("svg"), bulle = document.createElement("div"); bulle.className = "pf-bulle"; bulle.hidden = true; hote.appendChild(bulle); let i = -1;
  const montrer = n => { i = n; const p = points[n]; bulle.innerHTML = p.html; bulle.hidden = false; const l = bulle.offsetWidth, h = bulle.offsetHeight; bulle.style.left = Math.max(0, Math.min(p.x - l / 2, hote.clientWidth - l)) + "px"; bulle.style.top = (p.y - h - 12 < 0 ? p.y + 14 : p.y - h - 12) + "px"; cible(p); }, cacher = () => { bulle.hidden = true; i = -1; cible(null); };
  const sur = ev => { const r = svg.getBoundingClientRect(), x = ev.clientX - r.left, y = ev.clientY - r.top; let m = 0, d = 1e9; points.forEach((p, n) => { const e = Math.abs(p.x - x) + (hote.dataset.pfNuage === undefined ? 0 : Math.abs(p.y - y)); if (e < d) { d = e; m = n; } }); montrer(m); };
  svg.addEventListener("pointermove", sur); svg.addEventListener("pointerdown", sur); svg.addEventListener("pointerleave", ev => { if (ev.pointerType === "mouse") cacher(); }); svg.addEventListener("blur", cacher);
  svg.addEventListener("keydown", ev => { const s = { ArrowRight: 1, ArrowLeft: -1 }[ev.key]; if (s) { ev.preventDefault(); montrer(Math.max(0, Math.min(points.length - 1, i < 0 ? (s > 0 ? 0 : points.length - 1) : i + s))); } });
}
function courbe(hote, f) {
  const b = f.bien, P = b.bilan.points.map(p => Object.assign({ t: +new Date(p.le) }, p)), W = hote.clientWidth, H = 230, g = 58, d = 14, haut = 24, bas = 28; if (!P.length || W < 60) return;
  const fin = Math.max(P[P.length - 1].t, +new Date(b.etat === "retire" ? b.bilan.retire_le || P[P.length - 1].le : b.suivi_auto || b.releve_le ? b.releve_le || f.maintenant : f.maintenant)), t0 = P[0].t, T = fin - t0 || 864e5, v = P.map(p => p.prix), mi = Math.min(...v), ma = Math.max(...v), marge = Math.max((ma - mi) * 0.25, ma * 0.02), e = pas(mi - marge, ma + marge, 4), y0 = Math.max(0, Math.floor((mi - marge) / e) * e), y1 = Math.ceil((ma + marge) / e) * e;
  const x = t => g + (t - t0) / T * (W - g - d), y = p => haut + (y1 - p) / (y1 - y0) * (H - haut - bas), pts = P.map(p => ({ x: x(p.t), y: y(p.prix), p })), traits = []; for (let n = y0; n <= y1 + 1; n += e) traits.push(n);
  let tr = `M${pts[0].x} ${pts[0].y}`; for (const q of pts.slice(1)) tr += `H${q.x}V${q.y}`; tr += `H${x(fin)}`; const der = pts[pts.length - 1], nb = Math.max(2, Math.min(5, Math.floor((W - g) / 110))), dates = Array.from({ length: nb }, (_, i) => t0 + T * i / (nb - 1)), longue = T > 300 * 864e5;
  hote.innerHTML = `<svg viewBox="0 0 ${W} ${H}" height="${H}" tabindex="0" role="img" aria-label="Prix demandé, de ${eur(P[0].prix)} le ${jour(P[0].le)} à ${eur(der.p.prix)}. ${B.plural(P.length, "prix")} enregistrés, détaillés dans la chronologie.">${traits.map(n => `<line x1="${g}" x2="${W - d}" y1="${y(n)}" y2="${y(n)}" stroke="var(--grid)"/><text x="${g - 8}" y="${y(n) + 4}" text-anchor="end">${milliers(n)}</text>`).join("")}
    ${dates.map((t, i) => `<text x="${x(t)}" y="${H - 7}" text-anchor="${i === 0 ? "start" : i === nb - 1 ? "end" : "middle"}">${new Date(t).toLocaleDateString("fr-FR", longue ? { month: "short", year: "2-digit" } : { day: "numeric", month: "short" })}</text>`).join("")}
    <line class="fil" y1="${haut - 6}" y2="${H - bas}" stroke="var(--line-strong)" visibility="hidden"/><path d="${tr}" fill="none" stroke="var(--accent)" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>${pts.map(q => `<circle cx="${q.x}" cy="${q.y}" r="5" fill="${q.p.certitude === "reconstruit" ? "var(--surface)" : "var(--accent)"}" stroke="${q.p.certitude === "reconstruit" ? "var(--accent)" : "var(--surface)"}" stroke-width="2"/>`).join("")}
    <text class="fort" x="${Math.min(W - d, Math.max(x(fin), g + 60))}" y="${pts.length > 1 && der.y > pts[pts.length - 2].y && der.y + 24 < H - bas ? der.y + 20 : der.y - 11}" text-anchor="end">${eur(der.p.prix)}</text></svg>`;
  const fil = hote.querySelector(".fil"); lire(hote, pts.map((q, i) => { const a = i && pts[i - 1].p.prix; return { x: q.x, y: q.y, html: `<b>${eur(q.p.prix)}</b>${jour(q.p.le)}${a && a !== q.p.prix ? `<br>${q.p.prix < a ? "▼" : "▲"} ${pc(Math.round((q.p.prix - a) / a * 1000) / 10)}` : ""}` }; }), p => { fil.setAttribute("visibility", p ? "visible" : "hidden"); if (p) { fil.setAttribute("x1", p.x); fil.setAttribute("x2", p.x); } });
}
function nuage(hote, f) {
  const m = f.marche, b = f.bien, W = hote.clientWidth, H = 126, axe = H - 26, milieu = 62, V = m.comparables; if (W < 60) return;
  const tous = V.map(c => c.prix_m2).concat(b.prix_m2 || [], m.bas, m.haut), e = pas(Math.min(...tous), Math.max(...tous), Math.max(2, Math.min(6, W / 100))), a = Math.floor(Math.min(...tous) / e) * e, z = Math.ceil(Math.max(...tous) / e) * e, x = v => 14 + (v - a) / (z - a || 1) * (W - 28), T = []; for (let n = a; n <= z + 1; n += e) T.push(n);
  const pts = V.map((c, i) => ({ x: x(c.prix_m2), y: milieu + ((i * 37) % 5 - 2) * 9, html: `<b>${nf(c.prix_m2)} € par m²</b>${nf(c.surface)} m² vendus ${eur(c.prix)}<br>${jour(c.le)}` })), moi = b.prix_m2 && { x: x(b.prix_m2), y: 22, html: `<b>${nf(b.prix_m2)} € par m²</b>Prix demandé ici` }, texte = (px, w) => Math.max(w, Math.min(W - w, px));
  hote.innerHTML = `<svg viewBox="0 0 ${W} ${H}" height="${H}" tabindex="0" role="img" aria-label="Ventes comparables : moitié centrale entre ${nf(m.bas)} et ${nf(m.haut)} € par m², médiane ${nf(m.mediane)} €.${b.prix_m2 ? ` Prix demandé : ${nf(b.prix_m2)} € par m².` : ""}"><rect x="${x(m.bas)}" y="${milieu - 27}" width="${Math.max(2, x(m.haut) - x(m.bas))}" height="54" rx="6" fill="var(--accent-soft)" stroke="var(--line-strong)"/><line x1="${x(m.mediane)}" x2="${x(m.mediane)}" y1="${milieu - 27}" y2="${milieu + 27}" stroke="var(--ink)" stroke-width="2"/>
    <line x1="14" x2="${W - 14}" y1="${axe}" y2="${axe}" stroke="var(--line-strong)"/>${T.map((n, i) => `<text x="${x(n)}" y="${H - 8}" text-anchor="${i === 0 ? "start" : i === T.length - 1 ? "end" : "middle"}">${nf(n)}</text>`).join("")}
    ${pts.map(p => `<circle cx="${p.x}" cy="${p.y}" r="4.5" fill="var(--faint)" stroke="var(--surface)" stroke-width="1.5"/>`).join("")}${moi ? `<line x1="${moi.x}" x2="${moi.x}" y1="24" y2="${axe}" stroke="var(--accent)" stroke-width="2"/><circle cx="${moi.x}" cy="22" r="6.5" fill="var(--accent)" stroke="var(--surface)" stroke-width="2"/><text class="fort" x="${moi.x > W / 2 ? moi.x - 12 : moi.x + 12}" y="19" text-anchor="${moi.x > W / 2 ? "end" : "start"}">Ici : ${nf(b.prix_m2)} €</text>` : ""}<circle class="anneau" r="8" fill="none" stroke="var(--ink)" stroke-width="2" visibility="hidden"/></svg>`;
  const an = hote.querySelector(".anneau"); lire(hote, (moi ? pts.concat(moi) : pts).sort((p, q) => p.x - q.x), p => { an.setAttribute("visibility", p ? "visible" : "hidden"); if (p) { an.setAttribute("cx", p.x); an.setAttribute("cy", p.y); } });
}
function annees(hote, f) {
  const L = f.marche.annees, W = hote.clientWidth, H = 150, l = W / L.length, max = Math.max(...L.map(a => a.mediane)), larg = Math.min(58, l * 0.6);
  hote.innerHTML = `<svg viewBox="0 0 ${W} ${H}" height="${H}" role="img" aria-label="${L.map(a => `${a.annee} : ${nf(a.mediane)} € par m², ${B.plural(a.nombre, "vente")}`).join(". ")}">${L.map((a, i) => { const h = a.mediane / max * 88, cx = l * (i + 0.5); return `<g><title>${a.annee} : ${B.plural(a.nombre, "vente")}</title><path d="M${cx - larg / 2} ${H - 26}v${-(h - 4)}q0 -4 4 -4h${larg - 8}q4 0 4 4v${h - 4}z" fill="var(--accent)" opacity="${a.partielle ? 0.5 : 1}"/><text class="fort" x="${cx}" y="${H - 34 - h}" text-anchor="middle">${nf(a.mediane)}</text><text x="${cx}" y="${H - 8}" text-anchor="middle">${a.annee}${a.partielle ? "*" : ""}</text></g>`; }).join("")}<line x1="0" x2="${W}" y1="${H - 26}" y2="${H - 26}" stroke="var(--line-strong)"/></svg>`;
}
/* Carte : fond de l'IGN si le réseau le permet, sinon un plan schématique avec les distances. */
function plan(hote, f) {
  const b = f.bien, V = f.marche.comparables.filter(c => c.lon !== null), W = hote.clientWidth, H = hote.clientHeight, rayon = Math.max(200, ...V.map(c => c.distance || 0)), cos = Math.cos(b.lat * Math.PI / 180); if (W < 60) return;
  const monde = z => 256 * 2 ** z, px = (lon, z) => (lon + 180) / 360 * monde(z), py = (lat, z) => (1 - Math.log(Math.tan(lat * Math.PI / 180) + 1 / Math.cos(lat * Math.PI / 180)) / Math.PI) / 2 * monde(z), mpp = z => 40075016.7 * cos / monde(z); let z = 18; while (z > 9 && rayon / mpp(z) > Math.min(W, H) / 2 - 14) z--;
  const cx = px(b.lon, z), cy = py(b.lat, z), pos = c => [px(c.lon, z) - cx + W / 2, py(c.lat, z) - cy + H / 2], tuiles = []; if (!conf.demo) for (let i = Math.floor((cx - W / 2) / 256); i <= Math.floor((cx + W / 2) / 256); i++) for (let j = Math.floor((cy - H / 2) / 256); j <= Math.floor((cy + H / 2) / 256); j++) tuiles.push(`<img alt="" referrerpolicy="no-referrer" loading="lazy" style="left:${i * 256 - cx + W / 2}px;top:${j * 256 - cy + H / 2}px" src="https://data.geopf.fr/wmts?SERVICE=WMTS&amp;REQUEST=GetTile&amp;VERSION=1.0.0&amp;LAYER=GEOGRAPHICALGRIDSYSTEMS.PLANIGNV2&amp;STYLE=normal&amp;FORMAT=image/png&amp;TILEMATRIXSET=PM&amp;TILEMATRIX=${z}&amp;TILEROW=${j}&amp;TILECOL=${i}">`);
  const cercles = [100, 200, 300, 500, 1000, 2000, 5000].filter(r => r / mpp(z) > 34 && r / mpp(z) < Math.min(W, H) / 2 + 6).slice(-2);
  hote.innerHTML = `${tuiles.join("")}<svg role="img" aria-label="Position des ventes comparables autour du bien, reprises dans le tableau">${cercles.map(r => `<circle cx="${W / 2}" cy="${H / 2}" r="${r / mpp(z)}" fill="none" stroke="var(--line-strong)" stroke-dasharray="4 4"/>`).join("")}${V.map(c => { const [x, y] = pos(c); return `<circle cx="${x}" cy="${y}" r="6" fill="var(--muted)" stroke="var(--surface)" stroke-width="2"><title>${nf(c.prix_m2)} € par m², ${nf(c.surface)} m²</title></circle>`; }).join("")}<circle cx="${W / 2}" cy="${H / 2}" r="9" fill="var(--accent)" stroke="var(--surface)" stroke-width="3"/>${cercles.map(r => `<text x="${W / 2}" y="${H / 2 - r / mpp(z) + 14}" text-anchor="middle">${r < 1000 ? r + " m" : r / 1000 + " km"}</text>`).join("")}</svg><span class="attrib">${conf.demo ? "Plan schématique, positions inventées" : "© IGN, Géoplateforme"}</span>`;
  for (const t of hote.querySelectorAll("img")) t.addEventListener("error", () => t.remove());
}
function apres(page) {
  pastille(); const id = S() && S().route().id, f = id && F[id]; if (!f || !f.bien) return; let h;
  if (h = page.querySelector("[data-pf-courbe]")) courbe(h, f); if (h = page.querySelector("[data-pf-nuage]")) nuage(h, f); if (h = page.querySelector("[data-pf-annees]")) annees(h, f); if (h = page.querySelector("[data-pf-carte]")) plan(h, f);
}
let large = 0, attend = 0; addEventListener("resize", () => { if (innerWidth === large) return; large = innerWidth; clearTimeout(attend); attend = setTimeout(() => { const p = document.querySelector("#es-page"); if (p && S() && S().route().page === "portefeuille") apres(p); }, 150); });
function pastille() { const n = L ? L.alertes.filter(a => !a.vu).length : 0; for (const x of document.querySelectorAll("[data-pf-n]")) { x.textContent = n ? String(n) : ""; if (n) x.setAttribute("aria-label", B.plural(n, "alerte")); else x.removeAttribute("aria-label"); } }

/* ---------- Ajouter, modifier, noter ---------- */
const nombre = v => { const t = String(v || "").replace(/[\s\u00a0\u202f€]/g, "").replace(",", "."); return t === "" ? null : Number(t); }, dite = m => Object.assign(new Error(m), { dite: true });
const lireNombres = (x, L) => Object.fromEntries(L.map(k => { const c = x.querySelector(`[data-c=${k}]`), v = c ? nombre(c.value) : null; if (v !== null && !Number.isFinite(v)) throw dite("Écrivez les nombres en chiffres, sans lettres."); return [k, v]; }));
const champ = (c, t, v, o) => `<div><label for="pf-${c}">${t}</label><input class="txt" id="pf-${c}" data-c="${c}" value="${v === null || v === undefined ? "" : esc(String(v).replace(".", ","))}" ${o || `inputmode="decimal" maxlength="10"`}></div>`, liste = (c, t, O, v) => `<div><label for="pf-${c}">${t}</label><select class="selbox" id="pf-${c}" data-c="${c}">${O.map(([a, n]) => `<option value="${a}"${a === (v || "") ? " selected" : ""}>${n}</option>`).join("")}</select></div>`;
const aujourdhui = () => { const d = L ? new Date(L.maintenant) : new Date(); return new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10); };
const caracteristiques = b => `<div class="deux">${champ("surface", "Surface (m²)", b.surface)}${champ("terrain", "Terrain (m²)", b.terrain)}${champ("pieces", "Pièces", b.pieces)}${champ("chambres", "Chambres", b.chambres)}${champ("etage", "Étage", b.etage)}${champ("annee", "Année de construction", b.annee)}${liste("dpe", "DPE", [["", "Non précisé"]].concat("ABCDEFG".split("").map(x => [x, x])), b.dpe)}${liste("travaux", "État", [["", "Non précisé"]].concat(Object.entries(TRAVAUX)), b.travaux)}</div>`;
const lireCaracteristiques = x => Object.assign(lireNombres(x, ["surface", "terrain", "pieces", "chambres", "etage", "annee"]), { dpe: x.querySelector("[data-c=dpe]").value || null, travaux: x.querySelector("[data-c=travaux]").value || null });
const apresAjout = r => { if (r.alertes) poser(r); vues[r.bien.id] = []; S().aller("portefeuille/" + r.bien.id); if (!r.marche) chercherMarche(r.bien.id); B.toast(r.deja ? "Ce bien est déjà dans votre portefeuille." : "Bien ajouté à votre portefeuille."); };
/* Depuis un lien : le serveur le reconnaît, ou la personne complète elle-même. Rien n'est lu sur le site de l'annonce. */
function ajouter(lien) {
  const projet = S().route().page === "projet" ? S().route().id : undefined;
  const x = S().demander("Suivre un bien", `<div><label for="pf-lien">Lien de l'annonce</label><input class="txt" id="pf-lien" type="url" inputmode="url" maxlength="500" autocomplete="off" placeholder="${conf.demo ? "https://annonces.exemple.invalid/bien/2" : "https://…"}" value="${esc(lien || "")}" required></div>${conf.demo ? `<p class="hint" style="margin:0">Dans la démonstration, seuls les liens d'exemple sont reconnus, comme celui ci-dessus. Un autre lien se complète à la main.</p>` : ""}`, "Suivre ce bien", async x => {
    const url = x.querySelector("#pf-lien").value.trim(), r = await demande({ action: "ajouter", url, projet }); if (r.inconnue) { setTimeout(() => saisir({ url, raison: r.raison, projet }), 0); return; } apresAjout(r);
  });
  x.insertAdjacentHTML("afterend", `<div class="pf-s"><h3 style="margin-bottom:10px">Ou bien</h3><div class="pf-choix">${conf.catalogueActif ? `<button type="button" data-pf-par="recherche">Chercher parmi les annonces<small>Puis « Suivre le prix » sur l'annonce choisie</small></button>` : ""}${B.simulations().some(s => s.s.prix) ? `<button type="button" data-pf-par="simulation">Reprendre une annonce importée<small>À partir d'une de vos simulations</small></button>` : ""}<button type="button" data-pf-par="main">Saisir le bien à la main<small>Une vitrine, un bouche-à-oreille, un site non reconnu</small></button></div></div>`);
}
function saisir(o) {
  o = o || {}; const d = o.depuis || {};
  S().demander(o.url ? "Compléter ce bien" : "Saisir un bien", `${o.raison ? `<p style="margin:0">${esc(o.raison)} Indiquez ce que vous savez : le lien sera gardé avec le bien, et vous noterez les prochains prix vous-même.</p>` : ""}
    <div class="deux">${liste("type", "Type de bien", [["", "Choisir"]].concat(Object.entries(TYPES)), d.type)}${champ("ville", "Ville", d.ville, `maxlength="80" required`)}${champ("prix", "Prix affiché (€)", d.prix, `inputmode="numeric" maxlength="12"`)}<div><label for="pf-le">Prix vu le</label><input class="txt" type="date" id="pf-le" max="${aujourdhui()}" value="${aujourdhui()}"></div></div>
    ${champ("adresse", "Adresse, si vous la connaissez", d.adresse, `maxlength="200" autocomplete="off"`)}${champ("nom", "Nom du bien", d.nom, `maxlength="120" placeholder="Facultatif"`)}<details${o.depuis ? " open" : ""}><summary class="lnk">Surface, pièces, DPE…</summary><div style="margin-top:12px">${caracteristiques(d)}</div></details>`, "Suivre ce bien", async x => {
    const v = c => x.querySelector(`[data-c=${c}]`).value.trim(); if (!v("type")) throw dite("Choisissez le type de bien.");
    const saisie = Object.assign({ type: v("type"), ville: v("ville"), adresse: v("adresse"), nom: v("nom"), prix_le: x.querySelector("#pf-le").value, loyer: d.loyer || undefined }, lireCaracteristiques(x), lireNombres(x, ["prix"]));
    apresAjout(await demande({ action: "ajouter", url: o.url || undefined, projet: o.projet, saisie }));
  });
}
function depuisSimulation() {
  const T = B.simulations().filter(s => s.s.prix);
  S().demander("Reprendre une annonce importée", `<div class="es-choix">${T.map(s => `<label><input type="radio" name="es-pr" value="${esc(s.id)}" required><span>${esc(s.nom)}<small>${eur(s.s.prix)}${s.url ? " · avec son lien" : ""}</small></span></label>`).join("")}</div>`, "Continuer", async x => {
    const s = T.find(y => y.id === x.querySelector("[name=es-pr]:checked").value), depuis = { type: TYPES[s.s.typeBien] ? s.s.typeBien : "", ville: s.s.ville || "", adresse: s.s.adresse || "", nom: s.nom, prix: s.s.prix, surface: s.s.surface || null, dpe: s.s.dpe || null, loyer: s.s.loyer ? Math.round(s.s.loyer) : null };
    let r = null; if (s.url) { r = await demande({ action: "ajouter", url: s.url }); if (!r.inconnue) return apresAjout(r); } setTimeout(() => saisir({ url: s.url, raison: r && r.raison, depuis }), 0);
  });
}
function noter(f) {
  const G = [["releve", "Un nouveau prix"], ["agence", "Un changement d'agence"], ["annonce", "Une autre annonce du même bien"], ["retrait", "L'annonce a été retirée"], ["remise", "L'annonce est revenue"]].concat(f.bien.bilan.depuis ? [] : [["publication", "La date de première publication"]]);
  const x = S().demander("Noter un changement", `${liste("genre", "Que s'est-il passé ?", G, "releve")}<div class="deux"><div><label for="pf-le">Date</label><input class="txt" type="date" id="pf-le" max="${aujourdhui()}" value="${aujourdhui()}" required></div>${champ("prix", "Prix affiché (€)", null, `inputmode="numeric" maxlength="12"`)}${champ("site", "Agence ou site", "", `maxlength="80"`)}</div><p class="hint" style="margin:0">Cet événement portera la mention « Indiqué par vous ».</p>`, "Enregistrer", async x => {
    const genre = x.querySelector("[data-c=genre]").value; await agir(Object.assign({ action: "evenement", bien: f.bien.id, genre, le: x.querySelector("#pf-le").value, site: genre === "releve" ? "" : x.querySelector("[data-c=site]").value }, genre === "releve" ? lireNombres(x, ["prix"]) : {})); B.toast("Changement enregistré.");
  });
  const g = x.querySelector("[data-c=genre]"), adapter = () => { x.querySelector("[data-c=prix]").parentElement.hidden = g.value !== "releve"; x.querySelector("[data-c=site]").parentElement.hidden = g.value === "releve" || g.value === "publication" || g.value === "retrait"; }; g.onchange = adapter; adapter();
}
function modifier(f) {
  const b = f.bien, main = b.origine === "manuel";
  S().demander("Modifier ce bien", `${champ("nom", "Nom du bien", b.nom, `maxlength="120" required`)}${main ? `<div class="deux">${liste("type", "Type de bien", Object.entries(TYPES), b.type)}${champ("ville", "Ville", b.ville, `maxlength="80"`)}</div>${champ("adresse", "Adresse", b.adresse, `maxlength="200"`)}` : ""}${caracteristiques(b)}<div><label for="pf-note">Votre note</label><textarea class="txt" id="pf-note" maxlength="1000">${esc(b.note)}</textarea></div><p class="hint" style="margin:0">Le prix ne se corrige pas ici : il se note avec sa date, dans l'historique.</p>`, "Enregistrer", async x => {
    const v = Object.assign({ nom: x.querySelector("[data-c=nom]").value, note: x.querySelector("#pf-note").value }, lireCaracteristiques(x)); if (main) for (const c of ["type", "ville", "adresse"]) v[c] = x.querySelector(`[data-c=${c}]`).value;
    const r = await agir({ action: "modifier", bien: b.id, x: v }); if (!r.marche) chercherMarche(b.id); B.toast("Bien enregistré.");
  });
}
function associer(b) {
  const P = A.etat().projets; if (!P.length) return B.toast("Créez d'abord un projet depuis le tableau de bord.");
  S().demander("Associer à un projet", `<div class="es-choix"><label><input type="radio" name="es-pr" value=""${b.projet_id ? "" : " checked"}><span>Aucun projet</span></label>${P.map(p => `<label><input type="radio" name="es-pr" value="${esc(p.id)}"${p.id === b.projet_id ? " checked" : ""}><span>${esc(p.nom)}</span></label>`).join("")}</div>`, "Enregistrer", async x => { await agir({ action: "modifier", bien: b.id, x: { projet: x.querySelector("[name=es-pr]:checked").value || null } }); B.toast("Bien rangé."); });
}
const retirer = b => S().demander("Ne plus suivre ce bien ?", `<p style="margin:0">« ${esc(b.nom)} », son historique de prix et ses alertes seront effacés. C'est définitif. Vos discussions et vos simulations restent.</p>`, "Ne plus suivre", async () => { await demande({ action: "retirer", bien: b.id }); delete F[b.id]; if (L) { L.biens = L.biens.filter(x => x.id !== b.id); L.alertes = L.alertes.filter(a => a.bien !== b.id); } if (S().route().id === b.id) S().aller("portefeuille", true); else redessiner(); B.toast("Ce bien n'est plus suivi."); }, true);
function chercherAnnonces(f) {
  const b = f.bien; S().demander("Chercher d'autres annonces", `<p style="margin:0">Le site cherche des biens de même type et de même surface à ${esc(b.ville)}. ${conf.demo ? "" : "Jusqu'à 10 annonces seront comptées dans votre quota chez le fournisseur."}</p>`, "Chercher", async () => { const r = await demande({ action: "chercher_annonces", bien: b.id }); setTimeout(() => montrerCandidats(b, r), 0); });
}
function montrerCandidats(b, r) {
  B.openModal(B.mHead("Annonces ressemblantes") + (r.candidats.length ? `<p class="hint" style="margin-top:0">Rien n'est rattaché sans votre accord. Regardez les photos et l'adresse avant de confirmer.</p>${r.candidats.map(c => `<div class="pf-x">${photo(c.photo)}<div><b>${esc(c.titre)}</b><p>${eur(c.prix)} · ${c.surface ? nf(c.surface, 1) + " m² · " : ""}${esc(c.sites.join(", "))}</p><p><b>${NIVEAUX[c.niveau]}</b> : ${esc(c.raisons.join(", ").toLowerCase())}.${c.contre.length ? " À vérifier : " + esc(c.contre.join(", ").toLowerCase()) + "." : ""}</p><div class="ctas"><button type="button" class="btn sm primary" data-pf-rattacher="${esc(c.ref)}" data-bien="${esc(b.id)}">C'est le même bien</button></div></div></div>`).join("")}` : `<p>Aucune autre annonce ressemblante trouvée${r.lues ? ` parmi ${r.lues} annonces lues` : ""}.</p>`) + `<p class="msg err" role="alert"></p><div class="ctas"><button type="button" class="btn" data-es-annuler>Fermer</button></div>`, { large: true });
}

/* ---------- Actions ---------- */
const essayer = async (f, b) => { if (b) b.disabled = true; try { return await f(); } catch (e) { B.toast(e.dite ? e.message : "Cela n'a pas marché. Réessayez."); } finally { if (b) b.disabled = false; } };
async function parler(f, texte) {
  const id = f.bien.id, nom = f.bien.nom; await S().aller("discussion"); const E = A.etat(); if (!E || S().route().page !== "discussion") return; A.parlerDuBien({ id, nom }); A.dire(texte);
}
document.addEventListener("click", ev => {
  const c = s => ev.target.closest && ev.target.closest(s); let b; if (!c("[data-pf-par],[data-pf-rattacher],[data-pf-suivre],[data-pf-ajouter],#es-page")) return;
  if (b = c("[data-pf-suivre]")) return void essayer(async () => { const r = await demande({ action: "ajouter", ref: b.dataset.pfSuivre }); B.fermer(); apresAjout(r); }, b);
  if (c("[data-pf-ajouter]")) return ajouter();
  if (b = c("[data-pf-par]")) { const k = b.dataset.pfPar; return k === "recherche" ? C.avecCompte("recherche") : k === "simulation" ? depuisSimulation() : saisir({ projet: S().route().page === "projet" ? S().route().id : undefined }); }
  if (b = c("[data-pf-rattacher]")) { b.disabled = true; return void agir({ action: "rattacher", bien: b.dataset.bien, ref: b.dataset.pfRattacher }).then(() => { B.fermer(); B.toast("Annonce rattachée à ce bien."); }).catch(e => { const m = document.querySelector("#dialog .msg.err"); if (m) m.textContent = e.message; b.disabled = false; }); }
  if (!c("#es-page")) return;
  if (b = c("[data-pf-menu]")) { const x = L.biens.find(y => y.id === b.dataset.pfMenu); return S().menu(b, [["Ouvrir la fiche", () => S().aller("portefeuille/" + x.id)], [x.projet_id ? "Changer de projet" : "Associer à un projet", () => associer(x)], ["Ne plus suivre", () => retirer(x), true]]); }
  if (b = c("[data-pf-ouvrir]")) return void S().aller("portefeuille/" + b.dataset.pfOuvrir);
  if (b = c("[data-pf-filtre]")) { filtre = b.dataset.pfFiltre; return redessiner(); }
  if (c("[data-pf-relire]")) { souci = ""; return void lireListe(); }
  if (c("[data-pf-vues]")) return void essayer(async () => { await demande({ action: "vues" }); for (const a of L.alertes) a.vu = true; redessiner(); });
  if (c("[data-pf-temps]")) { racine.BilanDemo.avancer(7); visite++; L = null; F = {}; charge = lit = relu = false; return redessiner(); }
  const id = S().route().id, f = F[id]; if (c("[data-pf-rouvrir]")) { delete F[id]; return redessiner(); } if (!f || !f.bien) return;
  if (c("[data-pf-modifier]")) return modifier(f); if (c("[data-pf-projet]")) return associer(f.bien); if (c("[data-pf-retirer]")) return void retirer(f.bien); if (c("[data-pf-noter]")) return noter(f); if (c("[data-pf-marche]")) return void chercherMarche(id);
  if (c("[data-pf-ventes]")) { tousVentes = !tousVentes; return redessiner(); }
  if (b = c("[data-pf-effacer]")) return void essayer(() => agir({ action: "effacer_evenement", bien: id, id: +b.dataset.pfEffacer }), b);
  if (b = c("[data-pf-fusionner]")) return void S().demander("Réunir ces deux biens ?", `<p style="margin:0">Leurs annonces et leurs historiques seront réunis dans une seule fiche. Vous pourrez ensuite détacher une annonce, mais son bien d'origine devra être ajouté de nouveau.</p>`, "Réunir", async () => { await agir({ action: "fusionner", bien: id, autre: b.dataset.pfFusionner }); delete F[b.dataset.pfFusionner]; if (L) { L.biens = L.biens.filter(x => x.id !== b.dataset.pfFusionner); L.alertes = L.alertes.filter(a => a.bien !== b.dataset.pfFusionner); } redessiner(); chercherMarche(id); B.toast("Les deux historiques sont réunis."); });
  if (b = c("[data-pf-differents]")) return void essayer(() => agir({ action: "differents", bien: id, autre: b.dataset.pfDifferents }), b);
  if (b = c("[data-pf-detacher]")) return void S().demander("Détacher cette annonce ?", `<p style="margin:0">L'annonce et les événements venus d'elle quitteront ce bien.</p>`, "Détacher", () => agir({ action: "detacher", bien: id, annonce: +b.dataset.pfDetacher }), true);
  if (c("[data-pf-chercher]")) return chercherAnnonces(f);
  if (b = c("[data-pf-sim]")) return void (B.ouvrirSimulation(b.dataset.pfSim) || B.toast("Cette simulation n'est plus sur cet appareil."));
  if (c("[data-pf-simuler]")) { const r = lue(f.bien, f); if (f.bien.loyer) r.champs.loyer = { v: f.bien.loyer, src: "site" }; return B.ouvrirRevue(r); }
  if (b = c("[data-pf-question]")) return void parler(f, QUESTIONS[+b.dataset.pfQuestion][1]);
});
document.addEventListener("submit", ev => {
  const x = ev.target; if (!x.matches("[data-pf-loyer],[data-pf-dire]")) return; ev.preventDefault(); const f = F[S().route().id]; if (!f || !f.bien) return;
  if (x.matches("[data-pf-dire]")) { const i = x.querySelector("input"), t = i.value.trim(); if (t) { i.value = ""; parler(f, t); } return; }
  const v = nombre(x.querySelector("input").value); if (v !== null && !Number.isFinite(v)) return B.toast("Écrivez le loyer en chiffres."); document.activeElement.blur(); essayer(() => agir({ action: "modifier", bien: f.bien.id, x: { loyer: v } }), x.querySelector("button"));
});
document.addEventListener("change", ev => { const z = ev.target.closest && ev.target.closest("[data-pf-alertes]"); if (!z) return; const id = S().route().id, choix = [...z.querySelectorAll("input:checked")].map(x => x.value); essayer(async () => { await agir({ action: "modifier", bien: id, x: { alertes: choix } }); B.toast("Alertes enregistrées."); }); });
const vider = () => { visite++; L = null; F = {}; souci = ""; charge = lit = relu = false; filtre = "tous"; for (const c in vues) delete vues[c]; pastille(); };
racine.addEventListener("bilan-deconnexion", vider);

/* « Suis le prix de ce bien : https://… » écrit dans une discussion ouvre l'ajout, avec le lien déjà rempli */
const SUIVRE = /\b(suis|suivre|suivez|suivi|surveille[rz]?|portefeuille)\b/i;
racine.BilanPortefeuille = {
  html: r => r.id ? pageFiche(r.id) : pageListe(), apres, ajouter, vider, titre: r => r.id && F[r.id] && F[r.id].bien ? F[r.id].bien.nom : "Portefeuille", nom: id => { const b = (L && L.biens.find(x => x.id === id)) || (F[id] && F[id].bien); return b ? b.nom : ""; },
  demande: t => { const u = SUIVRE.test(t) && t.match(/https?:\/\/[^\s<>"]+/); return u ? u[0].replace(/[.,;:!?)]+$/, "") : ""; },
  /* Les biens rangés dans un projet, pour la page de ce projet ; la première lecture affiche aussi le nombre d'alertes */
  duProjet: id => { const P = L ? L.biens.filter(b => b.projet_id === id) : []; return P.length ? `<section class="card"><div class="es-t"><h2>Biens suivis</h2><button type="button" class="lnk" data-es-aller="portefeuille">Voir le portefeuille</button></div><ul class="es-an">${P.map(b => `<li><button type="button" class="plein" data-es-aller="portefeuille/${esc(b.id)}"><b>${esc(b.nom)}</b><small>${b.prix ? eur(b.prix) : "Prix inconnu"}${b.etat === "retire" ? " · annonce retirée" : ""}</small></button>${variation(b.bilan)}</li>`).join("")}</ul></section>` : ""; },
  compter: () => { if (!L && !charge && !souci) lireListe(); else pastille(); },
  entrer: id => { if (id && F[id] && F[id].bien && Date.now() - (F[id].vu || 0) > 6e5) delete F[id]; }, // une fiche rouverte plus tard est relue
  /* Ce bien, pour l'assistant : les chiffres du moteur, comme pour un bien de la recherche */
  etude: id => { const f = F[id], a = f && f.bien && analyser(f); if (!a || a.bloque) return null; const b = f.bien, v = racine.BilanAnalyse.verifications(fiche(b), projetDe(b)); return { type: b.type, ville: b.ville, dpe: b.dpe, officiel: [], chiffres: a.chiffres, regimes: null, hypotheses: a.hypotheses, points: a.alertes, averifier: v.points.concat(v.documents.map(t => "À demander : " + t)) }; },
};
})(typeof window === "undefined" ? {} : window);

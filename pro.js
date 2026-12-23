/* Rentabilité d'un local professionnel loué vide (bureau, commerce, entrepôt), à part du simulateur de logements.
   Le crédit, l'impôt et la revente viennent du moteur du simulateur, appelé tel quel. Ici : seulement les règles propres à ces locaux.
   Montants hors TVA. Rien n'est enregistré ni envoyé. */
(function (racine) {
"use strict";
/* Contribution sur les revenus locatifs : due par une SCI à l'IS si l'immeuble a au moins 15 ans, sauf loyer soumis à la TVA ou recettes sous 1 830 € par an
   https://entreprendre.service-public.gouv.fr/vosdroits/F32939 (vérifié le 23/12/2026) */
const CRL = { taux: 0.025, seuil: 1830, age: 15 };
const REGIMES = [["microFoncier", "En direct, micro-foncier"], ["reelFoncier", "En direct, régime réel"], ["sciIs", "SCI à l'IS"]];
/* Repères affichés dans le formulaire, tous modifiables. Le prix et le loyer n'en ont pas : ils viennent de la personne. */
const DEPART = { prix: null, loyer: null, travaux: 0, reparations: false, vacance: 1, taxeFonciere: 0, tfLocataire: false, charges: 0, gestion: 0, apport: 0, duree: 20, taux: null, tmi: 30, ancien: true, detention: 10, revalo: 0 };
const BORNES = { prix: [1, 5e7], loyer: [1, 1e6], travaux: [0, 5e7], vacance: [0, 12], taxeFonciere: [0, 1e6], charges: [0, 1e6], gestion: [0, 30], apport: [0, 5e7], duree: [1, 30], taux: [0, 20], tmi: [0, 45], detention: [1, 40], revalo: [-10, 10] };

/* Le premier champ hors limites, ou "" */
const invalide = v => Object.keys(BORNES).find(k => k === "taux" && v.taux === null ? false : !(typeof v[k] === "number" && v[k] >= BORNES[k][0] && v[k] <= BORNES[k][1])) || "";

/* Demande au moteur, avec chaque charge écrite : aucun repère de logement (surface, DPE, copropriété, loyers impayés) n'intervient */
function demande(M, v, regime) {
  const an = x => ({ mode: "an", v: x }), zero = an(0), tf = v.tfLocataire ? v.taxeFonciere * v.vacance / 12 : v.taxeFonciere; // local vide : plus de locataire pour la rembourser
  return Object.assign(JSON.parse(JSON.stringify(M.NOUVELLE_SIM)), {
    prix: v.prix, surface: 50, notaireType: "ancien", agence: 0, travaux: v.travaux, travauxMois: 0, mobilier: 0, plans: 0, apport: v.apport, duree: v.duree, taux: v.taux,
    location: "annee", loyer: v.loyer, chargesLoc: 0, occupation: (12 - v.vacance) / 12 * 100, evolLoyer: 0, evolCharges: 0,
    copro: zero, gli: zero, pno: zero, cfe: 0, tf: an(tf), gerance: { mode: "pct", v: v.gestion }, autres: an(v.charges), comptable: regime === "sciIs" ? { mode: "an", v: null } : zero,
    regime, defisc: "aucune", tmiMode: "fixe", tmi: v.tmi, travauxDeductibles: !!v.reparations, detention: v.detention, revalo: v.revalo, fraisRevente: 0
  });
}
function calculer(M, v) {
  const mauvais = invalide(v); if (mauvais) return { erreur: mauvais };
  const loyerAn = v.loyer * (12 - v.vacance), L = [];
  for (const [id, nom] of REGIMES) {
    const r = M.simuler(demande(M, v, id)), an = r.Y[0], brut = loyerAn + (v.tfLocataire ? v.taxeFonciere * (12 - v.vacance) / 12 : 0);
    const crl = id === "sciIs" && v.ancien && brut > CRL.seuil ? brut * CRL.taux : 0; // retirée sans la déduire de l'IS : lecture prudente
    const Y = r.Y.slice(0, v.detention);
    L.push({ id, nom, possible: id !== "microFoncier" || loyerAn <= 15000, cashflow: Math.round((Y.reduce((t, y) => t + y.cf, 0) / v.detention - crl) / 12), impot: Math.round(Y.reduce((t, y) => t + y.impot, 0) / v.detention + crl), crl: Math.round(crl), comptable: Math.round(an.det.comptable), gain: Math.round(r.rv.enrichissement - crl * v.detention), r });
  }
  const r = L[1].r, y = r.Y[0], charges = v.charges + v.taxeFonciere;
  return { regimes: L.map(({ r: _, ...o }) => o), loyerAn: Math.round(loyerAn), notaire: Math.round(r.notaire.total), coutTotal: Math.round(r.coutTotal), emprunt: Math.round(r.emprunt), depart: Math.round(r.mise), mensualite: Math.round(r.mensualite), taux: r.s.taux, tauxEstime: r.auto.includes("taux"), assurance: r.s.tauxAss,
    brut: Math.round(v.loyer * 12 / r.coutTotal * 1000) / 10, net: Math.round((y.revenus - y.charges) / r.coutTotal * 1000) / 10, anVide: Math.round(y.credit + charges) };
}
if (typeof module === "object" && module.exports) { module.exports = { calculer, DEPART, CRL }; return; }

const B = racine.BilanLocatif, $ = s => document.querySelector(s), esc = B.esc, TITRE = "Rentabilité d'un local professionnel";
let saisie = Object.assign({}, DEPART);
/* Champs : nom, libellé, unité ou aide */
const CHAMPS = { prix: ["Prix d'achat (€)", "Frais d'agence compris"], loyer: ["Loyer par mois (€)", "Hors charges et hors TVA"], travaux: ["Travaux (€)"], vacance: ["Mois sans locataire par an", "Souvent plus long que pour un logement"], taxeFonciere: ["Taxe foncière par an (€)"], charges: ["Autres charges par an (€)", "Celles que tu paies : assurance, copropriété"], gestion: ["Gestion (% du loyer)"],
  apport: ["Apport (€)"], duree: ["Durée du prêt (ans)"], taux: ["Taux du prêt (%)", "Vide : taux moyen du moment"], detention: ["Revente après (ans)"], revalo: ["Évolution du prix par an (%)", "0 : prix stable"] };
const PRINCIPAUX = ["prix", "loyer", "taxeFonciere", "charges", "apport"], AUTRES = ["vacance", "gestion", "travaux", "duree", "taux", "detention", "revalo"], ORDRE = PRINCIPAUX.concat(AUTRES);
const champ = k => `<div><label for="pr-${k}">${CHAMPS[k][0]}</label><input class="txt" id="pr-${k}" inputmode="decimal" maxlength="12" value="${saisie[k] === null ? "" : B.nf(2).format(saisie[k])}">${CHAMPS[k][1] ? `<small class="hint">${CHAMPS[k][1]}</small>` : ""}</div>`;
const coche = (k, t) => `<label class="tr-2 pr-c"><input type="checkbox" id="pr-${k}"${saisie[k] ? " checked" : ""}> <span>${t}</span></label>`;
function ouvrir(o) {
  if (o) saisie = Object.assign({}, DEPART, o);
  B.openModal(B.mHead(TITRE) + `<p class="hint" style="margin-top:0">Pour un local loué vide à une entreprise : bureau, commerce, atelier ou entrepôt. Ta simulation n'est pas modifiée.</p>
    <form data-pr-form class="tr-f">${PRINCIPAUX.map(champ).join("")}<div><label for="pr-tmi">Ta tranche d'impôt</label><select class="selbox" id="pr-tmi">${[0, 11, 30, 41, 45].map(t => `<option value="${t}"${saisie.tmi === t ? " selected" : ""}>${t} %</option>`).join("")}</select></div>
    ${coche("tfLocataire", "Le bail fait payer la taxe foncière au locataire")}
    <details class="tr-2"><summary>Affiner : vacance, travaux, prêt, revente</summary><div class="tr-f" style="margin-top:10px">${AUTRES.map(champ).join("")}${coche("reparations", "Les travaux sont de l'entretien ou de la réparation")}${coche("ancien", "Le bâtiment a plus de 15 ans")}</div></details>
    <div class="ctas tr-2"><button type="submit" class="btn primary">Calculer</button></div></form><p class="msg pr-msg" aria-live="polite"></p><div id="pr-res"></div>`, { large: true });
}
function lire() {
  for (const k of ORDRE) { const t = $("#pr-" + k).value.replace(/[\s\u202f\u00a0]/g, "").replace(",", "."); saisie[k] = t === "" ? (k === "taux" || k === "prix" || k === "loyer" ? null : 0) : /^-?\d+(\.\d+)?$/.test(t) ? +t : NaN; }
  for (const k of ["duree", "detention"]) saisie[k] = Math.round(saisie[k]);
  saisie.tmi = +$("#pr-tmi").value; for (const k of ["tfLocataire", "reparations", "ancien"]) saisie[k] = $("#pr-" + k).checked;
}
function afficher() {
  lire(); const m = $(".pr-msg"), z = $("#pr-res"), x = calculer(B.moteur, saisie); m.className = "msg pr-msg"; m.textContent = ""; z.innerHTML = "";
  if (x.erreur) { m.classList.add("err"); m.textContent = `À vérifier : ${CHAMPS[x.erreur][0].replace(/ \(.*/, "").toLowerCase()}.`; const c = $("#pr-" + x.erreur); if (c) { const d = c.closest("details"); if (d) d.open = true; c.focus(); } return; }
  const e = B.eur, sci = x.regimes[2], li = (a, b) => `<div class="r"><span>${a}</span><b>${b}</b></div>`;
  z.innerHTML = `<h3>Résultat</h3><div class="list">${li("Coût total, frais de notaire compris", e(x.coutTotal))}${li("Mensualité, assurance comprise", x.emprunt ? e(x.mensualite) : "Aucun prêt")}${li("Argent à sortir au départ", e(x.depart))}${li("Rendement brut", B.nf(1).format(x.brut) + " %")}${li("Rendement net de charges, avant impôt", B.nf(1).format(x.net) + " %")}${li("Une année entière sans locataire te coûterait", e(x.anVide))}</div>
    <h3>Selon la façon d'acheter</h3><div class="tbl-wrap"><table class="tbl pr-t"><thead><tr><th scope="col">Régime</th><th scope="col">Cash-flow par mois</th><th scope="col">Gain total</th><th scope="col">Impôt par an</th></tr></thead><tbody>${x.regimes.map(r => `<tr><td>${esc(r.nom)}</td>${r.possible ? `<td>${e(r.cashflow)}</td><td>${e(r.gain)}</td><td>${e(r.impot)}</td>` : `<td colspan="3">Pas possible : plus de 15 000 € de loyers par an</td>`}</tr>`).join("")}</tbody></table></div>
    <p class="hint">Cash-flow et impôt : moyenne sur ${B.plural(saisie.detention, "an")}. Un impôt négatif est une économie. Le gain total compte la revente, le crédit soldé et les impôts de sortie.</p>
    <p class="note">${saisie.taxeFonciere ? "" : "<b>Taxe foncière à 0 € : demande le montant au vendeur, le résultat est trop favorable sans elle.</b> "}Calculé avec : ${B.nf(1).format(saisie.vacance)} mois sans locataire par an, loyer stable, prix ${saisie.revalo ? `${saisie.revalo > 0 ? "en hausse" : "en baisse"} de ${B.nf(1).format(Math.abs(saisie.revalo))} % par an` : "stable"}, prêt sur ${saisie.duree} ans à ${B.nf(2).format(x.taux)} %${x.tauxEstime ? " (taux moyen, à vérifier)" : ""}, assurance ${B.nf(2).format(x.assurance)} %. ${saisie.travaux ? (saisie.reparations ? "Travaux déduits au régime réel. " : "Travaux non déduits : l'amélioration d'un local professionnel ne l'est pas, sauf amiante et accès des personnes handicapées. ") : ""}En SCI : comptable estimé à ${e(sci.comptable)} par an${sci.crl ? `, et contribution sur les revenus locatifs de ${e(sci.crl)} par an` : ""} ; le cash-flow reste dans la société. La TVA n'est pas calculée : si le vendeur ou toi l'appliquez, le prix, les frais et le crédit changent. À valider avec le notaire et un expert-comptable.</p>`;
  z.scrollIntoView({ block: "start", behavior: matchMedia("(prefers-reduced-motion:reduce)").matches ? "auto" : "smooth" });
}
document.addEventListener("click", ev => { const b = ev.target.closest && ev.target.closest("[data-pr-ouvrir]"); if (b) ouvrir(+b.dataset.prOuvrir ? { prix: +b.dataset.prOuvrir } : null); });
document.addEventListener("submit", ev => { if (ev.target.matches("[data-pr-form]")) { ev.preventDefault(); afficher(); } });
racine.BilanPro = { calculer };
})(typeof window === "undefined" ? {} : window);

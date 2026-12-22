/* Analyse d'un bien pour l'assistant : prépare une simulation à partir de l'annonce et du projet, puis appelle le moteur du simulateur.
   Aucun calcul financier n'est écrit ici, et un chiffre absent reste absent : le loyer vient de l'annonce ou de la personne. */
(function (racine) {
"use strict";
const ETAT = { none: "bon", light: "rafraichir", moderate: "renover", heavy: "lourd" }, r0 = v => Math.round(v), pc = v => Math.round(v * 1000) / 10;
const fr = v => v.toLocaleString("fr-FR", { maximumFractionDigits: 2 }), eur = v => fr(Math.round(v)) + " €";
/* M : moteur ; f : fiche du catalogue ; champs : lecture de l'annonce (depuisFiche) ; projet : { parcours, criteres } ; loyer : saisi par la personne, ou null */
function analyser(M, f, lue, projet, loyer) {
  const locatif = projet.parcours === "locatif", crit = k => { const x = projet.criteres[k]; return x && x.origine !== "deduit" ? x.valeur : null; }; // une déduction de l'IA attend sa confirmation
  const s = Object.assign(JSON.parse(JSON.stringify(M.NOUVELLE_SIM)), JSON.parse(JSON.stringify(lue.depart || {}))), c = {}, H = [], A = [];
  for (const k in lue.champs) c[k] = lue.champs[k].v;
  M.poserChamps(s, c);
  if (!("etat" in c) && f.travaux && ETAT[f.travaux]) s.etat = ETAT[f.travaux];
  const type = crit("type_location"), nue = type === "nue";
  if (crit("apport") !== null) s.apport = crit("apport");
  if (locatif) {
    if (nue) s.regime = "reelFoncier";
    if (crit("gestion") === "agence") s.gerance = { mode: "pct", v: 8 };
    if (loyer) s.loyer = loyer;
  } else Object.assign(s, { regime: "reelFoncier", loyer: null }); // sert seulement au coût d'achat et au prêt : ni loyer, ni mobilier, ni impôt
  const r = M.simuler(s), x = r.s, auto = k => r.auto.includes(k), manque = r.manque.filter(k => k !== "loyer" && k !== "nuitee");
  if (manque.length) return { chiffres: { prix: f.prix }, hypotheses: [], alertes: [], bloque: "Il manque la surface dans l'annonce : l'analyse n'est pas possible. Demandez-la au vendeur." };
  const C = { prix: f.prix, prix_m2: f.surface ? r0(f.prix / f.surface) : undefined, surface: f.surface || undefined, pieces: f.pieces || undefined, note: f.avis && f.avis.note !== null ? f.avis.note : undefined,
    frais_notaire: r0(r.notaire.total), agence: r.agence ? r0(r.agence) : undefined, travaux: r0(x.travaux), mobilier: locatif && x.mobilier ? r0(x.mobilier) : undefined, cout_total: r0(r.coutTotal),
    apport: r0(x.apport), emprunt: r0(r.emprunt), duree: x.duree, taux: x.taux, mensualite: r0(r.mensualite), cout_credit: r0(r.coutCredit) };
  H.push(`Prêt sur ${x.duree} ans à ${fr(x.taux)} %, assurance ${fr(x.tauxAss)} %${auto("taux") ? " (taux moyen du moment, à vérifier auprès d'une banque)" : ""}`);
  H.push(crit("apport") !== null ? `Apport de ${eur(x.apport)}, selon votre projet` : "Sans apport : ajoutez-le à votre projet pour un calcul plus juste");
  H.push(x.travaux ? (auto("travaux") ? `Travaux estimés à ${eur(x.travaux)} d'après l'état et le DPE annoncés, sans devis` : `Travaux de ${eur(x.travaux)}, lus dans l'annonce`) : !f.travaux && !("etat" in c) ? "Aucuns travaux comptés : l'état du bien n'est pas précisé dans l'annonce" : "Aucuns travaux comptés");
  if (locatif) {
    const copro = r.Y[0].det.copro, tf = r.Y[0].det.tf;
    C.charges_copro = r0(copro); C.taxe_fonciere = r0(tf);
    H.push(`Copropriété ${eur(copro)} par an (${"copro" in c ? "annonce" : "repère"}), taxe foncière ${eur(tf)} par an (${"tf" in c ? "annonce" : "repère"})`);
    H.push(`${nue ? "Location nue, régime réel" : "Location meublée, LMNP au régime réel"}, tranche d'impôt de ${x.tmi} %, ${crit("gestion") === "agence" ? "gestion par une agence (8 % des loyers)" : "gestion par vous-même"}`);
    if (type === "courte") A.push("Calculé en location à l'année : la courte durée se simule dans le simulateur, avec un prix par nuit.");
    if (f.type === "immeuble") A.push("Immeuble : calcul global, sans détail par lot. Indiquez le total des loyers.");
    const le = M.loyerEquilibreDe(s, r); if (le !== null) C.loyer_equilibre = le;
    if (s.loyer) {
      const an = r.Y[Math.min(r.H, x.anneeRef) - 1], sc = M.scenarios(s).map(z => z.r.Y[Math.min(z.r.H, x.anneeRef) - 1].cf / 12), pe = M.prixEquilibreDe(s, r);
      Object.assign(C, { loyer: s.loyer, cashflow: r0(an.cf / 12), cashflow_prudent: r0(sc[1]), cashflow_difficile: r0(sc[2]), rendement_brut: pc(r.k.brut), rendement_net: pc(r.k.net), prix_equilibre: pe && pe.prix || undefined });
      if (!loyer) H.push(`Loyer de ${eur(s.loyer)}, lu dans l'annonce : à vérifier`);
      const veutR = crit("rendement_min"), veutC = crit("cashflow_min");
      if (veutR !== null) A.push(C.rendement_brut >= veutR ? `Rendement brut de ${fr(C.rendement_brut)} %, au moins les ${fr(veutR)} % voulus` : `Rendement brut de ${fr(C.rendement_brut)} %, sous les ${fr(veutR)} % voulus`);
      if (veutC !== null) A.push(C.cashflow >= veutC ? `Reste mensuel de ${eur(C.cashflow)}, au moins les ${eur(veutC)} voulus` : `Reste mensuel de ${eur(C.cashflow)}, sous les ${eur(veutC)} voulus`);
    }
    const dpe = r.warnings.find(w => w.k === "dpe"), enc = r.warnings.find(w => w.k === "encadrement"); for (const w of [dpe, enc]) if (w) A.push(w.txt.replace("Prévois", "Prévoyez"));
  } else H.push("Taxe foncière, charges et assurance habitation non comprises");
  for (const k in C) if (C[k] === undefined) delete C[k];
  return { chiffres: C, hypotheses: H, alertes: A, bloque: "" };
}
if (typeof module === "object" && module.exports) module.exports = { analyser }; else racine.BilanAnalyse = { analyser };
})(typeof window === "undefined" ? {} : window);

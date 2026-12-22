/* Analyse d'un bien pour l'assistant : prépare une simulation à partir de l'annonce et du projet, puis appelle le moteur du simulateur.
   Aucun calcul financier n'est écrit ici, et un chiffre absent reste absent : le loyer vient de l'annonce ou de la personne. */
(function (racine) {
"use strict";
const ETAT = { none: "bon", light: "rafraichir", moderate: "renover", heavy: "lourd" }, r0 = v => Math.round(v), pc = v => Math.round(v * 1000) / 10;
const fr = v => v.toLocaleString("fr-FR", { maximumFractionDigits: 2 }), eur = v => fr(Math.round(v)) + " €";
const LOGEMENTS = ["appartement", "maison", "immeuble"], genre = f => f.categorie || f.type;
const sur = (p, k) => { const x = p.criteres[k]; return x && x.origine !== "deduit" ? x.valeur : null; }; // une déduction de l'IA attend sa confirmation
/* Projets où le bien est loué : seuls ceux-là ont un loyer, un cash-flow et un rendement */
const loue = p => p.parcours === "locatif" || (p.parcours === "patrimoine" && sur(p, "strategie") !== "occuper");
/* Le moteur est fait pour des logements : ailleurs, aucun coût ni rendement n'est calculé */
const calculable = (f, p) => LOGEMENTS.includes(genre(f)) && !["vente", "terrain", "pro"].includes(p.parcours);
const URBA = ["Consulter le plan local d'urbanisme", "https://www.geoportail-urbanisme.gouv.fr"], RISQUES = ["Consulter les risques à l'adresse", "https://www.georisques.gouv.fr"], VENTES = ["Voir les prix des ventes passées autour", "https://explore.data.gouv.fr/immobilier"], CADASTRE = ["Consulter le cadastre", "https://www.cadastre.gouv.fr"];
/* Ce qu'il faut vérifier et demander, selon le bien et le projet. Liste fixe, écrite à l'avance : rien n'est déduit de l'annonce. */
function verifications(f, projet) {
  const g = genre(f), p = projet.parcours, act = (sur(projet, "activite") || "") + " " + (sur(projet, "type_bien") || ""), V = [], D = [], L = [];
  if (g === "terrain") {
    V.push("Constructibilité et règles de la zone (hauteur, emprise au sol, recul), auprès de la mairie", "Servitudes, droit de passage et accès à la voie publique", "Eau, électricité, assainissement et télécom : présents, ou coût du raccordement", "Risques naturels, nature du sol et bornage");
    if (sur(projet, "projet_terrain") === "division") V.push("Possibilité de diviser : autorisation d'urbanisme et taille des lots");
    D.push("Certificat d'urbanisme opérationnel, qui dit si votre projet est réalisable", "État des risques", "Étude de sol, à fournir par le vendeur d'un terrain constructible en zone argileuse", "Plan de bornage et titre de propriété"); L.push(URBA, RISQUES, CADASTRE, VENTES);
  } else if (LOGEMENTS.includes(g)) {
    V.push("Prix des ventes récentes de biens semblables", "Toiture, façade, humidité, fenêtres, chauffage et électricité, pendant la visite");
    if (g !== "maison") V.push("Travaux votés ou prévus dans l'immeuble, et impayés de la copropriété");
    if (loue(projet)) V.push("Loyers réels des biens semblables du quartier", "Règles locales de location : encadrement, permis de louer, meublé de tourisme");
    if (g === "immeuble") V.push("Baux en cours, loyers payés et compteurs de chaque lot");
    if (p === "secondaire") V.push("Taxe d'habitation, due sur une résidence secondaire et parfois majorée par la commune", "Entretien, chauffage et sécurité pendant vos absences");
    if (p === "residence") V.push("Trajets réels aux heures de pointe, bruit et vis-à-vis à plusieurs moments de la journée");
    D.push("Dossier de diagnostics : DPE, électricité, gaz, amiante, plomb, termites et risques selon le bien", "Dernier avis de taxe foncière", "Factures des travaux et garanties encore valables");
    if (g === "maison") D.push("Audit énergétique si le DPE est E, F ou G", "Contrôle de l'assainissement s'il est individuel"); else D.push("Trois derniers procès-verbaux d'assemblée générale, charges et règlement de copropriété");
    L.push(VENTES, RISQUES, URBA);
  } else if (g === "parking") { V.push("Dimensions, accès et sécurité", "Charges de copropriété, taxe foncière et demande de location autour"); D.push("Règlement et charges de copropriété", "Dernier avis de taxe foncière"); L.push(VENTES); }
  else {
    V.push("Activité autorisée par le règlement de copropriété, le bail et le plan local d'urbanisme", "Accessibilité et sécurité incendie si vous recevez du public", "Charges, taxe foncière et travaux à votre charge", "TVA et frais d'achat, avec le notaire ou votre comptable");
    if (/restaurant|bar\b|caf[ée]|cuisine|traiteur|boulang/i.test(act)) V.push("Conduit d'extraction des fumées, possible et autorisé par la copropriété", "Licence, terrasse et horaires, auprès de la mairie");
    if (g === "local_activite" || /entrep[ôo]t|atelier|industri|logisti/i.test(act)) V.push("Hauteur utile, résistance du sol, quai et accès des camions", "Règles environnementales de votre activité (installations classées)");
    if (g === "bureau") V.push("Fibre, climatisation, cloisonnement et transports en commun");
    if (g === "local_commercial" || g === "fonds_de_commerce") V.push("Passage devant le local à plusieurs heures, et commerces voisins");
    D.push(g === "fonds_de_commerce" ? "Bail commercial, trois derniers bilans, liste du matériel et contrats de travail" : "Bail en cours s'il est occupé, et règlement de copropriété", "DPE, diagnostic amiante et état des risques", "Dernier avis de taxe foncière et trois ans de charges"); L.push(URBA, RISQUES, VENTES);
  }
  if (p === "vente") return { titre: "Pour préparer votre vente", points: ["Comparer votre bien aux ventes passées, et pas seulement aux annonces", "Réunir les diagnostics avant de publier l'annonce"], documents: D, liens: L };
  return { titre: "À vérifier avant de vous engager", points: V, documents: D, liens: L };
}
/* Les régimes comparés par le simulateur (comparerRegimes), avec de quoi expliquer les écarts. s : simulation avec un loyer */
function regimes(M, s) {
  const L = M.comparerRegimes(s), actuel = M.simuler(s).s, N = actuel.detention;
  return { actuel: actuel.regime, annees: N, sortieComptee: !!actuel.sciSortie, liste: L.map(o => {
    const x = M.simuler(Object.assign({}, s, { regime: o.regime })), Y = x.Y.slice(0, N), somme = f => Y.reduce((t, y) => t + f(y), 0), base = y => o.regime === "sciIs" ? (y.fisc.find(l => l[0] === "Résultat imposable") || [0, 0])[1] : y.baseIR;
    const r = { regime: o.regime, conditions: o.critique, cashflow: r0(o.cfMoyenMois), avant_impot: r0(somme(y => y.cfAvant) / N / 12), impot: r0(o.impotCumul), imposable: r0(somme(y => Math.max(0, base(y)))), comptable: r0(somme(y => y.det.comptable) / N), impot_revente: r0(o.impotPV), enrichissement: r0(o.enrichissement) };
    if (o.tri !== null) r.tri = pc(o.tri); if (x.rv.sortie) r.sortie = r0(x.rv.sortie.taxe);
    return r; }) };
}
/* La simulation réglée par la personne, pour l'assistant. Null tant qu'il y manque un chiffre clé, comme le loyer. */
function simulation(M, s) {
  const r = M.simuler(s), x = r.s; if (r.manque.length) return null;
  const an = r.Y[Math.min(r.H, x.anneeRef) - 1], courte = x.location === "courte", R = regimes(M, s), C = { prix: r0(x.prix), surface: x.surface || undefined, travaux: r0(x.travaux), cout_total: r0(r.coutTotal), apport: r0(x.apport), emprunt: r0(r.emprunt), duree: x.duree, taux: x.taux, mensualite: r0(r.mensualite),
    loyer: courte ? undefined : r0(x.loyer), cashflow: r0(an.cf / 12), cashflow_moyen: R.liste.find(o => o.regime === R.actuel).cashflow, rendement_brut: pc(r.k.brut), rendement_net: pc(r.k.net) };
  for (const k in C) if (C[k] === undefined) delete C[k];
  return { chiffres: C, regimes: R, hypotheses: [`Revente prévue après ${x.detention} ans, valeur du bien ${x.revalo < 0 ? "en baisse" : "en hausse"} de ${fr(Math.abs(x.revalo))} % par an`, x.tmiMode === "calcul" ? "Impôt calculé avec le barème et les revenus saisis" : `Tranche d'impôt de ${x.tmi} %`, `Le reste mensuel est celui de l'année ${an.y}`]
    .concat(courte ? "Location de courte durée" : [], r.auto.includes("loyer") ? "Loyer estimé par le simulateur, à vérifier" : []) };
}
/* M : moteur ; f : fiche du catalogue ; champs : lecture de l'annonce (depuisFiche) ; projet : { parcours, criteres } ; loyer : saisi par la personne, ou null */
function analyser(M, f, lue, projet, loyer) {
  const locatif = loue(projet), crit = k => sur(projet, k), g = genre(f);
  if (!calculable(f, projet)) {
    const C = { prix: f.prix, prix_m2: g === "terrain" ? (f.terrain ? Math.round(f.prix / f.terrain * 100) / 100 : undefined) : f.surface ? r0(f.prix / f.surface) : undefined, surface: g !== "terrain" && f.surface || undefined, terrain: g === "terrain" && f.terrain || undefined, note: f.avis && f.avis.note !== null ? f.avis.note : undefined };
    for (const k in C) if (C[k] === undefined) delete C[k];
    return { chiffres: C, hypotheses: projet.parcours === "vente" ? ["Prix demandé dans l'annonce : le prix de vente réel peut être différent"] : ["Prix de l'annonce seulement : frais de notaire, travaux, raccordements et fiscalité ne sont pas calculés pour ce type de bien"], alertes: [], bloque: "", sansCalcul: true };
  }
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
    if (projet.parcours === "patrimoine") A.push("Aucune plus-value n'est comptée : la valeur future d'un bien ne peut pas être garantie");
  } else H.push("Taxe foncière, charges et assurance habitation non comprises");
  for (const k in C) if (C[k] === undefined) delete C[k];
  return { chiffres: C, hypotheses: H, alertes: A, bloque: "", sim: locatif && s.loyer ? s : undefined };
}
if (typeof module === "object" && module.exports) module.exports = { analyser, regimes, simulation, verifications, loue, calculable }; else racine.BilanAnalyse = { analyser, regimes, simulation, verifications, loue, calculable };
})(typeof window === "undefined" ? {} : window);

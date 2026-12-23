// deno-lint-ignore-file
// Copie exacte du moteur de calcul d'index.html, faite par tests/copier-moteur.js. Ne rien modifier ici.
/*CORE-START*/
// Moteur de calcul : pur, sans DOM (exécuté tel quel par les tests dans Node).
// Règles 2026 : barème IR (loi n° 2026-103), CSG à 10,6 % sur les revenus du patrimoine (LFSS 2026),
// revenus fonciers et plus-values immobilières maintenus à 17,2 %, micro-BIC 50 % (83 600 €),
// meublé de tourisme non classé 30 % (15 000 €), réintégration des amortissements LMNP à la revente.
const RULES = {
  annee: 2026,
  psBIC: 0.186, psFoncier: 0.172, psPV: 0.172, irPV: 0.19, pfu: 0.314,
  microBIC: { abatt: 0.5, plafond: 83600, min: 305 },
  microBICnc: { abatt: 0.3, plafond: 15000, min: 305 },
  microFoncier: { abatt: 0.3, plafond: 15000 },
  deficitGlobal: 10700, deficitGlobalReno: 21400, deficitAns: 10,
  forfaitGestion: 20,
  is: { reduit: 0.15, seuil: 42500, normal: 0.25 },
  bareme: [[11600, 0], [29579, 0.11], [84577, 0.30], [181917, 0.41], [Infinity, 0.45]],
  qfPlafond: 1807, decote: { seul: [897, 1982], couple: [1483, 3277], taux: 0.4525 },
  dmto: { "5": 6.3185, "4.5": 5.80665, neuf: 0.715 },
  emoluments: [[6500, 0.0387], [17000, 0.01596], [60000, 0.01064], [Infinity, 0.00799]],
  csi: 0.001, csiMin: 15, tva: 0.2,
  forfaitFraisAcq: 0.075, forfaitTravaux: 0.15,
  jeanbrun: { neuf: { intermediaire: 3.5, social: 4.5, tresSocial: 5.5 }, ancien: { intermediaire: 3, social: 3.5, tresSocial: 4 },
    plafond: { intermediaire: 8000, social: 10000, tresSocial: 12000 }, base: 0.8, engagement: 9 },
  denormandie: { plafond: 300000, m2: 5500, taux: { 6: [0.02, 0.02, 0.02, 0.02, 0.02, 0.02], 9: Array(9).fill(0.02), 12: [...Array(9).fill(0.02), 0.01, 0.01, 0.01] } },
  locAvantages: { loc1: 0.15, loc2: 0.35, loc3: 0.65, loc1i: 0.20, loc2i: 0.40, duree: 6 },
  niches: 10000,
  forfaitRapide: 0.25
};

const REGIMES = {
  microbic:     { label: "LMNP micro-BIC", court: "Micro-BIC", meuble: true },
  lmnpReel:     { label: "LMNP au régime réel", court: "LMNP réel", meuble: true },
  microFoncier: { label: "Location nue, micro-foncier", court: "Micro-foncier", meuble: false },
  reelFoncier:  { label: "Location nue, régime réel", court: "Réel foncier", meuble: false },
  jeanbrun:     { label: "Dispositif Jeanbrun (bailleur privé)", court: "Jeanbrun", meuble: false },
  sciIs:        { label: "SCI à l'IS", court: "SCI à l'IS", meuble: null }
};

const DEFISC = {
  aucune: { label: "Aucune" },
  loc1: { label: "Loc'Avantages 1 (loyer −15 %)" }, loc2: { label: "Loc'Avantages 2 (loyer −30 %)" },
  loc1i: { label: "Loc'Avantages 1 avec intermédiation" }, loc2i: { label: "Loc'Avantages 2 avec intermédiation" },
  loc3: { label: "Loc'Avantages 3 (intermédiation)" },
  denormandie6: { label: "Denormandie 6 ans" }, denormandie9: { label: "Denormandie 9 ans" }, denormandie12: { label: "Denormandie 12 ans" }
};

const DEFAULT_SIM = {
  name: "Exemple · appartement 50 m²", mode: "complet",
  // Investissement
  prix: 100000, variationPrix: 0, notaireMode: "auto", notaireType: "ancien", dmto: "5", debours: 1000, notaireFixe: 0,
  agenceMode: "fixe", agence: 0, travaux: 0, travauxMois: 0, mobilier: 0, plans: 0,
  // Financement
  pret: true, apport: 0, duree: 20, taux: 3.3, tauxAss: 0.3, courtage: 0, dossier: 0, cautionMode: "fixe", caution: 0,
  typePret: "constantes", differe: "aucun", differeMois: 0,
  inclus: { travaux: true, mobilier: true, notaire: true, plans: true, agence: true },
  // Exploitation
  location: "annee", loyer: 800, chargesLoc: 50, occupation: 100, evolLoyer: 0,
  nuitee: 75, occupationCD: 60, commission: 15, conciergerie: 20, courantes: 150, tourisme: "classe",
  // Charges
  copro: { mode: "an", v: 0 }, tf: { mode: "an", v: 0 }, gli: { mode: "pct", v: 0 }, gerance: { mode: "pct", v: 0 },
  comptable: { mode: "an", v: 0 }, pno: { mode: "mois", v: 0 }, autres: { mode: "an", v: 0 }, cfe: 0, evolCharges: 0,
  // Fiscalité
  regime: "microbic", defisc: "aucune", tmiMode: "fixe", tmi: 30, revenusFoyer: 30000, parts: 1,
  terrain: 15, dureeBati: 30, dureeMobilier: 7, dureeTravaux: 15, fraisAcq: "amortis", residenceServices: false,
  travauxDeductibles: true, renoEnergetique: false, jbType: "neuf", jbNiveau: "intermediaire", sciSortie: true,
  // Revente
  reventeMode: "auto", reventeFixe: 0, detention: 10, revalo: 3, valeurTravauxMode: "nondefini", valeurTravaux: 0,
  fraisRevente: 0, ira: false, pvFrais: "auto", pvTravaux: "auto", actualisation: 1,
  // Le bien
  ville: "", dept: "", adresse: "", typeBien: "appartement", etat: "bon", dpe: "", surface: 50, note: "",
  // D'où vient le loyer retenu (annonces comparables, attestation d'agence) : repris dans le dossier pour la banque
  justifLoyer: "",
  // Le quartier et la demande locative (transports, employeurs, étudiants, ventes récentes) : repris dans le dossier pour la banque
  marche: "",
  // Profil emprunteur choisi (identifiant ; le profil lui-même est enregistré à part)
  profil: "",
  // Affichage
  anneeRef: 2
};

// Champs qu'on peut laisser vides : le moteur utilise alors un repère standard (sauf surface, prix et loyer, à chercher soi-même)
const NULLABLES = ["surface", "prix", "agence", "travaux", "travauxMois", "mobilier", "plans", "apport", "duree", "taux", "tauxAss", "courtage", "dossier", "caution", "differeMois",
  "loyer", "chargesLoc", "occupation", "evolLoyer", "nuitee", "occupationCD", "commission", "conciergerie", "courantes", "cfe", "evolCharges",
  "terrain", "dureeBati", "dureeMobilier", "dureeTravaux", "revenusFoyer", "parts", "detention", "revalo", "valeurTravaux", "fraisRevente", "actualisation"];
const CHARGES = ["copro", "tf", "gli", "gerance", "comptable", "pno", "autres"];
const _vide = v => v === null || v === "" || (typeof v === "number" && Number.isNaN(v));
// Nouvelle simulation : rien n'est pré-rempli
const NOUVELLE_SIM = (() => {
  const s = JSON.parse(JSON.stringify(DEFAULT_SIM));
  s.name = "Nouvelle simulation";
  for (const k of NULLABLES) s[k] = null;
  for (const k of CHARGES) s[k] = { mode: DEFAULT_SIM[k].mode, v: null };
  return s;
})();

const _n = (x, d = 0) => { const v = typeof x === "string" ? parseFloat(x.replace(/[\s  ]/g, "").replace(",", ".")) : +x; return Number.isFinite(v) ? v : d; };
const _pos = (x, d = 0) => Math.max(0, _n(x, d));
const _clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const _charge = (c, d) => ({ mode: ["an", "mois", "trim", "pct"].includes(c && c.mode) ? c.mode : d.mode, v: _pos(c && c.v, d.v) });

// Remet un état saisi (éventuellement incomplet ou ancien) dans un format sûr
function normaliser(s0) {
  const d = DEFAULT_SIM, s = Object.assign({}, d, s0 || {});
  // Un champ explicitement vidé reste vide (null) : il sera estimé dans simuler()
  const nuls = s0 ? NULLABLES.filter(k => k in s0 && _vide(s0[k])) : [];
  const nulsCh = s0 ? CHARGES.filter(k => s0[k] && typeof s0[k] === "object" && _vide(s0[k].v)) : [];
  for (const k of ["prix", "debours", "notaireFixe", "agence", "travaux", "mobilier", "plans", "apport", "courtage", "dossier", "caution",
    "loyer", "chargesLoc", "nuitee", "courantes", "cfe", "revenusFoyer", "reventeFixe", "valeurTravaux", "surface"]) s[k] = _pos(s[k], d[k]);
  s.variationPrix = _clamp(_n(s.variationPrix, 0), -50, 50); // négociation (négatif) ou surcote, en % du prix affiché
  s.travauxMois = Math.round(_clamp(_n(s.travauxMois, 0), 0, 60));
  s.duree = Math.round(_clamp(_n(s.duree, 20), 1, 35));
  s.taux = _clamp(_n(s.taux, 3.3), 0, 20); s.tauxAss = _clamp(_n(s.tauxAss, 0.3), 0, 5);
  s.differeMois = Math.round(_clamp(_n(s.differeMois, 0), 0, 36));
  s.occupation = _clamp(_n(s.occupation, 100), 0, 100); s.occupationCD = _clamp(_n(s.occupationCD, 60), 0, 100);
  s.commission = _clamp(_n(s.commission, 15), 0, 100); s.conciergerie = _clamp(_n(s.conciergerie, 20), 0, 100);
  s.evolLoyer = _clamp(_n(s.evolLoyer, 0), -10, 15); s.evolCharges = _clamp(_n(s.evolCharges, 0), -10, 15);
  s.tmi = [0, 11, 30, 41, 45].includes(+s.tmi) ? +s.tmi : 30; s.parts = _clamp(_n(s.parts, 1), 1, 10);
  s.terrain = _clamp(_n(s.terrain, 15), 0, 90); s.dureeBati = _clamp(_n(s.dureeBati, 30), 10, 60);
  s.dureeMobilier = _clamp(_n(s.dureeMobilier, 7), 2, 20); s.dureeTravaux = _clamp(_n(s.dureeTravaux, 15), 5, 40);
  s.detention = Math.round(_clamp(_n(s.detention, 10), 1, 40)); s.revalo = _clamp(_n(s.revalo, 3), -10, 15);
  s.fraisRevente = _clamp(_n(s.fraisRevente, 0), 0, 20); s.actualisation = _clamp(_n(s.actualisation, 1), -5, 30);
  s.anneeRef = Math.round(_clamp(_n(s.anneeRef, 2), 1, 40));
  for (const k of ["copro", "tf", "gli", "gerance", "comptable", "pno", "autres"]) s[k] = _charge(s[k], d[k]);
  s.inclus = Object.assign({}, d.inclus, s.inclus || {});
  if (!REGIMES[s.regime]) s.regime = d.regime;
  if (!DEFISC[s.defisc]) s.defisc = "aucune";
  if (s.location === "courte" && REGIMES[s.regime].meuble === false) s.regime = "microbic";
  if (REGIMES[s.regime].meuble !== false && s.defisc !== "aucune") s.defisc = "aucune";
  if (s.regime === "jeanbrun") s.defisc = "aucune";
  if (s.notaireMode === "auto") s.jbType = s.notaireType === "neuf" ? "neuf" : "ancien"; // neuf ou ancien : déduit des frais de notaire
  for (const k of ["pret", "ira", "residenceServices", "travauxDeductibles", "renoEnergetique", "sciSortie"]) s[k] = !!s[k];
  s.mode = s.mode === "rapide" ? "rapide" : "complet";
  if (s.mode === "rapide") s.location = "annee";
  // Le bien
  for (const k of ["ville", "adresse", "note", "name"]) s[k] = typeof s[k] === "string" ? s[k] : String(s[k] == null ? "" : s[k]);
  s.ville = s.ville.slice(0, 120); s.adresse = s.adresse.slice(0, 200);
  s.typeBien = s.typeBien === "maison" ? "maison" : "appartement";
  s.etat = ["bon", "rafraichir", "renover", "lourd"].includes(s.etat) ? s.etat : "bon";
  s.dpe = ["A", "B", "C", "D", "E", "F", "G"].includes(s.dpe) ? s.dpe : "";
  s.profil = typeof s.profil === "string" ? s.profil.slice(0, 40) : "";
  s.justifLoyer = typeof s.justifLoyer === "string" ? s.justifLoyer.slice(0, 400) : "";
  s.marche = typeof s.marche === "string" ? s.marche.slice(0, 600) : "";
  s.dept = typeof s.dept === "string" && /^(\d{2}|2[AB]|97\d)$/.test(s.dept) ? s.dept : "";
  for (const k of nuls) s[k] = null;
  for (const k of nulsCh) s[k] = { mode: s[k].mode, v: null };
  return s;
}

/* ---------- Le lieu et les estimations ---------- */
// Pas de base de prix ni de loyers par ville : ces chiffres vieillissent vite. Le prix, le loyer et la surface viennent de toi
// (annonce, annonces de location du quartier) ; les autres champs vides reçoivent des repères tirés de règles stables.
const normNom = t => String(t || "").toLowerCase().replace(/œ/g, "oe").replace(/æ/g, "ae").normalize("NFD").replace(/[̀-ͯ]/g, "")
  .replace(/\(.*?\)/g, " ").replace(/['’`\-]/g, " ").replace(/\bst\b/g, "saint").replace(/\bste\b/g, "sainte").replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
// Communes où les loyers sont encadrés en 2026 (liste PAP, 26 février 2026) : une règle légale, qui change rarement
const ENCADREMENT = [["Paris", "75"], ["Lille", "59"], ["Hellemmes", "59"], ["Lomme", "59"], ["Lyon", "69"], ["Villeurbanne", "69"], ["Montpellier", "34"], ["Bordeaux", "33"],
  ["Aubervilliers", "93"], ["Épinay-sur-Seine", "93"], ["Pierrefitte-sur-Seine", "93"], ["Saint-Denis", "93"], ["Villetaneuse", "93"], ["Stains", "93"],
  ["L'Île-Saint-Denis", "93"], ["La Courneuve", "93"], ["Saint-Ouen-sur-Seine", "93"], ["Bagnolet", "93"], ["Bobigny", "93"], ["Bondy", "93"],
  ["Le Pré-Saint-Gervais", "93"], ["Les Lilas", "93"], ["Montreuil", "93"], ["Noisy-le-Sec", "93"], ["Pantin", "93"], ["Romainville", "93"],
  ["Bayonne", "64"], ["Biarritz", "64"], ["Anglet", "64"], ["Saint-Jean-de-Luz", "64"], ["Hendaye", "64"], ["Urrugne", "64"],
  ["Grenoble", "38"], ["Fontaine", "38"], ["Échirolles", "38"]];
const ENC_DEPS = new Map();
for (const [n, c] of ENCADREMENT) { const k = normNom(n); ENC_DEPS.set(k, (ENC_DEPS.get(k) || []).concat(c)); }
const NOMS_AMBIGUS = new Set(["saint denis", "fontaine", "montreuil"]); // homonymes ailleurs en France : il faut le code postal
function depDeCP(cp) { if (cp.startsWith("97")) return cp.slice(0, 3); if (cp.startsWith("20")) return +cp.slice(0, 3) < 202 ? "2A" : "2B"; return cp.slice(0, 2); }

// Où est le bien ? Le département se lit dans « Reims (51) » ou dans un code postal (ville ou adresse)
function lieu(s) {
  const brut = String(s.ville || ""), adr = String(s.adresse || "");
  let dep = null;
  const md = brut.match(/\((\d{2,3}|2[abAB])\)/); if (md) dep = md[1].toUpperCase();
  const cp = (brut + " " + adr).match(/\b(\d{5})\b/); if (!dep && cp) dep = depDeCP(cp[1]);
  if (!dep && /^(\d{2}|2[AB]|97\d)$/.test(s.dept || "")) dep = s.dept;
  let nom = normNom(brut.replace(/\b\d{5}\b/g, " ")).replace(/\b\d{1,2} ?(e|er|eme|arrondissement)?\b/g, " ").replace(/\b(cedex|arrondissement)\b/g, " ").replace(/\s+/g, " ").trim();
  if (!nom) { const ma = adr.match(/\b\d{5}\b\s*([^,;]+)/); if (ma) nom = normNom(ma[1]).replace(/\b(cedex|\d+)\b/g, " ").replace(/\s+/g, " ").trim(); }
  const deps = ENC_DEPS.get(nom) || [];
  if (!dep && deps.length === 1 && !NOMS_AMBIGUS.has(nom)) dep = deps[0]; // « Paris 11e » sans code postal : c'est bien Paris
  const encadrement = dep ? deps.includes(dep) : deps.length === 1 && !NOMS_AMBIGUS.has(nom);
  // Charges de copropriété plus élevées à Paris, en Île-de-France et sur la Côte d'Azur
  const zone = !dep ? 1 : dep === "75" ? 1.4 : ["92", "93", "94"].includes(dep) ? 1.3 : ["77", "78", "91", "95"].includes(dep) ? 1.15 : dep === "06" ? 1.2 : 1;
  return { dep, nom: brut.trim(), encadrement, dom: !!dep && dep.startsWith("97"), zone };
}
const TRAVAUX_M2 = { rafraichir: 250, renover: 800, lourd: 1400, energie: 350 };
// Taux de crédit (octobre 2026) : meilleurs taux Pretto, moyennes CAFPI et Crédit Logement, taux barème avant négociation
const TAUX_MAJ = "octobre 2026";
const TAUX_MARCHE = [[10, 3.0, 3.15, 3.4], [15, 3.15, 3.25, 3.5], [20, 3.25, 3.4, 3.7], [25, 3.35, 3.5, 3.85], [30, 3.5, 3.65, 4.0]];
function tauxMarche(duree) {
  const t = TAUX_MARCHE; if (duree <= t[0][0]) return t[0].slice(1); if (duree >= t[t.length - 1][0]) return t[t.length - 1].slice(1);
  for (let i = 1; i < t.length; i++) if (duree <= t[i][0]) { const f = (duree - t[i - 1][0]) / (t[i][0] - t[i - 1][0]); return [1, 2, 3].map(j => Math.round((t[i - 1][j] + f * (t[i][j] - t[i - 1][j])) * 100) / 100); }
}
const _arr = (v, pas) => Math.round(v / pas) * pas;
const _e = v => Math.round(v).toLocaleString("fr-FR") + " €";
// Les chiffres à chercher soi-même : surface et prix (annonce), loyer ou prix par nuit (annonces de location du quartier)
const requis = s => ["surface", "prix", s.location === "courte" ? "nuitee" : "loyer"];
// Tant qu'ils manquent, le calcul tourne sur des valeurs de secours jamais affichées (deux jeux, pour repérer ce qui en dépend)
const SECOURS = [{ surface: [45, 90], prix: 150000, loyer: 600, nuitee: 80 }, { surface: [70, 120], prix: 260000, loyer: 950, nuitee: 120 }];

// Complète les champs vides avec des repères ; renvoie aussi, pour chaque champ, la fourchette basse / courante / haute
function estimer(s, variante = 0) {
  const x = Object.assign({}, s), est = {}, auto = [], manque = [];
  const L = lieu(s), maison = s.typeBien === "maison";
  const etat = s.notaireType === "neuf" ? "neuf" : s.etat;
  const meuble = s.location === "courte" || REGIMES[s.regime].meuble === true;
  const passoire = s.dpe === "F" || s.dpe === "G";
  const fill = (k, v) => { if (x[k] == null) { x[k] = v; auto.push(k); } };
  const tiers = (vals, labels) => vals.map((v, i) => [labels[i], v]);

  // Le bien : surface, prix et loyer viennent de toi
  const sec = SECOURS[variante];
  for (const k of requis(s)) if (x[k] == null) { manque.push(k); x[k] = k === "surface" ? sec.surface[maison ? 1 : 0] : sec[k]; }
  if (x.loyer == null) x.loyer = 0;
  if (x.nuitee == null) x.nuitee = 0;
  // Prix retenu = prix affiché ± variation (négociation) : c'est lui qui sert aux frais de notaire, au crédit et à la revente
  x.prixAffiche = x.prix; x.prix = Math.round(x.prix * (1 + (x.variationPrix || 0) / 100));
  est.variationPrix = { v: 0, t: tiers([-10, -5, 0], ["Belle négociation", "Négociation courante", "Prix affiché"]),
    info: x.variationPrix ? `${_e(x.prixAffiche)} affichés, ${String(x.variationPrix).replace(".", ",")} % : tu paies ${_e(x.prix)}. Les frais de notaire et le crédit suivent le prix retenu.` : "Écart entre le prix affiché et le prix que tu paies vraiment. Une négociation de quelques % est courante, davantage si le bien est en vente depuis longtemps ou a des défauts (DPE, travaux, litige en copropriété)." };
  const S = Math.max(9, x.surface);

  // Investissement
  const ag = s.agenceMode === "pct" ? [0, 4, 6] : [0, _arr(0.04 * x.prix, 100), _arr(0.06 * x.prix, 100)];
  est.agence = { v: 0, t: tiers(ag, ["Inclus dans le prix", "Courant (4 %)", "Élevé (6 %)"]), info: "Seulement si l'annonce précise « honoraires à la charge de l'acquéreur »." };
  fill("agence", 0);
  const travEst = etat === "neuf" ? 0 : TRAVAUX_M2[etat] ? _arr(TRAVAUX_M2[etat] * S, 500) : passoire ? _arr(TRAVAUX_M2.energie * S, 500) : 0;
  est.travaux = { v: travEst, t: tiers(["rafraichir", "renover", "lourd"].map(k => _arr(TRAVAUX_M2[k] * S, 500)), ["Rafraîchir", "Rénover", "Rénovation lourde"]),
    info: `Environ 250 €/m² pour rafraîchir, 800 €/m² pour rénover, 1 400 €/m² en rénovation lourde${passoire ? ", 350 €/m² pour une rénovation énergétique" : ""}.` };
  fill("travaux", travEst);
  const travM = x.travaux > 0 ? (etat === "lourd" ? 6 : etat === "renover" ? 3 : x.travaux / S >= 600 ? 3 : 1) : 0;
  est.travauxMois = { v: travM, t: null, info: "D'après l'état du bien et le montant des travaux." };
  fill("travauxMois", travM);
  const mobEst = meuble ? _arr(Math.max(3500, 110 * S) * (s.location === "courte" ? 1.3 : 1), 100) : 0;
  est.mobilier = { v: mobEst, t: meuble ? tiers([_arr(Math.max(2500, 60 * S), 100), mobEst, _arr(Math.max(5000, 180 * S), 100)], ["Essentiel", "Confort", "Haut de gamme"]) : null,
    info: meuble ? `Pour ${Math.round(S)} m² : environ 60 €/m² pour l'essentiel, 110 €/m² pour un meublé confortable${s.location === "courte" ? " (+30 % en courte durée)" : ""}, 180 €/m² en haut de gamme. Le logement doit contenir la liste d'équipements obligatoires : literie, plaques, frigo, vaisselle, rangements…` : "Location nue : pas de mobilier à prévoir." };
  fill("mobilier", mobEst);
  fill("plans", 0); est.plans = { v: 0, t: null };

  // Financement
  const not = fraisNotaire(x).total, agence = s.agenceMode === "pct" ? x.prix * x.agence / 100 : x.agence;
  const inc = s.inclus || {};
  const finance = x.prix + (inc.notaire ? not : 0) + (inc.agence ? agence : 0) + (inc.travaux ? x.travaux : 0) + (inc.mobilier ? x.mobilier : 0) + (inc.plans ? x.plans : 0);
  const cout = x.prix + not + agence + x.travaux + x.mobilier + x.plans;
  fill("duree", 20); est.duree = { v: 20, t: tiers([15, 20, 25], ["Court", "Courant", "Long"]), info: "Le plus souvent 20 à 25 ans pour un investissement locatif." };
  const tm = tauxMarche(x.duree);
  est.taux = { v: tm[1], t: tiers(tm, ["Excellent dossier", "Moyenne", "Barème banque"]), info: `Taux pour ${x.duree} ans relevés en ${TAUX_MAJ} : meilleurs taux, moyenne, taux affiché avant négociation. Ils bougent chaque mois : vérifie le taux du jour auprès de ta banque ou d'un courtier.`, date: TAUX_MAJ };
  fill("taux", tm[1]);
  est.tauxAss = { v: 0.25, t: tiers([0.1, 0.25, 0.4], ["Délégation, moins de 40 ans", "Moyenne", "Contrat de la banque"]), info: "En % du capital emprunté par an." };
  fill("tauxAss", 0.25);
  est.dossier = { v: 750, t: tiers([0, 750, 1500], ["Négociés", "Courants", "Élevés"]), info: "Facturés par la banque pour monter le prêt : souvent 500 à 1 000 €, parfois négociés jusqu'à zéro (un courtier y aide)." }; fill("dossier", 750);
  const fraisPerso = _arr(not + agence + 750, 500), p20 = _arr(0.2 * x.prix, 1000), pcF = x.prix > 0 ? Math.round(fraisPerso / x.prix * 100) : 0;
  est.apport = { v: 0, t: [["Sans apport", 0], [`Les frais (${pcF} % du prix)`, fraisPerso], ["20 % du prix", p20]].sort((u, w) => u[1] - w[1]),
    info: `Calculé sur ton prix de ${_e(x.prix)} : les frais (notaire, agence, frais de dossier) font ${_e(fraisPerso)}, soit ${pcF} % du prix ; 20 % du prix font ${_e(p20)}. Les banques demandent souvent un apport qui couvre au moins les frais.` };
  fill("apport", 0);
  const emp = Math.max(0, finance - x.apport);
  est.tauxAss.info = `Calculée sur le capital emprunté au départ (${_e(emp)}) : ${String(x.tauxAss).replace(".", ",")} % par an, soit ${_e(emp * x.tauxAss / 1200)} par mois, fixe sur toute la durée du prêt. Un contrat pris hors de la banque (délégation) est souvent moins cher.`;
  const pct1 = _arr(0.01 * emp, 100);
  est.courtage = { v: 0, info: "Seulement si tu passes par un courtier : souvent un forfait de 1 000 à 2 000 €, ou 1 % du prêt.", t: pct1 < 1500 ? tiers([0, pct1, 1500], ["Sans courtier", "1 % du prêt", "Forfait"]) : tiers([0, 1500, pct1], ["Sans courtier", "Forfait", "1 % du prêt"]) }; fill("courtage", 0);
  const cau = s.cautionMode === "pct" ? [0.8, 1.2, 2] : [_arr(0.008 * emp, 50), _arr(0.012 * emp, 50), _arr(0.02 * emp, 50)];
  est.caution = { v: cau[1], t: tiers(cau, ["Caution, bon dossier", "Caution courante", "Hypothèque"]),
    info: `Calculée sur le montant emprunté : ${_e(emp)}. Caution d'un organisme (type Crédit Logement) : environ 0,8 à 1,2 % du prêt, dont une partie est restituée à la fin ; hypothèque : environ 2 %.` };
  fill("caution", cau[1]);
  const difM = x.travauxMois > 0 ? x.travauxMois : 6;
  est.differeMois = { v: difM, t: null, info: "Par défaut, la durée des travaux, sinon 6 mois." }; fill("differeMois", difM);

  // Charges de copropriété (utiles aussi pour les charges refacturées)
  const coproM2 = maison ? [0, 0, 0] : [15, 25, 40].map(v => v * L.zone);
  const coproAn = c => Math.round(c * S / 10) * 10;
  let coproEff; // charges de copropriété annuelles retenues
  const ch = k => x[k] && x[k].v != null ? x[k] : null;
  // Exploitation
  const chCopro = ch("copro");
  if (chCopro) coproEff = chCopro.mode === "an" ? chCopro.v : chCopro.mode === "mois" ? chCopro.v * 12 : chCopro.mode === "trim" ? chCopro.v * 4 : null;
  if (coproEff == null) coproEff = x.chargesLoc != null && !maison ? x.chargesLoc * 12 / 0.5 : coproAn(coproM2[1]);
  const clEst = maison ? 0 : _arr(coproEff * 0.5 / 12, 5);
  est.chargesLoc = { v: clEst, t: maison ? null : tiers([_arr(coproEff * 0.35 / 12, 5), clEst, _arr(coproEff * 0.65 / 12, 5)], ["Peu de services", "Courantes", "Chauffage collectif"]),
    info: maison ? "Maison : en général seule la taxe d'ordures ménagères est refacturée." : "Part des charges de copropriété refacturée au locataire : environ la moitié, davantage avec chauffage collectif ou ascenseur." };
  fill("chargesLoc", clEst);
  est.occupation = { v: 96, t: tiers([92, 96, 100], ["1 mois vide par an", "Courant", "Toujours loué"]), info: "96 % : environ deux semaines sans locataire par an, le temps de relouer entre deux baux." }; fill("occupation", 96);
  const evL = passoire ? 0 : 1;
  est.evolLoyer = { v: evL, t: tiers([0, 1, 2], ["Gelé", "IRL modéré", "IRL soutenu"]), info: passoire ? "Logement classé F ou G : le loyer ne peut plus être augmenté." : "Révision annuelle selon l'indice de référence des loyers." };
  fill("evolLoyer", evL);
  est.occupationCD = { v: 60, t: tiers([45, 60, 75], ["Basse", "Courante", "Très demandé"]), info: "Part des nuits louées sur l'année : 60 % est courant, davantage dans une zone très touristique." }; fill("occupationCD", 60);
  est.commission = { v: 15, t: null, info: "Commission des plateformes (Airbnb, Booking) côté hôte : environ 15 % du chiffre d'affaires." }; fill("commission", 15);
  est.conciergerie = { v: 20, t: tiers([0, 20, 25], ["Toi-même", "Conciergerie", "Premium"]), info: "Ménage, accueil et linge confiés à une conciergerie : 20 à 25 % du chiffre d'affaires. 0 % si tu t'en occupes." }; fill("conciergerie", 20);
  const cour = [2, 3, 4].map(v => _arr(v * S, 10));
  est.courantes = { v: cour[1], t: tiers(cour, ["Économe", "Courant", "Confort"]), info: "Énergie, internet, abonnements, consommables." }; fill("courantes", cour[1]);

  // Revenus de l'année 1 (pour les charges exprimées en % des revenus)
  const revAn = s.location === "courte" ? x.nuitee * 365 * x.occupationCD / 100 : (x.loyer + (s.mode === "rapide" ? 0 : x.chargesLoc)) * 12 * x.occupation / 100;
  const enMode = (k, an, pas) => { const mo = s[k].mode; return mo === "an" ? _arr(an, pas || 10) : mo === "mois" ? Math.round(an / 12) : mo === "trim" ? Math.round(an / 4) : (revAn > 0 ? Math.round(an / revAn * 10000) / 100 : 0); };
  const charge = (k, ans, labels, info, pas) => {
    const v = enMode(k, ans[1], pas);
    est[k] = { v, t: labels ? tiers(ans.map(a => enMode(k, a, pas)), labels) : null, info };
    if (x[k].v == null) { x[k] = { mode: s[k].mode, v }; auto.push(k); }
  };
  charge("copro", maison ? [0, 0, 0] : coproM2.map(coproAn), maison ? null : ["Petite copropriété", "Courante", "Ascenseur, gardien"],
    maison ? "Maison individuelle : pas de copropriété." : `Calculé pour ${Math.round(S)} m² : ${Math.round(coproM2[0])} €/m² par an sans services, ${Math.round(coproM2[1])} €/m² en moyenne, ${Math.round(coproM2[2])} €/m² avec chauffage collectif, ascenseur ou gardien${L.zone > 1 ? " (majorés ici : Paris, Île-de-France ou Côte d'Azur)" : ""}. Le vrai montant figure obligatoirement sur l'annonce.`);
  charge("tf", [15, 20, 26].map(v => v * S), ["Basse", "Moyenne", "Haute"], "Le vrai montant est sur l'annonce ou l'avis de taxe foncière du vendeur : demande-le. À défaut, compte 15 à 26 €/m² par an (moyenne de 20 €/m² dans les 32 plus grandes villes, Meilleurtaux).");
  charge("gli", [0, 0.025, 0.035].map(p => p * revAn), ["Sans", "Courante (2,5 %)", "Complète (3,5 %)"], `Calculée sur tes loyers annuels charges comprises : ${_e(revAn)} (loyer et charges × 12 × taux d'occupation). Contrat courant : 2,5 % ; garantie complète : 3,5 %. En option.`);
  charge("gerance", [0, 0.05, 0.08].map(p => p * revAn), ["Toi-même", "En ligne (5 %)", "Agence (8 %)"], "Gestion par une agence : en option.");
  const compta = s.regime === "lmnpReel" ? [250, 450, 750] : s.regime === "sciIs" ? [1000, 1500, 2000] : null;
  charge("comptable", compta || [0, 0, 0], compta ? ["En ligne", "Courant", "Cabinet"] : null, compta ? (s.regime === "sciIs" ? "Une SCI à l'IS tient une comptabilité complète." : "LMNP au réel : liasse fiscale chaque année.") : "Pas de comptable obligatoire avec ce régime.");
  const pnoAn = (maison ? 180 * Math.sqrt(S / 90) : 130 * Math.sqrt(S / 50));
  charge("pno", [pnoAn * 0.55, pnoAn, pnoAn * 1.7], ["Basse", "Moyenne", "Haute"], `Pour ${maison ? "une maison" : "un appartement"} de ${Math.round(S)} m² : environ ${_e(pnoAn)} par an (repère : 130 € pour un appartement de 50 m², 180 € pour une maison de 90 m²). Obligatoire en copropriété.`, 5);
  const aut = etat === "neuf" ? [0.005, 0.01, 0.02] : [0.01, 0.03, 0.05];
  charge("autres", aut.map(p => p * revAn), etat === "neuf" ? ["Très peu", "Neuf", "Prudent"] : ["Récent", "Courant", "Ancien"], `Calculé sur tes loyers annuels : ${_e(revAn)}. Petites réparations et remplacements : ${etat === "neuf" ? "dans le neuf, compte 0,5 à 2 % des loyers par an" : "compte 1 % des loyers par an pour un bien récent, 3 % en moyenne, 5 % pour un bien ancien"}.`);
  const cfeDue = meuble && s.regime !== "sciIs" && revAn >= 5000;
  est.cfe = { v: cfeDue ? 250 : 0, t: cfeDue ? tiers([100, 250, 500], ["Petite commune", "Courante", "Grande ville"]) : null,
    info: meuble ? (cfeDue ? "Due en location meublée dès 5 000 € de recettes par an ; le montant dépend de la commune." : "Exonération en dessous de 5 000 € de recettes par an.") : "Location nue : pas de CFE." };
  fill("cfe", est.cfe.v);
  est.evolCharges = { v: 2, t: tiers([1, 2, 3], ["Stable", "Courante", "Forte"]), info: "La taxe foncière et les charges augmentent souvent plus vite que les loyers." }; fill("evolCharges", 2);

  // Fiscalité
  const terr = maison ? 25 : 15; est.terrain = { v: terr, t: null }; fill("terrain", terr);
  for (const [k, v] of [["dureeBati", 30], ["dureeMobilier", 7], ["dureeTravaux", 15], ["revenusFoyer", 30000], ["parts", 1], ["fraisRevente", 0], ["actualisation", 1]]) { if (!est[k]) est[k] = { v, t: null }; fill(k, v); }

  // Revente
  est.detention = { v: 10, t: tiers([10, 22, 30], ["Moyen terme", "Exonéré d'IR", "Exonéré total"]), info: "La plus-value est exonérée d'impôt sur le revenu après 22 ans, de tout impôt après 30 ans." }; fill("detention", 10);
  est.revalo = { v: 1.5, t: tiers([0, 1.5, 3], ["Prudent", "Modéré", "Dynamique"]), info: "Sur longue période, les prix suivent à peu près l'inflation ; ils ont baissé de 0,8 % sur un an (Notaires-Insee, 2e trimestre 2026)." }; fill("revalo", 1.5);
  const valT = _arr(x.prix + x.travaux, 1000);
  est.valeurTravaux = { v: valT, t: null, info: "Par défaut, le prix d'achat plus les travaux." }; fill("valeurTravaux", valT);
  return { s: x, est, auto, manque, lieu: L };
}

// Frais de notaire : droits de mutation + émoluments proportionnels (TTC) + contribution de sécurité immobilière + débours
function emolumentsHT(prix) { let bas = 0, tot = 0; for (const [haut, t] of RULES.emoluments) { tot += Math.max(0, Math.min(prix, haut) - bas) * t; bas = haut; } return tot; }
function fraisNotaire(s) {
  if (s.notaireMode === "fixe") return { total: s.notaireFixe, detail: null };
  const prix = s.prix; if (!(prix > 0)) return { total: 0, detail: null };
  const taux = s.notaireType === "neuf" ? RULES.dmto.neuf : (s.dmto === "4.5" ? RULES.dmto["4.5"] : RULES.dmto["5"]);
  const dmto = prix * taux / 100, emol = emolumentsHT(prix), tva = emol * RULES.tva, csi = Math.max(RULES.csiMin, prix * RULES.csi);
  return { total: dmto + emol + tva + csi + s.debours, detail: { taux, dmto, emol, tva, csi, debours: s.debours } };
}

// Échéancier mensuel : mensualités constantes, amortissement constant ou in fine, avec différé partiel ou total
function echeancier(P, tauxAn, dureeAns, tauxAss, type, differe, differeMois) {
  const n = dureeAns * 12, i = tauxAn / 1200, assM = P * tauxAss / 1200;
  const d = differe === "aucun" ? 0 : Math.min(differeMois, n - 1);
  const rows = []; let crd = P, pmt = 0, princ = 0;
  for (let m = 1; m <= n; m++) {
    const interet = crd * i; let capital = 0, paye = interet;
    if (m <= d) {
      if (differe === "total") { crd += interet; paye = 0; }
    } else {
      if (m === d + 1) { const n2 = n - d; pmt = i > 0 ? crd * i / (1 - Math.pow(1 + i, -n2)) : crd / n2; princ = crd / n2; }
      capital = type === "inFine" ? (m === n ? crd : 0) : type === "amortConstant" ? Math.min(crd, princ) : Math.min(crd, pmt - interet);
      if (m === n) capital = crd;
      crd -= capital; paye = interet + capital;
    }
    rows.push({ m, interet: m <= d && differe === "total" ? 0 : interet, capitalise: m <= d && differe === "total" ? interet : 0, capital, assurance: assM, mensualite: paye, crd: Math.max(0, crd) });
  }
  return rows;
}
function annualiser(rows, H) {
  const out = [];
  for (let y = 1; y <= H; y++) {
    const r = { interets: 0, capital: 0, assurance: 0, mensualites: 0, crd: 0 };
    for (let m = (y - 1) * 12; m < y * 12 && m < rows.length; m++) { const x = rows[m]; r.interets += x.interet; r.capital += x.capital; r.assurance += x.assurance; r.mensualites += x.mensualite; }
    const last = Math.min(y * 12, rows.length); r.crd = last > 0 ? rows[last - 1].crd : 0;
    out.push(r);
  }
  return out;
}

// Impôt sur le revenu du foyer (barème 2026, quotient familial plafonné, décote)
function irFoyer(rni, parts) {
  rni = Math.max(0, rni);
  const brut = p => { const q = rni / p; let bas = 0, t = 0; for (const [haut, taux] of RULES.bareme) { t += Math.max(0, Math.min(q, haut) - bas) * taux; bas = haut; } return t * p; };
  const base = parts >= 2 ? 2 : 1, demi = Math.round((parts - base) * 2);
  let ir = brut(parts); if (demi > 0) ir = Math.max(ir, brut(base) - demi * RULES.qfPlafond);
  const [dec, seuil] = base === 2 ? RULES.decote.couple : RULES.decote.seul;
  if (ir < seuil) ir = Math.max(0, ir - Math.max(0, dec - RULES.decote.taux * ir));
  return ir;
}
function tmiFoyer(rni, parts) { const q = Math.max(0, rni) / parts; for (const [haut, t] of RULES.bareme) if (q < haut) return t * 100; return 45; }

// Plus-value immobilière des particuliers
function abattementsPV(N) {
  const ir = N <= 5 ? 0 : N <= 21 ? (N - 5) * 6 : 100;
  const ps = N <= 5 ? 0 : N <= 21 ? (N - 5) * 1.65 : N === 22 ? 28 : Math.min(100, 28 + (N - 22) * 9);
  return { ir, ps };
}
function surtaxePV(pv) {
  if (pv <= 50000) return 0;
  if (pv <= 60000) return 0.02 * pv - (60000 - pv) / 20;
  if (pv <= 100000) return 0.02 * pv;
  if (pv <= 110000) return 0.03 * pv - (110000 - pv) / 10;
  if (pv <= 150000) return 0.03 * pv;
  if (pv <= 160000) return 0.04 * pv - (160000 - pv) * 0.15;
  if (pv <= 200000) return 0.04 * pv;
  if (pv <= 210000) return 0.05 * pv - (210000 - pv) * 0.20;
  if (pv <= 250000) return 0.05 * pv;
  if (pv <= 260000) return 0.06 * pv - (260000 - pv) * 0.25;
  return 0.06 * pv;
}
function impotIS(base) { base = Math.max(0, base); return Math.min(base, RULES.is.seuil) * RULES.is.reduit + Math.max(0, base - RULES.is.seuil) * RULES.is.normal; }

// TRI : taux qui annule la valeur actuelle des flux (recherche par dichotomie)
function tri(flux) {
  const van = r => flux.reduce((a, f, t) => a + f / Math.pow(1 + r, t), 0);
  if (!flux.some(f => f < 0) || !flux.some(f => f > 0)) return null;
  let lo = -0.99, hi = 1, vlo = van(lo), vhi = van(hi);
  while (vlo * vhi > 0 && hi < 1e6) { hi *= 2; vhi = van(hi); }
  if (vlo * vhi > 0) return null;
  for (let k = 0; k < 200; k++) { const mid = (lo + hi) / 2, v = van(mid); if (Math.abs(v) < 1e-7) return mid; if (v * vlo > 0) { lo = mid; vlo = v; } else { hi = mid; } }
  return (lo + hi) / 2;
}

function simuler(s0) {
  const s0n = normaliser(s0), EST = estimer(s0n), s = EST.s, LIEU = EST.lieu;
  // Tant qu'un chiffre clé manque, les repères qui en dépendent ne veulent rien dire : on les repère en recalculant avec l'autre jeu de secours
  let incertains = [], infosIncertaines = [];
  if (EST.manque.length) {
    const E2 = estimer(s0n, 1), dif = (k, f) => JSON.stringify(f(EST.est[k])) !== JSON.stringify(f(E2.est[k]));
    incertains = Object.keys(EST.est).filter(k => dif(k, e => [e.v, e.t]));        // valeur ou repères
    infosIncertaines = Object.keys(EST.est).filter(k => dif(k, e => e.info || "")); // texte de l'infobulle
  }
  const W = [];
  const warn = (k, txt, niveau = "attention") => { if (!W.some(w => w.k === k)) W.push({ k, txt, niveau }); };
  const reg = s.regime, meuble = REGIMES[reg].meuble !== false, isSCI = reg === "sciIs";

  // 1. Acquisition et financement
  const notaire = fraisNotaire(s);
  const agence = s.agenceMode === "pct" ? s.prix * s.agence / 100 : s.agence;
  const fraisAcq = notaire.total + agence;
  const coutTotal = s.prix + fraisAcq + s.travaux + s.mobilier + s.plans;
  const inc = s.inclus;
  const finance = s.prix + (inc.notaire ? notaire.total : 0) + (inc.agence ? agence : 0) + (inc.travaux ? s.travaux : 0) + (inc.mobilier ? s.mobilier : 0) + (inc.plans ? s.plans : 0);
  const emprunt = s.pret ? Math.max(0, finance - s.apport) : 0;
  const caution = s.pret && emprunt > 0 ? (s.cautionMode === "pct" ? emprunt * s.caution / 100 : s.caution) : 0;
  const fraisBancaires = s.pret && emprunt > 0 ? s.courtage + s.dossier + caution : 0;
  const mise = coutTotal + fraisBancaires - emprunt;
  const H = Math.min(40, Math.max(25, s.detention, emprunt > 0 ? s.duree : 0));
  const rows = emprunt > 0 ? echeancier(emprunt, s.taux, s.duree, s.tauxAss, s.typePret, s.differe, s.differeMois) : [];
  const credit = annualiser(rows, H);
  const firstFull = rows.find(r => r.m > (s.differe === "aucun" ? 0 : s.differeMois));
  const mensualite = firstFull ? firstFull.mensualite + firstFull.assurance : 0;
  const totInterets = rows.reduce((a, r) => a + r.interet + r.capitalise, 0), totAssurance = rows.reduce((a, r) => a + r.assurance, 0);

  // 2. Exploitation, charges et crédit, année par année
  const Y = [];
  for (let y = 1; y <= H; y++) {
    const fL = Math.pow(1 + s.evolLoyer / 100, y - 1), fC = Math.pow(1 + s.evolCharges / 100, y - 1);
    const mois = _clamp(12 - Math.max(0, s.travauxMois - 12 * (y - 1)), 0, 12);
    let loyersHC, recup;
    if (s.location === "courte") { loyersHC = s.nuitee * fL * 365 * s.occupationCD / 100 * mois / 12; recup = 0; }
    else { loyersHC = s.loyer * fL * mois * s.occupation / 100; recup = s.mode === "rapide" ? 0 : s.chargesLoc * fC * mois * s.occupation / 100; }
    const revenus = loyersHC + recup;
    const ch = (c) => { switch (c.mode) { case "mois": return c.v * 12 * fC; case "trim": return c.v * 4 * fC; case "pct": return c.v / 100 * revenus; default: return c.v * fC; } };
    const det = s.mode === "rapide" ? { forfait: RULES.forfaitRapide * revenus, copro: 0, tf: 0, gli: 0, gerance: 0, comptable: 0, pno: 0, autres: 0, cfe: 0 }
      : { copro: ch(s.copro), tf: ch(s.tf), gli: ch(s.gli), gerance: ch(s.gerance), comptable: ch(s.comptable), pno: ch(s.pno), autres: ch(s.autres), cfe: s.cfe * fC };
    if (s.location === "courte") { det.commission = revenus * s.commission / 100; det.conciergerie = revenus * s.conciergerie / 100; det.courantes = s.courantes * 12 * fC; }
    const charges = Object.values(det).reduce((a, b) => a + b, 0);
    const c = credit[y - 1];
    Y.push({ y, mois, loyersHC, recup, revenus, charges, det, interets: c.interets, capital: c.capital, assurance: c.assurance, mensualites: c.mensualites, credit: c.mensualites + c.assurance, crd: c.crd });
  }

  // 3. Fiscalité
  const tmiFixe = s.tmi / 100;
  const irDe = (base) => s.tmiMode === "calcul" ? irFoyer(s.revenusFoyer + base, s.parts) - irFoyer(s.revenusFoyer, s.parts) : base * tmiFixe;
  const plafondIR = (base) => s.tmiMode === "calcul" ? irFoyer(s.revenusFoyer + base, s.parts) : Infinity;
  const coutImmo = s.prix + (s.fraisAcq === "amortis" ? fraisAcq : 0);
  const baseBati = coutImmo * (1 - s.terrain / 100);
  const baseTravaux = s.travaux + s.plans;
  const amortAn = y => ({
    bati: y <= s.dureeBati ? baseBati / s.dureeBati : 0,
    mobilier: y <= s.dureeMobilier ? s.mobilier / s.dureeMobilier : 0,
    travaux: y <= s.dureeTravaux ? baseTravaux / s.dureeTravaux : 0
  });
  const jbTaux = RULES.jeanbrun[s.jbType][s.jbNiveau], jbPlafond = RULES.jeanbrun.plafond[s.jbNiveau];
  const jbBase = RULES.jeanbrun.base * (s.prix + (s.jbType === "ancien" ? s.travaux + s.plans : 0));
  const jbAn = Math.min(jbPlafond, jbBase * jbTaux / 100);
  const plafondDeficit = s.renoEnergetique ? RULES.deficitGlobalReno : RULES.deficitGlobal;
  const denoBase = Math.min(RULES.denormandie.plafond, coutTotal - s.mobilier, s.surface > 0 ? s.surface * RULES.denormandie.m2 : Infinity);
  const denoSched = s.defisc.startsWith("denormandie") ? RULES.denormandie.taux[+s.defisc.replace("denormandie", "")] : null;
  const reduction = (y, loyersHC) => {
    let r = 0;
    if (RULES.locAvantages[s.defisc] && y <= RULES.locAvantages.duree) r = RULES.locAvantages[s.defisc] * loyersHC;
    if (denoSched && y <= denoSched.length) r = denoSched[y - 1] * denoBase;
    return Math.min(r, RULES.niches);
  };

  let deficits = [], ard = 0, amortCumulImmo = 0, deficitIS = 0, amortCumulIS = 0;
  for (const o of Y) {
    const y = o.y; let L = [], baseIR = 0, basePS = 0, psTaux = meuble ? RULES.psBIC : RULES.psFoncier, isTax = 0, red = 0;
    o.amortImmoCumul = amortCumulImmo;
    if (reg === "microbic") {
      const p = s.location === "courte" && s.tourisme === "nonClasse" ? RULES.microBICnc : RULES.microBIC;
      const ab = o.revenus > 0 ? Math.min(o.revenus, Math.max(p.min, o.revenus * p.abatt)) : 0;
      baseIR = basePS = o.revenus - ab;
      if (o.revenus > p.plafond) warn("plafond-bic", `Recettes de ${Math.round(o.revenus).toLocaleString("fr-FR")} € en année ${y} : au-delà de ${p.plafond.toLocaleString("fr-FR")} €, le micro-BIC n'est plus possible et le régime réel s'impose.`, "critique");
      L = [["Recettes de l'année", o.revenus, "eur"], ["Abattement forfaitaire", p.abatt * 100, "pct"], ["Assiette imposable", baseIR, "eur"]];
    } else if (reg === "microFoncier") {
      baseIR = basePS = o.loyersHC * (1 - RULES.microFoncier.abatt);
      if (o.loyersHC > RULES.microFoncier.plafond) warn("plafond-mf", `Loyers de ${Math.round(o.loyersHC).toLocaleString("fr-FR")} € en année ${y} : au-delà de 15 000 €, le micro-foncier n'est plus possible et le régime réel s'impose.`, "critique");
      L = [["Loyers hors charges", o.loyersHC, "eur"], ["Abattement forfaitaire", 30, "pct"], ["Assiette imposable", baseIR, "eur"]];
    } else if (reg === "lmnpReel") {
      const a = amortAn(y), dispo = a.bati + a.mobilier + a.travaux;
      const chargesDed = o.charges + o.interets + o.assurance + (y === 1 ? fraisBancaires : 0) + (y === 1 && s.fraisAcq === "charges" ? fraisAcq : 0);
      const avant = o.revenus - chargesDed;
      let utilise = 0, defUtilise = 0, res = 0;
      deficits = deficits.filter(d => y - d.y <= RULES.deficitAns && d.m > 0.005);
      if (avant <= 0) { if (avant < 0) deficits.push({ y, m: -avant }); ard += dispo; }
      else {
        const stock = dispo + ard; utilise = Math.min(stock, avant); ard = stock - utilise; res = avant - utilise;
        for (const d of deficits) { if (res <= 0) break; const u = Math.min(d.m, res); d.m -= u; res -= u; defUtilise += u; }
      }
      const partImmo = dispo > 0 ? (a.bati + a.travaux) / dispo : 1;
      amortCumulImmo += utilise * partImmo;
      baseIR = basePS = Math.max(0, res);
      L = [["Recettes de l'année", o.revenus, "eur"], ["Charges, intérêts et assurance déductibles", -chargesDed, "eur"], ["Résultat avant amortissements", avant, "eur"],
        ["Amortissements de l'année", dispo, "eur"], ["Amortissements déduits", -utilise, "eur"], ["Amortissements mis en réserve (reportables)", ard, "eur"],
        ["Déficits antérieurs imputés", -defUtilise, "eur"], ["Déficits reportables restants", deficits.reduce((t, d) => t + d.m, 0), "eur"], ["Résultat imposable", baseIR, "eur"]];
    } else if (reg === "reelFoncier" || reg === "jeanbrun") {
      const R = o.loyersHC;
      const fin = o.interets + o.assurance + (y === 1 ? fraisBancaires : 0);
      const travauxDed = reg === "reelFoncier" && s.travauxDeductibles && y === 1 ? baseTravaux : 0;
      const jb = reg === "jeanbrun" && R > 0 ? jbAn : 0;
      const autres = o.det.tf + Math.max(0, o.det.copro - o.recup) + o.det.gli + o.det.gerance + o.det.comptable + o.det.pno + o.det.autres + o.det.cfe + (o.det.forfait || 0) + RULES.forfaitGestion + travauxDed + jb;
      if (reg === "jeanbrun") amortCumulImmo += jb;
      const net = R - fin - autres;
      deficits = deficits.filter(d => y - d.y <= RULES.deficitAns && d.m > 0.005);
      let defUtilise = 0, impute = 0, nouveau = 0;
      if (net >= 0) {
        let res = net; for (const d of deficits) { if (res <= 0) break; const u = Math.min(d.m, res); d.m -= u; res -= u; defUtilise += u; }
        baseIR = basePS = res;
      } else {
        const defInt = Math.max(0, fin - R), defGlob = Math.max(0, autres - Math.max(0, R - fin));
        impute = Math.min(defGlob, plafondDeficit); nouveau = defInt + defGlob - impute;
        if (nouveau > 0) deficits.push({ y, m: nouveau });
        baseIR = -impute; basePS = 0;
      }
      L = [["Loyers hors charges", R, "eur"], ["Intérêts, assurance et frais d'emprunt", -fin, "eur"],
        [reg === "jeanbrun" ? "Charges (dont amortissement Jeanbrun)" : "Charges déductibles" + (travauxDed ? " (dont travaux)" : ""), -autres, "eur"],
        ["Revenu foncier net", net, "eur"], ["Déficits antérieurs imputés", -defUtilise, "eur"],
        ["Déficit imputé sur le revenu global", -impute, "eur"], ["Déficits reportables restants", deficits.reduce((t, d) => t + d.m, 0), "eur"],
        ["Revenu foncier imposable", Math.max(0, baseIR), "eur"]];
      if (reg === "jeanbrun") L.splice(3, 0, ["Amortissement Jeanbrun", -jb, "eur"]);
    } else if (isSCI) {
      const a = amortAn(y), amort = a.bati + a.mobilier + a.travaux;
      const chargesDed = o.charges + o.interets + o.assurance + (y === 1 ? fraisBancaires : 0) + (y === 1 && s.fraisAcq === "charges" ? fraisAcq : 0);
      const res = o.revenus - chargesDed - amort;
      o.resIS = res; o.deficitISAvant = deficitIS;
      let base = 0, u = 0;
      if (res < 0) deficitIS += -res; else { u = Math.min(deficitIS, res); deficitIS -= u; base = res - u; }
      isTax = impotIS(base);
      amortCumulIS += a.bati + a.travaux;
      L = [["Recettes de la SCI", o.revenus, "eur"], ["Charges, intérêts et assurance", -chargesDed, "eur"], ["Amortissements", -amort, "eur"],
        ["Résultat comptable", res, "eur"], ["Déficits antérieurs imputés", -u, "eur"], ["Résultat imposable", base, "eur"],
        ["Impôt sur les sociétés (15 % puis 25 %)", isTax, "eur"]];
    }
    o.amortCumulAfter = isSCI ? amortCumulIS : amortCumulImmo;
    let ir = 0, ps = 0;
    if (!isSCI) {
      ir = irDe(baseIR); ps = Math.max(0, basePS) * psTaux;
      red = meuble ? 0 : reduction(y, o.loyersHC);
      if (red > 0) red = Math.min(red, Math.max(0, plafondIR(baseIR) === Infinity ? Infinity : plafondIR(baseIR)));
      L.push(["Prélèvements sociaux", psTaux * 100, "pct"], ["Montant des prélèvements sociaux", ps, "eur"],
        [s.tmiMode === "calcul" ? "Taux marginal du foyer" : "Taux marginal d'imposition", s.tmiMode === "calcul" ? tmiFoyer(s.revenusFoyer + Math.max(0, baseIR), s.parts) : s.tmi, "pct"],
        [baseIR < 0 ? "Économie d'impôt sur le revenu" : "Impôt sur le revenu", ir, "eur"]);
      if (red > 0) L.push(["Réduction d'impôt " + (DEFISC[s.defisc].label.split(" (")[0]), -red, "eur"]);
    }
    o.ir = ir; o.ps = ps; o.reduction = red; o.is = isTax;
    o.impot = isSCI ? isTax : ir + ps - red;
    L.push([isSCI ? "Impôt payé par la SCI" : "Montant à payer", o.impot, "eur", true]);
    o.fisc = L; o.baseIR = baseIR;
    o.cfAvant = o.revenus - o.charges - o.credit;
    o.cf = o.cfAvant - o.impot;
    o.couts = o.charges + o.credit + o.impot;
  }

  // 4. Revente à la fin de l'année N
  const valeurBase = s.valeurTravauxMode === "defini" && s.valeurTravaux > 0 ? s.valeurTravaux : s.prix;
  const travauxDeduits = reg === "reelFoncier" && s.travauxDeductibles;
  const reelsFraisDispo = (reg === "lmnpReel" && s.fraisAcq === "charges") ? 0 : fraisAcq;
  const reelsTravauxDispo = travauxDeduits ? 0 : baseTravaux;
  function revente(N) {
    const o = Y[N - 1];
    const prix = s.reventeMode === "fixe" && N === s.detention ? s.reventeFixe : valeurBase * Math.pow(1 + s.revalo / 100, N);
    const frais = prix * s.fraisRevente / 100;
    const crd = o.crd;
    const iRow = rows[Math.min(rows.length, N * 12) - 1];
    const ira = s.ira && crd > 0 ? Math.min(0.03 * crd, 6 * crd * s.taux / 1200) : 0;
    let pv;
    if (isSCI) {
      const vnc = s.prix + (s.fraisAcq === "amortis" ? fraisAcq : 0) + baseTravaux - o.amortCumulAfter;
      const pvComptable = prix - frais - vnc;
      const resAvec = (o.resIS || 0) + pvComptable;
      const baseAvec = Math.max(0, resAvec - (o.deficitISAvant || 0));
      const impot = impotIS(baseAvec) - o.is;
      pv = { sci: true, prixCession: prix - frais, vnc, pvBrute: pvComptable, amortReint: o.amortCumulAfter, impot: Math.max(0, impot), lignes: [
        ["Prix de cession (net de frais)", prix - frais, "eur"], ["Valeur nette comptable", vnc, "eur"], ["dont amortissements cumulés", o.amortCumulAfter, "eur"],
        ["Plus-value professionnelle", pvComptable, "eur", true], ["Impôt sur les sociétés dû sur la plus-value", Math.max(0, impot), "eur", true]] };
    } else {
      const fraisPV = s.pvFrais === "aucun" ? 0 : s.pvFrais === "forfait" ? RULES.forfaitFraisAcq * s.prix : s.pvFrais === "reels" ? reelsFraisDispo : Math.max(RULES.forfaitFraisAcq * s.prix, reelsFraisDispo);
      const plus5 = N > 5;
      const travPV = s.pvTravaux === "aucun" ? 0 : s.pvTravaux === "forfait" ? (plus5 ? RULES.forfaitTravaux * s.prix : 0) : s.pvTravaux === "reels" ? reelsTravauxDispo : Math.max(plus5 ? RULES.forfaitTravaux * s.prix : 0, reelsTravauxDispo);
      const reint = (reg === "lmnpReel" && !s.residenceServices) || reg === "jeanbrun" ? o.amortCumulAfter : 0;
      const prixAcq = s.prix + fraisPV + travPV - reint;
      const pvBrute = Math.max(0, Math.round(prix - frais - prixAcq)); // plus-value arrondie à l'euro, comme sur la déclaration 2048-IMM
      const ab = abattementsPV(N);
      const aIR = pvBrute * ab.ir / 100, aPS = pvBrute * ab.ps / 100;
      const bIR = pvBrute - aIR, bPS = pvBrute - aPS;
      const ir = bIR * RULES.irPV, ps = bPS * RULES.psPV, sur = surtaxePV(bIR);
      pv = { sci: false, prixCession: prix - frais, prixAcq, fraisPV, travPV, amortReint: reint, pvBrute, abIR: ab.ir, abPS: ab.ps, aIR, aPS, bIR, bPS, ir, ps, surtaxe: sur, impot: ir + ps + sur, nette: pvBrute - ir - ps - sur };
      pv.lignes = [["Prix d'achat", s.prix, "eur"], ["Prix de revente", prix, "eur"], ...(frais ? [["Frais de revente", -frais, "eur"]] : []), ["Nombre d'années de détention", N, "int"],
        ...(fraisPV ? [["Frais d'acquisition " + (fraisPV === RULES.forfaitFraisAcq * s.prix ? "(forfait 7,5 %)" : "(réels)"), fraisPV, "eur"]] : []),
        ...(travPV ? [["Travaux " + (travPV === RULES.forfaitTravaux * s.prix && plus5 ? "(forfait 15 %)" : "(réels)"), travPV, "eur"]] : []),
        ...(reint ? [["Amortissements réintégrés", -reint, "eur"]] : []),
        ["Plus-value brute", pvBrute, "eur", true], ["Abattement IR pour durée de détention", ab.ir, "pct"], ["Abattement IR", aIR, "eur"], ["Imposable à l'impôt sur le revenu", bIR, "eur"],
        ["Taux d'imposition IR", 19, "pct"], ["Impôt sur le revenu", ir, "eur", true], ["Abattement PS pour durée de détention", ab.ps, "pct"], ["Abattement prélèvements sociaux", aPS, "eur"],
        ["Imposable aux prélèvements sociaux", bPS, "eur"], ["Taux des prélèvements sociaux", 17.2, "pct"], ["Prélèvements sociaux", ps, "eur", true],
        ...(sur ? [["Surtaxe (plus-value > 50 000 €)", sur, "eur", true]] : [])];
    }
    const net = prix - frais - crd - ira - pv.impot;
    // Flux pour l'investisseur
    const flux = [-mise];
    let cc = mise, reserve = 0, sortie = null;
    for (let y = 1; y <= N; y++) {
      const cf = Y[y - 1].cf;
      if (!isSCI) { flux.push(cf + (y === N ? net : 0)); continue; }
      let f = 0;
      if (cf < 0) { f = cf; cc += -cf; } else { const r = Math.min(cc, cf); f = r; cc -= r; reserve += cf - r; }
      if (y === N) {
        const caisse = reserve + net; const r2 = Math.max(0, Math.min(cc, caisse)); const boni = caisse - r2;
        const taxe = s.sciSortie && boni > 0 ? boni * RULES.pfu : 0;
        f += r2 + boni - taxe; sortie = { caisse, remboursementCC: r2, boni, taxe, cc };
      }
      flux.push(f);
    }
    const enrichissement = flux.reduce((a, b) => a + b, 0);
    const r = s.actualisation / 100;
    const van = flux.reduce((a, f, t) => a + f / Math.pow(1 + r, t), 0);
    const investi = mise + flux.slice(1, N).reduce((a, f) => a + Math.max(0, -f), 0) + Math.max(0, -(Y[N - 1].cf));
    return { N, prix, frais, crd, ira, pv, net, flux, enrichissement, van, tri: tri(flux), investi, multiple: investi > 0 ? (enrichissement + investi) / investi : null, sortie, iRow };
  }
  const rv = revente(s.detention);
  const parAnnee = [];
  for (let k = 1; k <= H; k++) { const x = k === s.detention ? rv : revente(k); parAnnee.push({ N: k, enrichissement: x.enrichissement, tri: x.tri, net: x.net, impotPV: x.pv.impot, prix: x.prix, crd: x.crd }); }

  // 5. Indicateurs de l'année de référence
  const ref = Y[Math.min(H, s.anneeRef) - 1];
  const k = {
    annee: ref.y, cf: ref.cf, cfAvant: ref.cfAvant, revenus: ref.revenus, couts: ref.couts, impot: ref.impot,
    brut: coutTotal > 0 ? ref.loyersHC / coutTotal : 0,
    net: coutTotal > 0 ? (ref.revenus - ref.charges) / coutTotal : 0,
    netNet: coutTotal > 0 ? (ref.revenus - ref.charges - ref.impot) / coutTotal : 0,
    coc: mise > 0 ? ref.cf / mise : null,
    couverture: ref.credit > 0 ? (ref.revenus - ref.charges) / ref.credit : null
  };

  // 6. Points d'attention
  const rapide = s.mode === "rapide";
  if (!rapide && s.location === "annee" && s.chargesLoc > 0 && s.copro.v === 0) warn("copro", `Tu refactures ${Math.round(s.chargesLoc)} €/mois de charges au locataire, mais aucuns frais de copropriété ne sont saisis : les revenus sont surestimés.`);
  if (!rapide && s.tf.v === 0) warn("tf", "Taxe foncière à 0 € : elle représente souvent un à deux mois de loyer par an.", "info");
  if (!rapide && s.pno.v === 0 && s.copro.v > 0) warn("pno", "Assurance propriétaire non occupant à 0 € : elle est obligatoire en copropriété (environ 100 à 200 € par an).", "info");
  if (!rapide && meuble && s.mobilier === 0 && !isSCI) warn("mobilier", "Location meublée sans budget mobilier : le logement doit contenir la liste d'équipements obligatoires.", "info");
  if (!meuble && s.mobilier > 0) warn("mobilier-nu", "En location nue, le mobilier n'est ni amortissable ni déductible.", "info");
  if (reg === "jeanbrun") {
    warn("jb", `Dispositif Jeanbrun : loyer et ressources du locataire plafonnés (niveau ${s.jbNiveau === "tresSocial" ? "très social" : s.jbNiveau}), logement collectif, engagement de location de 9 ans. Règles d'application encore en cours de précision par l'administration.`, "info");
    if (s.jbType === "ancien" && s.travaux + s.plans < 0.3 * s.prix) warn("jb-trav", "Jeanbrun dans l'ancien : les travaux doivent atteindre au moins 30 % du prix d'achat.", "critique");
    if (s.detention < RULES.jeanbrun.engagement) warn("jb-eng", "Revente avant 9 ans : les amortissements Jeanbrun déjà déduits seraient repris.", "critique");
  }
  if (denoSched) {
    if (s.travaux + s.plans < 0.25 * (coutTotal - s.mobilier)) warn("deno", "Denormandie : les travaux doivent représenter au moins 25 % du coût total de l'opération.", "critique");
    if (s.detention < denoSched.length) warn("deno-eng", `Revente avant la fin de l'engagement Denormandie (${denoSched.length} ans) : la réduction d'impôt serait reprise.`, "critique");
  }
  if (RULES.locAvantages[s.defisc]) warn("loca", "Loc'Avantages : convention de 6 ans avec l'Anah, loyer plafonné et locataire sous plafonds de ressources.", "info");
  if ((reg === "reelFoncier" || reg === "jeanbrun") && Y.some(o => o.baseIR < 0 && o.y > s.detention - 3 && o.y <= s.detention)) warn("def3", "Déficit imputé sur le revenu global moins de 3 ans avant la revente : il peut être remis en cause si la location s'arrête.", "attention");
  if (isSCI && s.comptable.v === 0) warn("sci-compta", "Une SCI à l'IS tient une comptabilité complète : compte 1 000 à 2 000 € de frais d'expert-comptable par an.", "info");
  if (s.differe !== "aucun" && s.differeMois > 0) warn("differe", `Différé ${s.differe} de ${s.differeMois} mois : ${s.differe === "total" ? "les intérêts s'ajoutent au capital et alourdissent le coût du crédit" : "seuls les intérêts et l'assurance sont payés pendant ce temps"}.`, "info");
  if (rv.tri !== null && mise < 0.02 * coutTotal) warn("tri", "Mise de départ quasi nulle : le TRI devient très élevé et peu parlant. Regarde plutôt l'enrichissement et l'effort mensuel.", "info");
  // Le bien : DPE, encadrement des loyers, écart avec les repères du marché
  if (s.dpe === "G") warn("dpe", LIEU.dom ? "Logement classé G : en outre-mer, il ne pourra plus être loué (nouveau bail ou renouvellement) à partir du 1er janvier 2028. Prévois une rénovation énergétique." : "Logement classé G : interdit à la location (nouveau bail ou renouvellement) depuis le 1er janvier 2025. Il faut une rénovation énergétique qui le fait sortir de la classe G avant de louer.", LIEU.dom ? "attention" : "critique");
  else if (s.dpe === "F") warn("dpe", `Logement classé F : location interdite (nouveau bail ou renouvellement) à partir du 1er janvier ${LIEU.dom ? 2031 : 2028}, et loyer gelé dès aujourd'hui. Prévois une rénovation énergétique.`, "attention");
  else if (s.dpe === "E") warn("dpe", "Logement classé E : location interdite à partir du 1er janvier 2034. Une rénovation énergétique d'ici là protège la valeur du bien.", "info");
  if (LIEU.encadrement && s.location === "annee") warn("encadrement", `${LIEU.nom || "Cette commune"} applique l'encadrement des loyers : le loyer hors charges ne peut pas dépasser le loyer de référence majoré fixé par arrêté préfectoral (sauf complément de loyer justifié).`, "info");
  if (s.location === "courte" && s.tourisme === "nonClasse") warn("lm", "Meublé de tourisme non classé : abattement micro-BIC de 30 % seulement, plafond 15 000 €. Les communes peuvent limiter la location à 90 jours par an pour une résidence principale.", "info");

  return { s, notaire, agence, fraisAcq, coutTotal, finance, emprunt, caution, fraisBancaires, mise, H, rows, credit, mensualite, totInterets, totAssurance,
    coutCredit: totInterets + totAssurance + fraisBancaires, Y, rv, parAnnee, k, warnings: W, revente, est: EST.est, auto: EST.auto, manque: EST.manque, incertains, infosIncertaines, lieu: LIEU };
}

// Capacité d'emprunt, règles du HCSF (maintenues le 15 septembre 2026) : mensualités jusqu'à 35 % des revenus nets avant impôt,
// assurance comprise, 25 ans au plus. Pratique des banques : environ 70 % des loyers (déjà perçus ou attendus du bien) comptés en revenus.
const HCSF = { taux: 0.35, loyers: 0.7, dureeMax: 25 };
function mensualiteParEuro(duree, taux, tauxAss) { const n = Math.max(1, duree) * 12, i = taux / 1200; return (i > 0 ? i / (1 - Math.pow(1 + i, -n)) : 1 / n) + tauxAss / 1200; }
function revenusBanque(p, loyerBien = 0) { return (p.salaire || 0) + (p.salaire2 || 0) + HCSF.loyers * ((p.loyers || 0) + loyerBien); }
function capaciteEmprunt(p, duree, taux, tauxAss, loyerBien = 0) {
  const k = mensualiteParEuro(duree, taux, tauxAss);
  const pour = r => { const m = Math.max(0, HCSF.taux * r - (p.credits || 0)); return { revenus: r, mensualite: m, capital: m / k }; };
  return { sans: pour(revenusBanque(p)), avec: pour(revenusBanque(p, loyerBien)) };
}
function tauxEndettement(p, mensualiteBien, loyerBien = 0) { const r = revenusBanque(p, loyerBien); return r > 0 ? ((p.credits || 0) + mensualiteBien) / r : null; }

// Résistance du projet (stress test) : le scénario prévu, puis un prudent et un difficile.
// Repères des guides de financement : 1 à 2 mois de vacance par an, un point de taux en plus, des charges qui dérapent.
const SCENARIOS = [
  { id: "base", label: "Prévu", desc: "Les hypothèses de la simulation" },
  { id: "prudent", label: "Prudent", desc: "Loyer −5 %, un mois de vacance de plus par an", loyer: 0.95, mois: 1, charges: 1, taux: 0 },
  { id: "difficile", label: "Difficile", desc: "Loyer −10 %, deux mois de vacance de plus, charges +15 %, taux du crédit +1 point", loyer: 0.9, mois: 2, charges: 1.15, taux: 1 }
];
// Les estimations de la simulation de départ restent figées : seules les variables du scénario bougent
function figer(x) { const f = {}; for (const c of CHARGES) f[c] = { mode: x[c].mode, v: x[c].v }; for (const k of ["cfe", "courantes", "chargesLoc", "occupation", "occupationCD", "loyer", "nuitee", "taux"]) f[k] = x[k]; return f; }
function scenarios(s0) {
  const s0n = normaliser(s0), base = simuler(s0n), x = base.s, fixe = figer(x), m = 100 / 12;
  return SCENARIOS.map(sc => {
    if (sc.id === "base") return Object.assign({ r: base }, sc);
    const p = Object.assign({}, fixe, { loyer: x.loyer * sc.loyer, nuitee: x.nuitee * sc.loyer, occupation: Math.max(0, x.occupation - sc.mois * m), occupationCD: Math.max(0, x.occupationCD - sc.mois * m),
      cfe: x.cfe * sc.charges, courantes: x.courantes * sc.charges, taux: x.taux + (x.pret ? sc.taux : 0) });
    for (const c of CHARGES) p[c] = { mode: x[c].mode, v: x[c].v * sc.charges };
    return Object.assign({ r: simuler(Object.assign({}, s0n, p)) }, sc);
  });
}
// Taux d'occupation minimum pour que le bien ne coûte rien chaque mois (cash-flow après impôt de l'année de référence ≥ 0)
function seuilOccupation(s0) {
  const s0n = normaliser(s0), base = simuler(s0n), x = base.s, k = x.location === "courte" ? "occupationCD" : "occupation", yr = Math.min(base.H, x.anneeRef) - 1, fixe = figer(x);
  const cf = o => simuler(Object.assign({}, s0n, fixe, { [k]: o })).Y[yr].cf;
  if (cf(100) < 0) return null;
  if (cf(0) >= 0) return 0;
  let lo = 0, hi = 100; for (let i = 0; i < 28; i++) { const mid = (lo + hi) / 2; if (cf(mid) >= 0) hi = mid; else lo = mid; }
  return hi;
}

// Compare les régimes possibles à loyer identique
function comparerRegimes(s0) {
  const s = normaliser(s0);
  const liste = s.location === "courte" ? ["microbic", "lmnpReel", "sciIs"] : ["microbic", "lmnpReel", "microFoncier", "reelFoncier", "jeanbrun", "sciIs"];
  return liste.map(r => {
    const x = simuler(Object.assign({}, s, { regime: r, defisc: REGIMES[r].meuble === false && r !== "jeanbrun" ? s.defisc : "aucune" }));
    const N = x.s.detention, imp = x.Y.slice(0, N);
    return { regime: r, label: REGIMES[r].label, impotAn1: x.Y[0].impot, impotCumul: imp.reduce((a, o) => a + o.impot, 0),
      cfMoyenMois: imp.reduce((a, o) => a + o.cf, 0) / N / 12, impotPV: x.rv.pv.impot, enrichissement: x.rv.enrichissement, tri: x.rv.tri,
      impots: x.Y.map(o => o.impot), critique: x.warnings.some(w => w.niveau === "critique") };
  });
}
// Leviers : effet de quelques décisions concrètes sur le cash-flow et l'enrichissement
function leviers(s0) {
  const s0n = normaliser(s0), base = simuler(s0n), s = base.s, yr = Math.min(base.H, s.anneeRef) - 1, out = [];
  const add = (id, label, patch, note) => {
    const x = simuler(Object.assign({}, s0n, patch));
    out.push({ id, label, note, patch, dCf: (x.Y[yr].cf - base.Y[yr].cf) / 12, dEnrich: x.rv.enrichissement - base.rv.enrichissement, dMise: x.mise - base.mise });
  };
  add("prix", "Négocier le prix de 5 %", { variationPrix: Math.round(((1 + s.variationPrix / 100) * 0.95 - 1) * 10000) / 100, notaireFixe: s.notaireMode === "fixe" ? Math.round(s.notaireFixe * 0.95) : s.notaireFixe,
    valeurTravauxMode: "defini", valeurTravaux: s.valeurTravauxMode === "defini" && s.valeurTravaux > 0 ? s.valeurTravaux : s.prix }, "Le bien garde sa valeur de marché ; les frais de notaire baissent avec le prix.");
  if (s.location === "annee") add("loyer", "Louer 5 % plus cher", { loyer: Math.round(s.loyer * 1.05) }, "Rafraîchissement, ameublement, annonce soignée.");
  else add("loyer", "Augmenter le prix par nuit de 5 %", { nuitee: Math.round(s.nuitee * 105) / 100 }, "Photos, équipements, avis.");
  if (s.pret && base.emprunt > 0) {
    if (s.taux >= 1) add("taux", "Obtenir 0,5 point de taux en moins", { taux: Math.round((s.taux - 0.5) * 100) / 100 }, "Courtier ou mise en concurrence des banques.");
    if (s.duree <= 25) add("duree", "Allonger le crédit de 5 ans", { duree: s.duree + 5 }, "Mensualité plus faible, mais plus d'intérêts au total.");
    if (base.emprunt > 10000) add("apport", "Apporter 10 000 € de plus", { apport: s.apport + 10000 }, "Moins d'emprunt, mais plus d'argent immobilisé.");
  }
  const cp = comparerRegimes(s0n).filter(x => !x.critique);
  if (cp.length) { const best = cp.reduce((a, b) => (b.enrichissement > a.enrichissement ? b : a), cp[0]); if (best.regime !== s.regime) add("regime", "Passer en " + REGIMES[best.regime].court, { regime: best.regime }, REGIMES[best.regime].meuble === false ? "Location nue." : "Location meublée."); }
  return out.sort((a, b) => b.dEnrich - a.dEnrich);
}
/*CORE-END*/
export { simuler, scenarios, leviers, seuilOccupation, capaciteEmprunt, tauxMarche, NOUVELLE_SIM, REGIMES, RULES, HCSF };

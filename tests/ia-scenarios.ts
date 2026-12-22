// Conversations et annonce d'essai, communes au test sans réseau (ia.test.ts) et au test avec la vraie IA (ia-reelle.ts).
type Changement = { champ: string; valeur: string | null; importance: string; citation: string };
export interface Replique { dit: string; ia: { parcours: string | null; reponse: string; choix: string[]; changements: Changement[] } }
export interface Scenario { nom: string; parcours: string; echange: Replique[]; attendu: Record<string, RegExp> }

const c = (champ: string, valeur: string, citation: string, importance = "important"): Changement => ({ champ, valeur, citation, importance });
const r = (dit: string, parcours: string | null, reponse: string, ...changements: Changement[]): Replique => ({ dit, ia: { parcours, reponse, choix: [], changements } });

export const SCENARIOS: Scenario[] = [
  { nom: "investissement locatif", parcours: "locatif", attendu: { zones: /Reims/, budget_max: /^150000$/, type_bien: /appartement|T2/i, type_location: /^meublee$/, rendement_min: /^7$/ }, echange: [
    r("Je veux acheter un appartement T2 à Reims pour le louer", "locatif", "Quel est votre budget maximum ?", c("objectif", "Acheter pour louer", "pour le louer"), c("zones", "Reims", "à Reims", "indispensable"), c("type_bien", "Appartement T2", "un appartement T2", "indispensable")),
    r("150 000 € maximum, frais compris", null, "Quel type de location visez-vous ?", c("budget_max", "150000", "150 000 € maximum", "indispensable")),
    r("En meublé, avec un rendement brut d'au moins 7 %", null, "C'est noté, l'essentiel est là.", c("type_location", "meublee", "En meublé"), c("rendement_min", "7", "rendement brut d'au moins 7 %")),
  ] },
  { nom: "résidence principale", parcours: "residence", attendu: { zones: /Tinqueux/, budget_max: /^250000$/, type_bien: /maison/i, chambres_min: /^3$/ }, echange: [
    r("On cherche une maison pour y habiter en famille, à Tinqueux", "residence", "Quel est votre budget maximum ?", c("zones", "Tinqueux", "à Tinqueux", "indispensable"), c("type_bien", "Maison", "une maison", "indispensable")),
    r("250 k€ grand maximum, avec trois chambres", null, "C'est noté, l'essentiel est là.", c("budget_max", "250000", "250 k€ grand maximum", "indispensable"), c("chambres_min", "3", "trois chambres")),
  ] },
  { nom: "terrain", parcours: "terrain", attendu: { zones: /Épernay/, budget_max: /^80000$/, terrain_min: /^500$/, projet_terrain: /^maison$/ }, echange: [
    r("Je cherche un terrain vers Épernay pour construire ma maison, 80 000 € maximum et au moins 500 m²", "terrain", "C'est noté. Le terrain doit-il être déjà viabilisé ?", c("zones", "Épernay", "vers Épernay", "indispensable"), c("projet_terrain", "maison", "pour construire ma maison"), c("budget_max", "80000", "80 000 € maximum", "indispensable"), c("terrain_min", "500", "au moins 500 m²")),
  ] },
  { nom: "local professionnel", parcours: "pro", attendu: { zones: /Reims/, budget_max: /^200000$/, type_bien: /cabinet|local|bureau/i, surface_min: /^60$/, operation: /^achat$/, activite: /kin/i }, echange: [
    r("Je veux acheter un local professionnel à Reims pour mon cabinet de kiné, 60 m² minimum, budget 200 000 €", "pro", "Combien de personnes devez-vous accueillir ?", c("zones", "Reims", "à Reims", "indispensable"), c("type_bien", "Local professionnel", "un local professionnel", "indispensable"), c("operation", "achat", "acheter", "indispensable"), c("activite", "Cabinet de kiné", "mon cabinet de kiné"), c("budget_max", "200000", "budget 200 000 €", "indispensable"), c("surface_min", "60", "60 m² minimum")),
  ] },
  { nom: "local à louer", parcours: "pro", attendu: { zones: /Tinqueux/, loyer_max: /^1500$/, operation: /^location$/ }, echange: [
    r("Je cherche un entrepôt à louer à Tinqueux, 1 500 € par mois maximum", "pro", "Aucune annonce de location n'est disponible pour l'instant, mais je note votre projet. Pour quelle activité ?", c("zones", "Tinqueux", "à Tinqueux", "indispensable"), c("type_bien", "Entrepôt", "un entrepôt", "indispensable"), c("operation", "location", "à louer", "indispensable"), c("loyer_max", "1500", "1 500 € par mois maximum", "indispensable")),
  ] },
  { nom: "vente", parcours: "vente", attendu: { zones: /Reims/, type_bien: /appartement/i, surface_bien: /^62$/, prix_souhaite: /^185000$/ }, echange: [
    r("Je vends mon appartement de 62 m² à Reims, j'en voudrais 185 000 €", "vente", "Dans quel état est-il ?", c("zones", "Reims", "à Reims", "indispensable"), c("type_bien", "Appartement", "mon appartement", "indispensable"), c("surface_bien", "62", "62 m²", "indispensable"), c("prix_souhaite", "185000", "185 000 €")),
  ] },
  { nom: "résidence secondaire", parcours: "secondaire", attendu: { zones: /Reims/, budget_max: /^180000$/, usage: /week/i }, echange: [
    r("Une maison de vacances près de Reims pour les week-ends, 180 000 € maximum", "secondaire", "Combien de chambres vous faut-il ?", c("zones", "Reims", "près de Reims", "indispensable"), c("type_bien", "Maison", "Une maison de vacances", "indispensable"), c("budget_max", "180000", "180 000 € maximum", "indispensable"), c("usage", "Week-ends", "pour les week-ends")),
  ] },
  { nom: "patrimoine", parcours: "patrimoine", attendu: { zones: /Lyon/, budget_max: /^180000$/, detention: /^15$/ }, echange: [
    r("Je veux constituer un patrimoine sur 15 ans avec un appartement à Lyon, 180 000 € maximum", "patrimoine", "Comptez-vous le louer pendant cette période ?", c("objectif", "Constituer un patrimoine", "constituer un patrimoine"), c("detention", "15", "sur 15 ans"), c("zones", "Lyon", "à Lyon", "indispensable"), c("type_bien", "Appartement", "un appartement", "indispensable"), c("budget_max", "180000", "180 000 € maximum", "indispensable")),
  ] },
];

export const ANNONCE = "Appartement 3 pièces 62 m² - Nantes (44000)\n215 000 €\nHonoraires à la charge du vendeur.\nCharges : 110 € par mois. Taxe foncière : 980 € par an. DPE E.\nTél. 06 12 34 56 78";
export const ATTENDU_ANNONCE: Record<string, unknown> = { prix: 215000, surface: 62, pieces: 3, ville: "Nantes", cp: "44000", dpe: "E", tf: 980, copro: 1320 };
const e = (cle: string, valeur: string, citation: string) => ({ cle, valeur, citation, statut: "extrait", confiance: "haute", origine: "texte" });
export const LECTURE = { observations: [], champs: [
  e("prix", "215000", "215 000 €"), e("surface", "62", "62 m²"), e("pieces", "3", "3 pièces"), e("ville", "Nantes", "Nantes (44000)"), e("cp", "44000", "Nantes (44000)"), e("dpe", "E", "DPE E"), e("tf", "980", "Taxe foncière : 980 € par an"), e("copro", "1320", "Charges : 110 € par mois"),
  e("loyer", "900", "Loyer : 900 € par mois"), // inventé : le serveur doit l'écarter
] };

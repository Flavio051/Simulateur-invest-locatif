// Le vrai déroulé du serveur, avec une base en mémoire et une IA remplacée par des réponses écrites d'avance. Lancé par assistant.navigateur.js.
import { traiter } from "../supabase/functions/assistant/traiter.ts";
import { traiter as trouver } from "../supabase/functions/trouver-biens/traiter.ts";
import { converser } from "../supabase/functions/assistant/modele.ts";
import { gemini } from "../supabase/functions/_shared/ia-gemini.ts";
import { memoire } from "./assistant-memoire.ts";
import { droits } from "./droits-memoire.ts";
import { base, etatVide } from "../demo/base.ts";

// Annonces inventées pour les tests seulement : le vrai fournisseur n'est jamais appelé
const PHOTO = (c: string) => `https://photos.test/${c}.svg`, il = (j: number) => new Date(Date.now() - j * 864e5).toISOString();
const annonce = (n: number, x: Record<string, unknown>) => ({ id: `00000000-0000-4000-8000-00000000000${n}`, property_type: "maison", surface: 96, rooms: 5, bedrooms: 3, construction_year: 1975, dpe_letter: "D", works_needed: "none", outdoor_space: "jardin", commune: { code: "51454", name: "Reims" }, photos: [PHOTO("a" + n)], sources: [{ name: "Exemple" }], on_sale_since: il(n * 3), position: { lon: 4.03, lat: 49.25, precision: "point" }, ...x });
const ANNONCES = [
  annonce(1, { title: "Maison d'essai avec jardin", price: 239000, price_per_sqm: 2490, price_drop: { pct: 4.2, days_ago: 6 } }),
  annonce(2, { title: "Maison d'essai <b>sans chambres précisées</b>", price: 210000, price_per_sqm: 2188, bedrooms: null, dpe_letter: null, works_needed: null, photos: [] }),
  annonce(3, { title: "Maison d'essai à rénover", price: 180000, price_per_sqm: 1875, position: { lon: 4.05, lat: 49.25, precision: "point" }, bedrooms: 2, dpe_letter: "F", works_needed: "heavy" }),
  annonce(4, { title: "Maison d'essai plus chère", price: 262500, price_per_sqm: 2600, outdoor_space: "terrasse", dpe_letter: "B" }),
  annonce(5, { title: "Terrain d'essai", property_type: "terrain", price: 78000, surface: null, surface_terrain: 640, rooms: null, bedrooms: null, construction_year: null, dpe_letter: null, works_needed: null, outdoor_space: null }),
  annonce(6, { title: "Local d'activité d'essai", property_type: "local_activite", price: 190000, price_per_sqm: 950, surface: 200, rooms: null, bedrooms: null }),
];
const fournisseur = (async (u: string) => {
  const q = new URL(u).searchParams, id = u.match(/listings\/([0-9a-f-]+)$/)?.[1];
  if (u.startsWith("https://geo.")) return Response.json([["Reims", "51454"], ["Tinqueux", "51573"]].filter(([n]) => n.toLowerCase() === q.get("nom")).map(([nom, code]) => ({ nom, code, codeDepartement: "51", centre: { coordinates: [4.03, 49.25] } })));
  // Données officielles : réponses des vrais services pour Reims, réduites ; Géorisques en panne pour l'annonce 3
  if (u.includes("tabular-api")) return Response.json({ data: [{ echelle_geo: "commune", nb_ventes_whole_maison: 2700, med_prix_m2_whole_maison: 2692 }] });
  if (u.includes("georisques")) return u.includes("latlon=4.03,") ? Response.json({ url: "https://www.georisques.gouv.fr/", risquesNaturels: { inondation: { libelle: "Inondation", libelleStatutCommune: "Risque Existant", libelleStatutAdresse: "Risque Inconnu" }, seisme: { libelle: "Séisme", libelleStatutCommune: "Risque Existant - faible", libelleStatutAdresse: "Risque Existant - faible" } }, risquesTechnologiques: {} }) : new Response("", { status: 503 });
  if (u.includes("zone-urba")) return Response.json({ features: [{ properties: { typezone: "U", libelle: "UAb", libelong: "Zone urbanisée de forme urbaine dense", idurba: "51454_PLU_20251027", gpu_timestamp: "2025-11-03T11:19:25Z" } }] });
  if (u.includes("municipality")) return Response.json({ features: [{ properties: { is_rnu: false } }] });
  if (id) return Response.json({ ...ANNONCES.find((a) => a.id === id), description: "Description inventée pour les tests.", urls: [{ url: "https://exemple.test/annonce", source: { name: "Exemple" } }] });
  await new Promise((ok) => setTimeout(ok, 300));
  const L = (ANNONCES as unknown as Array<{ price: number; property_type: string }>).filter((a) => a.price <= +(q.get("max_price") ?? 1e9) && q.get("property_type")!.split(",").includes(a.property_type));
  return Response.json({ data: L, total: L.length, next_cursor: null });
}) as unknown as typeof fetch;

const p = (champ: string, valeur: string | null, citation = "", importance = "important") => ({ champ, valeur, citation, importance });
const SCRIPT: Array<[RegExp, unknown]> = [
  [/cherche un terrain/, { parcours: "terrain", reponse: "Très bien. Dans quel secteur, et pour quel projet ?", choix: ["Construire une maison"], changements: [] }],
  [/640|Marne pour/, { parcours: null, reponse: "C'est noté.", choix: [], changements: [p("zones", "Reims", "à Reims", "indispensable"), p("budget_max", "90000", "90 000 €", "indispensable"), p("projet_terrain", "maison", "construire"), p("constructible", "oui", "construire", "indispensable")] }],
  [/vendre un bien/, { parcours: "vente", reponse: "D'accord. Où se trouve-t-il ?", choix: [], changements: [] }],
  [/maison de 96/, { parcours: null, reponse: "C'est noté. Dans quel état est-elle ?", choix: ["Bon état"], changements: [p("zones", "Reims", "à Reims", "indispensable"), p("type_bien", "Maison", "maison", "indispensable"), p("surface_bien", "96", "96 m²", "indispensable"), p("prix_souhaite", "240000", "240 000 €")] }],
  [/\bsci\b/i, { parcours: null, reponse: "Ce cash-flow est celui de la société : l'impôt de sortie de 31,4 % n'y est pas. Comparez aussi le gain total, et faites valider par un expert-comptable.", choix: [], changements: [] }],
  [/mon prêt/, { parcours: null, reponse: "Oui, à tout moment après la signature, si les garanties sont équivalentes. La banque a 10 jours ouvrés pour répondre.", choix: [], changements: [], sources: ["assurance-emprunteur"] }],
  [/30 000 € d'apport/, { parcours: null, reponse: "Voici le même projet avec cet apport. Moins d'apport, c'est un prêt plus élevé ; plus d'apport, un prêt plus petit.", choix: [], changements: [], sources: [], calcul: { outil: "rentabilite", valeurs: [{ nom: "apport", valeur: 30000 }], neuf: false, regime: "aucun" } }],
  [/bonne affaire/, { parcours: null, reponse: "Le prix affiché de 239 000 € reste dans votre budget. Le quartier se vend à 3 100 € le m². Relevez les loyers voisins avant de décider.", choix: ["Que vérifier en visite ?"], changements: [] }],
  [/conseillez/, { parcours: null, reponse: "Le bien A demande moins de travaux. Comparez les loyers du quartier avant de choisir.", choix: [], changements: [] }],
  [/y habiter/, { parcours: "residence", reponse: "Très bien. Dans quel secteur cherchez-vous ?", choix: [], changements: [p("objectif", "Acheter pour y habiter", "acheter pour y habiter")] }],
  [/Reims/, { parcours: null, reponse: "C'est noté. Combien de chambres vous faut-il : 3 vous conviendrait ?", choix: ["Oui, 3 chambres", "2 chambres", "4 chambres"],
    changements: [p("zones", "Reims, Tinqueux", "à Reims ou Tinqueux", "indispensable"), p("budget_max", "250000", "250 k€ maximum", "indispensable"), p("type_bien", "Maison", "une maison", "indispensable"), p("foyer", "2 adultes et 2 enfants", "nous sommes quatre")] }],
  [/3 chambres/, { parcours: null, reponse: "Parfait, l'essentiel est là. Un <b>jardin</b> est-il important pour vous ?", choix: ["Indispensable", "Si possible", "Non"], changements: [p("chambres_min", "3", "3 chambres", "indispensable"), p("pieces_min", "4")] }],
  [/finalement/, { parcours: null, reponse: "Entendu.", choix: [], changements: [p("type_bien", "Appartement", "un duplex")] }],
];
const mondes = new Map<string, ReturnType<typeof memoire>>(), suivis = new Map<string, ReturnType<typeof base>["recherche"]>();
Deno.serve({ port: 0, onListen: (a) => console.log("PORT " + a.port) }, (req) => {
  const u = new URL(req.url), cle = u.searchParams.get("monde") || "", mode = u.searchParams.get("mode");
  if (!mondes.has(cle)) { const etat = etatVide(); mondes.set(cle, memoire(etat)); suivis.set(cle, base(etat, droits).recherche); } // une seule base pour les deux fonctions
  const s = { ...mondes.get(cle)! };
  const compte = { id: "a", email: mode === "refuse" ? "inconnu@exemple.fr" : "a@exemple.fr" };
  s.origines = [req.headers.get("origin") || ""];
  s.utilisateur = () => Promise.resolve(compte);
  if (u.pathname === "/trouver-biens") return trouver(req, { droits: s.droits, origines: s.origines, testeurs: s.testeurs, utilisateur: s.utilisateur, cle: mode === "sans-cle" ? "" : "essai", appel: fournisseur, ...suivis.get(cle)!, projet: async (x, id) => (await s.projets(x)).find((p) => p.id === id) ?? null });
  if (mode === "quota") s.reserver = () => Promise.resolve({ ok: false, motif: "quota" });
  if (mode !== "sans-ia") {
    s.converser = async (e) => {
      await new Promise((ok) => setTimeout(ok, 400));
      if (mode === "panne") throw new Error("panne");
      if (mode === "surcharge") return converser(gemini({ cle: "essai", attente: 0, fetch: () => Promise.resolve(Response.json({ error: { status: "UNAVAILABLE" } }, { status: 503 })) }), e);
      if (mode === "epuise") return converser(gemini({ cle: "essai", fetch: () => Promise.resolve(Response.json({ error: { details: [{ violations: [{ quotaId: "GenerateRequestsPerDayPerProjectPerModel-FreeTier" }] }] } }, { status: 429 })) }), e);
      return { brut: SCRIPT.find(([m]) => m.test(e.question))?.[1] ?? { parcours: null, reponse: "Je note.", choix: [], changements: [] }, modele: "essai", entree: 1, sortie: 1 };
    };
  }
  return traiter(req, s);
});

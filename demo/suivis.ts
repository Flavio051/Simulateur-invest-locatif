// Biens inventés du mode démonstration, avec leur vie d'annonce : prix datés, retraits, retours, autres sites. Et des ventes inventées autour.
// Les dates partent du jour où la démonstration a été ouverte. Une étape future n'apparaît que lorsque l'horloge l'a dépassée.
export const HORLOGE = { ancre: Date.now(), decalage: 0, maintenant: () => Date.now() + HORLOGE.decalage * 864e5 };
export type Prix = [jour: number, prix: number];
type Etape = [jour: number, quoi: "delisted" | "relisted" | "new_portal" | "url_removed", site: string];
const le = (j: number) => new Date(HORLOGE.ancre + j * 864e5 - 36e5).toISOString(), passe = (j: number) => HORLOGE.ancre + j * 864e5 - 36e5 <= HORLOGE.maintenant(), SITE = "Annonces Exemple";
/** Ce que le fournisseur saurait aujourd'hui de ces étapes. */
export function histoire(prix: Prix[], etapes: Etape[] = [], site = SITE) {
  const P = prix.filter(([j], i) => !i || passe(j)), E = etapes.filter(([j]) => passe(j)), der = E.filter(([, q]) => q === "delisted" || q === "relisted").at(-1), retire = der?.[1] === "delisted" ? le(der[0]) : null;
  const evenements = [
    ...P.slice(1).map(([j, p], i) => ({ at: le(j), kind: "price", source: { name: site }, old_price: P[i][1], new_price: p })),
    ...E.map(([j, kind, s]) => ({ at: le(j), kind, source: { name: s } })),
  ].sort((a, b) => a.at < b.at ? -1 : 1);
  return { prix: P.at(-1)![1], debut: le(P[0][0]), evenements, fiche: { first_seen_at: le(P[0][0]), last_seen_at: retire ?? new Date(HORLOGE.maintenant()).toISOString(), delisted_at: retire, price_history: P.map(([j, p]) => ({ observed_at: le(j), price: p, is_active: !retire })), evenements } };
}

interface Suivi { id: string; n: number; titre: string; type: string; surface: number; terrain?: number; pieces: number; annee: number; dpe: string; travaux: string; ville: string; code: string; lon: number; lat: number; etage?: number; adresse?: string; reference?: string; site: string; photo: number; prix: Prix[]; etapes?: Etape[] }
const id = (n: number) => `00000000-0000-4000-8000-9${String(n).padStart(11, "0")}`;
const REIMS = { ville: "Reims", code: "51454" };
export const SUIVIS: Suivi[] = [
  { id: id(1), n: 1, titre: "Trois pièces avec balcon", type: "appartement", surface: 62, pieces: 3, annee: 1974, dpe: "D", travaux: "light", ...REIMS, lon: 4.0312, lat: 49.2588, etage: 3, adresse: "Rue Exemple 4", site: SITE, photo: 1, prix: [[-118, 189000], [-80, 182000], [-41, 175000], [-3, 165000], [5, 159000]], etapes: [[-90, "new_portal", "Immo Démonstration"]] },
  { id: id(2), n: 2, titre: "Trois pièces proche gare", type: "appartement", surface: 62, pieces: 3, annee: 1974, dpe: "D", travaux: "light", ...REIMS, lon: 4.0313, lat: 49.2588, etage: 3, adresse: "Rue Exemple 4", site: "Agence Fictive", photo: 6, prix: [[-20, 168000]] },
  { id: id(3), n: 3, titre: "Maison avec jardin", type: "maison", surface: 96, terrain: 310, pieces: 5, annee: 1986, dpe: "C", travaux: "none", ville: "Tinqueux", code: "51573", lon: 3.9885, lat: 49.2512, site: SITE, photo: 2, prix: [[-64, 245000], [-12, 252000], [12, 239000]] },
  { id: id(4), n: 4, titre: "Studio près des facultés", type: "appartement", surface: 24, pieces: 1, annee: 1992, dpe: "E", travaux: "none", ...REIMS, lon: 4.0195, lat: 49.2442, etage: 1, site: SITE, photo: 0, prix: [[-150, 78000], [-95, 74000], [6, 71500]], etapes: [[-6, "delisted", SITE], [6, "relisted", "Immo Démonstration"]] },
  { id: id(5), n: 5, titre: "Deux pièces rénové", type: "appartement", surface: 48, pieces: 2, annee: 1965, dpe: "C", travaux: "none", ville: "Lyon", code: "69123", lon: 4.8425, lat: 45.7588, etage: 5, site: SITE, photo: 7, prix: [[-9, 232000]], etapes: [[10, "delisted", SITE]] },
  { id: id(6), n: 6, titre: "Maison à rénover", type: "maison", surface: 88, terrain: 420, pieces: 4, annee: 1938, dpe: "F", travaux: "heavy", ville: "Épernay", code: "51230", lon: 3.9572, lat: 49.0431, site: SITE, photo: 4, prix: [[-140, 139000], [-30, 129000], [-2, 122000]], etapes: [[-70, "delisted", SITE], [-30, "relisted", SITE]] },
];
/** Les liens fictifs que la démonstration sait reconnaître, comme le fournisseur le ferait. */
export const lienDe = (n: number) => `https://annonces.exemple.invalid/bien/${n}`;
export function bienSuivi(x: Suivi) {
  const { evenements: _, ...fiche } = histoire(x.prix, x.etapes, x.site).fiche, h = histoire(x.prix, x.etapes, x.site), sites = [x.site, ...(x.etapes ?? []).filter(([j, q]) => q === "new_portal" && passe(j)).map(([, , s]) => s)];
  return {
    id: x.id, title: `Exemple : ${x.titre.toLowerCase()}`, property_type: x.type, price: h.prix, price_per_sqm: Math.round(h.prix / x.surface), surface: x.surface, surface_terrain: x.terrain ?? null, rooms: x.pieces, bedrooms: Math.max(0, x.pieces - 1), construction_year: x.annee, dpe_letter: x.dpe, works_needed: x.travaux, outdoor_space: null,
    commune: { code: x.code, name: x.ville }, photos: [0, 1, 2].map((i) => `https://photos.demonstration.invalid/${x.photo + i * 4}`), sources: sites.map((name) => ({ name })), on_sale_since: h.debut, ...fiche, position: { lon: x.lon, lat: x.lat, precision: "point" }, raw_address: x.adresse ?? null, facts: { floor: x.etage ?? null, reference: x.reference ?? null },
    description: `Annonce inventée pour la démonstration : ${x.titre.toLowerCase()} à ${x.ville}. Aucun bien réel ne correspond.`, urls: sites.map((name, i) => ({ source: { name }, url: lienDe(x.n) + (i ? "-" + i : "") })),
  };
}
export function brut(x: Suivi) { const h = histoire(x.prix, x.etapes, x.site); return { id: x.id, on_sale_since: h.debut, events: h.evenements, price_series: [{ source: { name: x.site }, points: h.fiche.price_history.map((p) => ({ at: p.observed_at, price: p.price })) }] }; }

/** Un fichier de ventes au format officiel, entièrement inventé et toujours identique pour une même ville. */
export function ventesInventees(annee: number, code: string, ville: string, lon: number, lat: number, m2: number): string {
  const tete = "id_mutation,date_mutation,numero_disposition,nature_mutation,valeur_fonciere,adresse_numero,adresse_nom_voie,code_commune,nom_commune,id_parcelle,lot1_numero,nombre_lots,type_local,surface_reelle_bati,nombre_pieces_principales,nature_culture,surface_terrain,longitude,latitude", actuelle = new Date(HORLOGE.ancre).getFullYear();
  if (annee > actuelle || annee < actuelle - 5) return tete;
  let g = +code.replace(/\D/g, "7") * 31 + annee * 7919; const alea = () => { g = (g * 1103515245 + 12345) % 2147483648; return g / 2147483648; };
  const mois = annee === actuelle ? 6 : 12, tendance = 1 + (annee - actuelle) * -0.012 + (annee === actuelle - 2 ? 0.03 : 0);
  return [tete, ...Array.from({ length: mois * 14 }, (_, i) => {
    const maison = alea() < 0.3, surface = Math.round(maison ? 70 + alea() * 70 : 20 + alea() * 70), prix = Math.round(m2 * tendance * (0.78 + alea() * 0.42) * (maison ? 0.95 : 1) * (1 + (55 - Math.min(surface, 90)) / 400) * surface / 100) * 100;
    const jour = `${annee}-${String(1 + Math.floor(alea() * mois)).padStart(2, "0")}-${String(1 + Math.floor(alea() * 28)).padStart(2, "0")}`, r = 0.002 + alea() * 0.02, t = alea() * 6.283;
    return [`${annee}-${i}`, jour, "000001", "Vente", prix, 1 + i, "RUE EXEMPLE " + (1 + i % 40), code, ville, `${code}000AA${i}`, maison ? "" : 1 + i, maison ? 0 : 1, maison ? "Maison" : "Appartement", surface, Math.max(1, Math.round(surface / 22)), maison ? "sols" : "", maison ? Math.round(150 + alea() * 400) : "", (lon + Math.cos(t) * r * 1.5).toFixed(6), (lat + Math.sin(t) * r).toFixed(6)].join(",");
  })].join("\n");
}

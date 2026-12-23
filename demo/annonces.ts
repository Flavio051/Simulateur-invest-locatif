import { bienSuivi, brut, histoire, HORLOGE, type Prix, SUIVIS, ventesInventees } from "./suivis.ts";
// Annonces inventées du mode démonstration. Elles passent par le vrai code de recherche et de notation, à la place du fournisseur.
const VILLES: Array<[string, string, string, number, number, number]> = [ // nom, code, département, longitude, latitude, prix au m² inventé
  ["Reims", "51454", "51", 4.03, 49.25, 2500], ["Tinqueux", "51573", "51", 3.99, 49.25, 2300], ["Épernay", "51230", "51", 3.96, 49.04, 1900], ["Paris", "75056", "75", 2.35, 48.86, 9600], ["Lyon", "69123", "69", 4.84, 45.76, 4700], ["Villeurbanne", "69266", "69", 4.88, 45.77, 3600],
  ["Marseille", "13055", "13", 5.37, 43.3, 3300], ["Toulouse", "31555", "31", 1.44, 43.6, 3500], ["Bordeaux", "33063", "33", -0.58, 44.84, 4400], ["Lille", "59350", "59", 3.06, 50.63, 3500], ["Nantes", "44109", "44", -1.55, 47.22, 3700], ["Rennes", "35238", "35", -1.68, 48.11, 3900],
  ["Strasbourg", "67482", "67", 7.75, 48.58, 3700], ["Montpellier", "34172", "34", 3.88, 43.61, 3400], ["Nice", "06088", "06", 7.27, 43.7, 5100], ["Angers", "49007", "49", -0.55, 47.47, 3300], ["Dijon", "21231", "21", 5.04, 47.32, 2700], ["Rouen", "76540", "76", 1.1, 49.44, 2700], ["Metz", "57463", "57", 6.18, 49.12, 2300],
  ["Nancy", "54395", "54", 6.18, 48.69, 2400], ["Tours", "37261", "37", 0.69, 47.39, 2900], ["Orléans", "45234", "45", 1.91, 47.9, 2700], ["Le Mans", "72181", "72", 0.2, 48.01, 2000], ["Clermont-Ferrand", "63113", "63", 3.09, 45.78, 2300], ["Saint-Étienne", "42218", "42", 4.39, 45.44, 1300], ["Grenoble", "38185", "38", 5.72, 45.19, 2700],
];
const ARRONDIS: Record<string, string> = { "75056": "75111", "69123": "69383", "13055": "13201" };
const nu = (t: string) => t.toLowerCase().normalize("NFD").replace(/[^a-z0-9]+/g, " ").trim();
/** Les villes connues de la démonstration, trouvées dans une phrase. */
export const villesDans = (t: string) => { const x = ` ${nu(t)} `; return VILLES.filter(([n]) => x.includes(` ${nu(n)} `)).map(([n]) => n); };
export const VILLES_DEMO = VILLES.map(([n]) => n);

const dessin = (n: number) => { const c = [["#b9cfdc", "#f4efe4", "#8c5a3c"], ["#d9d3c3", "#ffffff", "#4d6a7c"], ["#c3d6c2", "#f7f3ea", "#a8503d"], ["#e0c9b6", "#fdfaf4", "#59636e"]][n % 4], o = n % 3 * 22; return "data:image/svg+xml," + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300"><rect width="400" height="300" fill="${c[0]}"/><rect y="228" width="400" height="72" fill="#8fa383"/><path d="M${84 - o / 2} 148 200 ${66 + o} ${316 + o / 2} 148z" fill="${c[2]}"/><path d="M104 146h192v92H104z" fill="${c[1]}"/><path d="M184 182h32v56h-32z" fill="${c[2]}"/><path d="M126 170h34v28h-34zM240 170h34v28h-34z" fill="#6f8da3"/><text x="200" y="278" text-anchor="middle" font-size="17" font-family="sans-serif" fill="#fff">Image d'exemple</text></svg>`); };
/** Les adresses d'images de la démonstration deviennent des dessins contenus dans la page : aucune photo n'est chargée. */
export const illustrer = (json: string) => json.replace(/https:\/\/photos\.demonstration\.invalid\/(\d+)/g, (_, n) => dessin(+n));

const GENRES = [["appartement", "Studio lumineux", 24, 1], ["appartement", "Deux pièces avec balcon", 43, 2], ["appartement", "Trois pièces à rafraîchir", 64, 3], ["maison", "Maison de ville avec jardin", 92, 4], ["appartement", "Deux pièces au calme", 38, 2], ["maison", "Maison familiale", 118, 5], ["immeuble", "Petit immeuble de trois logements", 165, 8], ["terrain", "Terrain à bâtir", 620, 0], ["bureau", "Bureaux en rez-de-chaussée", 85, 0], ["local_commercial", "Local avec vitrine", 70, 0], ["local_activite", "Local d'activité", 210, 0], ["maison", "Maison à rénover", 80, 4]] as const;
const DPE = ["C", "D", "B", "D", "E", "C", "F", null], TRAVAUX = ["none", "none", "light", "none", "none", "light", "moderate"];
function annonce(v: number, n: number) {
  const [ville, code, , lon, lat, m2] = VILLES[v], [type, titre, surface, pieces] = GENRES[n], h = (v * 7 + n * 13) % 17, terrain = type === "terrain", pro = ["bureau", "local_commercial", "local_activite"].includes(type), reno = /rénover/.test(titre);
  const etapes = (p: number): Prix[] => [[-(h * 3 + 2), h % 3 ? p : Math.round(p * 1.05 / 500) * 500], ...(h % 3 ? [] : [[-(h * 2 + 1), p] as Prix]), ...(h % 2 ? [] : [[4 + h % 5, Math.round(p * 0.96 / 500) * 500] as Prix])]; // premier prix, baisse passée, baisse à venir
  const base = Math.round(terrain ? m2 / 14 : m2 * (0.86 + h / 60) * (reno ? 0.62 : pro ? 0.6 : 1)), depart = Math.round(base * surface / 500) * 500, vie = histoire(etapes(depart)), prix = vie.prix, prixM2 = Math.round(base * prix / depart), loue = type === "appartement" && n % 2 === 1;
  return {
    id: `00000000-0000-4000-8000-${String(v * 100 + n + 1).padStart(12, "0")}`, title: `Exemple : ${titre.toLowerCase()}`, property_type: type, price: prix, price_per_sqm: terrain ? null : prixM2, surface: terrain ? null : surface, surface_terrain: terrain ? surface : type === "maison" ? 240 + h * 10 : null,
    rooms: pieces || null, bedrooms: pieces ? Math.max(0, pieces - 1) : null, construction_year: terrain ? null : 1930 + h * 5, dpe_letter: terrain ? null : reno ? "F" : DPE[(v + n) % DPE.length], works_needed: terrain ? null : reno ? "heavy" : TRAVAUX[(v + n) % TRAVAUX.length], outdoor_space: type === "maison" ? "jardin" : /balcon/.test(titre) ? "balcon" : null,
    commune: { code, name: ville }, photos: [0, 1, 2].map((i) => `https://photos.demonstration.invalid/${v + n + i}`), sources: [{ name: "Annonce fictive" }], on_sale_since: vie.debut, ...vie.fiche, position: { lon, lat, precision: "commune" },
    description: `Annonce inventée pour la démonstration : ${titre.toLowerCase()} à ${ville}, ${surface} m².${loue ? ` Charges de copropriété : ${Math.round(surface * 1.9)} € par mois. Taxe foncière : ${surface * 15} €.` : ""} Aucun bien réel ne correspond.`, urls: [],
  };
}
/** Répond à la place du service des communes et du fournisseur d'annonces. */
export const fournisseur = ((adresse: string) => {
  const u = new URL(adresse), q = u.searchParams, id = u.pathname.match(/listings\/0{8}-0{4}-4000-8000-(\d{12})$/)?.[1], rep = (x: unknown, status = 200) => Promise.resolve(Response.json(x, { status }));
  if (u.hostname.startsWith("geo.")) {
    const nom = nu(q.get("nom") ?? ""), cp = q.get("codePostal");
    return rep(VILLES.filter(([n, c, d]) => cp ? cp.startsWith(d) && (c === cp || cp.endsWith("000") || cp.endsWith("100")) : nu(n) === nom).map(([n, code, codeDepartement, lon, lat]) => ({ nom: n, code, codeDepartement, centre: { coordinates: [lon, lat] } })));
  }
  if (u.hostname.startsWith("data.geopf")) { // adresses : la ville reconnue dans le texte, ou la plus proche d'un point
    const t = q.get("q"), x = t ? VILLES.find(([n]) => ` ${nu(t)} `.includes(` ${nu(n)} `)) : VILLES.slice().sort((a, b) => Math.hypot(a[3] - +q.get("lon")!, a[4] - +q.get("lat")!) - Math.hypot(b[3] - +q.get("lon")!, b[4] - +q.get("lat")!))[0];
    const rue = !!t && /\d+ .*[a-z]{3}/i.test(t.split(",")[0]) && nu(t.split(",")[0]) !== nu(x?.[0] ?? ""), d = rue ? (t!.length * 7 % 11 - 5) / 2500 : 0;
    return rep({ features: x ? [{ geometry: { coordinates: [x[3] + d, x[4] + d / 2] }, properties: { score: 0.9, type: rue ? "housenumber" : t ? "municipality" : "street", citycode: ARRONDIS[x[1]] ?? x[1], city: x[0], label: t ?? x[0] } }] : [] });
  }
  if (u.hostname.startsWith("files.data")) { const m = u.pathname.match(/(\d{4})\/communes\/\w+\/(\w{5})\.csv$/), v = m && VILLES.find((x) => (ARRONDIS[x[1]] ?? x[1]) === m[2]); return Promise.resolve(v ? new Response(ventesInventees(+m![1], m![2], v[0], v[3], v[4], v[5])) : new Response("", { status: 404 })); }
  const suivi = u.pathname.match(/listings\/(0{8}-0{4}-4000-8000-9\d{11})(\/history)?$/), passe = u.pathname.match(/listings\/0{8}-0{4}-4000-8000-(\d{12})\/history$/)?.[1];
  if (u.pathname.endsWith("/lookup")) { const x = SUIVIS.find((y) => bienSuivi(y).urls.some((l) => l.url === q.get("url")?.replace(/\/$/, ""))); return x ? rep({ match: "url", listing: bienSuivi(x) }) : rep({}, 404); }
  if (suivi) { const x = SUIVIS.find((y) => y.id === suivi[1]); return x ? rep(suivi[2] ? brut(x) : bienSuivi(x)) : rep({}, 404); }
  if (passe) { const n = +passe - 1, a = VILLES[Math.floor(n / 100)] && GENRES[n % 100] && annonce(Math.floor(n / 100), n % 100); return a ? rep({ id: a.id, on_sale_since: a.on_sale_since, events: a.evenements, price_series: [{ source: { name: "Annonce fictive" }, points: a.price_history.map((p) => ({ at: p.observed_at, price: p.price })) }] }) : rep({}, 404); }
  if (id) { const n = +id - 1, v = Math.floor(n / 100); return VILLES[v] && GENRES[n % 100] ? rep(annonce(v, n % 100)) : rep({}, 404); }
  if (!u.pathname.endsWith("/listings")) return rep({}, 503);
  const codes = q.get("commune")?.split(","), dep = q.get("departement"), lat = q.get("lat"), types = (q.get("property_type") ?? "").split(","), borne = (k: string, d: number) => q.has(k) ? +q.get(k)! : d;
  const proche = (v: typeof VILLES[number]) => Math.hypot((v[3] - +q.get("lon")!) * 73, (v[4] - +lat!) * 111) * 1000 <= +q.get("radius_m")!;
  // Recherche des annonces d'un même bien : surface serrée autour d'une valeur
  const jumelles = q.has("min_surface") && q.has("max_surface") && +q.get("max_surface")! < +q.get("min_surface")! * 1.15 ? SUIVIS.map(bienSuivi).filter((a) => !a.delisted_at) : [];
  const L = VILLES.flatMap((v, i) => (lat ? proche(v) : codes ? codes.includes(v[1]) : v[2] === dep) ? GENRES.map((_, n) => annonce(i, n)) : []).concat(jumelles.filter((a) => codes?.includes(a.commune.code)) as never[])
    .filter((a) => types.includes(a.property_type) && a.price >= borne("min_price", 0) && a.price <= borne("max_price", 1e9) && (a.surface ?? 0) >= borne("min_surface", 0) && (a.surface ?? 0) <= borne("max_surface", 1e9) && (a.surface_terrain ?? 0) >= borne("min_surface_terrain", 0) && (a.rooms ?? 0) >= borne("min_rooms", 0)).slice(0, 20);
  return rep({ data: L, total: L.length, next_cursor: null });
}) as unknown as typeof fetch;

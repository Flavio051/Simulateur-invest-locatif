// Données publiques officielles autour d'un bien : ventes passées (DVF), risques (Géorisques), urbanisme (Géoportail de l'urbanisme).
// Chaque bloc porte sa source, sa date, sa fiabilité et ce qu'il ne dit pas. Un service en panne n'empêche pas les autres, et rien n'est remplacé par une valeur supposée.
// Partent chez ces services : le code de la commune, et la position du bien si l'annonce la donne. Jamais le compte ni le projet.

export type Fiabilite = "bonne" | "moyenne" | "faible";
export interface Bloc {
  cle: "ventes" | "risques" | "urbanisme"; titre: string;
  etat: "ok" | "absent" | "panne"; // absent : le service a répondu, mais n'a pas cette donnée
  phrase: string; points: string[]; limite: string;
  source: { nom: string; url: string }; date: string; fiabilite: Fiabilite | null;
}
export interface Ventes { mediane: number; nombre: number; ecart: number | null }
export interface Secteur { ventes: Ventes | null; blocs: Bloc[]; pourIA: string[] }
export interface Demande { commune: string; categorie: string; prixM2: number | null; point: { lon: number; lat: number } | null }

const DELAI = 7000, STATS = "https://tabular-api.data.gouv.fr/api/resources/851d342f-9c96-41c1-924a-11a7a7aae8a6/data/";
const SOURCES = {
  ventes: { nom: "Ventes enregistrées par l'État (DVF, data.gouv.fr)", url: "https://explore.data.gouv.fr/immobilier" },
  risques: { nom: "Géorisques", url: "https://www.georisques.gouv.fr/" },
  urbanisme: { nom: "Géoportail de l'urbanisme", url: "https://www.geoportail-urbanisme.gouv.fr/" },
} as const;
const nf = (v: number) => new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0 }).format(v).replace(/\u202f/g, "\u00a0");
const nombre = (v: unknown) => typeof v === "number" && Number.isFinite(v) && v > 0 ? v : null;
const mot = (v: unknown, max = 200) => typeof v === "string" ? v.replace(/[\s<>]+/g, " ").trim().slice(0, max) : "";

// deno-lint-ignore no-explicit-any
export function lireDemande(d: any): Demande | null {
  if (typeof d.commune !== "string" || !/^(\d{5}|2[AB]\d{3})$/.test(d.commune)) return null;
  const p = d.point, bon = p && Number.isFinite(p.lon) && Number.isFinite(p.lat) && Math.abs(p.lat) <= 90 && Math.abs(p.lon) <= 180;
  return { commune: d.commune, categorie: mot(d.categorie, 40), prixM2: nombre(d.prixM2), point: bon ? { lon: p.lon, lat: p.lat } : null };
}

// deno-lint-ignore no-explicit-any
async function lire(url: string, appel: typeof fetch): Promise<any> {
  const r = await appel(url, { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(DELAI) });
  if (!r.ok) throw new Error("statut " + r.status);
  return await r.json();
}
const bloc = (cle: Bloc["cle"], titre: string, x: Partial<Bloc>): Bloc => ({ cle, titre, etat: "ok", phrase: "", points: [], limite: "", source: SOURCES[cle], date: "", fiabilite: null, ...x });

/* ---------- Ventes passées ---------- */
const GENRES: Record<string, [string, string]> = { appartement: ["appartement", "appartements"], maison: ["maison", "maisons"], bureau: ["local", "locaux professionnels"], local_commercial: ["local", "locaux professionnels"], local_activite: ["local", "locaux professionnels"] };
const PEU = 5, MOYEN = 30;
async function ventes(d: Demande, appel: typeof fetch): Promise<{ bloc: Bloc; ventes: Ventes | null }> {
  const titre = "Prix des ventes passées", genre = GENRES[d.categorie], rien = (phrase: string) => ({ bloc: bloc("ventes", titre, { etat: "absent", phrase }), ventes: null });
  if (/^(57|67|68|976)/.test(d.commune)) return rien("L'État ne publie pas ces ventes en Alsace, en Moselle et à Mayotte. Demandez des références à un notaire.");
  if (!genre) return rien("Aucun prix au m² n'est publié pour ce type de bien. Le site officiel permet de voir les ventes une par une autour du bien.");
  const j = await lire(`${STATS}?code_geo__exact=${d.commune}`, appel);
  if (!Array.isArray(j?.data)) throw new Error("illisible");
  const x = j.data.find((l: { echelle_geo?: string }) => l?.echelle_geo === "commune") ?? {}, n = nombre(x[`nb_ventes_whole_${genre[0]}`]) ?? 0, mediane = nombre(x[`med_prix_m2_whole_${genre[0]}`]);
  if (!mediane || n < PEU) return rien(`Trop peu de ventes de ${genre[1]} publiées dans la commune pour donner un repère.`);
  const ecart = d.prixM2 ? Math.round((d.prixM2 - mediane) / mediane * 100) : null, local = genre[0] === "local";
  return {
    ventes: { mediane, nombre: n, ecart },
    bloc: bloc("ventes", titre, {
      phrase: `Dans la commune, la moitié des ventes de ${genre[1]} se sont faites à moins de ${nf(mediane)} € par m², sur ${nf(n)} ventes.`,
      points: ecart === null ? [] : [ecart === 0 ? "Le prix affiché est au même niveau." : `Le prix affiché est ${Math.abs(ecart)} % ${ecart > 0 ? "au-dessus" : "en dessous"} de ce repère.`],
      limite: `${local ? "Bureaux, commerces et ateliers sont mélangés. " : ""}Le repère couvre toute la commune et cinq ans de ventes. Il ne tient pas compte du quartier, de l'état ni de l'étage : un écart ne prouve pas que le prix est bon ou mauvais.`,
      date: "Cinq dernières années publiées, mises à jour en avril et en octobre", fiabilite: local || n < MOYEN ? "faible" : "moyenne",
    }),
  };
}

/* ---------- Risques ---------- */
interface Risque { present?: boolean; libelle?: string; libelleStatutCommune?: string | null; libelleStatutAdresse?: string | null }
const connu = (s: unknown) => typeof s === "string" && /^risque (existant|concern)/i.test(s) && !/non concern/i.test(s), degre = (s: unknown) => typeof s === "string" ? mot(s.split(" - ")[1] ?? "", 30) : "";
async function risques(d: Demande, appel: typeof fetch): Promise<Bloc> {
  const j = await lire("https://georisques.gouv.fr/api/v1/resultats_rapport_risque?" + (d.point ? `latlon=${d.point.lon},${d.point.lat}` : `code_insee=${d.commune}`), appel);
  if (!j?.risquesNaturels || !j?.risquesTechnologiques) throw new Error("illisible");
  const L = [...Object.values(j.risquesNaturels), ...Object.values(j.risquesTechnologiques)] as Risque[], ici: string[] = [], commune: string[] = [], ailleurs: string[] = [];
  for (const r of L) {
    if (!r || !r.libelle) continue;
    const a = d.point ? r.libelleStatutAdresse : null, s = connu(a) ? a : r.libelleStatutCommune, g = degre(s), nom = mot(r.libelle, 80) + (g ? ` (${g})` : "");
    if (connu(a)) ici.push(nom); else if (typeof a === "string" && /non concern/i.test(a)) ailleurs.push(nom); else if (connu(r.libelleStatutCommune)) commune.push(nom);
  }
  const url = typeof j.url === "string" && /^https:\/\/(www\.)?georisques\.gouv\.fr\//.test(j.url) ? j.url : SOURCES.risques.url;
  return bloc("risques", "Risques connus", {
    phrase: ici.length ? "Des risques sont signalés à l'emplacement donné par l'annonce." : commune.length + ailleurs.length ? "Des risques sont signalés dans la commune." : "Géorisques ne signale aucun risque ici. Cela ne garantit pas qu'il n'y en a pas.",
    points: ici.map((x) => `À l'emplacement : ${x}`).concat(commune.map((x) => `Dans la commune, à vérifier pour ce bien : ${x}`), ailleurs.map((x) => `Dans la commune, mais pas signalé à l'emplacement : ${x}`)),
    limite: `${d.point ? "La position vient de l'annonce et peut être imprécise. " : "L'annonce ne donne pas de position exacte : seule la commune a été vérifiée. "}Seul l'état des risques remis par le vendeur fait foi.`,
    source: { nom: SOURCES.risques.nom, url }, fiabilite: d.point ? "moyenne" : "faible",
  });
}

/* ---------- Urbanisme : la zone du plan, jamais une réponse sur la constructibilité ---------- */
const ZONES: Array<[RegExp, string]> = [[/^U/, "zone déjà urbanisée"], [/^AUs/, "zone à urbaniser plus tard, fermée pour l'instant"], [/^AU/, "zone à urbaniser"], [/^A/, "zone agricole, où construire est en principe très limité"], [/^N/, "zone naturelle, où construire est en principe très limité"]];
const jour = (v: unknown) => { const m = typeof v === "string" && v.match(/^(\d{4})-?(\d{2})-?(\d{2})/); return m ? `${m[3]}/${m[2]}/${m[1]}` : ""; };
const API = "https://apicarto.ign.fr/api/gpu/", CERTIFICAT = "Cette information ne dit pas si un terrain est constructible : seul un certificat d'urbanisme, demandé à la mairie, répond pour un projet précis.";
async function urbanisme(d: Demande, appel: typeof fetch): Promise<Bloc> {
  const titre = "Urbanisme";
  if (d.point) {
    const j = await lire(`${API}zone-urba?geom=${encodeURIComponent(JSON.stringify({ type: "Point", coordinates: [d.point.lon, d.point.lat] }))}`, appel);
    if (!Array.isArray(j?.features)) throw new Error("illisible");
    const z = j.features[0]?.properties;
    if (z?.typezone) {
      const sens = ZONES.find(([m]) => m.test(z.typezone))?.[1] ?? "zone à faire préciser par la mairie", detail = mot(z.libelong, 160), plan = jour(z.idurba?.match(/\d{8}$/)?.[0]);
      return bloc("urbanisme", titre, {
        phrase: `D'après la position de l'annonce : zone ${mot(z.libelle, 30) || z.typezone}, ${sens}.`, points: detail ? [`Intitulé du plan : ${detail}`] : [],
        limite: "La position vient de l'annonce et peut tomber sur la parcelle voisine. " + CERTIFICAT, date: [plan && `Plan du ${plan}`, jour(z.gpu_timestamp) && `publié le ${jour(z.gpu_timestamp)}`].filter(Boolean).join(", "), fiabilite: "moyenne",
      });
    }
  }
  const j = await lire(`${API}municipality?insee=${d.commune}`, appel);
  if (!Array.isArray(j?.features)) throw new Error("illisible");
  const c = j.features[0]?.properties, rnu = c?.is_rnu === true;
  return bloc("urbanisme", titre, {
    etat: rnu ? "ok" : "absent", limite: CERTIFICAT, fiabilite: rnu ? "moyenne" : null,
    phrase: rnu ? "La commune n'a pas de plan local : les règles nationales s'appliquent. Hors des parties déjà bâties, construire est en principe très limité." : d.point ? "Aucune zone n'est publiée en ligne à cet endroit. Demandez le plan à la mairie." : "L'annonce ne donne pas de position exacte : la zone du plan ne peut pas être trouvée. Demandez l'adresse ou la parcelle au vendeur.",
  });
}

/* ---------- Ensemble ---------- */
export async function secteur(d: Demande, appel: typeof fetch = fetch, maintenant = new Date()): Promise<Secteur> {
  const panne = (cle: Bloc["cle"], titre: string) => (e: unknown): Bloc => {
    console.warn("donnée publique", cle, e instanceof Error ? e.message.slice(0, 80) : "erreur");
    return bloc(cle, titre, { etat: "panne", phrase: "Le service officiel ne répond pas pour l'instant. Réessayez plus tard, ou ouvrez son site." });
  };
  const [v, r, u] = await Promise.all([
    ventes(d, appel).catch((e) => ({ bloc: panne("ventes", "Prix des ventes passées")(e), ventes: null })),
    risques(d, appel).catch(panne("risques", "Risques connus")), urbanisme(d, appel).catch(panne("urbanisme", "Urbanisme")),
  ]);
  const le = `consulté le ${new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris" }).format(maintenant)}`, blocs = [v.bloc, r, u].map((b) => ({ ...b, date: b.etat === "panne" ? "" : b.date ? `${b.date}, ${le}` : le[0].toUpperCase() + le.slice(1) }));
  // Pour l'assistant : des phrases déjà écrites, avec leur source
  const pourIA = blocs.filter((b) => b.etat === "ok").flatMap((b) => [b.phrase, ...b.points].map((t) => `${b.source.nom} : ${t}`.slice(0, 200))).slice(0, 14);
  return { ventes: v.ventes, blocs, pourIA };
}

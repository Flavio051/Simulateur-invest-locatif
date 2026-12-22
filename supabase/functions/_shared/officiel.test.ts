// Réponses reprises des vrais services le 22/12/2026 (Reims, Strasbourg, Paris 1er), réduites à l'utile. Aucun appel réseau.
import assert from "node:assert/strict";
import { lireDemande, secteur } from "./officiel.ts";

const REIMS = { code_geo: "51454", echelle_geo: "commune", nb_ventes_whole_appartement: 11128, med_prix_m2_whole_appartement: 2753, nb_ventes_whole_maison: 2700, med_prix_m2_whole_maison: 2692, nb_ventes_whole_local: 832, med_prix_m2_whole_local: 1923 };
const r = (libelle: string, commune: string | null, adresse: string | null = null) => ({ present: !!commune, libelle, libelleStatutCommune: commune, libelleStatutAdresse: adresse, specifique: null });
const RISQUES = (point: boolean) => ({ adresse: point ? { libelle: "x" } : null, url: "https://www.georisques.gouv.fr/mes-risques/connaitre-les-risques-pres-de-chez-moi/rapport2?x=1", risquesNaturels: { inondation: r("Inondation", "Risque Existant", point ? "Risque Inconnu" : null), seisme: r("Séisme", "Risque Existant - faible", point ? "Risque Existant - faible" : null), avalanche: r("Avalanche", null) },
  risquesTechnologiques: { canalisationsMatieresDangereuses: r("Canalisations de matières dangereuses", "Risque Concerne", point ? "Risque non Concerne" : null) } });
const ZONE = { typezone: "U", libelle: "UAb", libelong: "Zone urbanisée de forme urbaine dense", idurba: "51454_PLU_20251027", gpu_timestamp: "2025-11-03T11:19:25.528Z" };
function services(o: { stats?: unknown; zone?: unknown; rnu?: boolean; panne?: RegExp } = {}) {
  const vus: string[] = [];
  const appel = ((u: string) => {
    vus.push(u); if (o.panne?.test(u)) return Promise.reject(new Error("délai"));
    if (u.includes("tabular-api")) return Promise.resolve(Response.json({ data: [o.stats ?? REIMS] }));
    if (u.includes("georisques")) return Promise.resolve(Response.json(RISQUES(u.includes("latlon"))));
    return Promise.resolve(Response.json({ features: u.includes("zone-urba") ? (o.zone === null ? [] : [{ properties: o.zone ?? ZONE }]) : [{ properties: { insee: "51454", is_rnu: !!o.rnu } }] }));
  }) as unknown as typeof fetch;
  return { vus, voir: (d: object) => secteur(lireDemande({ commune: "51454", categorie: "appartement", prixM2: 3028, ...d })!, appel, new Date("2026-12-22T21:00:00Z")) };
}
const POINT = { lon: 4.0317, lat: 49.2583 };

Deno.test("tout est connu : repère, risques à l'emplacement ou dans la commune, zone du plan, sources et dates", async () => {
  const { vus, voir } = services(), x = await voir({ point: POINT }), [v, k, u] = x.blocs;
  assert.deepEqual(x.ventes, { mediane: 2753, nombre: 11128, ecart: 10 }); assert.match(v.points[0], /10 % au-dessus/); assert.match(v.phrase, /2\s753 € par m², sur 11\s128 ventes/); assert.equal(v.fiabilite, "moyenne");
  assert.deepEqual(k.points, ["À l'emplacement : Séisme (faible)", "Dans la commune, à vérifier pour ce bien : Inondation", "Dans la commune, mais pas signalé à l'emplacement : Canalisations de matières dangereuses"]); assert.match(k.source.url, /rapport2/);
  assert.match(u.phrase, /zone UAb, zone déjà urbanisée/); assert.match(u.date, /Plan du 27\/10\/2025, publié le 03\/11\/2025, consulté le 22\/12\/2026/); assert.match(u.limite, /certificat d'urbanisme/);
  assert.ok(x.blocs.every((b) => b.source.nom && /^https:/.test(b.source.url) && b.date && b.limite && b.fiabilite)); assert.equal(vus.length, 3); assert.ok(x.pourIA.every((t) => t.length <= 200));
});
Deno.test("sans position exacte : commune seulement, et aucune zone supposée", async () => {
  const { vus, voir } = services(), { blocs: [, k, u] } = await voir({ point: null });
  assert.ok(vus.some((x) => /code_insee=51454/.test(x)) && !vus.some((x) => /zone-urba|latlon/.test(x))); assert.equal(k.fiabilite, "faible"); assert.ok(k.points.every((t) => /^Dans la commune/.test(t))); assert.equal(u.etat, "absent"); assert.match(u.phrase, /pas de position exacte/);
});
Deno.test("données absentes : dites, jamais remplacées", async () => {
  assert.match((await services().voir({ commune: "67482" })).blocs[0].phrase, /Alsace/); assert.match((await services().voir({ categorie: "terrain" })).blocs[0].phrase, /Aucun prix au m²/);
  for (const n of [null, 4]) { const x = await services({ stats: { ...REIMS, nb_ventes_whole_maison: n } }).voir({ categorie: "maison" }); assert.equal(x.ventes, null); assert.equal(x.blocs[0].etat, "absent"); }
  assert.equal((await services({ stats: { ...REIMS, nb_ventes_whole_maison: 12 } }).voir({ categorie: "maison" })).blocs[0].fiabilite, "faible"); assert.equal((await services().voir({ prixM2: null })).ventes!.ecart, null);
  assert.match((await services({ zone: null }).voir({ point: POINT })).blocs[2].phrase, /Aucune zone/); assert.match((await services({ zone: null, rnu: true }).voir({ point: POINT })).blocs[2].phrase, /règles nationales/);
});
Deno.test("aucune zone ne fait dire qu'un terrain est constructible", async () => {
  for (const typezone of ["U", "AUc", "AUs", "A", "N", "Nh", "XX"]) { const u = (await services({ zone: { ...ZONE, typezone } }).voir({ point: POINT, categorie: "terrain" })).blocs[2]; assert.doesNotMatch(u.phrase, /constructible/i); assert.match(u.limite, /ne dit pas si un terrain est constructible/); }
});
Deno.test("un service en panne n'empêche pas les autres", async () => {
  for (const [panne, i] of [[/tabular/, 0], [/georisques/, 1], [/apicarto/, 2]] as Array<[RegExp, number]>) {
    const x = await services({ panne }).voir({ point: POINT }); assert.deepEqual(x.blocs.map((b) => b.etat === "panne"), [0, 1, 2].map((n) => n === i)); assert.equal(x.blocs[i].points.length, 0); assert.ok(!x.pourIA.some((t) => t.startsWith(x.blocs[i].source.nom)));
  }
});
Deno.test("demande contrôlée", () => { for (const d of [{}, { commune: "5145" }, { commune: "51454&x=1" }]) assert.equal(lireDemande(d), null); assert.equal(lireDemande({ commune: "2A004", point: { lon: 500, lat: 1 } })!.point, null); });

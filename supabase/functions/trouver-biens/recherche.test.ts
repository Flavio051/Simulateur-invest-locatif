// Recherche personnalisée : du projet aux filtres, note, élargissements. Fournisseur et communes remplacés, aucun appel réseau.
import assert from "node:assert/strict";
import type { Bien } from "../_shared/catalogue.ts";
import { lireLieux } from "../_shared/lieux.ts";
import { type Attente, classer, ecarte, exterieursVoulus, lireEvites, noter } from "../_shared/note.ts";
import { bilan, concerne, type Criteres, type Importance, nomDe, type Origine, type Parcours } from "../_shared/projet.ts";
import { lireTypes, rechercher, repere } from "../_shared/recherche.ts";
import { suivisMemoire } from "../../../tests/suivis-memoire.ts";
import { DROITS, droits } from "../../../tests/droits-memoire.ts";
import { traiter } from "./traiter.ts";

const JOUR = new Date("2026-12-22T12:00:00Z");
const c = (valeur: string | number, importance: Importance = "indispensable", origine: Origine = "dit") => ({ valeur, importance, origine, date: "" });
const B = (x: Partial<Bien> = {}): Bien => ({ id: "b1", titre: "", type: "maison", categorie: x.type ?? "maison", prix: 240000, surface: 95, pieces: 5, ville: "Reims", dpe: "D", photo: "https://x.fr/a.jpg", sources: [], depuis: "2026-12-12T12:00:00Z", prixM2: 2526, chambres: 3, terrain: null, annee: 1980, commune: "51454", travaux: "none", exterieur: "jardin", position: { lon: 4.03, lat: 49.25, precision: "point" }, baisse: null, ...x });
const PROJET: Criteres = { zones: c("Reims"), budget_max: c(250000), type_bien: c("Maison"), chambres_min: c(2) };
const A = (criteres: Criteres, x: Partial<Attente> = {}): Attente => ({ parcours: "residence", criteres, lieux: [{ nom: "Reims (51)", communes: ["51454"], centre: [4.03, 49.25] }], types: ["maison"], rayon: null, evites: lireEvites(""), ...x });
const statut = (n: ReturnType<typeof noter>, k: string) => n.criteres.find((x) => x.cle === k)?.statut;

const VILLES = [["Reims", "51454", "51", 4.03, 49.25], ["Tinqueux", "51573", "51", 3.99, 49.25], ["Vienne", "38544", "38", 4.87, 45.52], ["Saint-Denis", "93066", "93", 2.35, 48.93], ["Saint-Denis", "97411", "974", 55.45, -20.88], ["Saint-Étienne", "42218", "42", 4.39, 45.43], ["Le Mans", "72181", "72", 0.19, 48]] as const;
function geo(u: string) {
  const q = new URL(u).searchParams, nom = q.get("nom"), cp = q.get("codePostal"), p = (t: string) => t.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/-/g, " ");
  const L = cp ? VILLES.filter((v) => cp === "51100" ? v[0] === "Reims" : false) : VILLES.filter((v) => p(v[0]).includes(nom!.slice(0, 4))); // l'API rend aussi des noms proches
  return Response.json(L.map(([n, code, codeDepartement, x, y]) => ({ nom: n, code, codeDepartement, centre: { type: "Point", coordinates: [x, y] } })));
}
const appelGeo = ((u: string) => Promise.resolve(geo(u))) as unknown as typeof fetch;

Deno.test("note : la règle du plan, recalculable à la main", () => {
  // 3 + 3 + 3 + 3 respectés, extérieur souhaité absent (0 sur 1), travaux non précisés : non comptés. 12 sur 13
  const n = noter(B({ exterieur: "none", travaux: null }), A({ ...PROJET, exterieur: c("jardin", "souhaite"), travaux: c("legers", "important") }), JOUR);
  assert.equal(n.points, 12); assert.equal(n.sur, 13); assert.equal(n.note, 92); assert.equal(n.groupe, "exact");
  assert.equal(statut(n, "exterieur"), "non"); assert.equal(statut(n, "travaux"), "inconnu"); assert.equal(n.donnees.jours, 10); assert.deepEqual(n.donnees.manque, ["travaux"]);
});
Deno.test("note : presque respecté compte pour moitié, et n'est jamais « exact »", () => {
  const n = noter(B({ prix: 262500 }), A(PROJET), JOUR), b = n.criteres.find((x) => x.cle === "budget_max")!;
  assert.equal(b.statut, "presque"); assert.equal(b.points, 1.5); assert.match(b.detail, /Budget dépassé de 5\s%/); assert.equal(n.note, 88); assert.equal(n.groupe, "partiel");
  assert.equal(noter(B({ prix: 262500 }), A({ ...PROJET, budget_max: c(250000, "important") }), JOUR).groupe, "partiel");
  assert.equal(statut(noter(B({ prix: 280000 }), A(PROJET), JOUR), "budget_max"), "non");
  assert.match(noter(B({ prix: 250100 }), A(PROJET), JOUR).criteres[1].detail, /0,1\s%/);
});
Deno.test("note : une information inconnue n'est ni comptée, ni présentée comme bonne", () => {
  const n = noter(B({ chambres: null }), A(PROJET), JOUR); assert.equal(n.sur, 9); assert.equal(n.note, 100); assert.equal(n.groupe, "verifier");
  assert.equal(statut(noter(B({ chambres: null, pieces: 1 }), A(PROJET), JOUR), "chambres_min"), "non");
  // Critère déduit par l'IA : pas compté tant qu'il n'est pas confirmé
  assert.equal(statut(noter(B(), A({ ...PROJET, surface_min: c(200, "indispensable", "deduit") }), JOUR), "surface_min"), undefined);
  // Trajet indispensable : pas encore calculé, donc jamais « exact »
  assert.equal(noter(B(), A({ ...PROJET, trajet_max: c(30) }), JOUR).groupe, "verifier"); assert.equal(noter(B(), A({ ...PROJET, trajet_max: c(30, "important") }), JOUR).groupe, "exact");
});
Deno.test("note : état, travaux, extérieur, pièces et surface", () => {
  const s = (b: Partial<Bien>, k: string, v: string | number) => statut(noter(B(b), A({ ...PROJET, [k]: c(v, "important") }), JOUR), k);
  assert.equal(s({ travaux: "light" }, "travaux", "legers"), "ok"); assert.equal(s({ travaux: "moderate" }, "travaux", "legers"), "presque"); assert.equal(s({ travaux: "heavy" }, "travaux", "legers"), "non");
  assert.equal(s({ travaux: "heavy" }, "etat", "renover"), "ok"); assert.equal(s({ travaux: "none" }, "etat", "renover"), "non"); assert.equal(s({ annee: 2026 }, "etat", "neuf"), "ok"); assert.equal(s({ annee: null }, "etat", "neuf"), "inconnu");
  assert.equal(s({ exterieur: "balcon" }, "exterieur", "un jardin"), "presque"); assert.equal(s({ exterieur: "balcon" }, "exterieur", "Oui"), "ok"); assert.equal(exterieursVoulus("pas besoin"), null); assert.equal(exterieursVoulus("grande piscine"), null);
  assert.equal(s({ pieces: 4 }, "pieces_min", 5), "presque"); assert.equal(s({ pieces: 1 }, "pieces_min", 2), "non"); assert.equal(s({ surface: 90 }, "surface_min", 100), "presque"); assert.equal(s({ surface: 89 }, "surface_min", 100), "non"); assert.equal(s({ surface: 105 }, "surface_max", 100), "presque");
});
Deno.test("à éviter : ce qui se vérifie écarte, le reste est à vérifier", () => {
  const e = lireEvites("gros travaux, DPE F ou G, rez-de-chaussée et viager");
  assert.deepEqual(e.travaux, ["heavy"]); assert.deepEqual(e.dpe, ["F", "G"]); assert.deepEqual(e.averifier, ["rez-de-chaussée"]);
  assert.equal(ecarte(B({ travaux: "heavy" }), e), "travaux"); assert.equal(ecarte(B({ dpe: "G" }), e), "DPE G"); assert.equal(ecarte(B({ dpe: null, travaux: null }), e), null);
  const n = noter(B({ dpe: null }), A(PROJET, { evites: e }), JOUR); assert.equal(n.groupe, "verifier"); assert.deepEqual(n.averifier, ["rez-de-chaussée", "DPE"]);
  assert.deepEqual(lireEvites("appartement en rez-de-chaussée").averifier, ["appartement en rez-de-chaussée"]); assert.deepEqual(lireEvites("travaux, sauf légers"), { travaux: [], dpe: [], sansExterieur: false, averifier: ["travaux, sauf légers"] });
});
Deno.test("classement : exact, puis à vérifier, puis partiel", () => {
  const L = [B({ id: "partiel", prix: 251000 }), B({ id: "inconnu", chambres: null }), B({ id: "exact" })].map((b) => ({ ...b, avis: noter(b, A(PROJET), JOUR) }));
  assert.deepEqual(classer(L).map((x) => x.id), ["exact", "inconnu", "partiel"]);
});
Deno.test("locatif : le DPE est un risque à part, la rentabilité reste au simulateur", async () => {
  const p: Criteres = { zones: c("51"), budget_max: c(150000), type_bien: c("appartement"), rendement_min: c(7) };
  const r = await rechercher("locatif", p, [], null, () => Promise.resolve({ biens: [B({ type: "appartement", prix: 100000, dpe: "G" })], lus: 1, total: 1, plafonne: false, suite: null }), appelGeo, JOUR);
  assert.equal(r.biens[0].avis.note, 100); assert.equal(r.biens[0].avis.groupe, "verifier"); assert.match(r.biens[0].avis.attention[0], /DPE G : location interdite/); assert.deepEqual(r.nonCompares, ["Rendement brut minimum"]);
});
Deno.test("lieux : villes, codes, départements, arrondissements, et noms inconnus signalés", async () => {
  const noms = async (t: string) => { const r = await lireLieux(t, appelGeo); return [r.lieux.map((l) => l.departement || l.communes!.join("+")).join(" "), r.inconnus.join("|"), r.autour]; };
  assert.deepEqual(await noms("Reims, Tinqueux"), ["51454 51573", "", false]); assert.deepEqual(await noms("à Reims et ses alentours"), ["51454", "", true]); assert.deepEqual(await noms("Reims centre-ville ou la Marne"), ["51454 51", "", false]);
  assert.deepEqual(await noms("51100"), ["51454", "", false]); assert.deepEqual(await noms("Reims (51)"), ["51454", "", false]); assert.deepEqual(await noms("51"), ["51", "", false]); assert.deepEqual(await noms("Paris 11e, Lyon 3"), ["75111 69383", "", false]);
  assert.deepEqual(await noms("Vienne"), ["38544", "", false]); assert.deepEqual(await noms("département de la Vienne"), ["86", "", false]); assert.deepEqual(await noms("Vienne (86)"), ["86", "", false]); assert.deepEqual(await noms("Le Mans"), ["72181", "", false]);
  assert.deepEqual(await noms("St Etienne"), ["42218", "", false]); assert.deepEqual(await noms("Saint-Denis (974)"), ["97411", "", false]); assert.deepEqual(await noms("Reimz, Paris 25"), ["", "Reimz|Paris 25", false]);
});
Deno.test("types de bien écrits librement", () => {
  assert.deepEqual(lireTypes("Studio ou T2"), { types: ["appartement"], autres: false }); assert.deepEqual(lireTypes("maison, pas d'appartement"), { types: ["maison"], autres: false }); assert.deepEqual(lireTypes("Immeuble de rapport, local commercial"), { types: ["immeuble"], autres: true }); assert.deepEqual(lireTypes("terrain").types, []);
});

const L = (x = {}) => ({ id: "a1", title: "", property_type: "maison", price: 240000, surface: 95, rooms: 5, bedrooms: 3, works_needed: "none", outdoor_space: "jardin", dpe_letter: "D", commune: { code: "51454", name: "Reims" }, photos: [], sources: [], ...x });
function banc(criteres: Criteres | null, donnees: unknown[] | ((q: URLSearchParams) => unknown), parcours: Parcours | null = "residence", suivant: string | null = null) {
  const vus: URLSearchParams[] = [], memoire = suivisMemoire();
  const appel = ((u: string) => { if (u.startsWith("https://geo.")) return Promise.resolve(geo(u)); const q = new URL(u).searchParams; vus.push(q); return Promise.resolve(Response.json(Array.isArray(donnees) ? { data: donnees, total: donnees.length, next_cursor: suivant } : donnees(q))); }) as unknown as typeof fetch;
  const go = async (corps: unknown) => { const r = await traiter(new Request("https://f.test", { method: "POST", headers: { origin: "https://s.fr", authorization: "Bearer x" }, body: JSON.stringify(corps) }), { origines: ["https://s.fr"], testeurs: ["a@b.fr"], cle: "k", droits, utilisateur: () => Promise.resolve({ id: "u1", email: "a@b.fr" }), projet: (u, id) => Promise.resolve(u === "u1" && id === "p1" && criteres ? { parcours, criteres } : null), ...memoire, appel }); return { statut: r.status, d: await r.json() }; };
  return { vus, go };
}
Deno.test("recherche : critères du projet traduits en filtres, selon leur importance", async () => {
  const { vus, go } = banc({ ...PROJET, surface_min: c(80), pieces_min: c(4, "important"), surface_max: c(120, "souhaite") }, [L()]);
  const { d } = await go({ projet: "p1", prixMax: 9e6 }), q = vus[0];
  assert.equal(vus.length, 1); assert.equal(q.get("limit"), "20"); assert.equal(q.get("commune"), "51454"); assert.equal(q.get("max_price"), "250000"); assert.equal(q.get("min_surface"), "80"); assert.equal(q.get("min_rooms"), "3"); assert.equal(q.has("max_surface"), false); assert.equal(q.get("property_type"), "maison"); assert.equal(q.get("viager"), "exclude");
  assert.equal(d.biens[0].avis.groupe, "exact"); assert.deepEqual(d.lieux, ["Reims (51)"]); assert.deepEqual(d.elargi, []);
});
Deno.test("élargir : proposé si peu de résultats, appliqué sur accord, noté selon les critères de départ", async () => {
  const { vus, go } = banc({ ...PROJET, surface_min: c(80) }, [L({ price: 270000 })]);
  const a = (await go({ projet: "p1" })).d; assert.deepEqual(a.propositions.map((x: { cle: string }) => x.cle), ["budget", "rayon", "surface", "types"]);
  const b = (await go({ projet: "p1", elargir: ["budget", "rayon", "types", "x"] })).d, q = vus[1];
  assert.equal(q.get("max_price"), "275000"); assert.equal(q.get("radius_m"), "10000"); assert.equal(q.get("min_surface"), "80"); assert.equal(q.get("property_type"), "appartement,maison"); assert.equal(b.biens[0].avis.groupe, "partiel"); assert.equal(b.elargi.length, 3); assert.deepEqual(b.propositions.map((x: { cle: string }) => x.cle), ["surface"]);
});
Deno.test("plusieurs lieux : jamais plus de 20 annonces par recherche, doublons retirés, suite par lieu", async () => {
  const { vus, go } = banc({ ...PROJET, zones: c("Reims, Tinqueux, Marne"), rayon: c(5) }, (q) => ({ data: [L(), L({ id: q.get("departement") || q.get("lon") })], total: 9, next_cursor: q.has("departement") ? null : "s" + q.get("lon") }));
  const { d } = await go({ projet: "p1" }); assert.equal(vus.length, 3); assert.ok(vus.every((q) => q.get("limit") === "6")); assert.equal(d.biens.length, 4); assert.equal(d.total, null); assert.deepEqual(d.suite, ["s4.03", "s3.99", null]);
  await go({ projet: "p1", suite: d.suite }); assert.equal(vus.length, 5); assert.equal(vus[3].get("cursor"), "s4.03");
});
Deno.test("refus clairs, sans consommer d'annonce", async () => {
  const essai = async (cr: Criteres | null, p: "residence" | "autre" | null, id: unknown, st: number, mot: RegExp) => { const { vus, go } = banc(cr, [], p), r = await go({ projet: id }); assert.equal(r.statut, st); assert.match(r.d.erreur.message, mot); assert.equal(vus.length, 0); };
  await essai(PROJET, "residence", "p2", 404, /n'existe plus/); await essai(PROJET, "residence", 5, 404, /n'existe plus/); await essai(PROJET, "autre", "p1", 422, /pas encore sa recherche/); await essai(PROJET, null, "p1", 422, /type de projet/);
  await essai({ zones: c("Reims") }, "residence", "p1", 422, /budget maximum, type de bien/); await essai({ ...PROJET, zones: c("Reims", "indispensable", "deduit") }, "residence", "p1", 422, /Confirmez/); await essai({ ...PROJET, zones: c("Reimz") }, "residence", "p1", 422, /Reimz/); await essai({ ...PROJET, type_bien: c("Terrain") }, "residence", "p1", 422, /appartements/);
});
Deno.test("écartés comptés à part", async () => {
  const { go } = banc({ ...PROJET, redhibitoires: c("gros travaux", "redhibitoire") }, [L(), L({ id: "a2", works_needed: "heavy" })]), { d } = await go({ projet: "p1" });
  assert.equal(d.biens.length, 1); assert.deepEqual(d.ecartes, { travaux: 1 }); assert.equal(d.lus, 2);
});
const U = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
Deno.test("garder, annoter, écarter : enregistré par projet, sans copier l'annonce", async () => {
  const { go, vus } = banc(PROJET, [L({ id: U(1) }), L({ id: U(2) })]), s = (x: unknown) => go({ projet: "p1", action: "suivre", ...x as object });
  assert.deepEqual((await s({ bien: U(1), statut: "favori" })).d.suivi, { ref: U(1), statut: "favori", commentaire: "", loyer: null });
  assert.deepEqual((await s({ bien: U(1), loyer: 850 })).d.suivi.loyer, 850); assert.deepEqual((await s({ bien: U(1), commentaire: " Visite lundi " })).d.suivi, { ref: U(1), statut: "favori", commentaire: "Visite lundi", loyer: 850 });
  await s({ bien: U(2), statut: "ecarte" }); assert.equal(vus.length, 0, "aucune annonce lue");
  const r = (await go({ projet: "p1" })).d; assert.deepEqual(r.biens.map((b: Bien) => b.id), [U(1)]); assert.equal(r.masques, 1); assert.equal(r.favoris.length, 1);
  await s({ bien: null, statut: null }); assert.equal((await go({ projet: "p1" })).d.masques, 0); await s({ bien: U(1), statut: null }); assert.equal((await go({ projet: "p1" })).d.favoris.length, 0);
});
Deno.test("suivi : demandes refusées", async () => {
  const { go } = banc(PROJET, []), st = async (x: object) => (await go({ projet: "p1", action: "suivre", bien: U(1), statut: "favori", ...x })).statut;
  assert.equal(await st({ projet: "p2" }), 404); assert.equal(await st({ bien: "../x" }), 400); assert.equal(await st({ statut: "autre" }), 400); assert.equal(await st({ statut: undefined }), 400); assert.equal(await st({ loyer: -5 }), 422); assert.equal(await st({ commentaire: "a".repeat(1001) }), 422); assert.equal((await go({ projet: "p1", action: "x" })).statut, 400);
  for (let i = 1; i <= DROITS.favoris_max; i++) assert.equal(await st({ bien: U(i) }), 200);
  assert.equal(await st({ bien: U(99) }), 409); assert.equal(await st({ bien: U(3), commentaire: "ok" }), 200);
});
Deno.test("favoris relus : note du projet, annonce disparue signalée, projet incomplet sans note", async () => {
  const appels: string[] = [];
  const m = suivisMemoire(); await m.suivre("u1", "p1", { ref: U(1), statut: "favori", commentaire: "", loyer: null }); await m.suivre("u1", "p1", { ref: U(2), statut: "favori", commentaire: "", loyer: null });
  const lire = async (criteres: Criteres) => { const r = await traiter(new Request("https://f.test", { method: "POST", headers: { origin: "https://s.fr", authorization: "Bearer x" }, body: JSON.stringify({ projet: "p1", action: "favoris" }) }), { origines: ["https://s.fr"], testeurs: ["a@b.fr"], cle: "k", droits, utilisateur: () => Promise.resolve({ id: "u1", email: "a@b.fr" }), projet: () => Promise.resolve({ parcours: "residence", criteres }), ...m,
    appel: ((u: string) => { if (u.startsWith("https://geo.")) return Promise.resolve(geo(u)); appels.push(u); return Promise.resolve(u.endsWith(U(1)) ? Response.json({ ...L({ id: U(1) }), description: "Appelez le 06 12 34 56 78" }) : new Response("{}", { status: 404 })); }) as unknown as typeof fetch }); return (await r.json()).favoris; };
  const f = await lire(PROJET); assert.equal(appels.length, 2); assert.equal(f[0].bien, null); assert.equal(f[1].bien.avis.note, 100); assert.match(f[1].bien.texte, /téléphone retiré/);
  assert.equal((await lire({ zones: c("Reims") }))[1].bien.avis, null);
});

Deno.test("parcours : chacun ses questions et son essentiel", () => {
  assert.ok(concerne("terrain_min", "terrain") && !concerne("pieces_min", "terrain") && !concerne("type_bien", "terrain")); assert.ok(concerne("chambres_min", "secondaire") && !concerne("chambres_min", "locatif")); assert.ok(!concerne("budget_max", "vente") && concerne("prix_souhaite", "vente")); assert.ok(concerne("surface_min", null) && !concerne("activite", null) && !concerne("inconnu", "pro"));
  assert.equal(nomDe("zones", "vente"), "Lieu du bien"); assert.equal(nomDe("zones", "locatif"), "Lieux recherchés");
  const z = { zones: c("Reims") }, m = (p: Parcours, x: Criteres) => bilan(p, x).manque.join();
  assert.equal(m("terrain", z), "budget_max"); assert.equal(m("vente", z), "type_bien,surface_bien"); assert.equal(m("pro", z), "type_bien,operation"); assert.equal(m("patrimoine", z), "budget_max,type_bien");
  assert.equal(m("pro", { ...z, operation: c("location") }), "type_bien,loyer_max"); assert.equal(m("pro", { ...z, operation: c("achat") }), "type_bien,budget_max");
});
Deno.test("aucune annonce disponible : dit clairement, sans appel au fournisseur", async () => {
  const pro = { zones: c("Reims"), type_bien: c("Boutique"), operation: c("location"), loyer_max: c(1500) }, { go, vus } = banc(pro, [], "pro"), r = await go({ projet: "p1" });
  assert.equal(r.statut, 422); assert.match(r.d.erreur.message, /Aucune annonce de location/); assert.equal(vus.length, 0); assert.match(bilan("pro", pro).sansAnnonce!, /location/); assert.equal(bilan("pro", { ...pro, operation: c("location", "indispensable", "deduit") }).sansAnnonce, null);
  const o = await banc({ ...PROJET, type_bien: c("Appartement") }, [], "pro").go({ projet: "p1" }); assert.match(o.d.erreur.message, /operation|achat ou location/); // essentiel différent
  const t = await banc({ ...PROJET, type_bien: c("Maison"), operation: c("achat") }, [], "pro").go({ projet: "p1" }); assert.match(t.d.erreur.message, /bureaux, les locaux/);
});
Deno.test("terrain : filtres propres, et jamais dit constructible", async () => {
  const { go, vus } = banc({ zones: c("Reims"), budget_max: c(90000), terrain_min: c(500), constructible: c("oui"), viabilise: c("oui", "souhaite") }, [L({ property_type: "terrain", price: 80000, surface: null, surface_terrain: 640, rooms: null, bedrooms: null, dpe_letter: null, works_needed: null, outdoor_space: null })], "terrain");
  const { d } = await go({ projet: "p1" }), q = vus[0], b = d.biens[0]; assert.equal(q.get("property_type"), "terrain"); assert.equal(q.get("min_surface_terrain"), "500"); assert.equal(q.has("min_surface"), false); assert.equal(q.get("non_constructible"), "exclude");
  assert.equal(b.prixM2, 125); assert.equal(b.avis.note, 100); assert.equal(b.avis.groupe, "verifier"); assert.equal(b.avis.criteres.find((x: { cle: string }) => x.cle === "constructible").statut, "inconnu"); assert.deepEqual(b.avis.donnees.manque, ["photo", "position précise"]);
  assert.match(d.remarques.join(), /certificat d'urbanisme/); assert.deepEqual(d.nonCompares, ["Terrain viabilisé"]);
});
Deno.test("local professionnel : types du fournisseur, noms lisibles, fonds de commerce signalé", async () => {
  assert.deepEqual(lireTypes("Entrepôt ou atelier", "pro").types, ["local_activite"]); assert.deepEqual(lireTypes("fonds de commerce", "pro"), { types: ["fonds_de_commerce"], autres: false }); assert.deepEqual(lireTypes("restaurant", "pro").types, ["local_commercial"]); assert.deepEqual(lireTypes("local professionnel", "pro").types, ["bureau", "local_commercial", "local_activite"]); assert.deepEqual(lireTypes("maison", "pro"), { types: [], autres: true });
  assert.deepEqual(lireTypes("appartement avec parking", "patrimoine").types, ["appartement"]); assert.deepEqual(lireTypes("parking", "patrimoine").types, ["parking"]); assert.deepEqual(lireTypes("parking").types, []);
  const { go, vus } = banc({ zones: c("Reims"), budget_max: c(200000), type_bien: c("restaurant, fonds de commerce"), operation: c("achat"), surface_min: c(6000) }, [L({ property_type: "local_activite", price: 1000 }), L({ id: "f", property_type: "fonds_de_commerce", price: 150000, surface: 6500 })], "pro"), { d } = await go({ projet: "p1" });
  assert.equal(vus[0].get("property_type"), "local_commercial,fonds_de_commerce"); assert.equal(vus[0].get("min_surface"), "6000"); assert.match(d.remarques.join(), /Extraction/); assert.match(d.biens[0].avis.attention.join(), /murs ne sont pas compris/); assert.equal(d.biens[1].type, "local d'activité"); assert.ok(!d.biens[0].avis.donnees.manque.includes("pièces"));
});
Deno.test("vente : annonces comparables et prix demandés, seulement s'il y en a assez", async () => {
  const p = { zones: c("Reims"), type_bien: c("Appartement"), surface_bien: c(60), prix_souhaite: c(200000) }, a = (n: number, m2: number, s = 60) => L({ id: "v" + n, property_type: "appartement", surface: s, price: m2 * s, price_per_sqm: m2 });
  const { go, vus } = banc(p, [a(1, 3000), a(2, 3200), a(3, 3400), a(4, 3600), a(5, 3800), a(6, 9000, 90)], "vente"), { d } = await go({ projet: "p1" });
  assert.equal(vus[0].get("min_surface"), "48"); assert.equal(vus[0].get("max_surface"), "72"); assert.equal(vus[0].has("max_price"), false); assert.deepEqual(d.repere, { annonces: 5, bas: 3200, milieu: 3400, haut: 3600, surface: 60 }); assert.equal(d.biens.at(-1).avis.groupe, "partiel");
  assert.equal(repere(d.biens.slice(0, 4), 60), null); assert.equal((await banc(PROJET, [L()]).go({ projet: "p1" })).d.repere, null);
});

Deno.test("analyses récentes : chiffres connus seulement, une par bien, les 20 dernières, rien d'un autre projet", async () => {
  const { go } = banc(PROJET, []), a = (x: object) => go({ projet: "p1", action: "analyse", bien: U(1), type: "maison", ville: "Reims", chiffres: { prix: 200000, cashflow: -120.456, secret: 1 }, ...x });
  assert.deepEqual((await a({ description: "texte de l'annonce" })).statut, 200);
  const lire = async () => (await go({ projet: "p1", action: "analyses" })).d.analyses;
  const { date, ...une } = (await lire())[0]; assert.ok(date); assert.deepEqual(une, { ref: U(1), type: "maison", ville: "Reims", chiffres: { prix: 200000, cashflow: -120.46 } });
  for (const x of [{ bien: "x" }, { chiffres: null }, { chiffres: { prix: 0 } }]) assert.deepEqual((await a(x)).statut, 400);
  assert.deepEqual((await a({ projet: "autre" })).statut, 404);
  for (let i = 1; i <= 25; i++) await a({ bien: U(i) });
  const L = await lire(); assert.deepEqual([L.length, L[0].ref], [20, U(25)]);
});

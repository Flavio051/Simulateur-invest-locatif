// deno test supabase/functions/portefeuille — fournisseur, ventes et adresses inventés (ceux de la démonstration), aucun appel réseau
import assert from "node:assert/strict";
import { fournisseur } from "../../../demo/annonces.ts";
import { coffre, coffreVide } from "../../../demo/portefeuille.ts";
import { HORLOGE, lienDe, SUIVIS } from "../../../demo/suivis.ts";
import { DROITS } from "../../../tests/droits-memoire.ts";
import { type Cible, comparer, lireVentes, marche, type Vente } from "../_shared/dvf.ts";
import { portefeuillePourIA } from "../_shared/portefeuille.ts";
import { adresseNue, derouler, type Evenement, type Identite, lireHistorique, mesurer, nouveaux, rapprocher } from "../_shared/suivi.ts";
import { type Services, traiter } from "./traiter.ts";

const M = "2026-12-20T10:00:00.000Z", ev = (le: string, genre: Evenement["genre"], prix: number | null = null, avant: number | null = null, x: Partial<Evenement> = {}): Evenement => ({ le: le + "T08:00:00.000Z", genre, prix, prix_avant: avant, site: "", source: "regroupe-immo", ref: "a", certitude: "confirme", cle: [genre, le, "", prix ?? ""].join("|"), ...x });
const resume = (L: Evenement[]) => L.map((e) => `${e.le.slice(0, 10)} ${e.genre}${e.prix ? " " + e.prix : ""}${e.certitude === "reconstruit" ? " ~" : ""}`);

Deno.test("historique : prix datés par le fournisseur, une baisse vue sur deux sites compte une fois", () => {
  const p = (at: string, o: number, n: number, name: string) => ({ at, kind: "price", old_price: o, new_price: n, source: { name } });
  const L = lireHistorique({ fiche: { price: 180000, on_sale_since: "2026-09-01T08:00:00Z", last_seen_at: M }, historique: { events: [p("2026-10-01T08:00:00Z", 200000, 190000, "A"), p("2026-10-04T08:00:00Z", 200000, 190000, "B"), p("2026-11-01T08:00:00Z", 190000, 180000, "A"), { at: "2026-09-20T08:00:00Z", kind: "new_portal", source: { name: "B" } }], price_series: [{ source: { name: "A" }, points: [{ at: "2026-09-01T08:00:00Z", price: 200000 }] }] } }, "regroupe-immo", "a", M);
  assert.deepEqual(resume(L), ["2026-09-01 publication", "2026-09-01 prix_initial 200000", "2026-09-20 site", "2026-10-01 baisse 190000", "2026-11-01 baisse 180000"]);
  const b = mesurer(L, { prix: 180000, etat: "en_vente" }, M);
  assert.equal(b.initial, 200000); assert.equal(b.variation, -20000); assert.equal(b.pct, -10); assert.equal(b.baisses, 2); assert.equal(b.jours, 110); assert.equal(b.points.length, 3);
});
Deno.test("historique : rien n'est inventé avant la première observation, et ce qui est déduit est marqué", () => {
  assert.deepEqual(resume(lireHistorique({ fiche: { price: 100000 }, historique: null }, "f", "a", M)), ["2026-12-20 prix_initial 100000"]); // aucune date connue : le suivi commence aujourd'hui, sans publication
  assert.deepEqual(resume(lireHistorique({ fiche: { price: 95000, price_history: [{ observed_at: "2026-12-01T08:00:00Z", price: 100000 }], last_seen_at: M }, historique: null }, "f", "a", M)), ["2026-12-01 publication", "2026-12-01 prix_initial 100000", "2026-12-20 baisse 95000 ~"]);
  assert.deepEqual(resume(lireHistorique({ fiche: { price: null, on_sale_since: "2027-05-01T00:00:00Z" }, historique: { events: "x" } }, "f", "a", M)), []); // date future, contenu illisible
  const R = lireHistorique({ fiche: { price: 90000, first_seen_at: "2026-10-01T08:00:00Z", delisted_at: "2026-12-10T08:00:00Z" }, historique: null }, "f", "a", M);
  assert.equal(R.at(-1)!.genre, "retrait"); assert.equal(mesurer(R, { prix: 90000, etat: "retire" }, M).jours, 70); // le compteur s'arrête au retrait
});
Deno.test("relecture : un événement déjà connu ne revient pas, un prix constaté puis daté n'est compté qu'une fois", () => {
  const connus = [ev("2026-10-01", "publication"), ev("2026-10-01", "prix_initial", 100000), ev("2026-12-10", "baisse", 95000, 100000, { certitude: "reconstruit" })];
  assert.equal(nouveaux([ev("2026-10-02", "publication"), ev("2026-10-01", "prix_initial", 100000), ev("2026-12-08", "baisse", 95000, 100000)], connus, "en_vente", false, M).length, 0);
  assert.deepEqual(nouveaux([ev("2026-10-01", "publication")], connus, "retire", false, M).map((e) => e.genre), ["remise"]);
});
Deno.test("prix saisis à la main : la baisse se déduit des dates, même saisies dans le désordre", () => {
  const L = derouler([ev("2026-11-01", "releve", 90000), ev("2026-09-01", "prix_initial", 100000), ev("2026-10-01", "releve", 105000)]);
  assert.deepEqual(L.map((e) => [e.genre, e.prix_avant]), [["prix_initial", null], ["hausse", 100000], ["baisse", 105000]]);
});
Deno.test("même bien : certain pour la même annonce seulement, sinon une ressemblance à confirmer", () => {
  const a: Identite = { type: "appartement", commune: "51454", adresse: "4 rue X", lon: 4.03, lat: 49.25, precision: "point", surface: 62, terrain: null, pieces: 3, etage: 3, annee: 1974, dpe: "D", photo: "", prix: 165000, cles: ["f:1", adresseNue("https://www.site.fr/annonce/12/?utm_source=x")] };
  assert.equal(rapprocher(a, { ...a, cles: ["site.fr/annonce/12"] }).niveau, "certain");
  assert.equal(rapprocher(a, { ...a, cles: ["f:2"], prix: 168000 }).niveau, "probable");
  assert.equal(rapprocher(a, { ...a, cles: [], adresse: "", lon: null, lat: null, precision: "", etage: null, annee: null, prix: 250000 }).niveau, "possible"); // deux logements identiques d'une même résidence
  for (const x of [{ type: "maison" }, { commune: "75111" }, { surface: 80 }, { etage: 1, adresse: "9 rue X" }]) assert.equal(rapprocher(a, { ...a, cles: [], ...x }).niveau, "non", JSON.stringify(x));
  assert.equal(adresseNue("javascript:alert(1)"), ""); assert.equal(adresseNue("https://m.site.fr/a/?id=3&fbclid=9#x"), "site.fr/a?id=3");
});

/* ---------- Ventes réelles ---------- */
const TETE = "id_mutation,date_mutation,nature_mutation,valeur_fonciere,adresse_nom_voie,id_parcelle,lot1_numero,type_local,surface_reelle_bati,nombre_pieces_principales,nature_culture,surface_terrain,longitude,latitude";
Deno.test("DVF : seules les ventes d'un seul logement comptent", () => {
  const V = lireVentes([TETE,
    '1,2025-03-01,Vente,100000,"RUE A, B",p1,1,Appartement,40,2,,,4.03,49.25', "1,2025-03-01,Vente,100000,RUE A,p1,2,Dépendance,,0,,,4.03,49.25", // cave comprise
    "2,2025-03-02,Vente,300000,RUE A,p2,1,Appartement,40,2,,,4.03,49.25", "2,2025-03-02,Vente,300000,RUE A,p2,2,Appartement,60,3,,,4.03,49.25", // deux logements
    "3,2025-03-03,Vente,200000,RUE C,p3,,Maison,100,4,sols,300,4.03,49.25", "3,2025-03-03,Vente,200000,RUE C,p3,,Maison,100,4,jardins,200,4.03,49.25", // une maison sur deux natures de sol
    "4,2025-03-04,Echange,100000,RUE D,p4,1,Appartement,40,2,,,4.03,49.25", "5,2025-03-05,Vente,,RUE E,p5,1,Appartement,40,2,,,,", "6,2025-03-06,Vente,150000,RUE F,p6,1,Local industriel. commercial ou assimilé,40,0,,,,",
  ].join("\n"));
  assert.deepEqual(V.map((v) => [v.id, v.type, v.prix, v.terrain, v.voie]), [["1", "appartement", 100000, null, "RUE A, B"], ["3", "maison", 200000, 500, "RUE C"]]);
  assert.throws(() => lireVentes("a,b\n1,2"), /colonne absente/);
});
const cible: Cible = { type: "appartement", commune: "51454", surface: 50, point: { lon: 4.03, lat: 49.25 } };
const vente = (i: number, x: Partial<Vente> = {}): Vente => ({ id: String(i), le: `2025-0${1 + i % 9}-10`, prix: 100000 + i * 1000, surface: 50, pieces: 2, terrain: null, voie: "RUE A", lon: 4.03, lat: 49.25, type: "appartement", ...x });
Deno.test("DVF : médiane, rayon et fourchette ; pas de chiffre sous cinq ventes", () => {
  const m = comparer([...Array.from({ length: 12 }, (_, i) => vente(i)), vente(20, { prix: 5000 }), vente(21, { surface: 120, prix: 240000 }), vente(22, { type: "maison" })], cible);
  assert.equal(m.etat, "ok"); assert.equal(m.nombre, 12); assert.equal(m.rayon, 300); assert.equal(m.mediane, 2110); assert.equal(m.estimation!.fiabilite, "faible"); assert.ok(m.estimation!.bas < m.estimation!.milieu && m.estimation!.milieu < m.estimation!.haut);
  const peu = comparer([vente(1), vente(2)], cible); assert.equal(peu.etat, "peu"); assert.equal(peu.mediane, null); assert.equal(peu.estimation, null); assert.match(peu.message, /^Seulement 2 ventes/);
  assert.equal(comparer([], cible).etat, "peu"); assert.ok(m.limites.some((l) => /ne donne pas la variation de valeur/.test(l)));
});
Deno.test("DVF : zones et types non couverts, et panne jamais prise pour une absence de ventes", async () => {
  const jamais = (() => { throw new Error("appel interdit"); }) as unknown as typeof fetch;
  for (const x of [{ type: "terrain" }, { commune: "67482" }, { commune: "57463" }, { commune: "" }]) assert.equal((await marche({ ...cible, ...x }, jamais)).etat, "absent");
  assert.equal((await marche(cible, (() => Promise.resolve(new Response("", { status: 500 }))) as unknown as typeof fetch)).etat, "panne");
  assert.equal((await marche({ ...cible, commune: "75056", point: null }, jamais)).etat, "absent"); // Paris sans arrondissement
});

/* ---------- La fonction ---------- */
function banc(o: Partial<Services> = {}) {
  HORLOGE.ancre = Date.parse(M); HORLOGE.decalage = 0; HORLOGE.maintenant = () => Date.parse(M) + HORLOGE.decalage * 864e5; const vus: string[] = [], iso = () => new Date(HORLOGE.maintenant()).toISOString(), c = coffreVide();
  const s: Services = {
    origines: ["https://site.test"], testeurs: ["moi@exemple.fr"], cle: "cle", maintenant: iso, droits: () => Promise.resolve(DROITS), projets: (u) => Promise.resolve(u === "u1" ? [{ id: "p1", nom: "Reims" }] : []), ...coffre(c, iso),
    utilisateur: (t) => Promise.resolve(t === "moi" ? { id: "u1", email: "moi@exemple.fr" } : t === "autre" ? { id: "u2", email: "autre@exemple.fr" } : null),
    appel: ((u: string) => { vus.push(u); return fournisseur(u); }) as unknown as typeof fetch, ...o,
  };
  // deno-lint-ignore no-explicit-any
  const go = async (corps: unknown, jeton = "moi"): Promise<any> => { const r = await traiter(new Request("https://f.test", { method: "POST", headers: { origin: "https://site.test", authorization: "Bearer " + jeton }, body: JSON.stringify(corps) }), s); return { statut: r.status, ...await r.json() }; };
  return { go, vus, c };
}
Deno.test("ajouter par lien : bien créé avec son historique, sans texte d'annonce ; le même lien ne crée pas de doublon", async () => {
  const { go, c } = banc(), r = await go({ action: "ajouter", url: lienDe(1) + "?utm_source=x", projet: "p1" });
  assert.equal(r.statut, 200); assert.equal(r.ajoute, true); assert.equal(r.bien.prix, 165000); assert.equal(r.bien.bilan.initial, 189000); assert.equal(r.bien.bilan.baisses, 3); assert.equal(r.bien.bilan.jours, 118); assert.equal(r.bien.projet_id, "p1"); assert.equal(r.annonces[0].liens.length, 2); assert.equal(r.direct.photos.length, 3);
  assert.equal(r.alertes.length, 0); assert.ok(!JSON.stringify(c).includes("Annonce inventée pour")); // ni alerte sur le passé, ni description copiée
  const encore = await go({ action: "ajouter", url: lienDe(1) + "-1" }); assert.equal(encore.deja, true); assert.equal(encore.bien.id, r.bien.id); assert.equal(c.biens.length, 1);
  assert.equal((await go({ action: "ajouter", ref: SUIVIS[0].id })).deja, true); assert.equal((await go({ action: "ajouter", url: "pas un lien" })).statut, 422);
  assert.equal((await go({ action: "ajouter", ref: SUIVIS[1].id, projet: "p9" })).statut, 404);
});
Deno.test("lien inconnu : rien n'est enregistré, la personne complète à la main", async () => {
  const { go, c } = banc(), url = "https://www.portail.fr/annonce/99"; let r = await go({ action: "ajouter", url }); assert.equal(r.inconnue, true); assert.equal(c.biens.length, 0);
  r = await go({ action: "ajouter", url, saisie: { type: "appartement", ville: "Reims", surface: 50, prix: 140000, prix_le: "2026-11-02" } });
  assert.equal(r.bien.origine, "manuel"); assert.equal(r.bien.commune, "51454"); assert.equal(r.evenements[0].certitude, "saisi"); assert.equal(r.evenements[0].le.slice(0, 10), "2026-11-02"); assert.equal(r.bien.bilan.depuis, null); // la date de publication n'est pas connue : elle reste vide
  assert.equal((await go({ action: "ajouter", url: url + "?utm_medium=z" })).deja, true);
  for (const x of [{ prix_le: "2027-02-01" }, { prix_le: "2026-02-31" }, { surface: -4 }, { type: "château" }, { ville: "" }]) assert.equal((await go({ action: "ajouter", saisie: { type: "maison", ville: "Reims", prix: 1000, ...x } })).statut, 422, JSON.stringify(x));
});
Deno.test("suivi : nouvelle baisse et retrait signalés une seule fois, retrait jamais présenté comme une vente", async () => {
  const { go } = banc(), a = (await go({ action: "ajouter", ref: SUIVIS[0].id })).bien.id, lyon = (await go({ action: "ajouter", ref: SUIVIS[4].id })).bien.id;
  assert.equal((await go({ action: "relire" })).relus, 0); // lecture de moins de 12 heures
  HORLOGE.decalage = 11; let r = await go({ action: "relire" }); assert.equal(r.relus, 2);
  assert.deepEqual(r.alertes.map((x: { bien: string; genre: string; prix: number }) => [x.bien, x.genre, x.prix]).sort(), [[a, "baisse", 159000], [lyon, "retrait", 232000]].sort());
  const l = r.biens.find((b: { id: string }) => b.id === lyon); assert.equal(l.etat, "retire"); assert.equal(l.bilan.jours, 19); assert.ok(!/vendu/i.test(JSON.stringify(r)));
  r = await go({ action: "relire", bien: a }); assert.equal(r.nouveaux, 0); assert.equal(r.bien.bilan.pct, -15.9); await go({ action: "vues" }); assert.ok((await go({ action: "liste" })).alertes.every((x: { vu: boolean }) => x.vu));
  HORLOGE.decalage = 0;
});
Deno.test("alertes : seules celles demandées ; remise en ligne sur un autre site", async () => {
  const { go } = banc(), id = (await go({ action: "ajouter", ref: SUIVIS[3].id })).bien.id; assert.equal((await go({ action: "ouvrir", bien: id })).bien.etat, "retire");
  await go({ action: "modifier", bien: id, x: { alertes: ["portail", "inconnue"] } }); HORLOGE.decalage = 7;
  const r = await go({ action: "relire", bien: id }); HORLOGE.decalage = 0;
  assert.deepEqual(r.alertes.map((x: { genre: string; site: string }) => [x.genre, x.site]), [["remise", "Immo Démonstration"]]); assert.equal(r.bien.etat, "en_vente"); assert.equal(r.bien.prix, 71500);
});
Deno.test("deux annonces du même bien : proposées, réunies seulement avec l'accord de la personne", async () => {
  const { go, c } = banc(), a = (await go({ action: "ajouter", ref: SUIVIS[0].id })).bien.id, r = await go({ action: "ajouter", ref: SUIVIS[1].id }), b = r.bien.id;
  assert.notEqual(a, b); assert.equal(r.ressemblants[0].id, a); assert.equal(r.ressemblants[0].niveau, "probable"); assert.equal(c.biens.length, 2);
  assert.equal((await go({ action: "differents", bien: b, autre: a })).ressemblants.length, 0); assert.equal((await go({ action: "ouvrir", bien: a })).ressemblants.length, 0);
  const f = await go({ action: "fusionner", bien: a, autre: b }); assert.equal(f.annonces.length, 2); assert.equal(c.biens.length, 1); assert.equal(f.annonces.find((x: { ref: string }) => x.ref === SUIVIS[1].id).confiance, "probable");
  assert.equal(f.evenements.filter((e: { genre: string }) => e.genre === "publication").length, 1); assert.equal(f.evenements.filter((e: { genre: string }) => e.genre === "annonce").length, 1); assert.equal(f.bien.prix, 165000); assert.equal(f.bien.bilan.initial, 189000);
  const d = await go({ action: "detacher", bien: a, annonce: f.annonces.find((x: { ref: string }) => x.ref === SUIVIS[1].id).id }); assert.equal(d.annonces.length, 1); assert.ok(!d.evenements.some((e: { genre: string }) => e.genre === "annonce"));
  const maison = (await go({ action: "ajouter", ref: SUIVIS[2].id })).bien.id; assert.equal((await go({ action: "fusionner", bien: a, autre: maison })).statut, 409);
  const ch = await go({ action: "chercher_annonces", bien: a }); assert.equal(ch.candidats[0].ref, SUIVIS[1].id); assert.equal((await go({ action: "rattacher", bien: a, ref: SUIVIS[1].id })).annonces.length, 2);
});
Deno.test("bien saisi à la main : prix datés, agence, retrait, suppression", async () => {
  const { go } = banc(), id = (await go({ action: "ajouter", saisie: { type: "appartement", ville: "Reims", surface: 40, prix: 100000, prix_le: "2026-10-01" } }, "autre")).bien.id;
  let r = await go({ action: "evenement", bien: id, genre: "releve", prix: 95000, le: "2026-11-01" }, "autre"); assert.equal(r.evenements[0].genre, "baisse"); assert.equal(r.bien.prix, 95000);
  assert.equal((await go({ action: "evenement", bien: id, genre: "releve", prix: 95000, le: "2026-11-01" }, "autre")).statut, 409); assert.equal((await go({ action: "evenement", bien: id, genre: "baisse", prix: 1 }, "autre")).statut, 400);
  r = await go({ action: "evenement", bien: id, genre: "agence", site: "Agence B", le: "2026-11-05" }, "autre"); assert.equal(r.evenements[0].site, "Agence B");
  r = await go({ action: "evenement", bien: id, genre: "retrait", le: "2026-12-01" }, "autre"); assert.equal(r.bien.etat, "retire");
  r = await go({ action: "effacer_evenement", bien: id, id: r.evenements[0].id }, "autre"); assert.equal(r.bien.etat, "en_vente");
});
Deno.test("séparation des comptes, phase de test, formule", async () => {
  const { go, vus } = banc({ droits: () => Promise.resolve({ ...DROITS, biens_max: 1 }) }), id = (await go({ action: "ajouter", ref: SUIVIS[0].id })).bien.id;
  for (const action of ["ouvrir", "retirer", "modifier", "marche", "evenement"]) assert.equal((await go({ action, bien: id }, "autre")).statut, 404, action);
  assert.equal((await go({ action: "ajouter", ref: SUIVIS[2].id })).code ?? (await go({ action: "ajouter", ref: SUIVIS[2].id })).erreur.code, "limite");
  const n = vus.length; assert.equal((await go({ action: "ajouter", ref: SUIVIS[2].id }, "autre")).statut, 403); assert.equal((await go({ action: "ajouter", url: lienDe(3) }, "autre")).inconnue, true); assert.equal(vus.length, n); // aucun appel au fournisseur hors phase de test
  assert.equal((await go({ action: "liste" }, "personne")).statut, 401);
});
Deno.test("marché : gardé trente jours, effacé si la surface change", async () => {
  const { go, vus } = banc(), id = (await go({ action: "ajouter", ref: SUIVIS[0].id })).bien.id, r = await go({ action: "marche", bien: id });
  assert.equal(r.marche.etat, "ok"); assert.ok(r.marche.nombre >= 10); assert.ok(r.marche.rayon); assert.equal(typeof r.bien.ecart, "number"); assert.equal(r.marche.comparables[0].voie.startsWith("RUE"), true);
  const n = vus.length; await go({ action: "marche", bien: id }); assert.equal(vus.length, n);
  assert.equal((await go({ action: "modifier", bien: id, x: { surface: 70 } })).marche, null);
});
Deno.test("pour l'assistant : classements calculés, sources et limites, jamais de vente supposée", async () => {
  const { go, c } = banc(); for (const i of [0, 3, 4]) await go({ action: "ajouter", ref: SUIVIS[i].id }); const id = c.biens[0].id; await go({ action: "marche", bien: id });
  // deno-lint-ignore no-explicit-any
  const x = portefeuillePourIA(await coffre(c, () => M).lire("u1"), id, M) as any;
  assert.equal(x.nombre_de_biens, 3); assert.equal(x.plus_fortes_baisses[0].variation_pct, -12.7); assert.deepEqual(x.evenements_7_derniers_jours.map((e: { quoi: string }) => e.quoi), ["Baisse de prix", "Annonce retirée"]);
  assert.match(x.bien_dont_on_parle.ventes_reelles_proches.source, /DGFiP/); assert.ok(x.bien_dont_on_parle.chronologie.every((e: { source: string; certitude: string }) => e.source && e.certitude)); assert.match(x.biens.find((b: { etat: string }) => /retirée/.test(b.etat)).etat, /rien ne dit/);
  assert.equal(portefeuillePourIA({ biens: [], annonces: [], evenements: [], marches: [] }, null, M), null);
});

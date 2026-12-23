// deno test --allow-env supabase/functions/assistant
import assert from "node:assert/strict";
import { memoire } from "../../../tests/assistant-memoire.ts";
import { type Projet, type Souvenir, contextePourIA, tableau, titreDe } from "./espace.ts";
import type { Entree } from "./modele.ts";
import { type Services, traiter } from "./traiter.ts";

const cr = (champ: string, valeur: string, citation: string) => ({ champ, valeur, citation, importance: "important" });
function monde(reponses: Array<Record<string, unknown>> = [], o: Partial<Services> = {}) {
  const recu: Entree[] = [];
  const s: Services = { ...memoire(), converser: (e) => { recu.push(e); return Promise.resolve({ brut: { parcours: null, reponse: "Bien noté.", choix: [], changements: [], ...reponses[recu.length - 1] }, modele: "m", entree: 1, sortie: 1 }); }, ...o };
  // deno-lint-ignore no-explicit-any
  const dem = async (corps: unknown, jeton = "a"): Promise<any> => { const r = await traiter(new Request("https://f/", { method: "POST", headers: { origin: "https://site.fr", authorization: "Bearer " + jeton }, body: JSON.stringify(corps) }), s); return { statut: r.status, ...await r.json() }; };
  // deno-lint-ignore no-explicit-any
  return { dem, recu, ctx: (i: number) => recu[i].contexte as any };
}
const REIMS = { parcours: "locatif", titre: "Studio à Reims", changements: [cr("zones", "Reims", "à Reims"), cr("budget_max", "150000", "150 000 €")] };

Deno.test("discussion indépendante : gardée sans projet, puis rattachée, déplacée et détachée", async () => {
  const { dem, ctx } = monde([REIMS]);
  const r = await dem({ action: "message", texte: "Un studio à Reims pour 150 000 €" }), conversation = r.conversation.id;
  assert.deepEqual([r.conversation.titre, r.conversation.projet_id, r.projet.libre, r.projet.criteres.zones.valeur], ["Studio à Reims", null, true, "Reims"]);
  assert.deepEqual((await dem({ action: "ouvrir" })).projets, [], "aucun projet créé sans accord");
  assert.equal((await dem({ action: "ouvrir", conversation })).messages.length, 2);
  const A = (await dem({ action: "creer", nom: "Reims", parcours: "locatif", criteres: { budget_max: "200000" } })).projet.id, B = (await dem({ action: "creer", nom: "Lyon" })).projet.id;
  const rattachee = await dem({ action: "ranger", conversation, projet: A, reprendre: true });
  assert.deepEqual([rattachee.conversation.projet_id, rattachee.projet.criteres.zones.valeur, rattachee.projet.criteres.budget_max.valeur], [A, "Reims", 200000], "le projet garde ce qu'il savait déjà");
  await dem({ action: "message", conversation, projet: B, texte: "Et la taxe foncière ?" });
  assert.equal(ctx(1).projet?.nom, "Reims", "le projet vient de la discussion, pas du navigateur");
  assert.equal((await dem({ action: "ranger", conversation, projet: B })).projet.id, B);
  assert.deepEqual((await dem({ action: "ouvrir", projet: B })).projet.criteres, {}, "déplacer ne copie rien sans accord");
  assert.equal((await dem({ action: "ranger", conversation, projet: null })).conversation.projet_id, null);
  assert.equal((await dem({ action: "ouvrir", conversation })).messages.length, 4);
});
Deno.test("créer un projet à partir d'une discussion : informations reprises, discussion rangée dedans", async () => {
  const { dem } = monde([REIMS]), conversation = (await dem({ action: "message", texte: "Un studio à Reims pour 150 000 €" })).conversation.id;
  const r = await dem({ action: "creer", nom: "Studio", conversation });
  assert.deepEqual([r.projet.parcours, r.projet.criteres.budget_max.valeur, r.conversation.projet_id], ["locatif", 150000, r.projet.id]);
});
Deno.test("projet : tout se modifie, valeur invalide refusée, suppression avec ou sans les discussions", async () => {
  const { dem } = monde(), projet = (await dem({ action: "creer", nom: "Un", parcours: "locatif" })).projet.id;
  const p = (await dem({ action: "decrire", projet, nom: "Deux", description: "Avec ma sœur", statut: "pause", criteres: { apport: "20 000", zones: "Lille" } })).projet;
  assert.deepEqual([p.nom, p.description, p.statut, p.criteres.apport.valeur, p.criteres.zones.valeur], ["Deux", "Avec ma sœur", "pause", 20000, "Lille"]);
  assert.equal((await dem({ action: "decrire", projet, criteres: { zones: "" } })).projet.criteres.zones, undefined);
  for (const [x, st] of [[{ nom: " " }, 422], [{ statut: "vendu" }, 400], [{ criteres: { apport: "beaucoup" } }, 422]] as const) assert.equal((await dem({ action: "decrire", projet, ...x })).statut, st);
  const conversation = (await dem({ action: "message", projet, texte: "Bonjour" })).conversation.id;
  await dem({ action: "supprimer", projet });
  assert.equal((await dem({ action: "ouvrir", conversation })).conversation.projet_id, null, "la discussion reste, détachée");
  const autre = (await dem({ action: "creer" })).projet.id, c2 = (await dem({ action: "message", projet: autre, texte: "Bonjour" })).conversation.id;
  await dem({ action: "supprimer", projet: autre, discussions: true });
  assert.equal((await dem({ action: "ouvrir", conversation: c2 })).statut, 404); assert.equal((await dem({ action: "ouvrir", conversation })).statut, 200);
});
Deno.test("mémoire : décision du projet utilisée tout de suite, préférence générale seulement une fois confirmée", async () => {
  const { dem, ctx } = monde([{ memoire: [{ texte: "Écarte les rez-de-chaussée", portee: "projet", citation: "pas de rez-de-chaussée" }, { texte: "Préfère les biens sans travaux", portee: "general", citation: "jamais de travaux" }, { texte: "Aime Paris", portee: "general", citation: "j'aime Paris" }] }]);
  const projet = (await dem({ action: "creer", nom: "A" })).projet.id, autre = (await dem({ action: "creer", nom: "B" })).projet.id;
  const r = await dem({ action: "message", projet, texte: "pas de rez-de-chaussée, et jamais de travaux" });
  assert.deepEqual(r.souvenirs.map((s: Souvenir) => [s.texte, s.projet_id, s.confirme]).sort(), [["Préfère les biens sans travaux", null, false], ["Écarte les rez-de-chaussée", projet, true]].sort(), "ce qui n'est pas dit n'est pas retenu");
  await dem({ action: "message", projet, texte: "suite" });
  assert.deepEqual([ctx(1).decisions_du_projet, ctx(1).preferences_generales], [["Écarte les rez-de-chaussée"], undefined]);
  await dem({ action: "souvenir", id: r.souvenirs.find((s: Souvenir) => !s.projet_id).id });
  await dem({ action: "message", projet: autre, texte: "autre projet" });
  assert.deepEqual([ctx(2).decisions_du_projet, ctx(2).preferences_generales], [undefined, ["Préfère les biens sans travaux"]], "rien du projet A dans le projet B");
  const L = (await dem({ action: "souvenir", projet, texte: "Visite le 4" })).souvenirs, id = L.find((s: Souvenir) => s.texte === "Visite le 4").id;
  assert.ok((await dem({ action: "souvenir", id, texte: "Visite le 5" })).souvenirs.some((s: Souvenir) => s.texte === "Visite le 5"));
  assert.ok(!(await dem({ action: "oublier_souvenir", id })).souvenirs.some((s: Souvenir) => s.id === id));
});
Deno.test("longue discussion : seuls les derniers messages partent à l'IA, tout reste lisible", async () => {
  const { dem, recu } = monde(); let conversation;
  for (let i = 0; i < 20; i++) conversation = (await dem({ action: "message", conversation, texte: "message " + i })).conversation.id;
  assert.equal(recu.at(-1)!.messages.length, 24); assert.equal((await dem({ action: "ouvrir", conversation })).messages.length, 40);
});
Deno.test("discussion supprimée pendant la réponse : rien n'est écrit ailleurs", async () => {
  let couper: () => Promise<unknown> = () => Promise.resolve();
  const { dem } = monde([], { converser: async () => { await couper(); return { brut: { reponse: "Oui.", choix: [], changements: [] }, modele: "m", entree: 1, sortie: 1 }; } });
  const conversation = (await dem({ action: "message", texte: "un" })).conversation.id;
  couper = () => dem({ action: "supprimer_discussion", conversation });
  assert.equal((await dem({ action: "message", conversation, texte: "deux" })).statut, 409); assert.deepEqual((await dem({ action: "ouvrir" })).conversations, []);
});
Deno.test("titre : proposé par l'IA, sinon le début du message, sans coordonnées", () => {
  assert.equal(titreDe("peu importe", "« Studio à Reims »"), "Studio à Reims"); assert.equal(titreDe("Bonjour", ""), "Bonjour");
  const long = titreDe("Je cherche un appartement de trois pièces à Bordeaux avec un balcon et un parking", null); assert.ok(long.length <= 61 && long.endsWith("…"));
  assert.ok(!/06 12/.test(titreDe("Appelez-moi au 06 12 34 56 78", null)));
});
Deno.test("tableau de bord : la dernière recherche de chaque projet, sans les biens écartés ni mal notés", () => {
  const b = (ref: string, note: number) => ({ ref, type: "Maison", ville: "Reims", prix: 1, note }), resume = { total: 1, lus: 1, retenus: 1, lieux: [], filtres: [] };
  const t = tableau({ analyses: [], simulations: [], suivis: [{ projet_id: "p", ref: "x", statut: "ecarte", commentaire: "", apercu: {}, date: "" }], recherches: [{ projet_id: "p", resume, biens: [b("x", 95), b("y", 85), b("z", 60)], date: "2" }, { projet_id: "p", resume, biens: [b("ancien", 100)], date: "1" }] });
  assert.deepEqual(t.opportunites.map((o) => o.ref), ["y"]); assert.deepEqual(t.favoris, []); assert.equal(t.recherches.length, 2);
});
Deno.test("contexte de l'IA : un autre projet n'y entre jamais", () => {
  const p = { id: "p", nom: "P", description: "", statut: "actif", parcours: null, criteres: {}, cree_le: "", modifie_le: "" } as Projet, s = (projet_id: string | null, texte: string, confirme = true): Souvenir => ({ id: 1, projet_id, texte, origine: "dit", confirme, cree_le: "" });
  const t = JSON.stringify(contextePourIA(p, [s("q", "secret de Q"), s("p", "décision P"), s(null, "à confirmer", false)], { analyses: [{ projet_id: "q", ref: "1", type: "Villa", ville: "Nice", chiffres: {}, date: "" }], suivis: [], recherches: [], simulations: [] }));
  assert.match(t, /décision P/); assert.doesNotMatch(t, /secret de Q|Nice|à confirmer/);
});

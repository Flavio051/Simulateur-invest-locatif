// deno test supabase/functions/assistant — l'assistant et les biens suivis : données réelles seulement, sources écrites par le serveur
import assert from "node:assert/strict";
import { etatVide } from "../../../demo/base.ts";
import { coffre } from "../../../demo/portefeuille.ts";
import { memoire } from "../../../tests/assistant-memoire.ts";
import type { Entree } from "./modele.ts";
import { traiter } from "./traiter.ts";

const M = new Date().toISOString(), avant = (j: number) => new Date(Date.now() - j * 864e5).toISOString();
async function banc(reponse: string) {
  const etat = etatVide(), s = memoire(etat), vus: Entree[] = [], c = coffre(etat.coffre, () => M);
  const bien = async (user: string, nom: string, prix: number) => {
    const id = await c.creer(user, { projet_id: null, origine: "annonce", nom, type: "appartement", ville: "Reims", commune: "51454", adresse: "", lon: null, lat: null, precision: "", surface: 50, terrain: null, pieces: 2, chambres: 1, etage: null, annee: null, dpe: "D", travaux: null, prix, etat: "en_vente", photo: "", loyer: null, note: "", alertes: [] }), a = await c.lier(user, id, { source: "regroupe-immo", ref: nom, liens: [], confiance: "certain", raisons: [] });
    await c.noter(user, id, a, [{ le: avant(40), genre: "prix_initial", prix: 200000, prix_avant: null, site: "", source: "regroupe-immo", ref: nom, certitude: "confirme", cle: "i", alerte: null }, { le: avant(3), genre: "baisse", prix, prix_avant: 200000, site: "", source: "regroupe-immo", ref: nom, certitude: "confirme", cle: "b", alerte: null }], false, { releve_le: M });
    return id;
  };
  const a = await bien("a", "Deux pièces A", 180000), b = await bien("a", "Deux pièces B", 190000), autre = await bien("b", "Bien d'un autre compte", 100000);
  s.converser = (e) => { vus.push(e); return Promise.resolve({ brut: { reponse, choix: [], changements: [] }, modele: "essai", entree: 1, sortie: 1 }); };
  // deno-lint-ignore no-explicit-any
  const go = async (corps: unknown): Promise<any> => await (await traiter(new Request("https://f.test", { method: "POST", headers: { origin: "https://site.fr", authorization: "Bearer a" }, body: JSON.stringify({ action: "message", ...corps as object }) }), s)).json();
  return { go, vus, a, b, autre };
}
Deno.test("question sur le portefeuille : seulement les biens du compte, classements calculés par le serveur", async () => {
  const { go, vus } = await banc("La plus forte baisse est celle de « Deux pièces A » : 10 %, de 200 000 € à 180 000 €. Il vaut en réalité 150 000 €."), r = await go({ texte: "Quels biens ont connu la plus forte baisse ?" }), p = vus[0].contexte!.portefeuille!;
  assert.equal(p.nombre_de_biens, 2); assert.deepEqual(p.plus_fortes_baisses.map((x) => [x.nom, x.variation_pct]), [["Deux pièces A", -10], ["Deux pièces B", -5]]); assert.ok(!JSON.stringify(vus[0]).includes("autre compte"));
  assert.match(r.message.texte, /180 000 €/); assert.ok(!r.message.texte.includes("150 000")); assert.match(r.message.texte, /Source :\nPrix de « Deux pièces A » \(Regroupe Immo, lu le \d\d\/\d\d\/\d{4}\)/);
});
Deno.test("bien choisi : gardé par la discussion, oublié sur demande, jamais celui d'un autre compte", async () => {
  const { go, vus, a, autre } = await banc("Voici ce que je sais."), r = await go({ texte: "Explique-moi", suivi: a }); assert.equal(r.conversation.bien_id, a); assert.equal(vus[0].contexte!.portefeuille!.bien_dont_on_parle!.nom, "Deux pièces A");
  await go({ texte: "Et ensuite ?", conversation: r.conversation.id }); assert.equal(vus[1].contexte!.portefeuille!.bien_dont_on_parle!.chronologie.length, 2);
  assert.equal((await go({ texte: "Bonjour", conversation: r.conversation.id, suivi: null })).conversation.bien_id, null); assert.equal(vus[2].contexte!.portefeuille, undefined);
  const x = await go({ texte: "Parle-moi de ce bien", suivi: autre }); assert.equal(x.conversation.bien_id, null); assert.equal(vus[3].contexte!.portefeuille!.bien_dont_on_parle, undefined);
});
Deno.test("question sans rapport : le portefeuille n'est pas transmis", async () => { const { go, vus } = await banc("Oui."); await go({ texte: "Comment marche l'assurance emprunteur ?" }); assert.equal(vus[0].contexte!.portefeuille, undefined); });

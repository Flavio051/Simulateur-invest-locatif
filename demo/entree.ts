// Mode démonstration (adresse terminée par ?demo=1) : le vrai code du serveur tourne dans le navigateur, avec une base locale, des annonces inventées et des réponses d'exemple.
// Rien ne part sur Supabase, chez Google ou chez le fournisseur d'annonces. Aucun compte ni mot de passe n'est demandé.
// Ce fichier est assemblé dans demo/serveur.js par demo/construire.sh.
import { traiter as assistant } from "../supabase/functions/assistant/traiter.ts";
import { traiter as trouver } from "../supabase/functions/trouver-biens/traiter.ts";
import { base, type Etat, etatVide } from "./base.ts";
import { fournisseur, illustrer } from "./annonces.ts";
import { repondre } from "./reponses.ts";

const CLE = "bilan-demo", ENTREE = "bilan-demo-ouverte", HOTE = "https://demonstration.invalid", MOI = { id: "demo", email: "camille@exemple.fr", user_metadata: {} };
const DROITS = { id: "demo", nom: "Démonstration", projets_max: 100, favoris_max: 50, alertes_max: 0, recherche: true, cle_perso: false };
const lire = (k: string) => { try { return localStorage.getItem(k); } catch { return memoire[k] ?? null; } }, memoire: Record<string, string> = {};
const ecrire = (k: string, v: string | null) => { if (v === null) delete memoire[k]; else memoire[k] = v; try { v === null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch { /* navigation privée : gardé le temps de la visite */ } };
const etat: Etat = etatVide(); try { Object.assign(etat, JSON.parse(lire(CLE) ?? "{}")); } catch { /* démonstration abîmée : on repart de zéro */ }
const garder = () => ecrire(CLE, JSON.stringify(etat)), { espace, recherche } = base(etat, () => Promise.resolve(DROITS), garder);
const commun = { origines: ["demo"], testeurs: [MOI.email], utilisateur: () => Promise.resolve(lire(ENTREE) ? MOI : null) };
const pause = (ms: number) => new Promise((ok) => setTimeout(ok, ms)); let presse = false; // presse : remplissage de l'exemple, sans attente

async function servir(fonction: string, texte: string): Promise<Response> {
  const req = { method: "POST", headers: new Map([["origin", "demo"], ["authorization", "Bearer demo"]]), text: () => Promise.resolve(texte) } as unknown as Request, corps = JSON.parse(texte);
  if (fonction === "trouver-biens" && corps.action === "secteur") return Response.json({ erreur: { code: "demo", message: "Les données officielles ne sont pas lues dans la démonstration. Le vrai site les affiche ici." } }, { status: 503 });
  if (fonction === "trouver-biens") { if (!corps.action && !presse) await pause(500); return trouver(req, { ...commun, droits: espace.droits, cle: "demo", appel: fournisseur, ...recherche }); }
  if (fonction === "assistant") return await assistant(req, { ...espace, ...commun, reserver: () => Promise.resolve({ ok: true, id: "demo" }), terminer: () => Promise.resolve(), annuler: () => Promise.resolve(), converser: async (e) => { if (!presse) await pause(900); return repondre(e); } });
  return Response.json({ erreur: { code: "demo", message: "Cette fonction n'existe pas dans la démonstration." } }, { status: 503 });
}
const vrai = globalThis.fetch.bind(globalThis);
globalThis.fetch = async (u: RequestInfo | URL, o?: RequestInit) => {
  const a = String(u); if (a.startsWith("https://geo.api.gouv.fr/")) return fournisseur(a); if (!a.startsWith(HOTE)) return vrai(u, o);
  const f = a.match(/\/functions\/v1\/([\w-]+)$/); if (!f) return Response.json({ external: {} });
  const r = await servir(f[1], String(o?.body ?? "{}")); return new Response(illustrer(await r.text()), { status: r.status, headers: { "Content-Type": "application/json" } });
};

// deno-lint-ignore no-explicit-any
const demander = async (corps: unknown, fonction = "assistant"): Promise<any> => await (await servir(fonction, JSON.stringify(corps))).json();
/** L'espace d'exemple est rempli en utilisant le site : mêmes contrôles, mêmes calculs de note. Seules les dates sont ensuite étalées. */
async function remplir() {
  presse = true;
  try {
    await demander({ action: "compte", prenom: "Camille", nom: "Exemple" });
    const reims = (await demander({ action: "creer", nom: "Studio à louer à Reims", parcours: "locatif", description: "Premier investissement, à garder une quinzaine d'années.", criteres: { objectif: "Un complément de revenus" } })).projet.id;
    const c1 = (await demander({ action: "message", projet: reims, texte: "Je cherche un appartement à Reims, 150 000 € maximum avec 20 000 € d'apport, et pas de rez-de-chaussée" })).conversation.id;
    await demander({ action: "message", conversation: c1, texte: "Quels sont les frais de notaire dans l'ancien ?" });
    const L = (await demander({ projet: reims, elargir: [] }, "trouver-biens")).biens;
    for (const b of L.slice(0, 2)) await demander({ projet: reims, action: "suivre", bien: b.id, statut: "favori", apercu: { type: b.type, ville: b.ville, prix: b.prix } }, "trouver-biens");
    const lyon = (await demander({ action: "creer", nom: "Maison de famille", parcours: "residence", criteres: { zones: "Lyon, Villeurbanne", budget_max: "450000", type_bien: "Maison" } })).projet.id;
    const c2 = (await demander({ action: "message", projet: lyon, texte: "Il nous faut 3 chambres" })).conversation.id;
    await demander({ projet: lyon, elargir: [] }, "trouver-biens"); await demander({ action: "decrire", projet: lyon, statut: "pause" });
    const c3 = (await demander({ action: "message", texte: "Je préfère les biens sans gros travaux. Comment marche l'assurance emprunteur ?" })).conversation.id;
    const recule = (d: string, j: number) => new Date(+new Date(d) - j * 864e5).toISOString();
    for (const [c, j] of [[c1, 1], [c2, 4], [c3, 0]] as const) for (const x of etat.conversations) if (x.id === c) { x.modifie_le = recule(x.modifie_le, j); x.cree_le = recule(x.cree_le, j + 1); }
    for (const [p, j] of [[reims, 1], [lyon, 4]] as const) { for (const x of etat.projets) if (x.id === p) { x.modifie_le = recule(x.modifie_le, j); x.cree_le = recule(x.cree_le, j + 8); } for (const x of [...etat.recherches, ...etat.suivis, ...etat.analyses]) if (x.projet_id === p) x.date = recule(x.date, j); for (const x of etat.historique) if (x.projet === p) x.date = recule(x.date, j); }
    for (const x of etat.recherches) x.date = new Date(+new Date(x.date) + 6e4).toISOString();
    garder();
  } finally { presse = false; }
}
const vide = () => { Object.assign(etat, etatVide()); ecrire(CLE, null); };
type Suivre = (evenement: string) => void; const suivent: Suivre[] = [];
const client = { auth: {
  getSession: () => Promise.resolve({ data: { session: lire(ENTREE) ? { access_token: "demo", user: MOI } : null } }), onAuthStateChange: (f: Suivre) => { suivent.push(f); },
  signOut: () => { ecrire(ENTREE, null); suivent.forEach((f) => f("SIGNED_OUT")); return Promise.resolve({ error: null }); },
} };
Object.assign(globalThis, { BilanDemo: {
  client: () => Promise.resolve(client), connu: () => !!lire(ENTREE), adresse: HOTE,
  entrer: async (exemple: boolean) => { ecrire(ENTREE, "1"); if (exemple) { vide(); await remplir(); } },
  recommencer: async () => { vide(); await client.auth.signOut(); }, commencee: () => etat.projets.length + etat.conversations.length > 0,
} });

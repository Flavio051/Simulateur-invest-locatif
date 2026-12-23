// Mode démonstration (adresse terminée par ?demo=1) : le vrai code du serveur tourne dans le navigateur, avec une base locale, des annonces inventées et des réponses d'exemple.
// Rien ne part sur Supabase, chez Google ou chez le fournisseur d'annonces. Aucun compte ni mot de passe n'est demandé.
// Ce fichier est assemblé dans demo/serveur.js par demo/construire.sh.
import { traiter as assistant } from "../supabase/functions/assistant/traiter.ts";
import { traiter as trouver } from "../supabase/functions/trouver-biens/traiter.ts";
import { traiter as portefeuille } from "../supabase/functions/portefeuille/traiter.ts";
import { FOURNISSEURS } from "../supabase/functions/_shared/portefeuille.ts";
import { coffreVide } from "./portefeuille.ts";
import { HORLOGE, SUIVIS } from "./suivis.ts";
import { base, type Etat, etatVide } from "./base.ts";
import { fournisseur, illustrer } from "./annonces.ts";
import { repondre } from "./reponses.ts";

const CLE = "bilan-demo", ENTREE = "bilan-demo-ouverte", HOTE = "https://demonstration.invalid", MOI = { id: "demo", email: "camille@exemple.fr", user_metadata: {} };
FOURNISSEURS["regroupe-immo"] = "Fournisseur d'exemple"; // des prix inventés ne portent pas le nom d'un vrai fournisseur
const DROITS = { id: "demo", nom: "Démonstration", projets_max: 100, favoris_max: 50, alertes_max: 0, recherche: true, cle_perso: false, biens_max: 100 };
const lire = (k: string) => { try { return localStorage.getItem(k); } catch { return memoire[k] ?? null; } }, memoire: Record<string, string> = {};
const ecrire = (k: string, v: string | null) => { if (v === null) delete memoire[k]; else memoire[k] = v; try { v === null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch { /* navigation privée : gardé le temps de la visite */ } };
const etat: Etat = etatVide(); try { Object.assign(etat, JSON.parse(lire(CLE) ?? "{}")); } catch { /* démonstration abîmée : on repart de zéro */ }
const regler = () => { HORLOGE.ancre = etat.ancre; HORLOGE.decalage = etat.decalage; }, maintenant = () => new Date(HORLOGE.maintenant()).toISOString(); regler();
const garder = () => ecrire(CLE, JSON.stringify(etat)), { espace, recherche, portefeuille: biens } = base(etat, () => Promise.resolve(DROITS), garder, maintenant);
const commun = { origines: ["demo"], testeurs: [MOI.email], utilisateur: () => Promise.resolve(lire(ENTREE) ? MOI : null) };
const pause = (ms: number) => new Promise((ok) => setTimeout(ok, ms)); let presse = false; // presse : remplissage de l'exemple, sans attente

async function servir(fonction: string, texte: string): Promise<Response> {
  const req = { method: "POST", headers: new Map([["origin", "demo"], ["authorization", "Bearer demo"]]), text: () => Promise.resolve(texte) } as unknown as Request, corps = JSON.parse(texte);
  if (fonction === "trouver-biens" && corps.action === "secteur") return Response.json({ erreur: { code: "demo", message: "Les données officielles ne sont pas lues dans la démonstration. Le vrai site les affiche ici." } }, { status: 503 });
  if (fonction === "trouver-biens") { if (!corps.action && !presse) await pause(500); return trouver(req, { ...commun, droits: espace.droits, cle: "demo", appel: fournisseur, ...recherche }); }
  if (fonction === "portefeuille") { if (!presse) await pause(250); return portefeuille(req, { ...commun, droits: espace.droits, cle: "demo", appel: fournisseur, maintenant, projets: async (u) => (await espace.projets(u)).map(({ id, nom }) => ({ id, nom })), ...biens }); }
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
    // Le portefeuille : ajouté il y a une semaine, puis relu aujourd'hui, ce qui déclenche de vraies alertes
    etat.decalage = -7; regler(); const suivre = async (x: unknown) => (await demander({ action: "ajouter", ...x as object }, "portefeuille")).bien.id;
    const ids = []; for (const n of [5, 3, 2, 0]) ids.push(await suivre({ ref: SUIVIS[n].id, projet: n === 0 || n === 3 ? reims : undefined }));
    const main = await suivre({ saisie: { nom: "Deux pièces vu en vitrine", type: "appartement", ville: "Reims", adresse: "12 rue Exemple", surface: 44, pieces: 2, etage: 2, dpe: "D", prix: 149000, prix_le: jourDe(-33) } });
    etat.decalage = 0; regler(); ids.push(await suivre({ ref: SUIVIS[4].id, projet: lyon }), main);
    await demander({ action: "evenement", bien: main, genre: "releve", prix: 144000, le: jourDe(-10) }, "portefeuille"); await demander({ action: "evenement", bien: main, genre: "agence", site: "Agence Fictive", le: jourDe(-10) }, "portefeuille");
    for (const id of ids) { await demander({ action: "relire", bien: id }, "portefeuille"); await demander({ action: "marche", bien: id }, "portefeuille"); }
    garder();
  } finally { presse = false; }
}
const jourDe = (j: number) => new Date(HORLOGE.ancre + j * 864e5).toISOString().slice(0, 10);
const vide = () => { const { coffre: _, ...neuf } = etatVide(); Object.assign(etat, neuf); Object.assign(etat.coffre, coffreVide()); regler(); ecrire(CLE, null); };
type Suivre = (evenement: string) => void; const suivent: Suivre[] = [];
const client = { auth: {
  getSession: () => Promise.resolve({ data: { session: lire(ENTREE) ? { access_token: "demo", user: MOI } : null } }), onAuthStateChange: (f: Suivre) => { suivent.push(f); },
  signOut: () => { ecrire(ENTREE, null); suivent.forEach((f) => f("SIGNED_OUT")); return Promise.resolve({ error: null }); },
} };
Object.assign(globalThis, { BilanDemo: {
  client: () => Promise.resolve(client), connu: () => !!lire(ENTREE), adresse: HOTE,
  entrer: async (exemple: boolean) => { ecrire(ENTREE, "1"); if (exemple) { vide(); await remplir(); } },
  avancer: (jours: number) => { etat.decalage += jours; regler(); garder(); }, avance: () => etat.decalage,
  recommencer: async () => { vide(); await client.auth.signOut(); }, commencee: () => etat.projets.length + etat.conversations.length > 0,
} });

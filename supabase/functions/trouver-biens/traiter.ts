// Recherche d'annonces chez le fournisseur, réservée aux comptes de test. Aucune annonce n'est enregistrée : seulement la référence des biens gardés ou écartés.
import { type Entree, estTesteur, passer } from "../_shared/porte.ts";
import { type Droits, pluriel } from "../_shared/formule.ts";
import { sansCoordonnees } from "../_shared/coordonnees.ts";
import { chercher, ErreurCatalogue, type Fiche, lireFiche, parametres } from "../_shared/catalogue.ts";
import { bilan, type Criteres, essentiels, nomDe, type Parcours } from "../_shared/projet.ts";
import { type BienEtudie, lireBiens } from "../_shared/etude.ts";
import { lireDemande, secteur } from "../_shared/officiel.ts";
import { noter } from "../_shared/note.ts";
import { attenteDe, type Elargi, ELARGIR, rechercher, type Source } from "../_shared/recherche.ts";

export interface Suivi { ref: string; statut: "favori" | "ecarte"; commentaire: string; loyer: number | null; apercu?: { type?: string; ville?: string; prix?: number } }
export interface Analyse { ref: string; type: string; ville: string; chiffres: BienEtudie["chiffres"]; date: string }
/** Ce qui reste d'une recherche : ses critères, son résultat, et les biens les mieux notés, sans texte ni photo. */
export interface Trace { resume: { total: number | null; lus: number; retenus: number; lieux: string[]; filtres: string[] }; biens: Array<{ ref: string; type: string; ville: string; prix: number; note: number }> }
export const RECHERCHES_MAX = 20, ECARTES_MAX = 500, ANALYSES_MAX = 20;
const REF = /^[0-9a-f-]{36}$/i;
const court = (v: unknown, max: number) => typeof v === "string" ? v.replace(/[\s<>]+/g, " ").trim().slice(0, max) : "";
const apercuDe = (x: unknown): Suivi["apercu"] | null => { const a = x as Record<string, unknown> | null; return a && typeof a === "object" && typeof a.prix === "number" && a.prix > 0 && a.prix < 1e9 ? { type: court(a.type, 40), ville: court(a.ville, 80), prix: Math.round(a.prix) } : null; };
const sansContact = (f: Fiche) => ({ ...f, texte: sansCoordonnees(f.texte), description: sansCoordonnees(f.description) });

export interface Services extends Entree { testeurs: string[]; cle: string; appel?: typeof fetch;
  droits(user: string): Promise<Droits>;
  projet(user: string, id: string): Promise<{ parcours: Parcours | null; criteres: Criteres } | null>;
  // Le projet a déjà été vérifié comme étant celui du compte
  suivis(user: string, projet: string): Promise<Suivi[]>;
  suivre(user: string, projet: string, s: Suivi): Promise<void>;
  oublier(user: string, projet: string, ref: string | null): Promise<void>; // null : tous les biens écartés
  noterRecherche(user: string, projet: string, r: Trace, max: number): Promise<void>; // au-delà de max, les plus anciennes partent
  analyses(user: string, projet: string): Promise<Analyse[]>; // les plus récentes d'abord
  garderAnalyse(user: string, projet: string, a: Omit<Analyse, "date">, max: number): Promise<void>; // au-delà de max, les plus anciennes partent
}

export async function traiter(req: Request, s: Services): Promise<Response> {
  const p = await passer(req, s, 5000, "Demande trop longue.");
  if (p instanceof Response) return p;
  const { user, corps: d, rep, err } = p;
  if (!estTesteur(user, s.testeurs)) return err(403, "test", "La recherche est en phase de test, réservée à quelques comptes.");
  if (!s.cle) return err(503, "cle", "La clé Regroupe Immo n'est pas encore posée sur le serveur.");

  let droits: Droits;
  try { droits = await s.droits(user.id); } catch (e) { console.error("droits", e instanceof Error ? e.message : "erreur"); return err(503, "base", "Le service ne répond pas. Réessayez dans un instant."); }
  if (!droits.recherche) return err(403, "formule", `La recherche de biens n'est pas comprise dans la formule ${droits.nom}.`);

  // Garder, écarter, annoter, ou oublier un bien
  async function suivre(projet: string): Promise<Response> {
    if (d.bien === null && d.statut === null) { await s.oublier(user.id, projet, null); return rep(200, { ok: true }); }
    if (typeof d.bien !== "string" || !REF.test(d.bien)) return err(400, "demande", "Annonce inconnue.");
    if (d.statut === null) { await s.oublier(user.id, projet, d.bien); return rep(200, { ok: true }); }
    const L = await s.suivis(user.id, projet), avant = L.find((x) => x.ref === d.bien), statut = d.statut ?? avant?.statut;
    if (statut !== "favori" && statut !== "ecarte") return err(400, "demande", "Demande inconnue.");
    if (avant?.statut !== statut && L.filter((x) => x.statut === statut).length >= (statut === "favori" ? droits.favoris_max : ECARTES_MAX)) return err(409, "limite", statut === "favori" ? `Votre formule permet ${pluriel(droits.favoris_max, "favori")} par projet. Retirez-en un pour en ajouter un autre.` : "Trop de biens écartés dans ce projet. Réaffichez-les pour repartir de zéro.");
    if (d.loyer !== undefined && d.loyer !== null && !(Number.isInteger(d.loyer) && d.loyer > 0 && d.loyer <= 100000)) return err(422, "valeur", "Ce loyer ne convient pas : indiquez un montant par mois, sans centimes.");
    if (d.commentaire !== undefined && (typeof d.commentaire !== "string" || d.commentaire.length > 1000)) return err(422, "valeur", "Note trop longue : 1 000 caractères au plus.");
    const suivi: Suivi = { ref: d.bien, statut, commentaire: d.commentaire === undefined ? avant?.commentaire ?? "" : d.commentaire.trim(), loyer: d.loyer === undefined ? avant?.loyer ?? null : d.loyer, apercu: apercuDe(d.apercu) ?? avant?.apercu ?? {} };
    await s.suivre(user.id, projet, suivi);
    const { apercu: _, ...vu } = suivi;
    return rep(200, { suivi: vu });
  }
  // Les favoris sont relus chez le fournisseur : prix du jour, et annonces retirées signalées. Une annonce déjà vue n'est pas décomptée deux fois.
  async function favoris(projet: string, p: { parcours: Parcours | null; criteres: Criteres }): Promise<Response> {
    const L = (await s.suivis(user.id, projet)).filter((x) => x.statut === "favori"), fiches: Array<Fiche | null> = [];
    for (let i = 0; i < L.length; i += 4) fiches.push(...await Promise.all(L.slice(i, i + 4).map((x) => lireFiche(x.ref, s.cle, s.appel))));
    let attente = null; // projet redevenu incomplet : les favoris restent visibles, sans note
    if (L.length && p.parcours && bilan(p.parcours, p.criteres).pret) try { attente = (await attenteDe(p.parcours, p.criteres, s.appel)).attente; } catch (e) { if (!(e instanceof ErreurCatalogue)) throw e; }
    return rep(200, { favoris: L.map((x, i) => { const f = fiches[i]; return { ...x, bien: f && { ...sansContact(f), avis: attente && noter(f, attente) } }; }) });
  }
  try {
    if (d.action === "secteur") { // données publiques autour d'un bien : aucune annonce lue, rien d'enregistré
      const q = lireDemande(d);
      return q ? rep(200, await secteur(q, s.appel)) : err(400, "demande", "Commune inconnue.");
    }
    if (d.id !== undefined) {
      if (typeof d.id !== "string" || !REF.test(d.id)) return err(400, "demande", "Annonce inconnue.");
      const f = await lireFiche(d.id, s.cle, s.appel);
      return f ? rep(200, { bien: sansContact(f) }) : err(404, "bien", "Cette annonce n'existe plus.");
    }
    if (d.projet !== undefined) { // recherche personnalisée : les critères viennent du projet enregistré, jamais du navigateur
      const p = typeof d.projet === "string" && d.projet.length <= 64 ? await s.projet(user.id, d.projet) : null;
      if (!p) return err(404, "projet", "Ce projet n'existe plus.");
      const id = d.projet as string;
      if (d.action === "suivre") return await suivre(id);
      if (d.action === "favoris") return await favoris(id, p);
      if (d.action === "analyses") return rep(200, { analyses: await s.analyses(user.id, id) });
      if (d.action === "analyse") { // chiffres calculés par le moteur dans le navigateur : réduits à la liste connue, sans texte d'annonce
        const L = typeof d.bien === "string" && REF.test(d.bien) ? lireBiens([d]) : null;
        if (!L) return err(400, "demande", "Analyse illisible.");
        await s.garderAnalyse(user.id, id, { ref: d.bien as string, type: L[0].type, ville: L[0].ville, chiffres: L[0].chiffres }, ANALYSES_MAX);
        return rep(200, { ok: true });
      }
      if (d.action !== undefined) return err(400, "demande", "Demande inconnue.");
      const b = bilan(p.parcours, p.criteres), noms = (L: string[]) => L.map((k) => nomDe(k, p.parcours).toLowerCase()).join(", ");
      if (b.sansAnnonce) return err(422, "parcours", b.sansAnnonce);
      if (!p.parcours || !b.pret) return err(422, "incomplet", b.manque.length ? `Il manque : ${noms(b.manque)}.` : p.parcours ? `Confirmez d'abord : ${noms(essentiels(p.parcours, p.criteres).filter((k) => b.aConfirmer.includes(k)))}.` : "Choisissez d'abord le type de projet.");
      const source: Source = (f) => { const { limite, suite, ...r } = f; return chercher(parametres({ ...r, limite, suite })!, null, s.cle, s.appel); };
      const elargir = ELARGIR.filter((x: Elargi) => Array.isArray(d.elargir) && d.elargir.includes(x));
      const suites = Array.isArray(d.suite) ? d.suite.slice(0, 4).map((x: unknown) => typeof x === "string" && x ? x : null) : null;
      const suivis = await s.suivis(user.id, id);
      const r = await rechercher(p.parcours, p.criteres, elargir, suites, source, s.appel, new Date(), new Set(suivis.filter((x) => x.statut === "ecarte").map((x) => x.ref)));
      if (!suites) { // la première page seulement : « Voir d'autres annonces » continue la même recherche
        const biens = r.biens.filter((b) => b.avis.note !== null).sort((x, y) => y.avis.note! - x.avis.note!).slice(0, 10).map((b) => ({ ref: b.id, type: court(b.type, 40), ville: court(b.ville, 80), prix: Math.round(b.prix), note: b.avis.note! }));
        const trace: Trace = { resume: { total: r.total, lus: r.lus, retenus: r.biens.length, lieux: r.lieux.slice(0, 8).map((x) => court(x, 60)), filtres: r.filtres.slice(0, 12).map((x) => court(x, 80)) }, biens };
        await s.noterRecherche(user.id, id, trace, RECHERCHES_MAX).catch((e) => console.error("recherche", e instanceof Error ? e.message.slice(0, 200) : "erreur")); // le résultat part quand même
      }
      return rep(200, { ...r, favoris: suivis.filter((x) => x.statut === "favori") });
    }
    const q = parametres(d);
    if (!q) return err(400, "lieu", "Indique une ville, un code postal ou un département.");
    return rep(200, await chercher(q, typeof d.dpe === "string" && /^[A-G]$/.test(d.dpe) ? d.dpe : null, s.cle, s.appel));
  } catch (e) {
    if (e instanceof ErreurCatalogue) return err(e.statut, "catalogue", e.message);
    console.error("catalogue", e instanceof Error ? e.name : "erreur");
    return err(502, "catalogue", "Regroupe Immo ne répond pas. Réessaie dans un instant.");
  }
}

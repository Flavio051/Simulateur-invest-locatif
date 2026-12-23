// Le portefeuille : ajouter un bien, le reconnaître, suivre ses prix, le comparer aux ventes réelles.
// Une annonce n'est lue que par l'interface du fournisseur sous contrat, jamais sur un site immobilier. Rien n'est lu sans une action de la personne.
import { type Entree, estTesteur, passer } from "../_shared/porte.ts";
import { type Droits, pluriel } from "../_shared/formule.ts";
import { chercher, ErreurCatalogue, parametres, type Releve, releverAnnonce, releverLien } from "../_shared/catalogue.ts";
import { type Marche, marche, type Place, placer, SOURCE_DVF } from "../_shared/dvf.ts";
import { FOURNISSEURS, type Portefeuille, type Signal, type Trace, vueBien } from "../_shared/portefeuille.ts";
import { type Alerte, alerteDe, ALERTES, type Annonce, adresseNue, type Bien, type Confiance, depuisFiche, derouler, type Etat, type Evenement, GENRES, type Genre, type Identite, lienPropre, lireHistorique, nouveaux, rapprocher, type Rapprochement, TOUTES } from "../_shared/suivi.ts";

export interface EtatReleve { prix?: number | null; etat?: Etat; photo?: string; releve_le?: string; active?: boolean; prix_annonce?: number | null; liens?: Annonce["liens"] }
export type NouveauBien = Omit<Bien, "id" | "cree_le" | "releve_le" | "differents">;
// Chaque accès à la base reçoit le compte : rien n'est lu ni écrit par un seul identifiant.
export interface Services extends Entree {
  testeurs: string[]; cle: string; appel?: typeof fetch; maintenant?: () => string;
  droits(user: string): Promise<Droits>;
  projets(user: string): Promise<Array<{ id: string; nom: string }>>;
  lire(user: string, bien?: string): Promise<Portefeuille>;
  signaux(user: string): Promise<Signal[]>; // les plus récents d'abord, 100 au plus
  creer(user: string, b: NouveauBien): Promise<string>;
  changer(user: string, bien: string, x: Partial<Bien>): Promise<void>;
  retirer(user: string, bien: string): Promise<void>;
  lier(user: string, bien: string, a: Pick<Annonce, "source" | "ref" | "liens" | "confiance" | "raisons">): Promise<number | null>; // null : annonce déjà rattachée à un bien du compte
  detacher(user: string, bien: string, annonce: number): Promise<void>; // ses événements partent avec elle
  noter(user: string, bien: string, annonce: number | null, L: Array<Evenement & { alerte: Alerte | null }>, alerter: boolean, etat: EtatReleve | null): Promise<number | null>;
  effacerEvenement(user: string, bien: string, id: number): Promise<void>;
  fusionner(user: string, garder: string, retirer: string, confiance: Confiance, raisons: string[]): Promise<boolean>;
  garderMarche(user: string, bien: string, m: Marche): Promise<void>;
  oublierMarche(user: string, bien: string): Promise<void>;
  vues(user: string, bien: string | null): Promise<void>;
}
export const SOURCE = "regroupe-immo", FRAIS = 12 * 3600_000, LOT = 20, CANDIDATS = 10, MARCHE_JOURS = 30, SAISIES_MAX = 200;
const REF = /^[0-9a-f-]{36}$/i, TYPES = ["appartement", "maison", "immeuble", "terrain", "bureau", "local_commercial", "local_activite", "parking", "autre"], TRAVAUX = ["none", "light", "moderate", "heavy"];
const MANUELS: Genre[] = ["publication", "releve", "agence", "annonce", "retrait", "remise"]; // un prix saisi est un « relevé » ; baisse ou hausse se déduit des dates
const court = (v: unknown, max: number) => typeof v === "string" ? v.replace(/[\s<>]+/g, " ").trim().slice(0, max) : "";
const avecAlerte = (L: Evenement[]) => L.map((e) => ({ ...e, alerte: alerteDe(e.genre) }));
const identite = (b: Bien, A: Annonce[]): Identite => ({ ...b, cles: A.flatMap((a) => [a.source + ":" + a.ref, ...a.liens.map((l) => adresseNue(l.url))]).filter(Boolean) });
const identiteReleve = (r: Releve): Identite => ({ ...depuisFiche(r.fiche), cles: [SOURCE + ":" + r.fiche.id, ...r.fiche.liens.map((l) => adresseNue(l.url))].filter(Boolean), reference: r.fiche.reference });
const liensDe = (r: Releve) => r.fiche.liens.filter((l) => l.url.length <= 500).slice(0, 15).map((l) => ({ site: court(l.site, 80), url: l.url }));

class Refus extends Error { constructor(readonly statut: number, readonly code: string, message: string) { super(message); } }
/** Les champs qu'une personne peut écrire. Une valeur impossible est refusée, jamais corrigée en silence. */
// deno-lint-ignore no-explicit-any
function saisir(d: any): Partial<Bien> {
  const x: Record<string, unknown> = {}, NOMS: Record<string, string> = { surface: "La surface", terrain: "Le terrain", pieces: "Le nombre de pièces", chambres: "Le nombre de chambres", etage: "L'étage", annee: "L'année de construction", prix: "Le prix", loyer: "Le loyer" };
  if (!d || typeof d !== "object") return x;
  for (const [k, min, max, entier] of [["surface", 1, 99999, false], ["terrain", 1, 9e7, false], ["pieces", 0, 200, true], ["chambres", 0, 200, true], ["etage", -5, 100, true], ["annee", 1000, 2100, true], ["prix", 1, 1e9, true], ["loyer", 1, 1e5, true]] as const) {
    const v = d[k]; if (v === undefined) continue; if (v === null || v === "") { x[k] = null; continue; }
    if (typeof v !== "number" || !Number.isFinite(v) || v < min || v > max) throw new Refus(422, "valeur", `${NOMS[k]} ne convient pas.`);
    x[k] = entier ? Math.round(v) : v;
  }
  for (const [k, max] of [["nom", 120], ["ville", 80], ["adresse", 200]] as const) if (d[k] !== undefined) x[k] = court(d[k], max);
  if (d.note !== undefined) x.note = typeof d.note === "string" ? d.note.trim().slice(0, 1000) : "";
  if (d.type !== undefined) { if (!TYPES.includes(d.type)) throw new Refus(422, "valeur", "Choisissez le type de bien."); x.type = d.type; }
  if (d.dpe !== undefined) x.dpe = /^[A-G]$/.test(d.dpe ?? "") ? d.dpe : null;
  if (d.travaux !== undefined) x.travaux = TRAVAUX.includes(d.travaux) ? d.travaux : null;
  if (d.alertes !== undefined) x.alertes = TOUTES.filter((a) => Array.isArray(d.alertes) && d.alertes.includes(a));
  return x as Partial<Bien>;
}
const dateSaisie = (v: unknown, maintenant: string) => {
  if (v === undefined || v === null || v === "") return maintenant;
  const t = typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) ? Date.parse(v + "T12:00:00Z") : NaN;
  if (!Number.isFinite(t) || new Date(t).toISOString().slice(0, 10) !== v) throw new Refus(422, "date", "Cette date ne convient pas."); // le 31 février est refusé
  if (v as string > maintenant.slice(0, 10)) throw new Refus(422, "date", "Cette date est dans le futur.");
  if (v as string < "1990-01-01") throw new Refus(422, "date", "Cette date est trop ancienne.");
  return t > Date.parse(maintenant) ? maintenant : new Date(t).toISOString();
};
const saisi = (le: string, genre: Genre, prix: number | null, site = ""): Evenement => ({ le, genre, prix, prix_avant: null, site, source: "saisie", ref: "", certitude: "saisi", cle: [genre, le.slice(0, 10), site.toLowerCase(), prix ?? ""].join("|").slice(0, 200) });

/** État du bien d'après toutes ses annonces : en vente tant qu'une annonce l'est ; sinon la dernière information datée. */
export function etatDuBien(A: Annonce[], E: Evenement[]): { prix: number | null; etat: Etat } {
  const lues = A.filter((a) => a.active !== null), active = lues.filter((a) => a.active), L = derouler(E), prix = L.filter((e) => e.prix !== null && e.genre !== "retrait"), der = L.filter((e) => e.genre === "retrait" || e.genre === "remise").at(-1);
  const montants = active.map((a) => a.prix).filter((p): p is number => !!p); // plusieurs annonces : le prix demandé le plus bas
  if (active.length) return { prix: montants.length ? Math.min(...montants) : prix.at(-1)?.prix ?? null, etat: "en_vente" };
  return { prix: prix.at(-1)?.prix ?? null, etat: der ? (der.genre === "retrait" ? "retire" : "en_vente") : lues.length || !prix.length ? "inconnu" : "en_vente" };
}

/** Relit les annonces d'un bien et enregistre ce qui a changé. Utilisé aussi par la veille. */
export async function relireBien(user: string, p: Portefeuille, b: Bien, s: Pick<Services, "cle" | "appel" | "noter">, maintenant: string, alerter = true): Promise<{ releves: Releve[]; nouveaux: number; absentes: number }> {
  const A = p.annonces.filter((a) => a.bien_id === b.id).map((a) => ({ ...a })), E: Evenement[] = p.evenements.filter((e) => e.bien_id === b.id), releves: Releve[] = []; let n = 0, absentes = 0;
  for (const a of A.filter((x) => x.source === SOURCE)) {
    const r = await releverAnnonce(a.ref, s.cle, s.appel);
    if (!r) { absentes++; a.active = false; await s.noter(user, b.id, a.id, [], false, { releve_le: maintenant, active: false, etat: etatDuBien(A, E).etat }); continue; } // plus connue du fournisseur : on ne sait pas pourquoi
    releves.push(r);
    const etait: Etat = a.active === false && b.etat === "retire" ? "retire" : "en_vente", L = nouveaux(lireHistorique(r.brut, SOURCE, a.ref, maintenant), E, etait, r.fiche.retire, maintenant);
    // Une seconde annonce du même bien a sa propre mise en ligne : ce n'est pas la première publication du bien
    for (const e of L) if (e.genre === "publication" && E.some((x) => x.genre === "publication")) e.genre = "annonce";
    E.push(...L); a.active = !r.fiche.retire; a.prix = r.fiche.prix || a.prix; a.liens = liensDe(r);
    const photo = r.fiche.photo && r.fiche.photo.length <= 1000 ? r.fiche.photo : undefined;
    n += await s.noter(user, b.id, a.id, avecAlerte(L), alerter, { ...etatDuBien(A, E), photo, releve_le: maintenant, active: a.active, prix_annonce: a.prix, liens: a.liens }) ?? 0;
  }
  return { releves, nouveaux: n, absentes };
}

export async function traiter(req: Request, s: Services): Promise<Response> {
  const passage = await passer(req, s, 8000, "Demande trop longue.");
  if (passage instanceof Response) return passage;
  const { user, corps: d, rep, err } = passage, maintenant = s.maintenant?.() ?? new Date().toISOString();
  const absent = () => err(404, "bien", "Ce bien n'est plus dans votre portefeuille.");
  try {
    const droits = await s.droits(user.id);
    // Lire une annonce chez le fournisseur demande le même accès que la recherche. Le reste est ouvert à tout compte.
    const lecture = estTesteur(user, s.testeurs) && droits.recherche && !!s.cle;
    const exigerLecture = () => { if (!lecture) throw new Refus(403, "test", "La lecture automatique des annonces est en phase de test, réservée à quelques comptes. Vous pouvez saisir les prix à la main."); };
    const exigerPlace = (n: number) => { if (n >= droits.biens_max) throw new Refus(409, "limite", `Votre formule permet de suivre ${pluriel(droits.biens_max, "bien")}. Retirez-en un pour en ajouter un autre.`); };
    const projetValide = async (v: unknown) => { if (v === null || v === undefined || v === "") return null; if (typeof v === "string" && (await s.projets(user.id)).some((x) => x.id === v)) return v; throw new Refus(404, "projet", "Ce projet n'existe plus."); };

    const vueSignal = (x: Signal, p: Portefeuille) => { const b = p.biens.find((y) => y.id === x.bien_id), e = derouler(p.evenements.filter((y) => y.bien_id === x.bien_id)).find((y) => y.id === x.evenement_id); return b && e ? [{ id: x.id, bien: b.id, nom: b.nom, vu: x.vu, cree_le: x.cree_le, le: e.le, genre: e.genre, titre: GENRES[e.genre], prix: e.prix, prix_avant: e.prix_avant, site: e.site, certitude: e.certitude }] : []; };
    async function liste() {
      const [p, S, projets] = await Promise.all([s.lire(user.id), s.signaux(user.id), s.projets(user.id)]);
      return { biens: p.biens.map((b) => ({ ...vueBien(b, p, maintenant), annonces: p.annonces.filter((a) => a.bien_id === b.id).length, suivi_auto: p.annonces.some((a) => a.bien_id === b.id && a.source === SOURCE) })), alertes: S.flatMap((x) => vueSignal(x, p)), projets, lecture, limite: droits.biens_max, genres: GENRES, choix_alertes: ALERTES, maintenant };
    }
    async function detail(id: string, x: Record<string, unknown> = {}) {
      const p = await s.lire(user.id), b = p.biens.find((y) => y.id === id); if (!b) return null;
      const [S, projets] = await Promise.all([s.signaux(user.id), s.projets(user.id)]), A = p.annonces.filter((a) => a.bien_id === id), m = p.marches.find((y) => y.bien_id === id) ?? null;
      // Biens du portefeuille qui ressemblent à celui-ci : proposés, jamais réunis sans l'accord de la personne
      const ressemblants = p.biens.filter((y) => y.id !== id && !b.differents.includes(y.id) && !y.differents.includes(id)).map((y) => ({ y, r: rapprocher(identite(b, A), identite(y, p.annonces.filter((a) => a.bien_id === y.id))) })).filter(({ r }) => r.niveau !== "non").sort((u, v) => v.r.score - u.r.score).slice(0, 3).map(({ y, r }) => ({ id: y.id, nom: y.nom, ville: y.ville, prix: y.prix, surface: y.surface, photo: y.photo, niveau: r.niveau, raisons: r.raisons, contre: r.contre }));
      return { bien: vueBien(b, p, maintenant), annonces: A.map((a) => ({ ...a, fournisseur: FOURNISSEURS[a.source] ?? a.source })), evenements: derouler(p.evenements.filter((e) => e.bien_id === id)).reverse().map(({ cle: _, ref: _r, ...e }) => ({ ...e, titre: GENRES[e.genre], fournisseur: FOURNISSEURS[e.source] ?? e.source })), marche: m && { ...m.donnees, collecte_le: m.collecte_le, source: SOURCE_DVF }, alertes: S.filter((y) => y.bien_id === id).flatMap((y) => vueSignal(y, p)), ressemblants, projets, lecture, choix_alertes: ALERTES, maintenant, suivi_auto: A.some((a) => a.source === SOURCE), ...x };
    }
    const rendre = async (id: string, x?: Record<string, unknown>) => { const r = await detail(id, x); return r ? rep(200, r) : absent(); };
    /** Remet le prix et l'état du bien en accord avec son historique, après un ajout ou un retrait. */
    const recaler = async (id: string) => { const p = await s.lire(user.id, id); if (p.biens[0]) await s.changer(user.id, id, etatDuBien(p.annonces, p.evenements)); };
    const situer = (x: Partial<Bien>): Promise<Place | null> => { const texte = [x.adresse, x.ville].filter(Boolean).join(", "); return texte.length < 3 ? Promise.resolve(null) : placer({ texte }, s.appel).catch((e) => { console.warn("adresse", e instanceof Error ? e.message.slice(0, 80) : "erreur"); return null; }); };
    const position = (l: Place | null, x: Partial<Bien>): Partial<Bien> => l ? { commune: l.commune, ville: l.ville || x.ville || "", lon: l.lon, lat: l.lat, precision: l.precision } : { commune: "", lon: null, lat: null, precision: "" };

    /** Attache une annonce lue à un bien et enregistre tout son historique, sans alerte : la personne le découvre à l'écran. */
    async function rattacher(bien: string, r: Releve, confiance: Confiance, raisons: string[]) {
      const a = await s.lier(user.id, bien, { source: SOURCE, ref: r.fiche.id, liens: liensDe(r), confiance, raisons });
      if (a === null) throw new Refus(409, "rattachee", "Cette annonce est déjà rattachée à un bien de votre portefeuille.");
      const p = await s.lire(user.id, bien), L = lireHistorique(r.brut, SOURCE, r.fiche.id, maintenant), E = p.evenements;
      for (const e of L) if (e.genre === "publication" && E.some((x) => x.genre === "publication")) e.genre = "annonce";
      const A = p.annonces.map((x) => x.id === a ? { ...x, active: !r.fiche.retire, prix: r.fiche.prix || null } : x);
      await s.noter(user.id, bien, a, avecAlerte(L), false, { ...etatDuBien(A, [...E, ...L]), releve_le: maintenant, active: !r.fiche.retire, prix_annonce: r.fiche.prix || null, ...(p.biens[0]?.photo ? {} : { photo: r.fiche.photo.length <= 1000 ? r.fiche.photo : "" }) });
    }
    const direct = (R: Releve[]) => ({ photos: R.find((r) => r.fiche.photos.length)?.fiche.photos ?? [] }); // montrées, jamais enregistrées

    if (d.action === "liste") return rep(200, await liste());
    if (d.action === "ajouter") {
      const p = await s.lire(user.id), projet = await projetValide(d.projet), lien = court(d.url, 500), nue = lien ? adresseNue(lien) : "";
      if (lien && !nue) return err(422, "lien", "Ce lien n'est pas une adresse d'annonce. Copiez-la depuis votre navigateur.");
      if (d.ref !== undefined && (typeof d.ref !== "string" || !REF.test(d.ref))) return err(400, "demande", "Annonce inconnue.");
      const deja = p.annonces.find((a) => (d.ref && a.source === SOURCE && a.ref === d.ref) || (nue && (a.ref === nue || a.liens.some((l) => adresseNue(l.url) === nue))));
      if (deja) return await rendre(deja.bien_id, { deja: true });
      let r: Releve | null = null;
      if (d.ref) { exigerLecture(); exigerPlace(p.biens.length); r = await releverAnnonce(d.ref, s.cle, s.appel); if (!r) return err(404, "annonce", "Cette annonce n'existe plus."); }
      else if (nue && lecture && !d.saisie) { exigerPlace(p.biens.length); r = await releverLien(lienPropre(lien)!.href, s.cle, s.appel); }
      if (r) {
        const moi = identiteReleve(r), certain = p.biens.find((b) => rapprocher(moi, identite(b, p.annonces.filter((a) => a.bien_id === b.id))).niveau === "certain");
        if (certain) { // la même annonce, déjà suivie par son lien ou par un autre site
          if (!p.annonces.some((a) => a.source === SOURCE && a.ref === r!.fiche.id)) await rattacher(certain.id, r, "certain", ["Même annonce"]);
          return await rendre(certain.id, { deja: true, direct: direct([r]) });
        }
        const x = saisir({ loyer: d.loyer }), id = await s.creer(user.id, { ...depuisFiche(r.fiche), projet_id: projet, loyer: x.loyer ?? null, note: "", alertes: TOUTES });
        try { await rattacher(id, r, "certain", ["Annonce d'origine"]); } catch (e) { await s.retirer(user.id, id).catch(() => {}); throw e; }
        return await rendre(id, { ajoute: true, direct: direct([r]) });
      }
      if (!d.saisie) return rep(200, { inconnue: true, raison: !lecture ? "Le site ne lit pas encore les annonces à partir d'un lien pour votre compte." : "Notre fournisseur d'annonces ne connaît pas ce lien.", lien });
      exigerPlace(p.biens.length);
      const x = saisir(d.saisie); if (!x.type) return err(422, "valeur", "Choisissez le type de bien.");
      if (!x.ville && !x.adresse) return err(422, "valeur", "Indiquez au moins la ville du bien.");
      const le = dateSaisie(d.saisie.prix_le, maintenant), place = await situer(x), pos = position(place, x);
      const b: NouveauBien = { projet_id: projet, origine: "manuel", nom: x.nom || `${x.type === "local_commercial" ? "Local commercial" : x.type === "local_activite" ? "Local d'activité" : x.type[0].toUpperCase() + x.type.slice(1)}${pos.ville || x.ville ? " à " + (pos.ville || x.ville) : ""}`.slice(0, 120), type: x.type, ville: pos.ville ?? x.ville ?? "", commune: pos.commune ?? "", adresse: x.adresse ?? "", lon: pos.lon ?? null, lat: pos.lat ?? null, precision: pos.precision ?? "",
        surface: x.surface ?? null, terrain: x.terrain ?? null, pieces: x.pieces ?? null, chambres: x.chambres ?? null, etage: x.etage ?? null, annee: x.annee ?? null, dpe: x.dpe ?? null, travaux: x.travaux ?? null, prix: x.prix ?? null, etat: x.prix ? "en_vente" : "inconnu", photo: "", loyer: x.loyer ?? null, note: x.note ?? "", alertes: TOUTES };
      if (!b.ville && x.ville) b.ville = x.ville;
      const id = await s.creer(user.id, b);
      try {
        if (nue) await s.lier(user.id, id, { source: "lien", ref: nue, liens: [{ site: nue.split("/")[0], url: lien }], confiance: "certain", raisons: ["Lien donné par vous"] });
        if (x.prix) await s.noter(user.id, id, null, avecAlerte([{ ...saisi(le, "prix_initial", x.prix) }]), false, null);
      } catch (e) { await s.retirer(user.id, id).catch(() => {}); throw e; }
      return await rendre(id, { ajoute: true, sans_position: !place });
    }
    if (d.action === "relire") { // un bien (sa fiche s'ouvre), ou les biens dont la dernière lecture date
      if (!lecture) return d.bien ? await rendre(String(d.bien)) : rep(200, await liste());
      const p = await s.lire(user.id), suivis = p.biens.filter((b) => p.annonces.some((a) => a.bien_id === b.id && a.source === SOURCE));
      if (d.bien !== undefined) {
        const b = p.biens.find((x) => x.id === d.bien); if (!b) return absent();
        const r = await relireBien(user.id, p, b, s, maintenant);
        return await rendre(b.id, { direct: direct(r.releves), nouveaux: r.nouveaux });
      }
      const L = suivis.filter((b) => !b.releve_le || Date.parse(maintenant) - Date.parse(b.releve_le) > FRAIS).sort((a, b) => (a.releve_le ?? "") < (b.releve_le ?? "") ? -1 : 1).slice(0, LOT); let n = 0;
      for (let i = 0; i < L.length; i += 4) n += (await Promise.all(L.slice(i, i + 4).map((b) => relireBien(user.id, p, b, s, maintenant)))).reduce((t, x) => t + x.nouveaux, 0); // quatre lectures à la fois au plus, limite du fournisseur
      return rep(200, { ...await liste(), relus: L.length, nouveaux: n });
    }
    if (d.action === "vues") { await s.vues(user.id, typeof d.bien === "string" ? d.bien : null); return rep(200, { ok: true }); }

    // Tout le reste concerne un bien du compte
    const p = await s.lire(user.id), b = typeof d.bien === "string" ? p.biens.find((x) => x.id === d.bien) : undefined;
    if (!b) return absent();
    const A = p.annonces.filter((a) => a.bien_id === b.id), E: Trace[] = p.evenements.filter((e) => e.bien_id === b.id);
    if (d.action === "ouvrir") return await rendre(b.id);
    if (d.action === "retirer") { await s.retirer(user.id, b.id); return rep(200, { ok: true }); }
    if (d.action === "modifier") {
      const x = saisir(d.x), { prix: _, ...y } = x; // le prix ne se corrige pas : il se date (action « evenement »)
      if (d.x?.projet !== undefined) y.projet_id = await projetValide(d.x.projet);
      if (y.nom === "") return err(422, "valeur", "Donnez un nom à ce bien.");
      if (b.origine === "annonce") for (const k of ["type", "ville", "adresse"] as const) delete y[k]; // viennent de l'annonce
      const lieu = (y.adresse !== undefined && y.adresse !== b.adresse) || (y.ville !== undefined && y.ville !== b.ville);
      if (lieu) Object.assign(y, position(await situer({ adresse: y.adresse ?? b.adresse, ville: y.ville ?? b.ville }), { ville: y.ville ?? b.ville }));
      if (Object.keys(y).length) await s.changer(user.id, b.id, y);
      if (lieu || (y.type !== undefined && y.type !== b.type) || (y.surface !== undefined && y.surface !== b.surface)) await s.oublierMarche(user.id, b.id); // la comparaison ne vaut plus
      return await rendre(b.id);
    }
    if (d.action === "evenement") {
      const genre = d.genre as Genre; if (!MANUELS.includes(genre)) return err(400, "demande", "Type d'événement inconnu.");
      const { prix } = saisir({ prix: d.prix ?? null }), le = dateSaisie(d.le, maintenant);
      if (genre === "releve" && !prix) return err(422, "valeur", "Indiquez le prix affiché.");
      if (genre === "publication" && E.some((e) => e.genre === "publication")) return err(409, "deja", "La première publication est déjà connue pour ce bien.");
      if (E.filter((e) => e.source === "saisie").length >= SAISIES_MAX) return err(409, "limite", "Ce bien a déjà beaucoup d'événements saisis.");
      const premier = genre === "releve" && !E.some((e) => e.prix !== null), n = await s.noter(user.id, b.id, null, avecAlerte([saisi(le, premier ? "prix_initial" : genre, genre === "releve" ? prix ?? null : null, court(d.site, 80))]), false, null);
      if (n === null) return absent(); if (!n) return err(409, "deja", "Cet événement est déjà noté à cette date.");
      await recaler(b.id);
      return await rendre(b.id);
    }
    if (d.action === "effacer_evenement") {
      const e = E.find((x) => x.id === d.id); if (!e || e.source !== "saisie") return err(404, "evenement", "Seul un événement noté par vous peut être supprimé.");
      await s.effacerEvenement(user.id, b.id, e.id); await recaler(b.id);
      return await rendre(b.id);
    }
    if (d.action === "marche") {
      const m = p.marches.find((x) => x.bien_id === b.id);
      if (!m || Date.parse(maintenant) - Date.parse(m.collecte_le) > MARCHE_JOURS * 864e5) {
        const r = await marche({ type: b.type, commune: b.commune, surface: b.surface, point: b.lon !== null && b.lat !== null && b.precision !== "commune" ? { lon: b.lon, lat: b.lat } : null, flou: b.precision === "secteur" }, s.appel, new Date(maintenant));
        if (r.etat === "panne") { if (!m) return err(503, "marche", r.message); } else await s.garderMarche(user.id, b.id, r); // en panne : l'ancienne comparaison reste, avec sa date
      }
      return await rendre(b.id);
    }
    if (d.action === "chercher_annonces") { // d'autres annonces du même bien, chez le fournisseur : chaque annonce affichée compte dans son quota
      exigerLecture(); if (!b.commune) return err(422, "valeur", "Précisez la ville du bien pour chercher ses annonces.");
      const taille = b.type === "terrain" ? b.terrain : b.surface; if (!taille) return err(422, "valeur", `Précisez ${b.type === "terrain" ? "le terrain" : "la surface"} du bien pour reconnaître ses annonces.`);
      const bornes = b.type === "terrain" ? { terrainMin: taille * 0.97, terrainMax: taille * 1.03 } : { surfaceMin: taille * 0.95, surfaceMax: taille * 1.05 };
      const q = parametres({ communes: [b.commune], types: [b.type], ...bornes, limite: CANDIDATS }); if (!q || b.type === "autre") return err(422, "valeur", "Ce type de bien ne peut pas être cherché.");
      const r = await chercher(q, null, s.cle, s.appel), moi = identite(b, A), pris = new Set(p.annonces.filter((a) => a.source === SOURCE).map((a) => a.ref));
      const candidats = r.biens.filter((x) => !pris.has(x.id)).map((x) => { const v: Rapprochement = rapprocher(moi, { ...depuisFiche({ ...x, texte: "", description: "", photos: [], liens: [], retire: false }), cles: [] }); return { ref: x.id, titre: x.titre, ville: x.ville, prix: x.prix, surface: x.surface, photo: x.photo, sites: x.sources, niveau: v.niveau, raisons: v.raisons, contre: v.contre, score: v.score }; }).filter((x) => x.niveau !== "non").sort((x, y) => y.score - x.score);
      return rep(200, { candidats, lues: r.lus });
    }
    if (d.action === "rattacher") {
      exigerLecture(); if (typeof d.ref !== "string" || !REF.test(d.ref)) return err(400, "demande", "Annonce inconnue.");
      const r = await releverAnnonce(d.ref, s.cle, s.appel); if (!r) return err(404, "annonce", "Cette annonce n'existe plus.");
      const v = rapprocher(identite(b, A), identiteReleve(r));
      if (v.niveau === "non") return err(409, "different", `Cette annonce ne ressemble pas assez à ce bien : ${v.contre.join(", ").toLowerCase() || "trop peu de points communs"}.`);
      await rattacher(b.id, r, v.niveau, [...v.raisons, "Confirmé par vous"]);
      return await rendre(b.id, { direct: direct([r]) });
    }
    if (d.action === "detacher") {
      const a = A.find((x) => x.id === d.annonce); if (!a) return err(404, "annonce", "Cette annonce n'est plus rattachée à ce bien.");
      if (A.length === 1 && b.origine === "annonce") return err(409, "derniere", "C'est la seule annonce de ce bien. Retirez plutôt le bien de votre portefeuille.");
      await s.detacher(user.id, b.id, a.id); await recaler(b.id);
      return await rendre(b.id);
    }
    if (d.action === "fusionner" || d.action === "differents") {
      const o = p.biens.find((x) => x.id === d.autre && x.id !== b.id); if (!o) return absent();
      if (d.action === "differents") { await s.changer(user.id, b.id, { differents: [...b.differents.filter((x) => p.biens.some((y) => y.id === x)), o.id].slice(-200) }); return await rendre(b.id); }
      const v = rapprocher(identite(b, A), identite(o, p.annonces.filter((a) => a.bien_id === o.id)));
      if (v.niveau === "non") return err(409, "different", "Ces deux biens ne se ressemblent pas assez pour être réunis.");
      if (!await s.fusionner(user.id, b.id, o.id, v.niveau, [...v.raisons, "Confirmé par vous"])) return absent();
      await recaler(b.id); await s.oublierMarche(user.id, b.id);
      return await rendre(b.id);
    }
    return err(400, "demande", "Demande inconnue.");
  } catch (e) {
    if (e instanceof Refus) return err(e.statut, e.code, e.message);
    if (e instanceof ErreurCatalogue) return err(e.statut, "catalogue", e.message);
    console.error("portefeuille", e instanceof Error ? `${e.name} ${e.message.slice(0, 200)}` : "erreur");
    return err(503, "base", "Le service ne répond pas. Réessayez dans un instant.");
  }
}

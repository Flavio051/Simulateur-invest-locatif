// Le déroulé d'une demande, sans dépendre de Supabase ni du modèle : tout passe par « Services », remplacé dans les tests.
import { type Entree as Porte, estTesteur, passer } from "../_shared/porte.ts";
import { bilan, CHAMPS, concerne, controler, type Criteres, nomDe, PARCOURS, type Parcours, saisir } from "../_shared/projet.ts";
import { calculer, detailsPourIA, lireReglages } from "../_shared/calcul.ts";
import { choisirFiches, FICHES, fichesPourIA, lignesSources, sansSources } from "../_shared/fiches.ts";
import { type Conso, Illisible, nonServi, type Sortie } from "../_shared/ia.ts";
import { lireBiens, lireChiffres, lireSimulation, pourIA, sansChiffreInvente, type Simulation, simulationPourIA } from "../_shared/etude.ts";
import { type Droits, pluriel } from "../_shared/formule.ts";
import { FOURNISSEURS, type Portefeuille, portefeuillePourIA } from "../_shared/portefeuille.ts";
import { SOURCE_DVF } from "../_shared/dvf.ts";
import type { Entree, Message } from "./modele.ts";
import { aReprendre, type ARetenir, contextePourIA, type Conversation, CONVERSATIONS_MAX, type Dossier, estParcours, ligne, lireCriteres, lireMemoire, type Projet, type Souvenir, SOUVENIRS_MAX, type Statut, STATUTS, tableau, titreDe, TITRE_MAX, vueConversation, vueLibre, vueProjet } from "./espace.ts";

export type { Conversation, Dossier, Projet, Souvenir };
export interface Ligne extends Message { choix: string[] }
/** Où écrire : dans un projet, ou dans une discussion sans projet. L'échange (question, réponse) appartient toujours à une discussion. */
export interface Ecriture { projet: string | null; conversation: string | null; parcours: Parcours | null; poser: Criteres; retirer: string[]; question?: string; reponse?: string; choix?: string[]; souvenirs?: ARetenir[] }
export interface Compte { prenom: string; nom: string }
// Chaque accès à la base reçoit le compte : rien n'est lu ni écrit par un seul identifiant.
export interface Services extends Porte {
  testeurs: string[];
  droits(user: string): Promise<Droits>;
  compte(user: string): Promise<Compte>;
  nommer(user: string, c: Compte): Promise<void>;
  projets(user: string): Promise<Projet[]>;
  creer(user: string, p: Pick<Projet, "nom" | "description" | "parcours" | "criteres">, conversation: string | null): Promise<string | null>;
  decrire(user: string, projet: string, x: Partial<Pick<Projet, "nom" | "description" | "statut">>): Promise<void>;
  supprimer(user: string, projet: string, discussions: boolean): Promise<void>;
  historique(user: string, projet: string): Promise<Array<{ champ: string; critere: Criteres[string] | null; date: string }>>;
  conversations(user: string): Promise<Conversation[]>; // les plus récentes d'abord
  creerConversation(user: string, projet: string | null, titre: string, bien?: string | null): Promise<string>;
  parlerDe(user: string, conversation: string, bien: string | null): Promise<void>;
  portefeuille(user: string): Promise<Portefeuille>;
  renommer(user: string, conversation: string, titre: string): Promise<void>;
  ranger(user: string, conversation: string, projet: string | null, parcours: Parcours | null, reprendre: Criteres): Promise<boolean>;
  supprimerConversation(user: string, conversation: string): Promise<void>;
  chercher(user: string, texte: string): Promise<Array<{ id: string; extrait: string }>>;
  messages(user: string, conversation: string): Promise<Ligne[]>;
  enregistrer(user: string, e: Ecriture): Promise<boolean>; // false : projet ou discussion supprimé, ou déplacé entre-temps
  souvenirs(user: string): Promise<Souvenir[]>; // les plus récents d'abord
  garderSouvenir(user: string, s: { id: number | null; projet: string | null; texte: string; confirme: boolean }): Promise<void>;
  oublierSouvenir(user: string, id: number): Promise<void>;
  dossier(user: string, projet?: string): Promise<Dossier>;
  lierSimulation(user: string, projet: string, x: { simulation: string; nom: string; chiffres: Simulation["chiffres"] }): Promise<void>;
  delierSimulation(user: string, projet: string, simulation: string): Promise<void>;
  reserver(user: string, perso?: boolean): Promise<{ ok: boolean; id?: string; motif?: string }>;
  terminer(id: string, statut: "ok" | "echec", s?: Conso): Promise<void>;
  annuler(id: string): Promise<void>; // appel que le fournisseur n'a pas servi : il ne compte pour personne
  perso?(user: string): Promise<((e: Entree) => Promise<Sortie>) | null>; // l'IA de la personne, si elle a enregistré sa clé
  converser: ((e: Entree) => Promise<Sortie>) | null; // null tant que la clé de l'IA n'est pas posée
}
/** MEMOIRE : derniers messages envoyés à l'IA. Le reste est résumé par le projet et la mémoire, pour limiter le coût. */
export const MESSAGE_MAX = 2000, MEMOIRE = 24;
/** Le portefeuille n'est joint que si la question peut en parler : il allonge chaque appel à l'IA. */
const PARLE_BIENS = /portefeuille|suivi|surveill|baiss|hauss|annonce|n[ée]goci|[ée]volu|historique|int[ée]ressant|compar|ventes?\b|dvf|\bbiens?\b|\bprix\b/i;
const jourFr = (d: string) => d.slice(0, 10).split("-").reverse().join("/");

/** D'où viennent les chiffres d'un bien suivi, écrit par le serveur : l'IA ne peut ni l'oublier ni l'inventer. */
function sourcesBiens(texte: string, p: Portefeuille, bien: string | null): string[] {
  const cites = bien ? p.biens.filter((b) => b.id === bien) : p.biens.filter((b) => texte.includes(b.nom)), L: string[] = [];
  for (const b of cites.slice(0, 4)) {
    const F = [...new Set(p.evenements.filter((e) => e.bien_id === b.id).map((e) => FOURNISSEURS[e.source] ?? e.source))], m = p.marches.find((x) => x.bien_id === b.id);
    if (F.length) L.push(`Prix de « ${b.nom} » (${F.join(", ")}${b.releve_le ? `, lu le ${jourFr(b.releve_le)}` : ""})`);
    if (m?.donnees.etat === "ok" && /vente|m[ée]dian|dvf|fourchette|march[ée]/i.test(texte) && !L.some((x) => x.startsWith(SOURCE_DVF.nom))) L.push(`${SOURCE_DVF.nom}, collecte du ${jourFr(m.collecte_le)} : ${SOURCE_DVF.url}`);
  }
  return L;
}
export async function traiter(req: Request, s: Services): Promise<Response> {
  const passage = await passer(req, s, 30000, "Message trop long.");
  if (passage instanceof Response) return passage;
  const { user, corps: d, rep, err } = passage;
  const absent = () => err(404, "projet", "Ce projet n'existe plus.");
  const sansDiscussion = () => err(404, "discussion", "Cette discussion n'existe plus.");
  const date = new Date().toISOString(), testeur = estTesteur(user, s.testeurs);
  try {
    // Ce qui ne demande ni projet ni discussion
    if (d.action === "compte") {
      const c = { prenom: ligne(d.prenom, 60), nom: ligne(d.nom, 60) };
      await s.nommer(user.id, c);
      return rep(200, { compte: c });
    }
    if (d.action === "tableau") return rep(200, tableau(await s.dossier(user.id)));
    if (d.action === "chercher") {
      const t = ligne(d.texte, 80);
      return rep(200, { trouvees: t.length < 2 ? [] : await s.chercher(user.id, t) });
    }
    const [projets, conversations] = await Promise.all([s.projets(user.id), s.conversations(user.id)]);
    const c = d.conversation ? conversations.find((x) => x.id === d.conversation) ?? null : null;
    if (d.conversation && !c) return sansDiscussion();
    // Le projet d'une discussion est celui où elle est rangée, jamais celui que le navigateur annonce
    const vise = c && !["ranger", "creer"].includes(d.action) ? c.projet_id : d.projet || null, p = vise ? projets.find((x) => x.id === vise) ?? null : null;
    if (vise && !p) return absent();
    const relire = async (id: string | null) => id ? (await s.projets(user.id)).find((x) => x.id === id) ?? null : null;
    const discussion = async (id: string) => (await s.conversations(user.id)).find((x) => x.id === id) ?? null;

    if (d.action === "ouvrir") {
      const [messages, souvenirs, compte, perso] = await Promise.all([c ? s.messages(user.id, c.id) : [], s.souvenirs(user.id), s.compte(user.id), testeur ? s.perso?.(user.id) : null]);
      return rep(200, { ia: testeur && !!(s.converser || perso), testeur, champs: CHAMPS, parcours: PARCOURS, statuts: STATUTS, compte, projets: projets.map(vueProjet), conversations: conversations.map(vueConversation), conversation: c && vueConversation(c), projet: p ? vueProjet(p) : vueLibre(c), messages, souvenirs });
    }
    if (d.action === "creer") {
      const max = (await s.droits(user.id)).projets_max;
      if (projets.length >= max) return err(409, "limite", `Votre formule permet ${pluriel(max, "projet")}. Supprimez-en un pour en commencer un autre.`);
      const parcours: Parcours | null = estParcours(d.parcours) ? d.parcours : c?.parcours ?? null, lus = lireCriteres(d.criteres, parcours, {}, date);
      if (typeof lus === "string") return err(422, "valeur", lus);
      const nom = ligne(d.nom, TITRE_MAX) || (parcours ? PARCOURS[parcours] : "Nouveau projet"), description = typeof d.description === "string" ? d.description.trim().slice(0, 1000) : "";
      const id = await s.creer(user.id, { nom, description, parcours, criteres: { ...(c ? aReprendre(c, { parcours, criteres: {} }) : {}), ...lus.poser } }, c?.id ?? null);
      if (!id) return sansDiscussion();
      const n = (await relire(id))!, r = c && await discussion(c.id);
      return rep(200, { projet: vueProjet(n), ...(r ? { conversation: vueConversation(r) } : {}) });
    }
    if (d.action === "decrire") { // nom, description, statut et informations d'un projet, depuis son formulaire
      if (!p) return absent();
      const parcours = estParcours(d.parcours) ? d.parcours : p.parcours, lus = lireCriteres(d.criteres, parcours, p.criteres, date), x: Parameters<Services["decrire"]>[2] = {};
      if (typeof lus === "string") return err(422, "valeur", lus);
      if (d.nom !== undefined) { x.nom = ligne(d.nom, TITRE_MAX); if (!x.nom) return err(422, "valeur", "Donnez un nom à ce projet."); }
      if (typeof d.description === "string") x.description = d.description.trim().slice(0, 1000);
      if (typeof d.statut === "string") { if (!Object.hasOwn(STATUTS, d.statut)) return err(400, "valeur", "Statut inconnu."); x.statut = d.statut as Statut; }
      if (parcours !== p.parcours || Object.keys(lus.poser).length || lus.retirer.length) if (!await s.enregistrer(user.id, { projet: p.id, conversation: null, parcours, ...lus })) return absent();
      await s.decrire(user.id, p.id, x);
      const n = await relire(p.id);
      return n ? rep(200, { projet: vueProjet(n) }) : absent();
    }
    if (d.action === "supprimer") {
      if (!p) return absent();
      await s.supprimer(user.id, p.id, d.discussions === true);
      return rep(200, { ok: true });
    }
    if (d.action === "historique") {
      if (!p) return absent();
      return rep(200, { historique: await s.historique(user.id, p.id) });
    }
    if (d.action === "renommer" || d.action === "ranger" || d.action === "supprimer_discussion") {
      if (!c) return sansDiscussion();
      if (d.action === "supprimer_discussion") { await s.supprimerConversation(user.id, c.id); return rep(200, { ok: true }); }
      if (d.action === "renommer") {
        const titre = ligne(d.titre, TITRE_MAX);
        if (!titre) return err(422, "valeur", "Donnez un titre à cette discussion.");
        await s.renommer(user.id, c.id, titre);
      } else if (!await s.ranger(user.id, c.id, p?.id ?? null, d.reprendre === true ? c.parcours : null, p && d.reprendre === true ? aReprendre(c, p) : {})) return sansDiscussion();
      const n = await discussion(c.id), q = n && await relire(n.projet_id);
      return n ? rep(200, { conversation: vueConversation(n), projet: q ? vueProjet(q) : vueLibre(n) }) : sansDiscussion();
    }
    if (d.action === "souvenir" || d.action === "oublier_souvenir") {
      const L = await s.souvenirs(user.id), avant = d.id === undefined ? null : L.find((x) => x.id === d.id);
      if (d.id !== undefined && !avant) return err(404, "souvenir", "Cette information n'est plus enregistrée.");
      if (d.action === "oublier_souvenir") { if (avant) await s.oublierSouvenir(user.id, avant.id); }
      else {
        const texte = d.texte === undefined && avant ? avant.texte : ligne(d.texte, 300), projet = avant ? avant.projet_id : p?.id ?? null;
        if (!texte) return err(422, "valeur", "Écrivez ce qu'il faut retenir.");
        if (!avant && L.filter((x) => x.projet_id === projet).length >= SOUVENIRS_MAX) return err(409, "limite", "La mémoire est pleine : supprimez une information pour en ajouter une autre.");
        await s.garderSouvenir(user.id, { id: avant?.id ?? null, projet, texte, confirme: true }); // écrit ou relu par la personne : confirmé
      }
      return rep(200, { souvenirs: await s.souvenirs(user.id) });
    }
    if (d.action === "lier_simulation" || d.action === "delier_simulation") {
      if (!p) return absent();
      if (typeof d.simulation !== "string" || !/^[A-Za-z0-9_-]{1,40}$/.test(d.simulation)) return err(400, "demande", "Simulation inconnue.");
      if (d.action === "delier_simulation") await s.delierSimulation(user.id, p.id, d.simulation);
      else {
        const dejaLa = (await s.dossier(user.id, p.id)).simulations;
        if (dejaLa.length >= 100 && !dejaLa.some((x) => x.simulation === d.simulation)) return err(409, "limite", "Ce projet contient déjà 100 simulations.");
        await s.lierSimulation(user.id, p.id, { simulation: d.simulation, nom: ligne(d.nom, TITRE_MAX) || "Simulation", chiffres: lireChiffres(d.chiffres) ?? {} });
      }
      return rep(200, { ok: true });
    }
    const lieu = p ?? c, parcoursActuel = lieu?.parcours ?? null, criteres = lieu?.criteres ?? {};
    if (d.action === "modifier") {
      const e: Ecriture = { projet: p?.id ?? null, conversation: c?.id ?? null, parcours: null, poser: {}, retirer: [] };
      if (d.champ === "parcours") {
        if (!estParcours(d.valeur)) return err(400, "valeur", "Type de projet inconnu.");
        e.parcours = d.valeur;
      } else {
        if (typeof d.champ !== "string" || !concerne(d.champ, parcoursActuel)) return err(400, "champ", "Cette information n'existe pas pour ce projet.");
        if (d.valeur === null || d.valeur === "") e.retirer.push(d.champ);
        else {
          const x = saisir(d.champ, d.valeur, d.importance, date);
          if (!x) return err(422, "valeur", `« ${nomDe(d.champ, parcoursActuel)} » : cette valeur ne convient pas.`);
          e.poser[d.champ] = x;
        }
      }
      if (!p && !c) { // résumé rempli avant le premier message
        if (conversations.length >= CONVERSATIONS_MAX) return err(409, "limite", "Vous avez atteint 1 000 discussions. Supprimez-en pour en ouvrir une autre.");
        e.conversation = await s.creerConversation(user.id, null, "Nouvelle discussion");
      }
      if (!await s.enregistrer(user.id, e)) return p ? absent() : sansDiscussion();
      const n = e.conversation ? await discussion(e.conversation) : null, q = await relire(p?.id ?? null);
      return p && !q ? absent() : rep(200, { projet: q ? vueProjet(q) : vueLibre(n), conversation: n && vueConversation(n) });
    }
    if (d.action !== "message") return err(400, "demande", "Demande inconnue.");
    if (!testeur) return err(403, "test", "L'assistant est en phase de test, réservé à quelques comptes. Vos projets, eux, sont bien enregistrés et modifiables à la main.");

    const question = typeof d.texte === "string" ? d.texte.trim() : "";
    if (!question) return err(400, "vide", "Écrivez votre message.");
    if (question.length > MESSAGE_MAX) return err(413, "taille", `Message trop long : ${MESSAGE_MAX} caractères au plus.`);
    const biens = lireBiens(d.biens);
    if (!biens) return err(400, "biens", "Ce bien n'a pas pu être transmis à l'assistant. Rouvrez son analyse et réessayez.");
    const simulation = lireSimulation(d.simulation);
    // Les réglages complets servent au serveur pour calculer ; l'IA n'en reçoit que les résultats
    const reglages = lireReglages(d.reglages), details = reglages && detailsPourIA(reglages);
    const perso = await s.perso?.(user.id) ?? null, converser = perso ?? s.converser;
    if (!converser) return err(503, "ia", "La conversation n'est pas encore activée. Vous pouvez remplir le résumé à la main.");
    if (!c && conversations.length >= CONVERSATIONS_MAX) return err(409, "limite", "Vous avez atteint 1 000 discussions. Supprimez-en pour en ouvrir une autre.");
    const [fil, souvenirs, dossier] = await Promise.all([c ? s.messages(user.id, c.id) : [], s.souvenirs(user.id), p ? s.dossier(user.id, p.id) : null]);
    // Le bien suivi dont on parle : celui de la demande, sinon celui de la discussion. Vide : la personne ne veut plus en parler.
    const vise0 = d.suivi === undefined ? c?.bien_id ?? null : typeof d.suivi === "string" ? d.suivi : null, demandes = [question, ...fil.filter((m) => m.auteur === "personne").slice(-2).map((m) => m.texte)];
    const pf = vise0 || demandes.some((t) => PARLE_BIENS.test(t)) ? await s.portefeuille(user.id) : null, suivi = pf?.biens.find((b) => b.id === vise0) ?? null, suivis = pf && portefeuillePourIA(pf, suivi?.id ?? null, date);
    const messages = fil.slice(-MEMOIRE), contexte = { ...contextePourIA(p, souvenirs, dossier), ...(suivis ? { portefeuille: suivis } : {}) };
    const res = await s.reserver(user.id, !!perso);
    if (!res.ok || !res.id) return err(429, res.motif || "quota", "La limite de messages du jour est atteinte. Vous pouvez continuer à remplir le résumé à la main.");
    const dits = messages.filter((m) => m.auteur === "personne").map((m) => m.texte), fiches = choisirFiches(question, dits.at(-1));
    let conso: Conso | undefined;
    try {
      const sortie = await converser({ parcours: parcoursActuel, criteres, bilan: bilan(parcoursActuel, criteres), messages, question, date, biens, simulation, details, fiches, contexte, nouvelle: !fil.length });
      conso = { modele: sortie.modele, entree: sortie.entree, sortie: sortie.sortie };
      const b = (sortie.brut && typeof sortie.brut === "object" ? sortie.brut : {}) as Record<string, unknown>;
      let reponse = typeof b.reponse === "string" ? b.reponse.trim().slice(0, 3500) : "";
      if (!reponse) throw new Illisible("vide", conso);
      const projet = Object.values(criteres).map((c) => String(c.valeur)), regles = fichesPourIA(fiches, date).map((x) => x.texte);
      // Tout chiffre cité doit venir des calculs, des fiches, du projet ou de la conversation, réponses déjà relues comprises
      const donnees = [JSON.stringify(pourIA(biens)), simulation ? JSON.stringify(simulationPourIA(simulation)) : "", details ? JSON.stringify(details) : "", projet.join(" ; "), JSON.stringify(contexte), question, ...messages.map((m) => sansSources(m.texte))];
      const v = sansChiffreInvente(reponse, [...donnees, ...regles]);
      if (v.retirees) console.warn("assistant : phrases retirées,", v.retirees);
      // Une fiche est citée si l'IA la déclare, ou si un chiffre de la réponse ne vient que d'elle
      const declarees = Array.isArray(b.sources) ? b.sources : [];
      const citees = FICHES.filter((x) => fiches.includes(x) && (declarees.includes(x.id) || (sansChiffreInvente(v.texte, donnees).retirees > 0 && sansChiffreInvente(v.texte, [...donnees, ...fiches.filter((y) => y !== x).map((y) => y.texte)]).retirees > 0)));
      const calcul = calculer(b.calcul, { sources: [question, ...dits, ...projet, details ? JSON.stringify(simulation?.chiffres ?? {}) : ""], reglages });
      reponse = [v.texte, v.retirees ? "J'ai retiré une partie de ma réponse : elle citait un chiffre que je ne peux pas vérifier." : "", calcul, lignesSources(citees.slice(0, 4), pf ? sourcesBiens(v.texte, pf, suivi?.id ?? null) : [])].filter(Boolean).join("\n\n").slice(0, 6000);
      const parcours = estParcours(b.parcours) ? b.parcours : null;
      const ch = controler(b.changements, question, parcours ?? parcoursActuel, criteres, date);
      const choix = (Array.isArray(b.choix) ? b.choix : []).filter((x): x is string => typeof x === "string" && !!x.trim()).map((x) => x.trim().slice(0, 60)).slice(0, 5);
      const retenus = lireMemoire(b.memoire, question, p?.id ?? null, souvenirs);
      // La discussion n'est créée qu'avec sa première réponse : un échec ne laisse pas de discussion vide
      const id = c?.id ?? await s.creerConversation(user.id, p?.id ?? null, titreDe(question, b.titre), suivi?.id ?? null);
      if (c && (c.bien_id ?? null) !== (suivi?.id ?? null)) await s.parlerDe(user.id, c.id, suivi?.id ?? null);
      let garde = false;
      try { garde = await s.enregistrer(user.id, { projet: p?.id ?? null, conversation: id, parcours, poser: ch.poser, retirer: ch.retirer, question, reponse, choix, souvenirs: retenus }); }
      finally { if (!garde && !c) await s.supprimerConversation(user.id, id).catch(() => {}); }
      await s.terminer(res.id, "ok", conso).catch(() => {}); // le décompte est déjà fait : la réponse part quand même
      if (!garde) return err(409, "deplacee", "Cette discussion a été déplacée ou supprimée pendant la réponse. Rouvrez-la et renvoyez votre message.");
      const n = await discussion(id), q = await relire(p?.id ?? null);
      return rep(200, { projet: q ? vueProjet(q) : vueLibre(n), conversation: n && vueConversation(n), message: { auteur: "assistant", texte: reponse, choix }, refuses: ch.refuser, ...(retenus.length ? { souvenirs: await s.souvenirs(user.id) } : {}) });
    } catch (e) {
      const refus = nonServi(e, !!perso);
      if (refus) {
        if (refus.statut !== 429) console.error("assistant", (e as Error).message);
        await s.annuler(res.id).catch(() => {});
        return err(refus.statut, refus.code, refus.message + (refus.code === "epuise" ? " Votre projet, la conversation et votre message sont gardés : vous pourrez reprendre ici, ou continuer dans le résumé à la main." : ""));
      }
      await s.terminer(res.id, "echec", e instanceof Illisible ? e.conso : conso).catch(() => {});
      console.error("assistant", e instanceof Error ? `${e.name} ${e.message.slice(0, 200)}` : "erreur"); // jamais le contenu de l'échange
      return err(502, "service", "L'assistant ne répond pas. Réessayez dans un instant, ou remplissez le résumé à la main.");
    }
  } catch (e) {
    console.error("assistant base", e instanceof Error ? e.message.slice(0, 200) : "erreur");
    return err(503, "base", "Le service ne répond pas. Réessayez dans un instant.");
  }
}

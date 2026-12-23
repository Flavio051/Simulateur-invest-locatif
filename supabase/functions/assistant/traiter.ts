// Le déroulé d'une demande, sans dépendre de Supabase ni du modèle : tout passe par « Services », remplacé dans les tests.
import { type Entree as Porte, estTesteur, passer } from "../_shared/porte.ts";
import { bilan, CHAMPS, concerne, controler, type Criteres, nomDe, PARCOURS, type Parcours, saisir } from "../_shared/projet.ts";
import { calculer, detailsPourIA, lireReglages } from "../_shared/calcul.ts";
import { choisirFiches, FICHES, fichesPourIA, lignesSources, sansSources } from "../_shared/fiches.ts";
import { type Conso, Illisible, nonServi, type Sortie } from "../_shared/ia.ts";
import { lireBiens, lireSimulation, pourIA, sansChiffreInvente, simulationPourIA } from "../_shared/etude.ts";
import { type Droits, pluriel } from "../_shared/formule.ts";
import type { Entree, Message } from "./modele.ts";

export interface Projet { id: string; parcours: Parcours | null; criteres: Criteres; modifie_le: string }
export interface Ligne extends Message { choix: string[] }
export interface Ecriture { parcours: Parcours | null; poser: Criteres; retirer: string[]; question?: string; reponse?: string; choix?: string[] }
// Chaque accès à la base reçoit le compte : aucun projet n'est lu ni écrit par son seul identifiant.
export interface Services extends Porte {
  testeurs: string[];
  droits(user: string): Promise<Droits>;
  projets(user: string): Promise<Projet[]>;
  creer(user: string): Promise<Projet>;
  messages(user: string, projet: string): Promise<Ligne[]>;
  enregistrer(user: string, projet: string, e: Ecriture): Promise<Projet | null>;
  effacerMessages(user: string, projet: string): Promise<void>;
  supprimer(user: string, projet: string): Promise<void>;
  reserver(user: string, perso?: boolean): Promise<{ ok: boolean; id?: string; motif?: string }>;
  terminer(id: string, statut: "ok" | "echec", s?: Conso): Promise<void>;
  annuler(id: string): Promise<void>; // appel que le fournisseur n'a pas servi : il ne compte pour personne
  perso?(user: string): Promise<((e: Entree) => Promise<Sortie>) | null>; // l'IA de la personne, si elle a enregistré sa clé
  converser: ((e: Entree) => Promise<Sortie>) | null; // null tant que la clé de l'IA n'est pas posée
}
export const MESSAGE_MAX = 2000, MEMOIRE = 40;

const estParcours = (p: unknown): p is Parcours => typeof p === "string" && Object.hasOwn(PARCOURS, p);

export async function traiter(req: Request, s: Services): Promise<Response> {
  const passage = await passer(req, s, 30000, "Message trop long.");
  if (passage instanceof Response) return passage;
  const { user, corps: d, rep, err } = passage;
  if (!estTesteur(user, s.testeurs)) return err(403, "test", "L'assistant est en phase de test, réservé à quelques comptes.");
  const vue = (p: Projet) => ({ ...p, bilan: bilan(p.parcours, p.criteres) });
  const absent = () => err(404, "projet", "Ce projet n'existe plus.");
  const date = new Date().toISOString();
  try {
    const projets = await s.projets(user.id);
    if (d.action === "creer") {
      const max = (await s.droits(user.id)).projets_max;
      if (projets.length >= max) return err(409, "limite", `Votre formule permet ${pluriel(max, "projet")}. Supprimez-en un pour en commencer un autre.`);
      return rep(200, { projet: vue(await s.creer(user.id)), messages: [] });
    }
    if (d.action === "ouvrir") {
      const p = d.projet ? projets.find((x) => x.id === d.projet) : projets[0] ?? await s.creer(user.id);
      if (!p) return absent();
      return rep(200, { ia: !!(s.converser || await s.perso?.(user.id)), champs: CHAMPS, parcours: PARCOURS, projets: (projets.length ? projets : [p]).map(vue), projet: vue(p), messages: await s.messages(user.id, p.id) });
    }
    const p = projets.find((x) => x.id === d.projet);
    if (!p) return absent();

    if (d.action === "supprimer") {
      await s.supprimer(user.id, p.id);
      return rep(200, { ok: true });
    }
    if (d.action === "effacer") {
      await s.effacerMessages(user.id, p.id);
      return rep(200, { projet: vue(p), messages: [] });
    }
    if (d.action === "modifier") {
      const e: Ecriture = { parcours: null, poser: {}, retirer: [] };
      if (d.champ === "parcours") {
        if (!estParcours(d.valeur)) return err(400, "valeur", "Type de projet inconnu.");
        e.parcours = d.valeur;
      } else {
        if (typeof d.champ !== "string" || !concerne(d.champ, p.parcours)) return err(400, "champ", "Cette information n'existe pas pour ce projet.");
        if (d.valeur === null || d.valeur === "") e.retirer.push(d.champ);
        else {
          const c = saisir(d.champ, d.valeur, d.importance, date);
          if (!c) return err(422, "valeur", `« ${nomDe(d.champ, p.parcours)} » : cette valeur ne convient pas.`);
          e.poser[d.champ] = c;
        }
      }
      const n = await s.enregistrer(user.id, p.id, e);
      return n ? rep(200, { projet: vue(n) }) : absent();
    }
    if (d.action !== "message") return err(400, "demande", "Demande inconnue.");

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
    const messages = (await s.messages(user.id, p.id)).slice(-MEMOIRE);
    const res = await s.reserver(user.id, !!perso);
    if (!res.ok || !res.id) return err(429, res.motif || "quota", "La limite de messages du jour est atteinte. Vous pouvez continuer à remplir le résumé à la main.");
    const dits = messages.filter((m) => m.auteur === "personne").map((m) => m.texte), fiches = choisirFiches(question, dits.at(-1));
    let conso: Conso | undefined;
    try {
      const sortie = await converser({ parcours: p.parcours, criteres: p.criteres, bilan: bilan(p.parcours, p.criteres), messages, question, date, biens, simulation, details, fiches });
      conso = { modele: sortie.modele, entree: sortie.entree, sortie: sortie.sortie };
      const b = (sortie.brut && typeof sortie.brut === "object" ? sortie.brut : {}) as Record<string, unknown>;
      let reponse = typeof b.reponse === "string" ? b.reponse.trim().slice(0, 3500) : "";
      if (!reponse) throw new Illisible("vide", conso);
      const projet = Object.values(p.criteres).map((c) => String(c.valeur)), regles = fichesPourIA(fiches, date).map((x) => x.texte);
      // Tout chiffre cité doit venir des calculs, des fiches, du projet ou de la conversation, réponses déjà relues comprises
      const donnees = [JSON.stringify(pourIA(biens)), simulation ? JSON.stringify(simulationPourIA(simulation)) : "", details ? JSON.stringify(details) : "", projet.join(" ; "), question, ...messages.map((m) => sansSources(m.texte))];
      const v = sansChiffreInvente(reponse, [...donnees, ...regles]);
      if (v.retirees) console.warn("assistant : phrases retirées,", v.retirees);
      // Une fiche est citée si l'IA la déclare, ou si un chiffre de la réponse ne vient que d'elle
      const declarees = Array.isArray(b.sources) ? b.sources : [];
      const citees = FICHES.filter((x) => fiches.includes(x) && (declarees.includes(x.id) || (sansChiffreInvente(v.texte, donnees).retirees > 0 && sansChiffreInvente(v.texte, [...donnees, ...fiches.filter((y) => y !== x).map((y) => y.texte)]).retirees > 0)));
      const calcul = calculer(b.calcul, { sources: [question, ...dits, ...projet, details ? JSON.stringify(simulation?.chiffres ?? {}) : ""], reglages });
      reponse = [v.texte, v.retirees ? "J'ai retiré une partie de ma réponse : elle citait un chiffre que je ne peux pas vérifier." : "", calcul, lignesSources(citees.slice(0, 4))].filter(Boolean).join("\n\n").slice(0, 6000);
      const parcours = estParcours(b.parcours) ? b.parcours : null;
      const ch = controler(b.changements, question, parcours ?? p.parcours, p.criteres, date);
      const choix = (Array.isArray(b.choix) ? b.choix : []).filter((x): x is string => typeof x === "string" && !!x.trim()).map((x) => x.trim().slice(0, 60)).slice(0, 5);
      const n = await s.enregistrer(user.id, p.id, { parcours, poser: ch.poser, retirer: ch.retirer, question, reponse, choix });
      await s.terminer(res.id, "ok", conso).catch(() => {}); // le décompte est déjà fait : la réponse part quand même
      return n ? rep(200, { projet: vue(n), message: { auteur: "assistant", texte: reponse, choix }, refuses: ch.refuser }) : absent();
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

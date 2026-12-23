import { lireDroits } from "../_shared/formule.ts";
import { iaDuCompte } from "../_shared/cle.ts";
import { choisirIA, iaPerso } from "../_shared/ia-choix.ts";
import { liste } from "../_shared/porte.ts";
import { lirePortefeuille } from "../_shared/suivi-base.ts";
import { admin, env, utilisateur } from "../_shared/serveur.ts";
import { converser } from "./modele.ts";
import { type Compte, type Conversation, type Dossier, type Ligne, type Projet, type Souvenir, traiter } from "./traiter.ts";

const ia = choisirIA(env, "MODELE_ASSISTANT");
function ok<T>(r: { data: unknown; error: { code?: string; message: string } | null }): T {
  if (r.error) throw new Error(`${r.error.code || ""} ${r.error.message}`);
  return r.data as T;
}

Deno.serve((req) => traiter(req, {
  origines: liste(env("ORIGINES_AUTORISEES")),
  testeurs: liste(env("TESTEURS_CATALOGUE")),
  utilisateur,
  droits: (user) => lireDroits(admin, user),
  compte: async (user) => ok<Compte | null>(await admin.from("comptes").select("prenom, nom").eq("user_id", user).maybeSingle()) ?? { prenom: "", nom: "" },
  nommer: async (user, c) => { ok(await admin.from("comptes").upsert({ user_id: user, ...c, modifie_le: new Date().toISOString() })); },
  projets: async (user) => ok<Projet[]>(await admin.from("projets").select("id, nom, description, statut, parcours, criteres, cree_le, modifie_le").eq("user_id", user).order("modifie_le", { ascending: false }).limit(200)),
  creer: async (user, p, conversation) => ok<string | null>(await admin.rpc("creer_projet", { p_user: user, p_nom: p.nom, p_description: p.description, p_parcours: p.parcours, p_criteres: p.criteres, p_conversation: conversation })),
  decrire: async (user, projet, x) => { ok(await admin.from("projets").update({ ...x, modifie_le: new Date().toISOString() }).eq("user_id", user).eq("id", projet)); },
  supprimer: async (user, projet, discussions) => {
    if (discussions) ok(await admin.from("conversations").delete().eq("user_id", user).eq("projet_id", projet));
    ok(await admin.from("projets").delete().eq("user_id", user).eq("id", projet));
  },
  historique: async (user, projet) => ok(await admin.from("criteres_historique").select("champ, critere, date:cree_le").eq("user_id", user).eq("projet_id", projet).order("id", { ascending: false }).limit(100)),
  conversations: async (user) => ok<Conversation[]>(await admin.from("conversations").select("id, titre, projet_id, bien_id, parcours, criteres, cree_le, modifie_le").eq("user_id", user).order("modifie_le", { ascending: false }).limit(1000)),
  creerConversation: async (user, projet, titre, bien) => ok<{ id: string }>(await admin.from("conversations").insert({ user_id: user, projet_id: projet, titre, bien_id: bien ?? null }).select("id").single()).id,
  parlerDe: async (user, id, bien) => { ok(await admin.from("conversations").update({ bien_id: bien }).eq("user_id", user).eq("id", id)); },
  portefeuille: (user) => lirePortefeuille(admin, user),
  renommer: async (user, id, titre) => { ok(await admin.from("conversations").update({ titre }).eq("user_id", user).eq("id", id)); },
  ranger: async (user, id, projet, parcours, reprendre) => ok<boolean>(await admin.rpc("ranger_conversation", { p_user: user, p_conversation: id, p_projet: projet, p_parcours: parcours, p_reprendre: reprendre })),
  supprimerConversation: async (user, id) => { ok(await admin.from("conversations").delete().eq("user_id", user).eq("id", id)); },
  chercher: async (user, texte) => ok(await admin.rpc("chercher_conversations", { p_user: user, p_texte: texte })),
  messages: async (user, id) => ok<Ligne[]>(await admin.from("messages").select("auteur, texte, choix").eq("user_id", user).eq("conversation_id", id).order("id", { ascending: false }).limit(200)).reverse(),
  enregistrer: async (user, e) => ok<boolean>(await admin.rpc("enregistrer_echange", {
    p_user: user, p_projet: e.projet, p_conversation: e.conversation, p_parcours: e.parcours, p_poser: e.poser, p_retirer: e.retirer,
    p_question: e.question ?? null, p_reponse: e.reponse ?? null, p_choix: e.choix ?? [], p_souvenirs: e.souvenirs ?? [],
  })),
  souvenirs: async (user) => ok<Souvenir[]>(await admin.from("souvenirs").select("id, projet_id, conversation_id, texte, origine, confirme, cree_le").eq("user_id", user).order("id", { ascending: false }).limit(1000)),
  garderSouvenir: async (user, x) => {
    ok(x.id === null ? await admin.from("souvenirs").insert({ user_id: user, projet_id: x.projet, texte: x.texte, origine: "saisi", confirme: x.confirme })
      : await admin.from("souvenirs").update({ texte: x.texte, confirme: x.confirme, modifie_le: new Date().toISOString() }).eq("user_id", user).eq("id", x.id));
  },
  oublierSouvenir: async (user, id) => { ok(await admin.from("souvenirs").delete().eq("user_id", user).eq("id", id)); },
  dossier: async (user, projet) => {
    // deno-lint-ignore no-explicit-any
    const lire = async (table: string, colonnes: string, ordre: string, max: number) => { const q = admin.from(table).select(colonnes).eq("user_id", user); return ok<any>(await (projet ? q.eq("projet_id", projet) : q).order(ordre, { ascending: false }).limit(max)); };
    const [analyses, suivis, recherches, simulations] = await Promise.all([
      lire("analyses_biens", "projet_id, ref, type, ville, chiffres, date:modifie_le", "modifie_le", 60),
      lire("biens_suivis", "projet_id, ref, statut, commentaire, apercu, date:modifie_le", "modifie_le", 1000),
      lire("recherches", "projet_id, resume, biens, date:cree_le", "id", 100),
      lire("projets_simulations", "projet_id, simulation, nom, chiffres, date:modifie_le", "modifie_le", 200),
    ]);
    return { analyses, suivis, recherches, simulations } as Dossier;
  },
  lierSimulation: async (user, projet, x) => { ok(await admin.from("projets_simulations").upsert({ user_id: user, projet_id: projet, ...x, modifie_le: new Date().toISOString() }, { onConflict: "projet_id,simulation" })); },
  delierSimulation: async (user, projet, simulation) => { ok(await admin.from("projets_simulations").delete().eq("user_id", user).eq("projet_id", projet).eq("simulation", simulation)); },
  reserver: async (user, perso) => ok(perso ? await admin.rpc("reserver_perso", { p_user: user, p_genre: "message" }) : await admin.rpc("reserver_echange", { p_user: user, p_max_compte: +(env("MESSAGES_COMPTE_JOUR") || 60), p_max_total: +(env("MESSAGES_TOTAL_JOUR") || 200) })),
  terminer: async (id, statut, s) => { ok(await admin.from("echanges_ia").update({ statut, modele: s?.modele ?? null, jetons_entree: s?.entree ?? null, jetons_sortie: s?.sortie ?? null }).eq("id", id)); },
  annuler: async (id) => { ok(await admin.from("echanges_ia").delete().eq("id", id)); },
  perso: async (user) => { const x = await iaDuCompte(admin, user, iaPerso(env)); return x && ((e) => converser(x, e)); },
  converser: ia && ((e) => converser(ia, e)),
}));

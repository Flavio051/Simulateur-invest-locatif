import Anthropic from "@anthropic-ai/sdk";
import { liste } from "../_shared/porte.ts";
import { admin, env, utilisateur } from "../_shared/serveur.ts";
import { converser } from "./modele.ts";
import { type Ligne, type Projet, traiter } from "./traiter.ts";

const cle = env("ANTHROPIC_API_KEY");
// La fonction doit répondre avant 150 s : un essai de 60 s, puis un second au plus.
const claude = cle ? new Anthropic({ apiKey: cle, timeout: 60_000, maxRetries: 1 }) : null;
const COLONNES = "id, parcours, criteres, modifie_le";
function ok<T>(r: { data: unknown; error: { code?: string; message: string } | null }): T {
  if (r.error) throw new Error(`${r.error.code || ""} ${r.error.message}`);
  return r.data as T;
}

Deno.serve((req) => traiter(req, {
  origines: liste(env("ORIGINES_AUTORISEES")),
  testeurs: liste(env("TESTEURS_CATALOGUE")),
  utilisateur,
  projets: async (user) => ok<Projet[]>(await admin.from("projets").select(COLONNES).eq("user_id", user).order("modifie_le", { ascending: false }).limit(50)),
  creer: async (user) => ok<Projet>(await admin.from("projets").insert({ user_id: user }).select(COLONNES).single()),
  messages: async (user, projet) => ok<Ligne[]>(await admin.from("messages").select("auteur, texte, choix").eq("user_id", user).eq("projet_id", projet).order("id", { ascending: false }).limit(200)).reverse(),
  enregistrer: async (user, projet, e) => ok<Projet[]>(await admin.rpc("enregistrer_projet", {
    p_user: user, p_projet: projet, p_parcours: e.parcours, p_poser: e.poser, p_retirer: e.retirer,
    p_question: e.question ?? null, p_reponse: e.reponse ?? null, p_choix: e.choix ?? [],
  }).select(COLONNES))[0] ?? null,
  effacerMessages: async (user, projet) => { ok(await admin.from("messages").delete().eq("user_id", user).eq("projet_id", projet)); },
  supprimer: async (user, projet) => { ok(await admin.from("projets").delete().eq("user_id", user).eq("id", projet)); },
  reserver: async (user) => ok(await admin.rpc("reserver_echange", { p_user: user, p_max_compte: +(env("MESSAGES_COMPTE_JOUR") || 60), p_max_total: +(env("MESSAGES_TOTAL_JOUR") || 200) })),
  terminer: async (id, statut, s) => { ok(await admin.from("echanges_ia").update({ statut, modele: s?.modele ?? null, jetons_entree: s?.entree ?? null, jetons_sortie: s?.sortie ?? null }).eq("id", id)); },
  converser: claude && ((e) => converser(claude, env("MODELE_ASSISTANT") || "claude-opus-5-6", e)),
}));

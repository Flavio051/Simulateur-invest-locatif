import { liste } from "../_shared/porte.ts";
import type { Criteres, Parcours } from "../_shared/projet.ts";
import { admin, env, utilisateur } from "../_shared/serveur.ts";
import { traiter } from "./traiter.ts";

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
Deno.serve((req) => traiter(req, {
  origines: liste(env("ORIGINES_AUTORISEES")), testeurs: liste(env("TESTEURS_CATALOGUE")), cle: env("REGROUPE_IMMO_API_KEY"), utilisateur,
  projet: async (user, id) => {
    if (!UUID.test(id)) return null;
    const { data, error } = await admin.from("projets").select("parcours, criteres").eq("user_id", user).eq("id", id).maybeSingle();
    if (error) throw new Error(`${error.code} ${error.message}`);
    return data as { parcours: Parcours | null; criteres: Criteres } | null;
  },
}));

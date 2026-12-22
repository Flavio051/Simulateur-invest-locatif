import { liste } from "../_shared/porte.ts";
import { env, utilisateur } from "../_shared/serveur.ts";
import { traiter } from "./traiter.ts";

Deno.serve((req) => traiter(req, { origines: liste(env("ORIGINES_AUTORISEES")), testeurs: liste(env("TESTEURS_CATALOGUE")), cle: env("REGROUPE_IMMO_API_KEY"), utilisateur }));

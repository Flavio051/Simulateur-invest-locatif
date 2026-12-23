import { essayerCle, modelePerso } from "../_shared/cle.ts";
import { lireDroits } from "../_shared/formule.ts";
import { liste } from "../_shared/porte.ts";
import { admin, env, utilisateur } from "../_shared/serveur.ts";
import { traiter } from "./traiter.ts";

Deno.serve((req) => traiter(req, {
  origines: liste(env("ORIGINES_AUTORISEES")),
  utilisateur,
  droits: (user) => lireDroits(admin, user),
  essayer: (f, cle) => essayerCle(f, cle, modelePerso(env, f)),
  poser: async (user, f, cle) => {
    const { data, error } = await admin.rpc("poser_cle_ia", { p_user: user, p_fournisseur: f, p_cle: cle });
    if (error) throw new Error("poser " + error.code); // le message de la base pourrait citer la clé
    return !!data;
  },
  retirer: async (user) => {
    const { error } = await admin.rpc("retirer_cle_ia", { p_user: user });
    if (error) throw new Error("retirer " + error.code);
  },
}));

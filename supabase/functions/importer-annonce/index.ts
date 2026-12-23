import { lireLien } from "../_shared/catalogue.ts";
import { iaDuCompte } from "../_shared/cle.ts";
import { choisirIA, iaPerso } from "../_shared/ia-choix.ts";
import { liste } from "../_shared/porte.ts";
import { admin, env, utilisateur } from "../_shared/serveur.ts";
import { extraire } from "./modele.ts";
import { traiter } from "./traiter.ts";

const ia = choisirIA(env, "MODELE_IA");
const cleCatalogue = env("REGROUPE_IMMO_API_KEY");

Deno.serve((req) => traiter(req, {
  origines: liste(env("ORIGINES_AUTORISEES")),
  testeurs: liste(env("TESTEURS_CATALOGUE")),
  utilisateur,
  reserver: async (user, perso) => {
    const { data, error } = perso ? await admin.rpc("reserver_perso", { p_user: user, p_genre: "analyse" }) : await admin.rpc("reserver_analyse", { p_user: user, p_plafond_jour: +(env("PLAFOND_ANALYSES_JOUR") || 30) });
    if (error) throw new Error("quota " + error.code);
    return data;
  },
  terminer: async (id, statut, s) => {
    const { error } = await admin.rpc("terminer_analyse", { p_id: id, p_statut: statut, p_modele: s?.modele ?? null, p_entree: s?.entree ?? null, p_sortie: s?.sortie ?? null });
    if (error) console.error("terminer", error.code);
  },
  annuler: async (id) => {
    const { error } = await admin.from("analyses_ia").delete().eq("id", id);
    if (error) console.error("annuler", error.code);
  },
  perso: async (user) => { const x = await iaDuCompte(admin, user, iaPerso(env)); return x && ((e) => extraire(x, e)); },
  testSeul: !!ia?.testSeul,
  extraire: ia && ((e) => extraire(ia, e)),
  lireLien: cleCatalogue ? (lien) => lireLien(lien, cleCatalogue) : null,
}));

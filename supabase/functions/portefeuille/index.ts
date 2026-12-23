import { lireDroits } from "../_shared/formule.ts";
import { liste } from "../_shared/porte.ts";
import type { Signal } from "../_shared/portefeuille.ts";
import { admin, env, utilisateur } from "../_shared/serveur.ts";
import { lirePortefeuille } from "../_shared/suivi-base.ts";
import { traiter } from "./traiter.ts";

function ok<T>(r: { data: unknown; error: { code?: string; message: string } | null }): T {
  if (r.error) throw new Error(`${r.error.code || ""} ${r.error.message}`);
  return r.data as T;
}
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
Deno.serve((req) => traiter(req, {
  origines: liste(env("ORIGINES_AUTORISEES")), testeurs: liste(env("TESTEURS_CATALOGUE")), cle: env("REGROUPE_IMMO_API_KEY"), utilisateur,
  droits: (user) => lireDroits(admin, user),
  projets: async (user) => ok(await admin.from("projets").select("id, nom").eq("user_id", user).order("modifie_le", { ascending: false }).limit(200)),
  lire: (user, bien) => lirePortefeuille(admin, user, bien),
  signaux: async (user) => ok<Signal[]>(await admin.from("biens_alertes").select("id, bien_id, evenement_id, vu, cree_le").eq("user_id", user).order("id", { ascending: false }).limit(100)),
  creer: async (user, b) => ok<{ id: string }>(await admin.from("biens").insert({ user_id: user, ...b }).select("id").single()).id,
  changer: async (user, bien, x) => { ok(await admin.from("biens").update({ ...x, modifie_le: new Date().toISOString() }).eq("user_id", user).eq("id", bien)); },
  retirer: async (user, bien) => { ok(await admin.from("biens").delete().eq("user_id", user).eq("id", bien)); },
  lier: async (user, bien, a) => ok<Array<{ id: number }>>(await admin.from("biens_annonces").upsert({ user_id: user, bien_id: bien, ...a }, { onConflict: "user_id,source,ref", ignoreDuplicates: true }).select("id"))[0]?.id ?? null,
  detacher: async (user, bien, annonce) => { ok(await admin.from("biens_annonces").delete().eq("user_id", user).eq("bien_id", bien).eq("id", annonce)); },
  noter: async (user, bien, annonce, L, alerter, etat) => ok(await admin.rpc("noter_releve", { p_user: user, p_bien: bien, p_annonce: annonce, p_evenements: L, p_alerter: alerter, p_etat: etat })),
  effacerEvenement: async (user, bien, id) => { ok(await admin.from("biens_evenements").delete().eq("user_id", user).eq("bien_id", bien).eq("id", id).eq("source", "saisie")); },
  fusionner: async (user, garder, retirer, confiance, raisons) => ok(await admin.rpc("fusionner_biens", { p_user: user, p_garder: garder, p_retirer: retirer, p_confiance: confiance, p_raisons: raisons })),
  garderMarche: async (user, bien, m) => { ok(await admin.from("biens_marche").upsert({ user_id: user, bien_id: bien, source: "dvf", donnees: m, collecte_le: new Date().toISOString() })); },
  oublierMarche: async (user, bien) => { ok(await admin.from("biens_marche").delete().eq("user_id", user).eq("bien_id", bien)); },
  vues: async (user, bien) => { const q = admin.from("biens_alertes").update({ vu: true }).eq("user_id", user).eq("vu", false); if (!bien || UUID.test(bien)) ok(await (bien ? q.eq("bien_id", bien) : q)); },
}));

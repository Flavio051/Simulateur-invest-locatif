import { lireDroits } from "../_shared/formule.ts";
import { liste } from "../_shared/porte.ts";
import { admin, env } from "../_shared/serveur.ts";
import { lirePortefeuille } from "../_shared/suivi-base.ts";
import { SOURCE } from "../portefeuille/traiter.ts";
import { traiter } from "./traiter.ts";

// deno-lint-ignore no-explicit-any
const ok = (r: { data: any; error: { code?: string; message: string } | null }) => { if (r.error) throw new Error(`${r.error.code || ""} ${r.error.message}`); return r.data; };
Deno.serve((req) => traiter(req, {
  secret: env("SUIVI_SECRET"), active: env("SUIVI_ACTIF") === "oui", plafond: Math.min(500, +(env("SUIVI_BIENS_JOUR") || 100) || 0), cle: env("REGROUPE_IMMO_API_KEY"), testeurs: liste(env("TESTEURS_CATALOGUE")),
  aRelever: async (avant, max) => (ok(await admin.from("biens").select("id, user_id, biens_annonces!inner(source)").eq("biens_annonces.source", SOURCE).or(`releve_le.is.null,releve_le.lt.${avant}`).order("releve_le", { ascending: true, nullsFirst: true }).limit(max)) as Array<{ id: string; user_id: string }>).map((x) => ({ user: x.user_id, bien: x.id })),
  compte: async (user) => { const { data, error } = await admin.auth.admin.getUserById(user); if (error) throw error; return { email: data.user.email_confirmed_at ? data.user.email ?? "" : "", droits: await lireDroits(admin, user) }; },
  lire: (user, bien) => lirePortefeuille(admin, user, bien),
  noter: async (user, bien, annonce, L, alerter, etat) => ok(await admin.rpc("noter_releve", { p_user: user, p_bien: bien, p_annonce: annonce, p_evenements: L, p_alerter: alerter, p_etat: etat })),
}));

import Anthropic from "@anthropic-ai/sdk";
import { createClient } from "@supabase/supabase-js";
import { lireLien } from "../_shared/catalogue.ts";
import { extraire } from "./modele.ts";
import { traiter } from "./traiter.ts";

const env = (k: string) => Deno.env.get(k) || "";
const secrets = env("SUPABASE_SECRET_KEYS");
const admin = createClient(env("SUPABASE_URL"), (secrets && JSON.parse(secrets).default) || env("SUPABASE_SERVICE_ROLE_KEY"), { auth: { persistSession: false, autoRefreshToken: false } });
// La fonction doit répondre avant 150 s : un essai de 60 s, puis un second au plus.
const claude = new Anthropic({ apiKey: env("ANTHROPIC_API_KEY"), timeout: 60_000, maxRetries: 1 });
const cleCatalogue = env("REGROUPE_IMMO_API_KEY");

Deno.serve((req) => traiter(req, {
  origines: env("ORIGINES_AUTORISEES").split(",").map((o) => o.trim()).filter(Boolean),
  utilisateur: async (jeton) => (await admin.auth.getUser(jeton)).data.user?.id ?? null,
  reserver: async (user) => {
    const { data, error } = await admin.rpc("reserver_analyse", { p_user: user, p_plafond_jour: +(env("PLAFOND_ANALYSES_JOUR") || 30) });
    if (error) throw new Error("quota " + error.code);
    return data;
  },
  terminer: async (id, statut, s) => {
    const { error } = await admin.rpc("terminer_analyse", { p_id: id, p_statut: statut, p_modele: s?.modele ?? null, p_entree: s?.entree ?? null, p_sortie: s?.sortie ?? null });
    if (error) console.error("terminer", error.code);
  },
  extraire: (e) => extraire(claude, env("MODELE_IA") || "claude-opus-5-6", e),
  lireLien: cleCatalogue ? (lien) => lireLien(lien, cleCatalogue) : null,
}));

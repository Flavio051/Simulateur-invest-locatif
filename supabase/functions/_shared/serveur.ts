// Accès à Supabase avec la clé secrète, côté serveur seulement.
import { createClient } from "@supabase/supabase-js";
import type { Utilisateur } from "./porte.ts";

export const env = (k: string) => Deno.env.get(k) || "";
const secrets = env("SUPABASE_SECRET_KEYS");
export const admin = createClient(env("SUPABASE_URL"), (secrets && JSON.parse(secrets).default) || env("SUPABASE_SERVICE_ROLE_KEY"), { auth: { persistSession: false, autoRefreshToken: false } });
export const utilisateur = async (jeton: string): Promise<Utilisateur | null> => {
  const u = (await admin.auth.getUser(jeton)).data.user;
  return u ? { id: u.id, email: u.email_confirmed_at ? u.email ?? "" : "" } : null;
};

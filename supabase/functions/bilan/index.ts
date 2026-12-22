// Point d'entrée de la fonction Supabase : lit la configuration, assemble le service.
import Anthropic from "@anthropic-ai/sdk";
import { baseSupabase } from "./base.ts";
import { catalogueDepuis } from "./catalogue.ts";
import { lecteurClaude } from "./modele.ts";
import { creerService } from "./service.ts";

const env = (k: string) => Deno.env.get(k)?.trim() || undefined;
const entier = (k: string, d: number) => { const v = Number(env(k)); return Number.isInteger(v) && v >= 0 && env(k) !== undefined ? v : d; };
// Supabase fournit les nouvelles clés dans un dictionnaire JSON, les anciennes dans des variables à part
const cle = (dico: string, ancienne: string) => { try { const d = JSON.parse(env(dico) ?? "{}"); return d.default ?? Object.values(d)[0] ?? env(ancienne) ?? ""; } catch { return env(ancienne) ?? ""; } };

const cleIA = env("ANTHROPIC_API_KEY"), effort = env("IA_EFFORT");
Deno.serve(creerService({
  base: baseSupabase(env("SUPABASE_URL") ?? "", cle("SUPABASE_PUBLISHABLE_KEYS", "SUPABASE_ANON_KEY"), cle("SUPABASE_SECRET_KEYS", "SUPABASE_SERVICE_ROLE_KEY"), {
    mois: entier("QUOTA_GRATUIT_MOIS", 3), moisPremium: entier("QUOTA_PREMIUM_MOIS", 60), essaisJour: entier("ESSAIS_MAX_JOUR", 15), globalJour: entier("ANALYSES_MAX_JOUR", 50), recherchesJour: entier("RECHERCHES_MAX_JOUR", 40),
  }),
  lire: cleIA ? lecteurClaude(new Anthropic({ apiKey: cleIA, maxRetries: 0, timeout: 130_000 }), env("IA_MODELE") ?? "claude-opus-5-6", effort === "low" || effort === "high" ? effort : "medium") : null,
  catalogue: catalogueDepuis(env),
  origines: (env("ORIGINES_AUTORISEES") ?? "https://flavio051.github.io").split(",").map(o => o.trim().replace(/\/+$/, "")).filter(Boolean),
  journal: m => console.error(m),
}));

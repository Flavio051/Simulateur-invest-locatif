// Quel fournisseur sert l'application. Un seul à la fois, et jamais de passage automatique vers un fournisseur payant.
import Anthropic from "@anthropic-ai/sdk";
import { anthropic } from "./ia-anthropic.ts";
import { type FournisseurPerso, modelePerso } from "./cle.ts";
import { gemini } from "./ia-gemini.ts";
import { openai } from "./ia-openai.ts";
import type { Fournisseur } from "./ia.ts";
import { liste } from "./porte.ts";

// La fonction doit répondre avant 150 s : un essai de 60 s, puis un second au plus.
const claude = (cle: string, modele: string) => anthropic(new Anthropic({ apiKey: cle, timeout: 60_000, maxRetries: 1 }), modele);

/** L'IA payée par la personne, avec sa clé. */
export const iaPerso = (env: (k: string) => string) => (f: FournisseurPerso, cle: string): Fournisseur =>
  f === "openai" ? openai({ cle, modele: modelePerso(env, f) }) : claude(cle, modelePerso(env, f));

/** Le fournisseur de IA_FOURNISSEUR (gemini par défaut), ou null tant que sa clé n'est pas posée. */
export function choisirIA(env: (k: string) => string, modeleClaude: string): Fournisseur | null {
  const f = env("IA_FOURNISSEUR") || "gemini";
  if (f === "gemini") {
    const cle = env("GEMINI_API_KEY");
    return cle ? gemini({ cle, modeles: liste(env("GEMINI_MODELES")), payant: env("GEMINI_PALIER") === "payant" }) : null;
  }
  if (f === "anthropic") {
    const cle = env("ANTHROPIC_API_KEY");
    return cle ? claude(cle, env(modeleClaude) || "claude-opus-5-6") : null;
  }
  console.error("IA_FOURNISSEUR inconnu");
  return null;
}

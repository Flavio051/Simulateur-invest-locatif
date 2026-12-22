import Anthropic from "@anthropic-ai/sdk";
import { CONSIGNE, SCHEMA } from "../_shared/annonce.ts";

export interface Entree { texte: string; photos: Array<{ type: "image/jpeg" | "image/png" | "image/webp"; data: string }>; pdf: string | null }
export interface Sortie { brut: unknown; modele: string; entree: number; sortie: number }
// Une réponse inutilisable peut quand même être facturée : on garde ses jetons
export class Illisible extends Error { constructor(motif: string, readonly conso: Omit<Sortie, "brut">) { super(motif); } }
export class TropLong extends Error {}

const JETONS_MAX = 60000; // un dossier PDF très long coûterait plus que l'abonnement

export async function extraire(client: Anthropic, model: string, e: Entree): Promise<Sortie> {
  const content: Anthropic.Beta.BetaContentBlockParam[] = [];
  if (e.pdf) content.push({ type: "document", source: { type: "base64", media_type: "application/pdf", data: e.pdf } });
  for (const p of e.photos) content.push({ type: "image", source: { type: "base64", media_type: p.type, data: p.data } });
  content.push({ type: "text", text: e.texte ? `<annonce>\n${e.texte}\n</annonce>\n\nExtrais les données de cette annonce.` : "Extrais les données de cette annonce." });
  const messages: Anthropic.Beta.BetaMessageParam[] = [{ role: "user", content }];
  if (e.pdf) {
    const n = await client.beta.messages.countTokens({ model, system: CONSIGNE, messages });
    if (n.input_tokens > JETONS_MAX) throw new TropLong();
  }
  const r = await client.beta.messages.create({
    model, max_tokens: 16000, system: CONSIGNE, messages,
    betas: ["server-side-fallback-2026-07-01"], fallbacks: "default",
    output_config: { effort: "medium", format: { type: "json_schema", schema: SCHEMA } },
  });
  const u = r.usage, conso = { modele: r.model, entree: u.input_tokens + (u.cache_creation_input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0), sortie: u.output_tokens };
  if (r.stop_reason !== "end_turn") throw new Illisible(String(r.stop_reason), conso);
  try { return { brut: JSON.parse(r.content.map((b) => b.type === "text" ? b.text : "").join("")), ...conso }; }
  catch { throw new Illisible("json", conso); }
}

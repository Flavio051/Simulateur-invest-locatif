// Appel à Claude. La clé ne sort jamais du serveur : elle vient des secrets Supabase.
import Anthropic from "@anthropic-ai/sdk";
import { CONSIGNE, SCHEMA } from "./extraction.ts";

export interface Piece { type: "image/jpeg" | "image/png" | "image/webp" | "application/pdf"; data: string }
export interface Demande { texte: string; photos: Piece[]; pdf: Piece | null }
export interface Reponse { brut: unknown; modele: string; entree: number; sortie: number }
export type Lire = (d: Demande) => Promise<Reponse>;

export class ErreurIA extends Error {
  code: string; statut: number; entree: number; sortie: number;
  constructor(code: string, message: string, statut: number, usage?: { input_tokens?: number; output_tokens?: number }) {
    super(message); this.code = code; this.statut = statut; this.entree = usage?.input_tokens ?? 0; this.sortie = usage?.output_tokens ?? 0;
  }
}

type Client = Pick<Anthropic, "beta">;
export function lecteurClaude(client: Client, modele: string, effort: "low" | "medium" | "high"): Lire {
  return async ({ texte, photos, pdf }) => {
    const contenu: Anthropic.Beta.BetaContentBlockParam[] = [];
    if (pdf) contenu.push({ type: "document", title: "Document joint", source: { type: "base64", media_type: "application/pdf", data: pdf.data } });
    photos.forEach((p, i) => contenu.push({ type: "text", text: `Photo ${i + 1} :` }, { type: "image", source: { type: "base64", media_type: p.type as "image/jpeg", data: p.data } }));
    contenu.push({ type: "text", text: texte ? `<annonce>\n${texte.replace(/<\/?annonce>/gi, "")}\n</annonce>` : "Aucun texte fourni : lis le document et les photos." });

    let m: Anthropic.Beta.BetaMessage;
    try {
      m = await client.beta.messages.create({
        model: modele, max_tokens: 16000, system: CONSIGNE,
        output_config: { effort, format: { type: "json_schema", schema: SCHEMA } },
        // Si le modèle principal décline la demande, l'API la confie à un modèle de repli, dans le même appel
        betas: ["server-side-fallback-2026-07-01"], fallbacks: "default",
        messages: [{ role: "user", content: contenu }],
      });
    } catch (e) {
      if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError) throw new ErreurIA("ia_cle", "La clé du service d'IA est refusée.", 503);
      if (e instanceof Anthropic.RateLimitError) throw new ErreurIA("ia_occupee", "Le service d'IA est très demandé. Réessaie dans une minute.", 503);
      if (e instanceof Anthropic.BadRequestError) throw new ErreurIA("ia_demande", "Le service d'IA n'a pas pu lire ces documents.", 422);
      if (e instanceof Anthropic.APIError) throw new ErreurIA("ia_indisponible", "Le service d'IA ne répond pas. Réessaie dans un instant.", 503);
      throw e;
    }
    const usage = m.usage;
    if (m.stop_reason === "refusal") throw new ErreurIA("ia_refus", "L'IA n'a pas voulu lire ce contenu. Utilise l'import classique.", 422, usage);
    if (m.stop_reason !== "end_turn") throw new ErreurIA("ia_incomplete", "La lecture est incomplète. Réessaie avec moins de contenu.", 502, usage);
    const t = m.content.map(b => b.type === "text" ? b.text : "").join("");
    try { return { brut: JSON.parse(t), modele: m.model, entree: usage.input_tokens, sortie: usage.output_tokens }; }
    catch { throw new ErreurIA("ia_incomplete", "La lecture est incomplète. Réessaie.", 502, usage); }
  };
}

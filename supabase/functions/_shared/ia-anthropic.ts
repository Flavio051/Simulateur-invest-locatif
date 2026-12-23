import Anthropic from "@anthropic-ai/sdk";
import { CleRefusee, type Demande, Epuise, type Fournisseur, Illisible, lireJson, type Sortie, Surcharge, TropLong } from "./ia.ts";

export function anthropic(client: Anthropic, model: string): Fournisseur {
  async function generer(d: Demande): Promise<Sortie> {
    const garde = d.cache ? { cache_control: { type: "ephemeral" as const } } : {}, der = d.tours.length - 1;
    const system: Anthropic.Beta.BetaTextBlockParam[] = [{ type: "text", text: d.consigne, ...garde }];
    const messages = d.tours.map((t, i): Anthropic.Beta.BetaMessageParam => ({
      role: t.auteur === "personne" ? "user" : "assistant",
      content: [
        ...(i === der ? d.fichiers ?? [] : []).map((f): Anthropic.Beta.BetaContentBlockParam => f.type === "application/pdf"
          ? { type: "document", source: { type: "base64", media_type: f.type, data: f.data } }
          : { type: "image", source: { type: "base64", media_type: f.type, data: f.data } }),
        // Le dernier tour change à chaque fois : le cache s'arrête juste avant
        { type: "text", text: t.texte, ...(i === der - 1 ? garde : {}) },
      ],
    }));
    if (d.entreeMax && (await client.beta.messages.countTokens({ model, system, messages })).input_tokens > d.entreeMax) throw new TropLong();
    const r = await client.beta.messages.create({
      model, max_tokens: d.sortieMax, system, messages,
      betas: ["server-side-fallback-2026-07-01"], fallbacks: "default",
      output_config: { effort: d.effort, format: { type: "json_schema", schema: d.schema as Record<string, unknown> } },
    });
    const u = r.usage, conso = { modele: r.model, entree: u.input_tokens + (u.cache_creation_input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0), sortie: u.output_tokens };
    if (r.stop_reason !== "end_turn") throw new Illisible(String(r.stop_reason), conso);
    return lireJson(r.content.map((b) => b.type === "text" ? b.text : "").join(""), conso);
  }
  return {
    nom: "Anthropic (Claude)",
    testSeul: false,
    generer: (d) => generer(d).catch((e) => {
      if (e instanceof Anthropic.RateLimitError) throw new Epuise("minute");
      if (e instanceof Anthropic.InternalServerError || e instanceof Anthropic.APIConnectionError) throw new Surcharge("anthropic " + (e.status ?? "injoignable"));
      if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError) throw new CleRefusee("anthropic " + e.status);
      if (e instanceof Anthropic.BadRequestError && /credit balance/i.test(e.message)) throw new Epuise("jour");
      throw e;
    }),
  };
}

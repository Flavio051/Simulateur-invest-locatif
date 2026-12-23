// OpenAI, par son API REST (Responses). Sert seulement avec la clé personnelle d'un compte : le site n'a pas de clé OpenAI.
import { CleRefusee, type Demande, Epuise, type Fournisseur, Illisible, lireJson, type Sortie, Surcharge } from "./ia.ts";

export function openai(o: { cle: string; modele: string; fetch?: typeof fetch }): Fournisseur {
  const aller = o.fetch ?? fetch;
  async function generer(d: Demande): Promise<Sortie> {
    // Demande.entreeMax n'est pas appliqué : c'est la personne qui paie, et le poids des fichiers est déjà limité
    const input = [{ role: "system", content: d.consigne }, ...d.tours.map((t, i) => {
      const fichiers = i === d.tours.length - 1 ? d.fichiers ?? [] : [];
      return {
        role: t.auteur === "personne" ? "user" : "assistant",
        content: !fichiers.length ? t.texte : [
          ...fichiers.map((f) => f.type === "application/pdf"
            ? { type: "input_file", filename: "annonce.pdf", file_data: `data:${f.type};base64,${f.data}` }
            : { type: "input_image", image_url: `data:${f.type};base64,${f.data}` }),
          { type: "input_text", text: t.texte },
        ],
      };
    })];
    let r: Response;
    try {
      r = await aller("https://api.openai.com/v1/responses", {
        method: "POST", headers: { "content-type": "application/json", authorization: "Bearer " + o.cle }, signal: AbortSignal.timeout(110_000),
        body: JSON.stringify({
          model: o.modele, input, store: false, max_output_tokens: d.sortieMax, reasoning: { effort: d.effort },
          text: { format: { type: "json_schema", name: "reponse", schema: d.schema, strict: true } },
        }),
      });
    } catch (e) { throw new Surcharge(`openai injoignable ${e instanceof Error ? e.name : ""}`); }
    const j = await r.json().catch(() => null);
    if (!r.ok || !j) {
      const code = String(j?.error?.code || j?.error?.type || ""), motif = `openai ${r.status} ${code}`; // jamais le message, qui peut citer la demande
      if (r.status === 401 || r.status === 403 || code === "model_not_found") throw new CleRefusee(motif);
      if (r.status === 429) throw new Epuise(/credit|limit_exceeded|insufficient_quota/.test(code) ? "jour" : "minute");
      if (r.status >= 500 || r.ok) throw new Surcharge(motif);
      throw new Error(motif);
    }
    const conso = { modele: j.model || o.modele, entree: j.usage?.input_tokens ?? 0, sortie: j.usage?.output_tokens ?? 0 };
    // deno-lint-ignore no-explicit-any
    const parts = (j.output ?? []).filter((x: any) => x.type === "message").flatMap((x: any) => x.content ?? []);
    if (j.status !== "completed" || parts.some((p: { type: string }) => p.type === "refusal")) throw new Illisible(j.incomplete_details?.reason || (j.status === "completed" ? "refus" : String(j.status)), conso);
    return lireJson(parts.map((p: { type: string; text?: string }) => p.type === "output_text" ? p.text ?? "" : "").join(""), conso);
  }
  return { nom: "OpenAI", testSeul: false, generer };
}

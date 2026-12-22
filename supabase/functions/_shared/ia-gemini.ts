// Google Gemini, par son API REST (generateContent). La clé reste sur le serveur et ne part que dans un en-tête.
import { type Conso, type Demande, Epuise, type Fournisseur, Illisible, lireJson, type Sortie, TropLong } from "./ia.ts";

const API = "https://generativelanguage.googleapis.com/v1beta/models/";
// Le quota gratuit est compté par modèle : quand le premier est épuisé, le suivant prend le relais. Gratuits tous les deux.
export const MODELES = ["gemini-3.8-flash", "gemini-3.5-flash-lite"];
const pause = (ms: number) => new Promise((ok) => setTimeout(ok, ms));

// deno-lint-ignore no-explicit-any
function epuise(e: any): Epuise {
  const quotas = (Array.isArray(e?.error?.details) ? e.error.details : []).flatMap((d: { violations?: Array<{ quotaId?: string }> }) => d?.violations || []);
  return new Epuise(quotas.some((q: { quotaId?: string }) => /PerDay/i.test(q?.quotaId || "")) ? "jour" : "minute");
}

export function gemini(o: { cle: string; modeles?: string[]; payant?: boolean; fetch?: typeof fetch; attente?: number }): Fournisseur {
  const modeles = o.modeles?.length ? o.modeles : MODELES, aller = o.fetch ?? fetch;
  // La fonction doit répondre avant 150 s : un essai de 60 s, puis un second au plus.
  async function appel(modele: string, methode: string, corps: unknown, essais = 2) {
    for (let i = 1; ; i++) {
      let r: Response;
      try {
        r = await aller(API + encodeURIComponent(modele) + ":" + methode, { method: "POST", headers: { "content-type": "application/json", "x-goog-api-key": o.cle }, body: JSON.stringify(corps), signal: AbortSignal.timeout(60_000) });
      } catch (e) {
        if (i < essais) { await pause(o.attente ?? 1000); continue; }
        throw new Error("gemini injoignable " + (e instanceof Error ? e.name : ""));
      }
      if (r.ok) return await r.json();
      const e = await r.json().catch(() => null);
      if (r.status === 429) throw epuise(e);
      if (r.status >= 500 && i < essais) { await pause(o.attente ?? 1000); continue; }
      throw new Error(`gemini ${r.status} ${e?.error?.status || ""}`); // jamais le message de Google, qui peut citer la demande
    }
  }
  async function essayer(modele: string, d: Demande): Promise<Sortie> {
    const contents = d.tours.map((t, i) => ({
      role: t.auteur === "personne" ? "user" : "model",
      parts: [...(i === d.tours.length - 1 ? d.fichiers ?? [] : []).map((f) => ({ inlineData: { mimeType: f.type, data: f.data } })), { text: t.texte }],
    }));
    const base = { systemInstruction: { parts: [{ text: d.consigne }] }, contents };
    if (d.entreeMax) {
      const n = await appel(modele, "countTokens", { generateContentRequest: { model: "models/" + modele, ...base } });
      if (n.totalTokens > d.entreeMax) throw new TropLong();
    }
    const r = await appel(modele, "generateContent", {
      ...base,
      store: false, // pas de journal des échanges dans le projet Google
      generationConfig: { maxOutputTokens: d.sortieMax, thinkingConfig: { thinkingLevel: d.effort.toUpperCase() }, responseFormat: { text: { mimeType: "APPLICATION_JSON", schema: d.schema } } },
    });
    const u = r.usageMetadata ?? {}, c = r.candidates?.[0];
    const conso: Conso = { modele: r.modelVersion || modele, entree: u.promptTokenCount ?? 0, sortie: (u.candidatesTokenCount ?? 0) + (u.thoughtsTokenCount ?? 0) };
    if (c?.finishReason !== "STOP") throw new Illisible(String(c?.finishReason || r.promptFeedback?.blockReason || "vide"), conso);
    return lireJson((c.content?.parts ?? []).map((p: { text?: string; thought?: boolean }) => p.thought ? "" : p.text ?? "").join(""), conso);
  }
  return {
    nom: "Google (Gemini)",
    testSeul: !o.payant,
    async generer(d) {
      let dernier: Epuise | undefined;
      for (const m of modeles) {
        try { return await essayer(m, d); }
        catch (e) {
          if (!(e instanceof Epuise)) throw e;
          if (!dernier || e.periode === "minute") dernier = e; // un seul modèle à attendre une minute suffit pour reprendre
        }
      }
      throw dernier!;
    },
  };
}

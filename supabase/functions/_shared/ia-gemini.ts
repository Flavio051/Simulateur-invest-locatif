// Google Gemini, par son API REST (generateContent). La clé reste sur le serveur et ne part que dans un en-tête.
import { CleRefusee, type Conso, type Demande, Epuise, type Fournisseur, Illisible, lireJson, type Sortie, Surcharge, TropLong } from "./ia.ts";

const API = "https://generativelanguage.googleapis.com/v1beta/models/";
// Quota gratuit et surcharge se jouent modèle par modèle : quand le premier ne sert pas, le suivant prend le relais. Gratuits tous les deux.
export const MODELES = ["gemini-3.8-flash", "gemini-3.5-flash-lite"];
const pause = (ms: number) => new Promise((ok) => setTimeout(ok, ms));

// deno-lint-ignore no-explicit-any
function epuise(e: any): Epuise {
  const quotas = (Array.isArray(e?.error?.details) ? e.error.details : []).flatMap((d: { violations?: Array<{ quotaId?: string }> }) => d?.violations || []);
  return new Epuise(quotas.some((q: { quotaId?: string }) => /PerDay/i.test(q?.quotaId || "")) ? "jour" : "minute");
}

export function gemini(o: { cle: string; modeles?: string[]; payant?: boolean; fetch?: typeof fetch; attente?: number }): Fournisseur {
  const modeles = o.modeles?.length ? o.modeles : MODELES, aller = o.fetch ?? fetch;
  async function appel(modele: string, methode: string, corps: unknown, delai: number) {
    let r: Response;
    try {
      r = await aller(API + encodeURIComponent(modele) + ":" + methode, { method: "POST", headers: { "content-type": "application/json", "x-goog-api-key": o.cle }, body: JSON.stringify(corps), signal: AbortSignal.timeout(delai) });
      if (r.ok) return await r.json();
    } catch (e) {
      throw new Surcharge(`gemini injoignable ${modele} ${e instanceof Error ? e.name : ""}`);
    }
    const e = await r.json().catch(() => null), motif = `gemini ${r.status} ${e?.error?.status || ""}`; // jamais le message de Google, qui peut citer la demande
    if (r.status === 429) throw epuise(e);
    if (r.status >= 500) throw new Surcharge(`${motif} ${modele}`);
    if (r.status === 401 || r.status === 403 || JSON.stringify(e?.error?.details ?? "").includes("API_KEY_INVALID")) throw new CleRefusee(motif);
    throw new Error(motif);
  }
  async function essayer(modele: string, d: Demande, delai: number): Promise<Sortie> {
    const contents = d.tours.map((t, i) => ({
      role: t.auteur === "personne" ? "user" : "model",
      parts: [...(i === d.tours.length - 1 ? d.fichiers ?? [] : []).map((f) => ({ inlineData: { mimeType: f.type, data: f.data } })), { text: t.texte }],
    }));
    const base = { systemInstruction: { parts: [{ text: d.consigne }] }, contents };
    if (d.entreeMax) {
      const n = await appel(modele, "countTokens", { generateContentRequest: { model: "models/" + modele, ...base } }, Math.min(delai, 15_000));
      if (n.totalTokens > d.entreeMax) throw new TropLong();
    }
    const r = await appel(modele, "generateContent", {
      ...base,
      store: false, // pas de journal des échanges dans le projet Google
      generationConfig: { maxOutputTokens: d.sortieMax, thinkingConfig: { thinkingLevel: d.effort.toUpperCase() }, responseFormat: { text: { mimeType: "APPLICATION_JSON", schema: d.schema } } },
    }, delai);
    const u = r.usageMetadata ?? {}, c = r.candidates?.[0];
    const conso: Conso = { modele: r.modelVersion || modele, entree: u.promptTokenCount ?? 0, sortie: (u.candidatesTokenCount ?? 0) + (u.thoughtsTokenCount ?? 0) };
    if (c?.finishReason !== "STOP") throw new Illisible(String(c?.finishReason || r.promptFeedback?.blockReason || "vide"), conso);
    return lireJson((c.content?.parts ?? []).map((p: { text?: string; thought?: boolean }) => p.thought ? "" : p.text ?? "").join(""), conso);
  }
  return {
    nom: "Google (Gemini)",
    testSeul: !o.payant,
    async generer(d) {
      // La fonction doit répondre avant 150 s : deux tours des modèles, arrêtés à 110 s. Une conversation n'attend pas un modèle plus de 25 s.
      const fin = Date.now() + 110_000, delai = d.effort === "low" ? 25_000 : 50_000, epuises = new Map<string, Epuise>();
      let surcharge: Surcharge | undefined;
      for (let tour = 1; tour <= 2; tour++) {
        for (const m of modeles) {
          const reste = fin - Date.now();
          if (epuises.has(m) || reste < 5000) continue;
          try { return await essayer(m, d, Math.min(delai, reste)); }
          catch (e) {
            if (e instanceof Epuise) epuises.set(m, e);
            else if (e instanceof Surcharge) { surcharge = e; console.warn(e.message); }
            else throw e;
          }
        }
        if (epuises.size === modeles.length) break;
        if (tour === 1) await pause(o.attente ?? 2000);
      }
      // Un seul modèle à attendre un peu suffit pour reprendre
      throw surcharge ?? [...epuises.values()].find((e) => e.periode === "minute") ?? [...epuises.values()][0];
    },
  };
}

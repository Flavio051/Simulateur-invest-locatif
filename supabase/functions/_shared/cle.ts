// La clé d'IA personnelle d'un compte (formule Pro). Gardée chiffrée dans Vault, lue par le serveur au moment de s'en servir, jamais renvoyée au navigateur.
import type { Fournisseur } from "./ia.ts";

export const MODELES_PERSO = { anthropic: "claude-opus-5-6", openai: "gpt-6.2-sol" };
export type FournisseurPerso = keyof typeof MODELES_PERSO;
export const FORMES: Record<FournisseurPerso, RegExp> = { anthropic: /^sk-ant-[\w-]{20,300}$/, openai: /^sk-(?!ant-)[\w-]{20,300}$/ };
export const modelePerso = (env: (k: string) => string, f: FournisseurPerso) => env("MODELE_PERSO_" + f.toUpperCase()) || MODELES_PERSO[f];

// deno-lint-ignore no-explicit-any
type Base = { rpc(nom: string, p: Record<string, unknown>): any };
/** L'IA du compte, ou null s'il n'a pas de clé ou si sa formule ne le permet plus. Une panne de lecture est une erreur : jamais de repli silencieux sur la clé du site. */
export async function iaDuCompte(admin: Base, user: string, creer: (f: FournisseurPerso, cle: string) => Fournisseur): Promise<Fournisseur | null> {
  const { data, error } = await admin.rpc("lire_cle_ia", { p_user: user });
  if (error) throw new Error("cle " + error.code);
  return data ? creer(data.fournisseur, data.cle) : null;
}

/** Essaie la clé sans rien consommer : lit la fiche du modèle utilisé. */
export async function essayerCle(f: FournisseurPerso, cle: string, modele: string, aller: typeof fetch = fetch): Promise<"ok" | "refusee" | "injoignable"> {
  const [hote, headers] = f === "anthropic" ? ["https://api.anthropic.com", { "x-api-key": cle, "anthropic-version": "2023-06-01" }] : ["https://api.openai.com", { authorization: "Bearer " + cle }];
  try {
    const r = await aller(`${hote}/v1/models/${encodeURIComponent(modele)}`, { headers: headers as Record<string, string>, signal: AbortSignal.timeout(15_000) });
    await r.body?.cancel();
    return r.ok ? "ok" : [400, 401, 403, 404].includes(r.status) ? "refusee" : "injoignable";
  } catch { return "injoignable"; }
}

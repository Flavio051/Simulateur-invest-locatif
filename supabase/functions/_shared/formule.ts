// Ce que la formule d'un compte permet. Les limites sont dans la table « formules » ; rien n'est décidé dans le navigateur.
export interface Droits { id: string; nom: string; projets_max: number; favoris_max: number; alertes_max: number; recherche: boolean; cle_perso: boolean; biens_max: number }

// deno-lint-ignore no-explicit-any
export async function lireDroits(admin: { rpc(nom: string, p: Record<string, unknown>): any }, user: string): Promise<Droits> {
  const { data, error } = await admin.rpc("droits", { p_user: user });
  if (error || !data) throw new Error(`droits ${error?.code || "absents"}`);
  return data as Droits;
}
export const pluriel = (n: number, mot: string) => `${n} ${mot}${n > 1 ? "s" : ""}`;

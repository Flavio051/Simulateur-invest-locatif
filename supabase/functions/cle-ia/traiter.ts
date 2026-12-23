// Enregistrer, remplacer ou retirer sa clé d'IA personnelle (formule Pro). La clé n'est jamais renvoyée ni écrite dans les journaux.
import { FORMES, type FournisseurPerso } from "../_shared/cle.ts";
import type { Droits } from "../_shared/formule.ts";
import { type Entree as Porte, passer } from "../_shared/porte.ts";

export interface Services extends Porte {
  droits(user: string): Promise<Droits>;
  essayer(f: FournisseurPerso, cle: string): Promise<"ok" | "refusee" | "injoignable">;
  poser(user: string, f: FournisseurPerso, cle: string): Promise<boolean>; // false : formule changée entre-temps
  retirer(user: string): Promise<void>;
}

export async function traiter(req: Request, s: Services): Promise<Response> {
  const p = await passer(req, s, 2000, "Demande trop longue.");
  if (p instanceof Response) return p;
  const { user, corps: d, rep, err } = p, formule = () => err(403, "formule", "Utiliser sa propre clé d'IA fait partie de la formule Pro.");
  try {
    if (d.action === "retirer") { await s.retirer(user.id); return rep(200, { ok: true }); } // toujours permis, même sans la formule
    if (d.action !== "poser") return err(400, "demande", "Demande inconnue.");
    if (!(await s.droits(user.id)).cle_perso) return formule();
    const f = d.fournisseur as FournisseurPerso, cle = typeof d.cle === "string" ? d.cle.trim() : "";
    if (typeof f !== "string" || !Object.hasOwn(FORMES, f)) return err(400, "fournisseur", "Fournisseur inconnu.");
    if (!FORMES[f].test(cle)) return err(422, "forme", f === "anthropic" ? "Ce n'est pas une clé Claude : elle commence par « sk-ant- »." : "Ce n'est pas une clé OpenAI : elle commence par « sk- ».");
    const essai = await s.essayer(f, cle);
    if (essai === "refusee") return err(422, "refusee", "Le fournisseur refuse cette clé, ou elle n'a pas accès au modèle utilisé. Rien n'a été enregistré.");
    if (essai === "injoignable") return err(503, "injoignable", "Le fournisseur ne répond pas, la clé n'a pas pu être vérifiée. Rien n'a été enregistré. Réessaie dans un instant.");
    return await s.poser(user.id, f, cle) ? rep(200, { fournisseur: f, fin: cle.slice(-4) }) : formule();
  } catch (e) {
    console.error("cle-ia", e instanceof Error ? e.message.slice(0, 80) : "erreur");
    return err(503, "base", "Le service ne répond pas. Réessaie dans un instant.");
  }
}

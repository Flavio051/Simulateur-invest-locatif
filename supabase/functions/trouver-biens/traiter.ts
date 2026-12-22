// Recherche d'annonces chez le fournisseur, réservée aux comptes de test. Rien n'est enregistré.
import { type Entree, estTesteur, passer } from "../_shared/porte.ts";
import { sansCoordonnees } from "../_shared/coordonnees.ts";
import { chercher, ErreurCatalogue, lireFiche, parametres } from "../_shared/catalogue.ts";

export interface Services extends Entree { testeurs: string[]; cle: string; appel?: typeof fetch }

export async function traiter(req: Request, s: Services): Promise<Response> {
  const p = await passer(req, s, 5000, "Demande trop longue.");
  if (p instanceof Response) return p;
  const { user, corps: d, rep, err } = p;
  if (!estTesteur(user, s.testeurs)) return err(403, "test", "La recherche est en phase de test, réservée à quelques comptes.");
  if (!s.cle) return err(503, "cle", "La clé Regroupe Immo n'est pas encore posée sur le serveur.");
  try {
    if (d.id !== undefined) {
      if (typeof d.id !== "string" || !/^[0-9a-f-]{36}$/i.test(d.id)) return err(400, "demande", "Annonce inconnue.");
      const f = await lireFiche(d.id, s.cle, s.appel);
      return f ? rep(200, { bien: { ...f, texte: sansCoordonnees(f.texte), description: sansCoordonnees(f.description) } }) : err(404, "bien", "Cette annonce n'existe plus.");
    }
    const q = parametres(d);
    if (!q) return err(400, "lieu", "Indique une ville, un code postal ou un département.");
    return rep(200, await chercher(q, typeof d.dpe === "string" && /^[A-G]$/.test(d.dpe) ? d.dpe : null, s.cle, s.appel));
  } catch (e) {
    if (e instanceof ErreurCatalogue) return err(e.statut, "catalogue", e.message);
    console.error("catalogue", e instanceof Error ? e.name : "erreur");
    return err(502, "catalogue", "Regroupe Immo ne répond pas. Réessaie dans un instant.");
  }
}

// Recherche d'annonces chez le fournisseur, réservée aux comptes de test. Rien n'est enregistré.
import { type Entree, estTesteur, passer } from "../_shared/porte.ts";
import { sansCoordonnees } from "../_shared/coordonnees.ts";
import { chercher, ErreurCatalogue, lireFiche, parametres } from "../_shared/catalogue.ts";
import { bilan, CHAMPS, type Criteres, type Parcours } from "../_shared/projet.ts";
import { type Elargi, ELARGIR, rechercher, type Source } from "../_shared/recherche.ts";

export interface Services extends Entree { testeurs: string[]; cle: string; appel?: typeof fetch;
  projet(user: string, id: string): Promise<{ parcours: Parcours | null; criteres: Criteres } | null>;
}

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
    if (d.projet !== undefined) { // recherche personnalisée : les critères viennent du projet enregistré, jamais du navigateur
      const p = typeof d.projet === "string" && d.projet.length <= 64 ? await s.projet(user.id, d.projet) : null;
      if (!p) return err(404, "projet", "Ce projet n'existe plus.");
      if (p.parcours === "autre") return err(422, "parcours", "La recherche est prête pour l'investissement locatif et la résidence principale. Les autres projets viendront ensuite.");
      const b = bilan(p.parcours, p.criteres);
      if (!p.parcours || !b.pret) return err(422, "incomplet", b.manque.length ? `Il manque : ${b.manque.map((k) => CHAMPS[k].nom.toLowerCase()).join(", ")}.` : p.parcours ? "Confirmez d'abord le lieu, le budget et le type de bien." : "Choisissez d'abord le type de projet.");
      const source: Source = (f) => { const { limite, suite, ...r } = f; return chercher(parametres({ ...r, limite, suite })!, null, s.cle, s.appel); };
      const elargir = ELARGIR.filter((x: Elargi) => Array.isArray(d.elargir) && d.elargir.includes(x));
      const suites = Array.isArray(d.suite) ? d.suite.slice(0, 4).map((x: unknown) => typeof x === "string" && x ? x : null) : null;
      return rep(200, await rechercher(p.parcours, p.criteres, elargir, suites, source, s.appel));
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

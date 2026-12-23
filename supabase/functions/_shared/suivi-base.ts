// Lecture du portefeuille d'un compte. Partagé par les fonctions « portefeuille », « assistant » et « veille ».
import type { Portefeuille } from "./portefeuille.ts";

export const BIEN = "id, projet_id, origine, nom, type, ville, commune, adresse, lon, lat, precision, surface, terrain, pieces, chambres, etage, annee, dpe, travaux, prix, etat, photo, loyer, note, alertes, differents, releve_le, cree_le";
// deno-lint-ignore no-explicit-any
export type Admin = { from(table: string): any; rpc(nom: string, p?: Record<string, unknown>): any };
/** Supabase rend 1 000 lignes au plus par demande : l'historique complet est lu par pages. */
export async function lirePortefeuille(admin: Admin, user: string, bien?: string): Promise<Portefeuille> {
  // deno-lint-ignore no-explicit-any
  const tout = async (table: string, colonnes: string, cle: string, max: number): Promise<any[]> => {
    const L = [];
    for (let de = 0; de < max; de += 1000) {
      const q = admin.from(table).select(colonnes).eq("user_id", user), r = await (bien ? q.eq(table === "biens" ? "id" : "bien_id", bien) : q).order(cle, { ascending: table !== "biens" }).order(table === "biens" ? "id" : cle).range(de, de + 999);
      if (r.error) throw new Error(`${r.error.code || ""} ${r.error.message}`);
      L.push(...r.data); if (r.data.length < 1000) break;
    }
    return L;
  };
  const [biens, annonces, evenements, marches] = await Promise.all([
    tout("biens", BIEN, "cree_le", 1000), tout("biens_annonces", "id, bien_id, source, ref, liens, confiance, raisons, active, prix, releve_le", "id", 5000),
    tout("biens_evenements", "id, bien_id, annonce_id, le, genre, prix, prix_avant, site, source, ref, certitude, cle", "id", 20000), tout("biens_marche", "bien_id, donnees, collecte_le", "bien_id", 1000),
  ]);
  const iso = (d: string | null) => d && new Date(d).toISOString(); // une seule écriture des dates, pour pouvoir les comparer
  return { biens: biens.map((b) => ({ ...b, releve_le: iso(b.releve_le), cree_le: iso(b.cree_le) })), annonces, evenements: evenements.map((e) => ({ ...e, le: iso(e.le) })), marches };
}

// Ce que le site et l'assistant savent d'un portefeuille : les biens, leurs prix datés, les ventes autour, et des classements calculés ici.
// L'IA ne calcule ni ne devine rien : elle reçoit ces chiffres avec leur source, et leurs limites.
import { type Marche, SOURCE_DVF } from "./dvf.ts";
import { type Annonce, type Bien, type Bilan, derouler, type Evenement, GENRES, mesurer } from "./suivi.ts";

export interface Trace extends Evenement { id: number; bien_id: string; annonce_id: number | null }
export interface Signal { id: number; bien_id: string; evenement_id: number; vu: boolean; cree_le: string }
export interface Collecte { bien_id: string; donnees: Marche; collecte_le: string }
export interface Portefeuille { biens: Bien[]; annonces: Annonce[]; evenements: Trace[]; marches: Collecte[] }
export const FOURNISSEURS: Record<string, string> = { "regroupe-immo": "Regroupe Immo", lien: "Lien donné par vous", saisie: "Indiqué par vous" };

const m2 = (b: Bien) => { const s = b.type === "terrain" ? b.terrain : b.surface; return b.prix && s ? b.type === "terrain" ? Math.round(b.prix / s * 100) / 100 : Math.round(b.prix / s) : null; };
/** Position du prix demandé par rapport au prix médian des ventes proches, en %. Ce n'est pas une erreur de prix : l'état du bien n'est pas connu. */
export const ecartMediane = (b: Bien, m: Marche | null | undefined) => { const x = m2(b); return x && m?.mediane && b.type === m.type ? Math.round((x - m.mediane) / m.mediane * 100) : null; };
export type Vue = Bien & { prix_m2: number | null; bilan: Bilan; ecart: number | null; mediane: number | null; ventes: number };
export function vueBien(b: Bien, p: Pick<Portefeuille, "evenements" | "marches">, maintenant: string): Vue {
  const m = p.marches.find((x) => x.bien_id === b.id)?.donnees ?? null;
  return { ...b, prix_m2: m2(b), bilan: mesurer(p.evenements.filter((e) => e.bien_id === b.id), b, maintenant), ecart: ecartMediane(b, m), mediane: m?.mediane ?? null, ventes: m?.nombre ?? 0 };
}

/* ---------- Pour l'assistant ---------- */
const jour = (d: string | null) => d ? d.slice(0, 10) : null, ETATS = { en_vente: "en vente à la dernière lecture", retire: "annonce retirée (rien ne dit que le bien est vendu)", inconnu: "état de l'annonce inconnu" };
const SURS = { confirme: "daté par le fournisseur", reconstruit: "déduit, date approximative", saisi: "indiqué par la personne" };
const resume = (v: Vue) => ({
  nom: v.nom, type: v.type, ville: v.ville, etat: ETATS[v.etat], prix_demande: v.prix, prix_m2: v.prix_m2, surface: v.surface, premier_prix_connu: v.bilan.initial, premier_prix_le: jour(v.bilan.initial_le), variation_euros: v.bilan.variation, variation_pct: v.bilan.pct,
  baisses: v.bilan.baisses, hausses: v.bilan.hausses, derniere_variation: v.bilan.derniere && { ...v.bilan.derniere, le: jour(v.bilan.derniere.le) }, premiere_publication_connue: jour(v.bilan.depuis), jours_en_vente_connus: v.bilan.jours,
  ecart_mediane_ventes_pct: v.ecart, derniere_lecture: jour(v.releve_le),
});
export const BIENS_IA = 15;
/** Le portefeuille en résumé, les classements déjà faits, et le détail du bien dont parle la personne. */
export function portefeuillePourIA(p: Portefeuille, choisi: string | null, maintenant: string) {
  if (!p.biens.length) return null;
  const V = p.biens.map((b) => vueBien(b, p, maintenant)), semaine = new Date(Date.parse(maintenant) - 7 * 864e5).toISOString(), nom = (id: string) => p.biens.find((b) => b.id === id)!.nom;
  const recents = p.biens.flatMap((b) => derouler(p.evenements.filter((e) => e.bien_id === b.id))).filter((e) => e.le >= semaine && e.le <= maintenant && e.genre !== "modification").sort((a, b) => a.le < b.le ? 1 : -1).slice(0, 20);
  const baisses = V.filter((v) => v.bilan.pct !== null && v.bilan.pct < 0).sort((a, b) => a.bilan.pct! - b.bilan.pct!).slice(0, 5), v = V.find((x) => x.id === choisi), m = v && p.marches.find((x) => x.bien_id === v.id);
  return {
    nombre_de_biens: V.length, biens: V.slice(0, BIENS_IA).map(resume), ...(V.length > BIENS_IA ? { non_transmis: V.length - BIENS_IA } : {}),
    plus_fortes_baisses: baisses.map((x) => ({ nom: x.nom, variation_pct: x.bilan.pct, variation_euros: x.bilan.variation, depuis: jour(x.bilan.initial_le) })),
    evenements_7_derniers_jours: recents.map((e) => ({ nom: nom(e.bien_id), le: jour(e.le), quoi: GENRES[e.genre], prix: e.prix, prix_avant: e.prix_avant, site: e.site || undefined })),
    ...(v ? { bien_dont_on_parle: {
      ...resume(v), adresse: v.precision === "point" || v.origine === "manuel" ? v.adresse || undefined : undefined, terrain: v.terrain, pieces: v.pieces, annee: v.annee, dpe: v.dpe, travaux: v.travaux, loyer_estime_par_la_personne: v.loyer, note_de_la_personne: v.note || undefined,
      chronologie: derouler(p.evenements.filter((e) => e.bien_id === v.id)).slice(-30).map((e) => ({ le: jour(e.le), quoi: GENRES[e.genre], prix: e.prix, prix_avant: e.prix_avant, site: e.site || undefined, source: FOURNISSEURS[e.source] ?? e.source, certitude: SURS[e.certitude] })),
      ventes_reelles_proches: !m ? "pas encore cherchées" : m.donnees.etat !== "ok" ? m.donnees.message : {
        source: SOURCE_DVF.nom, collectees_le: jour(m.collecte_le), du: m.donnees.depuis, au: m.donnees.jusqua, nombre: m.donnees.nombre, rayon_metres: m.donnees.rayon, prix_m2_median: m.donnees.mediane, moitie_centrale_m2: [m.donnees.bas, m.donnees.haut],
        ecart_prix_demande_milieu_euros: m.donnees.estimation && v.prix ? v.prix - m.donnees.estimation.milieu : undefined, ecart_prix_demande_bas_euros: m.donnees.estimation && v.prix ? v.prix - m.donnees.estimation.bas : undefined,
        fourchette_indicative: m.donnees.estimation && { bas: m.donnees.estimation.bas, milieu: m.donnees.estimation.milieu, haut: m.donnees.estimation.haut, fiabilite: m.donnees.estimation.fiabilite }, mediane_commune_par_annee: m.donnees.annees.map(({ annee, mediane, nombre }) => ({ annee, mediane, nombre })),
        exemples: m.donnees.comparables.slice(0, 6).map((x) => ({ le: x.le, prix: x.prix, surface: x.surface, prix_m2: x.prix_m2, distance_metres: x.distance })), limites: m.donnees.limites,
      },
    } } : {}),
  };
}

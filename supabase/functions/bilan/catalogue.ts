// Catalogue d'annonces : une interface commune, un fournisseur choisi par configuration.
// Sans FOURNISSEUR_ANNONCES ni clé, il n'y a pas de catalogue, et l'application le dit : rien n'est simulé.
export interface Recherche { communes?: string[]; departement?: string; lat?: number; lon?: number; rayonKm?: number; prixMin?: number; prixMax?: number; surfaceMin?: number; piecesMin?: number; type?: "appartement" | "maison" | "immeuble"; dpe?: string[]; suite?: string }
export interface Bien {
  id: string; titre: string; type: string; prix: number; surface: number | null; prixM2: number | null; pieces: number | null; chambres: number | null; ville: string; dpe: string | null; ges: string | null; annee: number | null;
  photos: string[]; vendeur: string | null; publieLe: string | null; sources: string[]; description?: string; liens?: Array<{ site: string; url: string }>;
}
export interface Page { biens: Bien[]; suite: string | null; total: number | null; filtreDpe: boolean; fournisseur: string }
export interface Catalogue { nom: string; chercher(r: Recherche): Promise<Page>; bien(id: string): Promise<Bien | null>; parLien(url: string): Promise<Bien | null> }
export class ErreurCatalogue extends Error { statut: number; constructor(message: string, statut: number) { super(message); this.statut = statut; } }

// deno-lint-ignore no-explicit-any
type Brut = Record<string, any>;
const n = (v: unknown) => typeof v === "number" && Number.isFinite(v) ? v : null;
const s = (v: unknown, max: number) => typeof v === "string" ? v.slice(0, max) : "";
const https = (v: unknown): v is string => typeof v === "string" && /^https:\/\//.test(v);

// Regroupe Immo, API 1.1 : contrat relevé le 22/12/2026 sur https://api.regroupe-immo.fr/v1/openapi.json
export function regroupeImmo(cle: string, f: typeof fetch = fetch, base = "https://api.regroupe-immo.fr/v1"): Catalogue {
  const lire = async (chemin: string, q?: URLSearchParams): Promise<Brut | null> => {
    const r = await f(`${base}${chemin}${q ? "?" + q : ""}`, { headers: { authorization: `Bearer ${cle}`, accept: "application/json" }, signal: AbortSignal.timeout(20000) });
    if (r.ok) return await r.json();
    await r.body?.cancel();
    if (r.status === 404) return null;
    if (r.status === 429) throw new ErreurCatalogue("Le catalogue est très demandé. Réessaie dans une minute.", 503);
    if (r.status === 400) throw new ErreurCatalogue("Le catalogue n'a pas compris cette recherche. Vérifie le lieu et les filtres.", 422);
    throw new ErreurCatalogue("Le catalogue est indisponible pour le moment.", 503); // clé refusée, plafond atteint (402) ou panne
  };
  const bien = (x: Brut): Bien => ({
    id: String(x.id), titre: s(x.title, 140) || [s(x.property_type, 40).replace(/^./, c => c.toUpperCase()) || "Bien", x.rooms ? `${x.rooms} pièces` : "", x.surface ? `${x.surface} m²` : ""].filter(Boolean).join(" "), type: s(x.property_type, 40), prix: x.price, surface: n(x.surface), prixM2: n(x.price_per_sqm), pieces: n(x.rooms), chambres: n(x.bedrooms), ville: s(x.commune?.name, 80),
    dpe: /^[A-G]$/.test(x.dpe_letter) ? x.dpe_letter : null, ges: /^[A-G]$/.test(x.ges_letter) ? x.ges_letter : null, annee: n(x.construction_year), photos: (Array.isArray(x.photos) ? x.photos : []).filter(https).slice(0, 12),
    vendeur: x.seller_type ? s(x.seller_type, 40) : null, publieLe: s(x.on_sale_since, 40) || null, sources: (Array.isArray(x.sources) ? x.sources : []).map((y: Brut) => s(y?.name, 40)).filter(Boolean),
    ...(typeof x.description === "string" ? { description: x.description.slice(0, 20000) } : {}),
    ...(Array.isArray(x.urls) ? { liens: x.urls.filter((u: Brut) => https(u?.url)).map((u: Brut) => ({ site: s(u.source?.name, 40), url: u.url })) } : {}),
  });
  return {
    nom: "Regroupe Immo",
    async chercher(r) {
      const q = new URLSearchParams({ limit: "24", viager: "exclude", nue_propriete: "exclude", encheres: "exclude", sous_compromis: "exclude", sort: "recent" });
      if (r.lat != null && r.lon != null && r.rayonKm) { q.set("lat", String(r.lat)); q.set("lon", String(r.lon)); q.set("radius_m", String(Math.round(Math.min(50, Math.max(0.1, r.rayonKm)) * 1000))); }
      else if (r.communes?.length) q.set("commune", r.communes.slice(0, 50).join(","));
      else if (r.departement) q.set("departement", r.departement);
      else throw new ErreurCatalogue("Indique une ville, un code postal ou un département.", 422);
      q.set("property_type", r.type ?? "appartement,maison,immeuble");
      for (const [k, v] of [["min_price", r.prixMin], ["max_price", r.prixMax], ["min_surface", r.surfaceMin], ["min_rooms", r.piecesMin]] as const) if (v) q.set(k, String(v));
      if (r.suite) q.set("cursor", r.suite);
      const d = await lire("/listings", q);
      const L = d?.data;
      if (!d || !Array.isArray(L)) throw new ErreurCatalogue("Réponse du catalogue illisible.", 502);
      // Ce fournisseur ne filtre pas sur le DPE : on le fait ici, page par page, et on le signale
      const biens = L.map(bien).filter((b: Bien) => b.id && b.prix > 0 && (!r.dpe?.length || (b.dpe !== null && r.dpe.includes(b.dpe))));
      return { biens, suite: d.next_cursor ?? null, total: n(d.total), filtreDpe: !!r.dpe?.length, fournisseur: "Regroupe Immo" };
    },
    async bien(id) { const d = await lire(`/listings/${encodeURIComponent(id)}`); return d ? bien(d) : null; },
    async parLien(url) { const d = await lire("/listings/lookup", new URLSearchParams({ url })); return d?.listing ? bien(d.listing) : null; },
  };
}

export function catalogueDepuis(env: (k: string) => string | undefined, f: typeof fetch = fetch): Catalogue | null {
  const cle = env("REGROUPE_IMMO_API_KEY");
  return env("FOURNISSEUR_ANNONCES") === "regroupe-immo" && cle ? regroupeImmo(cle, f) : null;
}

// Une fiche du catalogue, remise sous forme de texte pour passer par la même lecture (et les mêmes contrôles) qu'une annonce collée
export function texteDuBien(b: Bien): string {
  const L: Array<[string, unknown]> = [["Titre", b.titre], ["Prix", b.prix && `${b.prix} €`], ["Type de bien", b.type], ["Surface", b.surface && `${b.surface} m²`], ["Pièces", b.pieces], ["Chambres", b.chambres], ["Ville", b.ville], ["DPE classe", b.dpe], ["GES classe", b.ges], ["Année de construction", b.annee], ["Vendeur", b.vendeur]];
  return L.filter(([, v]) => v !== null && v !== undefined && v !== "").map(([k, v]) => `${k} : ${v}`).join("\n") + (b.description ? `\n\nDescription :\n${b.description}` : "");
}

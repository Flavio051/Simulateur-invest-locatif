// Lecture d'une annonce par son lien, chez un fournisseur sous contrat. Aucun site immobilier n'est lu directement.
// Contrat Regroupe Immo : https://dev.regroupe-immo.fr/reference/lookupListing
export interface AnnonceCatalogue { texte: string; titre: string; url: string; photos: string[]; publieLe: string | null }

const FRAGMENTS: Array<[string, string, string]> = [
  ["price", "Prix affiché : ", " €"], ["surface", "Surface habitable : ", " m²"], ["surface_terrain", "Terrain : ", " m²"], ["rooms", "Pièces : ", ""],
  ["bedrooms", "Chambres : ", ""], ["construction_year", "Année de construction : ", ""], ["dpe_letter", "DPE : ", ""], ["ges_letter", "GES : ", ""], ["property_type", "Type : ", ""],
];

// deno-lint-ignore no-explicit-any
export function versTexte(l: any, lien: string): AnnonceCatalogue {
  const lignes = [String(l.title || "")];
  for (const [k, avant, apres] of FRAGMENTS) if (l[k] != null && l[k] !== "") lignes.push(avant + l[k] + apres);
  if (l.commune?.name) lignes.push("Commune : " + l.commune.name);
  if (l.raw_address) lignes.push("Adresse : " + l.raw_address);
  if (l.facts?.floor != null) lignes.push("Étage : " + l.facts.floor);
  if (l.description) lignes.push("", String(l.description));
  return {
    texte: lignes.filter((x, i) => x || i > 0).join("\n"), titre: String(l.title || "").slice(0, 140), url: lien,
    photos: (Array.isArray(l.photos) ? l.photos : []).filter((u: unknown) => typeof u === "string" && u.startsWith("https://")).slice(0, 20),
    publieLe: l.facts?.published_at || l.on_sale_since || null,
  };
}

export async function lireLien(lien: string, cle: string, appel: typeof fetch = fetch): Promise<AnnonceCatalogue | null> {
  const r = await appel("https://api.regroupe-immo.fr/v1/listings/lookup?url=" + encodeURIComponent(lien), {
    headers: { Authorization: "Bearer " + cle }, signal: AbortSignal.timeout(15000),
  });
  if (r.status === 404) { await r.body?.cancel(); return null; }
  if (!r.ok) { await r.body?.cancel(); throw new Error("catalogue " + r.status); }
  const j = await r.json();
  return j?.listing ? versTexte(j.listing, lien) : null;
}

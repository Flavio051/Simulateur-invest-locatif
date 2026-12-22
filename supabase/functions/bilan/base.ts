// Dialogue avec Supabase (connexion et compteurs) par ses API HTTP, sans dépendance.
export interface Utilisateur { id: string }
export interface Reservation { id?: string; refus?: "mois" | "jour" | "global"; reste?: number; quota?: number }
export interface Base {
  utilisateur(jeton: string): Promise<Utilisateur | null>;
  reserver(user: string, genre: "analyse" | "recherche"): Promise<Reservation>;
  terminer(id: string, ok: boolean, modele: string, entree: number, sortie: number): Promise<void>;
  etat(user: string): Promise<{ quota: number; reste: number }>;
  supprimer(user: string): Promise<void>;
}
export interface Limites { mois: number; moisPremium: number; essaisJour: number; globalJour: number; recherchesJour: number }

export function baseSupabase(url: string, clePublique: string, cleSecrete: string, L: Limites, f: typeof fetch = fetch): Base {
  // Les nouvelles clés (sb_secret_…) passent seulement dans « apikey » ; les anciennes sont aussi des jetons
  const admin: Record<string, string> = { apikey: cleSecrete, "content-type": "application/json", ...(cleSecrete.startsWith("eyJ") ? { authorization: `Bearer ${cleSecrete}` } : {}) };
  const rpc = async (nom: string, corps: unknown) => {
    const r = await f(`${url}/rest/v1/rpc/${nom}`, { method: "POST", headers: admin, body: JSON.stringify(corps) });
    if (!r.ok) { await r.body?.cancel(); throw new Error(`base ${nom} : ${r.status}`); }
    const t = await r.text(); return t ? JSON.parse(t) : null;
  };
  return {
    async utilisateur(jeton) {
      const r = await f(`${url}/auth/v1/user`, { headers: { apikey: clePublique, authorization: `Bearer ${jeton}` } });
      if (!r.ok) { await r.body?.cancel(); if (r.status >= 500) throw new Error(`connexion : ${r.status}`); return null; }
      const u = await r.json(); return u && typeof u.id === "string" && !u.is_anonymous ? { id: u.id } : null;
    },
    reserver: (user, genre) => rpc("reserver_usage", { p_user: user, p_genre: genre, p_mois: L.mois, p_mois_premium: L.moisPremium, p_essais_jour: genre === "analyse" ? L.essaisJour : L.recherchesJour, p_global_jour: L.globalJour }),
    async terminer(id, ok, modele, entree, sortie) { await rpc("terminer_usage", { p_id: id, p_ok: ok, p_modele: modele, p_entree: entree, p_sortie: sortie }); },
    etat: user => rpc("etat_usage", { p_user: user, p_mois: L.mois, p_mois_premium: L.moisPremium }),
    async supprimer(user) {
      const r = await f(`${url}/auth/v1/admin/users/${encodeURIComponent(user)}`, { method: "DELETE", headers: admin });
      await r.body?.cancel(); if (!r.ok) throw new Error(`suppression : ${r.status}`);
    },
  };
}

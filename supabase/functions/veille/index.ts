import { chercher, parametres } from "../_shared/catalogue.ts";
import { rechercher } from "../_shared/recherche.ts";
import { admin, env } from "../_shared/serveur.ts";
import { type Alerte, traiter } from "./traiter.ts";

// deno-lint-ignore no-explicit-any
const ok = (r: { data: any; error: { code?: string; message: string } | null }) => { if (r.error) throw new Error(`${r.error.code || ""} ${r.error.message}`); return r.data; };
const cle = env("REGROUPE_IMMO_API_KEY");
Deno.serve((req) => traiter(req, {
  secret: env("VEILLE_SECRET"), active: env("VEILLE_ACTIVE") === "oui", plafond: +(env("VEILLE_ANNONCES_JOUR") || 100), cle,
  ouvrir: async () => ok(await admin.from("veilles").insert({}).select("id").single()).id,
  lues: async () => {
    const L = ok(await admin.from("veilles").select("annonces_lues").gt("lance_le", new Date(Date.now() - 864e5).toISOString()).limit(1000)) as Array<{ annonces_lues: number }>;
    return L.reduce((s, x) => s + x.annonces_lues, 0);
  },
  noterPassage: async (id, b) => { ok(await admin.from("veilles").update({ alertes: b.alertes, annonces_lues: b.lues, trouvees: b.trouvees, erreurs: b.erreurs }).eq("id", id)); },
  prendre: async () => (ok(await admin.rpc("prendre_alerte")) as Alerte[])[0] ?? null,
  dejaVus: async (a) => {
    const [s, c] = await Promise.all([admin.from("biens_suivis").select("ref").eq("projet_id", a.projet_id).limit(1000), admin.from("correspondances").select("ref").eq("alerte_id", a.id).order("id", { ascending: false }).limit(1000)]);
    return [...ok(s), ...ok(c)].map((x: { ref: string }) => x.ref);
  },
  terminer: async (id, debut, biens, probleme) => ok(await admin.rpc("terminer_alerte", { p_id: id, p_debut: debut, p_biens: biens, p_probleme: probleme })),
  // La recherche du projet, limitée aux biens mis en vente depuis une date
  chercher: (a, depuis, suites, retires) => rechercher(a.parcours!, a.criteres, [], suites, (f) => {
    const { limite, suite, ...r } = f, q = parametres({ ...r, limite, suite })!; q.set("on_sale_after", depuis);
    return chercher(q, null, cle);
  }, fetch, new Date(), retires),
}));

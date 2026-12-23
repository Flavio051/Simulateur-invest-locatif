import { lireDroits } from "../_shared/formule.ts";
import { liste } from "../_shared/porte.ts";
import type { Criteres, Parcours } from "../_shared/projet.ts";
import { admin, env, utilisateur } from "../_shared/serveur.ts";
import { type Analyse, type Suivi, traiter } from "./traiter.ts";

const verifier = (r: { error: { code?: string; message: string } | null }) => { if (r.error) throw new Error(`${r.error.code || ""} ${r.error.message}`); };
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
Deno.serve((req) => traiter(req, {
  origines: liste(env("ORIGINES_AUTORISEES")), testeurs: liste(env("TESTEURS_CATALOGUE")), cle: env("REGROUPE_IMMO_API_KEY"), utilisateur,
  droits: (user) => lireDroits(admin, user),
  projet: async (user, id) => {
    if (!UUID.test(id)) return null;
    const { data, error } = await admin.from("projets").select("parcours, criteres").eq("user_id", user).eq("id", id).maybeSingle();
    if (error) throw new Error(`${error.code} ${error.message}`);
    return data as { parcours: Parcours | null; criteres: Criteres } | null;
  },
  suivis: async (user, projet) => {
    const r = await admin.from("biens_suivis").select("ref, statut, commentaire, loyer, apercu").eq("user_id", user).eq("projet_id", projet).order("id", { ascending: false }).limit(1000);
    verifier(r);
    return r.data as Suivi[];
  },
  suivre: async (user, projet, x) => verifier(await admin.from("biens_suivis").upsert({ user_id: user, projet_id: projet, source: "regroupe-immo", ...x, modifie_le: new Date().toISOString() }, { onConflict: "projet_id,source,ref" })),
  oublier: async (user, projet, ref) => {
    const q = admin.from("biens_suivis").delete().eq("user_id", user).eq("projet_id", projet);
    verifier(await (ref === null ? q.eq("statut", "ecarte") : q.eq("ref", ref)));
  },
  noterRecherche: async (user, projet, r, max) => {
    verifier(await admin.from("recherches").insert({ user_id: user, projet_id: projet, source: "regroupe-immo", ...r }));
    const v = await admin.from("recherches").select("id").eq("user_id", user).eq("projet_id", projet).order("id", { ascending: false }).range(max, max + 100);
    verifier(v);
    if (v.data!.length) verifier(await admin.from("recherches").delete().in("id", v.data!.map((x) => x.id)));
  },
  analyses: async (user, projet) => {
    const r = await admin.from("analyses_biens").select("ref, type, ville, chiffres, date:modifie_le").eq("user_id", user).eq("projet_id", projet).order("modifie_le", { ascending: false }).limit(50);
    verifier(r);
    return r.data as Analyse[];
  },
  garderAnalyse: async (user, projet, a, max) => {
    verifier(await admin.from("analyses_biens").upsert({ user_id: user, projet_id: projet, source: "regroupe-immo", ...a, modifie_le: new Date().toISOString() }, { onConflict: "projet_id,source,ref" }));
    const r = await admin.from("analyses_biens").select("id").eq("user_id", user).eq("projet_id", projet).order("modifie_le", { ascending: false }).range(max, max + 100);
    verifier(r);
    if (r.data!.length) verifier(await admin.from("analyses_biens").delete().in("id", r.data!.map((x) => x.id)));
  },
}));

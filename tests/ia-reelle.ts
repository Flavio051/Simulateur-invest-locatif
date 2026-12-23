// Les mêmes conversations et la même annonce, avec la vraie IA. Consomme une dizaine de demandes du quota.
// GEMINI_API_KEY=… deno run --allow-net --allow-env --config supabase/functions/assistant/deno.json tests/ia-reelle.ts
import { converser } from "../supabase/functions/assistant/modele.ts";
import { type Projet, traiter } from "../supabase/functions/assistant/traiter.ts";
import { verifier } from "../supabase/functions/_shared/annonce.ts";
import { sansCoordonnees } from "../supabase/functions/_shared/coordonnees.ts";
import { choisirIA } from "../supabase/functions/_shared/ia-choix.ts";
import { extraire } from "../supabase/functions/importer-annonce/modele.ts";
import { memoire } from "./assistant-memoire.ts";
import { ANNONCE, ATTENDU_ANNONCE, SCENARIOS } from "./ia-scenarios.ts";

const ia = choisirIA((k) => Deno.env.get(k) || "", "MODELE_ASSISTANT");
if (!ia) { console.error("La clé de l'IA manque."); Deno.exit(1); }
let rates = 0;
const note = (bon: boolean, t: string) => { if (!bon) rates++; console.log((bon ? "ok     " : "ÉCART  ") + t); };
for (const sc of SCENARIOS) {
  const s = { ...memoire(), converser: (e: Parameters<typeof converser>[1]) => converser(ia, e) };
  const dem = async (c: unknown) => await (await traiter(new Request("https://f/", { method: "POST", headers: { origin: "https://site.fr", authorization: "Bearer a" }, body: JSON.stringify(c) }), s)).json();
  let p: Projet = (await dem({ action: "creer" })).projet; let conversation: string | undefined;
  console.log("\n# " + sc.nom);
  for (const x of sc.echange) {
    const r = await dem({ action: "message", projet: p.id, conversation, texte: x.dit });
    if (r.erreur) { note(false, r.erreur.message); break; }
    p = r.projet; conversation = r.conversation.id; console.log(`  > ${x.dit}\n  < ${r.message.texte}`);
  }
  note(p.parcours === sc.parcours, `parcours : ${p.parcours}`);
  for (const [k, m] of Object.entries(sc.attendu)) note(m.test(String(p.criteres[k]?.valeur)), `${k} : ${p.criteres[k]?.valeur ?? "absent"}`);
}
console.log("\n# import d'une annonce");
const texte = sansCoordonnees(ANNONCE), lu = verifier((await extraire(ia, { texte, photos: [], pdf: null })).brut, texte, { photos: false, pdf: false });
for (const [k, v] of Object.entries(ATTENDU_ANNONCE)) note(lu.champs[k]?.valeur === v, `${k} : ${lu.champs[k]?.valeur ?? "absent"}`);
console.log(rates ? `\n${rates} écart(s).` : "\nTout correspond."); Deno.exit(rates ? 1 : 0);

// Les vraies fonctions assistant et trouver-biens (index.ts compris) derrière une vraie base, avec une IA et des annonces écrites d'avance. Lancé par connexion.navigateur.js.
import { fournisseur } from "../demo/annonces.ts";
const vrai = globalThis.fetch;
const repondre = (t: string) => {
  const c = (champ: string, valeur: string, citation: string) => ({ champ, valeur, citation, importance: "indispensable" }), base = { parcours: null, titre: "", choix: [], changements: [] as unknown[], memoire: [] as unknown[], sources: [], calcul: { outil: "aucun", valeurs: [], neuf: false, regime: "aucun" } };
  if (/150 000/.test(t)) return { ...base, parcours: "locatif", reponse: "C'est noté pour Reims. Quel apport avez-vous ?", changements: [c("zones", "Reims", "Reims"), c("budget_max", "150000", "150 000 €"), c("type_bien", "Appartement", "appartement")] };
  if (/je préfère/.test(t)) return { ...base, reponse: "Entendu.", memoire: [{ texte: "Préfère le calme", portee: "general", citation: "je préfère le calme" }] };
  return { ...base, reponse: "Voici une réponse longue. " + "Le crédit se rembourse chaque mois. ".repeat(60) };
};
globalThis.fetch = ((u: RequestInfo | URL, o?: RequestInit) => {
  const a = String(u instanceof Request ? u.url : u);
  if (a.startsWith("https://generativelanguage.googleapis.com/")) {
    if (a.endsWith(":countTokens")) return Promise.resolve(Response.json({ totalTokens: 100 }));
    const tours = JSON.parse(String(o?.body)).contents, t = tours[tours.length - 1].parts.map((p: { text?: string }) => p.text ?? "").join("");
    return Promise.resolve(Response.json({ candidates: [{ finishReason: "STOP", content: { parts: [{ text: JSON.stringify(repondre(t)) }] } }], usageMetadata: { promptTokenCount: 100, candidatesTokenCount: 50 } }));
  }
  return /^https:\/\/(geo|api|tabular|data\.geopf|files\.data|www\.geo|apicarto|.*regroupe)/.test(a) ? fournisseur(a) : vrai(u, o);
}) as typeof fetch;
const servir = Deno.serve, faites: Record<string, (r: Request) => Response | Promise<Response>> = {}; let nom = "";
// deno-lint-ignore no-explicit-any
(Deno as any).serve = (f: (r: Request) => Response | Promise<Response>) => { faites[nom] = f; };
for (nom of ["assistant", "trouver-biens", "portefeuille"]) await import(`../supabase/functions/${nom}/index.ts`);
servir({ port: +Deno.env.get("PORT")!, onListen: () => console.log("PRET") }, (r) => faites[new URL(r.url).pathname.split("/").pop()!]?.(r) ?? new Response("", { status: 404 }));

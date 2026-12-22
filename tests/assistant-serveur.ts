// Le vrai déroulé du serveur, avec une base en mémoire et une IA remplacée par des réponses écrites d'avance. Lancé par assistant.navigateur.js.
import { traiter } from "../supabase/functions/assistant/traiter.ts";
import { memoire } from "./assistant-memoire.ts";

const p = (champ: string, valeur: string | null, citation = "", importance = "important") => ({ champ, valeur, citation, importance });
const SCRIPT: Array<[RegExp, unknown]> = [
  [/y habiter/, { parcours: "residence", reponse: "Très bien. Dans quel secteur cherchez-vous ?", choix: [], changements: [p("objectif", "Acheter pour y habiter", "acheter pour y habiter")] }],
  [/Reims/, { parcours: null, reponse: "C'est noté. Combien de chambres vous faut-il : 3 vous conviendrait ?", choix: ["Oui, 3 chambres", "2 chambres", "4 chambres"],
    changements: [p("zones", "Reims, Tinqueux", "à Reims ou Tinqueux", "indispensable"), p("budget_max", "250000", "250 k€ maximum", "indispensable"), p("type_bien", "Maison", "une maison", "indispensable"), p("foyer", "2 adultes et 2 enfants", "nous sommes quatre")] }],
  [/3 chambres/, { parcours: null, reponse: "Parfait, l'essentiel est là. Un <b>jardin</b> est-il important pour vous ?", choix: ["Indispensable", "Si possible", "Non"], changements: [p("chambres_min", "3", "3 chambres"), p("pieces_min", "4")] }],
  [/finalement/, { parcours: null, reponse: "Entendu.", choix: [], changements: [p("type_bien", "Appartement", "un duplex")] }],
];
const mondes = new Map<string, ReturnType<typeof memoire>>();
Deno.serve({ port: 0, onListen: (a) => console.log("PORT " + a.port) }, (req) => {
  const u = new URL(req.url), cle = u.searchParams.get("monde") || "", mode = u.searchParams.get("mode");
  if (!mondes.has(cle)) mondes.set(cle, memoire());
  const s = { ...mondes.get(cle)! };
  s.origines = [req.headers.get("origin") || ""];
  s.utilisateur = () => Promise.resolve({ id: "a", email: mode === "refuse" ? "inconnu@exemple.fr" : "a@exemple.fr" });
  if (mode === "quota") s.reserver = () => Promise.resolve({ ok: false, motif: "quota" });
  if (mode !== "sans-ia") {
    s.converser = async (e) => {
      await new Promise((ok) => setTimeout(ok, 400));
      if (mode === "panne") throw new Error("panne");
      return { brut: SCRIPT.find(([m]) => m.test(e.question))?.[1] ?? { parcours: null, reponse: "Je note.", choix: [], changements: [] }, modele: "essai", entree: 1, sortie: 1 };
    };
  }
  return traiter(req, s);
});

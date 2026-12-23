// Réponses d'exemple du mode démonstration : des règles simples, pas une IA. Elles sont annoncées comme telles à chaque message.
// Ce qu'elles relèvent passe ensuite par les vrais contrôles du serveur, comme les propositions de la vraie IA.
import type { Entree } from "../supabase/functions/assistant/modele.ts";
import type { Sortie } from "../supabase/functions/_shared/ia.ts";
import { bilan, concerne, nomDe, type Parcours } from "../supabase/functions/_shared/projet.ts";
import { villesDans } from "./annonces.ts";

const TYPES: Array<[RegExp, Parcours]> = [[/vendre/i, "vente"], [/secondaire/i, "secondaire"], [/patrimoine/i, "patrimoine"], [/terrain/i, "terrain"], [/\b(local|bureau|entrep[ôo]t)\b/i, "pro"], [/locatif|pour (le |la )?louer|investir|rentab/i, "locatif"], [/habiter|r[ée]sidence principale|ma famille/i, "residence"]];
const QUESTIONS: Record<string, [string, string[]]> = {
  zones: ["Dans quelle ville cherchez-vous ?", ["Reims", "Lyon", "Bordeaux"]], budget_max: ["Quel budget maximum, frais compris ?", ["150 000 €", "250 000 €", "400 000 €"]], type_bien: ["Quel type de bien ?", ["Un appartement", "Une maison", "Un immeuble"]],
  chambres_min: ["Combien de chambres vous faut-il ?", ["2 chambres", "3 chambres"]], surface_bien: ["Quelle est sa surface ?", []], projet_terrain: ["Que voulez-vous faire de ce terrain ?", ["Construire une maison"]], operation: ["Voulez-vous acheter ou louer ce local ?", ["Acheter", "Louer"]], loyer_max: ["Quel loyer maximum par mois ?", []],
};
const maj = (t: string) => t[0].toUpperCase() + t.slice(1), euros = (v: number) => Math.round(v).toLocaleString("fr-FR") + " €";
export function repondre(e: Entree): Sortie {
  const q = e.question, changements: Array<Record<string, string>> = [], memoire: Array<Record<string, string>> = [];
  const parcours = TYPES.find(([m]) => m.test(q) && !(e.parcours && /\?/.test(q)))?.[1] ?? null, p = parcours ?? e.parcours;
  const noter = (champ: string, valeur: string, citation: string, importance = "important") => { if (concerne(champ, p) && !changements.some((c) => c.champ === champ)) changements.push({ champ, valeur, citation, importance }); };
  const villes = villesDans(q); if (villes.length) noter("zones", villes.join(", "), q.slice(0, 300), "indispensable");
  for (const m of q.matchAll(/(\d[\d\s\u00a0\u202f.]*)(?:,\d+)?\s*(k€|k\b|€|euros?)/gi)) {
    const n = parseFloat(m[1].replace(/[\s\u00a0\u202f.]/g, "")) * (/^k/i.test(m[2]) ? 1000 : 1), autour = q.slice(Math.max(0, m.index - 22), m.index + m[0].length + 12);
    if (!(n > 0)) continue;
    if (/apport/i.test(autour)) noter("apport", String(n), m[0].trim()); else if (/loyer/i.test(autour)) noter("loyer_max", String(n), m[0].trim()); else if (n >= 10000) noter(p === "vente" ? "prix_souhaite" : "budget_max", String(n), m[0].trim(), "indispensable");
  }
  const bien = q.match(/\b(appartement|studio|maison|immeuble|bureau|entrep[ôo]t|local commercial)s?\b/i); if (bien) noter("type_bien", maj(bien[1].toLowerCase()) === "Studio" ? "Appartement" : maj(bien[1].toLowerCase()), maj(bien[1].toLowerCase()) === "Studio" ? "studio" : bien[0], "indispensable");
  const m2 = q.match(/(\d+)\s*m(²|2)/i); if (m2) noter(p === "terrain" ? "terrain_min" : p === "vente" ? "surface_bien" : "surface_min", m2[1], m2[0]);
  const ch = q.match(/(\d)\s*chambres?/i); if (ch) noter("chambres_min", ch[1], ch[0], "indispensable");
  if (/construire/i.test(q)) noter("projet_terrain", "maison", "construire"); if (p === "pro") { const o = q.match(/\b(acheter|louer)\b/i); if (o) noter("operation", /louer/i.test(o[0]) ? "location" : "achat", o[0], "indispensable"); }
  const refus = q.match(/\b(?:jamais|pas) de ([a-zà-ÿ' -]{3,60})/i); if (refus) memoire.push({ texte: "Ne veut pas de " + refus[1].trim(), portee: "projet", citation: refus[0] });
  const gout = q.match(/je préfère ([a-zà-ÿ' -]{3,80})/i); if (gout) memoire.push({ texte: "Préfère " + gout[1].trim(), portee: "general", citation: gout[0] });

  const criteres = { ...e.criteres }; for (const c of changements) criteres[c.champ] = { valeur: c.valeur, importance: "important", origine: "dit", date: e.date };
  const manque = bilan(p, criteres).manque[0], suite = manque && QUESTIONS[manque], sources: string[] = [], dits: string[] = [];
  const x = e.biens?.[0]?.chiffres, s = e.simulation?.chiffres;
  if (x) dits.push(`Ce bien est affiché ${euros(x.prix ?? 0)}.${x.cashflow !== undefined ? ` Avec le loyer saisi, le simulateur donne ${euros(x.cashflow)} par mois après impôts.` : x.loyer_equilibre ? ` D'après le simulateur, il se paie seul à partir de ${euros(x.loyer_equilibre)} de loyer par mois.` : ""} Relevez les loyers voisins et demandez les diagnostics avant une visite.`);
  else if (s && s.cashflow !== undefined) dits.push(`Votre simulation donne ${euros(s.cashflow)} par mois après impôts. Ce chiffre vient du simulateur, avec vos réglages.`);
  else if (/\?/.test(q) && e.fiches?.length) { dits.push(e.fiches[0].texte); sources.push(e.fiches[0].id); }
  if (changements.length) dits.push(`C'est noté : ${changements.map((c) => nomDe(c.champ, p).toLowerCase()).join(", ")}.`);
  if (memoire.length) dits.push("Je retiens aussi votre remarque.");
  if (!p) dits.push(dits.length ? "" : "Je peux vous aider à préparer un achat, une location, une vente ou un terrain. Quel est votre projet ?"); else if (suite) dits.push(suite[0]); else if (!manque && changements.length) dits.push("L'essentiel de votre projet est rempli : la recherche de biens est ouverte.");
  if (!dits.filter(Boolean).length) dits.push("Je n'ai pas de réponse d'exemple pour cette question. La vraie IA, elle, y répondra.");
  return { brut: { parcours, titre: "", reponse: dits.filter(Boolean).join(" ") + "\n\nRéponse d'exemple, écrite sans IA.", choix: p ? suite?.[1] ?? [] : ["Acheter pour louer", "Acheter pour y habiter"], changements, memoire, sources, calcul: { outil: "aucun", valeurs: [], neuf: false, regime: "aucun" } }, modele: "exemple", entree: 0, sortie: 0 };
}

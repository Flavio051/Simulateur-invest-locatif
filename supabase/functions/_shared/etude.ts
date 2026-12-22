// Les biens dont on parle avec l'assistant. Les chiffres viennent du moteur de calcul du simulateur : l'IA les explique, elle ne calcule rien.
// Ce fichier réduit la demande du navigateur aux données utiles, prépare les écarts entre deux biens, et relit les chiffres cités par l'IA.
import { nombresDans } from "./nombres.ts";

export const BIENS_MAX = 2;
const CHIFFRES = {
  prix: "prix affiché, €", prix_m2: "prix au m², €", surface: "surface, m²", terrain: "surface du terrain, m²", pieces: "pièces", note: "note d'accord avec le projet, sur 100",
  frais_notaire: "frais de notaire, €", agence: "honoraires d'agence, €", travaux: "travaux, €", mobilier: "mobilier, €", cout_total: "coût total, €", apport: "apport, €", emprunt: "montant emprunté, €", duree: "durée du prêt, ans", taux: "taux du prêt, %",
  mensualite: "mensualité du prêt avec assurance, €", cout_credit: "coût total du crédit, €", loyer: "loyer mensuel hors charges indiqué par la personne, €", loyer_equilibre: "loyer mensuel à partir duquel le bien se paie seul, €",
  cashflow: "reste chaque mois après crédit, charges et impôts, € (négatif : à compléter)", cashflow_prudent: "même chose, scénario prudent, €", cashflow_difficile: "même chose, scénario difficile, €",
  charges_copro: "charges de copropriété par an, €", taxe_fonciere: "taxe foncière par an, €", rendement_brut: "rendement brut, %", rendement_net: "rendement net de charges, %", prix_equilibre: "prix d'achat auquel le bien se paierait seul, €",
  ventes_mediane: "prix médian au m² des ventes passées du même type dans la commune (DVF, cinq ans), €", ventes_nombre: "nombre de ces ventes", ventes_ecart: "écart du prix affiché avec ce prix médian, %",
} as const;
export type Chiffre = keyof typeof CHIFFRES;
export interface BienEtudie { nom: string; type: string; ville: string; dpe: string; chiffres: Partial<Record<Chiffre, number>>; points: string[]; hypotheses: string[]; averifier: string[]; officiel: string[] }

const texte = (v: unknown, max: number) => typeof v === "string" ? v.replace(/[\s<>]+/g, " ").trim().slice(0, max) : "";
const textes = (v: unknown, n: number) => (Array.isArray(v) ? v : []).map((x) => texte(x, 200)).filter(Boolean).slice(0, n);

/** Null si la demande est mal formée : mieux vaut refuser que répondre sur un autre bien. */
export function lireBiens(brut: unknown): BienEtudie[] | null {
  if (brut === undefined) return [];
  if (!Array.isArray(brut) || brut.length > BIENS_MAX) return null;
  const L: BienEtudie[] = [];
  for (const b of brut) {
    const c = b?.chiffres, chiffres: BienEtudie["chiffres"] = {};
    if (!c || typeof c !== "object") return null;
    for (const k of Object.keys(CHIFFRES) as Chiffre[]) if (Object.hasOwn(c, k) && typeof c[k] === "number" && Math.abs(c[k]) < 1e9) chiffres[k] = Math.round(c[k] * 100) / 100;
    if (!chiffres.prix) return null;
    L.push({ nom: `Bien ${"AB"[L.length]}`, type: texte(b.type, 40), ville: texte(b.ville, 80), dpe: /^[A-G]$/.test(b.dpe) ? b.dpe : "", chiffres, points: textes(b.points, 20), hypotheses: textes(b.hypotheses, 12), averifier: textes(b.averifier, 15), officiel: textes(b.officiel, 14) });
  }
  return L;
}

/** Ce que l'IA reçoit : chaque chiffre avec son nom et son unité, et les écarts déjà calculés. */
export function pourIA(L: BienEtudie[]) {
  const nommes = (c: BienEtudie["chiffres"]) => Object.fromEntries((Object.keys(c) as Chiffre[]).map((k) => [CHIFFRES[k], c[k]]));
  const ecarts: BienEtudie["chiffres"] = {};
  if (L.length === 2) for (const k of Object.keys(L[0].chiffres) as Chiffre[]) if (L[1].chiffres[k] !== undefined) ecarts[k] = Math.round((L[1].chiffres[k]! - L[0].chiffres[k]!) * 100) / 100;
  return { biens: L.map((b) => ({ nom: b.nom, type: b.type, ville: b.ville, dpe: b.dpe || "non précisé", chiffres: nommes(b.chiffres), accord_avec_le_projet: b.points, hypotheses: b.hypotheses, a_verifier_ou_a_demander: b.averifier, ...(b.officiel.length ? { donnees_officielles: b.officiel } : {}) })), ...(L.length === 2 ? { "écarts, bien B moins bien A": nommes(ecarts) } : {}) };
}

const CITE = /-?\d[\d .,\u00a0\u202f]*(?=\s*(?:k€|€|%|euros?\b|pour cent\b|m²|k\s?euros?\b))/gi;
/** Retire les phrases qui citent un montant, un taux ou une surface absents des données. L'IA ne peut donc pas faire passer un chiffre inventé. */
export function sansChiffreInvente(reponse: string, sources: string[]): { texte: string; retirees: number } {
  const connus = sources.flatMap((s) => nombresDans(s.replace(/(\d)\.(\d{1,2})(?!\d)/g, "$1,$2"))).map(Math.abs);
  const connu = (n: number) => connus.some((c) => Math.abs(c - n) <= Math.max(0.051, c * 0.005));
  let retirees = 0;
  const garde = reponse.split(/(?<=[.!?…])(?=\s)|(?=\n)/).filter((phrase) => {
    const bon = [...phrase.matchAll(CITE)].every((m) => nombresDans(m[0].trim() + (/^\s*k/i.test(phrase.slice(m.index + m[0].length)) ? " k€" : "")).every((n) => connu(Math.abs(n))));
    if (!bon) retirees++;
    return bon;
  });
  return { texte: garde.join("").trim(), retirees };
}

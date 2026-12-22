// La comparaison des régimes fiscaux et la simulation ouverte, telles que le moteur du simulateur les a calculées dans le navigateur.
// L'IA les explique : les noms, les unités et les règles de lecture sont écrits ici, jamais par le navigateur ni par l'IA.
export const REGIMES = {
  microbic: "Meublé, micro-BIC", lmnpReel: "Meublé, LMNP au régime réel", microFoncier: "Location nue, micro-foncier",
  reelFoncier: "Location nue, régime réel", jeanbrun: "Location nue, dispositif Jeanbrun", sciIs: "SCI à l'IS",
} as const;
type Cle = keyof typeof REGIMES;
const MESURES = {
  cashflow: "cash-flow moyen par mois après impôt, €", avant_impot: "cash-flow moyen par mois avant impôt, €", impot: "impôt sur les loyers, total de la période, €", imposable: "bénéfice soumis à l'impôt, total de la période, €",
  comptable: "frais de comptable par an, €", impot_revente: "impôt sur la plus-value à la revente, €", sortie: "impôt pour sortir l'argent de la société, compté à la revente, €", enrichissement: "gain total après revente et impôts, €", tri: "rendement annuel de l'argent investi (TRI), %",
} as const;
type Mesure = keyof typeof MESURES;
export interface Regimes { actuel: Cle; annees: number; sortieComptee: boolean; liste: Array<{ regime: Cle; conditions: boolean } & Partial<Record<Mesure, number>>> }

const nombre = (v: unknown) => typeof v === "number" && Math.abs(v) < 1e9 ? Math.round(v * 100) / 100 : undefined;
const estCle = (v: unknown): v is Cle => typeof v === "string" && Object.hasOwn(REGIMES, v);

/** Null : comparaison absente ou illisible. L'assistant répond alors sans elle. */
export function lireRegimes(b: unknown): Regimes | null {
  const x = b as Record<string, unknown> | null;
  if (!x || !estCle(x.actuel) || !Array.isArray(x.liste) || !(Number.isInteger(x.annees) && (x.annees as number) > 0 && (x.annees as number) <= 50)) return null;
  const liste: Regimes["liste"] = [];
  for (const r of x.liste.slice(0, 6)) {
    if (!estCle(r?.regime) || liste.some((y) => y.regime === r.regime)) return null;
    const y: Regimes["liste"][number] = { regime: r.regime, conditions: r.conditions === true };
    for (const k of Object.keys(MESURES) as Mesure[]) { const n = nombre(r[k]); if (n !== undefined) y[k] = n; }
    if (y.cashflow === undefined || y.enrichissement === undefined) return null;
    liste.push(y);
  }
  return liste.length > 1 ? { actuel: x.actuel, annees: x.annees as number, sortieComptee: x.sortieComptee === true, liste } : null;
}

export function regimesPourIA(r: Regimes) {
  const libres = r.liste.filter((x) => !x.conditions), premier = (k: "cashflow" | "enrichissement") => libres.length ? REGIMES[libres.reduce((a, b) => b[k]! > a[k]! ? b : a).regime] : "aucun";
  return {
    regime_choisi: REGIMES[r.actuel], periode: `${r.annees} ans, puis revente`,
    meilleur_cashflow: premier("cashflow"), meilleur_gain_total: premier("enrichissement"),
    regimes: r.liste.map((x) => ({ regime: REGIMES[x.regime], ...(x.conditions ? { attention: "le projet ne remplit pas toutes les conditions de ce régime : il n'entre pas dans les classements" } : {}), ...Object.fromEntries((Object.keys(MESURES) as Mesure[]).filter((k) => x[k] !== undefined).map((k) => [MESURES[k], x[k]])) })),
    regles_de_lecture: [
      "Tous les régimes sont comparés avec le même loyer et le même crédit. L'écart de cash-flow vient de l'impôt et des frais propres au régime, comme le comptable.",
      "SCI à l'IS : la société déduit les charges, les intérêts et l'amortissement du bien, puis paie 15 % d'impôt jusqu'à 42 500 € de bénéfice et 25 % au-delà. L'impôt personnel et les prélèvements sociaux sur les loyers ne s'appliquent pas à ses bénéfices.",
      "SCI à l'IS : ce cash-flow est celui de la société, pas de l'argent dans la poche de la personne. Il rembourse d'abord sans impôt ce qu'elle a avancé à la société. Au-delà, l'argent reste dans la société, et le cash-flow ne compte pas l'impôt pour l'en sortir.",
      r.sortieComptee ? "SCI à l'IS : l'impôt de sortie, 31,4 %, est compté une seule fois, à la revente. Il réduit le gain total et le TRI, pas le cash-flow." : "SCI à l'IS : la personne a désactivé l'impôt de sortie. Ni le cash-flow, ni le gain total, ni le TRI ne le comptent : le résultat de la SCI est donc trop favorable.",
      "SCI à l'IS : à la revente, l'impôt porte sur le prix de vente moins la valeur comptable, abaissée chaque année par l'amortissement, sans réduction pour la durée de détention.",
      "LMNP au régime réel : l'amortissement réduit aussi l'impôt sur les loyers. Il est ajouté à la plus-value à la revente, qui baisse ensuite avec les années de détention.",
      "Les frais de création de la société ne sont pas comptés.",
    ],
  };
}

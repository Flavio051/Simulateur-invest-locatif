// Les calculs de l'assistant : l'IA demande, le moteur du simulateur calcule (moteur.js, copie exacte de celui du site), le serveur écrit le résultat.
// Un montant demandé par l'IA n'est accepté que s'il vient de la personne, de son projet ou de sa simulation.
// deno-lint-ignore-file no-explicit-any
import { capaciteEmprunt, HCSF, leviers, NOUVELLE_SIM, REGIMES, scenarios, seuilOccupation, simuler, tauxMarche } from "./moteur.js";
import { nombresDans } from "./nombres.ts";

type Reglages = Record<string, any>;
const M = { simuler: simuler as (s: Reglages) => any, scenarios: scenarios as (s: Reglages) => any[], leviers: leviers as (s: Reglages) => any[], seuil: seuilOccupation as (s: Reglages) => number | null, capacite: capaciteEmprunt as (...a: any[]) => any, marche: tauxMarche as (d: number) => number[] };
const r0 = (v: number) => Math.round(v) || 0, pc = (v: number) => Math.round(v * 1000) / 10;
// Séparateurs écrits ici : le résultat ne dépend pas des langues installées sur le serveur
const fr = (v: number, d = 2) => { const [e, c] = String(Math.round(Math.abs(v) * 10 ** d) / 10 ** d).split("."); return (v < 0 ? "-" : "") + e.replace(/\B(?=(\d{3})+(?!\d))/g, "\u202f") + (c ? "," + c : ""); };
const eur = (v: number) => fr(r0(v)) + "\u00a0€";

const objet = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
/** Les réglages du simulateur envoyés par le site : seuls les champs connus passent, sans le nom, l'adresse ni les notes. Le moteur borne ensuite chaque valeur. */
export function lireReglages(b: unknown): Reglages | null {
  if (!objet(b)) return null;
  const s: Reglages = {}, base = NOUVELLE_SIM as Reglages;
  for (const k of Object.keys(base)) {
    if (["name", "adresse", "note", "justifLoyer", "marche", "profil"].includes(k) || !Object.hasOwn(b, k)) continue;
    const v = b[k], ok = (x: unknown) => x === null || typeof x === "boolean" || (typeof x === "number" && Number.isFinite(x)) || (typeof x === "string" && x.length <= 80);
    if (objet(base[k])) { if (objet(v)) s[k] = Object.fromEntries(Object.keys(base[k]).filter((j) => ok(v[j])).map((j) => [j, v[j]])); }
    else if (ok(v)) s[k] = v;
  }
  return s.prix > 0 ? s : null;
}
const complet = (s: Reglages) => !M.simuler(s).manque.length;

const CHARGES: Record<string, string> = { copro: "copropriété", tf: "taxe foncière", gli: "assurance loyers impayés", gerance: "gestion", comptable: "comptable", pno: "assurance du propriétaire", autres: "autres", cfe: "cotisation foncière (CFE)", commission: "commission de la plateforme", conciergerie: "conciergerie", courantes: "charges courantes" };
/** Tous les résultats utiles de la simulation, nommés avec leur unité. Null tant qu'il manque un chiffre clé. */
export function detailsPourIA(s: Reglages) {
  const r = M.simuler(s); if (r.manque.length) return null;
  const x = r.s, an = r.Y[Math.min(r.H, x.anneeRef) - 1], v = r.rv, ref = (z: any) => z.r.Y[Math.min(z.r.H, x.anneeRef) - 1].cf / 12, seuil = M.seuil(s);
  const annees = [1, 2, 3, 5, 10, 15, 20, 25, 30].filter((n) => n <= r.H);
  return {
    achat: { "frais de notaire, €": r0(r.notaire.total), "garantie du prêt, €": r0(r.caution), "autres frais de banque, €": r0(r.fraisBancaires - r.caution), "argent à sortir au départ, €": r0(r.mise), "intérêts du prêt au total, €": r0(r.totInterets), "assurance du prêt au total, €": r0(r.totAssurance) },
    [`année ${an.y}`]: { "loyers et charges récupérées, €": r0(an.revenus), "charges, €": r0(an.charges), "détail des charges, €": Object.fromEntries(Object.entries(an.det as Record<string, number>).filter(([, m]) => m > 0).map(([k, m]) => [CHARGES[k] ?? k, r0(m)])), "crédit et assurance, €": r0(an.credit), "impôt, €": r0(an.impot), "cash-flow par mois avant impôt, €": r0(an.cfAvant / 12), "cash-flow par mois après impôt, €": r0(an.cf / 12), "rendement net après impôt, %": pc(r.k.netNet) },
    calcul_de_l_impot: (an.fisc as Array<[string, number, string]>).map(([t, m, u]) => `${t} : ${u === "eur" ? eur(m) : u === "pct" ? fr(m) + " %" : fr(m)}`),
    evolution: annees.map((n) => { const y = r.Y[n - 1]; return { annee: n, "cash-flow par mois, €": r0(y.cf / 12), "impôt, €": r0(y.impot), "capital restant dû, €": r0(y.crd) }; }),
    revente: { "après, ans": v.N, "prix de vente supposé, €": r0(v.prix), "frais de vente, €": r0(v.frais), "crédit à solder, €": r0(v.crd), "plus-value imposable à l'impôt, €": r0(v.pv.bIR ?? v.pv.pvBrute ?? 0), "impôt sur la plus-value, €": r0(v.pv.impot), ...(v.sortie ? { "impôt pour sortir l'argent de la société, €": r0(v.sortie.taxe) } : {}), "argent récupéré, €": r0(v.net), "gain total depuis l'achat, €": r0(v.enrichissement), ...(v.tri === null ? {} : { "rendement annuel de l'argent investi (TRI), %": pc(v.tri) }) },
    resistance: M.scenarios(s).map((z) => ({ scenario: `${z.label} : ${z.desc}`, "cash-flow par mois, €": r0(ref(z)), "gain total, €": r0(z.r.rv.enrichissement) })),
    occupation_minimum: seuil === null ? "même loué toute l'année, le bien ne se paie pas seul" : `le bien se paie seul s'il est occupé ${fr(seuil, 0)} % du temps`,
    ameliorations_possibles: M.leviers(s).map((l) => ({ action: l.label, "effet sur le cash-flow par mois, €": r0(l.dCf), "effet sur le gain total, €": r0(l.dEnrich) })),
    points_d_attention: (r.warnings as Array<{ txt: string }>).map((w) => w.txt),
    ...(r.auto.length ? { valeurs_estimees_par_le_simulateur: (r.auto as string[]).filter((k) => (ESTIMES[k] ?? CHARGES[k]) && (x.location === "courte" || !COURTE.includes(k))).map((k) => ESTIMES[k] ?? CHARGES[k]) } : {}),
  };
}
const COURTE = ["occupationCD", "commission", "conciergerie", "courantes", "nuitee"];
const ESTIMES: Record<string, string> = { loyer: "loyer", nuitee: "prix par nuit", taux: "taux du prêt", tauxAss: "taux d'assurance", duree: "durée du prêt", travaux: "travaux", mobilier: "mobilier", apport: "apport", caution: "garantie", occupation: "part de l'année louée", occupationCD: "part de l'année louée", revalo: "évolution du prix du bien", evolLoyer: "évolution du loyer", evolCharges: "évolution des charges", detention: "durée de détention", chargesLoc: "charges payées par le locataire", fraisRevente: "frais de revente" };

export const OUTILS = ["mensualite", "capacite", "frais_notaire", "rentabilite"] as const;
/** Les nombres que l'IA peut donner à un calcul : une unité par champ, et les mêmes noms que dans la consigne */
const NOMBRES = { prix: [1, 1e8], montant: [1, 1e8], apport: [0, 1e8], travaux: [0, 1e8], loyer: [1, 1e6], surface: [1, 1e4], duree: [1, 35], taux: [0, 20], revenus: [1, 1e6], revenus2: [0, 1e6], credits: [0, 1e6], detention: [1, 40] } as const;
type Nombre = keyof typeof NOMBRES;
const MENSUELS: Nombre[] = ["loyer", "revenus", "revenus2", "credits"], CLES = Object.keys(NOMBRES) as Nombre[];
export const LISTE_REGIMES = Object.keys(REGIMES);
const objetSchema = (properties: Record<string, unknown>) => ({ type: "object", additionalProperties: false, required: Object.keys(properties), properties });
// Une liste de valeurs plutôt que quinze champs facultatifs : les fournisseurs d'IA refusent les schémas trop complexes
export const SCHEMA_CALCUL = objetSchema({ outil: { type: "string", enum: ["aucun", ...OUTILS] }, valeurs: { type: "array", items: objetSchema({ nom: { type: "string", enum: CLES }, valeur: { type: "number" } }) }, neuf: { type: "boolean" }, regime: { type: "string", enum: ["aucun", ...LISTE_REGIMES] } });

const NOMS: Record<Nombre, string> = { prix: "le prix", montant: "le montant emprunté", apport: "l'apport", travaux: "les travaux", loyer: "le loyer", surface: "la surface", duree: "la durée du prêt", taux: "le taux", revenus: "les revenus par mois", revenus2: "les revenus du second emprunteur", credits: "les crédits en cours", detention: "la durée de détention" };
export interface Contexte { sources: string[]; reglages?: Reglages | null }

/** Le résultat à afficher, ou une phrase qui dit ce qui manque. Vide si aucun calcul n'est demandé. */
export function calculer(brut: unknown, c: Contexte): string {
  if (!objet(brut) || !(OUTILS as readonly unknown[]).includes(brut.outil)) return "";
  const connus = c.sources.flatMap(nombresDans), donnees = Object.fromEntries((Array.isArray(brut.valeurs) ? brut.valeurs : []).filter(objet).map((x) => [x.nom, x.valeur])), v: Partial<Record<Nombre, number>> = {};
  for (const k of CLES) {
    const n = donnees[k], [min, max] = NOMBRES[k]; if (typeof n !== "number" || !Number.isFinite(n) || (n === 0 && !["apport", "travaux", "credits"].includes(k))) continue;
    // Un revenu ou un loyer annuel, divisé par douze, reste celui de la personne
    const dit = n === 0 || connus.some((x) => Math.abs(x - n) < 0.005 || (MENSUELS.includes(k) && Math.abs(x / 12 - n) <= 1));
    if (!dit || n < min || n > max) return `Je n'ai pas fait le calcul : précisez ${NOMS[k]}.`;
    v[k] = n;
  }
  const faut = (...K: Nombre[]) => { const m = K.filter((k) => v[k] === undefined).map((k) => NOMS[k]); return m.length ? `Pour faire le calcul, il me manque ${m.join(" et ")}.` : ""; };
  const duree = v.duree ?? 20, taux = v.taux ?? M.marche(duree)[1], ASS = 0.25;
  const pret = `sur ${fr(duree)} ans${v.duree === undefined ? " (durée supposée)" : ""} à ${fr(taux)} %${v.taux === undefined ? " (taux moyen retenu par le simulateur, à vérifier auprès d'une banque)" : ""}, assurance ${fr(ASS)} % comprise`;
  const T = "Calcul du simulateur";
  switch (brut.outil) {
    case "mensualite": {
      const m = v.montant ?? (v.prix !== undefined ? v.prix - (v.apport ?? 0) : undefined);
      if (m === undefined || m <= 0) return faut("montant");
      const r = M.simuler({ ...NOUVELLE_SIM, prix: m, surface: 50, loyer: 1, notaireMode: "fixe", notaireFixe: 0, agence: 0, travaux: 0, mobilier: 0, plans: 0, apport: 0, duree, taux, tauxAss: ASS, courtage: 0, dossier: 0, caution: 0 });
      return `${T}\n• Prêt de ${eur(m)} ${pret}\n• Mensualité : ${eur(r.mensualite)}\n• Intérêts et assurance au total : ${eur(r.totInterets + r.totAssurance)}${v.montant === undefined ? "\n• Frais de notaire et de garantie non compris" : ""}`;
    }
    case "capacite": {
      const m = faut("revenus"); if (m) return m;
      if (duree > HCSF.dureeMax) return `${T}\n• La durée dépasse ${HCSF.dureeMax} ans, le maximum habituel des banques. Donnez une durée plus courte.`;
      const k = M.capacite({ salaire: v.revenus, salaire2: v.revenus2 ?? 0, credits: v.credits ?? 0 }, duree, taux, ASS).sans;
      return `${T}\n• Revenus retenus : ${eur(k.revenus)} par mois${v.credits ? `, moins ${eur(v.credits)} de crédits en cours` : ", sans autre crédit"}\n• Mensualité possible, à 35 % des revenus : ${eur(k.mensualite)}\n• Emprunt possible : environ ${eur(Math.floor(k.capital / 1000) * 1000)}, ${pret}\n• Chaque banque décide selon votre situation.`;
    }
    case "frais_notaire": {
      const m = faut("prix"); if (m) return m;
      const r = M.simuler({ ...NOUVELLE_SIM, prix: v.prix, surface: 50, loyer: 1, notaireType: brut.neuf === true ? "neuf" : "ancien" });
      return `${T}\n• Frais de notaire pour ${eur(v.prix!)} dans ${brut.neuf === true ? "le neuf" : "l'ancien"} : environ ${eur(r.notaire.total)}, soit ${fr(r.notaire.total / v.prix! * 100, 1)} % du prix\n• Le notaire donne le montant exact.`;
    }
    default: {
      const base = c.reglages && complet(c.reglages) ? c.reglages : null;
      if (!base) { const m = faut("prix", "loyer", "surface"); if (m) return m; }
      const s: Reglages = { ...(base ?? { ...NOUVELLE_SIM, regime: "lmnpReel" }) }, dits: string[] = [];
      const poser = (k: Nombre, cle: string, t: string) => { if (v[k] !== undefined) { s[cle] = v[k]; dits.push(t); } };
      if (v.prix !== undefined) { s.variationPrix = 0; if (base && s.notaireMode === "fixe") s.notaireMode = "auto"; }
      poser("prix", "prix", `prix ${eur(v.prix!)}`); poser("loyer", "loyer", `loyer ${eur(v.loyer!)}`); poser("surface", "surface", `surface ${fr(v.surface!)} m²`); poser("apport", "apport", `apport ${eur(v.apport!)}`); poser("travaux", "travaux", `travaux ${eur(v.travaux!)}`);
      poser("duree", "duree", `prêt sur ${fr(v.duree!)} ans`); poser("taux", "taux", `taux ${fr(v.taux!)} %`); poser("detention", "detention", `revente après ${fr(v.detention!)} ans`);
      if (typeof brut.regime === "string" && Object.hasOwn(REGIMES, brut.regime)) { s.regime = brut.regime; dits.push((REGIMES as Reglages)[brut.regime].label); }
      if (!dits.length) return "";
      const r = M.simuler(s), avant = base && M.simuler(base), cf = (z: any) => z.Y[Math.min(z.H, z.s.anneeRef) - 1].cf / 12;
      const l = (nom: string, f: (z: any) => string) => `• ${nom} : ${f(r)}${avant ? ` (aujourd'hui : ${f(avant)})` : ""}`;
      const prudent = !avant ? `\n• Même calcul, scénario prudent : ${eur(M.scenarios(s).map((z) => cf(z.r))[1])} par mois` : "";
      return `${T}${avant ? `, votre simulation avec : ${dits.join(", ")}` : ""}\n${avant ? "" : `• Hypothèses : ${dits.join(", ")}\n`}${l("Cash-flow après impôt", (z) => eur(cf(z)) + " par mois")}${prudent}\n${l("Mensualité", (z) => eur(z.mensualite))}\n${l("Rendement brut", (z) => fr(pc(z.k.brut)) + " %")}\n${l(`Gain total après revente dans ${fr(r.s.detention)} ans, si le prix du bien évolue de ${fr(r.s.revalo)} % par an`, (z) => eur(z.rv.enrichissement))}${avant ? "\n• Votre simulation n'a pas été modifiée." : `\n• ${(REGIMES as Reglages)[r.s.regime].label}, tranche d'impôt de ${fr(r.s.tmi)} %, prêt sur ${fr(r.s.duree)} ans à ${fr(r.s.taux)} %. Les charges non données sont estimées : ouvrez le simulateur pour les régler.`}`;
    }
  }
}

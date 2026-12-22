// Numéros de téléphone et adresses e-mail du vendeur : inutiles au calcul, donc jamais transmis au modèle.
export function sansCoordonnees(t: string): string {
  return t
    .replace(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, "[e-mail retiré]")
    .replace(/(?<![\d.,])(?:(?:\+|00)33[\s.\-]?(?:\(0\)[\s.\-]?)?|0)[1-9](?:[\s.\-]?\d{2}){4}(?!\d)/g, "[téléphone retiré]");
}

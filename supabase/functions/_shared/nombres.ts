// Les nombres écrits dans un texte français : « 199 000 € », « 1.250,50 », « 199 k€ ».
export function nombresDans(t: string): number[] {
  const out: number[] = [];
  for (const m of t.replace(/[\u00a0\u202f\u2009]/g, " ").matchAll(/\d{1,3}(?:[ .]\d{3})+(?:,\d+)?(?!\d)|\d+(?:[.,]\d+)?/g)) {
    let s = m[0].replace(/ /g, "");
    if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(s)) s = s.replace(/\./g, "");
    const n = parseFloat(s.replace(",", "."));
    out.push(/^ ?k(?:€|\b)/i.test(t.slice(m.index + m[0].length)) ? n * 1000 : n);
  }
  return out;
}

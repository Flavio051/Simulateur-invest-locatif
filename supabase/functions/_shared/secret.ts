// Comparaison en temps constant : la durée de la réponse n'aide pas à deviner le secret
export async function egal(a: string, b: string) {
  const h = async (t: string) => new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(t))), [x, y] = await Promise.all([h(a), h(b)]);
  return x.reduce((s, v, i) => s | (v ^ y[i]), 0) === 0;
}

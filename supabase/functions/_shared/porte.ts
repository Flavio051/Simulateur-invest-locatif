// Contrôles communs aux fonctions : site autorisé, compte connecté, demande lisible.
export interface Utilisateur { id: string; email: string }
export interface Entree { origines: string[]; utilisateur(jeton: string): Promise<Utilisateur | null> }
// deno-lint-ignore no-explicit-any
export interface Passage { user: Utilisateur; corps: any; rep(status: number, corps: unknown): Response; err(status: number, code: string, message: string): Response }

export const liste = (v: string) => v.split(",").map((x) => x.trim()).filter(Boolean);
// Le catalogue est en phase de test : sans liste d'adresses, il reste fermé à tout le monde.
export const estTesteur = (u: Utilisateur, testeurs: string[]) => !!u.email && testeurs.some((t) => t.toLowerCase() === u.email.toLowerCase());

export async function passer(req: Request, s: Entree, max: number, tropLourd: string): Promise<Response | Passage> {
  const origine = req.headers.get("origin") || "";
  const entetes: Record<string, string> = { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", Vary: "Origin" };
  if (s.origines.includes(origine)) {
    entetes["Access-Control-Allow-Origin"] = origine;
    entetes["Access-Control-Allow-Headers"] = "authorization, apikey, content-type, x-client-info";
    entetes["Access-Control-Allow-Methods"] = "POST, OPTIONS";
  }
  const rep = (status: number, corps: unknown) => new Response(JSON.stringify(corps), { status, headers: entetes });
  const err = (status: number, code: string, message: string) => rep(status, { erreur: { code, message } });

  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: entetes });
  if (req.method !== "POST") return err(405, "methode", "Méthode non autorisée.");
  if (!s.origines.includes(origine)) return err(403, "origine", "Site non autorisé.");
  const jeton = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  const user = jeton ? await s.utilisateur(jeton) : null;
  if (!user) return err(401, "connexion", "Connecte-toi pour utiliser cette fonction.");
  if (+(req.headers.get("content-length") || 0) > max) return err(413, "taille", tropLourd);
  const texte = await req.text();
  if (texte.length > max) return err(413, "taille", tropLourd);
  let corps = null;
  try { corps = JSON.parse(texte); } catch { /* traité juste après */ }
  if (!corps || typeof corps !== "object") return err(400, "demande", "Demande illisible.");
  return { user, corps, rep, err };
}

// Une pile Supabase complète sur cet ordinateur : le vrai service de connexion (GoTrue), PostgREST, PostgreSQL et les fonctions du dépôt. Rien ne touche le projet en ligne.
// GOTRUE et POSTGREST : chemins des deux programmes, tirés des images officielles supabase/gotrue et postgrest/postgrest. MIGRATIONS_AUTH : dossier usr/local/etc/auth/migrations de l'image.
// PostgreSQL doit tourner ici avec un compte qui peut créer des bases (PGHOST, PGUSER, PGPASSWORD, PGPORT).
const { spawn, execFileSync } = require("child_process"), http = require("http"), net = require("net"), path = require("path"), fs = require("fs"), { createHmac } = require("crypto");
const racine = path.join(__dirname, ".."), SECRET = "secret-de-test-local-jamais-utilise-ailleurs-0123456789", BASE = "bilan_connexion";
const b64 = o => Buffer.from(JSON.stringify(o)).toString("base64url"), jeton = role => { const t = b64({ alg: "HS256", typ: "JWT" }) + "." + b64({ role, iss: "supabase", exp: Math.floor(Date.now() / 1000) + 86400 }); return t + "." + createHmac("sha256", SECRET).update(t).digest("base64url"); };
const PUBLIQUE = "sb_publishable_test", pg = process.env.PGPORT || "5432", hote = process.env.PGHOST || "localhost";
const sql = (texte, base = BASE) => execFileSync("psql", ["-q", "-At", "-v", "ON_ERROR_STOP=1", "-d", base, "-c", texte], { encoding: "utf8" }).trim(), fichier = f => execFileSync("psql", ["-q", "-v", "ON_ERROR_STOP=1", "-d", BASE, "-f", path.join(racine, f)], { stdio: ["ignore", "ignore", "inherit"] });
const TYPES = { ".js": "text/javascript", ".html": "text/html; charset=utf-8", ".css": "text/css", ".woff2": "font/woff2" };

async function demarrer(o = {}) {
  const enfants = [], courriers = [], serveurs = [], journal = [];
  const arreter = async () => { enfants.forEach(e => e.kill()); serveurs.forEach(s => { s.close(); if (s.closeAllConnections) s.closeAllConnections(); }); await new Promise(ok => setTimeout(ok, 300)); try { sql(`drop database if exists ${BASE} with (force)`, "postgres"); } catch (e) {} };
  const lancer = (nom, prog, args, env, signe) => new Promise((ok, ko) => {
    const e = spawn(prog, args, { env: Object.assign({ PATH: process.env.PATH, HOME: process.env.HOME, DENO_DIR: process.env.DENO_DIR || "" }, process.env.SSL_CERT_FILE ? { SSL_CERT_FILE: process.env.SSL_CERT_FILE } : {}, env), cwd: racine }); enfants.push(e); let t = "";
    const lu = d => { t = (t + d).slice(-4000); journal.push(nom + " " + d); if (signe.test(t)) ok(); }; e.stdout.on("data", lu); e.stderr.on("data", lu); e.on("exit", c => ko(new Error(`${nom} arrêté (${c}) : ${t}`)));
  });
  const ecouter = f => new Promise(ok => { const s = http.createServer(f); serveurs.push(s); s.listen(0, "localhost", () => ok(s.address().port)); }), libre = () => new Promise(ok => { const s = net.createServer(); s.listen(0, () => { const p = s.address().port; s.close(() => ok(p)); }); });
  try {
    // Boîte aux lettres : tout message envoyé par GoTrue arrive ici, et nulle part ailleurs
    const smtp = net.createServer(c => { let corps = null, t = ""; const dire = x => c.write(x + "\r\n"); dire("220 test"); c.on("error", () => {}); c.on("data", d => { t += d; let i; while ((i = t.indexOf("\r\n")) >= 0) { const l = t.slice(0, i); t = t.slice(i + 2); if (corps) { if (l === ".") { const brut = corps.join("\n"), m = /content-transfer-encoding: quoted-printable/i.test(brut) ? Buffer.from(brut.replace(/=\n/g, "").replace(/=([0-9A-F]{2})/g, (_, h) => String.fromCharCode(parseInt(h, 16))), "latin1").toString("utf8") : brut; courriers.push({ a: (m.match(/^To: .*?([^\s<]+@[^\s>]+)/m) || [])[1], lien: ((m.match(/href="([^"]+verify[^"]+)"/) || [])[1] || "").replace(/&amp;/g, "&"), texte: m }); corps = null; dire("250 ok"); } else corps.push(l); } else if (/^EHLO/i.test(l)) dire("250-test\r\n250 AUTH PLAIN LOGIN"); else if (/^AUTH/i.test(l)) dire("235 ok"); else if (/^DATA/i.test(l)) { corps = []; dire("354 ok"); } else if (/^QUIT/i.test(l)) { dire("221 bye"); c.end(); } else dire("250 ok"); } }); });
    serveurs.push(smtp); const pSmtp = await new Promise(ok => smtp.listen(0, "localhost", () => ok(smtp.address().port)));
    const pAuth = await libre(), pRest = await libre(), pFon = await libre();
    // Le site, tel quel : seul config.js pointe vers cette pile
    let porte; const site = await ecouter((q, r) => {
      const u = q.url.split(/[?#]/)[0], f = path.join(racine, u === "/" ? "index.html" : u); if (!f.startsWith(racine) || !fs.existsSync(f)) { r.writeHead(404); return r.end(); }
      let d = fs.readFileSync(f); if (u === "/config.js") { d = String(d).replace(/supabaseUrl: .*/, `supabaseUrl: "http://localhost:${porte}",`).replace(/supabaseClePublique: .*/, `supabaseClePublique: "${PUBLIQUE}",`); } r.writeHead(200, { "Content-Type": TYPES[path.extname(f)] || "application/octet-stream" }); r.end(d);
    }), SITE = `http://localhost:${site}`;
    // La porte d'entrée : mêmes adresses que Supabase
    porte = await ecouter((q, r) => {
      const h = { "Access-Control-Allow-Origin": q.headers.origin || "*", "Access-Control-Allow-Headers": q.headers["access-control-request-headers"] || "*", "Access-Control-Allow-Methods": "GET,POST,PATCH,PUT,DELETE,HEAD,OPTIONS", "Access-Control-Expose-Headers": "*" };
      const m = q.url.match(/^\/(auth|rest|functions)\/v1(\/.*)$/); if (q.method === "OPTIONS" && (!m || m[1] !== "functions")) { r.writeHead(204, h); return r.end(); } if (!m) { r.writeHead(404, h); return r.end(); }
      const t = Object.assign({}, q.headers); delete t.host; if (m[1] === "rest" && (!t.authorization || t.authorization === "Bearer " + PUBLIQUE)) t.authorization = "Bearer " + jeton("anon"); if (m[1] === "auth" && t.authorization === "Bearer " + PUBLIQUE) delete t.authorization;
      const s = http.request({ host: "127.0.0.1", port: { auth: pAuth, rest: pRest, functions: pFon }[m[1]], path: m[2], method: q.method, headers: t }, x => { const e = Object.assign({}, x.headers); if (m[1] !== "functions") { for (const k of Object.keys(e)) if (/^access-control/.test(k)) delete e[k]; Object.assign(e, h); } r.writeHead(x.statusCode, e); x.pipe(r); }); s.on("error", () => { r.writeHead(502, h); r.end(); }); q.pipe(s);
    }); const API = `http://localhost:${porte}`;

    sql(`drop database if exists ${BASE} with (force)`, "postgres"); sql(`create database ${BASE}`, "postgres");
    sql(`do $$ begin
      if not exists (select from pg_roles where rolname='anon') then create role anon nologin; end if; if not exists (select from pg_roles where rolname='authenticated') then create role authenticated nologin; end if; if not exists (select from pg_roles where rolname='service_role') then create role service_role nologin bypassrls; end if;
      if not exists (select from pg_roles where rolname='bilan_porte') then create role bilan_porte login noinherit; end if; if not exists (select from pg_roles where rolname='bilan_auth') then create role bilan_auth login createrole; end if; end $$;
      alter role bilan_porte password 'local'; alter role bilan_auth password 'local'; grant anon, authenticated, service_role to bilan_porte; create schema auth authorization bilan_auth; alter role bilan_auth set search_path = auth; grant usage on schema auth, public to anon, authenticated, service_role;
      alter default privileges in schema public grant all on tables to anon, authenticated, service_role; alter default privileges in schema public grant execute on functions to anon, authenticated, service_role; alter default privileges in schema public grant all on sequences to anon, authenticated, service_role`);
    await lancer("auth", process.env.GOTRUE, [], Object.assign({
      GOTRUE_DB_DRIVER: "postgres", DATABASE_URL: `postgres://bilan_auth:local@${hote}:${pg}/${BASE}?sslmode=disable`, GOTRUE_DB_MIGRATIONS_PATH: process.env.MIGRATIONS_AUTH, DB_NAMESPACE: "auth", GOTRUE_API_HOST: "127.0.0.1", PORT: pAuth + "", API_EXTERNAL_URL: API + "/auth/v1", GOTRUE_SITE_URL: SITE + "/", GOTRUE_URI_ALLOW_LIST: SITE + "/**",
      GOTRUE_JWT_SECRET: SECRET, GOTRUE_JWT_EXP: "3600", GOTRUE_JWT_AUD: "authenticated", GOTRUE_JWT_DEFAULT_GROUP_NAME: "authenticated", GOTRUE_JWT_ADMIN_ROLES: "service_role", GOTRUE_EXTERNAL_EMAIL_ENABLED: "true", GOTRUE_MAILER_AUTOCONFIRM: "false", GOTRUE_PASSWORD_MIN_LENGTH: "6", GOTRUE_DISABLE_SIGNUP: "false",
      GOTRUE_SMTP_HOST: "localhost", GOTRUE_SMTP_PORT: pSmtp + "", GOTRUE_SMTP_USER: "u", GOTRUE_SMTP_PASS: "p", GOTRUE_SMTP_ADMIN_EMAIL: "bilan@exemple.fr", GOTRUE_SMTP_MAX_FREQUENCY: "1s", GOTRUE_RATE_LIMIT_EMAIL_SENT: "1000", GOTRUE_MAILER_URLPATHS_CONFIRMATION: "/auth/v1/verify", GOTRUE_MAILER_URLPATHS_RECOVERY: "/auth/v1/verify", GOTRUE_MAILER_URLPATHS_INVITE: "/auth/v1/verify", GOTRUE_MAILER_URLPATHS_EMAIL_CHANGE: "/auth/v1/verify"
    }, o.auth && o.auth.GOTRUE_EXTERNAL_GOOGLE_ENABLED ? { GOTRUE_EXTERNAL_GOOGLE_REDIRECT_URI: API + "/auth/v1/callback" } : {}, o.auth), /API started/i);
    sql(`create schema vault; create table vault.secrets (id uuid primary key default gen_random_uuid(), secret text not null, name text unique, description text not null default ''); create view vault.decrypted_secrets as select id, secret as decrypted_secret, name from vault.secrets;
      create function vault.create_secret(new_secret text, new_name text default null, new_description text default '') returns uuid language sql as $$ insert into vault.secrets (secret, name, description) values (new_secret, new_name, new_description) returning id $$`);
    for (const m of fs.readdirSync(path.join(racine, "supabase/migrations")).sort()) fichier("supabase/migrations/" + m);
    await Promise.all([
      lancer("rest", process.env.POSTGREST, [], { PGRST_DB_URI: `postgres://bilan_porte:local@${hote}:${pg}/${BASE}`, PGRST_DB_SCHEMAS: "public", PGRST_DB_ANON_ROLE: "anon", PGRST_JWT_SECRET: SECRET, PGRST_SERVER_PORT: pRest + "", PGRST_SERVER_HOST: "127.0.0.1" }, /Schema cache loaded/i),
      lancer("fonctions", "deno", ["run", "--allow-env", "--allow-net", "--allow-read", "--config", "supabase/functions/assistant/deno.json", "tests/connexion-fonctions.ts"], { PORT: pFon + "", SUPABASE_URL: API, SUPABASE_SERVICE_ROLE_KEY: jeton("service_role"), ORIGINES_AUTORISEES: SITE, TESTEURS_CATALOGUE: (o.testeurs || []).join(","), GEMINI_API_KEY: "essai", REGROUPE_IMMO_API_KEY: "essai" }, /PRET/)
    ]);
    return { SITE, API, PUBLIQUE, courriers, sql, arreter, journal };
  } catch (e) { await arreter(); throw e; }
}
module.exports = { demarrer };

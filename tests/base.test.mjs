// La migration SQL, exécutée dans un vrai PostgreSQL embarqué (PGlite) avec le minimum de Supabase autour.
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";

const A = "00000000-0000-4000-8000-00000000000a", B = "00000000-0000-4000-8000-00000000000b"; let db;
before(async () => {
  db = new PGlite();
  await db.exec(`create role anon; create role authenticated; create role service_role bypassrls; create schema auth; create table auth.users (id uuid primary key);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$; grant usage on schema auth to authenticated, service_role; grant usage on schema public to anon, authenticated, service_role;
    alter default privileges in schema public grant all on tables to anon, authenticated; alter default privileges in schema public grant execute on functions to anon, authenticated;`);
  const d = new URL("../supabase/migrations/", import.meta.url); for (const f of readdirSync(d).sort()) await db.exec(readFileSync(new URL(f, d), "utf8"));
  await db.exec(`insert into auth.users values ('${A}'), ('${B}')`);
});
const vider = () => db.exec("reset role; delete from public.usages; delete from public.comptes");
const reserver = async (u, { mois = 3, premium = 60, jour = 15, global = 50, genre = "analyse" } = {}) => (await db.query("select public.reserver_usage($1,$2,$3,$4,$5,$6) r", [u, genre, mois, premium, jour, global])).rows[0].r;
const finir = (id, ok) => db.query("select public.terminer_usage($1,$2,'m',1,1)", [id, ok]);

test("quota du mois, échecs rendus, offres", async () => {
  await vider(); for (let i = 2; i >= 0; i--) { const r = await reserver(A); assert.equal(r.reste, i); await finir(r.id, true); }
  assert.deepEqual(await reserver(A), { refus: "mois", quota: 3 }); assert.ok((await reserver(B)).id, "chacun son quota");
  await db.exec(`update public.comptes set offre = 'premium' where user_id = '${A}'`); assert.equal((await reserver(A)).reste, 56);
  await vider(); for (let i = 0; i < 5; i++) await finir((await reserver(A)).id, false); assert.equal((await reserver(A)).reste, 2);
});
test("analyses en cours comptées, abandons oubliés, mois précédent ignoré", async () => {
  await vider(); for (let i = 0; i < 3; i++) await reserver(A); assert.equal((await reserver(A)).refus, "mois");
  await db.exec("update public.usages set cree_le = now() - interval '11 minutes'"); assert.ok((await reserver(A)).id);
  await db.exec("update public.usages set statut = 'ok', cree_le = now() - interval '32 days'"); assert.equal((await reserver(A)).reste, 2);
});
test("garde-fous du jour", async () => {
  await vider(); for (let i = 0; i < 2; i++) await finir((await reserver(A, { jour: 2 })).id, false); assert.equal((await reserver(A, { jour: 2 })).refus, "jour");
  assert.equal((await reserver(B, { global: 2 })).refus, "global"); assert.ok((await reserver(B, { global: 0, genre: "recherche" })).id);
});
test("depuis le navigateur : on lit ses lignes, on n'écrit rien", async () => {
  await vider(); await reserver(A); await reserver(B); await db.exec(`set role authenticated; set request.jwt.claim.sub = '${A}'`);
  assert.equal((await db.query("select * from public.usages")).rows.length, 1); assert.equal((await db.query("select * from public.comptes")).rows.length, 1);
  for (const q of ["update public.comptes set offre = 'pro'", `insert into public.usages (user_id, genre) values ('${A}', 'analyse')`, "delete from public.usages", `select public.reserver_usage('${A}','analyse',99,99,99,99)`, `select public.etat_usage('${B}',1,1)`]) await assert.rejects(db.query(q), /permission denied/, q);
  await db.exec("reset role; set role anon"); await assert.rejects(db.query("select * from public.usages"), /permission denied/); await db.exec("reset role");
});
test("le serveur a bien les droits, et la suppression du compte détache les usages", async () => {
  await vider(); await db.exec("set role service_role"); const r = await reserver(A); await finir(r.id, true); assert.equal((await db.query("select public.etat_usage($1,3,60) e", [A])).rows[0].e.reste, 2);
  await db.exec(`reset role; delete from auth.users where id = '${A}'`); assert.equal((await db.query("select * from public.comptes")).rows.length, 0); assert.equal((await db.query("select user_id from public.usages")).rows[0].user_id, null);
});

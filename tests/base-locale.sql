-- Imite ce que Supabase fournit déjà (rôles, auth.users, auth.uid) pour essayer les migrations sur un PostgreSQL local vide. Ne pas exécuter sur Supabase.
do $$ begin
  if not exists (select from pg_roles where rolname = 'anon') then create role anon; end if;
  if not exists (select from pg_roles where rolname = 'authenticated') then create role authenticated; end if;
  if not exists (select from pg_roles where rolname = 'service_role') then create role service_role bypassrls; end if;
end $$;
create schema auth;
create table auth.users (id uuid primary key, email text);
create function auth.uid() returns uuid language sql stable as $$ select (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')::uuid $$;
grant usage on schema auth, public to anon, authenticated, service_role;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;
insert into auth.users values ('00000000-0000-0000-0000-000000000001', 'a@exemple.fr'), ('00000000-0000-0000-0000-000000000002', 'b@exemple.fr');
-- Vault : même forme que sur Supabase, sans le chiffrement
create schema vault;
create table vault.secrets (id uuid primary key default gen_random_uuid(), secret text not null, name text unique, description text not null default '');
create view vault.decrypted_secrets as select id, secret as decrypted_secret, name from vault.secrets;
create function vault.create_secret(new_secret text, new_name text default null, new_description text default '') returns uuid language sql as $$ insert into vault.secrets (secret, name, description) values (new_secret, new_name, new_description) returning id $$;

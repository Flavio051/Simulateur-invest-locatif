-- Droits et versions de la table sauvegardes. Base vide : base-locale.sql, puis la migration, puis ce fichier (psql -v ON_ERROR_STOP=1)
begin;
create function pg_temp.refuse(q text) returns void language plpgsql as $$
begin
  begin execute q; exception when others then return; end;
  raise exception 'aurait dû être refusé : %', q;
end $$;
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000000001"}';
insert into public.sauvegardes (genre, id, contenu) values ('simulation', 'a1', '{"s":{"prix":1}}');
do $$ declare n int; begin
  assert (select version = 1 and not supprime and user_id = auth.uid() from public.sauvegardes), 'ligne créée';
  update public.sauvegardes set contenu = '{"s":{"prix":2}}' where id = 'a1' and version = 1;
  assert (select version from public.sauvegardes) = 2, 'version avancée';
  update public.sauvegardes set contenu = '{"s":{"prix":3}}' where id = 'a1' and version = 1; get diagnostics n = row_count;
  assert n = 0, 'version dépassée : rien écrit';
  update public.sauvegardes set contenu = null where id = 'a1' and version = 2;
  assert (select supprime from public.sauvegardes), 'suppression';
end $$;
select pg_temp.refuse($q$ insert into public.sauvegardes (user_id, genre, id, contenu) values ('00000000-0000-0000-0000-000000000002', 'simulation', 'x', '{}') $q$);
select pg_temp.refuse($q$ update public.sauvegardes set version = 50 $q$);
select pg_temp.refuse($q$ update public.sauvegardes set user_id = '00000000-0000-0000-0000-000000000002' $q$);
select pg_temp.refuse($q$ insert into public.sauvegardes (genre, id, contenu) values ('autre', 'x', '{}') $q$);
select pg_temp.refuse($q$ insert into public.sauvegardes (genre, id, contenu) values ('simulation', 'a b<', '{}') $q$);
select pg_temp.refuse($q$ insert into public.sauvegardes (genre, id, contenu) values ('simulation', 'gros', jsonb_build_object('s', repeat('x', 100001))) $q$);
select pg_temp.refuse($q$ insert into public.sauvegardes (genre, id, contenu) select 'simulation', 'n' || i, '{}' from generate_series(1, 901) i $q$);
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000000002"}';
do $$ declare n int; begin
  assert (select count(*) from public.sauvegardes) = 0, 'données des autres invisibles';
  update public.sauvegardes set contenu = '{}'; get diagnostics n = row_count; assert n = 0, 'données des autres non modifiables';
  delete from public.sauvegardes; get diagnostics n = row_count; assert n = 0, 'données des autres non effaçables';
end $$;
insert into public.sauvegardes (genre, id, contenu) values ('simulation', 'a1', '{"s":{"prix":9}}');
select public.supprimer_mon_compte();
set local role anon;
select pg_temp.refuse('select * from public.sauvegardes');
select pg_temp.refuse('select public.supprimer_mon_compte()');
reset role;
do $$ begin
  assert (select count(*) from auth.users) = 1, 'un seul compte supprimé';
  assert (select count(*) from public.sauvegardes where user_id = '00000000-0000-0000-0000-000000000002') = 0, 'ses données aussi';
  assert (select count(*) from public.sauvegardes) = 1, 'celles de l''autre restent';
end $$;
rollback;
\echo ok  sauvegardes : droits, versions, limites, suppression du compte

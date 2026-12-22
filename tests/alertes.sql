-- Alertes : droits, limites, réservation et journal. Base vide : base-locale.sql, puis toutes les migrations dans l'ordre, puis ce fichier (psql -v ON_ERROR_STOP=1)
begin;
create function pg_temp.refuse(q text) returns void language plpgsql as $$
begin
  begin execute q; exception when others then return; end;
  raise exception 'aurait dû être refusé : %', q;
end $$;
insert into public.projets (id, user_id, parcours) select ('10000000-0000-0000-0000-00000000000' || i)::uuid, '00000000-0000-0000-0000-000000000001', 'locatif' from generate_series(1, 4) i;
insert into public.projets (id, user_id) values ('20000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000002');
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000000001"}';
select pg_temp.refuse($q$ insert into public.alertes (projet_id) values ('10000000-0000-0000-0000-000000000001') $q$); -- gratuit : aucune alerte
reset role; insert into public.abonnements values ('00000000-0000-0000-0000-000000000001', 'premium', null), ('00000000-0000-0000-0000-000000000002', 'premium', null);
set local role authenticated;
insert into public.alertes (projet_id) select ('10000000-0000-0000-0000-00000000000' || i)::uuid from generate_series(1, 3) i;
select pg_temp.refuse($q$ insert into public.alertes (projet_id) values ('10000000-0000-0000-0000-000000000004') $q$), -- premium : trois
  pg_temp.refuse($q$ insert into public.alertes (projet_id) values ('20000000-0000-0000-0000-000000000001') $q$), pg_temp.refuse($q$ update public.alertes set prochaine_le = now() $q$), pg_temp.refuse($q$ update public.alertes set note_min = 10 $q$),
  pg_temp.refuse($q$ select 1 from public.veilles $q$), pg_temp.refuse($q$ select public.prendre_alerte() $q$), pg_temp.refuse($q$ insert into public.correspondances (alerte_id, user_id, ref, note) select id, user_id, 'x', 90 from public.alertes $q$);
update public.alertes set active = false where projet_id = '10000000-0000-0000-0000-000000000003';
insert into public.alertes (projet_id) values ('10000000-0000-0000-0000-000000000004');
select pg_temp.refuse($q$ update public.alertes set active = true $q$); -- reprise au-delà de la limite
set local role service_role;
do $$ declare a record; b record; n int; begin
  select * into a from public.prendre_alerte(); select * into b from public.prendre_alerte();
  assert a.id <> b.id and a.parcours = 'locatif', 'deux alertes différentes';
  select count(*) into n from public.prendre_alerte(); assert n = 1; select count(*) into n from public.prendre_alerte(); assert n = 0, 'toutes réservées, celle en pause ignorée';
  assert public.terminer_alerte(a.id, now(), '[{"ref":"r1","note":92},{"ref":"r2","note":85}]', null) = 2; assert public.terminer_alerte(a.id, now(), '[{"ref":"r1","note":92}]', null) = 0, 'pas deux fois le même bien';
  assert (select prochaine_le > now() + interval '20 hours' and probleme is null from public.alertes where id = a.id), 'prochain passage';
  perform public.terminer_alerte(b.id, now() + interval '1 minute', '[]', 'Il manque : budget'); assert (select probleme is not null and depuis_le = b.depuis_le from public.alertes where id = b.id), 'période à refaire';
  update public.alertes set prochaine_le = now(); update public.abonnements set fin = now() - interval '1 day';
  select count(*) into n from public.prendre_alerte(); assert n = 0, 'formule terminée : plus aucune recherche';
end $$;
set local role authenticated;
update public.correspondances set vu = true where ref = 'r1';
do $$ begin assert (select count(*) from public.correspondances where vu) = 1; end $$;
select pg_temp.refuse($q$ update public.correspondances set note = 1 $q$);
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000000002"}';
do $$ begin assert (select count(*) from public.alertes) + (select count(*) from public.correspondances) = 0, 'rien d''un autre compte'; end $$;
set local role anon;
select pg_temp.refuse('select 1 from public.alertes'), pg_temp.refuse('select 1 from public.correspondances');
reset role; delete from auth.users where id = '00000000-0000-0000-0000-000000000001';
do $$ begin assert (select count(*) from public.alertes) + (select count(*) from public.correspondances) = 0, 'compte supprimé : tout part'; end $$;
rollback;
select 'alertes : ok' as resultat;

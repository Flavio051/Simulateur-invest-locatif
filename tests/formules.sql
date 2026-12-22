-- Formules et limites. Base vide : base-locale.sql, puis toutes les migrations dans l'ordre, puis ce fichier (psql -v ON_ERROR_STOP=1)
begin;
create function pg_temp.refuse(q text) returns void language plpgsql as $$
begin
  begin execute q; exception when others then return; end;
  raise exception 'aurait dû être refusé : %', q;
end $$;
set local role service_role;
do $$ declare a uuid := '00000000-0000-0000-0000-000000000001'; begin
  assert (public.droits(a)).id = 'gratuit' and not (public.droits(a)).recherche, 'sans abonnement : gratuit';
  insert into public.abonnements values (a, 'pro', null); assert (public.droits(a)).id = 'pro', 'sans date de fin';
  update public.abonnements set formule = 'premium', fin = now() + interval '1 day'; assert (public.droits(a)).id = 'premium', 'en cours';
  update public.abonnements set fin = now() - interval '1 second'; assert (public.droits(a)).id = 'gratuit', 'terminé';
  update public.formules set messages_jour = 2 where id = 'gratuit';
  assert (public.reserver_echange(a, 60, 200) ->> 'ok')::boolean and (public.reserver_echange(a, 60, 200) ->> 'ok')::boolean, 'messages permis';
  assert public.reserver_echange(a, 60, 200) ->> 'motif' = 'quota', 'limite de la formule';
  update public.abonnements set fin = null; assert (public.reserver_echange(a, 60, 200) ->> 'ok')::boolean, 'abonnement : limite plus haute';
  assert public.reserver_echange(a, 3, 200) ->> 'motif' = 'quota', 'la limite du serveur reste';
end $$;
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000000002"}';
insert into public.sauvegardes (genre, id, contenu) select 'simulation', 's' || i, '{}' from generate_series(1, 3) i;
insert into public.sauvegardes (genre, id, contenu) values ('profil_emprunteur', 'p1', '{}');
select pg_temp.refuse($q$ insert into public.sauvegardes (genre, id, contenu) values ('simulation', 's4', '{}') $q$);
update public.sauvegardes set contenu = '{"a":1}' where id = 's1';
update public.sauvegardes set contenu = null where id = 's2';
insert into public.sauvegardes (genre, id, contenu) values ('simulation', 's4', '{}');
select pg_temp.refuse($q$ update public.sauvegardes set contenu = '{}' where id = 's2' $q$); -- une suppression annulée compte comme un ajout
do $$ declare j jsonb := public.mon_compte(); begin
  assert j ->> 'formule' = 'gratuit' and jsonb_array_length(j -> 'formules') = 3 and (j -> 'utilise' ->> 'simulations_max')::int = 3 and (j -> 'utilise' ->> 'messages_jour')::int = 0, j::text;
end $$;
select pg_temp.refuse($q$ select public.droits('00000000-0000-0000-0000-000000000001') $q$), pg_temp.refuse($q$ insert into public.abonnements values ('00000000-0000-0000-0000-000000000002', 'pro', null) $q$),
  pg_temp.refuse($q$ update public.formules set messages_jour = 999 $q$);
set local role anon;
select pg_temp.refuse('select public.mon_compte()'), pg_temp.refuse('select 1 from public.formules');
rollback;
select 'formules : ok' as resultat;

-- Droits, écriture groupée et quotas de l'assistant. Base vide : base-locale.sql, puis toutes les migrations dans l'ordre, puis ce fichier (psql -v ON_ERROR_STOP=1)
begin;
create function pg_temp.refuse(q text) returns void language plpgsql as $$
begin
  begin execute q; exception when others then return; end;
  raise exception 'aurait dû être refusé : %', q;
end $$;
insert into public.projets (id, user_id) values ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001');
insert into public.conversations (id, user_id, projet_id) values ('20000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001');

set local role service_role;
do $$ declare a uuid := '00000000-0000-0000-0000-000000000001'; b uuid := '00000000-0000-0000-0000-000000000002'; p uuid := '10000000-0000-0000-0000-000000000001'; c uuid := '20000000-0000-0000-0000-000000000001'; r record; begin
  assert public.enregistrer_echange(a, p, c, 'residence', '{"zones":{"valeur":"Reims"},"apport":{"valeur":1}}', '{}', 'Bonjour', 'Où ?', '["Reims"]', '[]'), 'échange enregistré'; select * into r from public.projets where id = p;
  assert r.parcours = 'residence' and r.criteres -> 'zones' ->> 'valeur' = 'Reims', 'critères posés';
  assert public.enregistrer_echange(a, p, null, null, '{}', '{apport}', null, null, null, null), 'modification sans message'; select * into r from public.projets where id = p;
  assert r.parcours = 'residence' and not r.criteres ? 'apport' and r.criteres ? 'zones', 'critère retiré, le reste gardé';
  assert (select count(*) from public.messages) = 2 and (select count(*) from public.criteres_historique) = 3, 'échange et historique';
  assert not public.enregistrer_echange(b, p, c, 'locatif', '{}', '{}', 'x', 'y', null, null) and not public.enregistrer_echange(b, p, null, 'locatif', '{}', '{}', null, null, null, null), 'projet d''un autre compte';
  assert (select count(*) from public.messages) = 2, 'rien écrit chez un autre';
  assert (public.reserver_echange(a, 2, 3) ->> 'ok')::boolean and (public.reserver_echange(a, 2, 3) ->> 'ok')::boolean, 'réservations';
  assert public.reserver_echange(a, 2, 3) ->> 'motif' = 'quota', 'limite du compte';
  assert (public.reserver_echange(b, 2, 3) ->> 'ok')::boolean and public.reserver_echange(b, 2, 3) ->> 'motif' = 'plafond', 'limite totale';
  update public.echanges_ia set cree_le = now() - interval '25 hours';
  assert (public.reserver_echange(a, 2, 3) ->> 'ok')::boolean, 'limite sur 24 heures';
end $$;

do $$ declare x text; begin foreach x in array array['patrimoine', 'secondaire', 'terrain', 'pro', 'vente', 'autre', 'locatif'] loop update public.projets set parcours = x; end loop; end $$;
select pg_temp.refuse($q$ update public.projets set parcours = 'inconnu' $q$);
insert into public.biens_suivis (projet_id, user_id, ref, statut) values ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'x', 'favori');
insert into public.biens_suivis (projet_id, user_id, ref, statut, loyer) values ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'x', 'ecarte', 700) on conflict (projet_id, source, ref) do update set statut = excluded.statut, loyer = excluded.loyer;
do $$ begin assert (select count(*) = 1 and min(statut) = 'ecarte' and min(loyer) = 700 from public.biens_suivis), 'un seul suivi par bien'; end $$;
select pg_temp.refuse($q$ update public.biens_suivis set statut = 'autre' $q$), pg_temp.refuse($q$ update public.biens_suivis set loyer = 0 $q$);

insert into public.analyses_biens (projet_id, user_id, ref, chiffres) values ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'x', '{"prix":100000}');
select pg_temp.refuse($q$ update public.analyses_biens set chiffres = '[]' $q$);

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000000001"}';
do $$ begin assert (select count(*) from public.projets) = 1 and (select count(*) from public.messages) = 2 and (select count(*) from public.biens_suivis) = 1 and (select count(*) from public.analyses_biens) = 1, 'je lis mes lignes'; end $$;
select pg_temp.refuse($q$ update public.projets set criteres = '{}' $q$), pg_temp.refuse($q$ delete from public.messages $q$), pg_temp.refuse($q$ update public.biens_suivis set commentaire = 'x' $q$), pg_temp.refuse($q$ delete from public.biens_suivis $q$), pg_temp.refuse($q$ update public.analyses_biens set ville = 'x' $q$), pg_temp.refuse($q$ delete from public.analyses_biens $q$),
  pg_temp.refuse($q$ insert into public.projets (user_id) values ('00000000-0000-0000-0000-000000000001') $q$), pg_temp.refuse($q$ delete from public.echanges_ia $q$),
  pg_temp.refuse($q$ select public.reserver_echange('00000000-0000-0000-0000-000000000001', 9, 9) $q$),
  pg_temp.refuse($q$ select public.enregistrer_echange('00000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', null, null, '{}', '{}', null, null, null, null) $q$);
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000000002"}';
do $$ begin assert (select count(*) from public.projets) + (select count(*) from public.messages) + (select count(*) from public.criteres_historique) + (select count(*) from public.biens_suivis) + (select count(*) from public.analyses_biens) = 0, 'rien d''un autre compte'; end $$;
set local role anon;
select pg_temp.refuse('select 1 from public.projets'), pg_temp.refuse('select 1 from public.messages'), pg_temp.refuse('select 1 from public.criteres_historique'), pg_temp.refuse('select 1 from public.echanges_ia'), pg_temp.refuse('select 1 from public.biens_suivis'), pg_temp.refuse('select 1 from public.analyses_biens');

reset role;
delete from auth.users where id = '00000000-0000-0000-0000-000000000001';
do $$ begin assert (select count(*) from public.projets) + (select count(*) from public.messages) + (select count(*) from public.criteres_historique) + (select count(*) from public.biens_suivis) + (select count(*) from public.analyses_biens) = 0, 'compte supprimé : tout part'; end $$;
rollback;
select 'assistant : ok' as resultat;

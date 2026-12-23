-- Clé d'IA personnelle et ménage. Base vide : base-locale.sql, puis toutes les migrations dans l'ordre, puis ce fichier (psql -v ON_ERROR_STOP=1)
begin;
create function pg_temp.refuse(q text) returns void language plpgsql as $$
begin
  begin execute q; exception when others then return; end;
  raise exception 'aurait dû être refusé : %', q;
end $$;
set local role service_role;
do $$ declare a uuid := '00000000-0000-0000-0000-000000000001'; r jsonb; begin
  assert not public.poser_cle_ia(a, 'openai', 'sk-refusee-0000'), 'formule gratuite : refusée';
  insert into public.abonnements values (a, 'pro', null);
  assert public.poser_cle_ia(a, 'openai', 'sk-premiere-1111') and public.poser_cle_ia(a, 'anthropic', 'sk-ant-seconde-2222'), 'posée puis remplacée';
  assert public.lire_cle_ia(a) = '{"fournisseur":"anthropic","cle":"sk-ant-seconde-2222"}', public.lire_cle_ia(a)::text;
  assert public.lire_cle_ia('00000000-0000-0000-0000-000000000002') is null, 'autre compte';
  update public.abonnements set fin = now() - interval '1 second'; assert public.lire_cle_ia(a) is null, 'formule terminée : ne sert plus';
  update public.abonnements set fin = null;
  -- Les demandes payées par la personne ne touchent ni sa formule ni le plafond du site
  for i in 1..3 loop r := public.reserver_perso(a, 'analyse'); perform public.reserver_perso(a, 'message'); assert (r ->> 'ok')::boolean; end loop;
  assert (public.reserver_analyse(a, 1) ->> 'ok')::boolean and (public.reserver_echange(a, 1, 1) ->> 'ok')::boolean, 'plafonds du site intacts';
  insert into public.echanges_ia (user_id, perso) select a, true from generate_series(1, 194);
  assert public.reserver_perso(a, 'message') ->> 'motif' = 'perso', 'limite de 200';
end $$;
select pg_temp.refuse('select * from public.cles_ia'), pg_temp.refuse('select public.menage()'), pg_temp.refuse($q$ select public.effacer_fournisseur('regroupe-immo') $q$);
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000000001"}';
do $$ declare j jsonb := public.mon_compte(); begin
  assert j -> 'cle' ->> 'fournisseur' = 'anthropic' and j -> 'cle' ->> 'fin' = '2222' and j::text not like '%seconde%', j::text;
  assert (j -> 'utilise' ->> 'messages_jour')::int = 1 and (j -> 'utilise' ->> 'analyses_mois')::int = 1, j::text;
end $$;
select pg_temp.refuse('select * from public.cles_ia'), pg_temp.refuse($q$ select public.lire_cle_ia('00000000-0000-0000-0000-000000000001') $q$),
  pg_temp.refuse($q$ select public.poser_cle_ia('00000000-0000-0000-0000-000000000001', 'openai', 'x') $q$), pg_temp.refuse('select * from vault.decrypted_secrets');
select public.supprimer_mon_compte();
reset role;
do $$ declare b uuid := '00000000-0000-0000-0000-000000000002'; p uuid; r jsonb; begin
  assert (select count(*) from vault.secrets) = 0, 'compte supprimé : clé effacée, comme celle remplacée';
  insert into public.echanges_ia (user_id, cree_le) values (b, now() - interval '13 months'), (b, now() - interval '11 months');
  insert into public.analyses_ia (user_id, cree_le) values (b, now() - interval '13 months');
  insert into public.veilles (lance_le) values (now() - interval '4 months'), (now());
  insert into public.projets (user_id) values (b) returning id into p;
  insert into public.conversations (id, user_id, projet_id) values (p, b, p); insert into public.messages (conversation_id, user_id, auteur, texte, cree_le) values (p, b, 'personne', 'ancien', now() - interval '3 years');
  insert into public.biens_suivis (projet_id, user_id, ref, statut) values (p, b, 'r1', 'favori'); insert into public.biens_suivis (projet_id, user_id, source, ref, statut) values (p, b, 'autre', 'r2', 'favori');
  r := public.menage(); assert r = '{"analyses_ia":1,"echanges_ia":1,"veilles":1,"correspondances":0}', r::text;
  assert (select count(*) from public.messages) = 1, 'les conversations restent';
  r := public.effacer_fournisseur('regroupe-immo'); assert (r ->> 'biens_suivis')::int = 1 and (select count(*) from public.biens_suivis) = 1, 'seulement ce fournisseur';
end $$;
rollback;
select 'cle et menage : ok' as resultat;

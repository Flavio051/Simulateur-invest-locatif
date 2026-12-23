-- Espace de travail : reprise des anciens messages, discussions, mémoire et cloisonnement.
-- Base vide : base-locale.sql, les migrations jusqu'à 20261223030000, espace-avant.sql, 20261223100000, puis ce fichier (psql -v ON_ERROR_STOP=1)
begin;
create function pg_temp.refuse(q text) returns void language plpgsql as $$
begin
  begin execute q; exception when others then return; end;
  raise exception 'aurait dû être refusé : %', q;
end $$;
do $$ begin
  assert (select count(*) from public.messages) = 12, 'aucun message perdu';
  assert (select count(*) = 1 and min(titre) = 'Message 1' and min(projet_id::text) = '11000000-0000-0000-0000-000000000001' from public.conversations), 'une discussion par projet qui avait des messages';
  assert (select count(distinct conversation_id) = 1 from public.messages) and (select criteres -> 'zones' ->> 'valeur' = 'Lyon' from public.projets where parcours = 'locatif'), 'rangement et projet intacts';
  assert (select min(projets_max) from public.formules) = 100, 'autant de projets que nécessaire';
end $$;

set local role service_role;
insert into public.conversations (id, user_id) values ('22000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001'), ('22000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000002');
do $$ declare a uuid := '00000000-0000-0000-0000-000000000001'; b uuid := '00000000-0000-0000-0000-000000000002'; p uuid := '11000000-0000-0000-0000-000000000001'; p2 uuid := '11000000-0000-0000-0000-000000000002';
  c uuid := '22000000-0000-0000-0000-000000000001'; n uuid; begin
  -- Discussion sans projet : ce qu'elle note reste chez elle
  assert public.enregistrer_echange(a, null, c, 'residence', '{"zones":{"valeur":"Nantes"},"budget_max":{"valeur":1}}', '{}', 'Bonjour 100% sûr', 'Oui', '[]', '[{"texte":"Peu de travaux","general":true},{"texte":"Décision sans projet","general":false}]'), 'échange libre';
  assert (select criteres ? 'zones' from public.conversations where id = c) and (select criteres -> 'zones' ->> 'valeur' = 'Lyon' from public.projets where id = p), 'aucun mélange';
  assert (select count(*) = 1 and bool_and(not confirme) and bool_and(projet_id is null) from public.souvenirs), 'préférence générale à confirmer ; pas de décision sans projet';
  -- Réponse arrivée après un changement de projet : refusée
  assert not public.enregistrer_echange(a, p, c, null, '{}', '{}', 'x', 'y', null, null), 'projet différent de celui de la discussion';
  -- Rangement : le projet garde ce qu'il a, et ne reçoit que ce qui manque
  assert public.ranger_conversation(a, c, p, 'residence', '{"zones":{"valeur":"Nantes"},"budget_max":{"valeur":1}}'), 'rattachée';
  assert (select parcours = 'locatif' and criteres -> 'zones' ->> 'valeur' = 'Lyon' and criteres ? 'budget_max' from public.projets where id = p), 'rien d''écrasé';
  assert (select projet_id = p and criteres = '{}' from public.conversations where id = c), 'discussion rangée';
  assert public.enregistrer_echange(a, p, c, null, '{}', '{}', 'Je retiens le T2', 'Noté', '[]', '[{"texte":"T2 retenu","general":false}]'), 'échange du projet';
  assert (select count(*) from public.souvenirs where projet_id = p and confirme) = 1, 'décision du projet';
  assert public.ranger_conversation(a, c, p2, null, null), 'déplacée';
  assert (select criteres = '{}' from public.projets where id = p2), 'déplacée sans rien verser';
  assert public.ranger_conversation(a, c, null, null, null), 'détachée';
  assert (select projet_id is null from public.conversations where id = c), 'plus de projet';
  -- Un autre compte ne peut ni ranger, ni lire, ni créer à partir de ce qui n'est pas à lui
  assert not public.ranger_conversation(b, c, null, null, null) and not public.ranger_conversation(b, '22000000-0000-0000-0000-000000000002', p, null, null), 'cloison du rangement';
  assert public.creer_projet(b, 'x', '', null, '{}', c) is null and (select count(*) from public.projets where user_id = b) = 0, 'cloison de la création';
  assert (select count(*) from public.chercher_conversations(a, '100% SÛR')) = 1 and (select count(*) from public.chercher_conversations(a, '%')) = 1 and (select count(*) from public.chercher_conversations(b, 'Bonjour')) = 0, 'recherche dans l''historique';
  n := public.creer_projet(a, 'Mon projet', '', 'locatif', '{"apport":{"valeur":5}}', c);
  assert (select nom = 'Mon projet' and criteres ? 'apport' from public.projets where id = n) and (select projet_id = n from public.conversations where id = c), 'projet créé depuis une discussion';
  -- Projet supprimé : la discussion et ses messages restent, la mémoire du projet part
  delete from public.projets where id = n;
  assert (select projet_id is null from public.conversations where id = c) and (select count(*) from public.messages where conversation_id = c) = 4, 'discussion gardée';
end $$;
-- La base refuse de lier les lignes de deux comptes, même au serveur
select pg_temp.refuse($q$ insert into public.conversations (user_id, projet_id) values ('00000000-0000-0000-0000-000000000002', '11000000-0000-0000-0000-000000000001') $q$),
  pg_temp.refuse($q$ insert into public.messages (conversation_id, user_id, auteur, texte) values ('22000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000002', 'personne', 'x') $q$),
  pg_temp.refuse($q$ insert into public.souvenirs (projet_id, user_id, texte, origine) values ('11000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000002', 'x', 'dit') $q$),
  pg_temp.refuse($q$ insert into public.recherches (projet_id, user_id, resume) values ('11000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000002', '{}') $q$);
insert into public.recherches (projet_id, user_id, resume) values ('11000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', '{}');
insert into public.projets_simulations (projet_id, user_id, simulation, nom) values ('11000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'abc', 'T2');
insert into public.comptes (user_id, prenom) values ('00000000-0000-0000-0000-000000000001', 'A');

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000000001"}';
do $$ declare t text; n integer; begin foreach t in array array['comptes', 'conversations', 'messages', 'souvenirs', 'recherches', 'projets_simulations'] loop
  execute format('select count(*) from public.%I', t) into n; assert n > 0, 'je lis mes lignes : ' || t;
  perform pg_temp.refuse(format('delete from public.%I', t)); perform pg_temp.refuse(format('update public.%I set user_id = user_id', t));
end loop; end $$;
select pg_temp.refuse($q$ select public.chercher_conversations('00000000-0000-0000-0000-000000000001', 'a') $q$), pg_temp.refuse($q$ select public.creer_projet('00000000-0000-0000-0000-000000000001', 'x', '', null, '{}', null) $q$), pg_temp.refuse($q$ select public.ranger_conversation('00000000-0000-0000-0000-000000000001', '22000000-0000-0000-0000-000000000001', null, null, null) $q$);
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000000002"}';
do $$ declare t text; n integer; begin foreach t in array array['comptes', 'messages', 'souvenirs', 'recherches', 'projets_simulations', 'projets'] loop
  execute format('select count(*) from public.%I', t) into n; assert n = 0, 'rien d''un autre compte : ' || t;
end loop; assert (select count(*) from public.conversations) = 1, 'seulement ma discussion'; end $$;
set local role anon;
select pg_temp.refuse('select 1 from public.conversations'), pg_temp.refuse('select 1 from public.souvenirs'), pg_temp.refuse('select 1 from public.comptes');
reset role;
delete from auth.users where id = '00000000-0000-0000-0000-000000000001';
do $$ begin assert (select count(*) from public.messages) + (select count(*) from public.souvenirs) + (select count(*) from public.recherches) + (select count(*) from public.projets_simulations) + (select count(*) from public.comptes) = 0 and (select count(*) from public.conversations) = 1, 'compte supprimé : tout part'; end $$;
rollback;
select 'espace de travail : ok' as resultat;

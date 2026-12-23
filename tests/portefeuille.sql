-- Portefeuille immobilier : relevés, alertes, fusion, cloisonnement et fin de contrat d'un fournisseur.
-- Base vide : base-locale.sql, toutes les migrations, puis ce fichier (psql -v ON_ERROR_STOP=1)
begin;
create function pg_temp.refuse(q text) returns void language plpgsql as $$
begin
  begin execute q; exception when others then return; end;
  raise exception 'aurait dû être refusé : %', q;
end $$;
set local role service_role;
insert into public.projets (id, user_id, parcours, criteres) values ('11000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'locatif', '{}');
insert into public.biens (id, user_id, projet_id, origine, nom, type, ville, surface, alertes) values
  ('33000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', '11000000-0000-0000-0000-000000000001', 'annonce', 'T3', 'appartement', 'Reims', 62, '{baisse,retrait}'),
  ('33000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000001', null, 'annonce', 'T3 bis', 'appartement', 'Reims', null, default),
  ('33000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-000000000001', null, 'manuel', 'Maison', 'maison', 'Reims', null, default),
  ('33000000-0000-0000-0000-000000000009', '00000000-0000-0000-0000-000000000002', null, 'manuel', 'Autre compte', 'maison', 'Reims', null, default);
insert into public.conversations (id, user_id, bien_id) values ('22000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', '33000000-0000-0000-0000-000000000002');
do $$ declare a uuid := '00000000-0000-0000-0000-000000000001'; b uuid := '00000000-0000-0000-0000-000000000002'; x uuid := '33000000-0000-0000-0000-000000000001'; y uuid := '33000000-0000-0000-0000-000000000002'; z uuid := '33000000-0000-0000-0000-000000000003'; n1 bigint; n2 bigint; n3 bigint; r jsonb;
  L jsonb := '[{"le":"2026-10-01T00:00:00Z","genre":"publication","source":"regroupe-immo","ref":"r1","certitude":"confirme","cle":"p","alerte":null},{"le":"2026-10-01T00:00:00Z","genre":"prix_initial","prix":200000,"source":"regroupe-immo","ref":"r1","certitude":"confirme","cle":"i","alerte":null},{"le":"2026-11-01T00:00:00Z","genre":"baisse","prix":190000,"prix_avant":200000,"source":"regroupe-immo","ref":"r1","certitude":"confirme","cle":"b","alerte":"baisse"},{"le":"2026-11-02T00:00:00Z","genre":"site","source":"regroupe-immo","ref":"r1","certitude":"confirme","cle":"s","alerte":"portail"}]'; begin
  insert into public.biens_annonces (bien_id, user_id, source, ref, confiance) values (x, a, 'regroupe-immo', 'r1', 'certain') returning id into n1;
  insert into public.biens_annonces (bien_id, user_id, source, ref, confiance) values (y, a, 'regroupe-immo', 'r2', 'certain') returning id into n2;
  insert into public.biens_annonces (bien_id, user_id, source, ref, confiance) values (z, a, 'regroupe-immo', 'r3', 'possible') returning id into n3;
  assert public.noter_releve(a, x, n1, L, true, '{"prix":190000,"etat":"en_vente","releve_le":"2026-11-02T00:00:00Z","active":true,"prix_annonce":190000}') = 4, 'quatre événements';
  assert public.noter_releve(a, x, n1, L, true, null) = 0, 'déjà connus : ignorés';
  assert (select count(*) from public.biens_alertes) = 1 and (select genre from public.biens_evenements e join public.biens_alertes s on s.evenement_id = e.id) = 'baisse', 'seulement les alertes voulues';
  assert (select prix = 190000 and etat = 'en_vente' from public.biens where id = x) and (select active and prix = 190000 from public.biens_annonces where id = n1), 'état à jour';
  assert public.noter_releve(b, x, n1, L, true, null) is null and public.noter_releve(a, x, n2, L, true, null) is null, 'ni un autre compte, ni l''annonce d''un autre bien';
  perform public.noter_releve(a, y, n2, '[{"le":"2026-10-20T00:00:00Z","genre":"publication","source":"regroupe-immo","ref":"r2","certitude":"confirme","cle":"p"},{"le":"2026-10-20T00:00:00Z","genre":"prix_initial","prix":195000,"source":"regroupe-immo","ref":"r2","certitude":"confirme","cle":"i"}]', false, '{"prix":195000,"etat":"en_vente"}');
  -- Fusion : une seule fiche, tout l'historique, une seule première publication, la discussion suit
  assert not public.fusionner_biens(b, x, y, 'probable', '{}') and not public.fusionner_biens(a, x, x, 'probable', '{}') and not public.fusionner_biens(a, x, '33000000-0000-0000-0000-000000000009', 'probable', '{}'), 'fusions refusées';
  assert public.fusionner_biens(a, x, y, 'probable', '{Même surface}'), 'fusion';
  assert (select count(*) = 6 and count(*) filter (where genre = 'publication') = 1 and count(*) filter (where genre = 'annonce') = 1 from public.biens_evenements where bien_id = x), 'historique réuni';
  assert (select count(*) from public.biens_annonces where bien_id = x) = 2 and not exists (select from public.biens where id = y) and (select bien_id = x from public.conversations), 'annonces et discussion suivent';
  -- Projet supprimé : le bien reste suivi
  delete from public.projets where id = '11000000-0000-0000-0000-000000000001';
  assert (select projet_id is null from public.biens where id = x), 'bien gardé sans projet';
  insert into public.biens_marche (bien_id, user_id, donnees) values (x, a, '{}');
  assert (select min(biens_max) = 3 and max(biens_max) = 100 from public.formules) and (public.droits(a)).biens_max > 0, 'limite par formule';
end $$;
-- Une ligne ne peut pas relier deux comptes, même écrite par le serveur
select pg_temp.refuse($q$ insert into public.biens_annonces (bien_id, user_id, source, ref, confiance) values ('33000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000002', 'x', 'y', 'certain') $q$),
  pg_temp.refuse($q$ insert into public.biens_annonces (bien_id, user_id, source, ref, confiance) values ('33000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-000000000001', 'regroupe-immo', 'r1', 'certain') $q$),
  pg_temp.refuse($q$ insert into public.conversations (user_id, bien_id) values ('00000000-0000-0000-0000-000000000002', '33000000-0000-0000-0000-000000000001') $q$),
  pg_temp.refuse($q$ update public.biens set alertes = '{vente}' $q$), pg_temp.refuse($q$ update public.biens set etat = 'vendu' $q$);
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000000001"}';
do $$ declare t text; n integer; begin foreach t in array array['biens', 'biens_annonces', 'biens_evenements', 'biens_alertes', 'biens_marche'] loop
  execute format('select count(*) from public.%I', t) into n; assert n > 0, 'je lis mes lignes : ' || t;
  perform pg_temp.refuse(format('delete from public.%I', t)); perform pg_temp.refuse(format('update public.%I set user_id = user_id', t));
end loop; end $$;
select pg_temp.refuse($q$ select public.noter_releve('00000000-0000-0000-0000-000000000001', '33000000-0000-0000-0000-000000000001', null, '[]', false, null) $q$), pg_temp.refuse($q$ select public.fusionner_biens('00000000-0000-0000-0000-000000000001', '33000000-0000-0000-0000-000000000001', '33000000-0000-0000-0000-000000000003', 'certain', '{}') $q$);
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000000002"}';
do $$ declare t text; n integer; begin foreach t in array array['biens_annonces', 'biens_evenements', 'biens_alertes', 'biens_marche'] loop
  execute format('select count(*) from public.%I', t) into n; assert n = 0, 'rien d''un autre compte : ' || t;
end loop; assert (select count(*) from public.biens) = 1, 'seulement mon bien'; end $$;
set local role anon;
select pg_temp.refuse('select 1 from public.biens'), pg_temp.refuse('select 1 from public.biens_evenements');
reset role;
-- Fin de contrat : tout ce qui vient du fournisseur part, la saisie de la personne reste
do $$ declare a uuid := '00000000-0000-0000-0000-000000000001'; z uuid := '33000000-0000-0000-0000-000000000003'; r jsonb; begin
  perform public.noter_releve(a, z, null, '[{"le":"2026-10-01T00:00:00Z","genre":"prix_initial","prix":300000,"source":"saisie","certitude":"saisi","cle":"i"}]', false, null);
  update public.biens set prix = 280000, etat = 'en_vente', photo = 'https://x' where id = z;
  r := public.effacer_fournisseur('regroupe-immo');
  assert (r ->> 'biens')::integer = 1 and (select count(*) from public.biens_annonces) = 0 and (select count(*) from public.biens_evenements) = 1, 'données du fournisseur effacées';
  assert (select prix = 300000 and etat = 'inconnu' and photo = '' from public.biens where id = z), 'la saisie reste';
end $$;
delete from auth.users where id = '00000000-0000-0000-0000-000000000001';
do $$ begin assert (select count(*) from public.biens) = 1 and (select count(*) from public.biens_evenements) = 0, 'compte supprimé : tout part'; end $$;
rollback;
select 'portefeuille : ok' as resultat;

-- Formules : une ligne par formule, une colonne par limite. Aucun paiement ici : un abonnement est une ligne de « abonnements », avec sa date de fin.
-- Un service de paiement n'aura qu'à écrire cette ligne et repousser « fin » à chaque échéance. Les prix ne sont pas dans la base.
alter table public.formules
  add column nom text, add column rang smallint, add column messages_jour integer, add column projets_max integer, add column favoris_max integer,
  add column simulations_max integer, add column alertes_max integer, add column recherche boolean;
update public.formules f set nom = v.nom, rang = v.rang, messages_jour = v.messages, projets_max = v.projets, favoris_max = v.favoris, simulations_max = v.simulations, alertes_max = v.alertes, recherche = v.recherche
from (values
  ('gratuit', 'Gratuit', 1, 10, 1, 0, 3, 0, false),
  ('premium', 'Premium', 2, 40, 5, 20, 200, 3, true),
  ('pro', 'Pro', 3, 100, 20, 50, 800, 10, true)
) v(id, nom, rang, messages, projets, favoris, simulations, alertes, recherche) where v.id = f.id;
alter table public.formules
  alter column nom set not null, alter column rang set not null, alter column messages_jour set not null, alter column projets_max set not null, alter column favoris_max set not null,
  alter column simulations_max set not null, alter column alertes_max set not null, alter column recherche set not null,
  add constraint formules_limites check (messages_jour >= 0 and projets_max >= 1 and favoris_max >= 0 and simulations_max >= 0 and alertes_max >= 0);

-- La formule qui s'applique maintenant : la seule règle, utilisée partout. Abonnement absent ou terminé : gratuit.
create function public.droits(p_user uuid) returns public.formules language sql stable security definer set search_path = '' as $$
  select f.* from public.formules f
  where f.id = coalesce((select a.formule from public.abonnements a where a.user_id = p_user and (a.fin is null or a.fin > now())), 'gratuit');
$$;
revoke execute on function public.droits(uuid) from public, anon, authenticated;
grant execute on function public.droits(uuid) to service_role;

-- Messages : la limite de la formule s'ajoute à celle du serveur (p_max_compte), la plus basse gagne
create or replace function public.reserver_echange(p_user uuid, p_max_compte integer, p_max_total integer) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_compte integer; v_total integer; v_id uuid;
begin
  perform pg_advisory_xact_lock(hashtext('reserver_echange'));
  select count(*) filter (where user_id = p_user), count(*) into v_compte, v_total from public.echanges_ia where cree_le > now() - interval '24 hours';
  if v_compte >= least(p_max_compte, (public.droits(p_user)).messages_jour) then return jsonb_build_object('ok', false, 'motif', 'quota'); end if;
  if v_total >= p_max_total then return jsonb_build_object('ok', false, 'motif', 'plafond'); end if;
  insert into public.echanges_ia (user_id) values (p_user) returning id into v_id;
  return jsonb_build_object('ok', true, 'id', v_id);
end $$;

-- Simulations en ligne : la limite ne joue qu'à l'ajout. Une formule terminée n'efface rien et laisse modifier, relire et supprimer.
create or replace function public.sauvegardes_version() returns trigger language plpgsql security definer set search_path = '' as $$
declare v_ajout boolean := new.contenu is not null and (tg_op = 'INSERT' or old.contenu is null);
begin
  if v_ajout then perform pg_advisory_xact_lock(hashtext('sauvegardes ' || new.user_id)); end if; -- deux appareils à la fois
  if v_ajout and new.genre = 'simulation'
    and (select count(*) from public.sauvegardes s where s.user_id = new.user_id and s.genre = 'simulation' and s.contenu is not null) >= (public.droits(new.user_id)).simulations_max then
    raise exception 'limite de la formule atteinte' using errcode = 'check_violation';
  end if;
  if tg_op = 'INSERT' then
    if (select count(*) from public.sauvegardes s where s.user_id = new.user_id) >= 900 then
      raise exception 'limite de sauvegardes atteinte' using errcode = 'check_violation';
    end if;
    new.version := 1;
  else
    new.version := old.version + 1;
  end if;
  new.modifie_le := now();
  return new;
end $$;

-- Pour l'écran « Mon compte » : ma formule, ce que j'ai utilisé, et les formules existantes
create function public.mon_compte() returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'formule', (public.droits(u.id)).id,
    'fin', (select a.fin from public.abonnements a where a.user_id = u.id and a.fin > now()),
    'formules', (select jsonb_agg(to_jsonb(f) order by f.rang) from public.formules f),
    'utilise', jsonb_build_object(
      'analyses_mois', (select count(*) from public.analyses_ia x where x.user_id = u.id and x.cree_le >= date_trunc('month', now()) and (x.statut = 'ok' or (x.statut = 'en_cours' and x.cree_le > now() - interval '10 minutes'))),
      'messages_jour', (select count(*) from public.echanges_ia x where x.user_id = u.id and x.cree_le > now() - interval '24 hours'),
      'projets_max', (select count(*) from public.projets x where x.user_id = u.id),
      'simulations_max', (select count(*) from public.sauvegardes x where x.user_id = u.id and x.genre = 'simulation' and x.contenu is not null)))
  from (select auth.uid() id) u where u.id is not null;
$$;
revoke execute on function public.mon_compte() from public, anon;
grant execute on function public.mon_compte() to authenticated;

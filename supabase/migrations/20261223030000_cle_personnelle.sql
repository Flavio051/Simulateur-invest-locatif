-- Formule Pro : utiliser sa propre clé d'IA (Claude ou OpenAI). La clé est chiffrée par Vault ; ici, seulement le fournisseur et ses 4 derniers caractères.
-- Aucun accès direct depuis le navigateur : tout passe par la fonction « cle-ia » et par mon_compte().
alter table public.formules add column cle_perso boolean not null default false;
update public.formules set cle_perso = true where id = 'pro';

create table public.cles_ia (
  user_id uuid primary key references auth.users on delete cascade,
  fournisseur text not null check (fournisseur in ('anthropic', 'openai')),
  fin text not null check (length(fin) = 4),
  secret_id uuid not null,
  cree_le timestamptz not null default now()
);
alter table public.cles_ia enable row level security;
revoke all on public.cles_ia from anon, authenticated, service_role;

-- Ligne effacée (retrait, remplacement ou suppression du compte) : la clé chiffrée part avec elle
create function public.cles_ia_effacer() returns trigger language plpgsql security definer set search_path = '' as $$
begin delete from vault.secrets where id = old.secret_id; return old; end $$;
create trigger cles_ia_effacer after delete on public.cles_ia for each row execute function public.cles_ia_effacer();

create function public.poser_cle_ia(p_user uuid, p_fournisseur text, p_cle text) returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if not (public.droits(p_user)).cle_perso then return false; end if;
  perform pg_advisory_xact_lock(hashtext('cle_ia ' || p_user));
  delete from public.cles_ia where user_id = p_user;
  insert into public.cles_ia (user_id, fournisseur, fin, secret_id) values (p_user, p_fournisseur, right(p_cle, 4), vault.create_secret(p_cle, 'cle_ia ' || p_user, ''));
  return true;
end $$;
create function public.retirer_cle_ia(p_user uuid) returns void language sql security definer set search_path = '' as $$
  delete from public.cles_ia where user_id = p_user;
$$;
-- La clé en clair, pour le serveur seulement. Formule terminée : la clé reste gardée mais ne sert plus.
create function public.lire_cle_ia(p_user uuid) returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('fournisseur', c.fournisseur, 'cle', s.decrypted_secret)
  from public.cles_ia c join vault.decrypted_secrets s on s.id = c.secret_id where c.user_id = p_user and (public.droits(p_user)).cle_perso;
$$;

-- Demandes payées par la personne : gardées à part, elles ne comptent ni dans sa formule ni dans le plafond du site
alter table public.analyses_ia add column perso boolean not null default false;
alter table public.echanges_ia add column perso boolean not null default false;

-- Seule limite : 200 demandes en 24 heures par compte, contre un appel en boucle qui viderait son crédit
create function public.reserver_perso(p_user uuid, p_genre text) returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_n integer;
begin
  perform pg_advisory_xact_lock(hashtext('perso ' || p_user));
  select (select count(*) from public.analyses_ia where user_id = p_user and perso and cree_le > now() - interval '24 hours')
       + (select count(*) from public.echanges_ia where user_id = p_user and perso and cree_le > now() - interval '24 hours') into v_n;
  if v_n >= 200 then return jsonb_build_object('ok', false, 'motif', 'perso'); end if;
  if p_genre = 'analyse' then insert into public.analyses_ia (user_id, perso) values (p_user, true) returning id into v_id;
  else insert into public.echanges_ia (user_id, perso) values (p_user, true) returning id into v_id; end if;
  return jsonb_build_object('ok', true, 'id', v_id);
end $$;

create or replace function public.reserver_echange(p_user uuid, p_max_compte integer, p_max_total integer) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_compte integer; v_total integer; v_id uuid;
begin
  perform pg_advisory_xact_lock(hashtext('reserver_echange'));
  select count(*) filter (where user_id = p_user), count(*) into v_compte, v_total from public.echanges_ia where not perso and cree_le > now() - interval '24 hours';
  if v_compte >= least(p_max_compte, (public.droits(p_user)).messages_jour) then return jsonb_build_object('ok', false, 'motif', 'quota'); end if;
  if v_total >= p_max_total then return jsonb_build_object('ok', false, 'motif', 'plafond'); end if;
  insert into public.echanges_ia (user_id) values (p_user) returning id into v_id;
  return jsonb_build_object('ok', true, 'id', v_id);
end $$;

create or replace function public.reserver_analyse(p_user uuid, p_plafond_jour integer) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_max integer; v_mois integer; v_jour integer; v_echecs integer; v_id uuid;
begin
  perform pg_advisory_xact_lock(hashtext('reserver_analyse'));
  v_max := (public.droits(p_user)).analyses_mois;
  -- Quota du mois : une analyse échouée ou interrompue (« en cours » depuis plus de 10 minutes) n'est pas décomptée
  select count(*) into v_mois from public.analyses_ia x
    where x.user_id = p_user and not x.perso and x.cree_le >= date_trunc('month', now()) and (x.statut = 'ok' or (x.statut = 'en_cours' and x.cree_le > now() - interval '10 minutes'));
  -- Mais elle a pu être facturée : elle compte dans le plafond du jour, et un compte s'arrête après 5 en 24 heures
  select count(*) into v_jour from public.analyses_ia x where not x.perso and x.cree_le >= date_trunc('day', now());
  select count(*) into v_echecs from public.analyses_ia x
    where x.user_id = p_user and not x.perso and x.cree_le > now() - interval '24 hours' and (x.statut = 'echec' or (x.statut = 'en_cours' and x.cree_le <= now() - interval '10 minutes'));
  if v_mois >= v_max then return jsonb_build_object('ok', false, 'motif', 'quota'); end if;
  if v_echecs >= 5 then return jsonb_build_object('ok', false, 'motif', 'essais'); end if;
  if v_jour >= p_plafond_jour then return jsonb_build_object('ok', false, 'motif', 'plafond'); end if;
  insert into public.analyses_ia (user_id) values (p_user) returning id into v_id;
  return jsonb_build_object('ok', true, 'id', v_id, 'reste', v_max - v_mois - 1);
end $$;

create or replace function public.mon_compte() returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'formule', (public.droits(u.id)).id,
    'fin', (select a.fin from public.abonnements a where a.user_id = u.id and a.fin > now()),
    'formules', (select jsonb_agg(to_jsonb(f) order by f.rang) from public.formules f),
    'cle', (select jsonb_build_object('fournisseur', c.fournisseur, 'fin', c.fin, 'cree_le', c.cree_le) from public.cles_ia c where c.user_id = u.id),
    'utilise', jsonb_build_object(
      'analyses_mois', (select count(*) from public.analyses_ia x where x.user_id = u.id and not x.perso and x.cree_le >= date_trunc('month', now()) and (x.statut = 'ok' or (x.statut = 'en_cours' and x.cree_le > now() - interval '10 minutes'))),
      'messages_jour', (select count(*) from public.echanges_ia x where x.user_id = u.id and not x.perso and x.cree_le > now() - interval '24 hours'),
      'projets_max', (select count(*) from public.projets x where x.user_id = u.id),
      'simulations_max', (select count(*) from public.sauvegardes x where x.user_id = u.id and x.genre = 'simulation' and x.contenu is not null)))
  from (select auth.uid() id) u where u.id is not null;
$$;

revoke execute on function public.cles_ia_effacer(), public.poser_cle_ia(uuid, text, text), public.retirer_cle_ia(uuid), public.lire_cle_ia(uuid), public.reserver_perso(uuid, text) from public, anon, authenticated;
grant execute on function public.poser_cle_ia(uuid, text, text), public.retirer_cle_ia(uuid), public.lire_cle_ia(uuid), public.reserver_perso(uuid, text) to service_role;

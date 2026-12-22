-- Comptes et compteurs d'usage. Aucune annonce, photo ou simulation n'est enregistrée ici.
create table public.comptes (
  user_id uuid primary key references auth.users (id) on delete cascade,
  offre text not null default 'gratuit' check (offre in ('gratuit', 'premium', 'pro')),
  cree_le timestamptz not null default now()
);
create table public.usages (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users (id) on delete set null, -- la ligne anonyme reste, pour le suivi des coûts
  genre text not null check (genre in ('analyse', 'recherche')),
  statut text not null default 'en_cours' check (statut in ('en_cours', 'ok', 'echec')),
  modele text not null default '',
  jetons_entree integer not null default 0,
  jetons_sortie integer not null default 0,
  cree_le timestamptz not null default now()
);
create index usages_user on public.usages (user_id, genre, cree_le desc);
create index usages_jour on public.usages (genre, cree_le desc);

-- Chacun lit son compte et ses usages. Personne n'écrit depuis le navigateur, sinon on pourrait changer d'offre soi-même.
alter table public.comptes enable row level security;
alter table public.usages enable row level security;
revoke all on public.comptes, public.usages from anon, authenticated;
grant select on public.comptes, public.usages to authenticated;
grant all on public.comptes, public.usages to service_role;
create policy "lire son compte" on public.comptes for select to authenticated using ((select auth.uid()) = user_id);
create policy "lire ses usages" on public.usages for select to authenticated using ((select auth.uid()) = user_id);

-- Analyses du mois déjà comptées : réussies, ou en cours depuis moins de dix minutes
create function public.usage_du_mois(p_user uuid) returns integer language sql stable set search_path = '' as $$
  select count(*)::int from public.usages u
  where u.user_id = p_user and u.genre = 'analyse'
    and u.cree_le >= date_trunc('month', now() at time zone 'Europe/Paris') at time zone 'Europe/Paris'
    and (u.statut = 'ok' or (u.statut = 'en_cours' and u.cree_le > now() - interval '10 minutes'));
$$;
create function public.quota_du_compte(p_user uuid, p_mois integer, p_mois_premium integer) returns integer language sql stable set search_path = '' as $$
  select case when exists (select 1 from public.comptes c where c.user_id = p_user and c.offre <> 'gratuit') then p_mois_premium else p_mois end;
$$;

-- Vérifie les limites et réserve une place, en une seule opération : deux clics simultanés ne passent pas tous les deux
create function public.reserver_usage(p_user uuid, p_genre text, p_mois integer, p_mois_premium integer, p_essais_jour integer, p_global_jour integer)
returns jsonb language plpgsql set search_path = '' as $$
declare v_id uuid; v_quota integer; v_pris integer;
begin
  perform pg_advisory_xact_lock(hashtextextended('usage:' || p_genre, 0));
  if (select count(*) from public.usages u where u.user_id = p_user and u.genre = p_genre and u.cree_le > now() - interval '24 hours') >= p_essais_jour then
    return jsonb_build_object('refus', 'jour');
  end if;
  if p_genre = 'analyse' then
    v_quota := public.quota_du_compte(p_user, p_mois, p_mois_premium);
    v_pris := public.usage_du_mois(p_user);
    if v_pris >= v_quota then return jsonb_build_object('refus', 'mois', 'quota', v_quota); end if;
    if (select count(*) from public.usages u where u.genre = 'analyse' and u.cree_le > now() - interval '24 hours') >= p_global_jour then
      return jsonb_build_object('refus', 'global');
    end if;
  end if;
  insert into public.comptes (user_id) values (p_user) on conflict do nothing;
  insert into public.usages (user_id, genre) values (p_user, p_genre) returning id into v_id;
  return jsonb_build_object('id', v_id, 'quota', v_quota, 'reste', v_quota - v_pris - 1);
end $$;

create function public.terminer_usage(p_id uuid, p_ok boolean, p_modele text, p_entree integer, p_sortie integer) returns void language sql set search_path = '' as $$
  update public.usages set statut = case when p_ok then 'ok' else 'echec' end, modele = left(p_modele, 80), jetons_entree = p_entree, jetons_sortie = p_sortie where id = p_id and statut = 'en_cours';
$$;
create function public.etat_usage(p_user uuid, p_mois integer, p_mois_premium integer) returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object('quota', q, 'reste', greatest(0, q - public.usage_du_mois(p_user))) from (select public.quota_du_compte(p_user, p_mois, p_mois_premium) as q) t;
$$;

-- Réservé au serveur
revoke execute on function public.usage_du_mois(uuid), public.quota_du_compte(uuid, integer, integer), public.reserver_usage(uuid, text, integer, integer, integer, integer),
  public.terminer_usage(uuid, boolean, text, integer, integer), public.etat_usage(uuid, integer, integer) from public, anon, authenticated;
grant execute on function public.usage_du_mois(uuid), public.quota_du_compte(uuid, integer, integer), public.reserver_usage(uuid, text, integer, integer, integer, integer),
  public.terminer_usage(uuid, boolean, text, integer, integer), public.etat_usage(uuid, integer, integer) to service_role;

-- Import d'annonce avec l'IA : formules, abonnements et décompte des analyses.
-- Aucun contenu d'annonce ni chiffre de simulation n'est enregistré ici : seulement qui, quand, et combien de jetons.

create table public.formules (
  id text primary key,
  analyses_mois integer not null check (analyses_mois >= 0)
);
insert into public.formules values ('gratuit', 3), ('premium', 60), ('pro', 300);

create table public.abonnements (
  user_id uuid primary key references auth.users on delete cascade,
  formule text not null references public.formules default 'gratuit',
  fin timestamptz
);

create table public.analyses_ia (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade,
  cree_le timestamptz not null default now(),
  statut text not null default 'en_cours' check (statut in ('en_cours', 'ok', 'echec')),
  modele text,
  jetons_entree integer,
  jetons_sortie integer
);
create index analyses_ia_user_date on public.analyses_ia (user_id, cree_le);
create index analyses_ia_date on public.analyses_ia (cree_le);

alter table public.formules enable row level security;
alter table public.abonnements enable row level security;
alter table public.analyses_ia enable row level security;
create policy "formules visibles" on public.formules for select to authenticated using (true);
create policy "mon abonnement" on public.abonnements for select to authenticated using (user_id = (select auth.uid()));
create policy "mes analyses" on public.analyses_ia for select to authenticated using (user_id = (select auth.uid()));
revoke all on public.formules, public.abonnements, public.analyses_ia from anon, authenticated;
grant select on public.formules, public.abonnements, public.analyses_ia to authenticated;
grant all on public.formules, public.abonnements, public.analyses_ia to service_role;

-- Réserve une analyse avant l'appel au modèle : deux demandes simultanées ne peuvent pas dépasser le quota.
create function public.reserver_analyse(p_user uuid, p_plafond_jour integer) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_max integer; v_mois integer; v_jour integer; v_echecs integer; v_id uuid;
begin
  perform pg_advisory_xact_lock(hashtext('reserver_analyse'));
  select f.analyses_mois into v_max from public.formules f
    where f.id = coalesce((select a.formule from public.abonnements a where a.user_id = p_user and (a.fin is null or a.fin > now())), 'gratuit');
  -- Quota du mois : une analyse échouée ou interrompue (« en cours » depuis plus de 10 minutes) n'est pas décomptée
  select count(*) into v_mois from public.analyses_ia x
    where x.user_id = p_user and x.cree_le >= date_trunc('month', now()) and (x.statut = 'ok' or (x.statut = 'en_cours' and x.cree_le > now() - interval '10 minutes'));
  -- Mais elle a pu être facturée : elle compte dans le plafond du jour, et un compte s'arrête après 5 en 24 heures
  select count(*) into v_jour from public.analyses_ia x where x.cree_le >= date_trunc('day', now());
  select count(*) into v_echecs from public.analyses_ia x
    where x.user_id = p_user and x.cree_le > now() - interval '24 hours' and (x.statut = 'echec' or (x.statut = 'en_cours' and x.cree_le <= now() - interval '10 minutes'));
  if v_mois >= v_max then return jsonb_build_object('ok', false, 'motif', 'quota'); end if;
  if v_echecs >= 5 then return jsonb_build_object('ok', false, 'motif', 'essais'); end if;
  if v_jour >= p_plafond_jour then return jsonb_build_object('ok', false, 'motif', 'plafond'); end if;
  insert into public.analyses_ia (user_id) values (p_user) returning id into v_id;
  return jsonb_build_object('ok', true, 'id', v_id, 'reste', v_max - v_mois - 1);
end $$;

create function public.terminer_analyse(p_id uuid, p_statut text, p_modele text, p_entree integer, p_sortie integer) returns void
language sql security definer set search_path = '' as $$
  update public.analyses_ia set statut = p_statut, modele = p_modele, jetons_entree = p_entree, jetons_sortie = p_sortie where id = p_id and statut = 'en_cours';
$$;

revoke execute on function public.reserver_analyse(uuid, integer), public.terminer_analyse(uuid, text, text, integer, integer) from public, anon, authenticated;
grant execute on function public.reserver_analyse(uuid, integer), public.terminer_analyse(uuid, text, text, integer, integer) to service_role;

-- Alertes : prévenir quand un nouveau bien correspond à un projet. L'annonce n'est pas copiée : seulement sa référence et sa note.
-- Rien ne tourne tout seul après cette migration : la fonction « veille » reste éteinte tant que VEILLE_ACTIVE n'est pas « oui ».

create table public.alertes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  projet_id uuid not null unique references public.projets on delete cascade,
  active boolean not null default true,
  note_min smallint not null default 80 check (note_min between 50 and 100),
  frequence text not null default 'jour' check (frequence in ('jour', 'semaine')),
  depuis_le timestamptz not null default now(), -- biens mis en vente depuis ce moment
  prochaine_le timestamptz not null default now(),
  derniere_le timestamptz,
  probleme text, -- pourquoi la dernière recherche n'a pas pu se faire, si la personne peut y remédier
  cree_le timestamptz not null default now()
);
create index alertes_user on public.alertes (user_id);
create index alertes_prochaine on public.alertes (prochaine_le) where active;

create table public.correspondances (
  id bigint generated always as identity primary key,
  alerte_id uuid not null references public.alertes on delete cascade,
  user_id uuid not null references auth.users on delete cascade,
  source text not null default 'regroupe-immo' check (length(source) <= 40),
  ref text not null check (length(ref) between 1 and 64),
  note smallint not null check (note between 0 and 100),
  vu boolean not null default false,
  trouve_le timestamptz not null default now(),
  unique (alerte_id, source, ref)
);
create index correspondances_user on public.correspondances (user_id);

-- Journal des passages, sans contenu : sert au plafond d'annonces lues en 24 heures
create table public.veilles (
  id bigint generated always as identity primary key,
  lance_le timestamptz not null default now(),
  alertes integer not null default 0,
  annonces_lues integer not null default 0,
  trouvees integer not null default 0,
  erreurs integer not null default 0
);

alter table public.alertes enable row level security;
alter table public.correspondances enable row level security;
alter table public.veilles enable row level security;
create policy "mes alertes : lire" on public.alertes for select to authenticated using (user_id = (select auth.uid()));
create policy "mes alertes : ajouter" on public.alertes for insert to authenticated
  with check (user_id = (select auth.uid()) and exists (select 1 from public.projets p where p.id = projet_id and p.user_id = (select auth.uid())));
create policy "mes alertes : modifier" on public.alertes for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "mes alertes : supprimer" on public.alertes for delete to authenticated using (user_id = (select auth.uid()));
create policy "mes correspondances : lire" on public.correspondances for select to authenticated using (user_id = (select auth.uid()));
create policy "mes correspondances : modifier" on public.correspondances for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
revoke all on public.alertes, public.correspondances, public.veilles from anon, authenticated;
grant select, delete, insert (projet_id, note_min, frequence), update (active, note_min, frequence) on public.alertes to authenticated;
grant select, update (vu) on public.correspondances to authenticated;
grant all on public.alertes, public.correspondances, public.veilles to service_role;

-- Limite de la formule, à l'ajout et à la remise en marche. Une alerte rallumée ne rattrape pas ce qu'elle a manqué.
create function public.alertes_limite() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.active and (tg_op = 'INSERT' or not old.active) then
    perform pg_advisory_xact_lock(hashtext('alertes ' || new.user_id));
    if (select count(*) from public.alertes a where a.user_id = new.user_id and a.active) >= (public.droits(new.user_id)).alertes_max then
      raise exception 'limite de la formule atteinte' using errcode = 'check_violation';
    end if;
    new.depuis_le := now(); new.prochaine_le := now(); new.probleme := null;
  end if;
  return new;
end $$;
create trigger alertes_limite before insert or update of active on public.alertes for each row execute function public.alertes_limite();

-- Donne la prochaine alerte à traiter et la réserve une heure : deux passages simultanés ne la font pas deux fois.
-- Formule terminée : seules les alertes qu'elle permet encore tournent, les plus anciennes d'abord.
create function public.prendre_alerte() returns table (id uuid, user_id uuid, projet_id uuid, note_min smallint, depuis_le timestamptz, parcours text, criteres jsonb)
language plpgsql security definer set search_path = '' as $$
begin
  return query
  update public.alertes a set prochaine_le = now() + interval '1 hour' from public.projets p
  where p.id = a.projet_id and a.id = (
    select x.id from public.alertes x where x.active and x.prochaine_le <= now()
      and (select count(*) from public.alertes y where y.user_id = x.user_id and y.active and (y.cree_le, y.id) < (x.cree_le, x.id)) < (public.droits(x.user_id)).alertes_max
    order by x.prochaine_le limit 1 for update skip locked)
  returning a.id, a.user_id, a.projet_id, a.note_min, a.depuis_le, p.parcours, p.criteres;
end $$;

-- p_probleme vide : recherche faite, les biens sont gardés. Sinon la période reste à refaire une fois le projet corrigé.
create function public.terminer_alerte(p_id uuid, p_debut timestamptz, p_biens jsonb, p_probleme text) returns integer
language plpgsql security definer set search_path = '' as $$
declare n integer;
begin
  insert into public.correspondances (alerte_id, user_id, ref, note)
    select a.id, a.user_id, b ->> 'ref', (b ->> 'note')::smallint from public.alertes a, jsonb_array_elements(p_biens) b where a.id = p_id
    on conflict (alerte_id, source, ref) do nothing;
  get diagnostics n = row_count;
  update public.alertes set probleme = p_probleme, derniere_le = p_debut, depuis_le = case when p_probleme is null then p_debut else depuis_le end,
    prochaine_le = p_debut + case frequence when 'jour' then interval '23 hours' else interval '6 days 23 hours' end where id = p_id;
  return n;
end $$;

revoke execute on function public.alertes_limite(), public.prendre_alerte(), public.terminer_alerte(uuid, timestamptz, jsonb, text) from public, anon, authenticated;
grant execute on function public.prendre_alerte(), public.terminer_alerte(uuid, timestamptz, jsonb, text) to service_role;

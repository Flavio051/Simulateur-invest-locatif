-- Analyses récentes d'un projet : la référence du bien et les chiffres calculés par le simulateur. Ni texte ni photo de l'annonce.
-- Les écritures passent par la fonction « trouver-biens », qui garde les plus récentes. Un compte peut seulement lire ses propres lignes.

create table public.analyses_biens (
  id bigint generated always as identity primary key,
  projet_id uuid not null references public.projets on delete cascade,
  user_id uuid not null references auth.users on delete cascade,
  source text not null default 'regroupe-immo' check (length(source) <= 40),
  ref text not null check (length(ref) between 1 and 64),
  type text not null default '' check (length(type) <= 40),
  ville text not null default '' check (length(ville) <= 80),
  chiffres jsonb not null check (jsonb_typeof(chiffres) = 'object' and length(chiffres::text) <= 2000),
  modifie_le timestamptz not null default now(),
  unique (projet_id, source, ref)
);
create index analyses_biens_user on public.analyses_biens (user_id);

alter table public.analyses_biens enable row level security;
create policy "mes analyses" on public.analyses_biens for select to authenticated using (user_id = (select auth.uid()));
revoke all on public.analyses_biens from anon, authenticated;
grant select on public.analyses_biens to authenticated;
grant all on public.analyses_biens to service_role;

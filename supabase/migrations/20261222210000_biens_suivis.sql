-- Biens gardés ou écartés par projet. L'annonce n'est pas copiée : seulement sa référence chez le fournisseur, et ce que la personne en dit.
-- Les écritures passent par la fonction « trouver-biens ». Un compte peut seulement lire ses propres lignes.

create table public.biens_suivis (
  id bigint generated always as identity primary key,
  projet_id uuid not null references public.projets on delete cascade,
  user_id uuid not null references auth.users on delete cascade,
  source text not null default 'regroupe-immo' check (length(source) <= 40),
  ref text not null check (length(ref) between 1 and 64),
  statut text not null check (statut in ('favori', 'ecarte')),
  commentaire text not null default '' check (length(commentaire) <= 1000),
  loyer integer check (loyer between 1 and 100000), -- loyer mensuel hors charges estimé par la personne
  cree_le timestamptz not null default now(),
  modifie_le timestamptz not null default now(),
  unique (projet_id, source, ref)
);
create index biens_suivis_user on public.biens_suivis (user_id);

alter table public.biens_suivis enable row level security;
create policy "mes biens suivis" on public.biens_suivis for select to authenticated using (user_id = (select auth.uid()));
revoke all on public.biens_suivis from anon, authenticated;
grant select on public.biens_suivis to authenticated;
grant all on public.biens_suivis to service_role;

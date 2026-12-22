-- Sauvegarde en ligne : une ligne par objet du simulateur, dans le même format que le navigateur.
-- « genre » permettra d'ajouter d'autres objets (favoris, projets…) sans changer la synchronisation.
create table public.sauvegardes (
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  genre text not null check (genre in ('simulation', 'profil_emprunteur')),
  id text not null check (id ~ '^[A-Za-z0-9_-]{1,40}$'),
  contenu jsonb check (octet_length(contenu::text) <= 100000),
  -- Un objet supprimé ne garde que son identifiant, pour que les autres appareils le retirent aussi
  supprime boolean generated always as (contenu is null) stored,
  version integer not null default 1,
  modifie_le timestamptz not null default now(),
  primary key (user_id, genre, id)
);

alter table public.sauvegardes enable row level security;
create policy "mes sauvegardes : lire" on public.sauvegardes for select to authenticated using (user_id = (select auth.uid()));
create policy "mes sauvegardes : ajouter" on public.sauvegardes for insert to authenticated with check (user_id = (select auth.uid()));
create policy "mes sauvegardes : modifier" on public.sauvegardes for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "mes sauvegardes : effacer" on public.sauvegardes for delete to authenticated using (user_id = (select auth.uid()));
revoke all on public.sauvegardes from anon, authenticated;
grant select, delete, insert (genre, id, contenu), update (contenu) on public.sauvegardes to authenticated;
grant all on public.sauvegardes to service_role;

-- La version avance ici, jamais dans le navigateur : un appareil en retard ne peut pas écraser un changement plus récent.
create function public.sauvegardes_version() returns trigger language plpgsql set search_path = '' as $$
begin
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
create trigger sauvegardes_version before insert or update on public.sauvegardes for each row execute function public.sauvegardes_version();
revoke execute on function public.sauvegardes_version() from public, anon, authenticated;

-- Supprime le compte de la personne connectée, et avec lui tout ce qui lui est rattaché.
create function public.supprimer_mon_compte() returns void language sql security definer set search_path = '' as $$
  delete from auth.users where id = (select auth.uid());
$$;
revoke execute on function public.supprimer_mon_compte() from public, anon;
grant execute on function public.supprimer_mon_compte() to authenticated;

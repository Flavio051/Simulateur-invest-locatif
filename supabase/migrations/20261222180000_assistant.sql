-- Assistant immobilier : projets, échanges et historique des critères. Ne modifie aucune table existante.
-- Les écritures passent par la fonction « assistant », après contrôle. Un compte peut seulement lire ses propres lignes.

create table public.projets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade,
  parcours text check (parcours in ('locatif', 'residence', 'autre')),
  criteres jsonb not null default '{}'::jsonb check (jsonb_typeof(criteres) = 'object'),
  cree_le timestamptz not null default now(),
  modifie_le timestamptz not null default now()
);
create index projets_user on public.projets (user_id, modifie_le desc);

create table public.messages (
  id bigint generated always as identity primary key,
  projet_id uuid not null references public.projets on delete cascade,
  user_id uuid not null references auth.users on delete cascade,
  auteur text not null check (auteur in ('personne', 'assistant')),
  texte text not null check (length(texte) between 1 and 6000),
  choix jsonb not null default '[]'::jsonb,
  cree_le timestamptz not null default now()
);
create index messages_projet on public.messages (projet_id, id);
create index messages_user on public.messages (user_id);

-- Un critère retiré a une valeur vide (null)
create table public.criteres_historique (
  id bigint generated always as identity primary key,
  projet_id uuid not null references public.projets on delete cascade,
  user_id uuid not null references auth.users on delete cascade,
  champ text not null,
  critere jsonb,
  cree_le timestamptz not null default now()
);
create index criteres_historique_projet on public.criteres_historique (projet_id, id);
create index criteres_historique_user on public.criteres_historique (user_id);

-- Décompte des appels à l'IA, sans contenu. Séparé des messages : effacer ses échanges ne remet pas le quota à zéro.
create table public.echanges_ia (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade,
  cree_le timestamptz not null default now(),
  statut text not null default 'en_cours' check (statut in ('en_cours', 'ok', 'echec')),
  modele text,
  jetons_entree integer,
  jetons_sortie integer
);
create index echanges_ia_user on public.echanges_ia (user_id, cree_le);
create index echanges_ia_date on public.echanges_ia (cree_le);

alter table public.projets enable row level security;
alter table public.messages enable row level security;
alter table public.criteres_historique enable row level security;
alter table public.echanges_ia enable row level security;
create policy "mes projets" on public.projets for select to authenticated using (user_id = (select auth.uid()));
create policy "mes messages" on public.messages for select to authenticated using (user_id = (select auth.uid()));
create policy "mon historique" on public.criteres_historique for select to authenticated using (user_id = (select auth.uid()));
create policy "mes echanges" on public.echanges_ia for select to authenticated using (user_id = (select auth.uid()));
revoke all on public.projets, public.messages, public.criteres_historique, public.echanges_ia from anon, authenticated;
grant select on public.projets, public.messages, public.criteres_historique, public.echanges_ia to authenticated;
grant all on public.projets, public.messages, public.criteres_historique, public.echanges_ia to service_role;

-- Enregistre d'un seul bloc les critères changés, leur historique et l'échange.
create function public.enregistrer_projet(p_user uuid, p_projet uuid, p_parcours text, p_poser jsonb, p_retirer text[], p_question text, p_reponse text, p_choix jsonb)
returns setof public.projets language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from public.projets where id = p_projet and user_id = p_user for update;
  if not found then return; end if;
  insert into public.criteres_historique (projet_id, user_id, champ, critere)
    select p_projet, p_user, e.key, e.value from jsonb_each(p_poser) e
    union all select p_projet, p_user, k, null from unnest(p_retirer) k;
  if p_question is not null then insert into public.messages (projet_id, user_id, auteur, texte) values (p_projet, p_user, 'personne', p_question); end if;
  if p_reponse is not null then insert into public.messages (projet_id, user_id, auteur, texte, choix) values (p_projet, p_user, 'assistant', p_reponse, coalesce(p_choix, '[]'::jsonb)); end if;
  return query update public.projets set parcours = coalesce(p_parcours, parcours), criteres = (criteres - p_retirer) || p_poser, modifie_le = now()
    where id = p_projet and user_id = p_user returning *;
end $$;

-- Réserve un appel avant de l'envoyer : deux demandes simultanées ne dépassent pas la limite.
create function public.reserver_echange(p_user uuid, p_max_compte integer, p_max_total integer) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_compte integer; v_total integer; v_id uuid;
begin
  perform pg_advisory_xact_lock(hashtext('reserver_echange'));
  select count(*) filter (where user_id = p_user), count(*) into v_compte, v_total from public.echanges_ia where cree_le > now() - interval '24 hours';
  if v_compte >= p_max_compte then return jsonb_build_object('ok', false, 'motif', 'quota'); end if;
  if v_total >= p_max_total then return jsonb_build_object('ok', false, 'motif', 'plafond'); end if;
  insert into public.echanges_ia (user_id) values (p_user) returning id into v_id;
  return jsonb_build_object('ok', true, 'id', v_id);
end $$;

revoke execute on function public.enregistrer_projet(uuid, uuid, text, jsonb, text[], text, text, jsonb), public.reserver_echange(uuid, integer, integer) from public, anon, authenticated;
grant execute on function public.enregistrer_projet(uuid, uuid, text, jsonb, text[], text, text, jsonb), public.reserver_echange(uuid, integer, integer) to service_role;

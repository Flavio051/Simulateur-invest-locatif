-- Espace de travail : discussions indépendantes ou rattachées à un projet, projets nommés, mémoire, recherches et simulations liées.
-- À installer après 20261223030000. Rien n'est effacé : les messages existants sont rangés dans une discussion par projet.
-- Les écritures passent par les fonctions « assistant » et « trouver-biens ». Un compte peut seulement lire ses propres lignes.

-- Le nom de la personne, pour l'affichage. « profils » désigne déjà les profils emprunteurs du simulateur.
create table public.comptes (
  user_id uuid primary key references auth.users on delete cascade,
  prenom text not null default '' check (length(prenom) <= 60),
  nom text not null default '' check (length(nom) <= 60),
  cree_le timestamptz not null default now(),
  modifie_le timestamptz not null default now()
);

alter table public.projets
  add column nom text not null default '' check (length(nom) <= 80),
  add column description text not null default '' check (length(description) <= 1000),
  add column statut text not null default 'actif' check (statut in ('actif', 'pause', 'termine')),
  add constraint projets_id_user unique (id, user_id);

-- Une ligne liée à un projet porte toujours le même compte que lui : la clé étrangère (projet_id, user_id) l'impose.
create table public.conversations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade,
  projet_id uuid,
  titre text not null default '' check (length(titre) <= 80),
  -- Ce que la personne dit de sa recherche dans une discussion sans projet. N'est jamais versé dans un projet sans son accord.
  parcours text check (parcours in ('locatif', 'patrimoine', 'residence', 'secondaire', 'terrain', 'pro', 'vente', 'autre')),
  criteres jsonb not null default '{}'::jsonb check (jsonb_typeof(criteres) = 'object'),
  cree_le timestamptz not null default now(),
  modifie_le timestamptz not null default now(),
  constraint conversations_id_user unique (id, user_id),
  -- Projet supprimé : la discussion reste, sans projet
  constraint conversations_projet foreign key (projet_id, user_id) references public.projets (id, user_id) on delete set null (projet_id)
);
create index conversations_user on public.conversations (user_id, modifie_le desc);
create index conversations_projet on public.conversations (projet_id, user_id);

-- Les échanges d'avant : une discussion par projet qui en a, aux mêmes dates
insert into public.conversations (user_id, projet_id, titre, cree_le, modifie_le)
  select p.user_id, p.id, coalesce((select left(regexp_replace(m.texte, '\s+', ' ', 'g'), 60) from public.messages m where m.projet_id = p.id and m.auteur = 'personne' order by m.id limit 1), 'Première discussion'),
    (select min(m.cree_le) from public.messages m where m.projet_id = p.id), (select max(m.cree_le) from public.messages m where m.projet_id = p.id)
  from public.projets p where exists (select from public.messages m where m.projet_id = p.id);
alter table public.messages add column conversation_id uuid;
update public.messages m set conversation_id = c.id from public.conversations c where c.projet_id = m.projet_id;
alter table public.messages alter column conversation_id set not null,
  add constraint messages_conversation foreign key (conversation_id, user_id) references public.conversations (id, user_id) on delete cascade;
create index messages_conversation on public.messages (conversation_id, id);
drop index public.messages_projet;
alter table public.messages drop column projet_id; -- le projet est celui de la discussion : une seule source

-- Mémoire : décisions d'un projet (projet_id), ou préférences valables partout (projet_id vide).
-- Une préférence générale proposée par l'IA ne sert à rien tant que la personne ne l'a pas confirmée.
create table public.souvenirs (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users on delete cascade,
  projet_id uuid,
  conversation_id uuid,
  texte text not null check (length(texte) between 1 and 300),
  origine text not null check (origine in ('dit', 'saisi')),
  confirme boolean not null default true,
  cree_le timestamptz not null default now(),
  modifie_le timestamptz not null default now(),
  foreign key (projet_id, user_id) references public.projets (id, user_id) on delete cascade,
  foreign key (conversation_id, user_id) references public.conversations (id, user_id) on delete set null (conversation_id)
);
create index souvenirs_user on public.souvenirs (user_id, id desc);
create index souvenirs_projet on public.souvenirs (projet_id, user_id);
create index souvenirs_conversation on public.souvenirs (conversation_id, user_id);

-- Recherches lancées pour un projet : critères utilisés, résultat, et référence des meilleurs biens. Ni texte ni photo d'annonce.
create table public.recherches (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users on delete cascade,
  projet_id uuid not null,
  source text not null default 'regroupe-immo' check (length(source) <= 40),
  resume jsonb not null check (jsonb_typeof(resume) = 'object' and length(resume::text) <= 4000),
  biens jsonb not null default '[]'::jsonb check (jsonb_typeof(biens) = 'array' and length(biens::text) <= 4000),
  cree_le timestamptz not null default now(),
  foreign key (projet_id, user_id) references public.projets (id, user_id) on delete cascade
);
create index recherches_projet on public.recherches (projet_id, user_id, id desc);
create index recherches_user on public.recherches (user_id, id desc);

-- Simulations rattachées à un projet. La simulation reste sur l'appareil, ou dans la sauvegarde en ligne : ici, son numéro et ses résultats.
create table public.projets_simulations (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users on delete cascade,
  projet_id uuid not null,
  simulation text not null check (simulation ~ '^[A-Za-z0-9_-]{1,40}$'),
  nom text not null check (length(nom) between 1 and 80),
  chiffres jsonb not null default '{}'::jsonb check (jsonb_typeof(chiffres) = 'object' and length(chiffres::text) <= 2000),
  modifie_le timestamptz not null default now(),
  foreign key (projet_id, user_id) references public.projets (id, user_id) on delete cascade,
  unique (projet_id, simulation)
);
create index projets_simulations_user on public.projets_simulations (user_id);

-- De quoi nommer un favori sans relire l'annonce : type, ville, prix au moment où il a été gardé
alter table public.biens_suivis add column apercu jsonb not null default '{}'::jsonb check (jsonb_typeof(apercu) = 'object' and length(apercu::text) <= 400);

do $$ declare t text; begin
  foreach t in array array['comptes', 'conversations', 'souvenirs', 'recherches', 'projets_simulations'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy "mes lignes" on public.%I for select to authenticated using (user_id = (select auth.uid()))', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format('grant all on public.%I to service_role', t);
  end loop;
end $$;

-- « Autant de projets que nécessaire » : la limite ne protège plus que contre un abus
update public.formules set projets_max = 100;

-- Remplace enregistrer_projet : la même écriture d'un seul bloc, dans un projet ou dans une discussion sans projet.
drop function public.enregistrer_projet(uuid, uuid, text, jsonb, text[], text, text, jsonb);
create function public.enregistrer_echange(p_user uuid, p_projet uuid, p_conversation uuid, p_parcours text, p_poser jsonb, p_retirer text[], p_question text, p_reponse text, p_choix jsonb, p_souvenirs jsonb)
returns boolean language plpgsql security definer set search_path = '' as $$
declare v_projet uuid;
begin
  if p_conversation is not null then
    select projet_id into v_projet from public.conversations where id = p_conversation and user_id = p_user for update;
    -- Discussion supprimée, ou changée de projet pendant la réponse : rien n'est écrit au mauvais endroit
    if not found or v_projet is distinct from p_projet then return false; end if;
  end if;
  if p_projet is not null then
    update public.projets set parcours = coalesce(p_parcours, parcours), criteres = (criteres - p_retirer) || p_poser, modifie_le = now() where id = p_projet and user_id = p_user;
    if not found then return false; end if;
    insert into public.criteres_historique (projet_id, user_id, champ, critere)
      select p_projet, p_user, e.key, e.value from jsonb_each(p_poser) e
      union all select p_projet, p_user, k, null from unnest(p_retirer) k;
  elsif p_conversation is not null then
    update public.conversations set parcours = coalesce(p_parcours, parcours), criteres = (criteres - p_retirer) || p_poser where id = p_conversation and user_id = p_user;
  else return false;
  end if;
  if p_question is not null then insert into public.messages (conversation_id, user_id, auteur, texte) values (p_conversation, p_user, 'personne', p_question); end if;
  if p_reponse is not null then insert into public.messages (conversation_id, user_id, auteur, texte, choix) values (p_conversation, p_user, 'assistant', p_reponse, coalesce(p_choix, '[]'::jsonb)); end if;
  if p_question is not null then update public.conversations set modifie_le = now() where id = p_conversation and user_id = p_user; end if;
  insert into public.souvenirs (user_id, projet_id, conversation_id, texte, origine, confirme)
    select p_user, case when (s ->> 'general')::boolean then null else p_projet end, p_conversation, s ->> 'texte', 'dit', not (s ->> 'general')::boolean from jsonb_array_elements(coalesce(p_souvenirs, '[]'::jsonb)) s
    where (s ->> 'general')::boolean or p_projet is not null;
  return true;
end $$;
revoke execute on function public.enregistrer_echange(uuid, uuid, uuid, text, jsonb, text[], text, text, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.enregistrer_echange(uuid, uuid, uuid, text, jsonb, text[], text, text, jsonb, jsonb) to service_role;

-- Crée un projet et, au besoin, y range la discussion dont il vient, avec ce qui y a été noté
create function public.creer_projet(p_user uuid, p_nom text, p_description text, p_parcours text, p_criteres jsonb, p_conversation uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  if p_conversation is not null then
    perform 1 from public.conversations where id = p_conversation and user_id = p_user for update;
    if not found then return null; end if;
  end if;
  insert into public.projets (user_id, nom, description, parcours, criteres) values (p_user, p_nom, p_description, p_parcours, p_criteres) returning id into v_id;
  insert into public.criteres_historique (projet_id, user_id, champ, critere) select v_id, p_user, e.key, e.value from jsonb_each(p_criteres) e;
  if p_conversation is not null then update public.conversations set projet_id = v_id, parcours = null, criteres = '{}'::jsonb where id = p_conversation and user_id = p_user; end if;
  return v_id;
end $$;
revoke execute on function public.creer_projet(uuid, text, text, text, jsonb, uuid) from public, anon, authenticated;
grant execute on function public.creer_projet(uuid, text, text, text, jsonb, uuid) to service_role;

-- Range une discussion dans un projet, ou l'en sort (p_projet vide). p_reprendre : ce qui a été noté dans la discussion et que la personne accepte d'ajouter.
-- Ce que le projet contient déjà n'est jamais remplacé.
create function public.ranger_conversation(p_user uuid, p_conversation uuid, p_projet uuid, p_parcours text, p_reprendre jsonb) returns boolean
language plpgsql security definer set search_path = '' as $$
declare v_ajouts jsonb;
begin
  perform 1 from public.conversations where id = p_conversation and user_id = p_user for update;
  if not found then return false; end if;
  if p_projet is not null then
    select coalesce(jsonb_object_agg(e.key, e.value), '{}'::jsonb) into v_ajouts from public.projets p, jsonb_each(coalesce(p_reprendre, '{}'::jsonb)) e
      where p.id = p_projet and p.user_id = p_user and not p.criteres ? e.key;
    update public.projets set parcours = coalesce(parcours, p_parcours), criteres = v_ajouts || criteres, modifie_le = case when v_ajouts = '{}'::jsonb then modifie_le else now() end
      where id = p_projet and user_id = p_user;
    if not found then return false; end if;
    insert into public.criteres_historique (projet_id, user_id, champ, critere) select p_projet, p_user, e.key, e.value from jsonb_each(v_ajouts) e;
  end if;
  update public.conversations set projet_id = p_projet, parcours = null, criteres = '{}'::jsonb where id = p_conversation and user_id = p_user;
  return true;
end $$;
revoke execute on function public.ranger_conversation(uuid, uuid, uuid, text, jsonb) from public, anon, authenticated;
grant execute on function public.ranger_conversation(uuid, uuid, uuid, text, jsonb) to service_role;

-- Recherche dans l'historique : titre ou contenu, sans distinguer majuscules et minuscules. Le texte est cherché tel quel, sans joker.
create function public.chercher_conversations(p_user uuid, p_texte text) returns table (id uuid, extrait text)
language sql stable security definer set search_path = '' as $$
  select c.id, coalesce((select substr(m.texte, greatest(1, strpos(lower(m.texte), lower(p_texte)) - 40), 120) from public.messages m
      where m.conversation_id = c.id and m.user_id = p_user and strpos(lower(m.texte), lower(p_texte)) > 0 order by m.id desc limit 1), '')
  from public.conversations c where c.user_id = p_user
    and (strpos(lower(c.titre), lower(p_texte)) > 0 or exists (select from public.messages m where m.conversation_id = c.id and m.user_id = p_user and strpos(lower(m.texte), lower(p_texte)) > 0))
  order by c.modifie_le desc limit 50;
$$;
revoke execute on function public.chercher_conversations(uuid, text) from public, anon, authenticated;
grant execute on function public.chercher_conversations(uuid, text) to service_role;

-- Fin du contrat d'un fournisseur d'annonces : les biens gardés dans les recherches partent aussi
create or replace function public.effacer_fournisseur(p_source text) returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_suivis integer; v_analyses integer; v_correspondances integer; v_recherches integer;
begin
  delete from public.biens_suivis where source = p_source; get diagnostics v_suivis = row_count;
  delete from public.analyses_biens where source = p_source; get diagnostics v_analyses = row_count;
  delete from public.correspondances where source = p_source; get diagnostics v_correspondances = row_count;
  delete from public.recherches where source = p_source; get diagnostics v_recherches = row_count;
  return jsonb_build_object('biens_suivis', v_suivis, 'analyses_biens', v_analyses, 'correspondances', v_correspondances, 'recherches', v_recherches);
end $$;

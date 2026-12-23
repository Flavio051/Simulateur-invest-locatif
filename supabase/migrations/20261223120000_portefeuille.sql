-- Portefeuille immobilier : biens suivis dans le temps, annonces qui les concernent, historique, alertes et ventes comparables.
-- À installer après 20261223100000. Tout est rangé par compte. « biens_suivis » reste la liste des favoris et des biens écartés d'un projet.
-- Les écritures passent par la fonction « portefeuille ». Un compte peut seulement lire ses propres lignes.
-- Ni le texte ni les photos d'une annonce ne sont copiés : ses caractéristiques, ses prix datés, ses liens et l'adresse de sa première photo.

-- Un bien, avec un identifiant à nous qui ne change pas quand ses annonces changent
create table public.biens (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade,
  projet_id uuid,
  origine text not null check (origine in ('annonce', 'manuel')),
  nom text not null check (length(nom) between 1 and 120),
  type text not null check (length(type) between 1 and 40),
  ville text not null default '' check (length(ville) <= 80),
  commune text not null default '' check (length(commune) <= 5),
  adresse text not null default '' check (length(adresse) <= 200),
  lon double precision check (lon between -180 and 180),
  lat double precision check (lat between -90 and 90),
  precision text not null default '' check (precision in ('', 'point', 'secteur', 'commune')),
  surface numeric check (surface > 0 and surface < 100000),
  terrain numeric check (terrain > 0 and terrain < 100000000),
  pieces integer check (pieces between 0 and 200),
  chambres integer check (chambres between 0 and 200),
  etage integer check (etage between -5 and 100),
  annee integer check (annee between 1000 and 2100),
  dpe text check (dpe ~ '^[A-G]$'),
  travaux text check (travaux in ('none', 'light', 'moderate', 'heavy')),
  prix integer check (prix between 1 and 1000000000), -- dernier prix demandé connu
  etat text not null default 'inconnu' check (etat in ('en_vente', 'retire', 'inconnu')), -- retiré ne veut pas dire vendu
  photo text not null default '' check (length(photo) <= 1000),
  loyer integer check (loyer between 1 and 100000), -- loyer mensuel hors charges estimé par la personne
  note text not null default '' check (length(note) <= 1000),
  alertes text[] not null default '{baisse,hausse,annonce,retrait,portail}' check (alertes <@ '{baisse,hausse,annonce,retrait,portail}'::text[]),
  differents uuid[] not null default '{}' check (cardinality(differents) <= 200), -- biens ressemblants que la personne a dits différents
  releve_le timestamptz, -- dernière lecture chez le fournisseur
  cree_le timestamptz not null default now(),
  modifie_le timestamptz not null default now(),
  constraint biens_id_user unique (id, user_id),
  -- Projet supprimé : le bien reste suivi
  constraint biens_projet foreign key (projet_id, user_id) references public.projets (id, user_id) on delete set null (projet_id)
);
create index biens_user on public.biens (user_id, cree_le desc);
create index biens_projet on public.biens (projet_id, user_id);

-- Les annonces rattachées à un bien, avec la confiance du rapprochement. Une annonce n'appartient qu'à un bien du compte.
create table public.biens_annonces (
  id bigint generated always as identity primary key,
  bien_id uuid not null,
  user_id uuid not null references auth.users on delete cascade,
  source text not null check (length(source) between 1 and 40), -- fournisseur, ou « lien » pour une adresse donnée par la personne
  ref text not null check (length(ref) between 1 and 500),
  liens jsonb not null default '[]'::jsonb check (jsonb_typeof(liens) = 'array' and length(liens::text) <= 20000),
  confiance text not null check (confiance in ('certain', 'probable', 'possible')),
  raisons text[] not null default '{}',
  active boolean,
  prix integer check (prix between 1 and 1000000000),
  cree_le timestamptz not null default now(),
  releve_le timestamptz,
  foreign key (bien_id, user_id) references public.biens (id, user_id) on delete cascade,
  unique (user_id, source, ref)
);
create index biens_annonces_bien on public.biens_annonces (bien_id, user_id);

-- La chronologie. « cle » reconnaît un événement déjà enregistré quand l'historique est relu.
create table public.biens_evenements (
  id bigint generated always as identity primary key,
  bien_id uuid not null,
  user_id uuid not null references auth.users on delete cascade,
  annonce_id bigint references public.biens_annonces on delete cascade,
  le timestamptz not null,
  genre text not null check (genre in ('publication', 'prix_initial', 'baisse', 'hausse', 'retrait', 'retrait_site', 'remise', 'agence', 'site', 'annonce', 'modification', 'releve')),
  prix integer check (prix between 1 and 1000000000),
  prix_avant integer check (prix_avant between 1 and 1000000000),
  site text not null default '' check (length(site) <= 80),
  source text not null check (length(source) between 1 and 40),
  ref text not null default '' check (length(ref) <= 500),
  -- confirme : daté par une observation ; reconstruit : déduit d'autres données ; saisi : indiqué par la personne
  certitude text not null check (certitude in ('confirme', 'reconstruit', 'saisi')),
  cle text not null check (length(cle) between 1 and 200),
  cree_le timestamptz not null default now(),
  foreign key (bien_id, user_id) references public.biens (id, user_id) on delete cascade,
  unique (bien_id, source, ref, cle)
);
create index biens_evenements_user on public.biens_evenements (user_id, bien_id, le);
create index biens_evenements_annonce on public.biens_evenements (annonce_id);

-- Ce qui a été signalé à la personne. Les réglages sont sur le bien (« alertes »).
create table public.biens_alertes (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users on delete cascade,
  bien_id uuid not null,
  evenement_id bigint not null unique references public.biens_evenements on delete cascade,
  vu boolean not null default false,
  cree_le timestamptz not null default now(),
  foreign key (bien_id, user_id) references public.biens (id, user_id) on delete cascade
);
create index biens_alertes_user on public.biens_alertes (user_id, id desc);
create index biens_alertes_bien on public.biens_alertes (bien_id, user_id);

-- Ventes comparables et prix de la commune autour d'un bien, avec leur source et leur date de collecte
create table public.biens_marche (
  bien_id uuid primary key,
  user_id uuid not null references auth.users on delete cascade,
  source text not null default 'dvf' check (length(source) <= 40),
  donnees jsonb not null check (jsonb_typeof(donnees) = 'object' and length(donnees::text) <= 60000),
  collecte_le timestamptz not null default now(),
  foreign key (bien_id, user_id) references public.biens (id, user_id) on delete cascade
);
create index biens_marche_user on public.biens_marche (user_id);

do $$ declare t text; begin
  foreach t in array array['biens', 'biens_annonces', 'biens_evenements', 'biens_alertes', 'biens_marche'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy "mes lignes" on public.%I for select to authenticated using (user_id = (select auth.uid()))', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format('grant all on public.%I to service_role', t);
  end loop;
end $$;

-- Une discussion ouverte depuis la fiche d'un bien le garde en mémoire ; elle reste si le bien n'est plus suivi
alter table public.conversations add column bien_id uuid, add constraint conversations_bien foreign key (bien_id, user_id) references public.biens (id, user_id) on delete set null (bien_id);
create index conversations_bien on public.conversations (bien_id, user_id) where bien_id is not null;

alter table public.formules add column biens_max integer not null default 3 check (biens_max >= 0);
update public.formules set biens_max = case id when 'pro' then 100 when 'premium' then 30 else 3 end;

-- Enregistre un relevé d'un seul bloc : nouveaux événements, alertes voulues par la personne, puis état du bien et de l'annonce.
-- Un événement déjà connu est ignoré. Rend le nombre d'événements nouveaux, ou null si le bien n'est pas à ce compte.
create function public.noter_releve(p_user uuid, p_bien uuid, p_annonce bigint, p_evenements jsonb, p_alerter boolean, p_etat jsonb) returns integer
language plpgsql security definer set search_path = '' as $$
declare v_alertes text[]; v_id bigint; v_n integer := 0; e jsonb;
begin
  select alertes into v_alertes from public.biens where id = p_bien and user_id = p_user for update;
  if not found then return null; end if;
  if p_annonce is not null and not exists (select from public.biens_annonces where id = p_annonce and bien_id = p_bien and user_id = p_user) then return null; end if;
  for e in select * from jsonb_array_elements(coalesce(p_evenements, '[]'::jsonb)) loop
    insert into public.biens_evenements (bien_id, user_id, annonce_id, le, genre, prix, prix_avant, site, source, ref, certitude, cle)
      values (p_bien, p_user, p_annonce, (e ->> 'le')::timestamptz, e ->> 'genre', (e ->> 'prix')::integer, (e ->> 'prix_avant')::integer, coalesce(e ->> 'site', ''), e ->> 'source', coalesce(e ->> 'ref', ''), e ->> 'certitude', e ->> 'cle')
      on conflict (bien_id, source, ref, cle) do nothing returning id into v_id;
    if found then
      v_n := v_n + 1;
      if p_alerter and (e ->> 'alerte') = any (v_alertes) then insert into public.biens_alertes (user_id, bien_id, evenement_id) values (p_user, p_bien, v_id); end if;
    end if;
  end loop;
  if p_etat is not null then
    update public.biens set prix = coalesce((p_etat ->> 'prix')::integer, prix), etat = coalesce(p_etat ->> 'etat', etat), photo = coalesce(p_etat ->> 'photo', photo), releve_le = coalesce((p_etat ->> 'releve_le')::timestamptz, releve_le) where id = p_bien;
    if p_annonce is not null then
      update public.biens_annonces set active = coalesce((p_etat ->> 'active')::boolean, active), prix = coalesce((p_etat ->> 'prix_annonce')::integer, prix), liens = coalesce(p_etat -> 'liens', liens), releve_le = coalesce((p_etat ->> 'releve_le')::timestamptz, releve_le) where id = p_annonce;
    end if;
  end if;
  return v_n;
end $$;

-- Réunit deux fiches que la personne reconnaît comme le même bien. Annonces et historique rejoignent la fiche gardée.
create function public.fusionner_biens(p_user uuid, p_garder uuid, p_retirer uuid, p_confiance text, p_raisons text[]) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if p_garder = p_retirer then return false; end if;
  perform 1 from public.biens where id in (p_garder, p_retirer) and user_id = p_user order by id for update;
  if (select count(*) from public.biens where id in (p_garder, p_retirer) and user_id = p_user) <> 2 then return false; end if;
  update public.biens_annonces set bien_id = p_garder, confiance = p_confiance, raisons = p_raisons where bien_id = p_retirer;
  update public.biens_evenements e set bien_id = p_garder where bien_id = p_retirer
    and not exists (select from public.biens_evenements x where x.bien_id = p_garder and x.source = e.source and x.ref = e.ref and x.cle = e.cle);
  -- Une seule première publication : la plus ancienne. Les autres sont la mise en ligne d'une autre annonce du même bien.
  update public.biens_evenements set genre = 'annonce' where bien_id = p_garder and genre = 'publication'
    and id <> (select id from public.biens_evenements where bien_id = p_garder and genre = 'publication' order by le, id limit 1);
  update public.conversations set bien_id = p_garder where bien_id = p_retirer and user_id = p_user;
  update public.biens_alertes a set bien_id = p_garder where bien_id = p_retirer and exists (select from public.biens_evenements e where e.id = a.evenement_id and e.bien_id = p_garder);
  update public.biens g set adresse = case when g.adresse = '' then r.adresse else g.adresse end, surface = coalesce(g.surface, r.surface), terrain = coalesce(g.terrain, r.terrain), pieces = coalesce(g.pieces, r.pieces), chambres = coalesce(g.chambres, r.chambres),
    etage = coalesce(g.etage, r.etage), annee = coalesce(g.annee, r.annee), dpe = coalesce(g.dpe, r.dpe), travaux = coalesce(g.travaux, r.travaux), photo = case when g.photo = '' then r.photo else g.photo end,
    loyer = coalesce(g.loyer, r.loyer), projet_id = coalesce(g.projet_id, r.projet_id), modifie_le = now(),
    -- L'annonce encore en vente donne le prix du bien
    prix = case when g.prix is null or (g.etat <> 'en_vente' and r.etat = 'en_vente') then coalesce(r.prix, g.prix) else g.prix end, etat = case when g.etat <> 'en_vente' and r.etat <> 'inconnu' then r.etat else g.etat end
    from public.biens r where g.id = p_garder and r.id = p_retirer;
  delete from public.biens where id = p_retirer;
  return true;
end $$;
revoke execute on function public.noter_releve(uuid, uuid, bigint, jsonb, boolean, jsonb), public.fusionner_biens(uuid, uuid, uuid, text, text[]) from public, anon, authenticated;
grant execute on function public.noter_releve(uuid, uuid, bigint, jsonb, boolean, jsonb), public.fusionner_biens(uuid, uuid, uuid, text, text[]) to service_role;

-- Fin du contrat d'un fournisseur d'annonces : les biens suivis grâce à lui partent aussi. Un bien saisi à la main reste, avec ce que la personne a écrit.
create or replace function public.effacer_fournisseur(p_source text) returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_suivis integer; v_analyses integer; v_correspondances integer; v_recherches integer; v_biens integer;
begin
  delete from public.biens_suivis where source = p_source; get diagnostics v_suivis = row_count;
  delete from public.analyses_biens where source = p_source; get diagnostics v_analyses = row_count;
  delete from public.correspondances where source = p_source; get diagnostics v_correspondances = row_count;
  delete from public.recherches where source = p_source; get diagnostics v_recherches = row_count;
  delete from public.biens b where origine = 'annonce' and exists (select from public.biens_annonces a where a.bien_id = b.id and a.source = p_source); get diagnostics v_biens = row_count;
  -- Sur un bien saisi à la main : prix, photo et état venus du fournisseur sont remplacés par la dernière indication de la personne
  update public.biens b set photo = '', etat = 'inconnu', releve_le = null, prix = (select e.prix from public.biens_evenements e where e.bien_id = b.id and e.source <> p_source and e.prix is not null order by e.le desc, e.id desc limit 1)
    where exists (select from public.biens_annonces a where a.bien_id = b.id and a.source = p_source);
  delete from public.biens_evenements where source = p_source;
  delete from public.biens_annonces where source = p_source;
  return jsonb_build_object('biens_suivis', v_suivis, 'analyses_biens', v_analyses, 'correspondances', v_correspondances, 'recherches', v_recherches, 'biens', v_biens);
end $$;

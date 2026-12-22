-- Nouveaux types de projet : patrimoine, résidence secondaire, terrain, local professionnel, vente. Aucune donnée existante n'est modifiée.
alter table public.projets drop constraint projets_parcours_check;
alter table public.projets add constraint projets_parcours_check check (parcours in ('locatif', 'patrimoine', 'residence', 'secondaire', 'terrain', 'pro', 'vente', 'autre'));

-- Ménage : efface chaque nuit ce qui ne sert plus. Aucun compte, projet, message ni simulation n'est effacé ici.
create function public.menage() returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_analyses integer; v_echanges integer; v_veilles integer; v_vues integer;
begin
  -- Décomptes de l'IA (date, modèle, volume, sans contenu) : 12 mois. Les limites ne regardent que le mois en cours.
  delete from public.analyses_ia where cree_le < now() - interval '12 months'; get diagnostics v_analyses = row_count;
  delete from public.echanges_ia where cree_le < now() - interval '12 months'; get diagnostics v_echanges = row_count;
  -- Journal des passages de la veille, et biens signalés déjà vus : 3 mois
  delete from public.veilles where lance_le < now() - interval '3 months'; get diagnostics v_veilles = row_count;
  delete from public.correspondances where vu and trouve_le < now() - interval '3 months'; get diagnostics v_vues = row_count;
  return jsonb_build_object('analyses_ia', v_analyses, 'echanges_ia', v_echanges, 'veilles', v_veilles, 'correspondances', v_vues);
end $$;

-- Fin du contrat d'un fournisseur d'annonces : efface tout ce qui vient de lui. Jamais lancée toute seule, voir docs/DEPLOIEMENT.md.
create function public.effacer_fournisseur(p_source text) returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_suivis integer; v_analyses integer; v_correspondances integer;
begin
  delete from public.biens_suivis where source = p_source; get diagnostics v_suivis = row_count;
  delete from public.analyses_biens where source = p_source; get diagnostics v_analyses = row_count;
  delete from public.correspondances where source = p_source; get diagnostics v_correspondances = row_count;
  return jsonb_build_object('biens_suivis', v_suivis, 'analyses_biens', v_analyses, 'correspondances', v_correspondances);
end $$;
revoke execute on function public.menage(), public.effacer_fournisseur(text) from public, anon, authenticated, service_role;

-- Tous les jours à 3 h 17 (heure universelle). Absente d'un PostgreSQL local, l'extension est fournie par Supabase.
do $$ begin
  if exists (select from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('menage', '17 3 * * *', 'select public.menage()');
  end if;
end $$;

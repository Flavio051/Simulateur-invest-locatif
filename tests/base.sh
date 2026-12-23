#!/bin/sh
# Toutes les migrations et leurs tests, sur un PostgreSQL local. Crée puis supprime la base « bilan_test ». Jamais sur Supabase.
# sh tests/base.sh ; PGHOST, PGUSER… choisissent le serveur local.
set -e
cd "$(dirname "$0")/.."
base=bilan_test
neuve() { dropdb --if-exists "$base" 2>/dev/null; createdb "$base"; passer tests/base-locale.sql; }
passer() { psql -q -At -v ON_ERROR_STOP=1 -d "$base" -f "$1" > /dev/null; }
essai() { psql -q -At -v ON_ERROR_STOP=1 -d "$base" -f "$1" > /tmp/bilan_test.txt; grep 'ok' /tmp/bilan_test.txt; }
neuve
for m in supabase/migrations/*.sql; do
  case "$m" in *_espace_travail.sql) passer tests/espace-avant.sql; passer "$m"; essai tests/espace.sql ;; *) passer "$m" ;; esac
done
neuve
for m in supabase/migrations/*.sql; do passer "$m"; done
for t in assistant sauvegardes formules alertes cle portefeuille; do essai "tests/$t.sql"; done
dropdb "$base"

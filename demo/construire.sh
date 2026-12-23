#!/bin/sh
# Assemble le mode démonstration : le code du serveur, prêt pour le navigateur. À relancer après un changement du serveur ou de demo/.
# sh demo/construire.sh ; avec --verifier, échoue si demo/serveur.js n'est pas à jour. ESBUILD=chemin s'il n'est pas dans le PATH.
set -e
cd "$(dirname "$0")/.."
sortie=demo/serveur.js
[ "$1" = "--verifier" ] && sortie=$(mktemp)
${ESBUILD:-esbuild} demo/entree.ts --bundle --minify --format=iife --target=es2022 --charset=utf8 --legal-comments=none --log-level=warning --banner:js="/* Fichier assemblé par demo/construire.sh : ne pas modifier. Mode démonstration seulement (?demo=1). */" --outfile="$sortie" --allow-overwrite
[ "$1" != "--verifier" ] || cmp "$sortie" demo/serveur.js

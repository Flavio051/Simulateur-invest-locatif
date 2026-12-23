#!/bin/sh
# Prépare un aperçu autonome du site en mode démonstration, à publier ailleurs que sur le site : sh demo/apercu.sh dossier
set -e
cd "$(dirname "$0")/.."
d=${1:?dossier de sortie}
mkdir -p "$d/demo" "$d/lib"
cp ia.js connexion.js cloud.js compte.js alertes.js analyse.js pro.js assistant.js portefeuille.js espace.js "$d"
cp demo/serveur.js "$d/demo"; cp lib/chart-*.js lib/polices.css lib/*.woff2 "$d/lib"
sed -e 's|const demo = .*|const demo = true;|' -e 's|^    demo,$|    demo, sansAdresse: true,|' -e '/document.write/d' config.js > "$d/config.js"
sed -e '/<meta property="og:/d' -e '/<meta name="twitter:/d' -e '/<link rel="preload"/d' \
  -e 's|<title>.*</title>|<title>Bilan Locatif : aperçu de l'"'"'espace immobilier</title>\n<meta name="claude:search" content="Démonstration de l'"'"'espace de travail immobilier de Bilan Locatif, façon ChatGPT avec un tableau de bord : discussions, projets, mémoire, portefeuille de biens suivis avec historique des prix et ventes comparables, recherche de biens notés sur 100 et simulateur locatif. Annonces inventées et réponses d'"'"'exemple, sans compte ni IA. Tout reste dans le navigateur.">|' \
  -e 's|<script src="config.js"></script>|<script src="config.js"></script>\n<script src="demo/serveur.js"></script>|' index.html > "$d/index.html"
grep -q 'const demo = true' "$d/config.js"; grep -q 'sansAdresse' "$d/config.js"; grep -q 'demo/serveur.js' "$d/index.html"

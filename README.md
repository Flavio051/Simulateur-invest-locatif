# Bilan Locatif — simulateur d'investissement locatif

## 👉 [Ouvrir le simulateur](https://flavio051.github.io/Simulateur-invest-locatif/)

https://flavio051.github.io/Simulateur-invest-locatif/

Gratuit, sans compte : tout reste enregistré dans ton navigateur.

- **Importer une annonce** leboncoin, SeLoger, PAP, Bien'ici, Logic-Immo ou d'agence : prix (honoraires séparés), surface, DPE, charges, taxe foncière et photos. Avec le bouton ⚡ en 1 clic, ou par copier-coller. Tu vérifies chaque chiffre avant de valider.
- **Loyer d'équilibre** : le loyer à partir duquel le bien se paie tout seul.
- **Loyers du marché en 1 clic** : le bouton ⚡ sur une page de locations leboncoin donne la médiane du jour.
- **Verdict** : « se paie tout seul » ou effort mensuel, et le prix auquel il se paierait seul.
- **Préparer mon offre** : un message argumenté pour l'agent.
- **Comparer mes biens** : toutes tes simulations triées.
- **Partager** une simulation par lien, ou imprimer le dossier pour la banque.
- Fiscalité complète : LMNP réel ou micro-BIC, foncier, SCI à l'IS, Jeanbrun ; revente et plus-value.

## Mes autres outils

- [Comparateur à effort égal](https://flavio051.github.io/comparateur-placements/) : immobilier contre S&P 500, SCPI, OAT, Livret A
- [Calculateur rentier](https://flavio051.github.io/calculateur-rentier/)

Tests du lecteur d'annonce : `node tests/lecteur-annonce.test.js`

## Import avec l'IA (facultatif, désactivé par défaut)

Lit le texte d'une annonce, des photos ou un PDF, et montre pour chaque valeur le passage dont elle vient. Il faut un serveur : voir [docs/DEPLOIEMENT.md](docs/DEPLOIEMENT.md). Tant que `config.js` est vide, le simulateur reste tel quel, sans compte ni serveur.

- `ia.js` : fenêtre d'import et connexion ; `supabase/` : serveur, quotas et contrôle des réponses de l'IA
- « Trouver un investissement » (`supabase/functions/trouver-biens`) : recherche via l'API Regroupe Immo, éteinte par défaut et réservée aux comptes de test
- Tests du serveur : `deno test --allow-env` dans `supabase/functions/importer-annonce` et `supabase/functions/trouver-biens` ; `node tests/catalogue.test.js`
- Parcours dans un navigateur : `node tests/import-ia.navigateur.js`
- Photos en grand format : `node tests/photos.navigateur.js`

## Espace de travail (en test)

Une fois connectée, la personne arrive sur un tableau de bord et discute avec l'assistant dans un écran de type messagerie : `espace.js` (barre latérale, tableau de bord, projets, paramètres), `connexion.js` (Google, e-mail et mot de passe, lien par e-mail), `assistant.js` (discussion et biens). Une discussion est indépendante ; la rattacher à un projet est un choix, réversible.

Pour l'essayer sans compte : ajouter `?demo=1` à l'adresse. Annonces inventées, réponses écrites sans IA, tout reste dans le navigateur. Vérifié par `node tests/demo.navigateur.js`.

## Portefeuille immobilier (en test)

`portefeuille.js` : suivre des biens dans le temps. Chaque bien garde son identité quand l'annonce change, avec ses prix datés, ses retraits et ses remises en ligne, les ventes réelles autour (DVF), une analyse financière par le moteur du simulateur, des alertes et des questions à l'assistant. Rien n'est affiché avant la première observation réelle ; une annonce retirée n'est jamais présentée comme vendue. Fonctionnement, limites et coûts : [docs/DEPLOIEMENT.md](docs/DEPLOIEMENT.md), « Portefeuille ». À essayer avec `?demo=1` (biens, prix et ventes inventés) ; vérifié par `node tests/portefeuille.navigateur.js`.

## Assistant immobilier (en test)

`assistant.js` : la personne décrit son projet à une IA, qui pose une question à la fois et tient un résumé modifiable. Sept types de projet : investissement locatif, patrimoine, résidence principale, résidence secondaire, terrain, local professionnel et vente. Une fois l'essentiel connu, « Chercher des biens » affiche des annonces notées sur 100 selon le projet, avec le détail du calcul : la note vient d'une règle fixe du serveur, jamais de l'IA. Un bien se garde en favori, s'analyse avec le moteur du simulateur et se compare à un autre ; l'IA commente ces chiffres sans en ajouter. La page d'un projet réunit résumé, biens recommandés, favoris, analyses, discussions et mémoire. Fonctionnement et tests : [docs/DEPLOIEMENT.md](docs/DEPLOIEMENT.md).

`node tests/moteur.test.js` vérifie que le moteur de calcul donne toujours les mêmes résultats sur 21 cas enregistrés.

## Sauvegarde en ligne (facultative, en test)

`cloud.js` garde les simulations dans le compte de la personne et les retrouve sur ses autres appareils, sans jamais écraser une modification. Le navigateur garde toujours sa copie. Fonctionnement, limites et tests : [docs/DEPLOIEMENT.md](docs/DEPLOIEMENT.md).

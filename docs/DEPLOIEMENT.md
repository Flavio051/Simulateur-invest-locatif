# Mettre en service l'import avec l'IA

Le site reste sur GitHub Pages. Seul l'appel à l'IA passe par un serveur Supabase, qui garde les clés et compte les analyses.

## 1. Créer les comptes

1. Un projet [Supabase](https://supabase.com/dashboard), dans une région de l'Union européenne.
2. Une clé Gemini gratuite, dans [Google AI Studio](https://aistudio.google.com/apikey). N'active pas la facturation : voir « L'IA : Gemini, et comment en changer ».

## 2. Régler la connexion par e-mail

Dans Supabase, « Authentication » :

- **URL Configuration** : mets `https://flavio051.github.io/Simulateur-invest-locatif/` en « Site URL » et dans « Redirect URLs ».
- **SMTP** : branche ton propre service d'envoi. L'envoi intégré à Supabase est réservé aux essais.

## 3. Déployer le serveur

Avec la [CLI Supabase](https://supabase.com/docs/guides/cli), depuis la racine du dépôt :

```bash
supabase login
supabase link --project-ref TA_REFERENCE
supabase db push
supabase secrets set --env-file supabase/.env
supabase functions deploy importer-annonce trouver-biens assistant
```

Sans ligne de commande : dans Supabase, « Project Settings » puis « Integrations », relie ce dépôt GitHub (« Working directory » : `.`) et active « Deploy to production ». Chaque fusion dans `main` déploie alors la base et les fonctions. Les clés se posent dans « Edge Functions » puis « Secrets ».

`supabase/.env` se crée à partir de `supabase/.env.example`. Git l'ignore : ne l'ajoute jamais au dépôt.

| Variable | Obligatoire | Rôle |
|---|---|---|
| `GEMINI_API_KEY` | oui | Clé de l'API Gemini |
| `ORIGINES_AUTORISEES` | oui | Sites autorisés à appeler le serveur, séparés par des virgules, sans chemin |
| `GEMINI_MODELES` | non | Modèles essayés dans l'ordre, séparés par des virgules. Par défaut `gemini-3.8-flash,gemini-3.5-flash-lite` |
| `GEMINI_PALIER` | non | `payant` seulement si la facturation Google est active. Sinon l'IA reste réservée à `TESTEURS_CATALOGUE` |
| `IA_FOURNISSEUR` | non | `gemini` par défaut, ou `anthropic` |
| `ANTHROPIC_API_KEY`, `MODELE_IA`, `MODELE_ASSISTANT` | non | Utilisés seulement avec `IA_FOURNISSEUR=anthropic` (payant) |
| `PLAFOND_ANALYSES_JOUR` | non | Analyses par jour, tous comptes confondus, échecs compris, 30 par défaut |
| `MESSAGES_COMPTE_JOUR`, `MESSAGES_TOTAL_JOUR` | non | Messages à l'assistant sur 24 heures, par compte (60) et au total (200), échecs compris |
| `REGROUPE_IMMO_API_KEY` | non | Recherche d'annonces et lecture par lien |
| `TESTEURS_CATALOGUE` | avec la précédente | E-mails autorisés à utiliser Regroupe Immo, l'assistant et, sur le quota gratuit de Gemini, l'import avec l'IA, séparés par des virgules. Vide : personne |

Supabase fournit lui-même `SUPABASE_URL` et `SUPABASE_SECRET_KEYS`.

## 4. Activer le bouton sur le site

Dans `config.js`, mets l'adresse du projet et sa clé **publique** (`sb_publishable_…`). Une clé `sb_secret_…` n'a rien à faire dans ce fichier.

`importActif` est à `true` depuis que `importer-annonce` est déployée ; tant que `GEMINI_API_KEY` manque, le serveur renvoie au copier-coller classique. `lienActif` et `catalogueActif` ne passent à `true` que si `REGROUPE_IMMO_API_KEY` et `TESTEURS_CATALOGUE` sont posées.

## 5. Vérifier avant d'ouvrir au public

- [ ] Connexion par e-mail depuis un ordinateur et un téléphone.
- [ ] Une dizaine de vraies annonces : compare chaque chiffre avec la page d'origine.
- [ ] Le coût réel, dans la table `analyses_ia` (`jetons_entree`, `jetons_sortie`).
- [ ] Une politique de confidentialité en ligne : e-mail, contenu des annonces, Supabase et le fournisseur d'IA comme sous-traitants.

## L'IA : Gemini, et comment en changer

- `_shared/ia.ts` dit ce que l'application demande à une IA, `ia-gemini.ts` et `ia-anthropic.ts` le traduisent, `ia-choix.ts` choisit. Un autre fournisseur : un fichier et une ligne. Change aussi `fournisseurIA` dans `config.js`, le nom montré aux personnes.
- Rien ne bascule tout seul vers un fournisseur payant, même si sa clé est posée.
- **Aucune dépense possible** tant que le projet Google n'a pas de compte de facturation : au-delà du quota, Google refuse (erreur 429). Ne clique pas sur « Set up billing ».
- Le quota gratuit est compté par projet et par modèle, et revient à minuit, heure du Pacifique (9 h à Paris, sauf quelques semaines par an). Google n'en publie pas le chiffre : il se lit dans [AI Studio](https://aistudio.google.com/rate-limit). Quand le premier modèle est épuisé, le second prend le relais.
- Photos : l'IA décrit l'état apparent, photo par photo. Le serveur (`_shared/annonce.ts`) retire toute remarque qu'une photo ne peut pas prouver (amiante, plomb, infiltration, conformité…) et renvoie vers un professionnel pour l'électricité, la toiture ou les fissures. Les photos et le PDF ne sont enregistrés nulle part ; seules les remarques restent dans la simulation.
- Avant le simulateur, chaque donnée se vérifie et se corrige : ce qui est estimé ou peu sûr n'est pas coché, ce qui manque est signalé et peut être rempli à la main.
- Google lent : le second modèle part en parallèle après 7 s en conversation, 20 s pour un import, et la première réponse gagne. Cela peut compter une demande sur le quota de chacun des deux.
- Google surchargé (erreur 503) ou muet : le second modèle prend le relais, puis un second tour, puis un message qui le dit. Clé refusée : le message le dit aussi. Rien n'est décompté.
- Quota épuisé : message clair, projet et conversation gardés sur le serveur, message non envoyé gardé sur l'appareil. Rien n'est décompté à la personne.
- **Quota gratuit = tests seulement.** Les [conditions de Google](https://ai.google.dev/gemini-api/terms) (23 mars 2026) imposent les services payants pour une application proposée à des utilisateurs de l'Espace économique européen, de Suisse ou du Royaume-Uni. Le serveur limite donc l'IA aux comptes de test tant que `GEMINI_PALIER` ne vaut pas `payant`.
- Données : pour l'EEE, ces conditions appliquent les règles des services payants même au quota gratuit (pas d'amélioration des produits de Google avec le contenu). La page des tarifs, elle, indique « oui » pour le palier gratuit : n'y mets rien de sensible. Le service est réservé aux 18 ans et plus.

Avec une vraie clé, une dizaine de demandes : `GEMINI_API_KEY=… deno run --allow-net --allow-env --config supabase/functions/assistant/deno.json tests/ia-reelle.ts`

## « Trouver un investissement », en test

- L'[essai immédiat](https://regroupe-immo.fr/conditions-api) de Regroupe Immo donne 1 000 annonces différentes pendant 30 jours. Une page de recherche en montre jusqu'à 20. La recherche marche sans clé d'IA.
- Le site n'affiche la recherche qu'après une ouverture avec `?test=1` (`?test=0` la masque de nouveau). Ce n'est pas une protection : c'est le serveur qui refuse les comptes absents de `TESTEURS_CATALOGUE`.
- Le DPE est filtré par notre serveur, page par page : Regroupe Immo n'a pas ce filtre.
- Leurs conditions demandent d'effacer les données dans les 30 jours après la fin du contrat, simulations importées comprises.
- N'ouvre pas la recherche au public sans avis juridique : l'éditeur du site répond de l'affichage des annonces.

## « Sauvegarde en ligne », en test

- Elle demande la table `sauvegardes` (`supabase/migrations/20261222170000_sauvegardes.sql`) et `cloudActif: true` dans `config.js`. Aucune clé secrète. Elle marche sans la migration de l'import avec l'IA.
- Rien ne part avant que la personne l'active, appareil par appareil. Les profils emprunteurs (revenus, crédits) ont leur propre case, décochée au départ.
- Chaque compte ne voit que ses lignes : c'est la base qui l'impose. Limites : 900 lignes par compte, 100 000 caractères par simulation.
- Même simulation changée sur deux appareils : les deux versions sont gardées. Une suppression ne passe sur les autres appareils que si elle est faite dans le simulateur ; vider le navigateur ne supprime rien en ligne.
- La personne peut voir, télécharger et effacer ses données, et supprimer son compte, depuis « Mes simulations > Sauvegarde en ligne ».
- À la fin d'un contrat Regroupe Immo, les annonces copiées dans les simulations en ligne sont aussi à effacer (champ `contenu -> 's' -> 'annonce'`). Rien n'est automatique pour l'instant.
- Avant l'ouverture au public : une politique de confidentialité, et un service d'envoi d'e-mails (celui de Supabase n'écrit qu'aux membres du projet).

### Tests

Sur une base PostgreSQL locale vide, jamais sur Supabase :

```sh
psql -v ON_ERROR_STOP=1 -f tests/base-locale.sql -f supabase/migrations/20261222170000_sauvegardes.sql -f tests/sauvegardes.sql
node tests/cloud.test.js
# Plusieurs appareils simulés : lancer PostgREST sur cette base (db-anon-role "anon", jwt-secret au choix), puis
POSTGREST=http://localhost:3999 SECRET=le-jwt-secret node tests/cloud.navigateur.js
```

## « Assistant immobilier », en test

- Il demande les tables de `supabase/migrations/20261222180000_assistant.sql`, la fonction `assistant` et `assistantActif: true` dans `config.js`. Sans clé d'IA, le résumé du projet se remplit quand même à la main.
- Installe le serveur avant de mettre le site en ligne : sinon le bouton ouvre un message d'erreur.
- Réservé aux comptes de `TESTEURS_CATALOGUE`. Le bouton n'apparaît qu'après `?test=1`.
- L'IA propose, le serveur décide (`_shared/projet.ts`) : une valeur n'est gardée comme « dite » que si le passage cité figure dans le dernier message et la contient. Sinon elle est « à confirmer », et elle ne remplace jamais une information déjà donnée.
- Partent chez le fournisseur d'IA : le résumé du projet, les souvenirs utiles et les 24 derniers messages, sans les numéros de téléphone ni les adresses e-mail. Quand on parle d'un bien : ses chiffres calculés, sa ville, son type et son DPE, jamais le texte de l'annonce ni les photos. Quand on parle de sa simulation : ses résultats, sans son nom, son adresse ni ses notes. Jamais les profils emprunteurs.
- La personne peut corriger, télécharger et supprimer ses projets. Supprimer son compte efface tout.
- Coût réel : table `echanges_ia` (`jetons_entree`, `jetons_sortie`).
- Avant l'ouverture au public : une politique de confidentialité qui cite ces échanges.

### Types de projet

- `_shared/projet.ts` décrit chaque type : ses informations (`pour`, `sauf`), l'essentiel avant de chercher (`essentiels`) et les cas sans annonce (`sansAnnonce`). La table demande `supabase/migrations/20261222230000_parcours.sql`.
- Regroupe Immo ne fournit que des ventes. Pour louer un local, l'assistant prépare le projet et dit clairement qu'aucune annonce de location n'est disponible.
- Terrain : aucune annonce ne prouve qu'un terrain est constructible. Ce critère reste toujours « à faire confirmer par la mairie », même si le fournisseur le classe constructible.
- Vente : `repere()` résume les prix demandés par les annonces proches (cinq au moins). Ce n'est pas une estimation du bien, et l'écran le dit. La mise en relation avec un professionnel n'existe pas.
- Le moteur de calcul ne sert qu'aux logements. Terrain, bureau, local, fonds de commerce, parking et vente : prix et prix au m² seulement, avec une liste fixe de vérifications et de documents (`verifications` dans `analyse.js`), jamais écrite par l'IA.

### Page d'un projet

- `espace.js` affiche ; les données et les actions restent dans `assistant.js`, qui signale chaque changement par l'événement `bilan-assistant`. Le site rouvre la dernière page utilisée sur l'appareil.
- Ouvrir la page ne lance jamais de recherche : elle utiliserait le quota d'annonces. Les favoris sont relus chez le fournisseur.
- « Analyses récentes » demande `supabase/migrations/20261222231000_analyses.sql`. La table garde la référence du bien, son type, sa ville et les chiffres calculés, pour les 20 dernières analyses de chaque projet. Ni texte ni photo d'annonce.
- Emplacement pour les alertes : `<section data-espace-alertes data-projet="…">`, vide donc masqué. À l'ouverture, et quand le projet ou le lieu change, la page envoie l'événement `bilan-espace` avec `{ projet, zone }`.
- Ordre de mise en ligne : les deux migrations, puis `trouver-biens` et `assistant`, puis le site.

### Biens recommandés

- La fonction `trouver-biens` reçoit le numéro du projet, relit ses critères dans la base et interroge Regroupe Immo. Aucune annonce n'est enregistrée. Il faut redéployer `trouver-biens` (et `assistant`, dont les consignes citent le bouton) avant le site.
- `_shared/lieux.ts` traduit les lieux écrits librement avec le service public geo.api.gouv.fr. Un nom inconnu est signalé, jamais remplacé par un nom proche.
- `_shared/recherche.ts` choisit les filtres : un critère indispensable filtre à sa valeur, un important à 10 % ou une pièce près, un souhaité compte seulement dans la note. Une autre source d'annonces se branche avec le type `Source`.
- `_shared/note.ts` calcule la note : indispensable 3 points, important 2, souhaité 1 ; presque respecté (10 % ou une pièce près) compte pour moitié ; inconnu n'est pas compté ; « à éviter absolument » écarte le bien si l'annonce le prouve. Un critère déduit par l'IA attend sa confirmation.
- « Correspondent » demande que le lieu, le budget, le type et tous les critères indispensables soient connus et respectés. Trajet, stationnement, proximité et rendement ne se vérifient pas encore : l'écran le dit.
- Élargir demande un clic, ne change pas le projet, et les notes suivent toujours les critères de départ.
- Une recherche lit au plus 20 annonces, même avec plusieurs lieux. Revenir sur l'écran ne relance rien.

### Favoris et analyse d'un bien

- Dans cet ordre : la table `supabase/migrations/20261222210000_biens_suivis.sql`, puis les fonctions `trouver-biens` et `assistant`, puis le site.
- `biens_suivis` garde la référence du bien, la note personnelle et le loyer saisi. L'annonce est relue chez Regroupe Immo à chaque ouverture des favoris (20 par projet au plus) : une annonce déjà vue dans le mois n'est pas décomptée deux fois ([conditions](https://regroupe-immo.fr/conditions-api), article 7).
- `analyse.js` prépare une simulation et appelle le moteur du simulateur, dans le navigateur. Il n'écrit aucun calcul financier. Mêmes réglages de départ que « Simuler ce bien », avec l'apport, le type de location et la gestion du projet s'ils sont confirmés.
- Le loyer n'est jamais deviné : il vient de l'annonce ou de la personne. Sans loyer, seul le loyer d'équilibre est donné. Une résidence principale n'a ni loyer ni rendement.
- « Classer par » change l'ordre dans chaque groupe, jamais la note. À note égale : moins de points faibles, puis prix au m². « Loyer pour se payer seul » est le loyer d'équilibre du moteur, affiché par mois ; le classement se fait sur ce loyer divisé par la surface.
- `_shared/etude.ts` : l'IA reçoit ces chiffres et les écarts déjà calculés. Dans sa réponse, le serveur retire toute phrase qui cite un montant, un pourcentage ou une surface absents de ces données, et le dit. Une question à l'assistant est une seule demande à l'IA.
- L'IA reçoit le prix médian des ventes de la commune, mais ne connaît ni les prix ni les loyers du quartier : un écart reste un indice.
- Les conditions de Regroupe Immo (article 10) permettent qu'un assistant IA lise les données pour répondre à ses utilisateurs, si le fournisseur d'IA n'entraîne pas ses modèles avec. À revérifier avant l'ouverture au public et à chaque changement de fournisseur.

### Expliquer une simulation et ses régimes fiscaux

- La personne pose sa question dans la conversation. Si elle parle de régime, de cash-flow, d'impôt ou de sa simulation, la simulation ouverte est jointe au message. La ligne « À propos de » l'indique et permet de la retirer.
- Le navigateur envoie les chiffres de la simulation et la comparaison du simulateur (`analyse.js`, qui appelle `comparerRegimes`). Ni le nom de la simulation, ni l'adresse de l'annonce ne partent.
- `_shared/regimes.ts` relit ces chiffres et fournit les règles de lecture. En SCI à l'IS, le cash-flow est celui de la société, après impôt sur les sociétés seulement. L'impôt de sortie (31,4 %) est compté à la revente, dans le gain total et le TRI. L'assistant doit le dire.
- Quand une simulation vient de la même annonce, l'analyse du bien reprend son loyer. Un loyer saisi dans l'analyse garde la priorité, et l'écart est affiché.
- Aucune table à ajouter. Redéployer `assistant` avant le site.

### Répondre à toute question, avec sources et calculs

- L'assistant répond aux questions libres sur l'immobilier, le crédit et la fiscalité. `CONSIGNE` (`assistant/modele.ts`) fixe ses règles : répondre d'abord, dire ce qui dépend de la situation, ne pas se faire passer pour un conseiller.
- `_shared/fiches.ts` contient les règles vérifiées sur des sites officiels, avec leur adresse et la date de vérification. Le serveur choisit au plus quatre fiches par question et ajoute lui-même les liens sous la réponse : l'IA n'écrit jamais d'adresse.
- Un montant, un taux ou une surface absents des fiches, des calculs et de la conversation font retirer la phrase.
- Mettre une fiche à jour : relire la page officielle, corriger `texte`, puis la date `verifie`. Après 180 jours, l'IA prévient que la règle est à revérifier. À surveiller : taux d'usure (chaque trimestre) et budget 2027, pas encore promulgué au 23/12/2026.
- `_shared/calcul.ts` : l'IA choisit un calcul (mensualité, capacité d'emprunt, frais de notaire, rentabilité), le serveur l'exécute avec les seuls nombres donnés par la personne. Une seule demande à l'IA par message.
- `_shared/moteur.js` est une copie exacte du moteur d'`index.html`. Après tout changement du moteur : `node tests/copier-moteur.js`. L'option `--verifier` échoue si la copie est périmée.
- Les réglages de la simulation vont à notre serveur seulement, pour refaire le calcul. Google n'en reçoit que les résultats. Rien de plus n'est enregistré que la conversation.
- Vercel AI SDK (gratuit, licence Apache 2.0) essayé et non ajouté : la réponse structurée, le second modèle et les messages de quota existent déjà ici, et il ne change pas la qualité des réponses.
- Aucune table à ajouter. Redéployer `assistant` avant le site.

### Terrains et locaux professionnels

- « Trouver un investissement » propose les terrains, bureaux, locaux commerciaux, locaux d'activité et fonds de commerce. La fonction `trouver-biens` les acceptait déjà : rien à redéployer pour cela.
- Leur fiche montre ce qu'il faut vérifier et demander (`verifications`, dans `analyse.js`), sans bouton « Simuler » : le simulateur est fait pour des logements loués.
- Bureaux, locaux commerciaux et locaux d'activité ont leur propre calcul, dans `pro.js`. Il appelle le moteur sans le modifier, avec chaque charge écrite, et ajoute les règles de ces locaux : taxe foncière au locataire selon le bail, mois vides, travaux d'amélioration non déductibles (BOI-RFPI-BASE-20-30-20), contribution sur les revenus locatifs de 2,5 % en SCI. Elle est retirée sans être déduite de l'impôt sur les sociétés : sa déductibilité n'a pas été vérifiée.
- Non calculés, et dits à l'écran : TVA, terrains et fonds de commerce. Rien n'est enregistré ni envoyé.

### Données officielles

- `_shared/officiel.ts` lit trois services publics, gratuits et sans clé, quand on analyse un bien. Rien n'est enregistré. Il faut redéployer `trouver-biens` et `assistant` avant le site ; aucune table à ajouter.
  - Ventes passées : [Statistiques DVF](https://www.data.gouv.fr/fr/datasets/statistiques-dvf/), prix médian au m² de la commune. Licence Ouverte 2.0.
  - Risques : [API Géorisques](https://www.data.gouv.fr/dataservices/api-georisques), 1 000 demandes par minute et par adresse IP.
  - Urbanisme : [API Carto, module GPU](https://www.data.gouv.fr/dataservices/api-carto-module-geoportail-de-lurbanisme-gpu). Licence Ouverte 2.0.
- Partent chez ces services : le code de la commune et, si l'annonce la donne au point près, la position du bien. Jamais le compte ni le projet.
- Chaque bloc affiche sa source, sa date, sa fiabilité et ses limites. Un service en panne ou une donnée absente est dit, jamais remplacé.
- Aucune zone ne fait dire qu'un terrain est constructible : l'écran renvoie au certificat d'urbanisme.
- [Les ventes DVF](https://www.data.gouv.fr/datasets/5c4ae55a634f4117716d5656) ne couvrent ni l'Alsace, ni la Moselle, ni Mayotte. Leur réutilisation ne doit permettre ni de retrouver des personnes, ni l'indexation par les moteurs de recherche : seules des statistiques de commune sont affichées, derrière la connexion.
- Terrains, immeubles, parkings et fonds de commerce : pas de prix au m² publié dans ces statistiques.

### Tests

```sh
node tests/pro.test.js
(cd supabase/functions/assistant && deno test --allow-env . ../_shared)
(cd supabase/functions/trouver-biens && deno test --allow-env)
node tests/moteur.test.js
node tests/copier-moteur.js --verifier
node tests/analyse.test.js
node tests/assistant.navigateur.js
# Base PostgreSQL locale vide, jamais Supabase
psql -v ON_ERROR_STOP=1 -f tests/base-locale.sql -f supabase/migrations/20261222150000_import_ia.sql -f supabase/migrations/20261222170000_sauvegardes.sql -f supabase/migrations/20261222180000_assistant.sql -f supabase/migrations/20261222210000_biens_suivis.sql -f supabase/migrations/20261222230000_parcours.sql -f supabase/migrations/20261222231000_analyses.sql -f tests/assistant.sql
```

## Espace de travail : tableau de bord, discussions, projets, mémoire

### Ordre de mise en ligne

1. Migrations `20261223020000_menage.sql` et `20261223030000_cle_personnelle.sql`, si elles manquent encore.
2. Migration `20261223100000_espace_travail.sql`. Elle n'efface rien : les messages existants sont rangés dans une discussion par projet.
3. Fonctions `trouver-biens` et `assistant`.
4. Le site. Les anciennes fonctions ne connaissent pas les discussions : ne mets jamais le site en ligne avant elles.

Aucune variable d'environnement nouvelle.

### Connexion par mot de passe

Supabase > Authentication > Sign In / Providers > Email : « Confirm email » reste allumé. Le site demande 8 caractères : mets la même longueur minimale côté Supabase. Tant qu'aucun service d'envoi (SMTP) n'est branché, Supabase n'écrit qu'aux membres du projet : un autre inscrit ne recevra pas sa confirmation.

Les adresses de retour (Authentication > URL Configuration > Redirect URLs) doivent contenir `https://flavio051.github.io/Simulateur-invest-locatif/`.

### « Continuer avec Google »

Le bouton n'apparaît que si Google est vraiment allumé dans Supabase. Gratuit, sans carte bancaire.

1. [Google Cloud Console](https://console.cloud.google.com/) : crée un projet, puis « APIs & services » > « OAuth consent screen » > « Get started ». Type d'utilisateurs : externe. Aucune autorisation spéciale à demander.
2. « Credentials » > « Create Credentials » > « OAuth client ID », type « Web application ».
3. « Authorized redirect URIs » : `https://nhwmhharoyzihnyvfngm.supabase.co/auth/v1/callback`.
4. Copie l'identifiant et le code secret dans Supabase > Authentication > Sign In / Providers > Google, puis allume-le. Le code secret ne va nulle part ailleurs : ni dépôt, ni `config.js`, ni conversation.
5. Tant que l'application Google est « en test », seuls les comptes ajoutés à la liste des testeurs peuvent entrer.

### Règles

- Une discussion existe sans projet. La rattacher, la déplacer ou la détacher ne copie rien. Ses critères ne passent au projet qu'avec l'accord de la personne, et y restent si elle détache ensuite la discussion.
- Supprimer un projet garde ses discussions, détachées, sauf si la personne demande de les supprimer aussi.
- Mémoire : discussion (messages et critères), projet (`souvenirs` avec `projet_id`), personne (`souvenirs` sans projet, toujours à confirmer). Tout se lit, se corrige et s'efface dans « Mémoire et paramètres » ou sur la page du projet.
- Tables ajoutées : `comptes`, `conversations`, `souvenirs`, `recherches`, `projets_simulations`. Un compte lit ses seules lignes ; les écritures passent par les fonctions. Une clé étrangère double interdit de lier une ligne au projet d'un autre compte. Supprimer le compte efface tout ; l'export du compte les contient.
- Créer projets et discussions est ouvert à tout compte. L'IA reste réservée à `TESTEURS_CATALOGUE`. `projets_max` vaut 100 pour chaque formule.
- « Opportunités » : biens notés 80 ou plus dans la dernière recherche des projets actifs. Rien n'est inventé quand il n'y en a pas.

### Mode démonstration

`?demo=1` fait tourner le vrai code du serveur dans le navigateur (`demo/entree.ts`), avec une base dans localStorage, des annonces inventées et des réponses sans IA. Aucun appel réseau. Après un changement du serveur ou de `demo/` : `sh demo/construire.sh` (`--verifier` échoue s'il est périmé). `sh demo/apercu.sh dossier` prépare une copie autonome.

### Tests

```sh
sh tests/base.sh                       # toutes les migrations et règles d'accès, PostgreSQL local
node tests/demo.navigateur.js
node tests/assistant.navigateur.js
# Vrai service de connexion de Supabase, vraie base et vraies fonctions, sur cet ordinateur : voir tests/pile-locale.js
GOTRUE=… POSTGREST=… MIGRATIONS_AUTH=… node tests/connexion.navigateur.js
```

## Portefeuille : biens suivis et historique des prix

### Ordre de mise en ligne

1. Les migrations de l'espace de travail (section précédente), puis `20261223120000_portefeuille.sql`. Elle n'efface rien.
2. Fonctions `portefeuille` (nouvelle), `assistant` et `trouver-biens`.
3. Le site. Pour l'éteindre : `portefeuilleActif: false` dans `config.js`.

Aucune variable nouvelle. La fonction utilise `REGROUPE_IMMO_API_KEY`, `TESTEURS_CATALOGUE` et `ORIGINES_AUTORISEES`, déjà réglées. Sans clé, ou pour un compte absent des testeurs, les biens se suivent à la main.

### D'où viennent les données

| Source | Ce qu'elle apporte | Coût |
| --- | --- | --- |
| Regroupe Immo (compte existant) | Reconnaître un lien, prix du jour, historique des prix, retraits, autres sites | Une annonce compte une fois par mois dans le quota, même relue. Essai : 1 000 annonces. Ensuite 190 € HT par mois pour 100 000 annonces : aucun abonnement n'est pris par ce code |
| Demandes de valeurs foncières (DGFiP, fichiers géolocalisés d'Etalab) | Ventes réelles, dates, surfaces, distances | Gratuit, Licence Ouverte 2.0 |
| Géoplateforme (IGN) | Position d'une adresse saisie, fond de carte | Gratuit, sans clé |

Pillr Data n'est pas branché : son contrat interdit de réafficher les données sans autorisation. Aucun portail d'annonces n'est lu directement : un lien que le fournisseur ne connaît pas se complète à la main.

### Règles

- Tables : `biens` (l'identité, stable), `biens_annonces` (les annonces d'un bien), `biens_evenements` (prix et changements datés), `biens_alertes`, `biens_marche` (dernières ventes lues). Un compte lit ses seules lignes ; seules les fonctions écrivent. `conversations.bien_id` relie une discussion à un bien. L'export du compte contient ces tables, la suppression du compte les efface.
- Un événement est « confirmé » (daté par le fournisseur), « reconstruit » (constaté entre deux lectures, date approximative, rond vide sur la courbe) ou « saisi » (noté par la personne).
- Deux biens ne sont jamais réunis d'office : la page montre les points communs et les différences, la personne décide.
- Les prix sont relus quand la personne ouvre son portefeuille ou une fiche, au plus toutes les 12 heures dans la liste. Sans le relevé automatique ci-dessous, aucune lecture en arrière-plan. Les alertes s'affichent dans le site, sans e-mail.
- « Chercher d'autres annonces de ce bien » lit jusqu'à 10 annonces : la fenêtre le dit avant.
- Seule l'adresse de la première photo est conservée ; les autres sont relues à l'ouverture.
- Nombre de biens par formule : `formules.biens_max`.
- Fin du contrat Regroupe Immo : `effacer_fournisseur('regroupe-immo')` efface aussi ce qui vient de lui dans le portefeuille.

### Relevé automatique des prix, prêt et éteint

La fonction `suivi-prix` relit chaque jour les annonces suivies et note les changements avec leur date, même si personne n'ouvre le site. Un changement que le fournisseur ne date pas est ainsi connu à un jour près. Une annonce relue compte une fois par mois dans le quota, quel que soit le nombre de lectures.

1. Fonction `suivi-prix` (sans vérification de jeton : elle vérifie son propre secret).
2. Secrets Supabase : `SUIVI_SECRET` (au moins 32 caractères au hasard), `SUIVI_ACTIF` à `oui`, et si besoin `SUIVI_BIENS_JOUR` (100 biens par passage au plus). Seuls les comptes de `TESTEURS_CATALOGUE` sont relevés.
3. Le même secret dans Vault sous le nom `suivi_secret`, l'extension `pg_net`, puis la tâche :

```sql
select cron.schedule('suivi-prix', '40 5 * * *', $$
  select net.http_post(
    url := 'https://REFERENCE.supabase.co/functions/v1/suivi-prix',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-suivi-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'suivi_secret')),
    body := '{}'::jsonb, timeout_milliseconds := 120000)
$$);
```

4. `suiviPrixActif: true` dans `config.js`. Pour éteindre : `SUIVI_ACTIF` à vide, et `select cron.unschedule('suivi-prix');`.

### Limites à connaître

- Le fournisseur ne signale pas les changements d'agence : ils se notent à la main.
- L'historique commence à la première observation du fournisseur, qui peut être postérieure à la mise en vente.
- DVF : ventes publiées avec retard, la date de la dernière est affichée (au 23/12/2026, les fichiers géolocalisés vont de janvier 2021 à décembre 2025, mis à jour en mai 2026) ; absentes en Alsace, en Moselle et à Mayotte ; rien sur l'état, l'étage ou la vue. Sous un nombre suffisant de ventes, aucun repère n'est affiché.
- Le repère indicatif est la moitié centrale des ventes comparables rapportée à la surface. Ce n'est pas une estimation d'expert.

### Tests

```sh
deno test --allow-env supabase/functions/portefeuille supabase/functions/suivi-prix supabase/functions/assistant/portefeuille.test.ts
sh tests/base.sh
node tests/portefeuille.navigateur.js   # ordinateur et téléphone, en mode démonstration
```

## Alertes, prêtes et éteintes

Une alerte suit un projet : la fonction `veille` cherche les biens mis en vente depuis le dernier passage, les note avec la même règle que la recherche, et garde la référence et la note de ceux qui atteignent la note choisie. Aucune annonce n'est copiée, aucune IA n'est appelée, aucun e-mail n'est envoyé.

- Trois verrous : `alertesActif: false` dans `config.js` cache l'écran ; sans `VEILLE_ACTIVE=oui`, la fonction ne lit rien ; et aucune tâche planifiée n'est créée.
- Consommation : 20 annonces au plus par lecture, 60 par alerte et par passage, `VEILLE_ANNONCES_JOUR` (100) pour tout le monde en 24 heures. Au-delà de 60 nouveautés, les plus anciennes ne sont pas vues. L'essai Regroupe Immo donne 1 000 annonces en tout : ne pas allumer pendant l'essai.
- Une panne du fournisseur arrête le passage ; l'alerte est reprise une heure plus tard. Un projet incomplet affiche à la personne ce qui manque.

Pour allumer, après une décision sur le contrat Regroupe Immo :

1. Migration `20261223010000_alertes.sql`, puis fonction `veille` (sans vérification de jeton : elle vérifie son propre secret).
2. Dans Supabase > Edge Functions > Secrets : `VEILLE_SECRET` (au moins 32 caractères au hasard) et `VEILLE_ACTIVE` à `oui`.
3. Extensions `pg_cron` et `pg_net`, puis le même secret dans Vault sous le nom `veille_secret`, et la tâche :

```sql
select cron.schedule('veille', '15 * * * *', $$
  select net.http_post(
    url := 'https://REFERENCE.supabase.co/functions/v1/veille',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-veille-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'veille_secret')),
    body := '{}'::jsonb, timeout_milliseconds := 120000)
$$);
```

4. `alertesActif: true` dans `config.js`. Pour éteindre : `VEILLE_ACTIVE` à vide, et `select cron.unschedule('veille');`.

## Formules et limites

Une ligne par formule dans la table `formules`, une colonne par limite : analyses par mois, messages en 24 heures, projets, favoris par projet, simulations en ligne, alertes, accès à la recherche. Elles se changent dans la table, sans toucher au code. La fonction SQL `droits(compte)` dit quelle formule s'applique ; le serveur la relit à chaque demande.

- Sans abonnement, ou abonnement terminé : gratuit. Rien n'est effacé, seuls les nouveaux ajouts sont refusés.
- `MESSAGES_COMPTE_JOUR` reste un plafond de sécurité : la limite la plus basse gagne. À 60, il réduit la formule Pro (100).
- Les comptes de test doivent avoir une formule avec recherche. À faire juste après la migration `20261223000000_formules.sql`, avant de déployer `trouver-biens`.
- Paiement : rien n'est branché. Un service de paiement devra écrire la ligne de `abonnements` et repousser `fin` à chaque échéance.

Une analyse n'est décomptée que si elle réussit. Une analyse échouée n'est pas décomptée du mois, mais elle a pu être comptée par le fournisseur d'IA : elle compte dans le plafond du jour, et un compte s'arrête après 5 échecs en 24 heures. Pour passer un compte en premium à la main :

```sql
insert into abonnements (user_id, formule, fin) values ('IDENTIFIANT', 'premium', now() + interval '1 month')
on conflict (user_id) do update set formule = excluded.formule, fin = excluded.fin;
```

## Clé d'IA personnelle (formule Pro)

Une personne en Pro peut enregistrer sa clé Claude ou OpenAI dans « Mon compte ». L'import et l'assistant passent alors par son compte chez ce fournisseur, à ses frais, sans toucher à sa formule ni au plafond du site. Gemini n'est pas proposé : Google impose le palier payant pour une application offerte à des personnes en Europe, et le serveur ne peut pas vérifier le palier de leur compte.

- La clé arrive une fois à la fonction `cle-ia`, qui l'essaie en lisant la fiche du modèle (gratuit), puis elle est chiffrée par Vault. La table `cles_ia` ne garde que le fournisseur et les 4 derniers caractères. Le navigateur ne peut plus jamais la relire.
- Clé refusée ou crédit épuisé : la personne est prévenue. Jamais de repli sur la clé du site.
- Retrait, remplacement ou suppression du compte : la clé chiffrée est effacée. Formule terminée : elle ne sert plus.
- Modèles : `claude-opus-5-6` et `gpt-6.2-sol`, à changer avec `MODELE_PERSO_ANTHROPIC` et `MODELE_PERSO_OPENAI` (facultatifs). Limite : 200 demandes en 24 heures par compte.
- Installer : migration `20261223030000_cle_personnelle.sql`, puis `cle-ia`, `assistant` et `importer-annonce`. Pour masquer l'écran : `clePersoActif: false`.

## Ménage des données

La migration `20261223020000_menage.sql` active `pg_cron` et lance `menage()` chaque nuit à 3 h 17 (heure universelle) : décomptes de l'IA de plus de 12 mois, journal de la veille et biens signalés déjà vus de plus de 3 mois. Comptes, projets, messages et simulations ne sont jamais effacés par cette tâche. Pour l'arrêter : `select cron.unschedule('menage');`.

À la fin du contrat Regroupe Immo, à lancer à la main dans les 30 jours : `select public.effacer_fournisseur('regroupe-immo');`. Elle efface pour tous les comptes les favoris, les analyses récentes et les biens signalés venus de ce fournisseur. Les simulations déjà créées par les personnes restent : elles leur appartiennent.

## Bibliothèques et polices

Servies par le site depuis `lib/` (voir `lib/LISEZMOI.md`). `node tests/tiers.navigateur.js` vérifie qu'ouvrir le site ne contacte aucun autre serveur.

## Revenir en arrière

Mets `supabaseUrl` à `""` dans `config.js` : les boutons disparaissent. Les simulations déjà importées restent lisibles, et celles de la sauvegarde en ligne restent sur chaque appareil. Pour couper seulement la sauvegarde : `cloudActif: false`. Seulement l'assistant : `assistantActif: false`.

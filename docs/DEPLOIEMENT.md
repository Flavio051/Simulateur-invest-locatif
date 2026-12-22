# Mettre en service l'import avec l'IA

Le site reste sur GitHub Pages. Seul l'appel à l'IA passe par un serveur Supabase, qui garde les clés et compte les analyses.

## 1. Créer les comptes

1. Un projet [Supabase](https://supabase.com/dashboard), dans une région de l'Union européenne.
2. Une clé API Anthropic, dans la [console Claude](https://platform.claude.com/). Fixe-y aussi une limite de dépense mensuelle.

Le modèle par défaut, Claude Opus 5.6, impose une conservation des données de 30 jours chez Anthropic.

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
| `ANTHROPIC_API_KEY` | oui | Clé de l'API Claude |
| `ORIGINES_AUTORISEES` | oui | Sites autorisés à appeler le serveur, séparés par des virgules, sans chemin |
| `MODELE_IA` | non | Modèle Claude, `claude-opus-5-6` par défaut |
| `PLAFOND_ANALYSES_JOUR` | non | Analyses par jour, tous comptes confondus, échecs compris, 30 par défaut |
| `MODELE_ASSISTANT` | non | Modèle de l'assistant, `claude-opus-5-6` par défaut |
| `MESSAGES_COMPTE_JOUR`, `MESSAGES_TOTAL_JOUR` | non | Messages à l'assistant sur 24 heures, par compte (60) et au total (200), échecs compris |
| `REGROUPE_IMMO_API_KEY` | non | Recherche d'annonces et lecture par lien |
| `TESTEURS_CATALOGUE` | avec la précédente | E-mails autorisés à utiliser Regroupe Immo et l'assistant, séparés par des virgules. Vide : personne |

Supabase fournit lui-même `SUPABASE_URL` et `SUPABASE_SECRET_KEYS`.

## 4. Activer le bouton sur le site

Dans `config.js`, mets l'adresse du projet et sa clé **publique** (`sb_publishable_…`). Une clé `sb_secret_…` n'a rien à faire dans ce fichier.

`importActif` passe à `true` une fois `importer-annonce` déployée et `ANTHROPIC_API_KEY` posée. `lienActif` et `catalogueActif` ne passent à `true` que si `REGROUPE_IMMO_API_KEY` et `TESTEURS_CATALOGUE` sont posées.

## 5. Vérifier avant d'ouvrir au public

- [ ] Connexion par e-mail depuis un ordinateur et un téléphone.
- [ ] Une dizaine de vraies annonces : compare chaque chiffre avec la page d'origine.
- [ ] Le coût réel, dans la table `analyses_ia` (`jetons_entree`, `jetons_sortie`).
- [ ] Une politique de confidentialité en ligne : e-mail, contenu des annonces, Supabase et Anthropic comme sous-traitants.

## « Trouver un investissement », en test

- L'[essai immédiat](https://regroupe-immo.fr/conditions-api) de Regroupe Immo donne 1 000 annonces différentes pendant 30 jours. Une page de recherche en montre jusqu'à 20. La recherche marche sans clé Anthropic.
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
POSTGREST=http://localhost:3999 SECRET=le-jwt-secret SUPABASE_JS=chemin/vers/supabase.js node tests/cloud.navigateur.js
```

## « Assistant immobilier », en test

- Il demande les tables de `supabase/migrations/20261222180000_assistant.sql`, la fonction `assistant` et `assistantActif: true` dans `config.js`. Sans `ANTHROPIC_API_KEY`, le résumé du projet se remplit quand même à la main.
- Installe le serveur avant de mettre le site en ligne : sinon le bouton ouvre un message d'erreur.
- Réservé aux comptes de `TESTEURS_CATALOGUE`. Le bouton n'apparaît qu'après `?test=1`.
- L'IA propose, le serveur décide (`_shared/projet.ts`) : une valeur n'est gardée comme « dite » que si le passage cité figure dans le dernier message et la contient. Sinon elle est « à confirmer », et elle ne remplace jamais une information déjà donnée.
- Partent chez Anthropic : le résumé du projet et les 40 derniers messages. Jamais les simulations, les profils emprunteurs ni l'e-mail.
- La personne peut corriger, télécharger et supprimer ses projets. Supprimer son compte efface tout.
- Coût réel : table `echanges_ia` (`jetons_entree`, `jetons_sortie`).
- Avant l'ouverture au public : une politique de confidentialité qui cite ces échanges.

### Biens recommandés

- La fonction `trouver-biens` reçoit le numéro du projet, relit ses critères dans la base et interroge Regroupe Immo. Aucune table en plus, et rien n'est enregistré. Il faut redéployer `trouver-biens` (et `assistant`, dont les consignes citent le bouton) avant le site.
- `_shared/lieux.ts` traduit les lieux écrits librement avec le service public geo.api.gouv.fr. Un nom inconnu est signalé, jamais remplacé par un nom proche.
- `_shared/recherche.ts` choisit les filtres : un critère indispensable filtre à sa valeur, un important à 10 % ou une pièce près, un souhaité compte seulement dans la note. Une autre source d'annonces se branche avec le type `Source`.
- `_shared/note.ts` calcule la note : indispensable 3 points, important 2, souhaité 1 ; presque respecté (10 % ou une pièce près) compte pour moitié ; inconnu n'est pas compté ; « à éviter absolument » écarte le bien si l'annonce le prouve. Un critère déduit par l'IA attend sa confirmation.
- « Correspondent » demande que le lieu, le budget, le type et tous les critères indispensables soient connus et respectés. Trajet, stationnement, proximité et rendement ne se vérifient pas encore : l'écran le dit.
- Élargir demande un clic, ne change pas le projet, et les notes suivent toujours les critères de départ.
- Une recherche lit au plus 20 annonces, même avec plusieurs lieux. Revenir sur l'écran ne relance rien.

### Tests

```sh
(cd supabase/functions/assistant && deno test --allow-env)
(cd supabase/functions/trouver-biens && deno test --allow-env)
node tests/moteur.test.js
SUPABASE_JS=chemin/vers/supabase.js node tests/assistant.navigateur.js
# Base PostgreSQL locale vide, jamais Supabase
psql -v ON_ERROR_STOP=1 -f tests/base-locale.sql -f supabase/migrations/20261222150000_import_ia.sql -f supabase/migrations/20261222170000_sauvegardes.sql -f supabase/migrations/20261222180000_assistant.sql -f tests/assistant.sql
```

## Quotas

Par mois : gratuit 3, premium 60, pro 300, à changer dans la table `formules`. Une analyse échouée n'est pas décomptée du mois, mais elle a pu être facturée par Anthropic : elle compte dans le plafond du jour, et un compte s'arrête après 5 échecs en 24 heures. Le paiement n'est pas encore branché. Pour passer un compte en premium à la main :

```sql
insert into abonnements (user_id, formule, fin) values ('IDENTIFIANT', 'premium', now() + interval '1 month')
on conflict (user_id) do update set formule = excluded.formule, fin = excluded.fin;
```

## Revenir en arrière

Mets `supabaseUrl` à `""` dans `config.js` : les boutons disparaissent. Les simulations déjà importées restent lisibles, et celles de la sauvegarde en ligne restent sur chaque appareil. Pour couper seulement la sauvegarde : `cloudActif: false`. Seulement l'assistant : `assistantActif: false`.

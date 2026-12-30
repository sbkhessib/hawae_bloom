# Jardin secret Bloom — API, déploiement et sécurité

Date : 19/12/2026 · Branche : `claude/mobile-app-audit-3c4436`. Voir aussi `01-architecture.md` (conception) et `03-etat-implementation.md` (ce qui est fait et ce qui reste à faire).

## 1. Lancer en local

Le backend « Bloom API » est dans `server/` : Node 22+, Fastify 5, PostgreSQL. En local, PostgreSQL tourne en WebAssembly (PGlite), sans rien installer.

```powershell
cd server; npm.cmd install; Copy-Item .env.example .env
```

```powershell
npm.cmd --prefix server run dev
```

L'API écoute sur `http://localhost:3000`. Le panneau d'administration se trouve sur `http://localhost:3000/admin/`. Les migrations et le catalogue (objets, collections, missions, fiches) sont appliqués au démarrage.

L'application lit l'adresse de l'API dans `EXPO_PUBLIC_API_URL` (fichier `.env` à la racine, non versionné) :

```text
EXPO_PUBLIC_API_URL=http://localhost:3000
```

Sur un téléphone, remplacez `localhost` par l'adresse IP du poste.

Créer votre compte d'administration, **serveur arrêté** (la base locale ne s'ouvre que dans un seul processus à la fois). La commande demande l'adresse, le prénom et le mot de passe, qui ne s'affiche pas. Si l'adresse a déjà un compte, il reçoit l'accès complet et garde son mot de passe :

```powershell
npm.cmd --prefix server run create-admin
```

À la première connexion, le tableau de bord affiche un code à scanner avec une app d'authentification, puis 8 codes de secours à noter sur papier. Faites cette première connexion tout de suite : tant que le code n'est pas activé, le mot de passe seul permet de le configurer.

Téléphone et codes de secours perdus, serveur arrêté :

```powershell
npm.cmd --prefix server run reset-2fa -- adresse@exemple.tn
```

Les autres personnes s'ajoutent ensuite dans le tableau de bord, page « Équipe ».

Relecture dans le panneau, page « Fiches médicales » : filtrez sur « En relecture », lisez chaque fiche (« Lire »), cochez celles que vous validez, puis « Valider la sélection » (nom et qualité saisis une fois, une entrée d'audit par fiche) et « Publier la sélection ». Les repères de grossesse semaine par semaine sont la fiche `pregnancy-weekly-guide` : l'application ne retire la mention « en relecture » que si le texte publié est identique à celui qu'elle contient.

Transférer les validations de la base locale vers la production, sans les refaire. Sur l'ordinateur de la relectrice, **serveur arrêté** :

```powershell
npm.cmd --prefix server run export-reviews -- validations.json
```

Puis, avec `DATABASE_URL` pointant vers la production :

```powershell
npm.cmd --prefix server run import-reviews -- validations.json
```

Le nom de la relectrice, la date de validation et la date de relecture prévue sont conservés. Une validation n'est appliquée que si le texte est identique ; sinon la fiche est listée « à relire » et reste inchangée. Relancer l'import est sans effet. Le chemin du fichier part du dossier `server`.

Les rôles sont `admin` (accès complet, y compris la validation médicale : à réserver au médecin responsable de l'application), `medical_reviewer`, `game_admin` et `analyst` (statistiques). Hors `admin`, les permissions restent distinctes.

## 2. Comptes et liaison avec l'application

L'application garde son compte local, inchangé. À l'inscription ou à la connexion, elle crée ou ouvre un compte Bloom avec le même e-mail et le même mot de passe (`src/lib/api-client.ts`, `linkServerAccount`). Il n'existe donc pas de second parcours d'authentification pour l'utilisatrice.

- Jeton d'accès : JWT HS256, valable 15 minutes.
- Jeton de rafraîchissement : rotatif, stocké haché côté serveur. S'il est réutilisé, toute la famille de jetons est révoquée. Exception : pendant 24 h, si le jeton suivant n'a jamais servi (réponse perdue sur un réseau instable), ce dernier est annulé et un nouveau est émis.
- Mots de passe : hachés avec Argon2id.
- Côté téléphone, les jetons sont rangés dans SecureStore.

Si l'API est injoignable, le jardin et les missions affichent un état indisponible. Le reste de l'application (cycle, journaux, rendez-vous) continue de fonctionner.

## 3. Points d'accès

Toutes les routes `/v1` sauf l'authentification exigent `Authorization: Bearer <jeton d'accès>`. Les corps de requête sont validés strictement (zod `.strict()`) : un champ inconnu est refusé.

### Compte et confidentialité

| Méthode  | Route                                     | Rôle                                                                         |
| -------- | ----------------------------------------- | ---------------------------------------------------------------------------- |
| POST     | `/v1/auth/register`, `/login`, `/refresh` | Inscription, connexion, rotation des jetons (limitées en débit)              |
| POST     | `/v1/auth/logout`                         | Révoque le jeton de rafraîchissement                                         |
| GET      | `/v1/me`                                  | Compte, consentements, rôles                                                 |
| POST     | `/v1/me/consents`                         | Enregistre ou retire un consentement (horodaté, versionné)                   |
| GET/POST | `/v1/me/two-factor`, `/setup`, `/verify`  | Code à 6 chiffres de l'équipe                                                |
| PUT      | `/v1/me/password`                         | Change le mot de passe et ferme les autres sessions                          |
| GET      | `/v1/me/export`                           | Export de toutes les données détenues par le serveur (droit d'accès, INPDP)  |
| DELETE   | `/v1/me`                                  | Suppression définitive du compte (mot de passe exigé)                        |
| GET/PUT  | `/v1/profile`                             | Étapes de vie et centres d'intérêt, déclarés par l'utilisatrice, facultatifs |
| POST     | `/v1/profile/sections/:section/complete`  | Section de profil complétée : récompense **toujours commune**                |

### Jardin, missions, récompenses

| Méthode | Route                                           | Rôle                                                                                  |
| ------- | ----------------------------------------------- | ------------------------------------------------------------------------------------- |
| GET     | `/v1/garden`                                    | Jardin, inventaire, zones ouvertes                                                    |
| POST    | `/v1/garden/operations`                         | Poser, déplacer ou ranger un objet (versionné : un conflit renvoie 409)               |
| GET     | `/v1/missions/today`                            | Mission du jour, tirée côté serveur une fois par jour                                 |
| POST    | `/v1/missions/extra`                            | Une découverte supplémentaire, sans récompense                                        |
| GET     | `/v1/missions`                                  | Historique                                                                            |
| POST    | `/v1/missions/:id/accept`, `/postpone`, `/skip` | Transitions de la machine à états, sans pénalité                                      |
| POST    | `/v1/missions/:id/complete`                     | Validation (durée de lecture, quiz ou déclaration) puis tirage, avec `idempotencyKey` |
| GET     | `/v1/rewards`                                   | Historique des récompenses et progression des collections                             |
| GET     | `/v1/gifts`                                     | Solde, historique, avantages des objets et codes ; vide tant que tout est éteint      |
| POST    | `/v1/garden/advantages/:id/claim`               | Récupère l'avantage d'un objet, une seule fois par campagne (rejouable sans risque)   |
| POST    | `/v1/garden/advantages/:id/view`                | Compte une lecture de l'offre, sans identité                                          |
| POST    | `/v1/gifts/:id/used`                            | La patiente note qu'elle a utilisé son code                                           |
| GET     | `/v1/academy`, `/v1/academy/:slug`              | Fiches **publiées** uniquement, filtrées selon les étapes de vie                      |
| POST    | `/v1/events`                                    | Mesures d'usage agrégées : liste fermée d'événements, aucune donnée de santé          |

Les récompenses sont tirées **sur le serveur** avec la grille 60 / 25 / 12 / 3 (commun / rare / épique / légendaire), modifiable par l'administration. Une même `idempotencyKey` renvoie la même récompense. Une mission ne peut être récompensée qu'une fois (contrainte unique en base). Rien ne s'achète : il n'existe aucune récompense aléatoire payante.

### Administration (`/v1/admin/*`)

| Rôle               | Peut                                                                                   |
| ------------------ | -------------------------------------------------------------------------------------- |
| `admin`            | Tout, plus : informations, newsletter, comptes patientes, équipe, coordonnées, journal |
| `game_admin`       | Missions, rareté et exemplaires des objets, probabilités, rédaction de fiches          |
| `medical_reviewer` | Rédiger, relire, renvoyer, **approuver**, publier, archiver les fiches                 |
| `analyst`          | Consulter les statistiques                                                             |

Pages du tableau de bord : vue d'ensemble, informations, newsletter, fiches, missions, jardin, campagnes du jardin, points des missions, partenaires et offres, comptes patientes, équipe, coordonnées, journal.

- **Informations** : textes courts affichés sur l'accueil de l'app (`GET /v1/information`, sans compte), avec dates, traductions et fiche liée.
- **Newsletter** : chaque abonnée la reçoit dans la langue de son application (français si elle n'est pas traduite). Quatre modèles en français et en derja sont proposés dans « Partir d'un modèle » (`server/src/newsletter-templates.ts`), validés par le médecin référent le 24/12/2026. Envoyée seulement aux patientes qui l'ont activée (consentement `newsletter`, désactivé par défaut), jamais aux mineures déclarées. Lien de désinscription dans chaque e-mail. Un destinataire ne reçoit jamais deux fois le même envoi ; si le service d'e-mails ne répond plus, l'envoi se met en pause.
- **Points et cadeaux** (administrateur seulement, **éteints par défaut**) : chaque mission rapporte un nombre de points fixe, réglable mission par mission ; ils servent à récupérer l'avantage porté par un objet du jardin. Voir [04-recompenses-natives.md](04-recompenses-natives.md). Règles à ne pas défaire :
  - jamais de points liés à la rareté de l'objet, qui est tirée au sort (ce serait une loterie), ni à une réponse de santé ;
  - l'objet reste dans le jardin ; le partenaire ne reçoit que des codes, sans nom ;
  - ni médicament, ni laboratoire, ni complément, ni clinique parmi les partenaires ;
  - contre la triche : durée mesurée par le serveur, maximum par jour, âge du compte, adresse e-mail confirmée (service d'e-mails indispensable), un code par patiente et par offre.

- **Comptes patientes** : recherche par adresse exacte, sans liste ni étapes de vie. Chaque recherche est journalisée.
- **Non modifiable ici** : noms et dessins des objets, traductions des missions et guide semaine par semaine, intégrés à l'app.
- **Fiches modifiées ici et mises à jour de l'app** : une version écrite dans le panneau prend le numéro suivant. Si une mise à jour apporte une fiche avec un numéro déjà pris, elle n'est pas ajoutée : donnez-lui un numéro supérieur dans `shared/catalog`.

Une fiche suit le cycle `draft → in_review → approved → published`. Seul un `medical_reviewer` (ou `admin`) peut approuver puis publier. Chaque version conserve l'auteur, la relectrice, les dates et les références.

## 4. Déployer

```powershell
npm.cmd --prefix server run build
```

```powershell
npm.cmd --prefix server start
```

Variables d'environnement obligatoires en production (`NODE_ENV=production`) :

| Variable                   | Exigence                                                                                                |
| -------------------------- | ------------------------------------------------------------------------------------------------------- |
| `DATABASE_URL`             | PostgreSQL 15+ ; obligatoire, le serveur refuse de démarrer sans                                        |
| `JWT_SECRET`               | 32 caractères aléatoires ou plus. Le changer oblige à reconfigurer les codes à 6 chiffres (`reset-2fa`) |
| `ANALYTICS_SALT`           | Sel secret pour les identifiants de mesure                                                              |
| `CORS_ORIGINS`             | Liste exacte des origines autorisées                                                                    |
| `TRUSTED_PROXY_HOPS`       | Nombre de proxys devant l'API (1 par défaut)                                                            |
| `ALLOW_UNREVIEWED_CONTENT` | Interdit : le serveur refuse de démarrer s'il vaut `true`                                               |

Hébergement : les données de compte sont des données personnelles liées à la santé (étapes de vie déclarées). L'hébergement et le traitement doivent être déclarés à l'INPDP (loi organique 2004-63) avant toute mise en service avec de vraies utilisatrices. Placez l'API derrière HTTPS, avec un reverse proxy qui transmet l'adresse IP réelle, sinon la limitation de débit perd son effet. `TRUSTED_PROXY_HOPS` doit être le nombre exact de proxys : trop haut, un client pourrait choisir son adresse.

Newsletter, les trois variables ensemble (sans elles, on peut écrire mais pas envoyer) :

| Variable     | Exigence                                                                  |
| ------------ | ------------------------------------------------------------------------- |
| `SMTP_URL`   | `smtps://utilisateur:motdepasse@serveur:465`, chez n'importe quel service |
| `MAIL_FROM`  | `Hawae Bloom <newsletter@votre-domaine>`, domaine vérifié (SPF, DKIM)     |
| `PUBLIC_URL` | Adresse publique de l'API, pour les liens de désinscription               |

Limites réglables : `AUTH_RATE_LIMIT_PER_MINUTE` (10 connexions par minute et par IP), `REFRESH_RATE_LIMIT_PER_MINUTE` (300 renouvellements), `MAX_FAILED_LOGINS` (10 échecs par compte en 15 minutes). `/health` répond 503 si la base ne répond pas.

## 5. Revue de sécurité

| Sujet           | Mesure en place                                                                                                                                                                                                                                                                                                                                                                                                              |
| --------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Minimisation    | Cycles, symptômes, grossesse, journaux et mesures restent sur le téléphone (SQLCipher). Le serveur n'en reçoit aucun.                                                                                                                                                                                                                                                                                                        |
| Couche ludique  | Aucune mission ne récompense un résultat clinique ou la déclaration d'une information sensible. La complétion de profil donne toujours un objet commun.                                                                                                                                                                                                                                                                      |
| Étapes de vie   | Déclarées et modifiables par l'utilisatrice ; jamais déduites de l'âge. Les suggestions demandent une confirmation.                                                                                                                                                                                                                                                                                                          |
| Accès           | Contrôle de propriété sur chaque ressource (mission, jardin) ; rôles d'équipe vérifiés à chaque route d'administration.                                                                                                                                                                                                                                                                                                      |
| Tableau de bord | Mot de passe **et** code à 6 chiffres (TOTP) pour toute l'équipe, vérifiés par le serveur sur chaque route. Code valable une fois, 5 essais par 15 minutes et 20 par jour. Secret chiffré en base. Session fermée après 30 minutes sans activité, jeton valable 1 h. Sans le code, impossible de changer le mot de passe, de remplacer le téléphone ou de supprimer le compte. Connexions et codes refusés sont journalisés. |
| Injection       | SQL paramétré uniquement ; validation stricte des entrées.                                                                                                                                                                                                                                                                                                                                                                   |
| Session         | Jetons courts, rotation, détection de réutilisation, révocation à la déconnexion et à la suppression.                                                                                                                                                                                                                                                                                                                        |
| Abus            | Limitation de débit par IP et par compte sur l'authentification et la suppression.                                                                                                                                                                                                                                                                                                                                           |
| En-têtes        | Helmet (CSP stricte sur le panneau d'administration), CORS restreint.                                                                                                                                                                                                                                                                                                                                                        |
| Mesures d'usage | Agrégats quotidiens par événement, identifiant salé ; aucun service d'analyse tiers.                                                                                                                                                                                                                                                                                                                                         |
| Contenu médical | Publication impossible sans approbation d'une relectrice ; mode « non relu » interdit en production.                                                                                                                                                                                                                                                                                                                         |
| Erreurs         | Messages génériques côté client ; détails uniquement dans les journaux serveur.                                                                                                                                                                                                                                                                                                                                              |

## 6. Vérifications

```powershell
npm.cmd --prefix server run typecheck
```

```powershell
npm.cmd --prefix server test
```

Les deux tournent aussi en CI (job « Bloom API »), avec le build de production.

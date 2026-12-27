# Publication sur l'App Store et Google Play

État au 20/12/2026. ✅ fait dans le code · ⬜ à faire par l'équipe (comptes, paiements, signatures : je ne peux pas les faire à votre place).

## 1. Ce qui est prêt dans le code

- ✅ **Nom** : Hawae Bloom, version 1.0.0 (`app.json`). Identifiants techniques inchangés : `com.hawaemd.patient` (iOS et Android). Ils ne pourront plus changer après la première publication : à confirmer avant le premier envoi.
- ✅ **Icônes** générées depuis le logo :
  - icône iOS 1024 × 1024 sans transparence ;
  - icône adaptative Android, avec sa couche monochrome pour les icônes à thème ;
  - favicon web.
- ✅ **Écran de démarrage** : le logo sur fond crème (clair) ou vert nuit (sombre), puis une courte introduction animée de la mascotte, que l'on peut passer d'un toucher.
- ✅ **Verrouillage** par code à 4 chiffres et Face ID ou empreinte (`expo-local-authentication`, texte d'autorisation Face ID en français). Le contenu est masqué dans le sélecteur d'apps.
- ✅ **Manifeste de confidentialité iOS** (`ios.privacyManifests`) : aucun pistage ; prénom, e-mail, contenu du jardin et étapes de vie partagées (santé, informations sensibles) déclarés ; raisons d'accès aux API système déclarées.
- ✅ **Suppression du compte** dans l'app (Profil), sur le téléphone et sur le serveur : exigence Apple 5.1.1(v) et Google.
- ✅ **Pages publiques** prêtes à héberger (`site/`, régénérées par `server/node_modules/.bin/tsx scripts/build-legal-pages.ts`) :
  - `privacy.html` : la politique de confidentialité ;
  - `delete-account.html` : la page de suppression de compte que Google exige.
- ✅ **Builds EAS** (`eas.json`) :
  - production en `app-bundle` pour Google Play, numéros de build incrémentés automatiquement ;
  - envoi vers Google Play en piste de test interne, à l'état de brouillon.
- ✅ **Permissions minimales** : notifications, demandées quand la patiente active un rappel, et biométrie. La sauvegarde Android est désactivée (`allowBackup: false`).
- ✅ `expo-doctor` : 21 vérifications sur 21.

- ✅ **Montres et bagues** (26/12/2026) : lecture d'Apple Santé (`src/lib/wearable-source.ios.ts`) et de Santé Connect (`wearable-source.android.ts`). Lecture seule, à l'ouverture de l'écran, sans copie ni envoi, sans lecture en arrière-plan. Android 8 au minimum.

## 2. Ce que vous devez faire, dans l'ordre

1. ⬜ **Comptes développeur** :
   - Apple Developer Program : 99 $ par an ;
   - Google Play Console : 25 $ une fois.

   Pour un compte au nom d'une société, Apple demande un numéro D-U-N-S (gratuit, quelques jours d'attente). Google exige lui aussi un compte professionnel pour les applications de santé, donc ce numéro (jusqu'à 30 jours d'attente selon Google) ; le nom et l'adresse doivent être identiques chez Dun & Bradstreet. Le test fermé de 14 jours avec 12 testeurs concerne les comptes personnels récents.

2. ⬜ **Compte Expo** (gratuit), puis dans un terminal : `npx eas-cli login`, puis `npx eas-cli init` pour relier le projet.
3. ⬜ **Serveur en production.**
   - Le jardin et les missions ont besoin du serveur Hawae Bloom (`server/`, voir `docs/secret-garden/02-api-et-deploiement.md`), hébergé avec une adresse HTTPS.
   - Renseignez-la dans EAS : `npx eas-cli env:create --name EXPO_PUBLIC_API_URL --value https://… --environment production`.
   - Sans serveur, Apple refusera l'app : le jardin ne fonctionnerait pas pendant la revue.
4. ⬜ **Héberger `site/`** à une adresse publique, par exemple avec GitHub Pages ou le site de la clinique. Remplissez d'abord les champs entre crochets :
   - l'éditeur de l'app ;
   - l'adresse e-mail de contact.
5. ⬜ **Premier build de test** :
   - commande : `npx eas-cli build --profile preview --platform android`, ou `--profile development` pour l'iPhone ;
   - installez-le sur vos téléphones et vérifiez la base chiffrée, les notifications, le PDF, le verrouillage et la fluidité du jardin.
6. ⬜ **Captures d'écran** sur le build de test :
   - iPhone 6,9 pouces (1320 × 2868) ;
   - téléphone Android (au moins 1080 × 1920) ;
   - visuels prêts depuis le 24/12/2026 (voir `docs/store-listing.md`), faits depuis la version web : à refaire sur le build de test si le rendu diffère.
7. ⬜ **Builds de production** : `npx eas-cli build --profile production --platform all`, puis l'envoi avec `npx eas-cli submit --platform ios` et `--platform android`.

## 3. Réponses aux questionnaires des stores

### App Store Connect

- **Catégorie :** Santé et forme. « Médecine » attire un examen plus strict et suppose une qualification de dispositif médical.
- **Confidentialité de l'app :**
  - données collectées : coordonnées (e-mail, prénom) et contenu utilisateur (jardin, missions), liées à l'identité, pour le fonctionnement de l'app ;
  - aucun pistage ;
  - **santé et informations sensibles : à déclarer comme collectées**, liées à l'identité, pour le fonctionnement et la personnalisation. Ce sont les étapes de vie (par exemple « grossesse » ou « fertilité »), les sujets à éviter et la tranche d'âge, envoyés au serveur seulement si la patiente active la personnalisation ;
  - les dates, symptômes, mesures et journaux ne quittent pas le téléphone.
- **Classification d'âge :** informations médicales, et thèmes de sexualité à titre éducatif (rubrique Intimité). Il faut répondre honnêtement ; le résultat attendu est 17+.
- **Chiffrement (export) :**
  - l'app chiffre ses données avec SQLCipher ; répondez que l'app utilise du chiffrement, par des algorithmes standards, pour protéger les données de l'utilisatrice ;
  - selon la réponse, Apple peut demander un document ;
  - pour la France, une déclaration ANSSI peut être exigée.
- **HealthKit :** activez « HealthKit » sur l'identifiant de l'app (EAS le propose au premier build signé). Données lues : sommeil, température du poignet la nuit, cœur au repos, pas, flux menstruel. Elles ne quittent pas l'iPhone : ne les déclarez pas comme collectées. Aucune donnée n'est écrite.
- **Notes pour la revue :**
  - Apple Santé : Profil › Montre et bague ;
  - l'agenda des rendez-vous est personnel : il ne réserve rien ;
  - le compte se crée dans l'app ;
  - indiquez un compte de test côté serveur ;
  - précisez que l'app ne remplace pas un avis médical.

### Google Play

- **Sécurité des données :**
  - e-mail, prénom et activité dans l'app (jardin, missions) sont collectés et chiffrés en transit ;
  - rien n'est partagé avec des tiers ;
  - la suppression est possible dans l'app et par la page `delete-account.html` ;
  - **informations de santé : à déclarer comme collectées, facultatives**, pour la personnalisation (étapes de vie choisies). Les dates, symptômes, mesures et journaux restent sur l'appareil.
- **Formulaire « Applications de santé »** : suivi du cycle, grossesse, PMA, ménopause, santé sexuelle (information), symptômes, mesures, dossier rempli par la patiente, rappels.
- **Santé Connect :** dans le même formulaire, déclarez cinq lectures et leur usage visible dans l'app (Profil › Montre et bague) : `READ_SLEEP`, `READ_SKIN_TEMPERATURE`, `READ_RESTING_HEART_RATE`, `READ_STEPS`, `READ_MENSTRUATION`. Tant que Google ne les a pas approuvées, la lecture peut être refusée aux utilisatrices : prévoyez jusqu'à deux semaines.
- **Public cible :** 18 ans et plus. L'onglet Adolescence existe, mais un public mineur déclencherait les règles « Familles ».
- **Classification du contenu (IARC) :** répondre au questionnaire (informations médicales, sexualité éducative).

### Le jour où les cadeaux s'ouvrent

Ils sont éteints au lancement. Avant de les allumer :

- Google Play : relire la réponse « Contient des annonces » (des offres de partenaires peuvent compter comme de la publicité) et les règles sur les programmes de fidélité ; mettre à jour la sécurité des données (points et cadeaux, liés au compte).
- App Store : l'app précise déjà qu'Apple ne participe pas aux cadeaux ; ajouter les points aux données collectées et l'expliquer dans les notes de revue.
- Règlement des cadeaux relu par un juriste, avec le nom de la société.

## 4. Hors code, à trancher avant le lancement public

- ⬜ **Statut réglementaire.** Décision du 23/12/2026 : lancement en Tunisie d'abord, avec les alertes. Avant la sortie publique, obtenir la réponse écrite de l'ANMPS. Dans App Store Connect et la Play Console, ne cocher que la Tunisie ; aucun pays de l'Union européenne avant l'avis d'un spécialiste.
- ⬜ **Relecture médicale** des fiches et des traductions dans le panneau admin, puis ouverture de l'arabe et de l'anglais (`SELECTABLE_LANGUAGES` dans `src/i18n/core.ts`). La derja est ouverte depuis le 23/12/2026, et ses textes d'alerte ont été validés le même jour par le médecin référent.
- ⬜ **Fiches des stores** : textes prêts dans `docs/store-listing.md`.

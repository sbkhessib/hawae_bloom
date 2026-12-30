# Récompenses natives du Jardin secret

Les points et les avantages de partenaires sont portés par les objets du jardin. Il n'y a pas de boutique : une offre n'est visible que sur la fiche de l'objet auquel une campagne la relie. Le module est **éteint par défaut**.

## 1. Audit de départ

Déjà solide et conservé : jardin 3D et plan, inventaire, collections, tirage côté serveur, registre de points idempotent, dépenses en transaction, un compte par adresse e-mail, maximum de points par jour, durée de mission mesurée par le serveur.

Problèmes trouvés et corrigés :

| Problème                                                                        | Correction                                                              |
| ------------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| Aucun lien entre un objet et une offre                                          | Table `campaigns` : un objet, des points, une offre, ou les deux        |
| « Mes cadeaux » était une boutique séparée                                      | Page réduite aux points, aux codes et à l'historique ; rien à y choisir |
| Un objet de l'inventaire ne se consultait pas sans être posé                    | Bouton d'information et fiche commune au jardin et à l'inventaire       |
| Ni code partagé, ni quantité, ni QR code, ni nature d'offre                     | Champs `kind`, `shared_code`, `quota`, `show_qr`                        |
| Historique des points absent de l'app                                           | Affiché dans « Mes points et mes codes »                                |
| Le registre de points nommait les missions personnalisées (indice sur la santé) | Nom effacé, points de ces missions non réglables une par une            |
| Pas d'aperçu ni de résultats par campagne                                       | Page « Campagnes du jardin »                                            |

Il n'y a pas de RLS : le projet n'utilise pas Supabase, et l'app n'accède jamais à la base. L'isolation est faite par le serveur (compte vérifié à chaque route, filtre sur `user_id`) et testée.

## 2. Architecture

| Rôle               | Où                                            | Ce qu'il sait                                          |
| ------------------ | --------------------------------------------- | ------------------------------------------------------ |
| Jardin             | `server/src/services.ts`, `components/garden` | Objets, places, inventaire                             |
| Récompenses        | `completeMission`, tirage                     | Mission terminée, objet tiré                           |
| Registre de points | `server/src/points.ts`, `point_transactions`  | Gains et dépenses, jamais modifiés                     |
| Campagnes          | `server/src/campaigns.ts`, `campaigns`        | Le nombre de missions terminées, **jamais lesquelles** |
| Récupération       | `claimAdvantage`, `redemptions`               | Une récupération par patiente et par campagne          |
| Mesures            | `analytics_daily`                             | Des totaux par jour, sans identité                     |

Parcours : mission terminée → objet débloqué → inventaire → jardin → fiche de l'objet → avantage, si elle le souhaite.

Règles à ne pas défaire :

- **Pas de loterie.** Un objet lié à une campagne active sort du tirage. Il se gagne après un nombre de missions connu d'avance, le même pour toutes.
- **La rareté ne dit rien de la valeur.** Ce sont deux réglages séparés.
- **La fin d'une campagne ne retire rien** : ni l'objet, ni les points, ni un code déjà reçu.
- **Aucune donnée de santé** dans la partie commerciale, aucun ciblage. Le partenaire ne reçoit que des codes.
- Le contenu sponsorisé est nommé « Avantage partenaire » et replié tant qu'elle ne l'ouvre pas.

États d'un avantage : `locked`, `received` (points seuls), `available`, `claimed`, `used`, `refunded`, `expired`, `unavailable`.

## 3. Mode d'emploi pour l'équipe

1. **Partenaires et offres** : ajouter le partenaire, puis l'offre (nature, prix en points, dates, conditions). Choisir entre un code différent par patiente et un même code en quantité limitée. Ajouter les codes, publier.
2. **Campagnes du jardin** : créer la campagne, choisir l'objet, l'offre, les points, le nombre de missions, la marque et les dates.
3. Ouvrir **Aperçu** pour voir la fiche avant et après l'objectif, puis **Activer**.
4. **Allumer** les points et cadeaux, une seule fois, quand tout est prêt.
5. Donner au partenaire sa **clé de caisse** (bouton sur sa ligne, dans « Partenaires et offres »). Elle n'est affichée qu'une fois.
6. Pour arrêter : **Mettre en pause**. L'avantage disparaît, les objets restent.

Une patiente peut faire une mission par jour et trois de plus par semaine : au-delà de 10 missions par semaine de campagne, l'objectif est hors d'atteinte.

Un résultat entre 1 et 4 s'affiche « moins de 5 », pour que personne ne soit reconnaissable. « Utilisée » compte les codes validés par le partenaire ou par l'équipe.

Aucune mise à jour de l'app n'est nécessaire.

## 4. Du code affiché au code utilisé

Afficher un code ne le dépense pas. Il devient « utilisé » seulement quand :

- le partenaire le scanne ou le tape sur la page `/caisse/` du serveur, avec sa clé, puis le valide ;
- ou l'équipe le valide dans le tableau de bord, pour un partenaire sans internet.

| Dans le cahier des charges | Dans la base (`redemptions.status`) | Dans l'app  |
| -------------------------- | ----------------------------------- | ----------- |
| AVAILABLE                  | pas encore de ligne                 | `available` |
| CLAIMED                    | `active`                            | `claimed`   |
| REDEEMED                   | `used`, avec date et auteur         | `used`      |
| EXPIRED                    | `active`, date limite passée        | `expired`   |
| CANCELLED                  | `refunded`, points rendus           | `refunded`  |

Le scan utilise l'appareil photo du navigateur : aucune image n'est gardée ni envoyée, et la page doit être en HTTPS. Le lecteur est une copie de jsQR 1.4.0 (Apache-2.0).

Un code ne se valide qu'une fois, même depuis deux caisses au même moment. La page de caisse montre l'offre, ses conditions et sa date limite, jamais la patiente. L'historique est dans `redemption_events`. Aucune de ces étapes ne touche à l'objet, à sa place ou à l'inventaire.

Un **code partagé** est le même pour toutes : il ne peut pas être validé un par un. Pour un suivi réel, choisir un code différent par patiente.

## 5. Migration et retour arrière

`server/migrations/0011_garden_campaigns.sql` ajoute deux tables et des colonnes. Jardins, inventaires et points existants sont gardés.

Retour arrière : `server/migrations/rollback/0011_garden_campaigns.down.sql`, à lancer à la main après une sauvegarde. Il supprime les campagnes et les récupérations qui en viennent ; les objets et le registre de points restent. Testé dans `server/test/rollback.test.ts`.

`0012_partner_validation.sql` ajoute la clé de caisse, la date de validation et l'historique. Retour arrière : `server/migrations/rollback/0012_partner_validation.down.sql`, à lancer avant celui de `0011`.

## 6. Vérifications du 30 décembre 2026

- Tests de l'app et du serveur, ce dernier aussi sur PostgreSQL 17 : tous passent.
- Parcours complet dans un navigateur, avec un partenaire inventé, en français clair et en tunisien sombre à grande taille de texte.
- Double appui sur « Récupérer » : un seul code, une seule dépense.
- Hors connexion : fiche et code lisibles, récupération bloquée avec une explication.
- 3D, 30 objets : 68 appels de dessin sans marque, 98 avec 30 marques. 60 images par seconde dans les deux cas, sur ordinateur.

## 7. Reste à vérifier

- Sur un vrai téléphone : fluidité de la 3D avec les marques, lecture du QR code par la caisse d'un partenaire.
- Avant l'ouverture : règlement, réponses aux stores (voir `docs/publication-stores.md`), service d'e-mails en marche.
- Un code partagé peut circuler hors de l'app : à réserver aux petites réductions.

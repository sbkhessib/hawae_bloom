# Jardin secret 2.0 : le jardin immersif

État au 30 décembre 2026. Les mesures viennent d'un ordinateur : **rien n'a encore été essayé sur un vrai téléphone**.

## 1. Audit de départ

| Sujet                                    | Avant                                                         | Décision                                          |
| ---------------------------------------- | ------------------------------------------------------------- | ------------------------------------------------- |
| Moteur                                   | react-three-fiber et three.js, expo-gl sur téléphone          | Gardé                                             |
| Terrain                                  | 144 carreaux en damier sur un bloc de terre flottant          | Remplacé par un relief continu                    |
| Grille                                   | 12 × 12, règles et sauvegardes dans `shared/garden/engine.ts` | **Inchangée**, dessinée seulement en décoration   |
| Caméra                                   | Vue fixe en isométrie, quatre boutons                         | Remplacée : gestes, perspective, quatre modes     |
| Zones fermées                            | Nuages opaques qui cachaient les objets                       | Brume légère qui laisse voir le paysage           |
| Objets                                   | 102 modèles calculés par le code, sans fichier importé        | Gardés et enrichis, mêmes identifiants            |
| Dessin                                   | Deux appels par objet : 1 106 pour 500 objets                 | Objets identiques dessinés ensemble               |
| Ombres                                   | Projetées à plat, à hauteur zéro                              | Projetées à la hauteur du sol de chaque objet     |
| Ambiances                                | Quatre moments, sans choix                                    | Six moments, avec choix                           |
| Sons                                     | Aucun                                                         | Ajoutés, éteints par défaut                       |
| Écran                                    | Cadre de 340 points dans une page à défiler                   | Plein écran, boutons flottants                    |
| Coupons                                  | La patiente déclarait elle-même « Je l'ai utilisé »           | Validation par le partenaire, voir le document 04 |
| Web                                      | Un contexte 3D ouvert à chaque affichage                      | Corrigé                                           |
| Sauvegarde, missions, inventaire, points | Solides et testés                                             | Inchangés                                         |

## 2. Où se trouve chaque partie

Tout est dans `components/garden/`.

| Fichier                                   | Rôle                                                                |
| ----------------------------------------- | ------------------------------------------------------------------- |
| `garden-land.ts`                          | Relief, chemins, étang, ruisseau, brume, cases de décoration        |
| `garden-nature.tsx`                       | Sol, eau, cascade, ciel, montagnes, arbres du décor, village, herbe |
| `garden-items.tsx`                        | Objets de la patiente, regroupés par modèle, deux niveaux de détail |
| `garden-kit.ts`                           | Pétales, feuillages, écorces, arêtes adoucies, mouvements           |
| `garden-life.tsx`                         | Papillons, oiseaux, poissons, pétales, fontaines, étincelles        |
| `garden-camera.ts`, `garden-gestures.tsx` | Caméra et gestes                                                    |
| `garden-pick.ts`                          | Ce que touche le doigt                                              |
| `garden-quality.ts`                       | Trois niveaux et réglage automatique                                |
| `garden-ambience.ts`                      | Six moments de la journée                                           |
| `garden-hud.tsx`                          | Boutons et panneaux flottants                                       |

Règles à ne pas défaire :

- le décor ne se touche pas et ne se possède pas ; il reste hors des 12 × 12 cases ;
- un objet est toujours posé à la hauteur du sol, ou sur l'eau ; hors de l'eau, il reçoit un îlot ;
- la caméra ne passe jamais sous le sol ; ce qui se trouve devant l'œil s'efface ;
- rien n'est dessiné quand l'onglet ou l'app n'est pas à l'écran ;
- la beauté du jardin ne dépend jamais de la santé, et une mission manquée ne retire rien.

## 3. Utilisation

- **Un doigt** : tourner. **Deux doigts** : avancer, zoomer, tourner. Un appui court choisit un objet.
- **Vues** : exploration, vue d'ensemble, promenade, décoration, et un plan simple lisible par un lecteur d'écran.
- **Masquer les boutons** : le jardin seul. Un appui les ramène.
- **Réglages** : vue, lumière, sons (nature, musique, petits sons), qualité de l'image.
- La dernière position de la caméra et les réglages sont gardés sur l'appareil.
- « Réduire les animations » du téléphone arrête tous les mouvements du décor.

## 4. Provenance et licences

Aucun modèle, aucune image et aucun son ne vient de l'extérieur.

- **Modèles et textures** : calculés par le code de ce dépôt.
- **Sons** : composés par `scripts/build-garden-sounds.cjs` (nature de jour, nature de nuit, musique, pose, récompense), environ 1 Mo.
- **Nouvelle dépendance** : `expo-audio` (licence MIT). Le micro et la lecture en arrière-plan sont désactivés dans `app.json`.

## 5. Objets

Les 102 modèles du catalogue passent par les mêmes outils : feuillages avec de vraies feuilles, pétales courbes, troncs avec racines, arêtes adoucies, pierres irrégulières, petites fleurs à cinq pétales, couleurs légèrement différentes d'une pièce à l'autre. Les arbres, fleurs et buissons ont le plus changé. **Les animaux et les bâtiments gardent leur silhouette** : seules leur finition et leur animation ont évolué.

Identifiants, raretés, propriété et positions sont inchangés ; un test le vérifie sur un ancien jardin de 52 objets.

## 6. Mesures

Ordinateur, Chrome, écran de 390 × 844 à double densité, sans limite de fréquence. Un ancien et un nouveau jardin identiques. Un vrai jardin a 144 cases au plus : 250 et 500 sont des essais de charge.

| Objets | Avant : appels, durée | Haute        | Équilibrée   | Légère      |
| ------ | --------------------- | ------------ | ------------ | ----------- |
| 50     | 118, 11,4 ms          | 115, 18,2 ms | 114, 18,1 ms | 23, 11,5 ms |
| 100    | 228, 14,3 ms          | 177, 22,7 ms | 166, 19,7 ms | 33, 14,2 ms |
| 250    | 553, 19,5 ms          | 266, 27,3 ms | 251, 25,4 ms | 52, 16,0 ms |
| 500    | 1 106, 29,4 ms        | 303, 42,6 ms | 285, 31,0 ms | 55, 16,3 ms |

La durée compte l'attente de la carte graphique : c'est une comparaison, pas une promesse d'images par seconde. Avec 144 objets et un processeur ralenti quatre fois : 48 ms avant, 41 ms en qualité équilibrée, 15 ms en légère.

Le jardin est donc **plus lourd qu'avant en haute qualité**. C'est pourquoi la qualité automatique part du niveau équilibré et baisse d'elle-même si l'image ralentit. Le niveau léger est limité à 30 images par seconde pour la batterie.

## 7. Vérifié

- 528 tests de l'app et 129 du serveur, ces derniers aussi sur PostgreSQL 17.
- Paquets Android et iPhone construits (sans installation).
- Parcours complet dans un navigateur, en français clair et en tunisien sombre à grande taille : ancien jardin de 52 objets, tourner, pincer, pivoter, immersion, nuit, promenade, décoration, pose au toucher, coupon récupéré, coupon validé à la caisse, objet toujours à sa place, hors connexion, plan simple.

Méthodes appliquées : `r3f-best-practices` (aucun état React dans la boucle d'image, matériaux partagés, rendu à la demande), `3d-games` (deux niveaux de détail, regroupement, ombres simulées, caméra indépendante de la fréquence, budget d'image), `shader-techniques` (calculs dans les sommets, peu de lectures de texture).

## 8. Second audit du moteur

| Défaut trouvé                                                                                                 | Correction                                             |
| ------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------ |
| L'horloge de la bibliothèque 3D repart à zéro à chaque retour sur l'onglet : le niveau de détail restait figé | Horloge propre au jardin (`seconds`)                   |
| Mémoire graphique jamais rendue : 129 tampons de plus après 24 changements de lumière                         | Positions libérées ; stable à 532 après 48 changements |
| Le même jardin reçu du serveur reconstruisait tout le paysage                                                 | Comparaison du contenu : plus rien n'est refait        |
| Le décor était recalculé à chaque appui sur l'écran                                                           | Écrit une seule fois                                   |
| L'herbe restait claire dans l'ombre des objets                                                                | Elle s'assombrit avec le sol                           |
| Les arbres, buissons et rochers du décor semblaient flotter                                                   | Ombres douces posées sur le relief                     |
| Ombres anguleuses de près                                                                                     | Ombre du modèle détaillé près de l'œil                 |
| Horizon légèrement penché                                                                                     | Mer prolongée au-delà de la vue                        |
| Collines tranchées par le ruisseau                                                                            | Vraie vallée                                           |
| Sentiers cassés aux virages                                                                                   | Courbes                                                |
| Eau floue de près                                                                                             | Vaguelettes et filets de lumière                       |
| Marque dorée cachée dans les arbres                                                                           | Placée au-dessus de chaque objet                       |
| Lumière d'une lanterne tournée mal placée, sol trop blanc entre deux lampes                                   | Position tournée avec l'objet, lumière partagée        |

Coût mesuré, 144 objets : 638 000 triangles en qualité haute (554 000 avant), 351 000 en équilibrée (329 000 avant).

## 9. Reste à faire

- **Essai sur de vrais téléphones**, Android d'entrée de gamme compris : fluidité, chaleur, batterie, mémoire, gestes, ombres, sons, zones de sécurité. Prioritaire.
- Écouter les sons : ils ont été mesurés, pas entendus.
- Sur téléphone, la définition de l'image ne baisse pas toute seule : expo-gl ne le permet pas simplement. Le réglage automatique agit sur le détail du décor.
- Redessiner la silhouette des animaux et des bâtiments, si souhaité.
- Une promenade dans un jardin très rempli peut rester à l'étroit entre deux objets.

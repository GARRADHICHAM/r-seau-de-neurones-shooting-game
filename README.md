# Neural Shooter — 10-NeuralShooter

Jeu de tir top-down en JavaScript / p5.js.
Les ennemis sont pilotés par un **réseau de neurones** entraîné via un **algorithme génétique**.
Le joueur peut être contrôlé par la **webcam** (HandPose via ml5.js).

---

## Lancer le jeu

```bash
# Depuis la racine du repo
python3 -m http.server 8000
# Ouvrir : http://localhost:8000/10-NeuralShooter/index.html
```

---

## Contrôles

| Touche / Action | Effet |
|---|---|
| `WASD` / `↑↓←→` | Déplacer le joueur |
| `Souris` | Viser |
| `Clic gauche` | Tirer |
| `R` | Recharger |
| `T` | Mode Entraînement (neuro-évolution) |
| `C` | Mode Combat (meilleur cerveau) |
| `V` | Activer / désactiver le contrôle webcam |
| `O` | Afficher / masquer les rayons de détection |
| `P` | Pause / Reprendre |

---

## Modes de jeu

```
start
  └─ T → train   : population d'ennemis aléatoires, évolution génération par génération
  └─ C → combat  : 8 ennemis contrôlés par le meilleur cerveau sauvegardé
```

### Mode Train

Une population de `N` NeuroEnemies (configurable via le panneau de droite) combat le joueur.
Chaque génération dure **20 secondes** ou jusqu'à ce que tous les ennemis soient morts.
À la fin, l'algorithme génétique sélectionne les meilleurs, les croise et mute pour créer la génération suivante.

### Mode Combat

Le meilleur cerveau de l'entraînement (ou chargé depuis localStorage) est cloné sur 8 ennemis.

---

## Architecture Vehicle

Toutes les entités animées héritent de `Vehicle` (Craig Reynolds, 1999).

```
Vehicle  (vehicle.js)
│   behaviorManager : BehaviorManager
│
├── Player          (player.js)      — WASD + souris / webcam
│
├── Enemy           (enemy.js)       — classe abstraite
│   └── NeuroEnemy  (neuroenemy.js)  — piloté par NeuralNetwork
│                                       + avoidObstacles (hardwired)
│                                       + séparation (hardwired)
│
└── Bullet          (bullet.js)
```

---

## Réseau de neurones

### Architecture

```
14 entrées → [couches cachées] → 3 sorties
```

### Entrées (14)

| Index | Valeur | Normalisation |
|---|---|---|
| 0–7 | Distances aux murs (8 rayons) | 0..1 |
| 8 | Distance au joueur | 0..1 |
| 9 | sin(angle vers joueur) | -1..1 |
| 10 | cos(angle vers joueur) | -1..1 |
| 11 | Santé de l'ennemi | 0..1 |
| 12 | Vitesse de l'ennemi | 0..1 |
| 13 | Santé du joueur | 0..1 |

### Sorties (3)

| Index | Rôle |
|---|---|
| 0 | moveX — direction horizontale (sigmoid remappé → -1..1) |
| 1 | moveY — direction verticale |
| 2 | shoot — tir si > 0.5 |

### Topologie configurable

Les sliders du panneau d'entraînement permettent de modifier :
- Nombre de couches cachées (1–4)
- Neurons par couche (4–32)
- Fonction d'activation : `sigmoid`, `relu`, `tanh`

---

## Comment fonctionne l'entraînement

L'entraînement est une boucle néuro-évolutive qui répète ce cycle jusqu'à convergence :

```
┌──────────────────────────────────────────────────────────┐
│  1. SPAWN   Une population de N ennemis est placée sur    │
│             la carte avec des cerveaux (poids) aléatoires │
│             ou hérités de la génération précédente.       │
│                                                           │
│  2. SENSE   Chaque ennemi perçoit son environnement via   │
│             8 rayons (distances aux murs), la distance et  │
│             l'angle vers le joueur, sa santé, sa vitesse. │
│             → 14 valeurs normalisées [0..1] ou [-1..1]    │
│                                                           │
│  3. PREDICT Le réseau de neurones prend ces 14 entrées    │
│             et produit 3 sorties : moveX, moveY, shoot.   │
│                                                           │
│  4. ACT     moveX/Y → force de steering appliquée à la   │
│             vélocité du véhicule (Craig Reynolds).        │
│             shoot > 0.5 → tire une balle vers le joueur. │
│                                                           │
│  5. FITNESS Pendant toute la génération (~20s), chaque    │
│             ennemi accumule un score :                    │
│             dégâts infligés × 3  +  survie × 0.1         │
│             − dégâts reçus × 0.5  +  kills × 50          │
│                                                           │
│  6. SELECT  À la fin (tous morts ou timeout), les ennemis │
│             sont triés par fitness.                       │
│             Les X% meilleurs (élites) sont copiés tels   │
│             quels dans la génération suivante.            │
│             Les autres sont reproduits par sélection      │
│             à la roulette (fitness ∝ probabilité d'être   │
│             choisi comme parent).                         │
│                                                           │
│  7. EVOLVE  Chaque nouvel enfant :                        │
│             • Hérite des poids de deux parents (crossover)│
│             • Subit une perturbation gaussienne (mutation)│
│                                                           │
│  8. REPEAT  → retour à l'étape 1                         │
└──────────────────────────────────────────────────────────┘
```

### Barre de progression

La barre en haut de l'écran (en mode entraînement) indique le temps restant pour la génération courante.
- Elle passe de **rouge** (début) à **vert** (fin de génération imminente).
- Le label à gauche affiche le numéro de génération, celui à droite le temps restant en secondes.
- La génération se termine dès que tous les ennemis sont morts **ou** que le timer atteint zéro.

### Condition d'arrêt

L'entraînement s'arrête automatiquement quand **60 % ou plus** des agents d'une génération atteignent un score ≥ 200.
Ce seuil garantit que les ennemis attaquent réellement (survivre passivement 20s ne donne que 120 points).
Un bandeau vert **✓ TRAINING COMPLETE** s'affiche alors — vous pouvez sauvegarder le cerveau et passer en mode Combat.

---

## Algorithme génétique

### Sélection

Roulette pondérée par fitness + élitisme (les X% meilleurs conservés intacts).

### Fitness

```
fitness = dégâts infligés × 3
        + frames de survie × 0.1
        − dégâts reçus × 0.5
        + kills × 50
```

### Reproduction

- **Croisement** : échange aléatoire poids par poids entre deux parents
- **Mutation** : perturbation gaussienne des poids selon un taux configurable

### Paramètres configurables

| Paramètre | Plage | Défaut |
|---|---|---|
| Taille de population | 5–60 | 20 |
| Taux de mutation | 0.01–0.5 | 0.10 |
| Amplitude de mutation | 0.05–1.0 | 0.30 |
| Ratio élites | 0.05–0.5 | 0.20 |

---

## Comportements de l'ennemi

Le NeuroEnemy combine trois forces à chaque frame :

| Force | Source | Poids |
|---|---|---|
| Déplacement réseau | Sorties [0,1] du réseau → steering force | variable |
| Évitement des murs | `avoidObstacles` hardwired (Vehicle) | 3.0 |
| Séparation | Steering behavior de Reynolds | 1.5 |

L'évitement des murs est **hardwired** — il empêche les ennemis de se coincer avant que le réseau ait appris à lire ses rayons.

---

## Contrôle webcam (ml5.js HandPose)

| Geste | Action |
|---|---|
| Position du bout de l'index | Déplace le curseur de visée |
| Poing fermé | Tir |

Appuyer sur `V` pour activer. Un aperçu de la caméra s'affiche en bas à gauche avec les points clés de la main.
Si aucune main n'est détectée, le contrôle repasse automatiquement sur souris / clavier.

---

## Fichiers

| Fichier | Rôle |
|---|---|
| `neuralnet.js` | `Matrix` + `NeuralNetwork` — propagation avant, croisement, mutation, save/load JSON |
| `evolution.js` | `Evolution` — sélection roulette, élitisme, génération suivante · `FitnessTracker` |
| `neuroenemy.js` | `NeuroEnemy extends Enemy` — 8 rayons, 14 entrées, 3 sorties |
| `training-ui.js` | Panneau DOM — sliders topologie / mutation, stats en temps réel |
| `ml5-controller.js` | `ML5Controller` — HandPose webcam, lissage, détection poing |
| `sketch.js` | Boucle principale p5.js — états train / combat, gestion des générations |
| `behaviormanager.js` | `BehaviorManager` — somme pondérée des forces (hérité du ShooterGame) |
| `vehicle.js` | Classe de base — pos / vel / acc + tous les steering behaviors |
| `player.js` | Joueur — tir, recharge, HUD |
| `enemy.js` | Classe abstraite `Enemy` |
| `map.js` | `GameMap` — rendu 2.5D, raycasting murs, obstacles, particules |
| `sounds.js` | `SFX` — moteur audio procédural (Web Audio API) |
| `bullet.js` | Projectile |
| `index.html` | Chargement p5.js + ml5.js (CDN) + scripts dans le bon ordre |

---

## Son procédural

Tous les sons sont synthétisés via Web Audio API (aucun fichier audio).
Même moteur que le ShooterGame — voir `sounds.js`.

---

## 🛠 IDE et outils IA

- **IDE** : Visual Studio Code avec l'extension **Claude Code**
- **Modèle IA** : **Claude Sonnet 4.6** (Anthropic) — utilisé via Claude Code CLI
- **Utilisation** : architecture du réseau, algorithme génétique, intégration ml5.js, débogage

---

## MON EXPÉRIENCE

### Pourquoi ce projet ?

J'ai voulu pousser les ennemis plus loin que de simples steering behaviors. L'idée de faire évoluer un réseau de neurones pour que les ennemis apprennent à se battre tout seuls m'a semblé naturelle dans la continuité du shooter game. Et rajouter le contrôle par la webcam c'était pour le fun — voir si on peut jouer avec les mains.

### Ce que j'ai appris

Construire le réseau de neurones à la main (sans librairie ML) m'a forcé à comprendre vraiment ce qui se passe : la multiplication matricielle, le forward pass, le crossover. L'algorithme génétique c'est simple dans le principe mais le réglage est délicat — trop de mutation et ça converge pas, trop peu et les générations se ressemblent toutes.

### Comportements et réglage

L'`avoidObstacles` hardwired à 3.0 est indispensable au début : avec des poids aléatoires les ennemis se collent aux murs et ne bougent plus. En le gardant, les premières générations peuvent au moins se déplacer, et le réseau apprend progressivement à utiliser ses rayons pour anticiper.

Le fitness est ce qui pilote tout. J'ai mis dégâts infligés × 3 car sans ça les ennemis préfèrent survivre sans jamais attaquer.

### Difficultés rencontrées

- **Ennemis bloqués dans les murs** — les poids aléatoires en début d'entraînement poussent les ennemis dans les murs. Réglé en ajoutant `avoidObstacles` hardwired comme dans le ShooterGame.
- **Fonction de fitness déséquilibrée** — au début les ennemis survivaient passivement sans attaquer. Augmenter le coefficient des dégâts infligés a corrigé ça.
- **Ordre de mise à jour** — `_wallSlide` devait s'appliquer APRÈS `update()` sinon la collision n'était jamais détectée (bug de timing).
- **Audio context suspendu** — `SFX.init()` appelé dans `setup()` sans geste utilisateur → contexte suspendu. Déplacé dans le premier `keyPressed` / `mouseClicked`.
- **Intégration ml5.js** — les keypoints HandPose varient selon la distance à la caméra, ce qui rendait la détection du poing instable. Un lerp sur la position et un seuil empirique sur la distance moyenne doigts/paume ont stabilisé ça.

---

## Auteur

**Hicham Garrad** — M2 IA2 2025/2026

# CLAUDE.md — Neural Shooter (10-NeuralShooter)

Context file for AI assistants working on this project.

---

## Project Summary

Top-down shooter in **p5.js global mode** (no modules, no bundler).
Enemies are piloted by a **neural network** trained via a **genetic algorithm**.
The player can optionally be controlled by **webcam HandPose** (ml5.js).
Extends the architecture of 8-ShooterGame — all Vehicle / BehaviorManager rules still apply.

---

## Hard Rules

### 1. Every visible object MUST extend Vehicle

```js
class NeuroEnemy extends Enemy {}   // ✅  (Enemy extends Vehicle)
class Bullet extends Vehicle {}     // ✅
class Bullet {}                     // ❌ forbidden
```

### 2. Steering forces via applyForce — never mutate position directly

```js
this.applyForce(steer);   // ✅
this.pos.add(this.vel);   // ❌
```

### 3. Neural network outputs → steering force, not direct position

```js
// ✅ correct
let desired = createVector(moveX, moveY);
desired.setMag(this.maxSpeed);
let steer = p5.Vector.sub(desired, this.vel);
steer.limit(this.maxForce * 2);
this.applyForce(steer);

// ❌ wrong — bypasses physics
this.pos.x += moveX;
```

### 4. avoidObstacles is hardwired at weight 3.0 — do not remove it

Without it, random networks freeze against walls before learning to use their raycasts.

```js
let obstacles = gameMap.getNearbyObstacles(this.pos.x, this.pos.y, 100);
let avoid = this.avoidObstacles(obstacles);
avoid.mult(3.0);
this.applyForce(avoid);
```

### 5. Load order in index.html (CRITICAL)

```
p5.min.js
ml5.min.js
map.js
behaviormanager.js   ← before vehicle.js
vehicle.js
bullet.js / ammodrop.js / ...
player.js
enemy.js
neuralnet.js
evolution.js
neuroenemy.js        ← after neuralnet + evolution
training-ui.js
ml5-controller.js
sounds.js
sketch.js            ← last
```

### 6. SFX.init() must be called on first user gesture, not in setup()

Web Audio API requires a user gesture before creating an AudioContext. Call `SFX.init()` inside `keyPressed()` or `mouseClicked()`.

### 7. _wallSlide must run AFTER entity.update()

```js
// ✅ correct order
e.update();
_wallSlide(e);

// ❌ wrong — slide checks old position before movement
_wallSlide(e);
e.update();
```

---

## File Map

```
neuralnet.js         Matrix + NeuralNetwork (forward pass, crossover, mutation, save/load)
evolution.js         Evolution class (roulette selection, elitism) + FitnessTracker
neuroenemy.js        NeuroEnemy extends Enemy — 8 raycasts, 14 inputs, 3 outputs
training-ui.js       DOM panel — sliders for topology/mutation, live stats
ml5-controller.js    ML5Controller — HandPose webcam, fist detection
sketch.js            p5.js loop — train / combat states, generation management
behaviormanager.js   BehaviorManager (inherited from ShooterGame)
vehicle.js           Base class — pos/vel/acc + all Reynolds behaviors
player.js            Player extends Vehicle
enemy.js             Enemy extends Vehicle (abstract base)
bullet.js            Bullet extends Vehicle
map.js               GameMap — 2.5D render, isWallAtPixel, getNearbyObstacles, drawParticles
sounds.js            SFX singleton — Web Audio API procedural sounds
index.html           Script load order
```

---

## Neural Network

### Input vector (14 values)

```
[0..7]  8 wall raycasts — normalized distance 0..1
[8]     distance to player — normalized 0..1
[9]     sin(angle to player) — -1..1
[10]    cos(angle to player) — -1..1
[11]    own health — 0..1
[12]    own speed magnitude — 0..1
[13]    player health — 0..1
```

### Output vector (3 values, all sigmoid 0..1)

```
[0]  moveX  → remapped to -1..1
[1]  moveY  → remapped to -1..1
[2]  shoot  → fire if > 0.5
```

### Topology (configurable via TrainingUI sliders)

```
NeuralNetwork(14, hiddenLayers, hiddenSize, 3, activation)
```

---

## Game State Machine

```
'start'  → (T key / button) → 'train'
'start'  → (C key / button) → 'combat'
'train'  → (all dead || timeout) → nextGeneration() → 'train'
'train'  → (C key)  → 'combat'
'combat' → (player dies) → 'gameover'
'combat' → (all enemies dead) → respawn same brain → 'combat'
'gameover' → (Enter) → 'combat'
'gameover' → (T)     → 'train'
any      → (P key) → 'paused' ↔ (P key) → previous state
```

---

## Fitness Function

```
fitness = damageDealt × 3
        + survivalFrames × 0.1
        − damageTaken × 0.5
        + kills × 50
```

`damageDealt` is the damage the enemy's bullets inflict on the player.
Without a strong `damageDealt` weight, enemies survive passively without attacking.

---

## Evolution Parameters

| Parameter | Default |
|---|---|
| Population size | 20 |
| Mutation rate | 0.10 |
| Mutation amount | 0.30 |
| Elite ratio | 0.20 |
| Generation timeout | 1200 frames (~20 s) |

---

## NeuroEnemy Force Stack (per frame)

| Force | Source | Weight |
|---|---|---|
| Neural network direction | outputs[0,1] → desired velocity → steer | maxForce × 2 |
| Wall avoidance | `avoidObstacles` (Vehicle) | 3.0 |
| Peer separation | Reynolds separation | 1.5 |

---

## p5.js Global Mode Constraints

- No `import`/`export` — everything is global
- All p5 functions (`createVector`, `random`, `noise`, `map`, `lerpColor`, …) are globals inside class methods
- `width` / `height` are available only after `createCanvas()` — do NOT use in class field initializers
- Scripts load synchronously in the order listed in `index.html`

---

## What NOT to do

- Do not add `console.log` in `applyBehaviors` or `draw` paths (runs 60×/sec)
- Do not modify `vehicle.js` base behaviors
- Do not remove the hardwired `avoidObstacles` from NeuroEnemy
- Do not call `SFX.init()` in `setup()`
- Do not call `_wallSlide` before `entity.update()`
- Do not use ES modules or `async/await`
- Do not access `width`/`height` outside of functions (class field initializers run before `createCanvas`)

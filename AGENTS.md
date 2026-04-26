# AGENTS.md — Neural Shooter (10-NeuralShooter)

## Purpose

This project implements **autonomous agents piloted by neural networks** trained via a **genetic algorithm**.
Agents sense their environment through raycasts, and learned behavior emerges from the evolutionary process.

It extends the steering-behavior architecture of 8-ShooterGame:
- Vehicle model (Craig Reynolds, 1999) is the foundation
- Neural network outputs are converted to steering forces
- Evolutionary selection rewards effective combat behavior

---

## Core Principles (NON-NEGOTIABLE)

### 1. Vehicle Model

Every entity is a vehicle with:
- `pos`, `vel`, `acc` (p5.Vector)
- `maxSpeed`, `maxForce`
- `applyForce(f)` → accumulates forces
- `update()` → applies forces, moves position, clears acceleration

Movement is always via forces. Direct position mutation is forbidden.

---

### 2. Neural Network → Steering Force

The network does not directly control position.
Its outputs are translated into a **desired velocity**, which becomes a **steering force**:

```js
let desired = createVector(moveX, moveY);
desired.setMag(this.maxSpeed);
let steer = p5.Vector.sub(desired, this.vel);
steer.limit(this.maxForce * 2);
this.applyForce(steer);
```

This preserves momentum, smooth acceleration, and Reynolds-compliant motion.

---

### 3. Force Composition

Per-frame force stack for NeuroEnemy:

```
total force = neural steer + avoidObstacles × 3.0 + separation × 1.5
```

Forces are independent and additive. Never merge them into a single function.

---

### 4. Emergence via Evolution

Behavior is NOT scripted.
The genetic algorithm rewards fitness (damage dealt, survival, kills).
The network learns to use its sensor inputs through generational selection.

---

## Hard Constraints

### Everything is a Vehicle

```js
class NeuroEnemy extends Enemy {}   // Enemy extends Vehicle ✅
class Bullet extends Vehicle {}     // ✅
class Bullet {}                     // ❌ FORBIDDEN
```

### Never mutate position directly

```js
this.applyForce(steer);   // ✅
this.pos.add(this.vel);   // ❌ FORBIDDEN
```

### avoidObstacles is hardwired — do not remove

Without it, random networks produce agents that freeze against walls before the evolutionary process can select for avoidance behavior.

### _wallSlide runs after update(), never before

```js
e.update();      // pos moves
_wallSlide(e);   // resolve wall penetration after movement ✅
```

### SFX.init() requires a user gesture

Must be called inside `keyPressed()` or `mouseClicked()`, not in `setup()`.

---

## Neural Network Constraints

### Input vector is fixed at 14 values

Do not change the input size without updating `INPUT_SIZE` in `neuroenemy.js` and the `NeuralNetwork` constructor call.

```js
const INPUT_SIZE = RAY_COUNT + 6; // 8 raycasts + 6 scalar inputs = 14
```

### Output vector is fixed at 3 values

`[moveX, moveY, shoot]` — do not add outputs without retraining.

### All inputs must be normalized

- Distances: 0..1
- Angles: use sin/cos (both -1..1)
- Health, speed: 0..1

Un-normalized inputs cause training instability.

---

## Evolutionary Algorithm Constraints

### Fitness function drives everything

The current formula rewards damage dealt heavily (`× 3`).
Reducing this weight causes enemies to survive passively without attacking.

```
fitness = damageDealt × 3 + survivalFrames × 0.1 − damageTaken × 0.5 + kills × 50
```

### Elites are copied, not mutated

The top `eliteRatio` fraction of the population is kept intact.
They must not be mutated or crossed over.

### Population must be at least 5

Below 5, selection pressure collapses and evolution stalls.

---

## Agent Responsibilities for AI Assistants

### 1. Respect invariants

- Do not modify `vehicle.js`
- Ensure all entities extend `Vehicle`
- Do not remove hardwired `avoidObstacles` from NeuroEnemy
- Do not change `INPUT_SIZE` or output count without understanding the cascade

### 2. Declare all file changes

Always specify which files you create or modify and why.

### 3. Preserve load order

```
p5.min.js → ml5.min.js → map.js → behaviormanager.js → vehicle.js
→ [entities] → neuralnet.js → evolution.js → neuroenemy.js
→ training-ui.js → ml5-controller.js → sounds.js → sketch.js
```

### 4. Stay within the steering paradigm

- All movement via `applyForce`
- No direct position writes
- No pathfinding (local perception only)

---

## Validation Checklist

Before outputting code, verify:

- [ ] Does every entity extend `Vehicle`?
- [ ] Are all movements via `applyForce`?
- [ ] Is `avoidObstacles` still present in `NeuroEnemy.applyBehaviors`?
- [ ] Are all network inputs normalized (0..1 or -1..1)?
- [ ] Is `_wallSlide` called after `entity.update()`?
- [ ] Is `SFX.init()` called inside a user gesture handler?
- [ ] Is the script load order preserved in `index.html`?

If ANY answer is NO → fix before responding.

---

## Failure Conditions

A solution is invalid if it:

- Creates non-Vehicle entities
- Mutates `pos` or `vel` directly
- Removes `avoidObstacles` from NeuroEnemy
- Passes un-normalized values to the network
- Calls `SFX.init()` in `setup()`
- Breaks the `index.html` load order
- Modifies `vehicle.js`

---

## Design Goals

- Enemies feel dangerous after enough generations
- Early generations move randomly but don't freeze in walls
- Training converges in a reasonable number of generations (~10–30)
- Combat mode showcases visibly evolved behavior (aiming, chasing, dodging)
- Webcam control feels responsive and natural

---

## Philosophy

> The network is not told what to do. It discovers behavior through pressure.

Fitness defines survival. The environment (map, raycasts, bullets) provides perception.
The steering model ensures the resulting motion is always physically plausible.

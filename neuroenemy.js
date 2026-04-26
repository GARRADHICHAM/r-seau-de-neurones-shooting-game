// ─── NeuroEnemy ───────────────────────────────────────────────────────────────
// Ennemi piloté par un réseau de neurones.
// Hérite de Enemy (qui hérite de Vehicle).
//
// Entrées du réseau (normalisées [0,1] ou [-1,1]) :
//   [0..7]  8 rayons de détection (distances aux murs, normalisées)
//   [8]     distance au joueur (normalisée)
//   [9]     sin(angle vers joueur)
//   [10]    cos(angle vers joueur)
//   [11]    propre vie (normalisée)
//   [12]    propre vitesse magnitude (normalisée)
//   [13]    vie du joueur (normalisée)
//   → 14 entrées par défaut
//
// Sorties du réseau :
//   [0]  moveX   (-1..1 via tanh ou 0..1 via sigmoid → remappé)
//   [1]  moveY   (-1..1)
//   [2]  shoot   (0 ou 1 selon seuil 0.5)
// ─────────────────────────────────────────────────────────────────────────────

const RAY_LENGTH  = 160;
const INPUT_SIZE  = 14; // default (8 rays + 6) — overridden per-instance

class NeuroEnemy extends Enemy {
  constructor(x, y, player, brain = null, rayCount = 8) {
    super(x, y, player);

    this.r         = 14;
    this.maxSpeed  = 2.4;
    this.maxForce  = 0.18;
    this.health    = 60;
    this.maxHealth = 60;

    // Nombre de rayons (peut varier selon le slider)
    this.rayCount = rayCount;

    // Cerveau neuronal
    this.brain   = brain || new NeuralNetwork(rayCount + 6, 2, 8, 3, 'sigmoid');
    this.tracker = new FitnessTracker();

    // Tir
    this.shootCooldown    = 0;
    this.shootCooldownMax = 50;
    this.shootRange       = 200;
    this.angle            = 0;

    // Rayons de détection (visualisation)
    this._rayHits = new Array(this.rayCount).fill(RAY_LENGTH);

    // Séparation (comportement additionnel pendant la course)
    this._neighbors = [];
  }

  // ── Capteurs — construit le vecteur d'entrée ─────────────────────────────
  _sense(gameMap) {
    let inputs = [];

    // 8 rayons de détection aux murs
    for (let i = 0; i < this.rayCount; i++) {
      let angle = (TWO_PI / this.rayCount) * i + this.vel.heading();
      let hit   = RAY_LENGTH;
      for (let d = 5; d <= RAY_LENGTH; d += 5) {
        let px = this.pos.x + cos(angle) * d;
        let py = this.pos.y + sin(angle) * d;
        if (gameMap.isWallAtPixel(px, py)) { hit = d; break; }
      }
      this._rayHits[i] = hit;
      inputs.push(hit / RAY_LENGTH); // normalisé 0..1
    }

    // Distance au joueur
    let dp = this.pos.dist(this.player.pos);
    inputs.push(constrain(dp / 600, 0, 1));

    // Angle vers joueur
    let ap = atan2(this.player.pos.y - this.pos.y, this.player.pos.x - this.pos.x);
    inputs.push(sin(ap));  // [-1..1]
    inputs.push(cos(ap));  // [-1..1]

    // Propre vie
    inputs.push(this.health / this.maxHealth);

    // Propre vitesse
    inputs.push(constrain(this.vel.mag() / this.maxSpeed, 0, 1));

    // Vie du joueur
    inputs.push(constrain(this.player.health / this.player.maxHealth, 0, 1));

    return inputs; // longueur = INPUT_SIZE (14)
  }

  // ── applyBehaviors — cerveau + séparation ────────────────────────────────
  applyBehaviors(gameMap, enemyBullets, allNeuroEnemies = []) {
    // Prédiction du réseau de neurones
    let inputs  = this._sense(gameMap);
    let outputs = this.brain.predict(inputs);

    let shoot = outputs[2] > 0.5;

    // outputs[0,1] → force directe (output 0.5 = aucune force, pas de freinage)
    // Ancienne formule : desired-vel = freinait l'ennemi quand output≈0.5
    let fx = map(outputs[0], 0, 1, -1, 1) * this.maxForce * 2;
    let fy = map(outputs[1], 0, 1, -1, 1) * this.maxForce * 2;
    this.applyForce(createVector(fx, fy));

    // Wander léger — garantit du mouvement dès gen 1 même avec des poids aléatoires
    let w = this.wander();
    w.mult(0.6);
    this.applyForce(w);

    // Évitement des murs (hardwired — le réseau seul ne suffit pas avant apprentissage)
    let obstacles = gameMap.getNearbyObstacles(this.pos.x, this.pos.y, 100);
    let avoid = this.avoidObstacles(obstacles);
    avoid.mult(3.0);
    this.applyForce(avoid);

    // Séparation (comportement additionnel — steering behavior)
    let sep = this._separation(allNeuroEnemies);
    sep.mult(1.5);
    this.applyForce(sep);

    // Visée
    this.angle = atan2(this.player.pos.y - this.pos.y, this.player.pos.x - this.pos.x);

    // Tir
    if (shoot && this.pos.dist(this.player.pos) < this.shootRange) {
      this._tryShoot(enemyBullets);
    }

    // Fitness tracker
    this.tracker.update(this.alive);
  }

  // ── Séparation (steering behavior de Reynolds) ───────────────────────────
  _separation(others) {
    let force     = createVector(0, 0);
    let count     = 0;
    let desired_d = this.r * 3;

    for (let other of others) {
      if (other === this || !other.alive) continue;
      let d = this.pos.dist(other.pos);
      if (d < desired_d) {
        let diff;
        if (d > 0) {
          diff = p5.Vector.sub(this.pos, other.pos);
          diff.normalize();
          diff.div(d);
        } else {
          diff = p5.Vector.random2D(); // pousse aléatoirement si exactement superposés
        }
        force.add(diff);
        count++;
      }
    }
    if (count > 0) {
      force.div(count);
      force.setMag(this.maxSpeed);
      force.sub(this.vel);
      force.limit(this.maxForce);
    }
    return force;
  }

  _tryShoot(enemyBullets) {
    if (this.shootCooldown > 0) { this.shootCooldown--; return; }
    let bx = this.pos.x + cos(this.angle) * (this.r + 6);
    let by = this.pos.y + sin(this.angle) * (this.r + 6);
    let b  = new Bullet(bx, by, this.angle, 5, 'enemy', 10);
    enemyBullets.push(b);
    this.shootCooldown = this.shootCooldownMax;
  }

  takeDamage(amount) {
    super.takeDamage(amount);
    this.tracker.addDamageTaken(amount);
  }

  get fitness() { return this.tracker.compute(); }

  // ── Rendu ─────────────────────────────────────────────────────────────────
  show(showRays = false) {
    if (this.hitFlash > 0) this.hitFlash--;
    let hit = this.hitFlash > 0 && frameCount % 4 < 2;

    // Rayons (mode debug / training)
    if (showRays) {
      push(); strokeWeight(1); noFill();
      for (let i = 0; i < this.rayCount; i++) {
        let a  = (TWO_PI / this.rayCount) * i + this.vel.heading();
        let d  = this._rayHits[i];
        let t  = d / RAY_LENGTH;
        stroke(lerpColor(color(255, 80, 80, 180), color(80, 255, 80, 60), t));
        line(this.pos.x, this.pos.y,
             this.pos.x + cos(a) * d,
             this.pos.y + sin(a) * d);
        fill(255, 80, 80, 160); noStroke();
        circle(this.pos.x + cos(a) * d, this.pos.y + sin(a) * d, 4);
      }
      pop();
    }

    // Ombre
    push(); noStroke(); fill(0, 0, 0, 60);
    ellipse(this.pos.x + 2, this.pos.y + 10, 26, 8); pop();

    push();
    translate(this.pos.x, this.pos.y - 4);
    rotate(this.angle);

    // Corps
    noStroke();
    fill(hit ? color(255,255,255,50) : color(180, 50, 50, 50));
    circle(0, 0, this.r * 2 + 4);
    fill(hit ? color(255,255,255) : color(160, 40, 40));
    circle(0, 0, this.r * 2);
    fill(hit ? color(255,255,255) : color(200, 60, 60));
    circle(0, 0, this.r * 1.2);

    // Œil (direction de visée)
    fill(hit ? color(200,255,200) : color(60, 255, 60));
    circle(this.r * 0.5, 0, 7);
    fill(0); circle(this.r * 0.5, 0, 3);

    // Canon
    stroke(hit ? 255 : color(80, 80, 80)); strokeWeight(4); strokeCap(ROUND);
    line(0, 0, this.r + 8, 0);

    pop();

    this.showHealthBar();

    if (Vehicle.debug) {
      push(); noFill(); strokeWeight(1);
      stroke(255, 80, 80, 100);
      circle(this.pos.x, this.pos.y, this.shootRange * 2);
      pop();
    }
  }
}

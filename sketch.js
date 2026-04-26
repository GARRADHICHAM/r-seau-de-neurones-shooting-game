// @ts-nocheck
// ─── NeuralShooter — sketch.js ───────────────────────────────────────────────
// Boucle principale p5.js.
//
// États :
//   'start'  → écran d'accueil
//   'train'  → entraînement neuro-évolutif (population de NeuroEnemies)
//   'combat' → combat contre les meilleurs cerveaux (optionnel: webcam)
//   'paused' → pause (T pour basculer)
//   'gameover'
// ─────────────────────────────────────────────────────────────────────────────

// ── Globals ──────────────────────────────────────────────────────────────────
let gameState = "start";
let gameMap;
let player;
let neuroEnemies = [];
let playerBullets = [];
let enemyBullets = [];

// Évolution
let evo;
let trainingUI;

// Génération courante (timeout auto)
const GEN_TIMEOUT = 1200; // frames (~20s à 60fps) avant de passer à la gen suivante
let genTimer = 0;

// ML5 HandPose (mode combat)
let ml5ctrl;
let useWebcam = false;

// Screen shake
let shakeFrames = 0;
let shakeAmt = 0;

// Affichage des rayons (debug)
let showRays = true;

// Condition d'arrêt
let trainingComplete = false;
const STOP_THRESHOLD = 150; // > 120 (survie passive seule = 1200×0.1) → exige au moins 1 touche

// ─────────────────────────────────────────────────────────────────────────────
function setup() {
  createCanvas(1000, 720);
  textFont("monospace");

  // Init map + player
  gameMap = new GameMap(MAP_GRID_1);
  player = new Player(80, 80);

  // Interface d'entraînement (panel DOM latéral)
  trainingUI = new TrainingUI();
  trainingUI.build();
  trainingUI.hide();

  // Callbacks UI
  trainingUI.onRestart(() => _startTraining());
  trainingUI.onSave(() => {
    let ok = evo ? evo.saveBest("neuroshooter") : false;
    trainingUI.flash('save', ok);
  });
  trainingUI.onLoad(() => _loadBestAndCombat());
  trainingUI.onCombat(() => _startCombat());

  // ML5 controller (instancié mais pas démarré)
  ml5ctrl = new ML5Controller();
}

// ─────────────────────────────────────────────────────────────────────────────
function draw() {
  if (gameState === "start") {
    _drawStart();
    return;
  }
  if (gameState === "paused") {
    _drawPaused();
    return;
  }
  if (gameState === "gameover") {
    _drawGameOver();
    return;
  }

  // ── Screen shake ──────────────────────────────────────────────────────────
  push();
  if (shakeFrames > 0) {
    shakeFrames--;
    translate(random(-shakeAmt, shakeAmt), random(-shakeAmt, shakeAmt));
  }

  // ── Fond + carte ──────────────────────────────────────────────────────────
  background(18, 20, 28);
  gameMap.update();
  gameMap.draw();

  // ── États ─────────────────────────────────────────────────────────────────
  if (gameState === "train") _updateTrain();
  if (gameState === "combat") _updateCombat();

  pop();

  // ── HUD global ────────────────────────────────────────────────────────────
  _drawHUD();
}

// ═══════════════════════════════════════════════════════════════════════════
// TRAINING MODE
// ═══════════════════════════════════════════════════════════════════════════

let _currentRayCount = 8; // conservé entre générations

function _startTraining() {
  gameState = "train";
  trainingComplete = false;
  trainingUI.show();

  let cfg = trainingUI.getConfig();
  _currentRayCount = cfg.rayCount;

  evo = new Evolution({
    popSize: cfg.popSize,
    mutationRate: cfg.mutationRate,
    mutationAmt: cfg.mutationAmt,
    eliteRatio: cfg.eliteRatio,
  });

  let brains = evo.init(cfg.topology);
  _spawnGeneration(brains, _currentRayCount);

  playerBullets = [];
  enemyBullets = [];
  player.health = player.maxHealth;
  player.pos = createVector(80, 80);
  genTimer = GEN_TIMEOUT;
}

function _spawnGeneration(brains, rayCount = _currentRayCount) {
  neuroEnemies = [];
  let positions = _enemySpawnPositions(brains.length);
  for (let i = 0; i < brains.length; i++) {
    neuroEnemies.push(
      new NeuroEnemy(positions[i].x, positions[i].y, player, brains[i], rayCount),
    );
  }
}

function _updateTrain() {
  genTimer--;

  // ── Joueur (WASD + souris) ────────────────────────────────────────────────
  player.handleInput();
  player.aimAt(mouseX, mouseY);
  player.update();
  _wallSlide(player);

  if (mouseIsPressed) player.shoot(playerBullets);

  // ── Ennemis ───────────────────────────────────────────────────────────────
  for (let e of neuroEnemies) {
    if (!e.alive) continue;
    e.applyBehaviors(gameMap, enemyBullets, neuroEnemies);
    e.update();
    _wallSlide(e);
    e.show(showRays);
  }

  // ── Balles joueur ─────────────────────────────────────────────────────────
  for (let i = playerBullets.length - 1; i >= 0; i--) {
    let b = playerBullets[i];
    b.update();
    b.show();
    b.hitsWall(gameMap);
    if (!b.alive) {
      playerBullets.splice(i, 1);
      continue;
    }
    for (let e of neuroEnemies) {
      if (!e.alive) continue;
      if (b.hitsEntity(e)) {
        e.takeDamage(b.damage);
        b.kill();
        playerBullets.splice(i, 1);
        _screenShake(3, 4);
        break;
      }
    }
  }

  // ── Balles ennemis ────────────────────────────────────────────────────────
  for (let i = enemyBullets.length - 1; i >= 0; i--) {
    let b = enemyBullets[i];
    b.update();
    b.show();
    b.hitsWall(gameMap);
    if (!b.alive) {
      enemyBullets.splice(i, 1);
      continue;
    }
    if (b.hitsEntity(player)) {
      player.takeDamage(b.damage);
      // Attribuer les dégâts infligés à l'ennemi le plus proche du point de tir
      let nearest = null,
        minD = Infinity;
      for (let e of neuroEnemies) {
        if (!e.alive) continue;
        let d = e.pos.dist(b.pos);
        if (d < minD) {
          minD = d;
          nearest = e;
        }
      }
      if (nearest) nearest.tracker.addDamageDealt(b.damage);
      b.kill();
      enemyBullets.splice(i, 1);
      _screenShake(5, 6);
    }
  }

  // ── Joueur + particules (show après mises à jour) ───────────────────────
  player.show();
  gameMap.drawParticles();
  player.showHUD();

  // ── Vie joueur ───────────────────────────────────────────────────────────
  if (player.health <= 0) {
    player.health = player.maxHealth;
    player.pos = createVector(80, 80);
  }

  // ── Condition de fin de génération ───────────────────────────────────────
  if (!trainingComplete) {
    let allDead = neuroEnemies.every((e) => !e.alive);
    if (allDead || genTimer <= 0) {
      _nextGeneration();
    }
  }

  // ── Stats UI ─────────────────────────────────────────────────────────────
  trainingUI.updateStats(evo, neuroEnemies, STOP_THRESHOLD);

  // ── Timer bar ─────────────────────────────────────────────────────────────
  if (!trainingComplete) _drawTimerBar();

  // ── Condition d'arrêt atteinte ────────────────────────────────────────────
  if (trainingComplete) _drawTrainingComplete();
}

function _nextGeneration() {
  let nextBrains = evo.nextGeneration(neuroEnemies);

  // Vérifier la condition d'arrêt APRÈS avoir calculé les scores
  if (evo.checkStop(neuroEnemies, STOP_THRESHOLD)) {
    trainingComplete = true;
    return; // ne pas spawner la prochaine génération
  }

  _spawnGeneration(nextBrains);
  playerBullets = [];
  enemyBullets = [];
  player.health = player.maxHealth;
  player.pos = createVector(80, 80);
  genTimer = GEN_TIMEOUT;
}

// ═══════════════════════════════════════════════════════════════════════════
// COMBAT MODE
// ═══════════════════════════════════════════════════════════════════════════

function _startCombat(brain = null) {
  gameState = "combat";
  trainingUI.hide();

  // Spawn 8 ennemis avec le meilleur cerveau (ou chargé)
  let bestBrain = brain || (evo ? evo.bestBrain : null);
  neuroEnemies = [];
  let positions = _enemySpawnPositions(8);
  for (let pos of positions) {
    let b = bestBrain ? bestBrain.copy() : null;
    neuroEnemies.push(new NeuroEnemy(pos.x, pos.y, player, b));
  }

  playerBullets = [];
  enemyBullets = [];
  player.health = player.maxHealth;
  player.pos = createVector(80, 80);
}

function _updateCombat() {
  // ── Contrôle joueur (WASD ou webcam) ─────────────────────────────────────
  let ctrl = ml5ctrl.getInput();

  player.handleInput(); // WASD toujours actif

  if (ctrl.active && useWebcam) {
    player.aimAt(ctrl.aimX, ctrl.aimY);
    if (ctrl.shoot) player.shoot(playerBullets);
  } else {
    player.aimAt(mouseX, mouseY);
    if (mouseIsPressed) player.shoot(playerBullets);
  }

  player.update();
  _wallSlide(player);

  // ── Ennemis ───────────────────────────────────────────────────────────────
  for (let e of neuroEnemies) {
    if (!e.alive) continue;
    e.applyBehaviors(gameMap, enemyBullets, neuroEnemies);
    e.update();
    _wallSlide(e);
    e.show(showRays);
  }

  // ── Balles joueur ─────────────────────────────────────────────────────────
  for (let i = playerBullets.length - 1; i >= 0; i--) {
    let b = playerBullets[i];
    b.update();
    b.show();
    b.hitsWall(gameMap);
    if (!b.alive) {
      playerBullets.splice(i, 1);
      continue;
    }
    for (let e of neuroEnemies) {
      if (!e.alive) continue;
      if (b.hitsEntity(e)) {
        e.takeDamage(b.damage);
        b.kill();
        playerBullets.splice(i, 1);
        _screenShake(3, 4);
        break;
      }
    }
  }

  // ── Balles ennemies ───────────────────────────────────────────────────────
  for (let i = enemyBullets.length - 1; i >= 0; i--) {
    let b = enemyBullets[i];
    b.update();
    b.show();
    b.hitsWall(gameMap);
    if (!b.alive) {
      enemyBullets.splice(i, 1);
      continue;
    }
    if (b.hitsEntity(player)) {
      player.takeDamage(b.damage);
      b.kill();
      enemyBullets.splice(i, 1);
      _screenShake(5, 6);
    }
  }

  // ── Joueur + particules ───────────────────────────────────────────────────
  player.show();
  gameMap.drawParticles();
  player.showHUD();

  // ── Mort du joueur ────────────────────────────────────────────────────────
  if (player.health <= 0) {
    gameState = "gameover";
    return;
  }

  // ── Tous ennemis morts → réapparitre ─────────────────────────────────────
  if (neuroEnemies.every((e) => !e.alive)) {
    _startCombat(evo ? evo.bestBrain : null);
  }

  // ── Debug webcam ─────────────────────────────────────────────────────────
  if (useWebcam) ml5ctrl.drawDebug();
}

// ═══════════════════════════════════════════════════════════════════════════
// ÉCRANS
// ═══════════════════════════════════════════════════════════════════════════

function _drawStart() {
  background(10, 14, 26);

  // Grille décorative
  stroke(20, 40, 80, 60);
  strokeWeight(1);
  for (let x = 0; x < width; x += 40) line(x, 0, x, height);
  for (let y = 0; y < height; y += 40) line(0, y, width, y);

  // Titre
  noStroke();
  fill(60, 140, 255);
  textSize(48);
  textAlign(CENTER, CENTER);
  text("NEURAL", width / 2, height / 2 - 80);
  fill(255, 80, 80);
  text("SHOOTER", width / 2, height / 2 - 30);

  fill(140, 180, 255);
  textSize(13);
  textAlign(CENTER, CENTER);
  text(
    "Neuro-Evolutionary Enemies  ·  HandPose Webcam Control",
    width / 2,
    height / 2 + 30,
  );

  // Boutons
  let bw = 180,
    bh = 38,
    gap = 16;
  let bx = width / 2 - bw / 2;
  let by1 = height / 2 + 80;
  let by2 = by1 + bh + gap;

  // Train
  _drawButton(
    bx,
    by1,
    bw,
    bh,
    "[ T ]  TRAIN NETWORK",
    mouseX >= bx && mouseX <= bx + bw && mouseY >= by1 && mouseY <= by1 + bh,
    color(20, 40, 100),
    color(60, 120, 255),
  );

  // Combat
  _drawButton(
    bx,
    by2,
    bw,
    bh,
    "[ C ]  COMBAT MODE",
    mouseX >= bx && mouseX <= bx + bw && mouseY >= by2 && mouseY <= by2 + bh,
    color(60, 10, 10),
    color(255, 80, 80),
  );

  // Raccourcis
  fill(80, 100, 140);
  textSize(10);
  textAlign(CENTER, CENTER);
  text(
    "O = toggle rays   V = toggle webcam   P = pause",
    width / 2,
    height - 24,
  );
}

function _drawPaused() {
  // Continue d'afficher le jeu derrière
  gameMap.draw();
  for (let e of neuroEnemies) if (e.alive) e.show();
  player.show();
  player.showHUD();

  // Overlay
  noStroke();
  fill(0, 0, 0, 140);
  rect(0, 0, width, height);

  fill(200, 220, 255);
  textSize(36);
  textAlign(CENTER, CENTER);
  text("PAUSE", width / 2, height / 2);
  fill(120, 140, 180);
  textSize(13);
  text("Appuie sur P pour reprendre", width / 2, height / 2 + 40);
}

function _drawGameOver() {
  background(10, 6, 12);
  fill(255, 60, 60);
  textSize(52);
  textAlign(CENTER, CENTER);
  text("GAME OVER", width / 2, height / 2 - 40);
  fill(180, 140, 200);
  textSize(14);
  text(
    "Entrée → rejouer  ·  T → re-train  ·  C → combat",
    width / 2,
    height / 2 + 20,
  );
}

function _drawHUD() {
  if (gameState !== "train" && gameState !== "combat") return;

  // Génération
  noStroke();
  fill(80, 180, 255);
  textSize(12);
  textAlign(LEFT, TOP);
  let stateLabel =
    gameState === "train" ? `GEN ${evo ? evo.generation : 0}` : "COMBAT";
  text(stateLabel, 10, 10);

  // Mode webcam
  if (useWebcam) {
    fill(80, 220, 80);
    textSize(10);
    textAlign(LEFT, TOP);
    text("📷 WEBCAM ON", 10, 28);
  }

  // Contrôles
  fill(60, 80, 120);
  textSize(9);
  textAlign(RIGHT, BOTTOM);
  text("O=rays  V=webcam  T=train  C=combat  P=pause", width - 10, height - 8);
}

function _drawTimerBar() {
  let ratio     = genTimer / GEN_TIMEOUT;
  let secsLeft  = ceil(genTimer / 60);
  let genLabel  = `GEN ${evo ? evo.generation : 0}`;
  let timeLabel = `${secsLeft}s`;

  let bw = 340, bh = 18;
  let bx = width / 2 - bw / 2;
  let by = 10;

  // Drop shadow
  noStroke(); fill(0, 0, 0, 100);
  rect(bx + 2, by + 2, bw, bh, 5);

  // Track
  fill(15, 22, 48);
  stroke(30, 60, 120); strokeWeight(1);
  rect(bx, by, bw, bh, 5);

  // Fill (red → green as time remains)
  noStroke();
  fill(lerpColor(color(200, 50, 50), color(50, 200, 90), ratio));
  if (ratio > 0) rect(bx, by, bw * ratio, bh, 5);

  // Subtle inner highlight
  noFill(); stroke(255, 255, 255, 18); strokeWeight(1);
  rect(bx + 1, by + 1, bw - 2, bh / 2 - 1, 4);

  // Labels
  noStroke();
  textSize(11); textAlign(LEFT, CENTER);
  fill(160, 200, 255);
  text(genLabel, bx + 8, by + bh / 2 + 1);

  textAlign(RIGHT, CENTER);
  fill(220, 220, 220);
  text(timeLabel, bx + bw - 8, by + bh / 2 + 1);

  textAlign(CENTER, CENTER);
}

function _drawTrainingComplete() {
  // Fond semi-transparent centré
  let bw = 360, bh = 130;
  let bx = width / 2 - bw / 2;
  let by = height / 2 - bh / 2;

  noStroke(); fill(0, 0, 0, 180);
  rect(bx - 6, by - 6, bw + 12, bh + 12, 10);

  // Bordure verte animée
  let pulse = 0.6 + sin(frameCount * 0.08) * 0.4;
  stroke(40, 220, 80, 200 * pulse); strokeWeight(2); noFill();
  rect(bx, by, bw, bh, 8);

  // Titre
  noStroke();
  fill(40, 220, 80);
  textSize(22); textAlign(CENTER, CENTER);
  text('✓ TRAINING COMPLETE', width / 2, by + 30);

  // Stats
  fill(180, 220, 180); textSize(11);
  text(
    `Génération ${evo.generation}  ·  Best fitness : ${evo.bestFitness.toFixed(1)}  ·  30%+ agents ≥ ${STOP_THRESHOLD}`,
    width / 2, by + 60
  );

  // Actions
  fill(120, 180, 255); textSize(11);
  text('[ C ] Lancer le combat  ·  [ ⬇ Save ] Sauvegarder le cerveau', width / 2, by + 90);

  // Faire clignoter le bouton Combat dans l'UI
  if (frameCount % 60 < 30) {
    let btn = trainingUI._buttons.combat;
    if (btn) btn.style('background', '#3a0a0a');
  } else {
    let btn = trainingUI._buttons.combat;
    if (btn) btn.style('background', '#301010');
  }
}

function _drawButton(x, y, w, h, label, hovered, col, borderCol) {
  noStroke();
  fill(hovered ? lerpColor(col, color(255), 0.15) : col);
  rect(x, y, w, h, 6);
  stroke(borderCol);
  strokeWeight(1);
  noFill();
  rect(x, y, w, h, 6);
  noStroke();
  fill(hovered ? color(255) : color(180, 200, 255));
  textSize(13);
  textAlign(CENTER, CENTER);
  text(label, x + w / 2, y + h / 2);
}

// ═══════════════════════════════════════════════════════════════════════════
// EVENTS
// ═══════════════════════════════════════════════════════════════════════════

function keyPressed() {
  SFX.init();

  // Start screen
  if (gameState === "start") {
    if (key === "T" || key === "t") {
      SFX.startMusic();
      _startTraining();
      return;
    }
    if (key === "C" || key === "c") {
      SFX.startMusic();
      _startCombat();
      return;
    }
  }

  // Universal
  if (key === "P" || key === "p") {
    if (gameState === "train" || gameState === "combat") {
      _prevState = gameState;
      gameState = "paused";
      trainingUI.hide();
    } else if (gameState === "paused") {
      gameState = _prevState || "train";
      if (gameState === "train") trainingUI.show();
    }
  }

  if (key === "O" || key === "o") showRays = !showRays;

  if (key === "V" || key === "v") {
    useWebcam = !useWebcam;
    useWebcam ? ml5ctrl.start() : ml5ctrl.stop();
  }

  if (key === "T" || key === "t") {
    if (gameState !== "start") {
      trainingUI.show();
      _startTraining();
    }
  }

  if (key === "C" || key === "c") {
    if (gameState !== "start") {
      _startCombat();
    }
  }

  if (key === "R" || key === "r") player.startReload();

  // GameOver
  if (gameState === "gameover") {
    if (keyCode === ENTER) {
      _startCombat();
    }
    if (key === "T" || key === "t") {
      _startTraining();
    }
  }
}

let _prevState = "train";

function mouseClicked() {
  if (gameState === "start") {
    let bw = 180,
      bh = 38,
      gap = 16;
    let bx = width / 2 - bw / 2;
    let by1 = height / 2 + 80;
    let by2 = by1 + bh + gap;

    if (
      mouseX >= bx &&
      mouseX <= bx + bw &&
      mouseY >= by1 &&
      mouseY <= by1 + bh
    ) {
      SFX.init();
      SFX.startMusic();
      _startTraining();
    }
    if (
      mouseX >= bx &&
      mouseX <= bx + bw &&
      mouseY >= by2 &&
      mouseY <= by2 + bh
    ) {
      SFX.init();
      SFX.startMusic();
      _startCombat();
    }
  }
}

// ═══════════════════════════════════════════════════════════════════════════
// HELPERS
// ═══════════════════════════════════════════════════════════════════════════

function _loadBestAndCombat() {
  let brain = NeuralNetwork.loadFromStorage("neuroshooter");
  if (brain) {
    _startCombat(brain);
  } else {
    console.warn("No saved brain found.");
  }
}

// Positions de spawn : tuiles sol valides, loin du joueur, mélangées
function _enemySpawnPositions(n) {
  let pts = gameMap.getSpawnPoints().filter(p => p.dist(player.pos) > 200);
  if (pts.length === 0) pts = gameMap.getSpawnPoints();

  // Fisher-Yates shuffle pour positions variées chaque génération
  for (let i = pts.length - 1; i > 0; i--) {
    let j = floor(random(i + 1));
    let tmp = pts[i]; pts[i] = pts[j]; pts[j] = tmp;
  }

  let out = [];
  for (let i = 0; i < n; i++) {
    out.push({ x: pts[i % pts.length].x, y: pts[i % pts.length].y });
  }
  return out;
}

// Slide le long du mur (évite que les entités se coincent)
function _wallSlide(entity) {
  if (!gameMap.isWallAtPixel(entity.pos.x, entity.pos.y)) return;
  // Recule d'un pas
  entity.pos.sub(entity.vel);
  // Essaie composante X
  let testX = createVector(entity.pos.x + entity.vel.x, entity.pos.y);
  if (!gameMap.isWallAtPixel(testX.x, testX.y)) {
    entity.pos.set(testX);
  } else {
    // Essaie composante Y
    let testY = createVector(entity.pos.x, entity.pos.y + entity.vel.y);
    if (!gameMap.isWallAtPixel(testY.x, testY.y)) {
      entity.pos.set(testY);
    }
  }
  entity.vel.set(0, 0);
}

function _screenShake(frames, amt) {
  shakeFrames = max(shakeFrames, frames);
  shakeAmt = max(shakeAmt, amt);
  if (shakeFrames <= 0) shakeAmt = 0;
}

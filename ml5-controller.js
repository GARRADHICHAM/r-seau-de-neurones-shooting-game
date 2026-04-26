// ─── ML5Controller ────────────────────────────────────────────────────────────
// Contrôle du joueur via webcam + HandPose (ml5.js).
//
// Mapping :
//   • Position du bout de l'index → curseur de visée
//   • Main fermée (poing) → tir
//   • Toute main détectée → override des entrées clavier si activé
//
// Usage :
//   let ctrl = new ML5Controller();
//   ctrl.start();                         // démarre la caméra + HandPose
//   ctrl.stop();                          // arrête tout
//   let info = ctrl.getInput();           // {aimX, aimY, shoot, active}
// ─────────────────────────────────────────────────────────────────────────────

class ML5Controller {
  constructor() {
    this._capture  = null;     // p5 capture element
    this._handpose = null;     // ml5 HandPose
    this._hands    = [];       // résultats bruts ml5
    this._running  = false;

    // Valeurs lissées (lerp) pour éviter les saccades
    this._aimX  = width  / 2;
    this._aimY  = height / 2;
    this._fist  = false;

    // Affichage debug du flux caméra
    this.showVideo = true;
  }

  // ── Lance la webcam + HandPose ────────────────────────────────────────────
  start() {
    if (this._running) return;

    this._capture = createCapture(VIDEO);
    this._capture.size(320, 240);
    this._capture.hide(); // on dessine manuellement

    // ml5 HandPose (détection unique de main)
    this._handpose = ml5.handPose(this._capture, { maxHands: 1 }, () => {
      console.log('HandPose ready');
    });
    this._handpose.on('predict', results => {
      this._hands = results;
      this._processHands(results);
    });

    this._running = true;
    console.log('ML5Controller: started');
  }

  // ── Arrête la webcam ──────────────────────────────────────────────────────
  stop() {
    if (!this._running) return;
    if (this._capture) {
      this._capture.remove();
      this._capture = null;
    }
    this._handpose = null;
    this._hands    = [];
    this._running  = false;
    console.log('ML5Controller: stopped');
  }

  // ── Retourne l'état courant du contrôleur ────────────────────────────────
  // active = false si aucune main n'est détectée → le jeu utilise WASD/souris
  getInput() {
    return {
      aimX:   this._aimX,
      aimY:   this._aimY,
      shoot:  this._fist,
      active: this._running && this._hands.length > 0,
    };
  }

  // ── Dessine le flux caméra + repères en overlay ───────────────────────────
  drawDebug() {
    if (!this._running || !this._capture) return;

    let vw = 160, vh = 120;
    let vx = 8,   vy = height - vh - 8;

    push();
    // Fond
    noStroke(); fill(0, 0, 0, 160);
    rect(vx - 4, vy - 4, vw + 8, vh + 8, 6);

    // Image miroir (plus naturel pour l'utilisateur)
    translate(vx + vw, vy);
    scale(-1, 1);
    image(this._capture, 0, 0, vw, vh);
    scale(-1, 1);
    translate(-(vx + vw), -vy);

    // Repères main
    for (let hand of this._hands) {
      let kps = hand.keypoints || hand.landmarks;
      if (!kps) continue;
      for (let kp of kps) {
        let px = vx + vw  - (kp.x / 640) * vw;
        let py = vy        + (kp.y / 480) * vh;
        noStroke(); fill(80, 220, 80, 180);
        circle(px, py, 3);
      }
    }

    // Label
    noStroke(); fill(80, 180, 255);
    textSize(9); textAlign(LEFT, TOP);
    text('📷 HandPose', vx, vy - 14);
    if (this._fist) {
      fill(255, 80, 80);
      text('SHOOT', vx + 80, vy - 14);
    }
    pop();
  }

  // ── Traitement interne des prédictions ml5 ────────────────────────────────
  _processHands(hands) {
    if (!hands || hands.length === 0) return;

    let hand = hands[0];
    let kps  = hand.keypoints || hand.landmarks;
    if (!kps || kps.length < 9) return;

    // Index fingertip = keypoint 8
    let tip = kps[8];
    // Caméra 640×480 → canvas (miroir horizontal)
    let tx = map(tip.x, 0, 640, width,  0);
    let ty = map(tip.y, 0, 480, 0, height);

    // Lerp pour lisser
    this._aimX = lerp(this._aimX, tx, 0.25);
    this._aimY = lerp(this._aimY, ty, 0.25);

    // Détection poing : tous les fingertips proches de la paume
    //   keypoints : 0=poignet, 4=pouce, 8=index, 12=majeur, 16=annulaire, 20=auriculaire
    let palm = kps[0];
    let tips = [kps[4], kps[8], kps[12], kps[16], kps[20]];
    let palmDist = tips.reduce((s, t) => {
      let dx = t.x - palm.x, dy = t.y - palm.y;
      return s + Math.sqrt(dx * dx + dy * dy);
    }, 0) / 5;

    this._fist = palmDist < 60; // seuil empirique
  }
}

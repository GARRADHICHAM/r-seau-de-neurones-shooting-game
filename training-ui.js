// ─── TrainingUI ───────────────────────────────────────────────────────────────
// Panneau latéral de contrôle (sliders + stats) affiché en mode entraînement.
// Dépend de : p5.js global mode
// ─────────────────────────────────────────────────────────────────────────────

class TrainingUI {
  constructor() {
    // Topologie du réseau (modifiable par sliders)
    this.topology = {
      inputSize:    INPUT_SIZE,   // fixe — défini dans neuroenemy.js
      hiddenLayers: 2,
      hiddenSize:   8,
      outputSize:   3,            // fixe
      activation:   'sigmoid',
    };

    // Paramètres évolutifs
    this.popSize      = 20;
    this.mutationRate = 0.10;
    this.mutationAmt  = 0.30;
    this.eliteRatio   = 0.20;

    // Contrôles HTML créés une seule fois dans setup()
    this._built = false;
    this._sliders  = {};
    this._labels   = {};
    this._selects  = {};
    this._buttons  = {};
  }

  // ── Crée les éléments DOM (à appeler une seule fois depuis setup()) ──────
  build() {
    if (this._built) return;
    this._built = true;

    const panel = this._panel = createElement('div');
    panel.id('training-panel');
    panel.style('position',       'fixed');
    panel.style('top',            '10px');
    panel.style('right',          '10px');
    panel.style('width',          '220px');
    panel.style('background',     'rgba(8,14,30,0.92)');
    panel.style('border',         '1px solid rgba(40,100,200,0.5)');
    panel.style('border-radius',  '8px');
    panel.style('padding',        '12px');
    panel.style('font-family',    'monospace');
    panel.style('font-size',      '11px');
    panel.style('color',          '#a0c0ff');
    panel.style('z-index',        '1000');
    panel.style('user-select',    'none');

    // Titre
    let title = createElement('div', '⚙ NEURAL TRAINING');
    title.style('font-size', '12px');
    title.style('color', '#60a0ff');
    title.style('margin-bottom', '10px');
    title.style('letter-spacing', '1px');
    title.parent(panel);

    // ── Sliders ─────────────────────────────────────────────────────────────
    this._addSlider(panel, 'rayCount',     'Input Rays',     4, 16, 8,                          2);
    this._addSlider(panel, 'hiddenLayers', 'Hidden Layers',  1,  4, this.topology.hiddenLayers, 1);
    this._addSlider(panel, 'hiddenSize',   'Neurons/Layer',  4, 32, this.topology.hiddenSize,   1);
    this._addSlider(panel, 'popSize',      'Pop. Size',      5, 60, this.popSize,               1);
    this._addSlider(panel, 'mutRate',      'Mutation Rate', 0.01, 0.5, this.mutationRate,       0.01);
    this._addSlider(panel, 'mutAmt',       'Mutation Amt',  0.05, 1.0, this.mutationAmt,        0.05);
    this._addSlider(panel, 'eliteRatio',   'Elite Ratio',   0.05, 0.5, this.eliteRatio,         0.05);

    // ── Activation function ──────────────────────────────────────────────────
    let actLabel = createElement('div', 'Activation');
    actLabel.style('margin-top', '6px');
    actLabel.parent(panel);

    let actSel = createSelect();
    actSel.option('sigmoid');
    actSel.option('relu');
    actSel.option('tanh');
    actSel.selected('sigmoid');
    actSel.style('width', '100%');
    actSel.style('background', '#0a1428');
    actSel.style('color', '#a0c0ff');
    actSel.style('border', '1px solid #1a3060');
    actSel.style('margin-top', '2px');
    actSel.style('padding', '2px');
    actSel.parent(panel);
    this._selects.activation = actSel;

    // Séparateur
    let sep = createElement('hr');
    sep.style('border-color', 'rgba(40,100,200,0.3)');
    sep.style('margin', '10px 0');
    sep.parent(panel);

    // ── Boutons ──────────────────────────────────────────────────────────────
    this._addButton(panel, 'restart', '↺ Restart Evolution',  '#1a3060');
    this._addButton(panel, 'save',    '⬇ Save Best Brain',    '#103020');
    this._addButton(panel, 'load',    '⬆ Load Brain',         '#201040');
    this._addButton(panel, 'combat',  '▶ Combat Mode',         '#301010');

    // Séparateur
    let sep2 = createElement('hr');
    sep2.style('border-color', 'rgba(40,100,200,0.3)');
    sep2.style('margin', '10px 0');
    sep2.parent(panel);

    // ── Stats (mis à jour par updateStats) ───────────────────────────────────
    this._statsDiv = createElement('div', '');
    this._statsDiv.style('line-height', '1.7');
    this._statsDiv.style('font-size', '11px');
    this._statsDiv.parent(panel);

    // ── Légende des sliders (ajustement topologie) ───────────────────────────
    let note = createElement('div', '⚡ Restart to apply topology changes');
    note.style('font-size', '9px');
    note.style('color', 'rgba(100,140,255,0.5)');
    note.style('margin-top', '8px');
    note.parent(panel);
  }

  // ── Mise à jour des stats affichées ──────────────────────────────────────
  updateStats(evo, agents, stopThreshold = 100) {
    if (!this._statsDiv) return;
    let alive   = agents.filter(a => a.alive).length;
    let passing = agents.filter(a => a.fitness >= stopThreshold).length;
    let pct     = agents.length > 0 ? Math.round((passing / agents.length) * 100) : 0;
    let stopCol = pct >= 30 ? '#40e060' : pct >= 15 ? '#e0c040' : '#e04040';

    let html = `
      <div style="color:#60d0ff">Generation</div>
      <div style="font-size:16px;color:#fff;font-weight:bold">${evo.generation}</div>
      <div style="margin-top:4px;color:#60d0ff">Best fitness</div>
      <div>${evo.bestFitness.toFixed(1)}</div>
      <div style="margin-top:2px;color:#60d0ff">Avg fitness</div>
      <div>${evo.avgFitness.toFixed(1)}</div>
      <div style="margin-top:4px;color:#60d0ff">Alive</div>
      <div>${alive} / ${agents.length}</div>
      <div style="margin-top:4px;color:#60d0ff">Stop cond. (fitness≥${stopThreshold})</div>
      <div style="color:${stopCol};font-weight:bold">${pct}% <span style="font-weight:normal;color:#a0c0ff">/ 30% needed</span></div>
    `;
    this._statsDiv.html(html);
  }

  // ── Lire les valeurs courantes des sliders → objet config ────────────────
  getConfig() {
    let rayCount     = this._sliders.rayCount     ? int(this._sliders.rayCount.value())     : 8;
    let hiddenLayers = this._sliders.hiddenLayers ? int(this._sliders.hiddenLayers.value()) : this.topology.hiddenLayers;
    let hiddenSize   = this._sliders.hiddenSize   ? int(this._sliders.hiddenSize.value())   : this.topology.hiddenSize;
    let activation   = this._selects.activation   ? this._selects.activation.value()        : 'sigmoid';
    let popSize      = this._sliders.popSize       ? int(this._sliders.popSize.value())      : this.popSize;
    let mutRate      = this._sliders.mutRate       ? float(this._sliders.mutRate.value())    : this.mutationRate;
    let mutAmt       = this._sliders.mutAmt        ? float(this._sliders.mutAmt.value())     : this.mutationAmt;
    let eliteRatio   = this._sliders.eliteRatio    ? float(this._sliders.eliteRatio.value()) : this.eliteRatio;

    return {
      rayCount,
      topology: { inputSize: rayCount + 6, hiddenLayers, hiddenSize, outputSize: 3, activation },
      popSize,
      mutationRate: mutRate,
      mutationAmt:  mutAmt,
      eliteRatio,
    };
  }

  // ── Callbacks — assigner depuis sketch.js ────────────────────────────────
  onRestart(fn) { if (this._buttons.restart) this._buttons.restart.mousePressed(fn); }
  onSave(fn)    { if (this._buttons.save)    this._buttons.save.mousePressed(fn); }
  onLoad(fn)    { if (this._buttons.load)    this._buttons.load.mousePressed(fn); }
  onCombat(fn)  { if (this._buttons.combat)  this._buttons.combat.mousePressed(fn); }

  // ── Feedback visuel sur un bouton (flash vert ou rouge) ──────────────────
  flash(key, ok = true) {
    let btn = this._buttons[key];
    if (!btn) return;
    let col = ok ? '#1a5c30' : '#5c1a1a';
    let msg = ok ? '✓ Saved' : '✗ No brain yet';
    let orig = btn.elt.textContent;
    btn.style('background', col);
    btn.elt.textContent = msg;
    setTimeout(() => {
      btn.style('background', ok ? '#103020' : '#201040');
      btn.elt.textContent = orig;
    }, 1800);
  }

  // ── Afficher / masquer le panneau ────────────────────────────────────────
  show() { if (this._panel) this._panel.style('display', 'block'); }
  hide() { if (this._panel) this._panel.style('display', 'none'); }

  // ── Helpers ──────────────────────────────────────────────────────────────
  _addSlider(parent, key, label, min, max, val, step) {
    let lbl = createElement('div', `${label}: <span id="lbl-${key}">${val}</span>`);
    lbl.style('margin-top', '5px');
    lbl.parent(parent);

    let sl = createSlider(min, max, val, step);
    sl.style('width', '100%');
    sl.style('margin', '2px 0 0 0');
    sl.parent(parent);

    // Mise à jour du label en temps réel
    sl.input(() => {
      let span = select(`#lbl-${key}`);
      if (span) span.html(parseFloat(sl.value()).toFixed(step < 0.1 ? 2 : 0));
    });

    this._sliders[key] = sl;
  }

  _addButton(parent, key, label, bg) {
    let btn = createButton(label);
    btn.style('width', '100%');
    btn.style('margin-top', '4px');
    btn.style('padding', '5px 0');
    btn.style('background', bg);
    btn.style('color', '#a0c0ff');
    btn.style('border', '1px solid rgba(60,120,220,0.4)');
    btn.style('border-radius', '4px');
    btn.style('cursor', 'pointer');
    btn.style('font-family', 'monospace');
    btn.style('font-size', '11px');
    btn.parent(parent);
    this._buttons[key] = btn;
  }
}

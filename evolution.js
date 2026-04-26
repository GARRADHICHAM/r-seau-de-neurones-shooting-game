// ─── Evolution ────────────────────────────────────────────────────────────────
// Algorithme neuro-évolutif (algorithme génétique sur les poids du réseau).
//
// Usage :
//   let evo = new Evolution({ popSize: 30, mutationRate: 0.1, eliteRatio: 0.2 });
//   evo.init(topology);                   // crée la population initiale
//   // ... laisser les agents vivre et accumuler du fitness ...
//   let nextPop = evo.nextGeneration(agents);  // → nouveaux NeuralNetwork[]
// ─────────────────────────────────────────────────────────────────────────────

class Evolution {
  constructor(cfg = {}) {
    this.popSize      = cfg.popSize      ?? 30;
    this.mutationRate = cfg.mutationRate ?? 0.10;
    this.mutationAmt  = cfg.mutationAmt  ?? 0.30;
    this.eliteRatio   = cfg.eliteRatio   ?? 0.20; // fraction des meilleurs conservés intacts
    this.generation   = 0;

    // Stats
    this.bestFitness  = 0;
    this.avgFitness   = 0;
    this.bestBrain    = null;

    // History (pour graphique)
    this.history = []; // [{gen, best, avg}]

    // Stop condition
    this.stopCondition = cfg.stopCondition ?? null; // fn(agents) → bool
  }

  // Crée la population initiale de cerveaux
  init(topology) {
    this._topology = topology;
    return Array.from({ length: this.popSize }, () =>
      new NeuralNetwork(
        topology.inputSize,
        topology.hiddenLayers,
        topology.hiddenSize,
        topology.outputSize,
        topology.activation
      )
    );
  }

  // Reconfigure la topologie (quand les sliders changent) — recrée la population
  reset(topology) {
    this.generation  = 0;
    this.bestFitness = 0;
    this.avgFitness  = 0;
    this.bestBrain   = null;
    this.history     = [];
    return this.init(topology);
  }

  // Génère la population suivante à partir des agents courants (avec leur fitness)
  // agents : tableau de { brain: NeuralNetwork, fitness: number }
  nextGeneration(agents) {
    this.generation++;

    // Trier par fitness décroissant
    agents.sort((a, b) => b.fitness - a.fitness);

    // Stats
    this.bestFitness = agents[0].fitness;
    this.avgFitness  = agents.reduce((s, a) => s + a.fitness, 0) / agents.length;
    this.bestBrain   = agents[0].brain.copy();
    this.history.push({ gen: this.generation, best: this.bestFitness, avg: this.avgFitness });

    // Élites — conservés intacts
    let eliteCount = max(1, floor(this.popSize * this.eliteRatio));
    let nextPop = agents.slice(0, eliteCount).map(a => a.brain.copy());

    // Sélection par roulette pondérée pour le reste
    let totalFit = agents.reduce((s, a) => s + max(0, a.fitness), 0);

    while (nextPop.length < this.popSize) {
      let parentA = this._rouletteSelect(agents, totalFit);
      let parentB = this._rouletteSelect(agents, totalFit);
      let child   = parentA.crossover(parentB);
      child.mutate(this.mutationRate, this.mutationAmt);
      nextPop.push(child);
    }

    return nextPop;
  }

  // Sélection par roulette (fitness proportionnelle)
  _rouletteSelect(agents, totalFit) {
    if (totalFit <= 0) return agents[floor(random(agents.length))].brain;
    let r = random(totalFit);
    let sum = 0;
    for (let a of agents) {
      sum += max(0, a.fitness);
      if (sum >= r) return a.brain;
    }
    return agents[agents.length - 1].brain;
  }

  // Vérifie la condition d'arrêt
  // Par défaut : 30% des agents ont un fitness > threshold
  checkStop(agents, threshold = 100) {
    if (this.stopCondition) return this.stopCondition(agents);
    let passing = agents.filter(a => a.fitness >= threshold).length;
    return (passing / agents.length) >= 0.3;
  }

  // Exporte le meilleur cerveau (localStorage)
  saveBest(name) {
    if (this.bestBrain) {
      this.bestBrain.saveToStorage(name);
      return true;
    }
    return false;
  }
}

// ─── FitnessTracker ───────────────────────────────────────────────────────────
// Attaché à chaque agent — calcule son fitness en temps réel.
class FitnessTracker {
  constructor() {
    this.reset();
  }

  reset() {
    this.damageDealt    = 0;
    this.survivalFrames = 0;
    this.damageTaken    = 0;
    this.kills          = 0;
  }

  update(alive) {
    if (alive) this.survivalFrames++;
  }

  addDamageDealt(d)  { this.damageDealt += d; }
  addDamageTaken(d)  { this.damageTaken += d; }
  addKill()          { this.kills++; }

  // Fitness = dégâts infligés × 3 + survie × 0.1 - dégâts reçus × 0.5 + kills × 50
  compute() {
    return this.damageDealt * 3
         + this.survivalFrames * 0.1
         - this.damageTaken * 0.5
         + this.kills * 50;
  }
}

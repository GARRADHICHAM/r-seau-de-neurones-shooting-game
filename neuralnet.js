// ─── Matrix ───────────────────────────────────────────────────────────────────
class Matrix {
  constructor(rows, cols) {
    this.rows = rows;
    this.cols = cols;
    this.data = Array.from({ length: rows }, () => Array(cols).fill(0));
  }

  randomize() {
    this.data = this.data.map(row => row.map(() => random(-1, 1)));
    return this;
  }

  static fromArray(arr) {
    let m = new Matrix(arr.length, 1);
    m.data = arr.map(v => [v]);
    return m;
  }

  toArray() {
    return this.data.flat();
  }

  map(fn) {
    let result = new Matrix(this.rows, this.cols);
    result.data = this.data.map((row, i) => row.map((v, j) => fn(v, i, j)));
    return result;
  }

  add(other) {
    let result = new Matrix(this.rows, this.cols);
    result.data = this.data.map((row, i) =>
      row.map((v, j) => v + (other instanceof Matrix ? other.data[i][j] : other))
    );
    return result;
  }

  static multiply(a, b) {
    if (a.cols !== b.rows) throw new Error(`Matrix dimension mismatch: ${a.cols} vs ${b.rows}`);
    let result = new Matrix(a.rows, b.cols);
    result.data = result.data.map((row, i) =>
      row.map((_, j) => a.data[i].reduce((sum, v, k) => sum + v * b.data[k][j], 0))
    );
    return result;
  }

  static transpose(m) {
    let result = new Matrix(m.cols, m.rows);
    result.data = result.data.map((row, i) => row.map((_, j) => m.data[j][i]));
    return result;
  }

  copy() {
    let m = new Matrix(this.rows, this.cols);
    m.data = this.data.map(row => [...row]);
    return m;
  }

  save() {
    return { rows: this.rows, cols: this.cols, data: this.data.map(r => [...r]) };
  }

  static load(obj) {
    let m = new Matrix(obj.rows, obj.cols);
    m.data = obj.data.map(r => [...r]);
    return m;
  }
}

// ─── Activation functions ─────────────────────────────────────────────────────
const Activation = {
  sigmoid: {
    fn:   x => 1 / (1 + Math.exp(-x)),
    name: 'sigmoid',
  },
  relu: {
    fn:   x => Math.max(0, x),
    name: 'relu',
  },
  tanh: {
    fn:   x => Math.tanh(x),
    name: 'tanh',
  },
};

// ─── NeuralNetwork ────────────────────────────────────────────────────────────
// Fully-connected feed-forward network.
// Architecture : inputSize → [hiddenSize × hiddenLayers] → outputSize
//
// Usage :
//   let brain = new NeuralNetwork(14, 2, 8, 3, 'sigmoid');
//   let outputs = brain.predict([...inputs]);   // → array of outputs
//   let child   = brain.crossover(other);
//   child.mutate(0.1, 0.3);
class NeuralNetwork {
  constructor(inputSize, hiddenLayers, hiddenSize, outputSize, activation = 'sigmoid') {
    this.inputSize   = inputSize;
    this.hiddenLayers = hiddenLayers;
    this.hiddenSize  = hiddenSize;
    this.outputSize  = outputSize;
    this.activation  = activation;

    this._buildLayers();
    this.fitness = 0;
  }

  _buildLayers() {
    this.weights = [];
    this.biases  = [];

    // Input → first hidden
    this.weights.push(new Matrix(this.hiddenSize, this.inputSize).randomize());
    this.biases.push(new Matrix(this.hiddenSize, 1).randomize());

    // Hidden → hidden
    for (let i = 1; i < this.hiddenLayers; i++) {
      this.weights.push(new Matrix(this.hiddenSize, this.hiddenSize).randomize());
      this.biases.push(new Matrix(this.hiddenSize, 1).randomize());
    }

    // Last hidden → output
    this.weights.push(new Matrix(this.outputSize, this.hiddenSize).randomize());
    this.biases.push(new Matrix(this.outputSize, 1).randomize());
  }

  // Forward pass — returns array of output values
  predict(inputArray) {
    let act = Activation[this.activation]?.fn || Activation.sigmoid.fn;
    let current = Matrix.fromArray(inputArray);

    for (let i = 0; i < this.weights.length; i++) {
      current = Matrix.multiply(this.weights[i], current);
      current = current.add(this.biases[i]);
      current = current.map(act);
    }

    return current.toArray();
  }

  // Deep copy
  copy() {
    let nn = new NeuralNetwork(
      this.inputSize, this.hiddenLayers, this.hiddenSize,
      this.outputSize, this.activation
    );
    nn.weights = this.weights.map(w => w.copy());
    nn.biases  = this.biases.map(b => b.copy());
    nn.fitness = 0;
    return nn;
  }

  // Gaussian mutation — randomly perturbs weights
  mutate(rate = 0.1, amount = 0.3) {
    const mutW = m => m.map(v =>
      Math.random() < rate ? v + randomGaussian() * amount : v
    );
    this.weights = this.weights.map(mutW);
    this.biases  = this.biases.map(mutW);
  }

  // Single-point crossover between two parents
  crossover(other) {
    let child = this.copy();
    for (let l = 0; l < child.weights.length; l++) {
      child.weights[l].data = child.weights[l].data.map((row, i) =>
        row.map((v, j) => Math.random() < 0.5 ? v : other.weights[l].data[i][j])
      );
      child.biases[l].data = child.biases[l].data.map((row, i) =>
        row.map((v, j) => Math.random() < 0.5 ? v : other.biases[l].data[i][j])
      );
    }
    return child;
  }

  // Serialise to plain object (for localStorage / JSON)
  save() {
    return {
      inputSize:    this.inputSize,
      hiddenLayers: this.hiddenLayers,
      hiddenSize:   this.hiddenSize,
      outputSize:   this.outputSize,
      activation:   this.activation,
      weights:      this.weights.map(w => w.save()),
      biases:       this.biases.map(b => b.save()),
    };
  }

  static load(obj) {
    let nn = new NeuralNetwork(
      obj.inputSize, obj.hiddenLayers, obj.hiddenSize,
      obj.outputSize, obj.activation
    );
    nn.weights = obj.weights.map(Matrix.load);
    nn.biases  = obj.biases.map(Matrix.load);
    return nn;
  }

  // Save to localStorage under a given name
  saveToStorage(name) {
    localStorage.setItem('brain_' + name, JSON.stringify(this.save()));
    console.log(`Brain "${name}" saved.`);
  }

  static loadFromStorage(name) {
    let raw = localStorage.getItem('brain_' + name);
    if (!raw) { console.warn(`No brain "${name}" found.`); return null; }
    return NeuralNetwork.load(JSON.parse(raw));
  }

  static listSaved() {
    return Object.keys(localStorage)
      .filter(k => k.startsWith('brain_'))
      .map(k => k.replace('brain_', ''));
  }
}

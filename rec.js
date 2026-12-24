/* 마이크 소리를 그대로 모아 화면으로 보낸다 */
class Rec extends AudioWorkletProcessor { constructor() { super(); this.b = new Float32Array(2048); this.n = 0; this.t = 0; } process(i) { const c = i[0] && i[0][0]; if (c) { if (!this.n) this.t = currentFrame; this.b.set(c, this.n); this.n += c.length; if (this.n >= 2048) { this.port.postMessage({ f: this.t, d: this.b.slice(0) }); this.n = 0; } } return true; } }
registerProcessor('rec', Rec);

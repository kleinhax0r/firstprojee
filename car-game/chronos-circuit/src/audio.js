export class Sound {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.ready = false;
  }
  init() {
    if (this.ready) { this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    const ctx = this.ctx;
    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.32;
    this.master.connect(ctx.destination);

    // Engine: two detuned oscillators through a lowpass filter
    this.engFilter = ctx.createBiquadFilter();
    this.engFilter.type = 'lowpass';
    this.engFilter.frequency.value = 500;
    this.engGain = ctx.createGain();
    this.engGain.gain.value = 0.0;
    this.engFilter.connect(this.engGain);
    this.engGain.connect(this.master);
    this.osc1 = ctx.createOscillator();
    this.osc1.type = 'sawtooth';
    this.osc2 = ctx.createOscillator();
    this.osc2.type = 'triangle';
    const g2 = ctx.createGain(); g2.gain.value = 0.55;
    this.osc1.connect(this.engFilter);
    this.osc2.connect(g2); g2.connect(this.engFilter);
    this.osc1.start(); this.osc2.start();

    // Noise buffer for tire drift / collision
    const len = ctx.sampleRate * 2;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    this.noiseBuf = buf;
    this.driftSrc = ctx.createBufferSource();
    this.driftSrc.buffer = buf; this.driftSrc.loop = true;
    this.driftFilter = ctx.createBiquadFilter();
    this.driftFilter.type = 'bandpass'; this.driftFilter.frequency.value = 1400; this.driftFilter.Q.value = 1.2;
    this.driftGain = ctx.createGain(); this.driftGain.gain.value = 0;
    this.driftSrc.connect(this.driftFilter); this.driftFilter.connect(this.driftGain); this.driftGain.connect(this.master);
    this.driftSrc.start();
    this.ready = true;
  }
  toggleMute() {
    this.muted = !this.muted;
    if (this.master) this.master.gain.value = this.muted ? 0 : 0.32;
    return this.muted;
  }
  setEngine(speed, boosting, drift, active) {
    if (!this.ready) return;
    const t = this.ctx.currentTime;
    const base = 48 + Math.abs(speed) * 3.5 + (boosting ? 35 : 0);
    this.osc1.frequency.setTargetAtTime(base, t, 0.04);
    this.osc2.frequency.setTargetAtTime(base * 1.5, t, 0.04);
    this.engFilter.frequency.setTargetAtTime(320 + Math.abs(speed) * 18 + (boosting ? 700 : 0), t, 0.05);
    this.engGain.gain.setTargetAtTime(active ? (0.11 + Math.min(0.14, Math.abs(speed) * 0.0016)) : 0, t, 0.08);
    this.driftGain.gain.setTargetAtTime(active ? drift * 0.16 : 0, t, 0.05);
  }
  tone(freq, dur = 0.18, type = 'sine', vol = 0.35, slideTo = null) {
    if (!this.ready || this.muted) return;
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g); g.connect(this.master);
    o.start(t); o.stop(t + dur + 0.02);
  }
  beep(go = false) { this.tone(go ? 880 : 440, go ? 0.45 : 0.16, 'square', 0.22); }
  portal() {
    this.tone(180, 0.7, 'sine', 0.32, 720);
    this.tone(270, 0.75, 'triangle', 0.22, 1080);
    setTimeout(() => this.tone(660, 0.5, 'sine', 0.2, 330), 120);
  }
  crash() {
    if (!this.ready || this.muted) return;
    const t = this.ctx.currentTime;
    const s = this.ctx.createBufferSource(); s.buffer = this.noiseBuf;
    const f = this.ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 600;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.3, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
    s.connect(f); f.connect(g); g.connect(this.master);
    s.start(t); s.stop(t + 0.18);
  }
  finish() {
    [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => this.tone(f, 0.35, 'triangle', 0.26), i * 110));
  }
}

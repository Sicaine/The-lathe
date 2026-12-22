/** All sounds are synthesised, nothing is loaded. */
export class Sound {
  constructor() { this.on = true; this.ctx = null; }
  /** Browsers only allow audio after a user gesture. */
  unlock() {
    if (this.ctx) { this.ctx.resume(); return; }
    const C = window.AudioContext; if (!C) return;
    const c = this.ctx = new C();
    this.out = c.createGain(); this.out.gain.value = this.on ? 0.7 : 0;
    const comp = c.createDynamicsCompressor(); this.out.connect(comp).connect(c.destination);
    const len = c.sampleRate * 2, buf = c.createBuffer(1, len, c.sampleRate), d = buf.getChannelData(0); for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    this.noise = buf;
    const src = () => { const s = c.createBufferSource(); s.buffer = buf; s.loop = true; s.start(); return s; };
    const gain = (v = 0) => { const g = c.createGain(); g.gain.value = v; return g; };
    const filt = (type, f, q = 1) => { const b = c.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; return b; };
    const osc = (type, f) => { const o = c.createOscillator(); o.type = type; o.frequency.value = f; o.start(); return o; };
    // motor and gears
    this.mg = gain(); this.m1 = osc('sawtooth', 50); this.m2 = osc('triangle', 200); this.gearF = filt('lowpass', 420, 0.8); const g2 = this.g2 = gain(0.25);
    this.m1.connect(this.gearF); this.m2.connect(g2).connect(this.gearF); this.gearF.connect(this.mg).connect(this.out);
    this.airG = gain(); src().connect(filt('bandpass', 700, 0.5)).connect(this.airG).connect(this.out);
    // cutting: hiss of the chip, amplitude modulated once per turn, plus squeal
    this.cutG = gain(); this.cutF = filt('bandpass', 2600, 0.9); this.am = gain(1); src().connect(this.cutF).connect(this.am).connect(this.cutG).connect(this.out);
    this.lfo = osc('sine', 5); this.lfoG = gain(0.2); this.lfo.connect(this.lfoG).connect(this.am.gain);
    this.sqG = gain(); this.sq = osc('sawtooth', 930); this.sq2 = osc('square', 1387); const sf = filt('bandpass', 1500, 2.5); this.sq.connect(sf); this.sq2.connect(sf); sf.connect(this.sqG).connect(this.out);
    this.coolG = gain(); src().connect(filt('highpass', 3800)).connect(this.coolG).connect(this.out);
  }
  mute(m) { this.on = !m; if (this.ctx) this.out.gain.setTargetAtTime(m ? 0 : 0.7, this.ctx.currentTime, 0.05); }
  update(m) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime, s = (p, v, k = 0.06) => p.setTargetAtTime(v, t, k), r = Math.abs(m.rpm), c = m.cut;
    const run = r > 2 ? 1 : 0;
    s(this.mg.gain, run * (0.05 + Math.min(0.07, r / 30000)) * (1 + Math.min(1, m.load) * 0.7)); s(this.m1.frequency, 38 + r * 0.045); s(this.m2.frequency, 120 + r * 0.42 * (1 - Math.min(0.2, m.load * 0.08))); s(this.gearF.frequency, 260 + r * 0.7);
    s(this.airG.gain, run * Math.min(0.05, r / 50000));
    const cut = c.active ? Math.min(0.34, 0.035 + Math.sqrt(c.power || 0) * 0.16) * (c.kind === 'knurl' ? 0.6 : 1) : 0;
    s(this.cutG.gain, cut, 0.03); s(this.cutF.frequency, 900 + Math.min(5200, (c.vc || 0) * 16) + (c.ra || 0) * 60); s(this.lfo.frequency, Math.max(0.5, r / 60)); s(this.lfoG.gain, 0.1 + Math.min(0.9, c.interrupted * 2.4));
    s(this.sqG.gain, c.active ? c.chatter ** 1.5 * 0.13 + (m.tool?.wear > 0.8 ? 0.02 : 0) : 0, 0.05); s(this.sq.frequency, 700 + (c.vc || 0) * 1.6);
    s(this.coolG.gain, m.coolant && m.main ? 0.022 : 0, 0.15);
  }
  #burst({ f = 1000, q = 1, dur = 0.1, vol = 0.4, type = 'bandpass', tone = 0, tv = 0.3, drop = 0.5 }) {
    if (!this.ctx) return; const c = this.ctx, t = c.currentTime, g = c.createGain(), b = c.createBiquadFilter(), s = c.createBufferSource();
    s.buffer = this.noise; b.type = type; b.frequency.value = f; b.Q.value = q; g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0005, t + dur); s.connect(b).connect(g).connect(this.out); s.start(t, Math.random()); s.stop(t + dur);
    if (tone) { const o = c.createOscillator(), h = c.createGain(); o.frequency.setValueAtTime(tone, t); o.frequency.exponentialRampToValueAtTime(tone * drop, t + dur); h.gain.setValueAtTime(tv, t); h.gain.exponentialRampToValueAtTime(0.0005, t + dur); o.connect(h).connect(this.out); o.start(t); o.stop(t + dur); }
  }
  click() { this.#burst({ f: 2600, q: 2, dur: 0.035, vol: 0.35 }); }
  clack() { this.#burst({ f: 900, q: 1.5, dur: 0.09, vol: 0.5, tone: 170, tv: 0.25 }); }
  tap(s = 0.5) { this.#burst({ f: 700 + s * 500, q: 1.2, dur: 0.12, vol: 0.2 + s * 0.5, tone: 330, tv: 0.12 + s * 0.22, drop: 0.8 }); }
  ding() { [880, 1320].forEach((f, i) => setTimeout(() => this.#burst({ f, dur: 0.01, vol: 0.001, tone: f, tv: 0.08, drop: 0.99 }), i * 90)); }
  grind() { this.#burst({ f: 1500, q: 0.7, dur: 0.5, vol: 0.6, tone: 210, tv: 0.25, drop: 0.7 }); }
  snap() { this.#burst({ f: 3200, q: 0.6, dur: 0.16, vol: 0.9, tone: 640, tv: 0.4, drop: 0.3 }); }
  crash() { this.#burst({ f: 300, q: 0.4, dur: 0.9, vol: 1.3, type: 'lowpass', tone: 95, tv: 0.9, drop: 0.4 }); this.#burst({ f: 2400, q: 0.5, dur: 0.5, vol: 0.8 }); setTimeout(() => this.#burst({ f: 900, q: 1, dur: 0.3, vol: 0.5, tone: 240 }), 320); setTimeout(() => this.#burst({ f: 700, q: 1, dur: 0.25, vol: 0.3, tone: 200 }), 620); }
}

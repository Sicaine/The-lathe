
const MAX = 420, G = -9810;
const quat = (ax, ay, az, a) => { const s = Math.sin(a / 2), l = Math.hypot(ax, ay, az) || 1; return [(ax / l) * s, (ay / l) * s, (az / l) * s, Math.cos(a / 2)]; };
const qmul = (a, b) => [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];

/** Temper colours of steel chips by temperature. */
export function chipColor(mat, temp) {
  const c = mat.look.cut;
  if (mat.group === 'plastic') return [...c, 0];
  if (!mat.tint) return [...c.map((v) => v * 0.9), 1];
  const steps = [[380, [0.6, 0.6, 0.6]], [470, [0.62, 0.5, 0.28]], [540, [0.42, 0.24, 0.24]], [600, [0.2, 0.2, 0.42]], [700, [0.17, 0.25, 0.5]], [860, [0.28, 0.3, 0.34]]];
  let o = steps[0][1];
  for (let i = 1; i < steps.length; i++) if (temp > steps[i - 1][0]) { const f = Math.min(1, (temp - steps[i - 1][0]) / (steps[i][0] - steps[i - 1][0])); o = steps[i - 1][1].map((v, k) => v + (steps[i][1][k] - v) * f); }
  return [...o, 1 + Math.max(0, Math.min(1, (temp - 820) / 350))];
}

/**
 * Chips are helical ribbons drawn as instances. One "live" chip grows at the
 * cutting edge until it breaks; loose chips fall with simple physics and settle
 * in the tray, where they stay until they are swept away.
 */
export class Chips {
  constructor(renderer, tray) {
    this.r = renderer; this.buf = renderer.instances(MAX, 4); renderer.chips = this.buf;
    this.dots = renderer.instances(500, 2); renderer.dots = this.dots;
    this.list = []; this.live = null; this.parts = []; this.tray = tray; this.acc = 0; this.moving = false; this.floor = 0;
  }
  get tangled() { return this.live && this.live.turns > 26; }
  clear() { this.list = []; this.live = null; this.parts = []; this.upload(); }
  sweep() { const n = this.list.length; this.list = this.list.filter((c) => !c.rest); if (this.live) { this.live = null; } this.upload(); return n; }

  /** Called every frame with the cutting state. tip = world position of the edge. */
  update(dt, m, tip) {
    const c = m.cut, part = m.wp?.part;
    if (c.active && part && c.mrr > 0.2 && c.kind !== 'knurl') this.#produce(dt, m, c, part.mat, tip);
    else if (this.live) { this.#drop(this.live); this.live = null; }
    if (m.coolant && m.main) this.#spray(dt, tip, Math.abs(m.rpm) > 60 && c.active);
    let moving = !!this.live;
    for (const p of this.list) {
      if (p.rest) continue;
      moving = true;
      p.v[1] += G * dt; for (let i = 0; i < 3; i++) p.p[i] += p.v[i] * dt;
      p.q = qmul(quat(p.w[0], p.w[1], p.w[2], dt * p.spin), p.q);
      const t = this.tray, inside = p.p[0] > t.x[0] && p.p[0] < t.x[1] && p.p[2] > t.z[0] && p.p[2] < t.z[1];
      const y = (inside ? t.y : 0) + p.R * 0.8 + p.h;
      if (p.p[1] < y) {
        p.p[1] = y; p.v[1] *= -0.22; p.v[0] *= 0.45; p.v[2] *= 0.45; p.spin *= 0.4;
        if (Math.abs(p.v[1]) < 260 && Math.hypot(p.v[0], p.v[2]) < 90) { p.rest = true; p.col[3] = Math.min(1, p.col[3]); if (!inside) this.floor++; }
      }
      if (p.col[3] > 1) p.col[3] = Math.max(1, p.col[3] - dt * 1.4);
    }
    for (const d of this.parts) { d.life -= dt; d.v[1] += (d.g ?? G) * dt; for (let i = 0; i < 3; i++) d.p[i] += d.v[i] * dt; if (d.p[1] < 4) d.life = 0; }
    this.parts = this.parts.filter((d) => d.life > 0);
    if (this.parts.length) moving = true;
    if (moving || this.moving) this.upload();
    this.moving = moving;
    return moving;
  }
  #produce(dt, m, c, mat, tip) {
    const small = mat.chip === 'dust' || c.area < 0.004, w = Math.min(7, Math.max(0.7, Math.min(c.depth, 5))), th = Math.min(1.4, c.feed || 0.1);
    const breaks = mat.chip === 'short' || mat.chip === 'dust' || (c.feed > mat.breakFeed && c.depth > 0.4);
    const col = chipColor(mat, c.chipTemp), dir = c.inside ? 1 : 1;
    if (breaks || small) {
      if (this.live) { this.#drop(this.live); this.live = null; }
      this.acc += dt * Math.min(48, (mat.chip === 'dust' ? 50 : 14) + c.mrr / 30);
      while (this.acc > 1) {
        this.acc--;
        if (mat.chip === 'dust') this.dust(tip, 1, mat);
        else this.#add({ p: [tip[0] + Math.random() * 3, tip[1] + 4, tip[2] + 3], v: [(Math.random() - 0.3) * 900, 300 + Math.random() * 1100, 300 + Math.random() * 1100], R: 1.5 + th * 7 + Math.random() * 1.6, pitch: w * 0.9 + 0.7, turns: 0.45 + Math.random() * (mat.chip === 'short' ? 0.7 : 1.6), width: w, wob: 0.3, col });
      }
      return;
    }
    // long chip: grows out of the rake face
    this.live ??= { p: [...tip], q: quat(0, 0, 1, 0.5), R: 2.4 + Math.random() * 2, pitch: w * 0.7 + 1.6, turns: 0.4, width: Math.max(0.9, w * 0.9), wob: 0.25, col, h: 0, dir: Math.random() * 6 };
    const L = this.live;
    L.turns += (dt * Math.min(9, 1.2 + c.vc / 24)) * dir; L.col = col;
    const len = L.turns * L.pitch, sway = Math.sin(m.time * 5 + L.dir) * 0.14;
    const ax = [0.35 + sway, 0.45 - Math.min(0.9, len / 160), 1], n = Math.hypot(...ax), d = ax.map((v) => v / n);
    L.p = [tip[0] + d[0] * len * 0.5 + 2, tip[1] + d[1] * len * 0.5 + L.R, tip[2] + d[2] * len * 0.5 + 2];
    // rotate local x onto d
    L.q = quat(0, -d[2], d[1], Math.acos(Math.max(-1, Math.min(1, d[0])))); L.q = qmul(L.q, quat(1, 0, 0, m.time * 26));
    if (L.turns > 34 + (L.dir % 1) * 14) { this.#drop(L); this.live = null; }
  }
  #drop(L) { this.#add({ ...L, v: [120 + Math.random() * 160, 60, 340 + Math.random() * 200], turns: Math.max(0.5, L.turns) }); }
  #add(o) {
    const a = Math.random() * 6.28;
    this.list.push({ q: quat(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5, a), w: [Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5], spin: 9 + Math.random() * 18, h: Math.random() * Math.min(26, this.list.length * 0.09), rest: false, ...o, p: [...o.p], col: [...o.col] });
    if (this.list.length > MAX - 2) this.list.splice(0, this.list.length - MAX + 2);
  }
  dust(p, n, mat) { const c = mat?.look.raw ?? [0.2, 0.2, 0.2]; for (let i = 0; i < n; i++) this.parts.push({ p: [...p], v: [(Math.random() - 0.5) * 500, Math.random() * 500, 200 + Math.random() * 700], r: 0.7 + Math.random() * 0.9, life: 0.7, c: [...c, 0.9] }); }
  sparks(p, n = 60) { for (let i = 0; i < n; i++) this.parts.push({ p: [...p], v: [(Math.random() - 0.5) * 3400, Math.random() * 2800, Math.random() * 2800], r: 1 + Math.random(), life: 0.25 + Math.random() * 0.5, c: [6, 3, 0.8, 1] }); }
  smoke(p) { this.parts.push({ p: [p[0], p[1] + 6, p[2]], v: [(Math.random() - 0.5) * 30, 90 + Math.random() * 60, 10], g: 20, r: 7 + Math.random() * 8, life: 1.1, c: [0.55, 0.56, 0.58, 0.05] }); }
  #spray(dt, tip, wild) { for (let i = 0; i < (wild ? 3 : 1); i++) if (this.parts.length < 240) this.parts.push({ p: [tip[0], tip[1], tip[2]], v: wild ? [(Math.random() - 0.5) * 900, (Math.random() - 0.2) * 900, (Math.random() - 0.3) * 1100] : [(Math.random() - 0.5) * 120, -200, 60 * Math.random()], r: 1 + Math.random() * 1.6, life: 0.35 + Math.random() * 0.3, c: [0.86, 0.92, 0.9, 0.32] }); }
  upload() {
    const f = this.buf.data; let n = 0;
    const put = (c) => { f.set([c.p[0], c.p[1], c.p[2], c.R, ...c.q, c.pitch, c.turns, c.width, c.wob, ...c.col], n * 16); n++; };
    for (const c of this.list) { if (n >= MAX - 1) break; put(c); }
    if (this.live) put(this.live);
    this.r.uploadInstances(this.buf, n);
    const g = this.dots.data; let k = 0;
    for (const d of this.parts) { if (k >= 500) break; g.set([...d.p, d.r, d.c[0], d.c[1], d.c[2], d.c[3] * Math.min(1, d.life * 4)], k * 8); k++; }
    this.r.uploadInstances(this.dots, k);
  }
}

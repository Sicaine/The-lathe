import { MATERIALS } from './materials.js';

/** Angular resolution. Divisible by 4 and 6 so square and hex bars are exact. */
export const NT = 72;
const TAU = Math.PI * 2;
const DTH = TAU / NT;
const COS = Float32Array.from({ length: NT }, (_, i) => Math.cos(i * DTH));
const SIN = Float32Array.from({ length: NT }, (_, i) => Math.sin(i * DTH));
const EMPTY = 1e-3;
/** Slices along the raw bar that carry a temperature. */
const NODES = 48;

const UP = new Float64Array(NODES); // scratch of conduct()

let serial = 1;

/**
 * A workpiece is a map of outer and inner radii over (angle, length), measured
 * from the axis of the raw bar. Because the angle is kept, eccentric clamping,
 * square bars, interrupted cuts and real thread helices need no special case.
 *
 * R      Float32Array [Ro, Ri] per cell, row = angle, column = length
 * attr   Uint8Array   [cut, roughness, heat tint, knurl] per cell
 */
export class Workpiece {
  constructor({ material, shape = 'round', d, l, id, seed = Math.random() }) {
    this.id = id ?? `W${Date.now().toString(36)}${serial++}`;
    this.material = material;
    this.stock = { material, shape, d, l };
    this.length = l;
    this.dz = Math.max(0.025, Math.ceil((l / 8000) * 1000) / 1000);
    this.n = Math.round(l / this.dz);
    this.R = new Float32Array(this.n * NT * 2);
    this.attr = new Uint8Array(this.n * NT * 4);
    this.seed = seed;
    /** Position of the bar axis against the spindle axis at the jaws + tilt per mm. */
    this.setup = { ex: 0, ey: 0, tx: 0, ty: 0 };
    this.centers = { left: 0, right: 0 }; // radius of centre holes
    this.temps = new Float32Array(NODES).fill(20);
    this.slices = { vol: new Float64Array(NODES), len: new Float64Array(NODES) };
    this.stale = [0, this.n]; // cells changed since the slices were summed up
    this.dirty = [0, this.n];
    this.version = 0;
    this.maxR = 0;
    this.#fill(shape, d / 2, seed);
  }

  get mat() { return MATERIALS[this.material]; }

  #fill(shape, r, seed) {
    const { n, R, attr } = this;
    const sides = shape === 'square' ? 4 : shape === 'hex' ? 6 : 0;
    const drawn = this.mat.look.rawRough < 0.5;
    const amp = drawn ? 0.008 : 0.045;
    for (let t = 0; t < NT; t++) {
      const a = t * DTH;
      let base = r;
      if (sides) {
        const seg = TAU / sides;
        const m = ((a + seg / 2) % seg) - seg / 2;
        base = Math.min(r / Math.cos(m), (r / Math.cos(Math.PI / sides)) * 0.985);
      }
      base += amp * (Math.sin(a * 2 + seed * 9) * 0.6 + Math.sin(a * 3 + seed * 21) * 0.4);
      for (let i = 0, p = t * n * 2, q = t * n * 4; i < n; i++, p += 2, q += 4) {
        const z = i * this.dz;
        // sawn ends are slightly out of square and have a small burr edge
        const e = Math.min(z, this.length - z);
        const saw = e < 0.9 ? 0.35 * Math.sin(a + seed * 40) + 0.4 : 0;
        R[p] = e < saw ? 0 : base + (drawn ? 0 : 0.012 * Math.sin(z * 0.31 + a * 5 + seed * 7));
        attr[q + 1] = 200;
      }
    }
    this.maxR = this.#scanMax();
  }

  #scanMax() {
    let m = 0;
    for (let p = 0; p < this.R.length; p += 2 * 3) if (this.R[p] > m) m = this.R[p];
    return m;
  }

  mark(i0, i1) {
    this.version++;
    if (!this.stale) this.stale = [i0, i1];
    else { if (i0 < this.stale[0]) this.stale[0] = i0; if (i1 > this.stale[1]) this.stale[1] = i1; }
    if (!this.dirty) this.dirty = [i0, i1];
    else { if (i0 < this.dirty[0]) this.dirty[0] = i0; if (i1 > this.dirty[1]) this.dirty[1] = i1; }
  }

  cell(z) { return Math.floor(z / this.dz); }

  /** Offset of the bar axis from the spindle axis at part coordinate z. */
  offset(z, clampZ = 0) {
    const s = this.setup;
    return [s.ex + s.tx * (z - clampZ), s.ey + s.ty * (z - clampZ)];
  }

  /** Radius seen from the spindle axis for part angle index t. */
  spindleRadius(i, t, clampZ) {
    if (i < 0 || i >= this.n) return 0;
    const [ox, oy] = this.offset(i * this.dz, clampZ);
    return this.R[(t * this.n + i) * 2] + ox * COS[t] + oy * SIN[t];
  }

  /**
   * Cut one angular slice.
   * @param t       part angle index
   * @param zt      tip position in part coordinates (mm)
   * @param x       tip radius from the spindle axis
   * @param prof    tipProfile()
   * @param inside  boring instead of outside turning
   * @param res     accumulator {vol, depth, cells, width, raw}
   */
  cutSlice(t, zt, x, prof, inside, clampZ, rough, tint, res) {
    const { n, dz, R, attr } = this;
    const k0 = zt / dz - 0.5 + prof.kmin;
    const i0 = Math.ceil(k0);
    const frac = i0 - k0; // table position of the first cell
    const h = prof.h;
    const kEnd = h.length - 1;
    const s = this.setup;
    const ct = COS[t], st = SIN[t];
    const row = t * n;
    let lo = n, hi = -1;
    for (let k = 0; k < kEnd; k++) {
      const i = i0 + k;
      if (i < 0) continue;
      if (i >= n) break;
      const h0 = h[k], h1 = h[k + 1];
      if (h0 === Infinity || h1 === Infinity) continue;
      const depth = h0 + (h1 - h0) * frac;
      const z = i * dz - clampZ;
      const off = (s.ex + s.tx * z) * ct + (s.ey + s.ty * z) * st;
      const p = (row + i) * 2;
      const ro = R[p], ri = R[p + 1];
      if (ro - ri < EMPTY) continue;
      if (!inside) {
        const target = Math.max(0, x + depth - off);
        if (ro <= target) continue;
        const next = target < ri ? ri : target;
        res.vol += (ro * ro - next * next) * 0.5 * DTH * dz;
        if (ro - next > res.depth) res.depth = ro - next;
        R[p] = next;
      } else {
        const target = x - depth - off;
        if (ri >= target || target <= 0 || target > ro + 3) continue; // the last: bar is outside of the part
        const next = target > ro ? ro : target;
        res.vol += (next * next - ri * ri) * 0.5 * DTH * dz;
        if (next - ri > res.depth) res.depth = next - ri;
        R[p + 1] = next;
      }
      const q = (row + i) * 4;
      if (attr[q] < 128) res.raw++;
      attr[q] = 255; attr[q + 1] = rough; attr[q + 2] = tint; attr[q + 3] = 0;
      res.cells++;
      if (i < lo) lo = i;
      if (i > hi) hi = i;
    }
    if (hi >= lo) this.mark(lo, hi + 1);
  }

  /** Remove everything inside a drill / reamer / centre drill envelope. */
  drill(zTip, radiusAt, len, clampZ, rough, res) {
    const { n, dz, R, attr } = this;
    const a = Math.max(0, this.cell(zTip)), b = Math.min(n, this.cell(zTip + len) + 1);
    let lo = n, hi = -1;
    for (let i = a; i < b; i++) {
      const r = radiusAt((i + 0.5) * dz - zTip);
      if (r <= 0) continue;
      const [ox, oy] = this.offset(i * dz, clampZ);
      let hit = false;
      for (let t = 0; t < NT; t++) {
        const p = (t * n + i) * 2;
        const ro = R[p];
        if (ro - R[p + 1] < EMPTY) continue;
        const target = Math.min(ro, r - ox * COS[t] - oy * SIN[t]);
        const ri = R[p + 1];
        if (target <= ri) continue;
        res.vol += (target * target - ri * ri) * 0.5 * DTH * dz;
        if (target - ri > res.depth) res.depth = target - ri;
        R[p + 1] = target;
        const q = (t * n + i) * 4;
        attr[q + 1] = rough;
        hit = true;
      }
      if (hit) { if (i < lo) lo = i; hi = i; }
    }
    if (hi >= lo) this.mark(lo, hi + 1);
    return hi >= lo;
  }

  /** Press a diamond pattern into the surface. Displaced metal raises the diameter. */
  knurl(z0, z1, x, clampZ) {
    const { n, dz, R, attr } = this;
    const a = Math.max(0, this.cell(z0)), b = Math.min(n, this.cell(z1));
    let pressed = 0;
    for (let t = 0; t < NT; t++) for (let i = a; i < b; i++) {
      const p = (t * n + i) * 2, q = (t * n + i) * 4;
      if (R[p] - R[p + 1] < EMPTY) continue;
      const over = this.spindleRadius(i, t, clampZ) - x;
      const base = attr[q + 3] ? 0.12 : 0;
      const deep = Math.min(1, (over - base) / 0.35);
      if (deep <= 0) continue;
      const k = Math.round(deep * 255);
      if (k > attr[q + 3]) {
        if (!attr[q + 3]) R[p] += 0.12; // displaced crest
        attr[q + 3] = k; attr[q] = 255; attr[q + 1] = 60;
        pressed = Math.max(pressed, deep);
      }
    }
    if (pressed) this.mark(a, b);
    return pressed;
  }

  empty(i) {
    if (i < 0 || i >= this.n) return true;
    for (let t = 0; t < NT; t += 6) {
      const p = (t * this.n + i) * 2;
      if (this.R[p] - this.R[p + 1] > EMPTY) return false;
    }
    return true;
  }

  /** First and last occupied position (mm). */
  extent() {
    let a = 0, b = this.n - 1;
    while (a < this.n && this.empty(a)) a++;
    while (b > a && this.empty(b)) b--;
    return [a * this.dz, (b + 1) * this.dz];
  }

  /** Thinnest remaining wall in a cell range: used to detect parting off. */
  wall(i) {
    let ro = 0, ri = 0;
    for (let t = 0; t < NT; t += 4) {
      const p = (t * this.n + i) * 2;
      ro += this.R[p]; ri += this.R[p + 1];
    }
    const k = NT / 4;
    return { ro: ro / k, ri: ri / k };
  }

  /** Cut the bar at cell i. Returns the right hand piece as its own workpiece. */
  split(i) {
    const right = new Workpiece({ ...this.stock, seed: this.seed });
    const { n } = this;
    for (let t = 0; t < NT; t++) {
      const p = t * n * 2, q = t * n * 4;
      right.R.fill(0, p, p + i * 2);
      right.R.set(this.R.subarray(p + i * 2, p + n * 2), p + i * 2);
      right.attr.set(this.attr.subarray(q, q + n * 4), q);
      this.R.fill(0, p + i * 2, p + n * 2);
    }
    right.centers = { left: 0, right: this.centers.right };
    this.centers.right = 0;
    this.mark(0, n);
    return right;
  }

  /** Remove whatever is left between two positions (the pip of a parting cut). */
  clear(z0, z1) {
    const a = Math.max(0, this.cell(z0)), b = Math.min(this.n, this.cell(z1));
    for (let t = 0; t < NT; t++) this.R.fill(0, (t * this.n + a) * 2, (t * this.n + b) * 2);
    this.mark(a, b);
  }

  /** Turn the part around so the other end faces the tailstock. */
  flip() {
    const { n } = this;
    const R = new Float32Array(this.R.length), A = new Uint8Array(this.attr.length);
    for (let t = 0; t < NT; t++) {
      const s = (NT - t) % NT;
      for (let i = 0; i < n; i++) {
        const a = (t * n + i), b = (s * n + (n - 1 - i));
        R[a * 2] = this.R[b * 2]; R[a * 2 + 1] = this.R[b * 2 + 1];
        A.set(this.attr.subarray(b * 4, b * 4 + 4), a * 4);
      }
    }
    this.R = R; this.attr = A;
    this.centers = { left: this.centers.right, right: this.centers.left };
    this.temps.reverse();
    this.mark(0, n);
  }

  // --- measuring -----------------------------------------------------------

  /** Outside diameter as a caliper or micrometer sees it. */
  outer(z, contact = 0.6) {
    const c = this.cell(z), w = Math.max(1, Math.round(contact / this.dz / 2));
    let max = 0, min = Infinity;
    for (let t = 0; t < NT / 2; t++) {
      let a = 0, b = 0;
      for (let i = Math.max(0, c - w); i <= Math.min(this.n - 1, c + w); i++) {
        a = Math.max(a, this.R[(t * this.n + i) * 2]);
        b = Math.max(b, this.R[((t + NT / 2) * this.n + i) * 2]);
      }
      const d = a + b;
      if (d > max) max = d;
      if (d < min) min = d;
    }
    return { d: (max + min) / 2, max, min, round: max - min };
  }

  inner(z) {
    const i = Math.min(this.n - 1, Math.max(0, this.cell(z)));
    let max = 0, min = Infinity;
    for (let t = 0; t < NT / 2; t++) {
      const d = this.R[(t * this.n + i) * 2 + 1] + this.R[((t + NT / 2) * this.n + i) * 2 + 1];
      if (d > max) max = d;
      if (d < min) min = d;
    }
    return { d: (max + min) / 2, max, min, round: max - min };
  }

  /** Centre of the outer (or inner) circle against the raw axis: for runout checks. */
  /** Axis over a short length, so that the helix of a thread cancels out. */
  meanAxis(z, span = 3) {
    let x = 0, y = 0, n = 0;
    for (let d = -span / 2 + 0.125; d < span / 2; d += 0.25) {
      if (this.empty(Math.min(this.n - 1, Math.max(0, this.cell(z + d))))) continue;
      const a = this.axis(z + d); x += a[0]; y += a[1]; n++;
    }
    return n ? [x / n, y / n] : this.axis(z);
  }
  axis(z, inside = 0) {
    const i = Math.min(this.n - 1, Math.max(0, this.cell(z)));
    let x = 0, y = 0;
    for (let t = 0; t < NT; t++) {
      const r = this.R[(t * this.n + i) * 2 + inside];
      x += r * COS[t]; y += r * SIN[t];
    }
    return [(2 * x) / NT, (2 * y) / NT];
  }

  /** Mean surface state 0..1 raw/cut and roughness Ra (µm) around z. */
  surface(z) {
    const c = Math.min(this.n - 1, Math.max(0, this.cell(z)));
    let cut = 0, ra = 0, knurl = 0, m = 0;
    for (let t = 0; t < NT; t += 3) {
      const q = (t * this.n + c) * 4;
      cut += this.attr[q] > 127 ? 1 : 0; ra += this.attr[q + 1]; knurl += this.attr[q + 3]; m++;
    }
    return { cut: cut / m, ra: ra / m / 16, knurl: knurl / m / 255 };
  }

  /** Axial positions where the outer (or inner) contour steps by more than min mm. */
  steps(min = 0.2, inside = 0) {
    const w = Math.max(1, Math.round(0.1 / this.dz));
    const r = (i) => (i < 0 || i >= this.n || this.empty(i) ? 0 : this.R[i * 2 + inside]);
    const out = [];
    for (let i = -w; i < this.n; i++) {
      const d = r(i + w) - r(i);
      if (Math.abs(d) >= min) {
        let best = i, bd = 0;
        for (let j = i; j < i + 2 * w; j++) {
          const g = Math.abs(r(j + 1) - r(j));
          if (g > bd) { bd = g; best = j; }
        }
        out.push((best + 1) * this.dz);
        i += 2 * w;
      }
    }
    return out;
  }

  /** Thread check between z0 and z1: pitch and depth from the real helix. */
  thread(z0, z1, inside = 0) {
    const a = Math.max(0, this.cell(z0)), b = Math.min(this.n, this.cell(z1));
    let lo = Infinity, hi = 0;
    for (let i = a; i < b; i++) {
      const r = this.R[i * 2 + inside];
      if (r > hi) hi = r;
      if (r < lo) lo = r;
    }
    if (hi - lo < 0.08) return null;
    const mid = (hi + lo) / 2;
    const cross = [];
    for (let i = a + 1; i < b; i++) {
      const p = this.R[(i - 1) * 2 + inside], q = this.R[i * 2 + inside];
      if (p <= mid && q > mid) cross.push(i * this.dz);
    }
    if (cross.length < 3) return null;
    const pitch = (cross[cross.length - 1] - cross[0]) / (cross.length - 1);
    return { pitch, depth: hi - lo, major: hi * 2, minor: lo * 2, turns: cross.length };
  }

  mass() {
    let v = 0;
    const { n, R, dz } = this;
    for (let t = 0; t < NT; t += 4) for (let i = 0; i < n; i += 4) {
      const p = (t * n + i) * 2;
      v += (R[p] ** 2 - R[p + 1] ** 2) * 0.5 * DTH * dz * 16;
    }
    return (v * this.mat.rho) / 1e6;
  }

  // --- heat ----------------------------------------------------------------

  node(z) { return Math.min(NODES - 1, Math.max(0, Math.floor((z / this.length) * NODES))); }

  tempAt(z) { return this.temps[this.node(z)]; }

  /** Metal left in each temperature slice: volume (mm³) and occupied length (mm). */
  metal() {
    const { n, R, dz, slices, stale } = this;
    if (!stale) return slices;
    this.stale = null;
    const at = (k) => Math.round((k * n) / NODES);
    for (let k = 0; k < NODES; k++) {
      const a = at(k), b = at(k + 1);
      if (b <= stale[0] || a >= stale[1]) continue;
      let vol = 0, cells = 0;
      for (let i = a; i < b; i++) {
        let s = 0;
        for (let t = 0; t < NT; t += 4) { const p = (t * n + i) * 2; s += R[p] * R[p] - R[p + 1] * R[p + 1]; }
        if (s > EMPTY) { vol += s; cells++; }
      }
      slices.vol[k] = vol * 2 * DTH * dz; slices.len[k] = cells * dz;
    }
    return slices;
  }

  /** Heat capacity of a volume in J/K. */
  capacity(vol) { return vol * (this.mat.rho / 1000) * this.mat.cp; }

  /** Put heat (J) into the metal at z, or into the nearest slice that still has some. */
  heat(z, joule) {
    const { vol } = this.metal(), k = this.node(z);
    for (let d = 0; d < NODES; d++) for (const i of [k - d, k + d]) {
      if (vol[i] > 0) { this.temps[i] += joule / this.capacity(vol[i]); return; }
    }
  }

  /**
   * Let the heat flow along the bar for dt seconds. Slices exchange heat by
   * their real cross-sections, so a thin neck passes little and none is created.
   * Solved implicitly: a sliver at the end stays stable at any time step.
   */
  conduct(dt) {
    const { vol, len } = this.metal(), T = this.temps, k = this.mat.k / 1000; // W/mmK
    const half = (i) => (len[i] * len[i]) / (2 * vol[i]); // half length / cross-section
    let left = 0, c = 0, d = 0;
    for (let i = 0; i < NODES; i++) {
      if (!(vol[i] > 0)) { T[i] = 20; UP[i] = left = c = d = 0; continue; }
      const right = i < NODES - 1 && vol[i + 1] > 0 ? (k * dt) / (half(i) + half(i + 1)) : 0;
      const cap = this.capacity(vol[i]), m = cap + left + right - left * c;
      d = (cap * T[i] + left * d) / m; c = right / m;
      UP[i] = c; T[i] = d; left = right;
    }
    for (let i = NODES - 2; i >= 0; i--) if (vol[i] > 0) T[i] += UP[i] * T[i + 1];
  }

  /** Thermal growth factor of a diameter at z. */
  growth(z) { return 1 + this.mat.alpha * (this.tempAt(z) - 20); }

  serialize() {
    const { id, stock, seed, centers } = this;
    return { id, stock, seed, centers, R: this.R, attr: this.attr };
  }
  static restore(o) {
    const w = new Workpiece({ ...o.stock, id: o.id, seed: o.seed });
    w.R = o.R; w.attr = o.attr; w.centers = o.centers;
    return w;
  }
}
export { COS, SIN, DTH };

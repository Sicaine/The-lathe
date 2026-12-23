import { M4 } from '../core/math.js';
import { MAT, PAT, mat } from '../gfx/builder.js';
import { Node } from '../gfx/renderer.js';
import { layout, sameTrain } from '../sim/drive.js';

const { translate: T, rotY, rotZ } = M4, TAU = Math.PI * 2;
const IRON = mat(0x8b8f92, 0.42, 0.85, PAT.ground), WEB = mat(0xb9bdbb, 0.5, 0.1, PAT.paint), HOLE = mat(0x24272a, 0.8), INSIDE = mat(0xc9cbc8, 0.6, 0, PAT.paint), BELT = mat(0x1d1e20, 0.75, 0, PAT.rubber);

/** Straight-flanked teeth around the z axis, wheel from w0 to w1. */
function teeth(b, z, m, w0, w1) {
  const r0 = (z / 2 - 1.2) * m, r1 = (z / 2 + 0.95) * m, s = TAU / z, half = [0.31 * s, 0.13 * s];
  for (let i = 0; i < z; i++) {
    const a = i * s, P = (r, d, w) => [r * Math.cos(a + d), r * Math.sin(a + d), w], n = (q) => [Math.cos(a + q), Math.sin(a + q), 0];
    const face = (pts, nn) => b.quad(...pts.map((p) => b.v(p, nn)));
    face([P(r0, -half[0], w1), P(r1, -half[1], w1), P(r1, half[1], w1), P(r0, half[0], w1)], [0, 0, 1]);
    face([P(r1, -half[1], w0), P(r1, half[1], w0), P(r1, half[1], w1), P(r1, -half[1], w1)], n(0));
    face([P(r1, half[1], w0), P(r0, half[0], w0), P(r0, half[0], w1), P(r1, half[1], w1)], n(1.25));
    face([P(r0, -half[0], w0), P(r1, -half[1], w0), P(r1, -half[1], w1), P(r0, -half[0], w1)], n(-1.25));
  }
}
/** Outline of a belt that runs around circles [[u, v, r], ...]. */
function hull(circles) {
  const p = circles.flatMap(([u, v, r]) => Array.from({ length: 72 }, (_, i) => { const a = (i / 72) * TAU; return [u + r * Math.cos(a), v + r * Math.sin(a), a]; })).sort((q, w) => q[0] - w[0] || q[1] - w[1]);
  const side = (list) => { const o = []; for (const q of list) { while (o.length > 1 && (o.at(-1)[0] - o.at(-2)[0]) * (q[1] - o.at(-2)[1]) - (o.at(-1)[1] - o.at(-2)[1]) * (q[0] - o.at(-2)[0]) <= 0) o.pop(); o.push(q); } o.pop(); return o; };
  return [...side(p), ...side([...p].reverse())];
}
function belt(b, circles, w0, w1, thick) {
  const h = hull(circles), n = h.length; b.mat(BELT);
  for (let i = 0; i < n; i++) {
    const p = h[i], q = h[(i + 1) % n], P = (o, r, w) => [o[0] + Math.cos(o[2]) * r, o[1] + Math.sin(o[2]) * r, w], N = (o, s) => [s * Math.cos(o[2]), s * Math.sin(o[2]), 0];
    b.quad(b.v(P(p, thick, w0), N(p, 1)), b.v(P(q, thick, w0), N(q, 1)), b.v(P(q, thick, w1), N(q, 1)), b.v(P(p, thick, w1), N(p, 1)));
    b.quad(b.v(P(q, 0, w0), N(q, -1)), b.v(P(p, 0, w0), N(p, -1)), b.v(P(p, 0, w1), N(p, -1)), b.v(P(q, 0, w1), N(q, -1)));
    b.quad(...[P(p, 0, w1), P(p, thick, w1), P(q, thick, w1), P(q, 0, w1)].map((c) => b.v(c, [0, 0, 1])));
  }
}
/** Tray-shaped cover: end plate plus a rim along the outline. */
function tray(b, poly, depth, wall) {
  b.prism(poly, depth - wall, depth, 1);
  const c = poly.reduce((a, p) => [a[0] + p[0] / poly.length, a[1] + p[1] / poly.length], [0, 0]);
  const area = poly.reduce((a, p, i) => { const q = poly[(i + 1) % poly.length]; return a + p[0] * q[1] - q[0] * p[1]; }, 0), s = Math.sign(area);
  poly.forEach((p, i) => { const q = poly[(i + 1) % poly.length], L = Math.hypot(q[0] - p[0], q[1] - p[1]), n = [(-(q[1] - p[1]) / L) * s * wall, ((q[0] - p[0]) / L) * s * wall]; b.prism([p, q, [q[0] + n[0], q[1] + n[1]], [p[0] + n[0], p[1] + n[1]]], 0, depth - wall + 0.5, 0.2); });
  return c;
}

/**
 * What is behind the end cover: wheels on their studs, belts, and the hinged
 * cover itself. Drawn as seen from the left end, u to the operator, v up, w out
 * of the machine.
 *
 * opt: {x plate position, poly outline, depth, color, arm length of the quadrant,
 *       build(b, kit) and face(b, kit) extras on the plate and the cover,
 *       pulleys [{u, v, r: [..], w: [..], turn(sel)}], belts(sel, tight),
 *       timing [u, v, r] tension roller of a toothed belt}
 */
export class DriveView {
  constructor(m, opt) {
    const { kit, spec } = m, d = spec.drive; this.kit = kit; this.spec = spec; this.opt = opt; this.meshes = new Map(); this.angle = 0; this.phi = 0; this.slack = 0;
    this.k = d.module / 1.5; // small machines have thin wheels
    this.root = new Node('drive').set(T(opt.x, 0, 0), rotY(-Math.PI / 2)); m.root.add(this.root);
    const k = this.k, xs = opt.poly.map((p) => p[0]), ys = opt.poly.map((p) => p[1]), box = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    this.root.add(kit.node('driveBack', (b) => {
      b.mat(INSIDE).prism(opt.poly, -1, 1.5, 0.3);
      b.mat(MAT.dark); for (const q of [d.A, d.D]) b.at(q[0], q[1], 0, () => b.cylZ(0, 7 * k, 15 * k, 28, 1));
      opt.build?.(b, kit);
    }));
    // quadrant: an arm around the last shaft with a slot for the studs
    this.arm = kit.node('quadrant', (b) => {
      const L = opt.arm ?? 190 * k, w = 17 * k; b.mat(mat(0x4b5053, 0.5, 0.5, PAT.cast)); b.boxAt(0, -w, 2, L, 2 * w, 6 * k, 3 * k); b.at(0, 0, 2, () => b.cylZ(0, 6 * k, 30 * k, 36, 1));
      b.mat(HOLE).boxAt(40 * k, -5 * k, 2 + 5.4 * k, L - 52 * k, 10 * k, 0.8 * k, 0.3);
    });
    this.arm.set(T(d.D[0], d.D[1], 0)); this.root.add(this.arm);
    this.train = new Node('train'); this.root.add(this.train);
    this.belts = new Node('belts'); this.root.add(this.belts); this.pulleys = [];
    for (const p of opt.pulleys ?? []) { const n = kit.node('pulley', (b) => this.#step(b, p)); n.at = p; this.pulleys.push(n); this.root.add(n); }
    // cover, hinged at the back
    this.cover = new Node('cover'); this.root.add(this.cover); this.hinge = box[0];
    this.cover.add(kit.node('coverBody', (b) => {
      b.mat(opt.color); tray(b, opt.poly, opt.depth, 3.5 * Math.max(0.6, k));
      b.mat(MAT.dark).at(box[1] - 16 * k, (box[2] + box[3]) / 2, opt.depth, () => { b.cylZ(-1, 4 * k, 9 * k, 24, 0.6); b.mat(MAT.black).cylZ(4 * k, 4.2 * k, 4.5 * k, 6, 0); });
      b.mat(mat(0xf2c200, 0.5)).at((box[0] + box[1]) / 2, box[3] - 46 * k, opt.depth, () => { const s = 1.5 * k; b.prism([[-14 * s, -12 * s], [14 * s, -12 * s], [0, 13 * s]], 0, 0.6); b.at(0, -4 * s, 0.8, () => kit.text(b, '!', 18 * s, { px: 50, weight: 700 })); });
      opt.face?.(b, kit);
    }));
    for (const z of d.wheels) kit.atlas.text(String(z), { px: 24, weight: 700 }); // the lettering must be there before the first wheel is drawn
    m.ctrl('cover', this.cover, [box[0], box[2], 0], [box[1], box[3], opt.depth], 'panel');
    m.ctrl('cover', this.root, [box[0], box[2], -1], [box[1], box[3], 4], 'panel');
  }
  /** One wheel, drawn once per number of teeth. */
  #wheel(z) {
    if (!this.meshes.has(z)) {
      const m = this.spec.drive.module, k = this.k, r = (z / 2 - 1.2) * m, W = 12 * k, big = r > 34 * k;
      this.meshes.set(z, this.kit.node('gear', (b) => {
        b.mat(IRON); teeth(b, z, m, 0, W); b.push(rotY(-Math.PI / 2));
        if (big) { const q = r - 7 * k; b.revolve([[0, 0], [0, r], [W, r], [W, q], [W * 0.62, q - k]], 72); b.mat(WEB).revolve([[W * 0.62, q - k], [W * 0.62, 18 * k], [W, 16 * k], [W, 0]], 48); } else b.revolve([[0, 0], [0, r], [W, r], [W, 0]], 48);
        b.pop();
        if (big && r > 56 * k) { b.mat(HOLE); const q = (r - 7 * k + 18 * k) / 2, s = (r - 25 * k) * 0.3; for (let i = 0; i < 6; i++) b.at(q * Math.cos((i * TAU) / 6), q * Math.sin((i * TAU) / 6), W * 0.62, () => b.cylZ(-0.4, 0.25 * k, s, 24, 0)); }
        const at = big ? r - 7 * k - 1 : 0, h = (big ? 15 : 11) * k;
        if (big) b.push(rotZ(TAU / 12)).at((18 * k + at) / 2, 0, W * 0.62 + 0.3 * k, () => { b.push(rotZ(-Math.PI / 2)); this.kit.text(b, String(z), h, { px: 24, weight: 700 }, WEB); b.pop(); }).pop();
        else b.at(0, (r + 9 * k) / 2, W + 0.15, () => this.kit.text(b, String(z), Math.min(h, (r - 9 * k) * 1.15), { px: 24, weight: 700 }, IRON));
        b.mat(MAT.dark).cylZ(W - 0.5, W + 1.2 * k, 9 * k, 6, 0.4); b.mat(MAT.satin).cylZ(W, W + 5 * k, 4.5 * k, 20, 0.6);
      }).mesh);
    }
    return this.meshes.get(z);
  }
  /** Step pulley with one groove per radius. */
  #step(b, p) {
    b.mat(MAT.alu).push(rotY(-Math.PI / 2)); p.r.forEach((r, i) => { const w = p.w[i], g = 4; b.revolve([[w - g, 0], [w - g, r + 1.5], [w - g + 1, r + 1.5], [w, r - 3], [w + g - 1, r + 1.5], [w + g, r + 1.5], [w + g, 0]], 40); });
    const end = Math.max(...p.w) + 4; b.mat(MAT.dark).cyl(end - 0.5, end + 3, 5, 6, 0.4); b.pop();
    b.mat(HOLE); const r = p.r[p.w.indexOf(Math.max(...p.w))]; if (r > 14) for (let i = 0; i < 3; i++) { const a = (i / 3) * TAU; b.at(r * 0.6 * Math.cos(a), r * 0.6 * Math.sin(a), end, () => b.cylZ(-0.5, 0.2, r * 0.16, 16, 0)); }
  }
  #setBelts(key, circles) {
    if (key === this.beltKey) return; this.beltKey = key;
    for (const n of [...this.belts.children]) { this.belts.remove(n); this.kit.r.freeMesh(n.mesh); }
    for (const [list, w0, w1, th] of circles) this.belts.add(this.kit.node('belt', (b) => belt(b, list, w0, w1, th)));
  }
  #setTrain(t) {
    if (this.shown !== undefined && sameTrain(this.shown, t)) return; this.shown = t;
    for (const n of [...this.train.children]) this.train.remove(n);
    const d = this.spec.drive; this.wheels = t ? layout(d, t) ?? [] : [];
    for (const q of this.wheels) { const n = new Node('gear'); n.mesh = this.#wheel(q.z); q.node = n; this.train.add(n); }
    if (!t && this.opt.timing) { // toothed belt with its tension roller
      this.wheels = [{ z: 40, u: d.A[0], v: d.A[1], plane: 0 }, { z: 80, u: d.D[0], v: d.D[1], plane: 0 }]; for (const q of this.wheels) { const n = new Node('gear'); n.mesh = this.#wheel(q.z); q.node = n; this.train.add(n); }
      const [u, v, r] = this.opt.timing; const roll = this.kit.node('roller', (b) => { b.mat(MAT.satin).cylZ(-1, 14 * this.k, r, 40, 1); b.mat(MAT.dark).cylZ(14 * this.k, 17 * this.k, 8 * this.k, 6, 0.5); }); roll.set(T(u, v, 10 * this.k)); this.train.add(roll);
    }
    const stud = this.wheels.find((q) => q !== this.wheels[0] && !(q.u === d.D[0] && q.v === d.D[1]) && (this.wheels.length < 5 || q.z !== t?.[1])) ?? { u: this.opt.timing?.[0] ?? d.D[0], v: this.opt.timing?.[1] ?? d.D[1] + 1 };
    const x = stud.u - d.D[0], y = stud.v - d.D[1]; this.lean = Math.atan2(y, x);
    this.away = Math.sign(y * (d.A[0] - d.D[0]) - x * (d.A[1] - d.D[1])) || 1; // turn of the quadrant that pulls the wheels apart
  }
  sync(L, dt) {
    const s = L.drive, d = this.spec.drive, k = this.k, e = Math.min(1, dt * 7);
    this.angle += ((s.open ? 1 : 0) - this.angle) * e; if (Math.abs(this.angle - (s.open ? 1 : 0)) < 1e-3) this.angle = s.open ? 1 : 0;
    this.cover.set(T(this.hinge, 0, 0), rotY(-this.angle * 1.95), T(-this.hinge, 0, 0));
    const inside = this.angle > 0; this.train.visible = this.arm.visible = this.belts.visible = inside; for (const n of this.pulleys) n.visible = inside;
    if (!inside) return; // nothing to see, nothing to draw
    this.#setTrain(s.t);
    this.slack += ((s.clamped ? 0 : 1) - this.slack) * e;
    const swing = this.away * ((s.t ? Math.min(0.012, s.play * 0.04) : 0) + this.slack * 0.05), D = d.D;
    this.arm.set(T(D[0], D[1], 0), rotZ(this.lean + swing));
    if (s.clamped) this.phi = L.phi;
    // walk along the train so that every tooth meets a gap
    let prev = null, ang = 0;
    this.wheels.forEach((q, i) => {
      if (!i) ang = -L.phi;
      else if (q.u === prev.u && q.v === prev.v) { /* same stud, same turn */ }
      else if (!s.t) ang = (-this.phi * prev.z) / q.z;
      else { const f = Math.atan2(q.v - prev.v, q.u - prev.u); ang = f + Math.PI + ((f - (i === 1 ? -this.phi : ang)) * prev.z) / q.z - Math.PI / q.z; }
      const fixed = !i || (q.u === D[0] && q.v === D[1]); let u = q.u, v = q.v;
      if (!fixed) { const x = u - D[0], y = v - D[1], c = Math.cos(swing), n = Math.sin(swing); u = D[0] + x * c - y * n; v = D[1] + x * n + y * c; }
      q.node.set(T(u, v, (10 + q.plane * 14) * k), rotZ(ang)); prev = q;
    });
    if (!s.t && this.opt.timing) { const [u, v, r] = this.opt.timing, m = d.module; this.#setBelts('timing', [[[[...d.A, 20 * m], [u, v, r], [...d.D, 40 * m]], 11 * k, 21 * k, 3 * k]]); } else if (!this.opt.pulleys) this.#setBelts('', []);
    if (this.opt.pulleys) { const [key, list] = this.opt.belts(L.sel, s.tight); this.#setBelts(key, list); for (const n of this.pulleys) n.set(T(n.at.u, n.at.v, 0), rotZ(-L.phi * n.at.turn(L.sel))); }
  }
}

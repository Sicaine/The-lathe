/**
 * Makes the parts of the handbook on the simulated machine, the way the steps
 * describe it. Proves that every drawing can be passed with the real controls.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { rowFeed, spec } from '../src/machines/specs.js';
import { levers, ratio, rowPitch } from '../src/sim/drive.js';
import { Lathe } from '../src/sim/lathe.js';
import { makeTool, recommend, rpmFor } from '../src/sim/tools.js';
import { Workpiece } from '../src/sim/workpiece.js';
import { inspect } from '../src/training/inspect.js';
import { PARTS } from '../src/training/parts.js';

class Rig {
  static machine = 'praktikant-gsd';
  /** A cross position the slide can reach. */
  out(d) { return Math.min(d, 2 * this.L.spec.travel.x[1] - 4); }
  constructor(id, machine = Rig.machine, cut = {}) {
    this.p = PARTS[id]; this.L = new Lathe(spec(machine)); this.steps = 0; this.small = !!this.L.spec.fixedNut; this.max = this.small ? 400000 : 90000;
    const adv = this.L.advance.bind(this.L); this.L.advance = (dt) => { if (++this.steps > this.max) throw new Error(`takes too long (${this.where()})`); adv(dt); };
    this.L.on('accident', (e) => { throw new Error(`accident ${e.type} (${this.where()})`); });
    this.L.on('toolBreak', (e) => { throw new Error(`broken ${e.cause} (${this.where()})`); });
    this.L.on('blocked', (e) => { throw new Error(`blocked ${e.id}`); });
    this.L.on('stall', () => { throw new Error(`stall load ${this.L.load.toFixed(2)} P${this.L.cut.power.toFixed(2)} (${this.where()})`); });
    this.L.on('parted', (e) => { this.piece = e.part; });
    this.L.setMain(true);
    this.part = new Workpiece({ ...this.p.stock, ...(this.small ? cut : {}), seed: 0.4 });
  }
  where() { const L = this.L, c = L.cut; return `${L.tool?.type} z${(this.end - L.tip()[0]).toFixed(1)} x${(2 * L.tip()[1]).toFixed(1)} n${Math.round(L.rpm)} ap${c.depth.toFixed(2)} f${c.feed.toFixed(2)} edge${(c.edgeLoad ?? 0).toFixed(2)} hold${(c.holdLoad ?? 0).toFixed(2)}`; }
  run(s) { for (let t = 0; t < s; t += 1 / 60) this.L.advance(1 / 60); }
  stop() { const L = this.L; L.setLever(0); for (let i = 0; i < 600 && L.spinning; i++) L.advance(1 / 60); }
  mount(out, chuck) { const L = this.L; this.stop(); if (L.wp) L.unload(); L.car = Math.min(400, L.spec.travel.z[1]); L.cross = Math.min(90, L.spec.travel.x[1]); if (L.tail) { L.tail.locked = false; L.tail.quill = 0; L.tail.z = 700; } if (chuck) L.chuck = chuck; L.mount(this.part, out); L.autoCenter(); L.tighten(1); L.setGuard(true); this.end = L.wp.z0 + this.part.extent()[1]; return this; }
  /** Speeds are chosen from the gearbox, like a person would. */
  speed(n) {
    const L = this.L, sp = L.spec.selectors.filter((s) => s.group === 'speed'); let best = null; this.stop();
    const walk = (i, sel) => { if (i === sp.length) { const r = L.spec.rpm(sel), v = r.max ? Math.min(r.max, Math.max(r.min, n)) : r; if (!best || Math.abs(Math.log(v / n)) < best.e) best = { e: Math.abs(Math.log(v / n)), sel, pot: r.max ? (v - r.min) / (r.max - r.min) : 0 }; return; } sp[i].positions.forEach((_, v) => walk(i + 1, { ...sel, [sp[i].id]: v })); };
    walk(0, { ...L.sel }); L.sel = best.sel; L.pot = best.pot; L.setLever(1); this.run(3); return this;
  }
  gear(key, want) {
    const L = this.L;
    const f = L.spec.selectors.filter((s) => s.group === 'feed'), turns = L.drive?.t ? ratio(L.drive.t) : undefined, max = key === 'pitch' ? Infinity : (L.spec.feedMax?.[key === 'long' ? 'z' : 'x'] ?? Infinity) / Math.abs(L.setRpm); let best = null;
    const walk = (i, sel) => { if (i === f.length) { const v = L.spec.feed(sel, turns)[key], e = Math.abs(Math.log(v / want)) + (v > max ? 99 : 0); if (!best || e < best.e) best = { e, sel }; return; } f[i].positions.forEach((_, v) => walk(i + 1, { ...sel, [f[i].id]: v })); };
    walk(0, { ...L.sel }); L.sel = best.sel; return this;
  }
  /** Change gears for a pitch from the chart on the cover. */
  wheels(p) { const L = this.L, row = L.spec.drive.rows.find((r) => Math.abs(rowPitch(r) / p - 1) < 1e-4); this.stop(); L.fitDrive({ train: row.t }); Object.assign(L.sel, levers(L.spec, row.code)); assert.ok(Math.abs(L.gear.pitch - rowFeed(L.spec, row).pitch) < 1e-9); return this; }
  tool(type, opt = {}, d = this.p.stock.d, fin = false) { this.stop(); this.L.car = Math.max(this.L.car, this.end + (type === 'bore' || type === 'threadInt' ? 125 : 100)); this.L.cross = Math.min(80, this.L.spec.travel.x[1]); const t = makeTool(type, { height: 0, ...opt }); this.L.setTool(t); this.t = t; const r = recommend(t, this.part.mat, fin, this.L.spec); return this.speed(rpmFor(r.vc, d)); }
  go(axis, v) { const L = this.L; for (let i = 0; i < 300; i++) { const [z, x] = L.tip(), d = axis === 'z' ? this.end - v - z : v / 2 - x; if (Math.abs(d) < 0.003) return this; L.jog(axis, d); let g = 0; do L.advance(1 / 60); while (Math.abs(L.pending[axis]) > 1e-6 && g++ < 900); } throw new Error(`cannot reach ${axis}${v} (${this.where()})`); }
  /** Slow hand feed, mm/s. */
  slow(axis, v, rate) { const L = this.L; for (let i = 0; i < 60000; i++) { const [z, x] = L.tip(), d = axis === 'z' ? this.end - v - z : v / 2 - x; if (Math.abs(d) < 0.003) return this; L.jog(axis, Math.sign(d) * Math.min(Math.abs(d), rate / 60)); L.advance(1 / 60); } throw new Error('slow'); }
  /** Power feed along to depth z (from the face). */
  along(z, f) { const L = this.L;
    if (this.small) { // no stop on the bed: pull the coupling by hand
      this.gear('long', 0.07); L.setFeed('z'); for (let i = 0; i < 200000; i++) { const left = this.end - z - L.tip()[0]; if (left > -0.01) break; L.warp = left < -1 ? 10 : 1; L.advance(1 / 60); } L.setFeed(null); L.warp = 1; return this.go('z', z);
    } this.gear('long', f); L.warp = 10; L.stopZ = L.car + (this.end - z - L.tip()[0]); L.setFeedDir === undefined || (L.feedDir = -1); L.setFeed('z'); for (let i = 0; i < 40000 && L.feedAxis; i++) L.advance(1 / 60); L.stopZ = null; L.warp = 1; return this; }
  face(cut = 0.9) {
    const L = this.L, far = this.out(this.p.stock.d * 1.45 + 2); this.go('x', far);
    if (this.small) { for (let z = cut / 3; z < cut + 0.01; z += cut / 3) this.go('z', z).slow('x', -0.4 - 2 * this.t.nose, (0.05 * L.rpm) / 60).go('z', cut - 2).go('x', far); this.end -= cut; return this; }
    this.go('z', cut); this.gear('cross', 0.1); L.feedDir = -1; L.warp = 10; L.setFeed('x'); for (let i = 0; i < 40000 && L.tip()[1] > -0.1 - this.t.nose; i++) L.advance(1 / 60); L.setFeed(null); L.warp = 1; this.go('z', cut - 2); this.end -= cut; return this.go('x', far); }
  /** Rough and finish a diameter down to d over length z. */
  od(d, z, { from = this.p.stock.d, ap = 1, f = 0.2, last = 0.5, ff = 0.1, from0 = -2 } = {}) {
    if (this.small) ap *= 0.5;
    let q = from; while (q - d > last + 0.01) { q = Math.max(d + last, q - 2 * ap); this.go('z', from0).go('x', q).along(z, f).go('x', q + 1.5).go('z', from0); }
    // trial cut, measure, correct
    const e = this.part.extent()[1]; let off = 0; if (last > 0.2) { this.go('x', d + last / 2).along(Math.min(z - 0.2, Math.max(from0, 0) + 5), ff); off = this.part.outer(e - this.cutDepth() + (this.end - (this.L.wp.z0 + e)) - Math.max(from0, 0) - 2.5).d - (d + last / 2); this.go('z', from0); }
    this.go('x', d - off).along(z, ff); if (this.small) { const err = this.part.outer(e - Math.max(from0, 0) - 5).d - d; if (Math.abs(err) > 0.02) this.go('z', from0).go('x', d - off - err).along(z, ff); } this.slow('x', q + 2 + last, 1.5); return this.go('z', from0);
  }
  cutDepth() { return 0; }
  chamfer(z, d, c, dir = 1) { const L = this.L; // 45° tool, tip plunges beside the edge
    this.go('x', d + 8).go('z', z + (dir > 0 ? -1 : 1)); return this.slow('x', d - 2 * c - 2, this.small ? 0.25 : 1.2).slow('x', d + 8, 6), L, this; }
  plunge(z, d, x0) { this.go('x', x0).go('z', z); return this.slow('x', d, 0.6).slow('x', x0, 5); }
  tail(type, d) { const L = this.L; this.stop(); L.car = Math.min(L.car, 480); L.cross = Math.min(95, L.spec.travel.x[1]); L.lockTail(false); L.tail.quill = 0; L.setTailTool(makeTool(type, d ? { d } : {})); L.moveTail(this.end + L.tail.tool.reach + 3); L.lockTail(true); this.t = L.tail.tool; return this; }
  drill(type, d, depth) {
    this.tail(type, d); const L = this.L, r = recommend(this.t, this.part.mat, false, this.L.spec), n = Math.min(2500, rpmFor(r.vc, d)); L.car = this.end + 40; L.car = Math.min(L.car, L.tail.z - 50); this.speed(n); if (this.part.mat.wet) L.coolant = true;
    const rate = (r.feed * L.rpm) / 60, move = (dq, v) => { let left = Math.abs(dq); while (left > 1e-6) { const s = Math.min(left, v / 60); left -= s; L.jog('quill', Math.sign(dq) * s); L.advance(1 / 60); } for (let i = 0; i < 600 && Math.abs(L.pending.quill) > 1e-6; i++) L.advance(1 / 60); };
    let at = -3, pushed = false; while (at < depth) {
      if (at > 0 && !pushed) { const back = Math.min(at + 1, L.tail.quill); move(-back, 24); move(back - 0.3, 12); at -= 0.3; }
      pushed = false;
      const s = Math.min(d * 1.2 + 0.3, depth - at);
      if (L.tail.quill + s > L.spec.quill) { // quill is out: push the whole tailstock up
        move(-L.tail.quill, 24); this.stop(); L.lockTail(false); L.tail.quill = 0; L.moveTail(0); L.lockTail(true); this.speed(n); at = this.end - L.tailTip; pushed = true;
        continue;
      }
      move(s, rate); at += s;
    }
    move(-L.tail.quill, 24); this.stop(); L.lockTail(false); L.setTailTool(null); L.moveTail(700); return this;
  }
  bore(d, z, { from, ap = 0.75, f = 0.1 } = {}) { let q = from; while (d - q > 0.45) { q = Math.min(d - 0.4, q + 2 * ap); this.go('z', -2).go('x', q).along(z, f).slow('x', q - 0.8, 2).go('z', -2); }
    this.go('x', d - 0.2).along(5, 0.08).go('z', -2); const e = this.part.extent()[1], off = this.part.inner(e - 2.5).d - (d - 0.2);
    for (let i = 0; i < 2; i++) this.go('x', d - off).along(z, 0.08).slow('x', d - 1, 2).go('z', -2); return this; }
  thread(z0, z1, d, p, inside) {
    if (this.small || p % 0.25) this.wheels(p); else this.gear('pitch', p); const back = this.small || p % 0.25 > 0; const L = this.L, passes = this.small ? 22 : 11, h = 0.62 * p, s = inside ? 1 : -1, safe = d - s * (inside ? 2 * h + 1.5 : 6), start = inside ? d - 2 * h : d; this.stop(); this.speed(125);
    for (let i = 1; i <= passes; i++) { this.go('x', safe); if (!L.halfNut && !L.feedAxis) this.go('z', z0 - 4); const depth = Math.min(1, Math.sqrt(i / (passes - 2))) * h; this.go('x', start + s * 2 * depth); if (back) { this.reverseThread(z0, z1, safe); if (i === passes) { L.setHalfNut(false); L.setFeed(null); } continue; } L.warp = 10; L.feedDir = -1; L.setHalfNut(true); for (let k = 0; k < 40000 && this.end - L.tip()[0] < z1; k++) { L.warp = this.end - L.tip()[0] > z1 - 2 ? 1 : 10; L.advance(1 / 60); } L.warp = 1; L.setHalfNut(false); this.go('x', safe); }
    if (this.small) { this.stop(); L.fitDrive({ train: null }); L.setLever(1); this.run(1); } // back to the feed gears
    return this.go('z', -4); }
  /** Coupling or half nut stays in, the motor brings the tool back. */
  reverseThread(z0, z1, safe) {
    const L = this.L; L.feedDir = -1; if (!L.halfNut && !L.feedAxis) L.setHalfNut(true); L.warp = 4; for (let k = 0; k < 40000 && this.end - L.tip()[0] < z1 - 0.6; k++) { L.warp = this.end - L.tip()[0] > z1 - 3 ? 1 : 6; L.advance(1 / 60); } L.warp = 1; this.stop(); this.go('x', safe);
    L.setLever(-1); for (let k = 0; k < 40000 && this.end - L.tip()[0] > z0 - 4; k++) L.advance(1 / 30); this.stop(); L.setLever(1); this.run(1);
  }
  part_(L0) { this.tool('part', { width: 3 }, this.p.stock.d); this.go('x', this.out(this.p.stock.d * 1.45 + 3)).go('z', L0 + 3); const L = this.L; L.coolant = true; for (let i = 0; i < 60000 && !this.piece; i++) { L.jog('x', -0.04 * (L.rpm / 60) / 60); L.advance(1 / 60); } if (!this.piece) throw new Error('not parted'); this.part = this.piece; return this; }
  check() { const r = inspect(this.part, this.p); assert.ok(r.ok, r.results.filter((q) => !q.ok).map((q) => `${q.f.t} ${JSON.stringify(q.f)} got ${q.value} ${q.extra ?? ''}`).join('\n')); }
}
const SMALL = () => Rig.machine === 'compact-5'; // small motor, short quill
export const R = (id, cut) => new Rig(id, undefined, cut);

export const JOBS = {
  e21: () => R('e21').mount(60).tool('rough').face().od(19, 25, { from: 25 }).tool('groove', { width: 3 }, 20).plunge(25, 16.6, 28).tool('chamfer', {}, 20).chamfer(0, 19, 1.5).tool('thread', {}, 20).thread(0, 23.5, 19, 25.4 / 16),
  e01: () => R('e01').mount(40).tool('hssRight').face(),
  e02: () => R('e02').mount(55).tool('rough').face().od(25, 40),
  e03: () => R('e03').mount(65).tool('rough').face().od(22, 50, { from: 25 }).od(16, 25, { from: 22 }).tool('chamfer', {}, 16).chamfer(0, 16, 1),
  e04: () => { const r = R('e04', { l: 80 }).mount(60).tool('rough').face().od(20, 10, { from: 25 }); if (r.small) { r.drill('centerDrill', 2.5, 4).center(); }
    r.tool('knurl', {}, 25); r.L.coolant = true; r.go('x', 34).go('z', 21).slow('x', 24.1, 0.8); r.along(41, 0.2).go('x', 34); if (r.small) { r.stop(); r.L.lockTail(false); r.L.setTailTool(null); r.L.moveTail(700); } return r.tool('chamfer', {}, 20).chamfer(0, 20, 1.5).chamfer(10, 25, 1.5); },
  e05: () => { const r = R('e05').mount(40).tool('rough').face().drill('centerDrill', 3.15, 5.5); r.mount(148); r.center(); return r.tool('finish', {}, 30).od(26, 130, { ap: 0.6, last: 0.4, from0: -1 }); },
  e06: () => R('e06').mount(50).tool('rough').face().od(30.6, 30, { from: 40 }).tool('finish', {}, 30, true).od(30, 30, { from: 30.6, last: 0.35, ff: 0.08 }).tool('chamfer', {}, 30).chamfer(0, 30, 1),
  e07: () => { const r = R('e07').mount(45).tool('rough').face().drill('centerDrill', 3.15, 4).drill('drill', 10, 36).drill('drill', 19.8 - 1.3, SMALL() ? 41 : 36).tool('rough').od(36, 34, { from: 40 }); return r.tool('bore', { grade: 'k10', bar: 12, nose: 0.4 }, 20, true).bore(20.015, 34, { from: 18.5 }).part_(30); },
  e08: () => R('e08').mount(30, '4jaw').tool('rough', { grade: 'hss', nose: 1.2 }, 50).face().od(28, 20, { from: 57, ap: 0.6, f: 0.12, last: 0.6 }),
  e09: () => R('e09').mount(60).tool('rough').face().od(19.85, 25, { from: 25 }).tool('groove', { width: 3 }, 20).plunge(25, 17.5, 28).tool('chamfer', {}, 20).chamfer(0, 19.85, 1.5).tool('thread', {}, 20).thread(0, 23.5, 19.85, 1.5),
  e10: () => { const r = R('e10').mount(45).tool('rough').face().drill('centerDrill', 3.15, 4).drill('drill', 10, 32).drill('drill', 17.5, 32).tool('rough').od(36, 29, { from: 40 }).tool('bore', { grade: 'k10', bar: 12 }, 18).bore(18.45, 30, { from: 17.5 }).tool('threadInt', { bar: 10 }, 20).thread(0, 27, 20.2, 1.5, true); return r.part_(25); },
  e11: () => { const r = R('e11').mount(50).tool('rough').face().od(30, 30, { from: 40 }), L = r.L; r.stop(); L.setCompAngle(2.862); L.comp = 5; r.tool('finish', {}, 30, true); for (const c of [1.6, 0.6, 0]) { L.comp = 5; r.go('z', -1); r.go('x', 27 - 0.1 + c); for (let i = 0; i < 20000 && r.end - L.tip()[0] < 29.9; i++) { L.jog('comp', 1.6 / 60); L.advance(1 / 60); } r.go('x', 42); } return r; },
  e12: () => { const r = R('e12').mount(50).tool('rough', { grade: 'k10' }).face().drill('centerDrill', 3.15, 4).drill('drill', 15.8 - 1.8, 36).tool('rough', { grade: 'k10' }).od(56, 34, { from: 60 }).tool('groove', { width: 3, grade: 'k10' }, 56); for (const z of [14, 16.5, 19]) r.plunge(z, 40, 60); return r.tool('bore', { grade: 'k10', bar: 8 }, 16, true).bore(16.02, 34, { from: 14 }).part_(30); },
  e13: () => R('e13').mount(52).tool('rough').face().drill('centerDrill', 4, 5).drill('drill', 10, 40).drill('drill', 18.5, 40).tool('rough').od(76, 36, { from: 80 }).tool('rough', {}, 58).od(40, 20, { from: 76, ap: 1.5 }).tool('chamfer', {}, 40).chamfer(0, 40, 1).tool('bore', { bar: 12 }, 20).bore(20.05, 37, { from: 18.5 }).part_(32),
  e14: () => { const r = R('e14').mount(50).tool('rough', { grade: 'k10' }).face().drill('centerDrill', 3.15, 4).drill('drill', 12, 45).tool('rough', { grade: 'k10' }).od(19.85, 15, { from: 37 }).tool('groove', { width: 3, grade: 'k10' }, 20).plunge(15, 17.5, 40).tool('thread', { grade: 'k10' }, 20).thread(0, 13.5, 19.85, 1.5); r.part_(40); r.part.flip(); r.piece = null; return r.mount(28).tool('bore', { grade: 'k10', bar: 8 }, 18).bore(18.45, 16, { from: 12 }).tool('threadInt', { grade: 'k10', bar: 10 }, 20).thread(0, 13.8, 20.2, 1.5, true); },
  e15: () => { const r = R('e15').mount(40).tool('rough').face().drill('centerDrill', 3.15, 5.5); r.mount(160).center(); return r.tool('finish', { nose: 0.4 }, 30, true).od(24, 146, { ap: 0.5, last: 0.4, ff: 0.08, f: 0.12, from0: -1 }).od(20, 40, { from: 24, ap: 0.6, last: 0.4, from0: -1 }); },
  e16: () => R('e16').mount(55).tool('rough', { nose: 1.2 }).face().od(70, 45, { from: 80, ap: 1.5 }).tool('rough', {}, 60).od(50, 22, { from: 70, ap: 1.5 }).tool('chamfer', {}, 50).chamfer(0, 50, 1.5),
  e18: () => R('e18').mount(60).tool('rough').face().od(20, 15, { from: 25 }).tool('chamfer', {}, 20).chamfer(0, 20, 1).part_(25),
  e19: () => R('e19').mount(60).tool('rough').face().od(46, 50, { from: 50 }).od(35.5, 35, { from: 46 }).od(25.5, 18, { from: 35.5 }).tool('finish', {}, 35, true).od(35, 35, { from: 35.5, last: 0.3, ff: 0.08, from0: 17 }).od(24.975, 18, { from: 25.5, last: 0.3, ff: 0.08 }).tool('groove', { width: 3 }, 25).plunge(18, 23, 40).tool('chamfer', {}, 25).chamfer(0, 25, 1),
  e20a: () => R('e20a').mount(60).tool('rough').face().od(25.5, 45, { from: 50 }).od(19.85, 15, { from: 25.5 }).tool('finish', {}, 25, true).od(24.975, 45, { from: 25.5, last: 0.3, ff: 0.08, from0: 13 }).tool('groove', { width: 3 }, 20).plunge(15, 17.5, 34).tool('chamfer', {}, 20).chamfer(0, 19.85, 1.5).tool('thread', {}, 20).thread(0, 13.5, 19.85, 1.5),
  e20b: () => R('e20b').mount(45).tool('rough').face().drill('centerDrill', 3.15, 4).drill('drill', 10, 34).drill('drill', 20, SMALL() ? 40 : 34).tool('rough').od(36, 32, { from: 40 }).tool('bore', { grade: 'k10', bar: 16 }, 25, true).bore(25.03, 33, { from: 20 }).part_(28),
  e20c: () => R('e20c').mount(40).tool('rough', { grade: 'k10' }).face().drill('centerDrill', 3.15, 4).drill('drill', 10, 24).drill('drill', 17.5, 24).tool('bore', { grade: 'k10', bar: 12 }, 18).bore(18.45, 22, { from: 17.5 }).tool('threadInt', { grade: 'k10', bar: 10 }, 20).thread(0, 19, 20.2, 1.5, true).part_(16),
};
Rig.prototype.center = function center() { this.L.car = Math.min(this.L.car, this.end + 20); this.tail('liveCenter'); const L = this.L; for (let i = 0; i < 3000 && !L.wp.supported; i++) { L.jog('quill', 0.1); L.advance(1 / 60); } assert.ok(L.wp.supported, 'not supported'); return this; };
/** The parts are spread over several test files, so that they run side by side. */
export function makeParts(ids, machine = Rig.machine) {
  for (const id of ids) test(`${id} can be made on ${machine}`, () => { Rig.machine = machine; JOBS[id]().check(); });
}

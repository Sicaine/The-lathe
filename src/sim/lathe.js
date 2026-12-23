import { Emitter, clamp, damp } from '../core/events.js';
import { minStickOut } from '../machines/specs.js';
import { goodPlay, mountable, ratio, sameTrain } from './drive.js';
import { GRADES, tipOffset, tipProfile } from './tools.js';
import { NT, Workpiece } from './workpiece.js';

const TAU = Math.PI * 2;
/** How fast hands turn the wheels, in turns per second: fastest, brisk, careful. */
export const HAND = { z: [2.5, 1.6, 0.08], x: [3.5, 2.5, 0.15], comp: [3.5, 2, 0.15], quill: [3.5, 2.5, 0.15] };
const HURRY = { z: 60, x: 15, comp: 12, quill: 15 }; // mm/s, most that the time lapse adds when nothing is cut

/**
 * The machine with everything that is mounted on it.
 *
 * Axes: z along the spindle from the nose to the tailstock, x = radius towards
 * the operator. `advance(dt)` integrates in real seconds. All results go out
 * through `on(event)`: see README for the event list.
 */
export class Lathe extends Emitter {
  #lapse = false;
  constructor(spec) {
    super();
    this.spec = spec;
    this.sel = Object.fromEntries(spec.selectors.map((s) => [s.id, s.value]));
    // behind the end cover: gear train (null: as delivered), quadrant, tooth play, belt
    this.drive = spec.drive ? { open: false, t: spec.drive.std, clamped: true, play: 0.05, tight: true } : null;
    this.pot = 0.35;
    this.main = false; this.estop = false; this.guard = true; this.lever = 0;
    this.chuckKey = false; this.coolant = false; this.brake = false;
    this.rpm = 0; this.phi = 0; this.revs = 0; this.load = 0;
    this.stallTime = 0;

    const { travel } = spec;
    this.car = Math.min(spec.chuck.body + spec.chuck.jaw + 170, travel.z[1]); this.cross = Math.min(90, travel.x[1]); this.comp = 20; this.compAngle = 0;
    this.pending = { z: 0, x: 0, comp: 0, quill: 0 };
    this.dial = { z: 0, x: 0, comp: 0, quill: 0 }; // handwheel travel, unwrapped
    this.zero = { z: 0, x: 0, comp: 0, quill: 0 }; // scale ring settings
    this.lash = 0;
    this.feedAxis = null; // 'z' | 'x'
    this.feedDir = -1; // -1 towards chuck / centre
    this.halfNut = false; this.nutPhase = 0;
    this.stopZ = null; // bed stop
    this.locked = { z: false };

    this.chuck = '3jaw';
    this.wp = null; // {part, z0, clampLen, tight, trueRun}
    this.tool = null;
    this.tail = { z: spec.centers + 40, quill: 0, locked: false, tool: null, packed: 0, inHole: 0 };
    this.steady = null; // {z}
    this.indicator = null; // {z}

    this.cut = this.#idleCut();
    this.accident = null;
    this.warp = 1;
    this.chuckDamage = 0;
    this.time = 0;
    this.carry = 0;
    this.stats = { violations: [], cuts: 0, brokenTools: 0, accidents: 0, removed: 0 };
  }

  #idleCut() {
    return { active: false, force: 0, power: 0, torque: 0, depth: 0, feed: 0, vc: 0, mrr: 0, chatter: 0, ra: 0, temp: 20, chipTemp: 20, kind: '', interrupted: 0, z: 0, r: 0, raw: 0 };
  }

  // --- derived values ------------------------------------------------------

  /** Selected spindle speed. */
  get setRpm() {
    const r = this.spec.rpm(this.sel);
    return typeof r === 'number' ? r : r.min + (r.max - r.min) * this.pot;
  }
  /** Closest distance between carriage and tailstock. */
  get gap() { return this.spec.centerHeight < 100 ? 26 : 50; }
  /** Feed and pitch the gears give now. A loose quadrant drives nothing. */
  get gear() {
    const d = this.drive; if (d && !d.clamped) return { long: 0, cross: 0, pitch: 0 };
    return this.spec.feed(this.sel, d?.t ? ratio(d.t) : undefined);
  }
  get jawFace() { return this.spec.chuck.body + this.spec.chuck.jaw; }

  /** Tip position [z, x] in machine coordinates. */
  tip(tool = this.tool) {
    const o = tool ? tipOffset(tool) : [0, 0];
    const a = (this.compAngle * Math.PI) / 180;
    return [this.car - this.comp * Math.cos(a) + o[0], this.cross + this.comp * Math.sin(a) + o[1]];
  }
  /** Tip of whatever sits in the quill. */
  get tailTip() { return this.tail.z - this.tail.quill - (this.tail.tool?.reach ?? 0); }

  get spinning() { return Math.abs(this.rpm) > 4; }
  get centered() { return this.wp ? this.runout(this.wp.z0 + this.wp.part.extent()[1] - 4) : 0; }

  /** Total indicator reading at machine position z. */
  runout(z) {
    if (!this.wp) return 0;
    const { part, z0 } = this.wp;
    const i = part.cell(z - z0);
    if (part.empty(i)) return 0;
    let lo = Infinity, hi = -Infinity;
    for (let t = 0; t < NT; t += 2) {
      const r = part.spindleRadius(i, t, this.#clampZ());
      if (r < lo) lo = r;
      if (r > hi) hi = r;
    }
    return hi - lo;
  }

  #clampZ() { return this.jawFace - this.wp.z0; }
  get clampZ() { return this.wp ? this.#clampZ() : 0; }

  /** Dial indicator on top of the part: radius under the plunger. */
  indicatorReading() {
    if (!this.indicator || !this.wp) return null;
    const { part, z0 } = this.wp;
    const i = part.cell(this.indicator.z - z0);
    if (part.empty(i)) return null;
    const a = ((-this.phi / TAU) % 1 + 1) % 1 * NT;
    const t = Math.floor(a), f = a - t;
    const r0 = part.spindleRadius(i, t % NT, this.#clampZ()), r1 = part.spindleRadius(i, (t + 1) % NT, this.#clampZ());
    return r0 + (r1 - r0) * f;
  }

  // --- controls ------------------------------------------------------------

  violate(id) {
    this.stats.violations.push({ id, t: this.time });
    this.emit('violation', { id });
  }

  setMain(on) {
    this.main = on;
    if (!on) this.lever = 0;
    this.emit('control', { id: 'main', value: on });
  }
  pressEstop() {
    this.estop = true; this.lever = 0;
    this.emit('control', { id: 'estop', value: true });
  }
  releaseEstop() { this.estop = false; this.emit('control', { id: 'estop', value: false }); }

  setGuard(closed) {
    if (!closed && this.spinning) { this.lever = 0; this.violate('guardOpen'); }
    this.guard = closed;
    this.emit('control', { id: 'guard', value: closed });
  }

  setCoolant(on) { this.coolant = on; this.emit('control', { id: 'coolant', value: on }); }

  /** Spindle lever: 1 forward, 0 stop, -1 reverse. Returns false when blocked. */
  setLever(v) {
    if (v && !this.accident) {
      const why = !this.main ? 'noMain' : this.estop ? 'estop' : !this.guard ? 'guard' : this.drive?.open ? 'coverOpen' : this.drive && !this.drive.tight ? 'beltSlack' : null;
      if (why) { this.lever = 0; this.emit('blocked', { id: why }); return false; }
      if (this.lever && v !== this.lever && this.spinning && Math.abs(this.rpm) > 400) this.violate('reverseFast');
    }
    this.lever = v;
    this.emit('control', { id: 'lever', value: v });
    if (v && this.chuckKey) { this.crash('keyFlies'); return false; }
    if (v && this.wp && this.wp.tight < 0.5) { this.crash('looseWork'); return false; }
    return true;
  }

  select(id, value) {
    const s = this.spec.selectors.find((q) => q.id === id);
    if (!s || value < 0 || value >= s.positions.length || value === this.sel[id]) return false;
    if (this.spinning) {
      if (s.electric) { this.lever = 0; }
      else { this.emit('grind', {}); this.violate('shiftRunning'); return false; }
    }
    if (id === this.spec.drive?.beltSel) {
      if (!this.#handsInDrive()) return false;
      if (this.drive.tight) { this.emit('blocked', { id: 'beltTight' }); return false; }
    }
    this.sel[id] = value;
    this.emit('control', { id, value });
    return true;
  }
  setPot(v) { this.pot = clamp(v, 0, 1); this.emit('control', { id: 'pot', value: this.pot }); }

  // --- change gears and belt -------------------------------------------------

  /** End cover over wheels and belts. The spindle does not start while it is open. */
  setCover(open) {
    if (!this.drive) return false;
    if (open && (this.spinning || this.lever)) { this.lever = 0; this.violate('coverRunning'); return false; }
    this.drive.open = open; this.emit('control', { id: 'cover', value: open }); return true;
  }
  /** Fingers go between the wheels only with the cover open and the power off. */
  #handsInDrive() {
    if (!this.drive) return false;
    if (this.spinning) { this.violate('handsRunning'); return false; }
    if (!this.drive.open) { this.emit('blocked', { id: 'coverShut' }); return false; }
    if (this.main) { this.emit('blocked', { id: 'powerOn' }); return false; }
    return true;
  }
  /** Clamp or loosen the quadrant that carries the studs. */
  setQuadrant(clamped) {
    if (!this.#handsInDrive()) return false;
    this.drive.clamped = clamped; this.emit('control', { id: 'quadrant', value: clamped }); return true;
  }
  /** Put on another gear train, or the drive as delivered. */
  setTrain(t) {
    if (!this.#handsInDrive()) return false;
    if (this.drive.clamped) { this.emit('blocked', { id: 'quadClamped' }); return false; }
    if (t && !mountable(this.spec.drive, t)) { this.emit('blocked', { id: 'noFit' }); return false; }
    this.#swap(t); this.drive.play = 0.3; // wheels sit apart until they are set
    this.emit('control', { id: 'wheel', value: t }); return true;
  }
  #swap(t) {
    const old = this.drive.t; if (sameTrain(old, t)) return;
    if (this.spec.drive.flips && !old !== !t) { this.feedDir = -this.feedDir; this.emit('feedFlipped', {}); }
    this.drive.t = t && [...t];
  }
  setPlay(mm) {
    if (!this.#handsInDrive()) return false;
    if (this.drive.clamped) { this.emit('blocked', { id: 'quadClamped' }); return false; }
    this.drive.play = clamp(mm, 0, 0.3); this.emit('control', { id: 'play', value: this.drive.play }); return true;
  }
  setBeltTight(on) {
    if (!this.#handsInDrive()) return false;
    this.drive.tight = on; this.emit('control', { id: 'tension', value: on }); return true;
  }
  /** Shortcut: the whole change done properly, cover shut again. */
  fitDrive({ train, belt } = {}) {
    const d = this.drive; if (!d) return false;
    if (this.spinning) { this.violate('handsRunning'); return false; }
    if (train !== undefined) { if (train && !mountable(this.spec.drive, train)) { this.emit('blocked', { id: 'noFit' }); return false; } this.#swap(train); d.play = 0.05; d.clamped = true; }
    if (belt !== undefined) { this.sel[this.spec.drive.beltSel] = belt; d.tight = true; }
    d.open = false; this.emit('control', { id: 'cover', value: false }); return true;
  }
  /** Take over a saved state, with the cover shut. */
  restoreDrive(s) {
    if (!this.drive || !s || (s.t && !mountable(this.spec.drive, s.t)) || (!s.t && this.spec.drive.std)) return;
    this.drive = { ...this.drive, t: s.t, clamped: s.clamped !== false, play: s.play ?? 0.05, tight: s.tight !== false };
  }
  /** Can the train carry the feed? Too tight howls, too loose hammers. */
  #trainRuns() {
    const d = this.drive; if (!d) return true;
    if (!d.clamped) { this.emit('blocked', { id: 'quadLoose' }); return false; }
    if (d.t && !goodPlay(d.play)) { this.emit('grind', {}); this.emit('blocked', { id: d.play < 0.05 ? 'playTight' : 'playLoose' }); return false; }
    return true;
  }

  setFeed(axis) {
    if (axis && !this.#trainRuns()) return false;
    if (axis === 'x' && !this.gear.cross) { this.emit('blocked', { id: 'noCross' }); return false; }
    if (axis && this.halfNut) { this.emit('blocked', { id: 'nutLocked' }); return false; }
    if (axis === 'z' && this.spec.fixedNut && this.feedAxis !== 'z') this.#meshLeadScrew();
    this.feedAxis = axis;
    this.emit('control', { id: 'feed', value: axis });
    return true;
  }
  setFeedDir(d) {
    if (this.spinning) { this.emit('grind', {}); this.violate('shiftRunning'); return false; }
    this.feedDir = d; this.emit('control', { id: 'feedDir', value: d }); return true;
  }
  /** Nut or coupling catch only where the lead screw lines up with the spindle. */
  #meshLeadScrew() {
    const ls = this.spec.leadscrew, drive = this.feedDir * this.gear.pitch * this.revs, off = (((this.car - drive) % ls) + ls) % ls;
    this.car += off < ls / 2 ? -off : ls - off;
  }
  /** The half nut only drops in where the lead screw thread lines up. */
  setHalfNut(on) {
    if (on && this.feedAxis) { this.emit('blocked', { id: 'feedLocked' }); return false; }
    if (on && this.spec.fixedNut) return this.setFeed('z');
    if (on && !this.#trainRuns()) return false;
    if (on) this.#meshLeadScrew();
    this.halfNut = on;
    this.emit('control', { id: 'halfNut', value: on });
    return true;
  }

  /** Slide speed in mm/s when a hand turns the wheel: 0 fastest, 1 brisk, 2 careful. */
  handSpeed(axis, pace = 1) {
    const v = HAND[axis][pace] * this.spec.dial[axis];
    return pace === 2 ? Math.max(v, 0.2) : v; // the wheel of a bench lathe needs more turns
  }
  /** Time lapse for long ways by hand while nothing is cut. */
  #hurry(axis) { const v = this.handSpeed(axis, 0); return clamp(HURRY[axis] / v, 1, this.warp); }
  /** Keep a wheel turning for `dt` real seconds. */
  crank(axis, dir, dt, pace = 1) {
    this.jog(axis, dir * this.handSpeed(axis, pace) * dt * (this.lapsing ? this.warp : pace === 2 ? 1 : this.#hurry(axis)));
  }
  /** Turn a handwheel by `mm` slide travel. */
  jog(axis, mm) {
    if (this.accident) return;
    if ((axis === 'z' && (this.feedAxis === 'z' || this.halfNut)) || (axis === 'x' && this.feedAxis === 'x')) return; // wheel is disengaged
    if (axis === 'z' && this.locked.z) { this.emit('blocked', { id: 'carriageLocked' }); return; }
    this.pending[axis] = clamp(this.pending[axis] + mm, -60, 60);
  }

  // --- shortcuts of the simulation, a real machine has none of them ---------

  /** Put the slides somewhere at once. The scale rings follow. */
  place(car, cross = this.cross) {
    const { travel } = this.spec, z = clamp(car, travel.z[0], travel.z[1]), x = clamp(cross, travel.x[0], travel.x[1]);
    this.dial.z += z - this.car; this.dial.x -= x - this.cross; this.car = z; this.cross = x;
    this.pending.z = this.pending.x = 0;
  }
  get canSlide() { return !this.spinning && !this.lever && !this.feedAxis && !this.halfNut && !this.accident; }
  /** Push a slide by `mm` without its wheel. Stops where the tool touches. */
  slide(axis, mm) {
    if (!this.canSlide) return false;
    const n = Math.ceil(Math.abs(mm)), room = this.tail.z - this.gap + 5; let free = true;
    for (let i = 0; i < n && free; i++) {
      const from = this.tip(), saved = [this.car, this.cross, this.comp], dial = { ...this.dial };
      if (axis === 'z') this.place(Math.min(this.car + mm / n, Math.max(room, this.car)), this.cross); else this.place(this.car, this.cross + mm / n);
      const at = axis === 'z' ? this.car : this.cross;
      this.#cutting(from, this.tip(), 0, 0, saved);
      if ((axis === 'z' ? this.car : this.cross) !== at) { this.dial = dial; free = false; }
    }
    return free;
  }

  setTool(tool) {
    if (this.spinning) { this.violate('toolRunning'); return false; }
    this.tool = tool;
    this.emit('tool', { tool });
    return true;
  }
  setCompAngle(deg) { this.compAngle = clamp(deg, -60, 60); this.emit('control', { id: 'compAngle', value: this.compAngle }); }

  // --- readout -------------------------------------------------------------

  droValue() {
    const [z, x] = this.tip();
    const o = this.tool?.dro ?? { x: 0, z: 0 };
    return { x: 2 * (x - o.x), z: z - o.z };
  }
  /** Tell the readout that the current position is diameter / length `v`. */
  droSet(axis, v) {
    if (!this.tool) return;
    const [z, x] = this.tip();
    this.tool.dro ??= { x: 0, z: 0, setX: false, setZ: false };
    if (axis === 'x') { this.tool.dro.x = x - v / 2; this.tool.dro.setX = true; }
    else { this.tool.dro.z = z - v; this.tool.dro.setZ = true; }
    this.emit('dro', { axis, value: v });
  }
  zeroDial(axis) { this.zero[axis] = this.dial[axis]; this.emit('control', { id: 'zeroDial', value: axis }); }
  dialValue(axis) {
    const per = this.spec.dial[axis];
    const v = (((this.dial[axis] - this.zero[axis]) % per) + per) % per;
    return axis === 'x' && this.spec.dial.xDia ? v * 2 : v;
  }

  // --- work holding --------------------------------------------------------

  /**
   * Put a part into the chuck, only lightly tightened.
   * @param stickOut  mm between jaw face and the right end of the part
   */
  mount(part, stickOut) {
    const [a, b] = part.extent();
    const len = b - a;
    const maxClamp = this.spec.chuck.jaw - 2;
    const wall = part.wall(part.cell(b - 3));
    const r = Math.max(part.outer(a + 5).d / 2, wall.ro);
    const out = clamp(stickOut, minStickOut(this.spec, r * 2, len), len - 8);
    const clampLen = Math.min(maxClamp, len - out);
    const z0 = this.jawFace + out - b;
    const known = part.surface(a + 10).cut > 0.8;
    // A worn three jaw chuck holds a few hundredths off; a black bar far more.
    const four = this.chuck === '4jaw';
    const e = four ? 0.9 + Math.random() * 1.2 : known ? 0.015 + Math.random() * 0.02 : 0.05 + Math.random() * 0.1;
    const tilt = four ? 0.004 : known ? 0.0002 : 0.003 + Math.random() * 0.004;
    const p = Math.random() * TAU, q = p + (Math.random() - 0.5);
    // Clamp on the turned surface: its centre, not the raw axis, meets the jaws.
    const [ax, ay] = part.meanAxis(clamp(this.jawFace - 10 - z0, a, b));
    part.setup = { ex: e * Math.cos(p) - ax, ey: e * Math.sin(p) - ay, tx: tilt * Math.cos(q), ty: tilt * Math.sin(q) };
    this.wp = { part, z0, clampLen, tight: 0.25, stickOut: out, clampR: part.outer(clamp(this.jawFace - 10 - z0, a, b)).d / 2, supported: false };
    this.guard = false;
    this.emit('load', { part });
    return this.wp;
  }
  unload() {
    const p = this.wp?.part;
    if (!p || this.spinning) return null;
    this.wp = null; this.indicator = null; this.steady = null;
    this.emit('unload', { part: p });
    return p;
  }
  tighten(level) {
    if (!this.wp) return;
    if (this.spinning) { this.violate('handsRunning'); return; }
    const s = this.wp.part.setup;
    if (level > this.wp.tight && level >= 1) { // final tightening moves the part a little
      s.ex += (Math.random() - 0.5) * 0.008; s.ey += (Math.random() - 0.5) * 0.008;
    }
    this.wp.tight = level;
    this.emit('clamp', { level });
  }
  /**
   * Hit the part from above with a soft hammer (or move the opposite jaw).
   * @param strength 0..1
   */
  hammer(z, strength) {
    if (!this.wp) return;
    if (this.spinning) { this.violate('handsRunning'); return; }
    const { part, tight, z0 } = this.wp;
    const s = part.setup, clampZ = this.#clampZ();
    const zp = z - z0;
    const t = (((-this.phi / TAU) % 1) + 1) % 1 * TAU; // part angle on top
    const soft = tight < 0.5 ? 1 : 0.12;
    const d = strength ** 1.6 * 0.55 * soft * (this.chuck === '4jaw' ? 1.6 : 1) * (0.9 + Math.random() * 0.2);
    const arm = Math.max(12, zp - clampZ);
    const share = this.chuck === '4jaw' ? 0.65 : 0.2;
    const dx = -d * Math.cos(t), dy = -d * Math.sin(t);
    s.ex += dx * share; s.ey += dy * share;
    s.tx += (dx * (1 - share)) / arm; s.ty += (dy * (1 - share)) / arm;
    this.emit('hammer', { strength, d, soft });
  }
  /** Assisted centring: leaves what a careful trainee would leave. */
  autoCenter() {
    if (!this.wp) return;
    const { part } = this.wp, s = part.setup, c = this.#clampZ();
    const [, b] = part.extent();
    const [x1, y1] = part.meanAxis(c + 3), [x2, y2] = part.meanAxis(b - 3);
    const L = Math.max(1, b - c - 6);
    const r = () => (Math.random() - 0.5) * 0.008;
    s.tx = -(x2 - x1) / L; s.ty = -(y2 - y1) / L;
    s.ex = -x1 + r(); s.ey = -y1 + r();
    this.emit('autoCenter', {});
  }
  turnByHand(rad) {
    if (this.spinning || this.lever) return;
    this.phi += rad; this.revs += rad / TAU;
    this.emit('handTurn', { rad });
  }

  /** The time lapse runs everything faster while the machine cuts or feeds. */
  get lapsing() { return this.spinning && !!(this.cut.active || this.feedAxis || this.halfNut); }

  // --- time ----------------------------------------------------------------

  advance(dtReal) {
    const dt = Math.min(dtReal, 0.05);
    this.#lapse = this.lapsing;
    const total = dt * (this.#lapse ? this.warp : 1);
    const parts = Math.ceil(total / 0.02);
    for (let i = 0; i < parts && !this.accident; i++) this.#step(total / parts);
    if (this.accident) { this.rpm = damp(this.rpm, 0, 4, dt); this.phi += (this.rpm / 60) * TAU * dt; this.cut = this.#idleCut(); }
  }

  #step(dt) {
    this.time += dt;
    this.#spindle(dt);
    const dRev = (this.rpm / 60) * dt;
    const from = this.tip();
    const saved = [this.car, this.cross, this.comp];
    this.#axes(dt, dRev);
    const to = this.tip();
    const turned = this.#cutting(from, to, dRev, dt, saved);
    this.phi += dRev * TAU; this.revs += dRev;
    this.#tailstock(dt, dRev, turned);
    this.#thermal(dt);
  }

  #spindle(dt) {
    const target = this.main && !this.estop && this.guard ? this.lever * this.setRpm : 0;
    const a = this.spec.accel * (target === 0 || Math.sign(target) !== Math.sign(this.rpm) ? 1.6 : 1) * (this.estop ? 1.6 : 1);
    const d = target - this.rpm;
    this.rpm += clamp(d, -a * dt, a * dt);
    if (this.load > 1.05 && target) {
      this.rpm *= 1 - Math.min(0.9, (this.load - 1) * 2.5 * dt);
      this.stallTime += dt;
      if (this.stallTime > 2.2) { this.lever = 0; this.stallTime = 0; this.emit('stall', {}); }
    } else this.stallTime = Math.max(0, this.stallTime - dt);
  }

  #axes(dt, dRev) {
    const take = (axis) => {
      const lim = this.handSpeed(axis, 0) * (this.#lapse ? 1 : this.#hurry(axis)) * dt, d = clamp(this.pending[axis], -lim, lim);
      this.pending[axis] -= d;
      return d;
    };
    const { travel, backlash } = this.spec;
    let dz = take('z');
    this.dial.z += dz;
    const zMax = Math.min(travel.z[1], this.tail.z - this.gap + 5);
    if (this.spinning && !this.locked.z) {
      if (this.halfNut) dz = this.feedDir * this.gear.pitch * dRev;
      else if (this.feedAxis === 'z') dz = this.feedDir * this.gear.long * (this.spec.fixedNut ? dRev : Math.abs(dRev));
    }
    this.#feedLimit();
    let car = this.car + dz;
    if (this.stopZ !== null && car < this.stopZ && this.car >= this.stopZ - 1e-6) {
      car = this.stopZ;
      if (this.feedAxis === 'z') { this.feedAxis = null; this.emit('stopHit', {}); }
      if (this.halfNut && this.spinning) { this.crash('nutStop'); }
    }
    if (this.halfNut || this.feedAxis === 'z') this.dial.z += car - this.car;
    this.car = clamp(car, travel.z[0], zMax);
    if (car !== this.car && this.feedAxis === 'z') { this.feedAxis = null; this.emit('stopHit', {}); }

    // Cross slide: the wheel first has to take up the play of the spindle nut.
    const dx = take('x');
    this.dial.x -= dx; // scale counts up while feeding in
    let mx = 0;
    if (dx) {
      const l = clamp(this.lash + dx, 0, backlash);
      mx = dx - (l - this.lash);
      this.lash = l;
    }
    if (this.feedAxis === 'x' && this.spinning) {
      mx = this.feedDir * this.gear.cross * Math.abs(dRev);
      this.dial.x -= mx; this.lash = this.feedDir < 0 ? 0 : backlash;
    }
    const cross = this.cross + mx;
    this.cross = clamp(cross, travel.x[0], travel.x[1]);
    if (cross !== this.cross && this.feedAxis === 'x') { this.feedAxis = null; this.emit('stopHit', {}); }

    const dc = take('comp');
    this.comp = clamp(this.comp + dc, 0, travel.comp);
    this.dial.comp += dc;
    const dq = take('quill');
    if (dq) {
      const q = this.tail.quill + dq;
      this.tail.move = clamp(q, 0, this.spec.quill) - this.tail.quill;
      this.dial.quill += dq;
    } else this.tail.move = 0;
  }

  /** Above the speed the maker allows the feed clutch lets go. */
  #feedLimit() {
    const max = this.feedAxis && this.spec.feedMax?.[this.feedAxis]; if (!max) return;
    if (Math.abs(this.rpm) * (this.feedAxis === 'z' ? this.gear.long : this.gear.cross) > max * 1.02) { const axis = this.feedAxis; this.feedAxis = null; this.emit('blocked', { id: 'feedFast', max, axis }); this.emit('control', { id: 'feed', value: null }); }
  }

  /** Stiffness of the clamped bar at machine position z in N/mm. */
  stiffness(z) {
    const { part, z0 } = this.wp;
    const over = Math.max(4, z - this.jawFace);
    const mid = part.cell(clamp((this.jawFace + z) / 2 - z0, 0, part.length - 1));
    const w = part.wall(mid);
    const I = (Math.PI / 4) * Math.max(1, w.ro ** 4 - w.ri ** 4);
    const E = part.mat.E;
    let k = (3 * E * I) / over ** 3;
    const [, b] = part.extent();
    const L = Math.max(10, z0 + b - this.jawFace);
    if (this.wp.supported) { // fixed - pinned beam
      const a = Math.min(over, L - 3), c = L - a;
      k = (12 * E * I * L ** 3) / (a ** 3 * c ** 2 * (3 * L + a));
    }
    if (this.steady) k += 60000 * Math.exp(-(((z - this.steady.z) / 60) ** 2)) + (z < this.steady.z ? 9000 : 2500);
    const K = this.spec.stiffness;
    return 1 / (1 / k + 1 / K);
  }

  #cutting(from, to, dRev, dt, saved) {
    const idle = () => {
      const c = this.cut;
      if (c.active) { c.active = false; this.emit('cutEnd', {}); }
      c.force = damp(c.force, 0, 18, dt); c.power = damp(c.power, 0, 18, dt); c.mrr = 0; c.chatter = damp(c.chatter, 0, 10, dt); c.interrupted = 0;
      this.load = damp(this.load, 0, 8, dt);
      if (this.tool) this.tool.temp = damp(this.tool.temp, 20, this.coolant ? 1.6 : 0.35, dt);
      return 0;
    };
    const tool = this.tool, wp = this.wp;
    if (!tool) return idle();
    const { chuck } = this.spec;
    const moved = Math.hypot(to[0] - from[0], to[1] - from[1]);

    // Tool against chuck
    const q = Math.min(1, chuck.d / 160), jawR = Math.max(wp ? wp.clampR + 26 * q : 40 * q, 44 * q);
    const inJaw = to[0] < this.jawFace - 0.2 && Math.abs(to[1]) < jawR, inBody = to[0] < chuck.body && Math.abs(to[1]) < chuck.d / 2;
    if ((inJaw || inBody) && !(tool.kind === 'int' && wp && to[1] < this.#boreRoom(to[0]))) {
      if (this.spinning) { this.crash('hitChuck'); return 0; }
      [this.car, this.cross, this.comp] = saved; this.pending.z = this.pending.x = this.pending.comp = 0;
      if (moved) this.emit('touch', { what: 'chuck' });
      return idle();
    }
    if (!wp) return idle();

    const part = wp.part, clampZ = this.#clampZ();
    const prof = tipProfile(tool, part.dz);
    const inside = tool.kind === 'int';
    const hOff = tool.height;
    // A tip above or below centre cuts on a larger radius and never reaches 0.
    const radius = (x) => (inside ? x : Math.sign(x || 1) * Math.sqrt(x * x + hOff * hOff));

    if (inside && moved && to[1] > 0) { // boring bar must fit into the hole
      const zEnd = wp.z0 + part.extent()[1];
      if (to[0] < zEnd) {
        const hole = part.wall(part.cell(clamp(to[0] - wp.z0 + 1, 0, zEnd - wp.z0 - 0.5))).ri;
        const face = part.wall(part.cell(part.extent()[1] - 1)).ri;
        if (Math.min(hole, face) < 0.5 || tool.bar * 0.55 > Math.min(face, hole) + 1.2) {
          if (this.spinning) { this.crash('barHitsFace'); return 0; }
          [this.car, this.cross, this.comp] = saved; this.pending.z = this.pending.x = this.pending.comp = 0;
          this.emit('touch', { what: 'work' }); return idle();
        }
      }
    }

    if (!this.spinning) {
      const back = Math.abs(to[0] - from[0]) < 1e-6 && (inside ? to[1] < from[1] : to[1] > from[1]); // straight out is always free
      if (moved && !back && this.#penetrates(to, prof, inside, radius)) {
        [this.car, this.cross, this.comp] = saved; this.pending.z = this.pending.x = this.pending.comp = 0;
        this.emit('touch', { what: 'work' });
      }
      return idle();
    }

    const slices = Math.abs(dRev) * NT + this.carry;
    const N = Math.floor(slices);
    this.carry = slices - N;
    if (!N) return this.cut.active ? 1 : idle();
    if (tool.op === 'knurl') return this.#knurling(to, dRev, dt) || idle();

    const c = this.cut;
    const soft = this.stiffK ?? 20000;
    const push = clamp(((c.force || 0) * (inside ? 0.25 : 0.32)) / soft, 0, 0.6);
    const amp = c.chatter * 0.05;
    const res = { vol: 0, depth: 0, cells: 0, raw: 0 };
    let hits = 0;
    const steel = part.mat.tint;
    const tint = steel ? clamp((c.chipTemp - 700) / 500, 0, 1) * (tool.wear * 130 + c.chatter * 25) : 0; // a dull edge burns the surface
    const rough = clamp(Math.round((c.ra || 1.6) * 16), 6, 255);
    const base = Math.PI / 2 - this.phi;
    const dir = Math.sign(dRev) || 1;
    for (let k = 1; k <= N; k++) {
      const f = k / N;
      const ang = base - dir * k * (TAU / NT);
      const t = ((Math.round((ang / TAU) * NT) % NT) + NT) % NT;
      const wob = amp ? amp * Math.sin(k * 0.93 + this.revs * 57 + (from[0] + to[0]) * 2.1) : 0;
      const z = from[0] + (to[0] - from[0]) * f;
      const x = from[1] + (to[1] - from[1]) * f;
      const before = res.cells;
      part.cutSlice(t, z - wp.z0, radius(x) + (inside ? -push : push) + wob, prof, inside, clampZ, rough, tint, res);
      if (res.cells > before) hits++;
    }
    if (!res.cells || res.vol < 1e-7) return idle();
    this.#evaluate(res, hits / N, from, to, dRev, dt, tool, inside);
    this.#checkParted(to[0]);
    return 1;
  }

  /** Free radius for a boring bar inside the chuck area. */
  #boreRoom(z) {
    const { part, z0 } = this.wp;
    return part.empty(part.cell(z - z0)) ? this.spec.bore / 2 : part.wall(part.cell(z - z0)).ro;
  }

  #penetrates(to, prof, inside, radius) {
    const { part, z0 } = this.wp, clampZ = this.#clampZ();
    const t = ((Math.round(((Math.PI / 2 - this.phi) / TAU) * NT) % NT) + NT) % NT;
    const i0 = Math.round((to[0] - z0) / part.dz) + prof.kmin;
    const x = inside ? to[1] : radius(to[1]);
    for (let k = 0; k < prof.h.length; k += 2) {
      const i = i0 + k;
      if (i < 0 || i >= part.n || prof.h[k] === Infinity) continue;
      const p = (t * part.n + i) * 2;
      if (part.R[p] - part.R[p + 1] < 1e-3) continue;
      const off = part.spindleRadius(i, t, clampZ) - part.R[p];
      if (!inside ? part.R[p] + off > x + prof.h[k] + 0.004 : part.R[p + 1] + off < x - prof.h[k] - 0.004) return true;
    }
    return false;
  }

  #evaluate(res, engaged, from, to, dRev, dt, tool, inside) {
    const { part, z0 } = this.wp, mat = part.mat, grade = GRADES[tool.grade];
    const revs = Math.abs(dRev);
    const r = Math.max(0.3, Math.abs(to[1]) + (inside ? 0 : res.depth / 2));
    const vc = (TAU * r * (Math.abs(this.rpm) / 1000)); // m/min
    const path = Math.max(1e-6, TAU * r * revs * Math.max(engaged, 0.05));
    const area = res.vol / path; // chip cross-section mm²
    const feed = Math.max(0.004, Math.hypot(to[0] - from[0], to[1] - from[1]) / revs);
    const width = tool.width || Math.max(res.depth, area / feed);
    const h = Math.max(0.004, area / Math.max(width, 0.02));
    const wrong = this.rpm < 0 && !this.halfNut && tool.op !== 'thread'; // rubbing on the back of the edge
    let kc = mat.kc11 * Math.max(h, 0.01) ** -mat.mc * (1 - (tool.rake - 6) * 0.012) * (1 + tool.wear * 0.9) * (1.15 - 0.15 * grade.sharp);
    if (wrong) kc *= 4;
    if (Math.abs(tool.height) > 0.5) kc *= 1.4;
    const force = kc * area;
    const power = (force * vc) / 60000;
    const torque = (force * r) / 1000;
    const c = this.cut;
    if (!c.active) { c.active = true; this.stats.cuts++; c.force = force * 0.4; this.emit('cutStart', { raw: res.raw > res.cells * 0.5, kind: tool.op }); }
    const s = 14;
    c.force = damp(c.force, force, s, dt); c.power = damp(c.power, power, s, dt); c.torque = torque;
    c.depth = res.depth; c.feed = feed; c.vc = vc; c.interrupted = engaged < 0.97 ? 1 - engaged : 0;
    c.mrr = res.vol / dt; c.kind = tool.op; c.z = to[0]; c.r = r; c.raw = res.raw / res.cells; c.inside = inside; c.area = area; c.wrong = wrong;
    this.stats.removed += res.vol;

    // Chatter: chip width against the dynamic stiffness of the weakest member.
    let k = this.stiffness(to[0]);
    if (inside) k = 1 / (1 / k + 1 / ((3 * 210000 * (Math.PI / 64) * tool.bar ** 4) / tool.reach ** 3 + 900));
    this.stiffK = k;
    const limit = (0.36 * k) / kc * (0.6 + feed * 2.2) * (tool.wear > 0.6 ? 0.6 : 1) * (tool.op === 'part' || tool.op === 'groove' ? 3 : 1);
    const over = width / Math.max(limit, 0.02);
    c.chatter = damp(c.chatter, clamp((over - 1) * 1.2, 0, 1), 5, dt);

    // Heat. Nearly all cutting power becomes heat, most of it leaves in the chip.
    const wet = this.coolant ? 0.72 : 1;
    const dT = 50 * (kc / 2000) ** 0.6 * vc ** 0.48 * (h / 0.2) ** 0.18 * mat.heat * (1 + tool.wear * 0.6) * wet;
    tool.temp = damp(tool.temp, 20 + dT, 2.2, dt);
    c.temp = tool.temp; c.chipTemp = 20 + dT * 0.7;
    const share = 0.12 + 0.25 / (1 + vc / 30);
    const node = clamp(Math.floor(((to[0] - z0) / part.length) * 48), 0, 47);
    const slab = Math.max(0.5, (Math.PI * r * r * part.length) / 48) * (mat.rho / 1000) * mat.cp; // J/K
    part.temps[node] += Math.min(60, (power * 1000 * dt * share) / slab);

    // Tool life after Taylor, plus sudden death when the edge loses hardness.
    const vMax = mat.vc[tool.grade][1] * (tool.op === 'part' || tool.op === 'groove' ? 0.7 : 1);
    const life = 15 * 60 * (vMax / Math.max(vc, 1)) ** Math.min(6, 1 / grade.taylor) / mat.abrasion;
    let wear = dt / clamp(life, 2, 40000);
    if (tool.temp > grade.maxTemp) wear += dt * ((tool.temp - grade.maxTemp) / grade.maxTemp) * 0.4;
    if (wrong) wear += dt * 0.5;
    if (c.raw > 0.5 && mat.group === 'steel' && res.depth < 0.2) wear += dt * 0.004; // scale dulls a shallow cut
    const wasSharp = tool.wear < 0.85;
    tool.wear = Math.min(1, tool.wear + wear);
    if (wasSharp && tool.wear >= 0.85) this.emit('toolWorn', { tool, hot: tool.temp > grade.maxTemp });

    // Surface
    const vMin = mat.vc[tool.grade][0];
    const theo = tool.width ? 0.8 : ((feed * feed) / (32 * Math.max(tool.nose, 0.1))) * 1000;
    const bue = mat.bue * clamp((vMin * 0.75 - vc) / (vMin * 0.75), 0, 1) * 5 * (this.coolant ? 0.6 : 1);
    c.ra = Math.min(15, theo + 0.35 + bue + tool.wear * 2.5 + c.chatter * 9 + (h < 0.02 && grade.sharp < 0.8 ? 0.5 : 0));
    c.theo = theo; c.bue = bue;

    // Overload
    const limitA = 7.5 * grade.tough * tool.strength * (0.55 + 0.6 * tool.nose) * (1 - tool.wear * 0.5) * (tool.rake > 10 ? 0.8 : 1) * (tool.op === 'thread' ? 2.2 : 1);
    const shock = 1 + c.interrupted * 1.2 * (1.1 - grade.tough);
    c.edgeLoad = (area * (kc / 2000) * shock) / limitA;
    if (c.edgeLoad > 1) this.breakTool(c.edgeLoad > 2.2 ? 'toolCrash' : 'toolOverload');

    const rpmRef = Math.max(60, Math.abs(this.setRpm));
    const pMax = this.spec.power[this.sel.motor ?? 1] * 1.05;
    this.load = damp(this.load, power / pMax + (torque * rpmRef > 9550 * pMax * 1.6 ? 1 : 0), 6, dt);

    // Work holding
    const wp = this.wp;
    const hold = (this.spec.grip ?? 21000) * wp.tight * (this.chuck === '4jaw' ? 1.3 : 1) * clamp(wp.clampLen / 18, 0.12, 1);
    const slip = (0.24 * hold * wp.clampR) / 1000;
    const lever = Math.max(2, to[0] - this.jawFace);
    const bend = (Math.hypot(force, force * 0.4) * lever) / 1000;
    const resist = ((wp.supported ? 12 : this.steady ? 4 : 1) * hold * (wp.clampLen * 0.45 + wp.clampR * 0.25)) / 1000;
    c.holdLoad = Math.max(torque / slip, bend / resist);
    if (bend > resist) this.crash('workThrown');
    else if (torque > slip) {
      this.crash('workSlips');
    }
  }

  #knurling(to, dRev, dt) {
    const { part, z0 } = this.wp, w = 10;
    const zc = to[0] - z0;
    const depth = part.knurl(zc, zc + w, Math.max(0.1, to[1]), this.#clampZ());
    if (!depth) {
      const over = part.spindleRadius(part.cell(zc + 2), 0, this.#clampZ()) - to[1];
      if (over < 0.02) return 0;
    }
    const c = this.cut, r = Math.abs(to[1]);
    const over = Math.max(0, part.outer(zc + w / 2).d / 2 - to[1]);
    if (!c.active) { c.active = true; this.emit('cutStart', { kind: 'knurl' }); }
    c.vc = (TAU * r * Math.abs(this.rpm)) / 1000; c.kind = 'knurl'; c.z = to[0] + 5; c.r = r;
    c.force = damp(c.force, 2500 + over * 9000, 10, dt); c.power = 0.3; c.mrr = 0; c.temp = this.tool.temp; c.ra = 6;
    c.chatter = clamp((this.stiffness(to[0]) < 4000 ? 0.6 : 0) + (c.vc > 40 ? 0.5 : 0), 0, 1);
    c.depth = over; c.feed = Math.abs(dRev) ? Math.abs(this.car - (this.lastCar ?? this.car)) / Math.abs(dRev) : 0; this.lastCar = this.car;
    if (over > 1.1) { this.breakTool('toolOverload'); return 1; }
    const wp = this.wp, bend = (c.force * Math.max(2, to[0] - this.jawFace)) / 1000;
    if (bend > ((wp.supported ? 12 : 1) * (this.spec.grip ?? 21000) * wp.tight * clamp(wp.clampLen / 18, 0.12, 1) * (wp.clampLen * 0.45 + wp.clampR * 0.25)) / 1000) this.crash('workThrown');
    return 1;
  }

  #checkParted(z) {
    const wp = this.wp;
    if (!wp || this.accident) return;
    const { part, z0 } = wp;
    const w = this.tool.width || 0.5;
    const i = part.cell(z - z0 + w / 2);
    if (i < 1 || i >= part.n - 1) return;
    const { ro, ri } = part.wall(i);
    if (ro - ri > (ri > 0.5 ? 0.12 : 0.9)) return;
    const [, b] = part.extent();
    if (b - (z - z0 + w) < 0.8) return;
    part.clear(z - z0, z - z0 + w); // the weak pip breaks off
    const right = part.split(part.cell(z - z0 + w * 0.5));
    this.cut.active = false; wp.supported = false;
    if (this.feedAxis) this.feedAxis = null;
    right.setup = { ex: 0, ey: 0, tx: 0, ty: 0 };
    right.temps.set(part.temps);
    this.emit('parted', { part: right, z });
  }

  // --- tailstock -----------------------------------------------------------

  /** How deep the tool in the quill slides into the hole without cutting. */
  openDepth() {
    const d = this.tail.tool?.d, { part } = this.wp; if (!d) return 0;
    const end = part.cell(part.extent()[1] - 0.05); let i = end;
    while (i > 0 && part.wall(i).ri * 2 > d - 0.05) i--;
    return Math.max(0, (end - i) * part.dz - 1);
  }
  moveTail(z) {
    if (this.tail.locked) { this.emit('blocked', { id: 'tailLocked' }); return; }
    const reach = this.tail.tool?.reach ?? 0;
    const min = Math.max(this.car + this.gap, this.wp ? this.wp.z0 + this.wp.part.extent()[1] + reach + this.tail.quill - Math.max(this.tail.inHole, this.openDepth()) + 0.2 : 200);
    this.tail.z = clamp(z, Math.min(min, this.spec.centers + 40), this.spec.centers + 60);
    if (this.wp) this.wp.supported = false;
    this.tail.inHole = 0;
  }
  lockTail(on) { this.tail.locked = on; if (!on && this.wp) this.wp.supported = false; this.emit('control', { id: 'tailLock', value: on }); }
  setTailTool(tool) {
    if (this.spinning) { this.violate('toolRunning'); return false; }
    this.tail.tool = tool; this.tail.packed = 0;
    if (this.wp) this.wp.supported = false;
    if (this.wp && tool) { // never teleport into the work
      const end = this.wp.z0 + this.wp.part.extent()[1];
      if (this.tailTip < end + 1) { this.tail.quill = 0; this.tail.locked = false; this.moveTail(end + tool.reach + 40); }
    }
    this.emit('tailTool', { tool });
    return true;
  }

  #tailstock(dt, dRev, turned) {
    const t = this.tail, mv = t.move || 0;
    const tool = t.tool, wp = this.wp;
    if (!tool || !wp || !mv) {
      t.quill = clamp(t.quill + mv, 0, this.spec.quill);
      if (t.drilling) { t.drilling = false; if (!turned) { this.cut.active = false; this.emit('cutEnd', {}); } }
      if (tool) tool.temp = damp(tool.temp ?? 20, 20, this.coolant ? 1.2 : 0.2, dt);
      return;
    }
    const { part, z0 } = wp;
    const end = z0 + part.extent()[1];
    const next = this.tailTip - mv;
    if (mv < 0) { // retract: clears chips
      t.quill += mv; t.packed = Math.max(0, t.packed + mv * 1.4);
      if (tool.op === 'center') wp.supported = false;
      t.inHole = Math.max(0, end - this.tailTip);
      return;
    }
    if (next > end) { t.quill += mv; return; }
    if (!t.locked) { t.z += mv; t.quill += mv; this.emit('blocked', { id: 'tailLoose' }); this.pending.quill = 0; return; }

    if (tool.op === 'center') {
      const hole = part.centers.right;
      if (hole < 0.6) { this.emit('blocked', { id: 'noCenterHole' }); this.pending.quill = 0; return; }
      const seat = hole * Math.tan(Math.PI / 3); // 60° centre
      const depth = end - next;
      if (depth >= seat - 0.05) {
        this.pending.quill = 0;
        t.quill += Math.max(0, mv - Math.max(0, depth - seat));
        if (!wp.supported) {
          wp.supported = true;
          // the centre pulls the free end onto the spindle axis
          const s = part.setup, L = part.extent()[1] - this.#clampZ();
          s.tx = -s.ex / L; s.ty = -s.ey / L;
          this.emit('supported', {});
        }
      } else t.quill += mv;
      t.inHole = end - this.tailTip;
      return;
    }

    if (!this.spinning) { this.pending.quill = 0; this.emit('touch', { what: 'drill' }); return; }
    if (this.rpm < 0) { this.pending.quill = 0; this.emit('blocked', { id: 'drillReverse' }); return; }

    // Drilling
    const mat = part.mat, d = tool.d, revs = Math.max(1e-5, Math.abs(dRev));
    const point = tool.op === 'drill' ? (d / 2) / Math.tan((59 * Math.PI) / 180) : 0;
    const body = d * 2.5; // of a centre drill
    const wander = tool.op === 'drill' && part.centers.right < 0.6 && part.wall(part.cell(end - z0 - 1)).ri < 0.8 ? 0.16 : tool.op === 'drill' ? 0.05 : 0;
    const env = tool.op === 'centerDrill'
      ? (s) => (s < 0 ? 0 : s < 0.3 * d ? s / 0.6 : s < d * 1.1 ? d / 2 : Math.min(d * 1.06, d / 2 + (s - d * 1.1) * Math.tan(Math.PI / 6)))
      : tool.op === 'ream' ? (s) => (s < 0 ? 0 : Math.min(d / 2 + 0.005, d / 2 - 0.6 + s)) : (s) => (s < 0 ? 0 : Math.min(d / 2 + wander, (s * d) / 2 / point));
    const res = { vol: 0, depth: 0 };
    t.quill += mv;
    const tip = this.tailTip - z0;
    const hit = part.drill(tip, env, end - z0 - tip + 1, this.#clampZ(), tool.op === 'ream' ? 12 : 50, res);
    t.inHole = end - this.tailTip;
    if (!hit) { t.drilling = false; return; }

    if (tool.op === 'centerDrill') {
      const depth = t.inHole;
      part.centers.right = Math.max(part.centers.right, clamp(env(depth), 0, d * 1.06) > d / 2 + 0.05 ? env(depth) : 0);
      if (depth > d * 1.1 + d * 1.0 + body * 0.4) { this.breakTailTool('centerTooDeep'); return; }
    } else part.centers.right = 0;

    const feed = mv / revs;
    const vc = (Math.PI * d * Math.abs(this.rpm)) / 1000;
    const kc = mat.kc11 * Math.max(0.01, feed / 2) ** -mat.mc * (1 + tool.wear * 0.9);
    const allowance = tool.op === 'ream' ? res.depth : d / 2;
    const area = Math.min((d / 2) * feed, res.vol / Math.max(1e-6, Math.PI * (d / 2) * revs));
    const force = kc * area;
    t.packed += mv * (mat.chip === 'short' || mat.chip === 'dust' ? 0.35 : 1) * (this.coolant ? 0.6 : 1);
    const pack = Math.max(0, t.packed / d - 2.4);
    const maxFeed = (tool.op === 'centerDrill' ? 0.045 * d : tool.op === 'ream' ? 1.4 : 0.034 * d ** 0.85 + 0.03) * (GRADES[tool.grade].tough * 0.4 + 0.6);
    const c = this.cut;
    if (!t.drilling) { t.drilling = true; this.emit('cutStart', { kind: tool.op }); }
    c.active = true; c.kind = tool.op; c.vc = vc; c.feed = feed; c.depth = allowance; c.force = damp(c.force, force, 12, dt);
    c.power = damp(c.power, (force * vc) / 120000, 12, dt); c.mrr = res.vol / dt; c.z = this.tailTip; c.r = d / 2; c.raw = 0; c.inside = true;
    c.ra = tool.op === 'ream' ? 0.8 : 6.3; c.interrupted = 0; c.packed = pack; c.wrong = false;
    this.load = damp(this.load, c.power / this.spec.power[0], 6, dt);
    const dT = 50 * (kc / 2000) ** 0.6 * vc ** 0.48 * mat.heat * (this.coolant ? 0.65 : 1.05) * (1 + pack * 0.25);
    tool.temp = damp(tool.temp, 20 + dT, 1.2, dt); c.temp = tool.temp; c.chipTemp = tool.temp;
    this.stats.removed += res.vol;
    const vMax = mat.vc[tool.grade][1];
    tool.wear = Math.min(1, tool.wear + dt / clamp(900 * (vMax / Math.max(1, vc)) ** 6 / mat.abrasion, 2, 40000) + (tool.temp > GRADES[tool.grade].maxTemp ? dt * 0.4 : 0));
    const slab = Math.max(1, (Math.PI * 100 * part.length) / 48) * (mat.rho / 1000) * mat.cp;
    part.temps[clamp(Math.floor(((this.tailTip - z0) / part.length) * 48), 0, 47)] += Math.min(20, (c.power * 1000 * dt * 0.35) / slab);
    if (pack > 0.2 && !t.warned) { t.warned = true; this.emit('drillPacked', {}); }
    if (pack <= 0) t.warned = false;
    if (tool.op === 'ream' && res.depth > 0.35) { this.breakTailTool('reamAllowance'); return; }
    const bite = feed * Math.min(1, (8 * res.vol) / (Math.PI * (d / 2) ** 2 * mv)); // sliding through a finished hole is harmless
    t.rush = bite > maxFeed * 1.9 ? (t.rush ?? 0) + dt * Math.min(4, bite / maxFeed / 1.9) : 0; // a short bump is forgiven
    if (t.rush > 0.3 || pack > 2.2 || tool.wear >= 1) this.breakTailTool(pack > 2.2 ? 'drillPackedBreak' : tool.wear >= 1 ? 'drillWorn' : 'drillFeed');
  }

  breakTailTool(cause) {
    this.tail.tool.broken = true; this.pending.quill = 0;
    this.stats.brokenTools++;
    this.cut.active = false;
    this.emit('toolBreak', { tool: this.tail.tool, cause });
    this.tail.quill = Math.max(0, this.tail.quill - this.tail.inHole - 5); this.tail.inHole = 0;
    this.tail.tool = { ...this.tail.tool, broken: true };
  }

  breakTool(cause) {
    if (!this.tool || this.tool.broken) return;
    this.tool.broken = true; this.tool.wear = 1;
    this.stats.brokenTools++;
    const t = this.tool;
    if (cause === 'toolCrash') { this.crash('toolCrash'); return; }
    this.feedAxis = null; this.lever = 0;
    this.cross = Math.min(this.cross + 3, this.spec.travel.x[1]);
    this.cut.active = false;
    this.emit('toolBreak', { tool: t, cause });
  }

  // --- heat ----------------------------------------------------------------

  #thermal(dt) {
    const wp = this.wp;
    if (!wp) return;
    const { part } = wp, mat = part.mat, T = part.temps, m = T.length;
    const seg = part.length / m;
    const r = part.stock.d / 2;
    const a = mat.k / (mat.rho * mat.cp); // mm²/s
    const n = Math.max(1, Math.ceil((a * dt) / (seg * seg) / 0.4));
    const q = (a * (dt / n)) / (seg * seg);
    const hConv = (this.coolant ? 2400 : 18 + Math.abs(this.rpm) * 0.03) / 1e6; // W/mm²K
    const cool = 1 - Math.exp((-hConv * 2 * dt) / (r * (mat.rho / 1000) * mat.cp));
    for (let s = 0; s < n; s++) {
      let prev = T[0];
      for (let i = 0; i < m; i++) {
        const cur = T[i], next = i < m - 1 ? T[i + 1] : cur;
        T[i] = cur + q * (prev - 2 * cur + next);
        prev = cur;
      }
    }
    const jaw = this.jawFace - wp.z0;
    for (let i = 0; i < m; i++) {
      T[i] -= (T[i] - 20) * cool;
      if (i * seg < jaw) T[i] -= (T[i] - 20) * (1 - Math.exp(-0.05 * dt));
    }
  }
  /** Cool down while the trainee does something else (seconds). */
  rest(part, seconds) {
    const f = Math.exp(-seconds / 240);
    for (let i = 0; i < part.temps.length; i++) part.temps[i] = 20 + (part.temps[i] - 20) * f;
  }

  // --- accidents -----------------------------------------------------------

  crash(type) {
    if (this.accident) return;
    this.accident = { type, time: this.time, rpm: this.rpm, z: this.tip()[0] };
    this.stats.accidents++;
    this.lever = 0; this.feedAxis = null;
    this.pending = { z: 0, x: 0, comp: 0, quill: 0 };
    let part = null;
    const throws = ['workThrown', 'looseWork'].includes(type);
    if (['hitChuck', 'toolCrash', 'workThrown', 'barHitsFace', 'nutStop'].includes(type) && this.tool && !this.tool.broken) { this.tool.broken = true; this.stats.brokenTools++; }
    if (type === 'hitChuck') this.chuckDamage = Math.min(1, this.chuckDamage + 0.4);
    if (throws && this.wp) { part = this.wp.part; this.wp = null; }
    if (type === 'workSlips' && this.wp) { this.wp.part.setup.ex += 0.8; this.wp.part.setup.tx += 0.01; this.wp.tight = 0.25; this.wp.supported = false; }
    this.emit('accident', { type, part });
  }
  /** Clear up after an accident. */
  recover() {
    this.accident = null; this.rpm = 0; this.lever = 0; this.halfNut = false; this.feedAxis = null;
    this.chuckKey = false; this.load = 0;
    this.cross = Math.max(this.cross, 60); this.car = Math.max(this.car, Math.min(this.jawFace + 140, this.spec.travel.z[1]));
    this.cut = this.#idleCut();
    this.emit('recovered', {});
  }
}
export { Workpiece };

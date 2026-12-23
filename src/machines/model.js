import { M4, V3 } from '../core/math.js';
import { Builder, MAT, PAT, mat, smooth } from '../gfx/builder.js';
import { Node } from '../gfx/renderer.js';
import { GRADES } from '../sim/tools.js';
import * as P from './parts.js';

const { translate: T, rotX, rotY, rotZ } = M4;
const HALF = P.HALF, TAU = Math.PI * 2;

/**
 * Moving skeleton every centre lathe shares: spindle, guard, carriage, cross
 * and top slide, tailstock and their handwheels. A machine file adds its own
 * castings, panels and controls on top.
 *
 * controls: [{id, node, lo, hi, kind, axis?}] with boxes in node space.
 */
export class MachineModel {
  constructor(kit, spec, style) {
    this.kit = kit; this.spec = spec; this.style = style;
    this.root = new Node(spec.id);
    this.root.set(T(0, spec.axisHeight, 0)); // everything below is axis-relative
    this.controls = [];
    this.wheels = {};
    this.knobs = {};
    this.levers = {};
    this.toolId = null; this.tailId = null;
    this.guardAngle = 0;
    this.#common();
  }
  ctrl(id, node, lo, hi, kind, extra = {}) { this.controls.push({ id, node, lo, hi, kind, ...extra }); }
  /** Selector as a rotary knob on a front panel. */
  addKnob(id, x, y, z, positions, opt = {}) {
    const span = opt.span ?? 300, n = P.knob(this.kit, positions, opt.r ?? 21, opt);
    const hold = new Node(id).set(T(x, y, z), M4.scale(opt.scale ?? 1)); hold.add(n); this.root.add(hold);
    const R = (opt.r ?? 21) * 1.2; hold.add(this.kit.node('mark', (b) => { b.mat(MAT.red).prism([[-3.4, R + 8], [3.4, R + 8], [0, R + 2]], 0, 1.2); }));
    this.knobs[id] = { n, step: (span / positions.length) * (Math.PI / 180) };
    const r = (opt.r ?? 21) * 1.25;
    this.ctrl(id, hold, [-r, -r, -2], [r, r, 34], opt.kind ?? 'selector');
    return n;
  }
  addLever(id, parent, x, y, z, angles, opt = {}) {
    const n = P.lever(this.kit, opt.len ?? 80, opt), hold = new Node(id).set(T(x, y, z), rotZ(opt.base ?? 0));
    hold.add(n); parent.add(hold); this.levers[id] = { n, angles };
    this.ctrl(id, hold, [-(opt.len ?? 80) * 0.75, -22, 0], [(opt.len ?? 80) * 0.75, (opt.len ?? 80) + 20, 62], opt.kind ?? 'lever');
    return n;
  }
  addButton(id, parent, x, y, z, r, color, opt = {}) {
    const n = this.kit.node(id, (b) => {
      if (opt.mushroom) { b.mat(mat(0xe5b80b, 0.4)).cylZ(0, 5, r * 1.35, 32, 1); b.mat(MAT.dark).cylZ(5, 14, r * 0.55, 20, 0.5); b.mat(color).cylZ(14, 28, r, 32, 5); }
      else { b.mat(MAT.satin).cylZ(0, 5, r * 1.25, 28, 1); b.mat(color).cylZ(4, 9, r, 24, 1.4); }
    });
    const hold = new Node(id).set(T(x, y, z), M4.scale(opt.scale ?? 1)); hold.add(n); parent.add(hold); this.levers[id] = { n, push: opt.mushroom ? 7 : 3 };
    this.ctrl(id, hold, [-r * 1.4, -r * 1.4, 0], [r * 1.4, r * 1.4, 30], 'button');
    return n;
  }

  #common() {
    // Small machines draw the shared parts at full size and shrink them by `g`.
    const { kit, spec, style: s } = this, g = this.g = s.scale ?? 1, S = this.S = M4.scale(g), ch = spec.centerHeight / g, W = s.bedWidth, k = ch / 160;
    // --- spindle
    this.spindle = new Node('spindle');
    this.root.add(this.spindle);
    this.chucks = {};
    this.key = P.chuckKey(kit); this.keySize = M4.scale(Math.min(1, spec.chuck.d / 160)); this.key.visible = false;
    this.spindle.add(this.key);
    this.setChuck('3jaw');
    this.workHold = new Node('work'); this.spindle.add(this.workHold);

    // --- bed
    this.bedNode = kit.node('bed', (b) => P.bed(b, { x0: s.bedX0 ?? -20, x1: s.bedX1, top: -ch, w: W, h: s.bedH, color: s.bedColor }));
    this.bedNode.set(S); this.root.add(this.bedNode);
    const f = W / 2;

    // --- carriage. Its local x origin is the reference tip position (car).
    const sadTop = -ch + 46 * k;
    this.carriage = kit.node('carriage', (b) => {
      b.mat(s.saddleColor);
      b.boxAt(2, -ch + 3, -f + 6, 156, 43 * k - 3, W - 4, 5);
      for (const z of [f - 24, -f + 12]) b.boxAt(-46, -ch + 4, z - 26, 252, 30 * k, 58, 5);
      b.mat(MAT.steel).boxAt(24, sadTop - 0.5, -f - 22, 112, 6, W + 34, 1);
      b.mat(MAT.black); for (const x of [-49, 205]) for (const z of [f - 17, -f + 17]) b.boxAt(x, -ch - 2, z - 15, 5, 26, 30, 2);
      const a = s.apron;
      if (a) {
        b.mat(s.apronMat).boxAt(a.x0, -ch - a.h, f + 4, a.x1 - a.x0, a.h + 6, a.d, 6);
        for (const [x, y] of [[a.x0 + 12, -ch - 10], [a.x1 - 12, -ch - 10], [a.x0 + 12, -ch - a.h + 14], [a.x1 - 12, -ch - a.h + 14]]) P.screw(b, x, y, f + 4 + a.d, 4.5);
      }
      // cross slide screw bearing
      b.mat(MAT.satin).at(80, sadTop + 4, f + 4, () => b.cylZ(-6, 26, 21, 36, 2));
      s.apronExtra?.(b, kit, { f, ch, a });
    });
    this.root.add(this.carriage);

    // --- cross slide and top slide
    const crTop = sadTop + 30 * k;
    this.cross = kit.node('cross', (b) => {
      b.mat(MAT.steel); b.prismX([[-150, sadTop + 6], [115, sadTop + 6], [115, crTop], [-150, crTop]], 34, 126, 1.5);
      b.mat(s.slideColor); b.boxAt(28, sadTop + 7, 100, 104, 21 * k, 20, 3);
      b.mat(MAT.dark); for (const z of [-120, -90]) b.boxAt(36, crTop - 6, z, 88, 6.4, 9, 0.3);
      b.mat(MAT.satin).push(T(75, crTop, 75)); b.cylY(0, 7, 52, 56, 0.6); b.push(rotZ(HALF)); b.scaleRing(kit.atlas.scale(72, 6, 5), 0.8, 6.2, 52.12, 90); b.pop(); b.pop();
      for (const z of [-60, 0, 60]) b.at(126, sadTop + 14 * k, z, () => { b.mat(MAT.dark).push(rotY(0)).cyl(-1, 2.2, 4, 18, 0.5); b.mat(MAT.black).cyl(2, 2.35, 2, 6, 0); b.pop(); });
      for (const [x, z] of [[46, -40], [114, 20]]) b.at(x, crTop, z, () => { b.mat(MAT.brass).cylY(-1, 0.8, 4, 20, 0.3); b.mat(MAT.satin).push(T(0, 0.4, 0)).sphere(1.6, 14).pop(); });
    });
    this.carriage.add(this.cross);
    // The swivel turns around the tool post so that the tip stays where the
    // simulation has it.
    this.swivel = new Node('swivel').set(T(75, 0, 75)); this.cross.add(this.swivel);
    const coTop = crTop + 40 * k, by = crTop + 7;
    this.compBase = kit.node('compBase', (b) => {
      b.mat(s.slideColor); b.boxAt(-66, by, -36, 150, 14 * k, 72, 4);
      b.mat(MAT.steel); b.prismX([[-22, by + 13 * k], [22, by + 13 * k], [27, by + 22 * k], [-27, by + 22 * k]], -66, 92, 0.5);
      b.mat(s.compEnd ?? MAT.satin).boxAt(90, by + 2, -30, 20, 34 * k, 60, 4);
      b.mat(MAT.satin).at(0, by + 24 * k, 0, () => b.cyl(108, 124, 15, 32, 1.5));
    });
    this.comp = kit.node('comp', (b) => { b.mat(MAT.steel); b.boxAt(-72, by + 14 * k, -38, 148, coTop - by - 14 * k, 76, 2.5); for (const x of [-46, -8, 30, 60]) P.screw(b, x, (coTop + by + 14 * k) / 2, 38, 3.2); });
    this.compWheel = P.handwheel(kit, 34, { scale: this.scaleFor('comp'), ringR: 22, rim: s.wheelRim, handle: true, solid: true, grip: MAT.black });
    this.compHandle = new Node('compHandle').set(T(124, by + 24 * k, 0), rotY(HALF)); this.compHandle.add(this.compWheel); this.wheels.comp = this.compWheel;
    this.comp.add(this.compHandle); this.swivel.add(this.compBase, this.comp);
    // post and tool stay square to the spindle when the slide is swivelled
    this.postNode = new Node('postHold'); this.swivel.add(this.postNode);
    this.post = P.toolPost(kit, -coTop, s.postSize ?? 1); this.postNode.add(this.post);
    this.toolHold = new Node('tool').set(T(-75, 0, -75)); this.postNode.add(this.toolHold);
    this.ctrl('compAngle', this.compBase, [-66, by - 6, -40], [92, by + 13 * k, 42], 'panel');
    this.ctrl('toolpost', this.postNode, [-60, coTop, -40], [95, 80, 55], 'panel');
    this.ctrl('comp', this.compHandle, [-46, -46, 0], [46, 46, 96], 'wheel', { axis: 'comp' });

    // handwheels
    const cw = this.crossWheel = P.handwheel(kit, s.crossWheelR ?? 46, { scale: this.scaleFor('x'), ringR: s.crossRing ?? 32, rim: s.wheelRim, solid: s.solidWheels });
    const ch2 = new Node('crossHandle').set(T(80, sadTop + 4, f + 34 + 12)); ch2.add(cw); this.carriage.add(ch2); this.wheels.x = cw;
    this.ctrl('x', ch2, [-54, -54, -16], [54, 54, 90], 'wheel', { axis: 'x' });
    const a = s.apron, zw = s.carWheelR ?? 78;
    const zwheel = P.handwheel(kit, zw, { scale: this.scaleFor('z'), ringR: 40, rim: s.bigWheelRim ?? s.wheelRim, solid: s.solidWheels, spokes: s.spokes ?? 3 });
    const zh = new Node('zHandle');
    if (a) { zh.set(T(a.x0 + (s.carWheelX ?? 34), -ch - (s.carWheelY ?? 78), f + 4 + a.d + 16)); this.carriage.add(zh); } else { zh.set(T(...s.screwWheel), rotY(HALF), S); this.root.add(zh); } // on the end of the lead screw
    zh.add(zwheel); this.wheels.z = zwheel;
    this.ctrl('z', zh, [-zw - 6, -zw - 6, -16], [zw + 6, zw + 6, 90], 'wheel', { axis: 'z' });

    // the whole carriage, only used by the free moving option
    this.ctrl('carMove', this.carriage, [-46, -ch - (a ? a.h : 40), -f - 22], [206, sadTop, f + (a ? a.d : 30)], 'slide');

    // --- tailstock
    this.tail = P.tailstock(kit, { ch, w: W, quillD: spec.quillD / g, color: s.tailColor, style: s.tailStyle });
    this.root.add(this.tail);
    this.tailHold = new Node('tailTool'); this.tail.quill.add(this.tailHold);
    const tw = P.handwheel(kit, s.tailWheelR ?? 70, { scale: this.scaleFor('quill'), ringR: 30, rim: s.bigWheelRim ?? s.wheelRim, solid: s.solidWheels, spokes: s.spokes ?? 3 });
    const th = new Node('tailHandle').set(T(204, 0, 0), rotY(HALF)); th.add(tw); this.tail.add(th); this.wheels.quill = tw;
    const R = s.tailWheelR ?? 70;
    this.ctrl('quill', th, [-R, -R, -16], [R, R, 90], 'wheel', { axis: 'quill' });
    this.ctrl('tailLock', this.tail.lock, [-20, -20, 0], [20, 90, 40], 'lever');
    this.ctrl('tailMove', this.tail, [24, -ch, -W / 2], [174, 44, W / 2 - 20], 'slide');
    this.ctrl('tailTool', this.tail, [-80, -26, -26], [22, 26, 26], 'panel');

    // --- accessories
    this.steady = P.steadyRest(kit, ch, s.saddleColor, W); this.steady.visible = false; this.root.add(this.steady);
    this.fingers = [Math.PI, Math.PI / 3, -Math.PI / 3].map((an) => { const n = P.steadyFinger(kit), h = new Node(); h.an = an; h.add(n); n.h = h; this.steady.add(h); return n; });
    this.ind = P.indicator(kit); this.ind.visible = false; this.root.add(this.ind);
    this.ham = P.hammer(kit); this.ham.visible = false; this.root.add(this.ham);
    this.cal = P.caliper(kit); this.cal.visible = false; this.root.add(this.cal);
    this.stop = kit.node('stop', (b) => { b.mat(MAT.dark).boxAt(-30, -ch - 24, f - 18, 30, 38, 34, 3); b.mat(MAT.satin).at(0, -ch - 6, f + 6, () => b.cyl(-6, 12, 6, 16, 1)); }); this.stop.visible = false; this.root.add(this.stop);
    this.coolant = kit.node('coolant', (b) => {
      b.mat(MAT.satin).rod(smooth([[150, -ch + 40, -f + 20], [150, 30, -f + 20], [138, 112, -88], [100, 134, -58], [60, 120, -40]]), 6, 12);
      b.mat(mat(0x2f6fb0, 0.4)); const p = [[60, 120, -40], [40, 100, -26], [22, 76, -16], [12, 52, -8]]; for (let i = 0; i < 3; i++) for (let j = 0; j < 4; j++) { const q = V3.lerp(p[i], p[i + 1], j / 4); b.at(...q, () => b.sphere(7.5 - (i * 4 + j) * 0.25, 22)); }
    });
    this.carriage.add(this.coolant);
    this.jet = kit.node('jet', (b) => { b.mat(mat(0xe6f0ee, 0.04, 0)).rod([[12, 50, -8], [6, 34, -4], [2, 18, -1], [0, 4, 0]], 2.6, 10, 3.6); });
    this.jet.alpha = 0.35; this.jet.visible = false; this.jet.shadow = false; this.carriage.add(this.jet);
    if (spec.oil) this.coolant.visible = false;

    // --- chuck guard
    this.guard = new Node('guard'); this.root.add(this.guard);
    const G = s.guard, d = spec.chuck.d / 2;
    this.guardFrame = kit.node('guardFrame', (b) => G.frame(b, d, kit));
    this.guardGlass = kit.node('guardGlass', (b) => G.glass(b, d)); this.guardGlass.alpha = 0.16; this.guardGlass.shadow = false;
    this.guard.add(this.guardFrame, this.guardGlass);
    this.ctrl('guard', this.guard, ...G.box(d), 'lever');
    this.ctrl('chuck', this.spindle, [0, -d, -d], [spec.chuck.body + spec.chuck.jaw, d, d], 'panel');
  }
  scaleFor(axis) {
    const d = this.spec.dial, per = d[axis] * (axis === 'x' && d.xDia ? 2 : 1), div = Math.round(per / (d[`${axis}Div`]));
    const major = div === 200 ? 10 : div === 60 ? 5 : 10, step = per / div;
    return this.kit.atlas.scale(div, major, step, { digits: step * major < 1 ? 1 : step * major % 1 ? 1 : 0 });
  }
  setChuck(type) {
    if (this.chuck?.type === type) return;
    if (this.chuck) this.spindle.remove(this.chuck);
    this.chucks[type] ??= P.chuck(this.kit, this.spec, type === '4jaw' ? 4 : 3);
    this.chuck = this.chucks[type]; this.chuck.type = type;
    this.spindle.add(this.chuck);
  }
  setTool(tool) {
    const key = tool ? [tool.id, tool.type, tool.grade, tool.nose, tool.width, tool.bar, tool.broken].join() : '';
    if (key === this.toolId) return; this.toolId = key;
    if (this.toolNode) { this.toolHold.remove(this.toolNode); this.kit.r.freeMesh(this.toolNode.mesh); this.toolNode = null; }
    if (tool) { this.toolNode = P.toolModel(this.kit, tool, GRADES[tool.grade], this.g); this.toolHold.add(this.toolNode); }
  }
  setTailTool(tool) {
    const key = tool ? [tool.type, tool.d, tool.grade, tool.broken].join() : '';
    if (key === this.tailId) return; this.tailId = key;
    if (this.tailNode) { this.tailHold.remove(this.tailNode); this.kit.r.freeMesh(this.tailNode.mesh); this.tailNode = null; }
    if (tool) { this.tailNode = P.tailToolModel(this.kit, tool, this.g); this.tailNode.set(T(-tool.reach / this.g, 0, 0), M4.scale(1 / this.g)); this.tailHold.add(this.tailNode); }
  }

  /** Copy the simulation state into transforms. */
  sync(m, dt, tipOffset) {
    const { g, S } = this, ch = this.spec.centerHeight / g, k = Math.min(1, dt * 12), fast = Math.abs(m.rpm) > 190;
    this.spindle.set(rotX(m.phi % TAU));
    this.setChuck(m.chuck);
    const jr = m.wp ? m.wp.clampR : 6; this.jr = (this.jr ?? jr) + (jr - (this.jr ?? jr)) * k; this.chuck.setJaws(this.jr);
    for (const j of this.chuck.jaws) j.visible = !fast;
    this.chuck.blur.visible = fast; if (fast) { this.chuck.blur.alpha = 0.5; this.chuck.blur.set(M4.scale(1, (this.jr + this.chuck.jawH) / this.chuck.jawH, (this.jr + this.chuck.jawH) / this.chuck.jawH)); }
    this.key.visible = m.chuckKey; this.key.set(rotX(this.chuck.type === '4jaw' ? 0 : Math.PI / 3), T(this.spec.chuck.body * 0.4, this.spec.chuck.d / 2, 0), this.keySize);
    this.carriage.set(T(m.car, 0, 0), S); this.cross.set(T(0, 0, m.cross / g));
    const a = (m.compAngle * Math.PI) / 180;
    this.swivel.set(T(75 - (m.comp / g) * Math.cos(a), 0, 75 + (m.comp / g) * Math.sin(a)));
    this.compBase.set(rotY(a), T(m.comp / g, 0, 0));
    this.comp.set(rotY(a));
    this.setTool(m.tool); this.setTailTool(m.tail.tool);
    const [oz, ox] = tipOffset; this.toolHold.set(T(-75 + oz / g, (m.tool?.height ?? 0) / g, -75 + ox / g));
    this.tail.set(T(m.tail.z, 0, 0), S); this.tail.quill.set(T(-m.tail.quill / g, 0, 0));
    const ang = (ax) => (m.dial[ax] / this.spec.dial[ax]) * TAU;
    this.wheels.z.set(rotZ(-ang('z'))); this.wheels.x.set(rotZ(-ang('x'))); this.wheels.comp.set(rotZ(-ang('comp'))); this.wheels.quill.set(rotZ(-ang('quill')));
    if (m.tail.tool && m.tail.drilling === undefined) m.tail.drilling = false;
    this.guardAngle += ((m.guard ? 0 : 1) - this.guardAngle) * Math.min(1, dt * 7);
    this.style.guard.pose(this.guard, this.guardAngle, this.spec.chuck.d / 2);
    for (const s of this.spec.selectors) { const q = this.knobs[s.id]; if (q) this.#turn(q, m.sel[s.id] * q.step, k); const l = this.levers[s.id]; if (l?.angles) this.#turn(l, l.angles[m.sel[s.id]], k); }
    const st = { main: m.main, estop: m.estop, coolant: m.coolant, feed: m.feedAxis === 'z' ? 1 : m.feedAxis === 'x' ? 2 : 0, halfNut: m.halfNut, lever: m.lever + 1, feedDir: m.feedDir < 0 ? 0 : 1, pot: m.pot };
    for (const id in st) {
      const l = this.levers[id], q = this.knobs[id];
      if (l?.push) l.n.set(T(0, 0, -(st[id] ? l.push : 0)));
      else if (l) this.#turn(l, l.angles[Number(st[id])], k);
      if (q) this.#turn(q, id === 'pot' ? -m.pot * 4.7 : Number(st[id]) * q.step, k);
    }
    this.tail.lock.set(T(132, -ch + 52, this.style.bedWidth / 2 - 16), rotZ(m.tail.locked ? -1.1 : 0.5));
    this.steady.visible = !!m.steady;
    if (m.steady) { this.steady.set(T(m.steady.z, 0, 0), S); const r = m.wp ? m.wp.part.outer(m.steady.z - m.wp.z0).d / 2 : 12; for (const f of this.fingers) f.h.set(rotX(f.h.an), T(0, r / g, 0)); }
    this.stop.visible = m.stopZ !== null; if (m.stopZ !== null) this.stop.set(T(m.stopZ - 47, 0, 0));
    this.ind.visible = !!m.indicator;
    if (m.indicator) { const r = m.indicatorReading(); if (r !== null) this.ind.set(T(m.indicator.z, r, 0), S); this.ind.needle.set(T(0, 76, 9.8), rotZ(-((r ?? 0) - (m.indicator.zero ?? 0)) * TAU)); }
    this.jet.visible = m.coolant && !this.spec.oil;
    this.drive?.sync(m, dt);
  }
  #turn(o, target, k) { o.a = (o.a ?? target) + (target - (o.a ?? target)) * k; o.n.set(rotZ(o.a)); }

  /** DRO housing with live screen. Returns the node. */
  addScreen(x, y, z, w, h, body, ry = 0) {
    const n = this.kit.node('dro', (b) => body(b));
    n.set(T(x, y, z), rotY(ry));
    const s = this.kit.node('screen', (b) => { b.cur = { ...MAT.black, pat: PAT.screen }; const o = [0, 0, 1]; b.quad(b.v([-w / 2, -h / 2, 0], o, 0, 1), b.v([w / 2, -h / 2, 0], o, 1, 1), b.v([w / 2, h / 2, 0], o, 1, 0), b.v([-w / 2, h / 2, 0], o, 0, 0)); });
    n.add(s); this.root.add(n); this.screen = s; this.dro = n;
    return n;
  }
}

export const cylShieldGlass = (r, x0, x1, a0, a1) => (b) => { b.mat(MAT.glass).revolve([[x0, r], [x1, r]], 28, a0, a1); };
export { P, T, rotX, rotY, rotZ, HALF, Builder };

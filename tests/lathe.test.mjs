import test from 'node:test';
import assert from 'node:assert/strict';
import { Lathe } from '../src/sim/lathe.js';
import { Workpiece } from '../src/sim/workpiece.js';
import { SPECS, dialStep, spec } from '../src/machines/specs.js';
import { makeTool } from '../src/sim/tools.js';

const run = (m, s, dt = 1 / 60) => { for (let t = 0; t < s && !m.accident; t += dt) m.advance(dt); };

function setup({ mat = 'c45', d = 30, l = 100, out = 60, machine = 'praktikant-gsd', tool = 'rough', center = true } = {}) {
  const m = new Lathe(spec(machine));
  const part = new Workpiece({ material: mat, d, l, seed: 0.4 });
  m.mount(part, out);
  if (center) m.autoCenter();
  m.tighten(1); m.guard = true; m.main = true;
  m.setTool(makeTool(tool, { height: 0, ...(tool === 'part' && { width: 3 }) }));
  m.sel = { ...m.sel, g14: 2, gwv: 1, motor: 1 }; // 1600 rpm
  return { m, part };
}
/** Place the tip directly (test only). */
function place(m, z, x) { const [tz, tx] = m.tip(); m.car += z - tz; m.cross += x - tx; }

test('speed and feed tables match the manuals', () => {
  const p = spec('praktikant-gsd');
  const speeds = new Set();
  for (let a = 0; a < 4; a++) for (let b = 0; b < 2; b++) for (let c = 0; c < 2; c++) speeds.add(p.rpm({ g14: a, gwv: b, motor: c }));
  assert.equal(speeds.size, 16);
  assert.equal(Math.min(...speeds), 48); assert.equal(Math.max(...speeds), 2500);
  assert.equal(p.feed({ cd: 0, eh: 1, km: 0 }).pitch, 1.5); // C F K
  const e = spec('emcomat-17d');
  assert.equal(e.feed({ eh: 2, n37: 1 }).pitch, 2); // G 4 = M16 x 2
  const c = spec('commodor-180-gsd');
  const cs = new Set();
  for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) for (let k = 0; k < 2; k++) cs.add(c.rpm({ k13: a, abc: b, motor: k }));
  assert.equal(cs.size, 18); assert.equal(Math.max(...cs), 2000);
  const k = spec('compact-5');
  assert.deepEqual([0, 1, 2, 3, 4, 5].map((belt) => k.rpm({ belt })), [200, 330, 550, 950, 1500, 2400]);
  assert.equal(k.feed({ clutch: 0 }).long, 0.07); assert.equal(k.feed({ clutch: 0 }).cross, 0);
  assert.equal(SPECS.length, 4);
});

test('one turn of a handwheel moves the slide as the manuals say', () => {
  const turn = (id, axis, at) => { const m = new Lathe(spec(id)); m.car = 200; m.cross = 30; m.lash = m.spec.backlash; const a = at(m); m.jog(axis, m.spec.dial[axis]); run(m, 2); return Math.abs(at(m) - a); };
  const car = (m) => m.car, comp = (m) => m.comp, cross = (m) => m.cross;
  // Praktikant GS manual 3.3.5 to 3.3.7
  assert.ok(Math.abs(turn('praktikant-gsd', 'z', car) - 25) < 1e-6);
  assert.ok(Math.abs(turn('praktikant-gsd', 'x', cross) - 3) < 1e-6);
  assert.ok(Math.abs(turn('praktikant-gsd', 'comp', comp) - 3) < 1e-6);
  // Compact 5 manual: 1.5 mm along, 2.5 mm on the diameter
  assert.ok(Math.abs(turn('compact-5', 'z', car) - 1.5) < 1e-6);
  assert.ok(Math.abs(turn('compact-5', 'x', cross) - 1.25) < 1e-6);
  for (const s of SPECS) for (const a of ['z', 'x', 'comp', 'quill']) { const n = s.dial[a] / dialStep(s, a); assert.ok(Math.abs(n - Math.round(n)) < 1e-6, `${s.id} ${a}: ${n} lines`); }
});

test('hands turn a wheel at a human pace, power feed follows the spindle', () => {
  for (const s of SPECS) {
    const m = new Lathe(s); m.car = 300; const a = m.car;
    for (let i = 0; i < 60; i++) { m.crank('z', -1, 1 / 60); m.advance(1 / 60); }
    const turns = (a - m.car) / s.dial.z; assert.ok(turns > 1.2 && turns < 2.5, `${s.id}: ${turns} turns in a second`);
  }
  const m = new Lathe(spec('praktikant-gsd')); m.main = true; m.sel = { ...m.sel, g14: 3, gwv: 0, motor: 0, cd: 1, eh: 1, km: 2 }; m.car = 400; m.setLever(1); run(m, 3); m.setFeed('z');
  const a = m.car; run(m, 6); assert.ok(Math.abs(a - m.car - (200 * 0.09245 * 6) / 60) < 0.05, `${a - m.car}`);
});

test('the feed clutch lets go above 0.5 m/min', () => {
  const m = new Lathe(spec('praktikant-gsd')); let id = null; m.on('blocked', (e) => { id = e.id; });
  m.main = true; m.sel = { ...m.sel, g14: 3, gwv: 1, motor: 1, cd: 0, eh: 3, km: 2 }; m.setLever(1); run(m, 3); m.setFeed('z'); run(m, 0.2);
  assert.equal(id, 'feedFast'); assert.equal(m.feedAxis, null);
});

test('straight turning reaches the diameter on the readout', () => {
  const { m, part } = setup();
  const end = m.wp.z0 + part.extent()[1];
  place(m, end + 1, 14);
  assert.ok(m.setLever(1)); run(m, 2);
  m.setFeed('z'); run(m, 14);
  m.setFeed(null); m.setLever(0);
  assert.equal(m.accident, null);
  const { d } = part.outer(end - m.wp.z0 - 8);
  assert.ok(Math.abs(d - 28) < 0.08, `d=${d}`);
  assert.ok(part.surface(end - m.wp.z0 - 8).cut > 0.95);
  assert.ok(part.tempAt(end - m.wp.z0 - 8) > 20.5);
});

test('an off-centre bar is cut on one side only', () => {
  const { m, part } = setup({ center: false });
  part.setup = { ex: 0.6, ey: 0, tx: 0, ty: 0 };
  const end = m.wp.z0 + part.extent()[1];
  place(m, end + 1, 15);
  m.setLever(1); run(m, 2); m.setFeed('z'); run(m, 6);
  const s = part.surface(end - m.wp.z0 - 3);
  assert.ok(s.cut > 0.1 && s.cut < 0.9, `cut=${s.cut}`);
});

test('hammering the high spot reduces the runout', () => {
  const { m } = setup({ center: false });
  m.tighten(0.25);
  const z = m.wp.z0 + 90;
  const before = m.runout(z);
  for (let k = 0; k < 14; k++) {
    let best = -1, at = 0;
    m.indicator = { z };
    for (let i = 0; i < 72; i++) { m.turnByHand(Math.PI / 36); const r = m.indicatorReading(); if (r > best) { best = r; at = i; } }
    for (let i = 0; i <= at; i++) m.turnByHand(Math.PI / 36);
    if (m.runout(z) < 0.03) break;
    m.hammer(z, Math.min(1, (m.runout(z) / 2 / 0.55) ** (1 / 1.6)));
  }
  assert.ok(m.runout(z) < before * 0.5 && m.runout(z) < 0.2, `${before} -> ${m.runout(z)}`);
});

test('thread cutting follows the lead screw', () => {
  const { m, part } = setup({ d: 20 });
  m.sel = { ...m.sel, g14: 0, gwv: 0, motor: 0, cd: 0, eh: 1, km: 0 }; // 48 rpm, 1.5 mm
  const end = m.wp.z0 + part.extent()[1];
  m.tool = makeTool('thread', { height: 0 });
  for (let k = 1; k <= 7; k++) {
    place(m, end + 6, 0); m.halfNut = false;
    m.cross = 10 - k * 0.13 - 1; // tip offset x = 1
    m.setHalfNut(true);
    m.setLever(1); run(m, 14); m.setLever(0); m.cross = 30; run(m, 1);
    m.setLever(-1); run(m, 14); m.setLever(0); run(m, 1);
  }
  assert.equal(m.accident, null);
  const e = end - m.wp.z0;
  const t = part.thread(e - 9, e - 2);
  assert.ok(t, 'thread found');
  assert.ok(Math.abs(t.pitch - 1.5) < 0.03, `pitch ${t.pitch}`);
  assert.ok(t.depth > 0.6 && t.depth < 1.1, `depth ${t.depth}`);
});

test('parting off separates the work', () => {
  const { m, part } = setup({ mat: 's11smn30', d: 25, tool: 'part' });
  m.sel.motor = 0; m.sel.eh = 0; m.sel.km = 2;
  const end = m.wp.z0 + part.extent()[1];
  place(m, end - 20, 14);
  let piece = null; m.on('parted', (e) => { piece = e.part; });
  m.setLever(1); run(m, 2); m.setFeed('x'); run(m, 60);
  assert.ok(piece, `piece, accident=${JSON.stringify(m.accident)} x=${m.tip()[1]} broken=${m.tool.broken}`);
  const [a, b] = piece.extent();
  assert.ok(Math.abs(b - a - 17) < 1, `length ${b - a}`);
});

test('drilling needs a clamped tailstock and makes a hole', () => {
  const { m, part } = setup({ mat: 'cuzn39pb3', d: 40, l: 70, out: 40 });
  m.sel = { ...m.sel, g14: 1, gwv: 1, motor: 1 };
  m.cross = 100;
  m.setTailTool(makeTool('drill', { d: 10 }));
  const end = m.wp.z0 + part.extent()[1];
  m.car = 60; m.moveTail(end + 192); m.lockTail(true);
  m.setLever(1); run(m, 1);
  for (let i = 0; i < 900; i++) { m.jog('quill', 0.02); m.advance(1 / 60); }
  assert.equal(m.tail.tool.broken, false);
  const d = part.inner(end - m.wp.z0 - 4).d;
  assert.ok(Math.abs(d - 10) < 0.5, `d=${d}`);
});

test('mistakes have consequences', () => {
  const a = setup().m; a.chuckKey = true; a.setLever(1);
  assert.equal(a.accident.type, 'keyFlies');
  const b = setup().m; b.tighten(0.25); b.setLever(1);
  assert.equal(b.accident.type, 'looseWork');
  const c = setup().m; c.guard = false;
  assert.equal(c.setLever(1), false); assert.equal(c.accident, null);
  const d = setup().m; const end = d.wp.z0 + 100;
  place(d, end - 20, 25); d.setLever(1); run(d, 2); d.jog('x', -20); run(d, 2);
  assert.ok(d.accident || d.tool.broken);
});

test('a long slender bar chatters or bends without support', () => {
  const { m, part } = setup({ d: 16, l: 180, out: 140 });
  const end = m.wp.z0 + part.extent()[1];
  place(m, end + 1, 7); m.setLever(1); run(m, 2); m.setFeed('z'); run(m, 5);
  assert.ok(m.cut.chatter > 0.3 || m.accident, `chatter ${m.cut.chatter}`);
});

test('speed: a second of heavy cutting takes far less than a second', () => {
  const { m, part } = setup({ d: 60, l: 100 });
  const end = m.wp.z0 + part.extent()[1];
  m.sel.motor = 0;
  place(m, end + 1, 28.5); m.setLever(1); run(m, 2); m.setFeed('z'); m.warp = 8;
  const t0 = performance.now(); run(m, 1); const ms = performance.now() - t0;
  assert.ok(ms < 500, `${ms} ms`);
  console.log(`# 1 s at 8x time lapse: ${ms.toFixed(0)} ms`);
});

test('free sliding stops at the work and keeps the scale rings right', () => {
  const { m, part } = setup({ d: 30 }); const end = m.wp.z0 + part.extent()[1];
  m.place(m.car + end + 60 - m.tip()[0], m.cross + 8 - m.tip()[1]);
  const dial = m.dial.z, car = m.car;
  assert.equal(m.slide('z', -200), false);
  assert.ok(m.tip()[0] > end - 1 && m.tip()[0] < end + 2, `z ${m.tip()[0] - end}`);
  assert.ok(Math.abs(m.dial.z - dial - (m.car - car)) < 1e-9);
  assert.equal(part.removed ?? 0, 0); assert.equal(m.accident, null);
  assert.ok(m.slide('x', 30)); assert.ok(m.slide('z', -20));
  m.setLever(1); run(m, 1); const at = m.car; assert.equal(m.slide('z', 50), false); assert.equal(m.car, at);
});

/** Heat in the part above room temperature (J), from its real shape. */
function heatIn(part) {
  let q = 0;
  for (let i = 0; i < part.n; i++) for (let t = 0; t < 72; t++) {
    const p = (t * part.n + i) * 2;
    q += (part.R[p] ** 2 - part.R[p + 1] ** 2) * (part.tempAt((i + 0.5) * part.dz) - 20);
  }
  return (q * Math.PI * part.dz * part.mat.rho * part.mat.cp) / 72 / 1000;
}

test('the part never gets more heat than the cut has energy', () => {
  const jobs = {
    turning: { x: 14, z: 1, axis: 'z', s: 12 },
    facing: { x: 16, z: -0.7, axis: 'x', s: 12 },
    'facing off centre': { x: 17, z: -0.7, axis: 'x', s: 12, ex: 1 },
    parting: { x: 16, z: -20, axis: 'x', s: 25, tool: 'part' },
    drilling: { s: 12 },
  };
  for (const [name, j] of Object.entries(jobs)) {
    const { m, part } = setup({ mat: 's235', l: 80, out: 40, tool: j.tool }), end = m.wp.z0 + part.extent()[1];
    if (j.ex) part.setup = { ex: j.ex, ey: 0, tx: 0, ty: 0 };
    if (j.axis) place(m, end + j.z, j.x);
    else { m.sel.g14 = 1; m.cross = 100; m.setTailTool(makeTool('drill', { d: 10 })); m.car = 60; m.moveTail(end + 192); m.lockTail(true); }
    let piece = null, work = 0, hot = 20; m.on('parted', (e) => { piece = e.part; });
    m.setLever(1); run(m, 2); if (j.axis) m.setFeed(j.axis);
    for (let i = 0; i < j.s * 60 && !piece; i++) {
      if (!j.axis) m.jog('quill', 0.02);
      m.advance(1 / 60);
      work += (m.cut.power * 1000) / 60; hot = Math.max(hot, ...part.temps);
    }
    assert.equal(m.accident, null, name); assert.ok(!m.tool.broken && !m.tail.tool?.broken, name);
    if (!j.axis) work = (m.stats.removed * 1780 * (1.2 / (m.rpm / 60) / 2) ** -0.17) / 1000; // chip volume x specific force, two lips
    const q = heatIn(part) + (piece ? heatIn(piece) : 0);
    console.log(`# ${name}: ${work.toFixed(0)} J cut, ${q.toFixed(0)} J in the part, hottest ${hot.toFixed(0)} °C`);
    assert.ok(work > 300, `${name}: ${work} J`);
    assert.ok(q > work * 0.05 && q < work * 0.4, `${name}: ${q} of ${work} J`);
  }
});

test('heat flows through a stepped bar without loss or gain', () => {
  const part = new Workpiece({ material: 's235', d: 40, l: 80, seed: 0.4 });
  for (let t = 0; t < 72; t++) for (let i = 0; i < part.n; i++) if (i * part.dz > 40) part.R[(t * part.n + i) * 2] = Math.min(part.R[(t * part.n + i) * 2], i * part.dz > 79.9 ? 0 : 5);
  part.mark(0, part.n);
  part.heat(75, 500); const before = heatIn(part);
  assert.ok(Math.abs(before - 500) < 10, `${before} J`);
  for (let i = 0; i < 3600; i++) part.conduct(1 / 60);
  assert.ok(Math.abs(heatIn(part) - before) < 2, `${before} -> ${heatIn(part)} J`);
  assert.ok(part.tempAt(75) > part.tempAt(5) && part.tempAt(5) > 20);
});

/** The guidance of the handbook: no dead buttons, and one answer for speed and feed. */
import assert from 'node:assert/strict';
import test from 'node:test';
import en from '../src/i18n/en.js';
import { SPECS } from '../src/machines/specs.js';
import { Lathe } from '../src/sim/lathe.js';
import { MATERIALS } from '../src/sim/materials.js';
import { DEFAULT_TOOLS } from '../src/sim/tools.js';
import { COURSE } from '../src/training/course.js';
import { startFeed, startRpm, stepTool, turnDia } from '../src/training/guide.js';
import { PARTS } from '../src/training/parts.js';
import { SHEETS } from '../src/ui/sheets.js';
import { R } from './rig.mjs';

const steps = COURSE.flatMap((c) => (c.steps ?? []).map((s, i) => ({ s, c, name: `${c.id} step ${i + 1} (${s.key})` })));

test('"Show me" leads somewhere on every step', () => {
  for (const { s, name } of steps) {
    assert.ok(s.go || s.sheet, name); assert.ok(s.hl, name);
    if (s.sheet) assert.ok(SHEETS[s.sheet], name);
    if (s.k === 'feature') assert.ok(s.how, name);
    if (s.how) assert.ok(en[`how.${s.how}`], name);
  }
});

test('step names are unique in a chapter', () => {
  for (const c of COURSE) if (c.steps) assert.equal(new Set(c.steps.map((s) => s.key)).size, c.steps.length, c.id);
});

test('steps for speed and feed follow the mounted tool', () => {
  for (const spec of SPECS) for (const { s, c, name } of steps) if (s.k === 'speed' || s.k === 'feed') {
    const L = new Lathe(spec), part = PARTS[c.id], tools = DEFAULT_TOOLS();
    if (spec.maxWork && part.stock.d > spec.maxWork) continue;
    const app = { lathe: L, tools, trainer: { recent: [], activeSpec: part }, workMaterial: MATERIALS[part.stock.material], maxRpm: spec.chuck.maxRpm };
    const named = c.steps.filter((q) => q.k === 'tool').some((q) => s.v.tools.join() === q.v.types.join()); assert.ok(named, name);
    for (const type of s.v.tools) {
      L.tool = tools.find((q) => q.type === type); assert.equal(stepTool(app, s.v.tools), L.tool);
      const n = startRpm(app, L.tool, s.v.finish), [lo, hi] = app.workMaterial.vc[L.tool.grade], vc = (Math.PI * turnDia(part.stock) * n) / 1000;
      if (L.tool.op === 'turn' && spec.power[0] > 1) assert.ok(n === app.maxRpm || (vc >= lo && vc <= hi), `${spec.id} ${name} ${type}: ${vc}`);
      const f = startFeed(app, L.tool, s.v.axis ?? 'z', s.v.finish, n); assert.ok(s.v.axis === 'x' && spec.fixedNut ? f === 0 : f > 0.03 && f < 0.35, `${spec.id} ${name} ${type}: feed ${f}`);
    }
  }
});

test('threads are cut as slowly as the handbook says', () => {
  for (const spec of SPECS) for (const type of ['thread', 'threadInt']) for (const d of [25, 40, 50]) {
    const app = { lathe: new Lathe(spec), workMaterial: MATERIALS.s11smn30, maxRpm: spec.chuck.maxRpm }, tool = DEFAULT_TOOLS().find((q) => q.type === type);
    const n = startRpm(app, tool, false, d); assert.ok(n >= 100 && n <= 200, `${spec.id} ${type} ${d}: ${n}`);
  }
});

test('turning, drilling and core hole tick when the metal is right', () => {
  const step = (id, k, n = 1) => COURSE.find((c) => c.id === id).steps.find((s) => s.key === `${k}#${n}`), on = (r) => ({ lathe: Object.assign(Object.create(r.L), { rpm: 0 }) });
  const r = R('e09').mount(60).tool('rough').face(); assert.equal(step('e09', 'turn').test(on(r)), false);
  r.od(22, 25, { from: 25 }); assert.equal(step('e09', 'turn').test(on(r)), false, 'still too thick');
  r.od(19.85, 25, { from: 22 }); assert.equal(step('e09', 'turn').test(on(r)), true);
  const q = R('e10').mount(45).tool('rough').face().drill('centerDrill', 3.15, 4); assert.equal(step('e10', 'tail.drill').test(on(q)), false);
  q.drill('drill', 10, 32); assert.equal(step('e10', 'tail.drill').test(on(q)), true); assert.equal(step('e10', 'tail.drill', 2).test(on(q)), false);
  q.drill('drill', 17.5, 32); assert.equal(step('e10', 'tail.drill', 2).test(on(q)), true); assert.equal(step('e10', 'core').test(on(q)), false);
  q.tool('bore', { grade: 'k10', bar: 12 }, 18).bore(18.45, 30, { from: 17.5 }); assert.equal(step('e10', 'core').test(on(q)), true);
});

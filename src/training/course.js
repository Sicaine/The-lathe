import { minStickOut } from '../machines/specs.js';
import { goodPlay, sameTrain } from '../sim/drive.js';
import { evaluate } from './inspect.js';
import { PARTS } from './parts.js';

/**
 * Order and logic of the handbook. Texts live in content/<lang>.js under the
 * same ids. Steps tick themselves: `test(app, trainer)` looks at the machine,
 * `hl` names the control that is highlighted while the step is next.
 */
const sameStock = (p, s) => p && p.stock.material === s.material && p.stock.shape === s.shape && Math.abs(p.stock.d - s.d) < 0.1;
const work = (app) => app.lathe?.wp?.part;
const live = (app, spec) => {
  const p = work(app); if (!p || app.lathe.spinning) return app._live?.r ?? null;
  const key = `${p.id}|${p.version}|${spec.id}`;
  if (app._live?.key !== key) app._live = { key, r: evaluate(p, spec, false).results };
  return app._live.r;
};
/** Wanted stick-out, or what the spindle bore of this machine leaves possible. */
export function stickOut(app, out) {
  const p = work(app) ?? app.hand; if (!p) return out;
  const [a, b] = p.extent(); return Math.round(Math.max(out, minStickOut(app.lathe.spec, p.stock.d, b - a)));
}
export const STEP = {
  take: (s) => ({ k: 'take', v: { stock: s }, hl: 'rack', go: 'rack', test: (a) => sameStock(a.hand, s) || sameStock(work(a), s) }),
  mount: (out) => ({ k: 'mount', v: { out }, hl: 'chuck', go: 'work', sheet: 'chuck', test: (a) => a.lathe.wp && Math.abs(a.lathe.wp.stickOut - stickOut(a, out)) < 16 }),
  four: () => ({ k: 'four', hl: 'chuck', sheet: 'chuck', test: (a) => a.lathe.chuck === '4jaw' }),
  center: (max) => ({ k: 'center', v: { max }, hl: 'chuck', sheet: 'center', test: (a) => a.lathe.wp && a.lathe.runout(a.lathe.wp.z0 + a.lathe.wp.part.extent()[1] - 6) <= max + 0.02 }),
  tight: () => ({ k: 'tight', hl: 'chuck', sheet: 'chuck', test: (a) => a.lathe.wp?.tight >= 1 && !a.lathe.chuckKey }),
  tool: (...types) => ({ k: 'tool', v: { types }, hl: 'toolpost', go: 'work', sheet: 'tools', test: (a) => types.includes(a.lathe.tool?.type) && !a.lathe.tool.broken }),
  height: () => ({ k: 'height', hl: 'toolpost', sheet: 'tools', test: (a) => a.lathe.tool && Math.abs(a.lathe.tool.height) < 0.08 }),
  speed: (type, d, finish) => ({ k: 'speed', v: { type, d, finish }, hl: 'speed', go: 'head', test: (a) => { const r = a.targetRpm(type, d, finish); return r && a.lathe.setRpm > r * 0.6 && a.lathe.setRpm < r * 1.5; } }),
  start: () => ({ k: 'start', hl: 'lever', test: (a) => a.lathe.spinning && a.lathe.guard }),
  touch: () => ({ k: 'touch', hl: 'x', test: (a) => !!a.lathe.tool?.dro?.setX }),
  thread: (p) => ({ k: 'gear', v: { p }, hl: 'feedgear', go: 'head', test: (a) => Math.abs(a.lathe.gear.pitch - p) < 0.01 }),
  wheels: (n) => ({ k: 'wheels', v: { n }, hl: 'cover', sheet: 'drive', test: (a) => { const d = a.lathe.drive; return !!d && !d.open && d.clamped && goodPlay(d.play) && a.lathe.spec.drive.rows.some((r) => r.inch && r.p === n && sameTrain(r.t, d.t)); } }),
  nut: () => ({ k: 'nut', hl: 'halfNut', test: (a) => a.lathe.halfNut || (a.lathe.spec.fixedNut && a.lathe.feedAxis === 'z') }),
  swivel: (deg) => ({ k: 'swivel', v: { deg }, hl: 'compAngle', sheet: 'swivel', test: (a) => Math.abs(Math.abs(a.lathe.compAngle) - deg) < 0.06 }),
  tail: (op, d) => ({ k: `tail.${op}`, v: { d }, hl: 'tailTool', go: 'tail', sheet: 'tail', test: (a) => a.lathe.tail.tool?.op === op && (!d || a.lathe.tail.tool.d === d) }),
  support: () => ({ k: 'support', hl: 'quill', go: 'tail', test: (a) => !!a.lathe.wp?.supported }),
  steady: () => ({ k: 'steady', hl: 'chuck', sheet: 'chuck', test: (a) => !!a.lathe.steady }),
  feature: (id, i) => ({ k: 'feature', v: { id, i }, test: (a) => !!live(a, PARTS[id])?.[i]?.ok }),
  measure: () => ({ k: 'measure', sheet: 'measure', hl: 'chuck', test: (_, tr) => !!tr.flags.measured }),
  deliver: (id) => ({ k: 'deliver', v: { id }, hl: 'bin', go: 'bin', sheet: 'bin', test: (_, tr) => (tr.parts[id]?.good ?? 0) >= (PARTS[id].count ?? 1) }),
};
const S = STEP;
/** Steps to get a bar ready for turning. */
const setup = (id, max = 0.1) => [S.take(PARTS[id].stock), S.mount(PARTS[id].stick), S.center(max), S.tight()];
const F = (id, ...idx) => idx.map((i) => S.feature(id, i));

export const COURSE = [
  { id: 't1', kind: 'theory', phase: 0, pages: 3 },
  { id: 't2', kind: 'theory', phase: 0, pages: 3 },
  { id: 't3', kind: 'theory', phase: 0, pages: 4 },
  { id: 't4', kind: 'theory', phase: 0, pages: 3 },
  { id: 'e01', phase: 1, parts: ['e01'], steps: [...setup('e01'), S.tool('hssRight', 'rough', 'finish'), S.height(), S.speed('hssRight', 30), S.start(), ...F('e01', 0, 1), S.deliver('e01')] },
  { id: 'e02', phase: 1, parts: ['e02'], steps: [...setup('e02'), S.tool('rough', 'hssRight'), S.height(), S.speed('rough', 30), S.start(), ...F('e02', 0), S.touch(), S.measure(), ...F('e02', 1, 2), S.deliver('e02')] },
  { id: 'e03', phase: 1, parts: ['e03'], steps: [...setup('e03'), S.tool('rough', 'finish', 'hssRight'), S.speed('rough', 25), ...F('e03', 0, 2, 4, 1, 3), S.tool('chamfer'), ...F('e03', 5), S.deliver('e03')] },
  { id: 'e04', phase: 1, parts: ['e04'], steps: [...setup('e04'), S.tool('rough', 'finish', 'hssRight'), ...F('e04', 0, 1, 2), S.tool('chamfer'), ...F('e04', 4, 5), S.tool('knurl'), S.speed('knurl', 25), ...F('e04', 3), S.deliver('e04')] },
  { id: 'e05', phase: 1, parts: ['e05'], steps: [S.take(PARTS.e05.stock), S.mount(40), S.center(0.1), S.tight(), S.tool('rough', 'hssRight'), ...F('e05', 0), S.tail('centerDrill'), ...F('e05', 3), S.mount(148), S.tail('center'), S.support(), S.tool('rough', 'finish', 'hssRight'), ...F('e05', 1, 2), S.deliver('e05')] },
  { id: 't5', kind: 'theory', phase: 2, pages: 2 },
  { id: 'e06', phase: 2, parts: ['e06'], steps: [...setup('e06', 0.06), S.tool('rough'), S.speed('rough', 40), ...F('e06', 0), S.tool('finish'), S.touch(), S.measure(), ...F('e06', 1, 3, 2), S.tool('chamfer'), ...F('e06', 4), S.deliver('e06')] },
  { id: 'e07', phase: 2, parts: ['e07'], steps: [...setup('e07'), S.tail('centerDrill'), S.tail('drill'), S.tool('rough', 'finish'), ...F('e07', 1), S.tool('bore'), S.touch(), S.measure(), ...F('e07', 2, 3), S.tool('part'), S.deliver('e07')] },
  { id: 'e08', phase: 2, parts: ['e08'], steps: [S.take(PARTS.e08.stock), S.four(), S.mount(30), S.center(0.15), S.tight(), S.tool('rough', 'hssRight'), S.speed('hssRight', 50), ...F('e08', 0, 1, 2), S.deliver('e08')] },
  { id: 'e09', phase: 2, parts: ['e09'], steps: [...setup('e09'), S.tool('rough', 'finish'), ...F('e09', 0), S.tool('groove'), ...F('e09', 2, 3), S.tool('chamfer'), ...F('e09', 4), S.tool('thread'), S.thread(1.5), S.nut(), ...F('e09', 1), S.deliver('e09')] },
  { id: 'e10', phase: 2, parts: ['e10'], steps: [...setup('e10'), S.tail('centerDrill'), S.tail('drill'), S.tool('rough', 'finish'), ...F('e10', 1), S.tool('bore'), S.tool('threadInt'), S.thread(1.5), S.nut(), ...F('e10', 2), S.tool('part'), S.deliver('e10')] },
  { id: 'e11', phase: 3, parts: ['e11'], steps: [...setup('e11'), S.tool('rough', 'finish'), S.speed('rough', 40), ...F('e11', 0), S.swivel(2.86), ...F('e11', 1, 2), S.deliver('e11')] },
  { id: 'e12', phase: 3, parts: ['e12'], steps: [...setup('e12'), S.tail('centerDrill'), S.tail('drill'), S.tool('rough', 'finish'), S.speed('rough', 60), ...F('e12', 1), S.tool('groove'), ...F('e12', 2), S.tool('bore'), ...F('e12', 4), S.tool('part'), S.deliver('e12')] },
  { id: 'e13', phase: 3, parts: ['e13'], steps: [...setup('e13'), S.tail('centerDrill'), S.tail('drill'), S.tool('rough'), S.speed('rough', 80), ...F('e13', 3, 1, 2), S.tool('chamfer'), ...F('e13', 5), S.tool('bore'), ...F('e13', 4), S.tool('part'), S.deliver('e13')] },
  { id: 'e14', phase: 3, parts: ['e14'], steps: [...setup('e14'), S.tail('drill', 12), S.tool('rough', 'finish'), S.tool('groove'), ...F('e14', 2, 3), S.tool('thread'), S.thread(1.5), ...F('e14', 1), S.tool('part'), S.tool('bore'), S.tool('threadInt'), S.deliver('e14')] },
  { id: 'e15', phase: 3, parts: ['e15'], steps: [S.take(PARTS.e15.stock), S.mount(40), S.center(0.08), S.tight(), S.tail('centerDrill'), S.mount(160), S.tail('center'), S.support(), S.tool('finish', 'rough'), ...F('e15', 2, 4, 1, 3, 5), S.deliver('e15')] },
  { id: 'e16', phase: 4, parts: ['e16'], steps: [...setup('e16'), S.tool('rough'), S.speed('rough', 80), ...F('e16', 0, 2, 4, 1, 3), S.tool('chamfer'), ...F('e16', 5), S.deliver('e16')] },
  { id: 'e17', kind: 'theory', phase: 4, pages: 2 },
  { id: 'e18', phase: 4, parts: ['e18'], steps: [...setup('e18'), S.tool('rough', 'finish'), S.touch(), S.tool('chamfer'), S.tool('part'), S.deliver('e18')] },
  { id: 'e19', phase: 4, parts: ['e19'], steps: [S.take(PARTS.e19.stock), S.deliver('e19')] },
  { id: 'e20', phase: 4, parts: ['e20a', 'e20b', 'e20c'], steps: [S.deliver('e20a'), S.deliver('e20b'), S.deliver('e20c')] },
  { id: 'e21', phase: 4, parts: ['e21'], steps: [...setup('e21'), S.tool('rough', 'finish'), ...F('e21', 0), S.tool('groove'), ...F('e21', 2, 3), S.tool('chamfer'), ...F('e21', 4), S.wheels(16), S.tool('thread'), S.thread(25.4 / 16), S.nut(), ...F('e21', 1), S.deliver('e21')] },
];

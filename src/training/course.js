import { minStickOut } from '../machines/specs.js';
import { goodPlay, sameTrain } from '../sim/drive.js';
import { feedLimit, startFeed, startRpm, stepTool } from './guide.js';
import { evaluate } from './inspect.js';
import { PARTS } from './parts.js';

/**
 * Order and logic of the handbook. Texts live in content/<lang>.js under the
 * same ids. Steps tick themselves: `test(app, trainer)` looks at the machine,
 * `hl` names the control that "Show me" points at, `go` a place, `sheet` a side
 * sheet and `how` the label of a short instruction. Every step needs `go` or
 * `sheet`, otherwise the button does nothing.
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
const near = (v, want) => v > want * 0.6 && v < want * 1.5;
const within = (v, lo, hi) => v >= lo && v <= hi;
/** Look at the part in the chuck, only while it stands still. */
const resting = (app, fn) => { const p = work(app); return !!p && !app.lathe.spinning && fn(p, p.extent()[1]); };
/** What to point at, and what to say, while a surface of the drawing is made. */
const at = (hl, how, go = 'work') => ({ go, hl, how });
export const GUIDE = {
  face: at('x', 'face'), len: at('z', 'len'), od: at('z', 'od'), step: at('z', 'step'), chamfer: at('x', 'chamfer'), groove: at('x', 'groove'), thread: at('halfNut', 'thread'), bore: at('z', 'bore'),
  knurl: at('z', 'knurl'), taper: at('comp', 'taper'), ra: at('z', 'ra'), cyl: at('z', 'cyl'), runout: at('z', 'runout'), centred: at('z', 'centred'), center: at('quill', 'center', 'tail'),
};
export const STEP = {
  take: (s) => ({ k: 'take', v: { stock: s }, hl: 'rack', go: 'rack', test: (a) => sameStock(a.hand, s) || sameStock(work(a), s) }),
  mount: (out) => ({ k: 'mount', v: { out }, hl: 'chuck', go: 'work', sheet: 'chuck', test: (a) => a.lathe.wp && Math.abs(a.lathe.wp.stickOut - stickOut(a, out)) < 16 }),
  four: () => ({ k: 'four', hl: 'chuck', sheet: 'chuck', test: (a) => a.lathe.chuck === '4jaw' }),
  center: (max) => ({ k: 'center', v: { max }, hl: 'chuck', sheet: 'center', test: (a) => a.lathe.wp && a.lathe.runout(a.lathe.wp.z0 + a.lathe.wp.part.extent()[1] - 6) <= max + 0.02 }),
  tight: () => ({ k: 'tight', hl: 'chuck', sheet: 'chuck', test: (a) => a.lathe.wp?.tight >= 1 && !a.lathe.chuckKey }),
  tool: (...types) => ({ k: 'tool', v: { types }, hl: 'toolpost', go: 'work', sheet: 'tools', test: (a) => types.includes(a.lathe.tool?.type) && !a.lathe.tool.broken }),
  height: () => ({ k: 'height', hl: 'toolpost', sheet: 'tools', test: (a) => a.lathe.tool && Math.abs(a.lathe.tool.height) < 0.08 }),
  speed: (tools, finish) => ({ k: 'speed', v: { tools, finish }, hl: 'speed', go: 'head', sheet: 'gears', test: (a) => near(a.lathe.setRpm, startRpm(a, stepTool(a, tools), finish)) }),
  feed: (tools, axis = 'z', finish) => ({ k: 'feed', v: { tools, axis, finish }, hl: 'feedgear', go: 'head', sheet: 'gears', chart: axis === 'x' ? 'cross' : 'long', test: (a) => {
    const L = a.lathe, f = startFeed(a, stepTool(a, tools), axis, finish), v = axis === 'x' ? L.gear.cross : L.gear.long;
    return !f || (near(v, f) && v <= feedLimit(L.spec, axis, L.setRpm) * 1.02); // by hand where there is no power feed
  } }),
  start: () => ({ k: 'start', hl: 'lever', go: 'machine', test: (a) => a.lathe.spinning && a.lathe.guard }),
  touch: () => ({ k: 'touch', hl: 'x', go: 'work', how: 'touch', test: (a) => !!a.lathe.tool?.dro?.setX }),
  thread: (p) => ({ k: 'gear', v: { p }, hl: 'feedgear', go: 'head', sheet: 'gears', chart: 'pitch', test: (a) => Math.abs(a.lathe.gear.pitch - p) < 0.01 }),
  wheels: (n) => ({ k: 'wheels', v: { n }, hl: 'cover', sheet: 'drive', test: (a) => { const d = a.lathe.drive; return !!d && !d.open && d.clamped && goodPlay(d.play) && a.lathe.spec.drive.rows.some((r) => r.inch && r.p === n && sameTrain(r.t, d.t)); } }),
  nut: () => ({ k: 'nut', hl: 'halfNut', go: 'work', test: (a) => a.lathe.halfNut || (a.lathe.spec.fixedNut && a.lathe.feedAxis === 'z') }),
  swivel: (deg) => ({ k: 'swivel', v: { deg }, hl: 'compAngle', sheet: 'swivel', test: (a) => Math.abs(Math.abs(a.lathe.compAngle) - deg) < 0.06 }),
  tail: (op) => ({ k: `tail.${op}`, v: {}, hl: 'tailTool', go: 'tail', sheet: 'tail', test: (a) => a.lathe.tail.tool?.op === op }),
  /** Hole of depth l, counted to the tip of the drill like the tailstock sheet does. */
  drill: (d, l) => ({ k: 'tail.drill', v: { d, l }, hl: 'quill', go: 'tail', sheet: 'tail', how: 'drill', test: (a) => resting(a, (p, end) => p.inner(end - l + 2 + 0.3 * d).d > d - 0.3) }),
  /** Outside diameter before a thread or cone; a groove may already be cut between `to` and l. */
  turn: (d, l, to = l) => ({ k: 'turn', v: { d, l }, hl: 'z', go: 'work', how: 'od', test: (a) => resting(a, (p, end) => [2, to / 2, to - 1.5].every((z) => within(p.outer(end - z).d, d - 0.2, d + 0.1) && p.surface(end - z).cut > 0.8) && p.outer(end - l + 1.2).d < d + 0.1) }),
  /** Core hole before an inside thread. */
  core: (d, l) => ({ k: 'core', v: { d, l }, hl: 'z', go: 'work', how: 'bore', test: (a) => resting(a, (p, end) => [2, l / 2, l - 1.5].every((z) => within(p.inner(end - z).d, d - 0.15, d + 0.2))) }),
  support: () => ({ k: 'support', hl: 'quill', go: 'tail', test: (a) => !!a.lathe.wp?.supported }),
  steady: () => ({ k: 'steady', hl: 'chuck', sheet: 'chuck', test: (a) => !!a.lathe.steady }),
  feature: (id, i) => ({ k: 'feature', v: { id, i }, ...GUIDE[PARTS[id].features[i].t], test: (a) => !!live(a, PARTS[id])?.[i]?.ok }),
  measure: () => ({ k: 'measure', sheet: 'measure', hl: 'chuck', test: (_, tr) => !!tr.flags.measured }),
  deliver: (id) => ({ k: 'deliver', v: { id }, hl: 'bin', go: 'bin', sheet: 'bin', test: (_, tr) => (tr.parts[id]?.good ?? 0) >= (PARTS[id].count ?? 1) }),
};
const S = STEP;
/** Steps to get a bar ready for turning. */
const setup = (id, max = 0.1) => [S.take(PARTS[id].stock), S.mount(PARTS[id].stick), S.center(max), S.tight()];
const F = (id, ...idx) => idx.map((i) => S.feature(id, i));
/** Mount one of these tools, then set speed and feed for the one that was taken. */
const cut = (...tools) => [S.tool(...tools), S.speed(tools), S.feed(tools)];

export const COURSE = [
  { id: 't1', kind: 'theory', phase: 0, pages: 3 },
  { id: 't2', kind: 'theory', phase: 0, pages: 3 },
  { id: 't3', kind: 'theory', phase: 0, pages: 4 },
  { id: 't4', kind: 'theory', phase: 0, pages: 3 },
  { id: 'e01', phase: 1, parts: ['e01'], steps: [...setup('e01'), S.tool('hssRight', 'rough', 'finish'), S.height(), S.speed(['hssRight', 'rough', 'finish']), S.feed(['hssRight', 'rough', 'finish'], 'x'), S.start(), ...F('e01', 0, 1), S.deliver('e01')] },
  { id: 'e02', phase: 1, parts: ['e02'], steps: [...setup('e02'), S.tool('rough', 'hssRight'), S.height(), S.speed(['rough', 'hssRight']), S.feed(['rough', 'hssRight']), S.start(), ...F('e02', 0), S.touch(), S.measure(), ...F('e02', 1, 2), S.deliver('e02')] },
  { id: 'e03', phase: 1, parts: ['e03'], steps: [...setup('e03'), ...cut('rough', 'finish', 'hssRight'), ...F('e03', 0, 2, 4, 1, 3), S.tool('chamfer'), ...F('e03', 5), S.deliver('e03')] },
  { id: 'e04', phase: 1, parts: ['e04'], steps: [...setup('e04'), ...cut('rough', 'finish', 'hssRight'), ...F('e04', 0, 1, 2), S.tool('chamfer'), ...F('e04', 4, 5), ...cut('knurl'), ...F('e04', 3), S.deliver('e04')] },
  { id: 'e05', phase: 1, parts: ['e05'], steps: [S.take(PARTS.e05.stock), S.mount(40), S.center(0.1), S.tight(), ...cut('rough', 'hssRight'), ...F('e05', 0), S.tail('centerDrill'), ...F('e05', 3), S.mount(148), S.tail('center'), S.support(), ...cut('rough', 'finish', 'hssRight'), ...F('e05', 1, 2), S.deliver('e05')] },
  { id: 't5', kind: 'theory', phase: 2, pages: 2 },
  { id: 'e06', phase: 2, parts: ['e06'], steps: [...setup('e06', 0.06), ...cut('rough'), ...F('e06', 0), S.tool('finish'), S.speed(['finish'], true), S.feed(['finish'], 'z', true), S.touch(), S.measure(), ...F('e06', 1, 3, 2), S.tool('chamfer'), ...F('e06', 4), S.deliver('e06')] },
  { id: 'e07', phase: 2, parts: ['e07'], steps: [...setup('e07'), S.tail('centerDrill'), S.drill(10, 35), S.drill(18.5, 35), ...cut('rough', 'finish'), ...F('e07', 1), S.tool('bore'), S.touch(), S.measure(), ...F('e07', 2, 3), S.tool('part'), S.deliver('e07')] },
  { id: 'e08', phase: 2, parts: ['e08'], steps: [S.take(PARTS.e08.stock), S.four(), S.mount(30), S.center(0.15), S.tight(), ...cut('hssRight', 'rough'), ...F('e08', 0, 1, 2), S.deliver('e08')] },
  { id: 'e09', phase: 2, parts: ['e09'], steps: [...setup('e09'), ...cut('rough', 'finish'), ...F('e09', 0), S.turn(19.9, 25, 22), S.tool('groove'), ...F('e09', 2, 3), S.tool('chamfer'), ...F('e09', 4), S.tool('thread'), S.thread(1.5), S.nut(), ...F('e09', 1), S.deliver('e09')] },
  { id: 'e10', phase: 2, parts: ['e10'], steps: [...setup('e10'), S.tail('centerDrill'), S.drill(10, 32), S.drill(17.5, 32), ...cut('rough', 'finish'), ...F('e10', 1), S.tool('bore'), S.core(18.5, 28), S.tool('threadInt'), S.thread(1.5), S.nut(), ...F('e10', 2), S.tool('part'), S.deliver('e10')] },
  { id: 'e11', phase: 3, parts: ['e11'], steps: [...setup('e11'), ...cut('rough', 'finish'), ...F('e11', 0), S.turn(30, 30), S.swivel(2.86), ...F('e11', 1, 2), S.deliver('e11')] },
  { id: 'e12', phase: 3, parts: ['e12'], steps: [...setup('e12'), S.tail('centerDrill'), S.drill(14, 35), ...cut('rough', 'finish'), ...F('e12', 1), S.tool('groove'), ...F('e12', 2), S.tool('bore'), ...F('e12', 4), S.tool('part'), S.deliver('e12')] },
  { id: 'e13', phase: 3, parts: ['e13'], steps: [...setup('e13'), S.tail('centerDrill'), S.drill(10, 38), S.drill(18.5, 38), ...cut('rough'), ...F('e13', 3, 1, 2), S.tool('chamfer'), ...F('e13', 5), S.tool('bore'), ...F('e13', 4), S.tool('part'), S.deliver('e13')] },
  { id: 'e14', phase: 3, parts: ['e14'], steps: [...setup('e14'), ...cut('rough', 'finish'), S.tail('centerDrill'), S.drill(12, 45), S.turn(19.9, 15, 12), S.tool('groove'), ...F('e14', 2, 3), S.tool('thread'), S.thread(1.5), ...F('e14', 1), S.tool('part'), S.tool('bore'), S.core(18.5, 14), S.tool('threadInt'), S.deliver('e14')] },
  { id: 'e15', phase: 3, parts: ['e15'], steps: [S.take(PARTS.e15.stock), S.mount(40), S.center(0.08), S.tight(), S.tail('centerDrill'), S.mount(160), S.tail('center'), S.support(), ...cut('finish', 'rough'), ...F('e15', 2, 4, 1, 3, 5), S.deliver('e15')] },
  { id: 'e16', phase: 4, parts: ['e16'], steps: [...setup('e16'), ...cut('rough'), ...F('e16', 0, 2, 4, 1, 3), S.tool('chamfer'), ...F('e16', 5), S.deliver('e16')] },
  { id: 'e17', kind: 'theory', phase: 4, pages: 2 },
  { id: 'e18', phase: 4, parts: ['e18'], steps: [...setup('e18'), ...cut('rough', 'finish'), S.touch(), S.tool('chamfer'), S.tool('part'), S.deliver('e18')] },
  { id: 'e19', phase: 4, parts: ['e19'], steps: [S.take(PARTS.e19.stock), S.deliver('e19')] },
  { id: 'e20', phase: 4, parts: ['e20a', 'e20b', 'e20c'], steps: [S.deliver('e20a'), S.deliver('e20b'), S.deliver('e20c')] },
  { id: 'e21', phase: 4, parts: ['e21'], steps: [...setup('e21'), ...cut('rough', 'finish'), ...F('e21', 0), S.turn(19, 25, 22), S.tool('groove'), ...F('e21', 2, 3), S.tool('chamfer'), ...F('e21', 4), S.wheels(16), S.tool('thread'), S.thread(25.4 / 16), S.nut(), ...F('e21', 1), S.deliver('e21')] },
];
for (const c of COURSE) { // names that survive when steps are added later, for the saved progress
  const seen = {};
  for (const s of c.steps ?? []) { const k = `${s.k}${s.v?.i ?? ''}`; seen[k] = (seen[k] ?? 0) + 1; s.key = `${k}#${seen[k]}`; }
}

import { feedFor, recommend, rpmFor } from '../sim/tools.js';

/** The numbers the handbook, the cutting values and the tool sheet all give. */

/** Diameter to work out the speed for; the corners of a bar run further out. */
export const turnDia = (stock) => stock.d * ({ square: 1.25, hex: 1.1 }[stock.shape] ?? 1);
const dia = (app) => turnDia((app.trainer.activeSpec ?? app.lathe.wp?.part ?? app.hand)?.stock ?? { d: 30 });

/** The tool a step is about: mounted, else last used, else the first one it names. */
export function stepTool(app, types) {
  const on = app.lathe.tool; if (types.includes(on?.type)) return on;
  const type = app.trainer.recent.find((q) => types.includes(q)) ?? types[0];
  return app.tools.find((q) => q.type === type);
}
export const startRpm = (app, tool, finish, d = dia(app)) => Math.min(app.maxRpm, rpmFor(recommend(tool, app.workMaterial, finish, app.lathe.spec).vc, d));

/** Every setting of the gears of a group, as {selector: position}. */
export const settings = (spec, group) => spec.selectors.filter((q) => q.group === group).reduce((list, q) => list.flatMap((s) => q.positions.map((_, i) => ({ ...s, [q.id]: i }))), [{}]);
/** Fastest feed the maker allows at this speed, mm/rev. */
export const feedLimit = (spec, axis, n) => (spec.feedMax?.[axis] ?? Infinity) / Math.max(1, Math.abs(n));
/** Feed the gearbox has closest to the recommended one, 0 without a power feed. */
export function startFeed(app, tool, axis, finish, n = app.lathe.setRpm) {
  const s = app.lathe.spec, wish = feedFor(recommend(tool, app.workMaterial, finish, s), s, n), key = axis === 'x' ? 'cross' : 'long';
  const far = (v) => Math.abs(Math.log(v / wish)), max = feedLimit(s, axis, n) * 1.02;
  return settings(s, 'feed').map((sel) => s.feed(sel)[key]).filter((v) => v > 0 && v <= max).reduce((a, v) => (!a || far(v) < far(a) ? v : a), 0);
}

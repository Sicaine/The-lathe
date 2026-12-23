import { either, has, num, t } from '../i18n/index.js';
import { stickOut } from '../training/course.js';
import { startFeed, startRpm, stepTool } from '../training/guide.js';
import { PARTS } from '../training/parts.js';
import { stockName } from './sheets.js';

const tolText = (f) => { const [a, b] = f.tol, s = (v) => (v === 0 ? '0' : `${v > 0 ? '+' : '−'}${num(Math.abs(v), Math.abs(v) < 0.1 || (v * 10) % 1 ? (Math.round(Math.abs(v) * 1000) % 10 ? 3 : 2) : 1)}`); return a === -b ? `±${s(b).slice(1)}` : `${s(b)}/${s(a)}`; };
const d = (v) => num(v, v % 1 ? (Math.round(v * 100) % 10 ? 2 : 1) : 0);
/** One drawing requirement in words. */
export function featureText(f) {
  const v = { d: d(f.d ?? 0), a: d(f.a < 2.5 ? 0 : f.a ?? 0), b: d(f.b ?? 0), z: d(f.z ?? 0), v: d(f.v ?? 0), tol: f.tol ? tolText(f) : '', p: num(f.p ?? 0, 1), size: num(f.size ?? 0, 1), max: num(f.max ?? 0, f.max < 1 ? 2 : 1), angle: num(f.angle ?? 0, 2), da: d(f.da ?? 0), db: d(f.db ?? 0) };
  if (f.name) return t('feat.threadInch', { ...v, name: f.name });
  return t(f.t === 'thread' && f.inside ? 'feat.threadIn' : f.t === 'runout' ? 'feat.runout' : `feat.${f.t}`, v);
}
/** What to do in a step, in one or two sentences. */
export function howText(s, app) {
  const inside = s.k === 'feature' && PARTS[s.v.id].features[s.v.i].inside, own = `how.${s.how}.fixed`;
  if (app.lathe.spec.fixedNut && has(own)) return t(own);
  return t(inside && s.how === 'thread' ? 'how.threadIn' : `how.${s.how}`);
}
/** Text of a step in the handbook. */
export function stepText(s, app) {
  const v = s.v ?? {};
  switch (s.k) {
    case 'take': return t('step.take', { stock: stockName(v.stock) });
    case 'mount': return t('step.mount', { out: stickOut(app, v.out) });
    case 'center': return t('step.center', { max: num(v.max, 2) });
    case 'tool': return t('step.tool', { tool: either(v.types.map((q) => `${app.tools.find((w) => w.type === q).id} ${t(`tool.${q}`)}`)) });
    case 'speed': return t('step.speed', { n: Math.round(startRpm(app, stepTool(app, v.tools), v.finish) / 10) * 10 });
    case 'feed': { const f = startFeed(app, stepTool(app, v.tools), v.axis, v.finish); return t(f ? `step.feed.${v.axis}` : 'step.feed.hand', { f: num(f, 2) }); }
    case 'turn': case 'core': return t(`step.${s.k}`, { d: num(v.d, 1), l: v.l });
    case 'tail.drill': return t('step.tail.drill', { d: d(v.d), l: v.l });
    case 'nut': return t(app.lathe.spec.fixedNut ? 'step.nut.fixed' : 'step.nut');
    case 'gear': return t('step.gear', { p: num(v.p, 2) });
    case 'wheels': return t('step.wheels', { n: v.n });
    case 'swivel': return t('step.swivel', { deg: num(v.deg, 2) });
    case 'feature': return t('step.feature', { what: featureText(PARTS[v.id].features[v.i]) });
    case 'deliver': return t(v.id.length > 3 ? 'step.deliverPart' : 'step.deliver', { n: PARTS[v.id].count ?? 1, id: v.id.toUpperCase(), stock: stockName(PARTS[v.id].stock) });
    default: return t(`step.${s.k}`);
  }
}

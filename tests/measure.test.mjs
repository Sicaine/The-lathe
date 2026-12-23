import assert from 'node:assert/strict';
import test from 'node:test';
import { Workpiece, NT } from '../src/sim/workpiece.js';
import { PARTS, boreOutline, shoulders } from '../src/training/parts.js';

/** Turn (or bore) a stretch counted from the right-hand end. */
function cut(wp, from, to, d, inside = 0) {
  const end = wp.extent()[1];
  for (let t = 0; t < NT; t++) for (let i = wp.cell(end - to); i < wp.cell(end - from); i++) { wp.R[(t * wp.n + i) * 2 + inside] = d / 2; wp.attr[(t * wp.n + i) * 4] = 255; }
}
const bar = () => new Workpiece({ material: 's235', d: 30, l: 80, seed: 0.3 });

test('the raw bar has no turned surface, also around a bore', () => {
  const wp = bar(); assert.deepEqual(wp.lands(), []);
  cut(wp, 0, 20, 12, 1); assert.equal(wp.turned(wp.extent()[1] - 10), false);
  assert.ok(Math.abs(wp.lands(true)[0].d - 12) < 0.01);
});
test('the middle of a short trial cut lies on the cut', () => {
  const wp = bar(), end = wp.extent()[1]; cut(wp, 0, 5, 27.7);
  const [q, more] = wp.lands(), z = (q.a + q.b) / 2; assert.equal(more, undefined);
  assert.ok(end - z > 1 && end - z < 4); assert.ok(Math.abs(wp.outer(z, 1.2).d - 27.7) < 0.01);
});
test('shoulders are listed from the right, one per diameter', () => {
  const wp = bar(); cut(wp, 0, 30, 25); cut(wp, 0, 10, 20);
  assert.deepEqual(wp.lands().map((q) => Math.round(q.d)), [20, 25]);
});
test('drawings give the length of every turned diameter', () => {
  assert.deepEqual(shoulders(PARTS.e05), [130]);
  assert.deepEqual(shoulders(PARTS.e12), [11, 19]);
  assert.deepEqual(shoulders(PARTS.e15), [40, 145]);
  for (const p of Object.values(PARTS)) if (p) for (const f of p.features) if (f.t === 'step') assert.ok(shoulders(p).includes(f.z), `${p.id} ${f.z}`);
  assert.deepEqual(boreOutline(PARTS.e14).map((q) => [q.a, q.b]), [[0, 27], [27, 40]]);
});

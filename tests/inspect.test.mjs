import test from 'node:test';
import assert from 'node:assert/strict';
import { Workpiece, NT } from '../src/sim/workpiece.js';
import { PARTS, outline, boreOutline } from '../src/training/parts.js';
import { inspect } from '../src/training/inspect.js';

/** Shape a workpiece directly after its drawing. */
function ideal(spec, err = 0) {
  const wp = new Workpiece({ ...spec.stock, seed: 0.3 });
  const end = wp.length - 1.2, start = end - spec.L, pts = outline(spec), holes = boreOutline(spec);
  const od = (z) => { for (let i = 0; i < pts.length - 1; i++) { const [a, d0] = pts[i], [b, d1] = pts[i + 1]; if (z >= a && z < b && b > a) return d0 + ((d1 - d0) * (z - a)) / (b - a); } return 0; };
  for (let i = 0; i < wp.n; i++) {
    const z = end - (i + 0.5) * wp.dz, inside = z >= 0 && z < spec.L;
    for (let t = 0; t < NT; t++) {
      const p = (t * wp.n + i) * 2, q = p * 2;
      if (!inside) { wp.R[p] = wp.R[p + 1] = 0; wp.attr[q] = 255; continue; }
      let r = od(z) / 2 + (od(z) < spec.raw - 0.1 ? err / 2 : 0);
      const h = holes.find((k) => z >= k.a && z <= k.b);
      const th = spec.features.find((f) => f.t === 'thread' && !f.inside && z >= f.a && z <= f.b);
      if (th) { const u = (((z / th.p + t / NT) % 1) + 1) % 1; r = th.d / 2 - 0.05 - Math.max(0, 0.6134 * th.p - Math.abs(u - 0.5) * 1.73 * th.p); }
      if (od(z) < spec.raw - 0.1) { wp.R[p] = Math.min(wp.R[p], r); wp.attr[q] = 255; wp.attr[q + 1] = 10; }
      if (h) { let k = h.d / 2 + 0.01; if (h.thread) { const u = (((z / h.thread + t / NT) % 1) + 1) % 1; k = h.d / 2 - Math.min(0.5413 * h.thread, Math.abs(u - 0.5) * 1.73 * h.thread) + 0.05; } wp.R[p + 1] = k; }
      if (z < 0.2) wp.attr[q + 1] = 10;
      const kn = spec.features.find((f) => f.t === 'knurl' && z >= f.a && z <= f.b); if (kn) wp.attr[q + 3] = 220;
    }
  }
  if (spec.center) wp.centers.right = 2;
  return wp;
}

for (const [id, spec] of Object.entries(PARTS)) {
  if (!spec) continue;
  test(`${id}: a part made after the drawing passes, also turned around`, () => {
    const wp = ideal(spec), r = inspect(wp, spec);
    const bad = r.results.filter((q) => !q.ok);
    assert.ok(r.ok, `${id}: ${bad.map((b) => `${b.f.t}@${b.f.z ?? b.f.a ?? ''}=${b.value}/${b.extra ?? ''}`).join(' ')}`);
    wp.flip(); assert.ok(inspect(wp, spec).ok, 'flipped');
  });
}
test('untouched stock and wrong sizes fail', () => {
  for (const id of ['e02', 'e06', 'e07']) assert.equal(inspect(new Workpiece(PARTS[id].stock), PARTS[id]).ok, false);
  assert.equal(inspect(ideal(PARTS.e02, 0.4), PARTS.e02).ok, false);
});

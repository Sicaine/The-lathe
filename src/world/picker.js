import { M4, V3 } from '../core/math.js';

/** Distance along the ray to an oriented box, or Infinity. */
function hitBox(ray, node, lo, hi) {
  const inv = M4.invert(node.world), o = M4.point(inv, ray.o), d = M4.dir(inv, ray.d);
  let t0 = 0, t1 = Infinity;
  for (let i = 0; i < 3; i++) {
    if (Math.abs(d[i]) < 1e-9) { if (o[i] < lo[i] || o[i] > hi[i]) return Infinity; continue; }
    let a = (lo[i] - o[i]) / d[i], b = (hi[i] - o[i]) / d[i]; if (a > b) [a, b] = [b, a];
    t0 = Math.max(t0, a); t1 = Math.min(t1, b); if (t0 > t1) return Infinity;
  }
  return t0;
}
const volume = (c) => (c.hi[0] - c.lo[0]) * (c.hi[1] - c.lo[1]) * (c.hi[2] - c.lo[2]);
/** Is the node drawn, with everything it hangs on? */
export const shown = (n) => { for (let q = n; q; q = q.parent) if (!q.visible) return false; return true; };

/** Closest control under the ray. Small parts win over the big ones behind. */
export function pick(ray, controls) {
  let best = null, score = Infinity;
  for (const c of controls) {
    const t = hitBox(ray, c.node, c.lo, c.hi); if (t === Infinity || !shown(c.node)) continue;
    const s = t + Math.cbrt(volume(c)) * 0.9;
    if (s < score) { score = s; best = c; }
  }
  return best;
}
export const centre = (c) => M4.point(c.node.world, V3.mul(V3.add(c.lo, c.hi), 0.5));
/** World point to CSS pixels, null when behind the camera. */
export function toScreen(vp, p, w, h) {
  const q = M4.project(vp, p); if (q[3] !== undefined && q[3] <= 0) return null;
  return [(q[0] * 0.5 + 0.5) * w, (0.5 - q[1] * 0.5) * h];
}

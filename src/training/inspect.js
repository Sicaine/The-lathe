import { NT } from '../sim/workpiece.js';

const THREAD_DEPTH = 0.6134;

/**
 * Check a finished workpiece against its drawing. The part may lie in the bin
 * either way round, so both orientations are tried and the better one counts.
 * Returns {ok, score, results: [{f, ok, value, text}]}.
 */
export function inspect(wp, spec) {
  const a = evaluate(wp, spec, false), b = evaluate(wp, spec, true);
  return b.score > a.score ? b : a;
}

export function evaluate(wp, spec, flipped) {
  const [z0, z1] = wp.extent(), L = z1 - z0;
  const at = (z) => (flipped ? z0 + z : z1 - z); // drawing z -> part z
  const results = spec.features.map((f) => ({ f, ...check(f) }));
  const good = results.filter((r) => r.ok).length;
  return { ok: good === results.length, score: good / results.length, results, flipped };

  function within(v, nom, tol) { return Number.isFinite(v) && v >= nom + tol[0] - 1e-4 && v <= nom + tol[1] + 1e-4; }
  function sample(a, b, n, fn) { const w = Math.min(1.5, /* clear of the largest nose radius */ (b - a) * 0.2); return Array.from({ length: n }, (_, i) => fn(at(a + w + ((b - a - 2 * w) * i) / Math.max(1, n - 1)))); }
  function check(f) {
    switch (f.t) {
      case 'len': return { value: L, ok: within(L, f.v, f.tol) };
      case 'od': {
        if (f.b > L + 0.5) return { value: NaN, ok: false };
        const s = sample(f.a, f.b, 5, (z) => wp.outer(z)), v = s.reduce((q, o) => q + o.d, 0) / s.length;
        const worst = s.reduce((q, o) => (Math.abs(o.d - f.d) > Math.abs(q - f.d) ? o.d : q), v);
        return { value: worst, ok: s.every((o) => within(o.d, f.d, f.tol) && o.round < Math.max(0.05, f.tol[1] - f.tol[0])) && sample(f.a, f.b, 3, (z) => wp.surface(z).cut).every((c) => c > 0.9) };
      }
      case 'groove': { const s = sample(f.a, f.b, 3, (z) => wp.outer(z, 0.1).d); const v = s[1]; return { value: v, ok: s.every((d) => within(d, f.d, f.tol)) }; }
      case 'bore': { const s = sample(f.a, f.b, 5, (z) => wp.inner(z).d); const v = s.reduce((q, d) => (Math.abs(d - f.d) > Math.abs(q - f.d) ? d : q), s[2]); return { value: v, ok: s.every((d) => within(d, f.d, f.tol)) }; }
      case 'step': {
        const zs = wp.steps(0.3).map((z) => (flipped ? z - z0 : z1 - z)).filter((z) => z > 0.4);
        const v = zs.reduce((q, z) => (Math.abs(z - f.z) < Math.abs(q - f.z) ? z : q), Infinity);
        return { value: v, ok: within(v, f.z, f.tol) };
      }
      case 'taper': {
        const read = (z) => wp.outer(at(z), 0.05).d, k = (f.db - f.da) / (f.b - f.a);
        const p = f.a + 4, q = f.b - 4, d1 = read(p), d2 = read(q), ang = (Math.atan((d2 - d1) / 2 / (q - p)) * 180) / Math.PI;
        return { value: ang, extra: d1 - (f.da + k * (p - f.a)), ok: within(d1, f.da + k * (p - f.a), [-0.25, 0.25]) && Math.abs(ang - f.angle) < 0.12 };
      }
      case 'cyl': { const s = sample(f.a, f.b, 9, (z) => wp.outer(z).d), v = Math.max(...s) - Math.min(...s); return { value: v, ok: v <= f.max }; }
      case 'face': {
        const z = at(0), i = wp.cell(flipped ? z + 0.05 : z - 0.05); let lo = Infinity, hi = -Infinity, raw = 0;
        for (let t = 0; t < NT; t += 4) { // real end position on several lines
          let k = Math.min(wp.n - 1, Math.max(0, i + (flipped ? -6 : 6))); const r = (j) => (j < 0 || j >= wp.n ? 0 : wp.R[(t * wp.n + j) * 2] - wp.R[(t * wp.n + j) * 2 + 1]);
          while (k > 0 && k < wp.n && r(k) < 1) k += flipped ? 1 : -1;
          lo = Math.min(lo, k); hi = Math.max(hi, k); const front = k + (flipped ? -1 : 1); // the cell that was cut away in front of the face
          if (front < 0 || front >= wp.n || wp.attr[(t * wp.n + front) * 4] < 128) raw++;
        }
        // whatever stands in front of the face is the pip of a tool that missed the centre
        const plane = flipped ? lo : hi, w = wp.wall(plane), pip = wp.outer((plane + (flipped ? -7 : 8)) * wp.dz, 0.02).d, v = Math.max((hi - lo) * wp.dz, pip > 0.3 ? pip : 0);
        return { value: v, ok: v < 0.12 && raw < 5 && w.ro > 1.5 };
      }
      case 'chamfer': {
        // average slope between a quarter and three quarters of the chamfer
        const r = (q) => wp.outer(at(f.z + f.dir * f.size * q), 0.04).d, d1 = r(0.25), d2 = r(0.75), full = wp.outer(at(f.z + f.dir * (f.size + 0.6)), 0.04).d;
        const size = f.size * (0.25 + 0) + (full - d1) / 2, slope = (d2 - d1) / f.size;
        return { value: Number.isFinite(size) ? size : 0, ok: slope > 0.6 && slope < 1.4 && Math.abs(size - f.size) < f.size * 0.45 };
      }
      case 'thread': {
        const [p, q] = flipped ? [at(f.a), at(f.b)] : [at(f.b), at(f.a)], t = wp.thread(p + 1, q - 1, f.inside ? 1 : 0), h = THREAD_DEPTH * f.p;
        if (!t) return { value: NaN, ok: false };
        const pd = f.inside ? t.major : t.minor, want = f.inside ? f.d : f.d - 2 * h;
        return { value: t.pitch, extra: pd, ok: Math.abs(t.pitch - f.p) < 0.05 && (f.inside ? within(pd, want, [-0.12, 0.45]) && t.depth > h * 0.6 : within(pd, want, [-0.45, 0.12]) && within(t.major, f.d, [-0.35, 0.05])) };
      }
      case 'knurl': { const s = sample(f.a, f.b, 5, (z) => wp.surface(z).knurl), v = Math.min(...s); return { value: v, ok: v > 0.35 }; }
      case 'ra': { const v = wp.surface(at(f.z)).ra; return { value: v, ok: v <= f.max && wp.surface(at(f.z)).cut > 0.9 }; }
      case 'runout': { const p = wp.axis(at(f.za)), q = wp.axis(at(f.zb), f.inside ? 1 : 0), v = 2 * Math.hypot(p[0] - q[0], p[1] - q[1]); return { value: v, ok: v <= f.max && (!f.inside || wp.inner(at(f.zb)).d > 1) }; }
      case 'centred': { const p = wp.axis(at(f.z)), q = wp.axis(at(L - 12)), v = 2 * Math.hypot(p[0] - q[0], p[1] - q[1]); return { value: v, ok: v <= f.max }; }
      case 'center': { const v = Math.max(wp.centers.left, wp.centers.right); return { value: v * 2, ok: v > 0.8 }; }
      default: return { value: NaN, ok: true };
    }
  }
}

/**
 * Workpieces of the course. All lengths count from the right hand face (z = 0)
 * towards the chuck, diameters in mm, tolerances as [lower, upper] deviation.
 *
 * od       turned outside diameter between a and b
 * bore     inside diameter between a and b
 * step     position of a shoulder
 * len      total length
 * thread   metric thread between a and b (inside: internal), `name` for inch sizes
 * taper    cone from diameter da at a to db at b
 * chamfer  chamfer of `size` x 45° starting at z towards larger z (dir 1) or smaller (dir -1)
 * groove   bottom diameter of a groove
 * knurl, face, ra, runout   surface and form checks
 */
const od = (a, b, d, lo = -0.1, hi = 0.1) => ({ t: 'od', a, b, d, tol: [lo, hi] });
const bore = (a, b, d, lo = -0.1, hi = 0.1) => ({ t: 'bore', a, b, d, tol: [lo, hi] });
const step = (z, tol = 0.2) => ({ t: 'step', z, tol: [-tol, tol] });
const len = (v, tol = 0.2) => ({ t: 'len', v, tol: [-tol, tol] });
const chamfer = (z, d, size, dir = 1) => ({ t: 'chamfer', z, d, size, dir });
const thread = (a, b, d, p, inside = false) => ({ t: 'thread', a, b, d, p, inside });
const inch = (a, b, name, d, n) => ({ ...thread(a, b, d, 25.4 / n), name });
const groove = (a, b, d, lo = -0.3, hi = 0.3) => ({ t: 'groove', a, b, d, tol: [lo, hi] });
const ra = (z, max) => ({ t: 'ra', z, max });
const face = () => ({ t: 'face' });
const knurl = (a, b) => ({ t: 'knurl', a, b });
const runout = (za, zb, max, inside = false) => ({ t: 'runout', za, zb, max, inside });

export const PARTS = {
  e01: { stock: { material: 's235', shape: 'round', d: 30, l: 80 }, stick: 40, L: 79, raw: 30, features: [face(), len(79, 0.6)] },
  e02: { stock: { material: 's235', shape: 'round', d: 30, l: 80 }, stick: 55, L: 79, raw: 30, features: [face(), od(1, 40, 25), step(40, 0.3)] },
  e03: { stock: { material: 's11smn30', shape: 'round', d: 25, l: 100 }, stick: 65, L: 99, raw: 25, features: [face(), od(1.2, 25, 16), od(25, 50, 22), step(25), step(50), chamfer(0, 16, 1)] },
  e04: { stock: { material: 's11smn30', shape: 'round', d: 25, l: 100 }, stick: 60, L: 99, raw: 25, features: [face(), od(2, 10, 20), step(10), knurl(12, 40), chamfer(0, 20, 1.5), chamfer(10, 24.6, 1.5)] },
  e05: { stock: { material: 'c45', shape: 'round', d: 30, l: 180 }, stick: 148, L: 179, raw: 30, center: true, features: [face(), od(2, 130, 26, -0.05, 0.05), { t: 'cyl', a: 4, b: 126, max: 0.05 }, { t: 'center' }] },
  e06: { stock: { material: 'c45', shape: 'round', d: 40, l: 90 }, stick: 50, L: 89, raw: 40, features: [face(), od(1.2, 30, 30, -0.02, 0.02), step(30), ra(15, 1.6), chamfer(0, 30, 1)] },
  e07: { stock: { material: 'cuzn39pb3', shape: 'round', d: 40, l: 70 }, stick: 45, L: 30, raw: 40, features: [len(30, 0.3), od(1, 29, 36), bore(1, 29, 20, 0, 0.033), ra(15, 3.2), runout(15, 15, 0.05, true)] },
  e08: { stock: { material: 'c45', shape: 'square', d: 40, l: 60 }, stick: 30, L: 59, raw: 40, square: true, features: [face(), od(1.2, 20, 28), step(20), { t: 'centred', z: 10, max: 0.15 }] },
  e09: { stock: { material: 's11smn30', shape: 'round', d: 25, l: 100 }, stick: 60, L: 99, raw: 25, features: [face(), thread(1, 22, 20, 1.5), groove(22, 25, 17.5), step(25), chamfer(0, 20, 1.5)] },
  e10: { stock: { material: 'cuzn39pb3', shape: 'round', d: 40, l: 70 }, stick: 45, L: 25, raw: 40, features: [len(25, 0.3), od(1, 24, 36), thread(2, 23, 20, 1.5, true)] },
  e11: { stock: { material: 'c45', shape: 'round', d: 40, l: 90 }, stick: 50, L: 89, raw: 40, features: [face(), { t: 'taper', a: 0, b: 30, da: 27, db: 30, tol: [-0.1, 0.1], angle: 2.862 }, step(30, 0.3)] },
  e12: { stock: { material: 'alu6082', shape: 'round', d: 60, l: 70 }, stick: 50, L: 30, raw: 60, features: [len(30, 0.3), od(1, 10, 56), groove(11, 19, 40, -0.2, 0.2), od(20, 29, 56), bore(1, 29, 16, -0.05, 0.1), runout(5, 5, 0.06, true)] },
  e13: { stock: { material: 'c45', shape: 'round', d: 80, l: 90 }, stick: 52, L: 32, raw: 80, features: [len(32, 0.3), od(1.2, 20, 40), step(20), od(21, 31, 76), bore(1, 31, 20, 0, 0.1), chamfer(0, 40, 1)] },
  e14: { stock: { material: 'cuzn39pb3', shape: 'hex', d: 32, l: 70 }, stick: 50, L: 40, raw: 32, hex: true, features: [len(40, 0.4), thread(1.5, 12, 20, 1.5), groove(12, 15, 17.5), step(15), bore(18, 22, 12, -0.1, 0.25), thread(27, 38, 20, 1.5, true)] },
  e15: { stock: { material: 'c45', shape: 'round', d: 30, l: 180 }, stick: 160, L: 179, raw: 30, center: true, features: [face(), od(2, 40, 20, -0.05, 0.05), od(41, 145, 24, -0.05, 0.05), step(40), { t: 'cyl', a: 43, b: 142, max: 0.04 }, ra(90, 3.2)] },
  e16: { stock: { material: 'c45', shape: 'round', d: 80, l: 90 }, stick: 55, L: 89, raw: 80, features: [face(), od(1.5, 22, 50), od(22, 45, 70), step(22), step(45), chamfer(0, 50, 1.5)] },
  e17: null,
  e18: { stock: { material: 's11smn30', shape: 'round', d: 25, l: 100 }, stick: 60, L: 25, raw: 25, count: 5, features: [len(25, 0.25), od(1.2, 15, 20, -0.05, 0.05), step(15), chamfer(0, 20, 1)] },
  e19: { stock: { material: '42crmo4', shape: 'round', d: 50, l: 100 }, stick: 60, L: 99, raw: 50, features: [face(), od(1.5, 15, 25, -0.05, 0), groove(15, 18, 23), od(18, 35, 35, -0.05, 0.05), od(35, 50, 46), step(18), step(35), step(50), chamfer(0, 25, 1), ra(27, 1.6)] },
  e20a: { stock: { material: '42crmo4', shape: 'round', d: 50, l: 100 }, stick: 60, L: 99, raw: 50, features: [face(), thread(1.5, 12, 20, 1.5), groove(12, 15, 17.5), od(15, 45, 24.98, -0.02, 0.01), step(45), chamfer(0, 20, 1.5)] },
  e20b: { stock: { material: 'cuzn39pb3', shape: 'round', d: 40, l: 70 }, stick: 45, L: 28, raw: 40, features: [len(28, 0.2), od(1, 27, 36), bore(1, 27, 25, 0.01, 0.05), runout(14, 14, 0.05, true)] },
  e20c: { stock: { material: 'cuzn39pb3', shape: 'hex', d: 32, l: 70 }, stick: 40, L: 16, raw: 32, hex: true, features: [len(16, 0.3), thread(2, 14, 20, 1.5, true)] },
  e21: { stock: { material: 's11smn30', shape: 'round', d: 25, l: 100 }, stick: 60, L: 99, raw: 25, features: [face(), inch(1, 22, '3/4″-16 UNF', 19.05, 16), groove(22, 25, 16.6), step(25), chamfer(0, 19.05, 1.5)] },
};
for (const [id, p] of Object.entries(PARTS)) if (p) p.id = id;

/** Outside surfaces as [from, to, diameter, diameter], joined at the shoulders. */
function surfaces(part) {
  const seg = [], grooves = new Set();
  for (const f of part.features) {
    if (f.t === 'od' || f.t === 'groove') seg.push([f.a, f.b, f.d, f.d]);
    if (f.t === 'groove') grooves.add(seg.at(-1));
    if (f.t === 'thread' && !f.inside) seg.push([f.a, f.b, f.d, f.d]);
    if (f.t === 'taper') seg.push([f.a, f.b, f.da, f.db]);
    if (f.t === 'knurl') seg.push([f.a - 2, f.b, part.raw, part.raw]);
  }
  seg.sort((a, b) => a[0] - b[0]);
  // measuring ranges start a bit inside; close the small gaps at shoulders
  const steps = part.features.filter((f) => f.t === 'step').map((f) => f.z).concat(0, part.L);
  const snap = (z) => steps.find((s) => Math.abs(s - z) <= 2.1) ?? z;
  for (const s of seg) { s[0] = snap(s[0]); s[1] = snap(s[1]); }
  for (let i = 1; i < seg.length; i++) if (Math.abs(seg[i][0] - seg[i - 1][1]) < 2.2) { const z = steps.includes(seg[i][0]) || grooves.has(seg[i]) ? seg[i][0] : seg[i - 1][1]; seg[i][0] = z; seg[i - 1][1] = z; }
  return seg;
}
/** Target outside contour as [z, diameter] pairs, for drawings and overlays. */
export function outline(part) {
  const seg = surfaces(part), pts = [[0, 0]]; let z = 0;
  for (const [a, b, d0, d1] of seg) {
    if (a > z + 0.01) pts.push([z, part.raw], [a, part.raw]);
    pts.push([a, d0], [b, d1]); z = b;
  }
  if (z < part.L - 0.01) pts.push([z, part.raw], [part.L, part.raw]);
  pts.push([part.L, 0]);
  for (const c of part.features) if (c.t === 'chamfer') {
    const i = pts.findIndex((p) => Math.abs(p[0] - c.z) < 0.02 && Math.abs(p[1] - c.d) < 1.1);
    if (i > 0) pts.splice(i, 1, [c.z, pts[i][1] - 2 * c.size], [c.z + c.size * c.dir, pts[i][1]]);
  }
  return pts;
}
/** Holes from end to end. The checked ranges start inside, the hole itself has no gaps. */
export function boreOutline(part) {
  const holes = part.features.filter((f) => f.t === 'bore' || (f.t === 'thread' && f.inside)).map((f) => ({ a: f.a, b: f.b, d: f.d, thread: f.t === 'thread' ? f.p : 0 })).sort((x, y) => x.a - y.a);
  holes.forEach((q, i) => { q.b = holes[i + 1]?.a ?? part.L; q.a = holes[i - 1]?.b ?? 0; });
  return holes;
}
/** Every position along the part that needs a length dimension, without the ends. */
export function shoulders(part) {
  const z = [...surfaces(part), ...boreOutline(part).map((q) => [q.a, q.b])].flatMap((q) => [q[0], q[1]]);
  return [...new Set(z)].filter((q) => q > 0 && q < part.L).sort((a, b) => a - b);
}

/**
 * Change gears and belts at the left end of the headstock. Pure numbers.
 *
 * A gear train is a list of teeth from the spindle side to the feed gearbox:
 *
 *   [a, b, c, d]      a drives b, c sits on the same stud as b and drives d
 *   [a, i, b, c, d]   the same with an idler i between a and b
 *
 * With c equal to b there is only one wheel on the stud. `null` stands for the
 * drive the machine leaves the factory with when that is not a plain gear train
 * (toothed belt of the Emcomat, feed mechanism of the Compact 5).
 *
 * Positions count from the spindle axis, seen from the left end of the machine:
 * u to the operator, v up.
 */
const four = (t) => (t.length === 5 ? [t[0], t[2], t[3], t[4]] : t);
/** Turns of the last wheel for one turn of the first. */
export const ratio = (t) => { const [a, b, c, d] = four(t); return (a * c) / (b * d); };
export const sameTrain = (p, q) => String(p) === String(q);
/** Play between the teeth in mm that runs well. */
export const PLAY = [0.02, 0.1];
export const goodPlay = (v) => v >= PLAY[0] - 1e-9 && v <= PLAY[1] + 1e-9;

/** Are these wheels on the shelf? b and c may be one and the same wheel. */
export function inStock(drive, t) {
  const n = t.length, one = t[n - 2] === t[n - 3], left = [...drive.wheels];
  return t.every((z, i) => { if (one && i === n - 2) return true; const k = left.indexOf(z); if (k < 0) return false; left.splice(k, 1); return true; });
}

const dist = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]);
/** Point at distance r from p and s from q, on the side given by `side`. */
function meet(p, r, q, s, side) {
  const L = dist(p, q); if (L > r + s || L < Math.abs(r - s) || L < 1e-9) return null;
  const x = (L * L + r * r - s * s) / (2 * L), y = Math.sqrt(Math.max(0, r * r - x * x)) * side, e = [(q[0] - p[0]) / L, (q[1] - p[1]) / L];
  return [p[0] + e[0] * x - e[1] * y, p[1] + e[1] * x + e[0] * y];
}

/**
 * Where the wheels sit when all teeth mesh: one {z, u, v, plane} per wheel, or
 * null when the train cannot be mounted. The first and the last shaft are fixed,
 * the studs move on the quadrant.
 */
export function layout(drive, t) {
  const { A, D, module: m, shaft, box } = drive, h = m / 2, n = t.length, one = t[n - 2] === t[n - 3];
  const [a, b, c, d] = four(t), idler = n === 5 ? t[1] : 0;
  const w = (z, p, plane) => ({ z, u: p[0], v: p[1], plane }), tip = (q) => (q.z + 2) * h;
  const check = (list) => {
    for (const q of list) if (q.u - tip(q) < box[0] || q.u + tip(q) > box[1] || q.v - tip(q) < box[2] || q.v + tip(q) > box[3]) return null;
    for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
      const p = list[i], q = list[j], L = Math.hypot(p.u - q.u, p.v - q.v); if (L < 1e-6) continue;
      const mesh = p.plane === q.plane && Math.abs(L - (p.z + q.z) * h) < 1e-6;
      // side by side the wheels need air; the shaft of an outer wheel passes the inner ones
      if (!mesh && L < tip(p.plane ? q : p) + (p.plane === q.plane ? tip(p.plane ? p : q) : shaft)) return null;
    }
    return list;
  };
  const last = one ? 0 : 1;
  if (!idler) {
    const B = meet(A, (a + b) * h, D, (c + d) * h, drive.side); if (!B) return null;
    return check([w(a, A, 0), w(b, B, 0), ...(one ? [] : [w(c, B, 1)]), w(d, D, last)]);
  }
  // two studs: swing the lower one until the upper one can reach both sides
  for (let k = 0; k <= 80; k++) {
    const an = Math.PI / 2 + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.02, r = (c + d) * h, C = [D[0] + Math.cos(an) * r, D[1] + Math.sin(an) * r];
    const I = meet(A, (a + idler) * h, C, (idler + b) * h, drive.side); if (!I) continue;
    const list = check([w(a, A, 0), w(idler, I, 0), w(b, C, 0), ...(one ? [] : [w(c, C, 1)]), w(d, D, last)]); if (list) return list;
  }
  return null;
}
export const mountable = (drive, t) => inStock(drive, t) && !!layout(drive, t);

/** Lever positions written as on the plate, such as "CFK", as {selector: index}. */
export function levers(spec, code) {
  const sel = {};
  for (const ch of code) { const s = spec.selectors.find((q) => q.group === 'feed' && !(q.id in sel) && q.positions.includes(ch)); if (s) sel[s.id] = s.positions.indexOf(ch); }
  return sel;
}
/** Pitch of a chart row in mm. */
export const rowPitch = (row) => (row.inch ? 25.4 / row.p : row.p);

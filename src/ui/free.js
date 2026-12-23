import { centre } from '../world/picker.js';

/**
 * Room for the ring with its label around the marked point, in CSS pixels:
 * left and right, above, below.
 */
export const RING = [84, 44, 68];

/** Is there room at a point? `blocks` are the panels as [x0, y0, x1, y1]. */
export function isFree([x, y], w, h, blocks, [side, up, down] = RING) {
  const a = [x - side, y - up, x + side, y + down];
  return a[0] >= 0 && a[1] >= 0 && a[2] <= w && a[3] <= h && !blocks.some((b) => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1]);
}
/** Free point closest to `p`, the middle of the picture when there is none. */
export function freeSpot(p, w, h, blocks) {
  if (isFree(p, w, h, blocks)) return p;
  let best = [w / 2, h / 2], d = Infinity;
  for (let x = RING[0]; x <= w - RING[0]; x += 12) for (let y = RING[1]; y <= h - RING[2]; y += 12) {
    const e = Math.hypot(x - p[0], y - p[1]); if (e < d && isFree([x, y], w, h, blocks)) { d = e; best = [x, y]; }
  }
  return best;
}
/**
 * The control of a list that is closest to a free part of the picture: how far
 * it is `off`, and where it should go, `to`, in parts of the picture.
 */
export function closest(cam, list, w, h, blocks) {
  let best = null;
  for (const c of list) {
    const q = cam.spot(centre(c), w / h); if (!q) continue;
    const p = [q[0] * w, q[1] * h], to = freeSpot(p, w, h, blocks), off = Math.hypot(to[0] - p[0], to[1] - p[1]);
    if (best && off >= best.off) continue;
    const [x, y] = off ? freeSpot([(to[0] + w / 2) / 2, (to[1] + h / 2) / 2], w, h, blocks) : to; // well inside, not just at the edge
    best = { c, off, to: [x / w, y / h] };
  }
  return best;
}

import { clamp } from '../core/events.js';
import { PLACES } from './workshop.js';

/** Closer camera places for a bench lathe: [eye, target]. */
const SMALL = {
  machine: (H) => [[330, H + 400, 1080], [130, H - 60, 0]],
  work: (H, end) => [[end + 78, H + 185, 175], [Math.max(76, end - 14), H - 4, 5]],
  head: (H) => [[-150, H + 90, 520], [-90, H - 20, 40]],
  drive: (H) => [[-690, H + 85, 90], [-140, H + 6, -70]],
  apron: (H, end, L) => [[L.car + 50, H + 130, 560], [L.car + 10, H - 35, 60]],
  tail: (H, end, L) => [[(end + L.tail.z) / 2 + 170, H + 200, 540], [(end + L.tail.z) / 2 + 55, H - 15, 0]],
};
/** Station from which a control is seen best. Anything else sits at the headstock. */
const HOME = {
  lever: 'machine', chuck: 'work', toolpost: 'work', compAngle: 'apron', z: 'apron', x: 'apron', comp: 'apron', feed: 'apron', halfNut: 'apron',
  tailMove: 'tail', quill: 'tail', tailLock: 'tail', tailTool: 'tail', cover: 'drive', rack: 'rack', cabinet: 'cabinet', bench: 'bench', bin: 'bin',
};
export const homeOf = (id) => HOME[id] ?? 'head';

/** Drill or centre against the work: look at the point where they meet. */
function meeting(H, end, L) {
  const s = L.spec.centerHeight < 100 ? 0.55 : 1, m = end + clamp(L.tailTip - end, 0, 160 * s) / 2;
  return [[m + 70 * s, H + 330 * s, 330 * s], [m + 10 * s, H - 6, 0]];
}

/** Camera place of a station as [eye, target], null for an unknown name. */
export function stationView(name, L) {
  const H = L.spec.axisHeight, w = L.wp, end = w ? w.z0 + w.part.extent()[1] : 170;
  if (name === 'tail' && w && L.tail.tool) return meeting(H, end, L);
  if (L.spec.centerHeight < 100 && SMALL[name]) return SMALL[name](H, end, L);
  return {
    machine: [[620, H + 760, 2350], [300, H - 110, 0]],
    work: [[end + 125, H + 300, 275], [Math.max(120, end - 20), H - 4, 8]],
    head: [[-150, H + 130, 1500], [-150, H - 90, 100]],
    drive: [[-1500, H + 130, 380], [-380, H - 100, 0]],
    apron: [[L.car + 80, H + 200, 1150], [L.car + 20, H - 120, 180]],
    tail: [[(w ? end + L.tail.z : L.tail.z * 2) / 2 + 260, H + 330, 900], [(w ? end + L.tail.z + 60 : L.tail.z * 2) / 2, H - 20, 0]],
    above: [[end - 10, H + 760, 90], [end - 10, H, 10]],
    rack: [[PLACES.rack[0] + 250, 1450, 1100], [PLACES.rack[0], 1000, PLACES.rack[2]]],
    cabinet: [[PLACES.cabinet[0] - 200, 1750, 700], [PLACES.cabinet[0], 1250, PLACES.cabinet[2]]],
    bench: [[PLACES.bench[0] - 620, 1500, PLACES.bench[2] - 60], [PLACES.bench[0] - 30, 975, PLACES.bench[2] - 90]],
    bin: [[PLACES.bench[0] - 950, 1620, PLACES.bench[2] + 860], [PLACES.bench[0], 930, PLACES.bench[2] + 860]],
  }[name] ?? null;
}

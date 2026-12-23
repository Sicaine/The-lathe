/**
 * Cutting materials ("grades"). They decide how hard, how tough and how heat
 * resistant an edge is, independent of the tool shape.
 */
export const GRADES = {
  hss: { name: 'HSS-Co', hv: 900, hrc: 66, tough: 1.0, maxTemp: 600, taylor: 0.125, sharp: 1.0, color: [0.62, 0.62, 0.64], rough: 0.28 },
  p25: { name: 'HM P25 (TiCN)', hv: 1550, hrc: 92, tough: 0.62, maxTemp: 1000, taylor: 0.25, sharp: 0.55, color: [0.72, 0.56, 0.2], rough: 0.32 },
  k10: { name: 'HM K10', hv: 1750, hrc: 93, tough: 0.45, maxTemp: 900, taylor: 0.22, sharp: 0.9, color: [0.4, 0.4, 0.42], rough: 0.3 },
  cermet: { name: 'Cermet', hv: 1650, hrc: 92.5, tough: 0.28, maxTemp: 1100, taylor: 0.3, sharp: 0.75, color: [0.52, 0.5, 0.47], rough: 0.25 },
};

/**
 * Tool shapes. The tip is described in the turning plane: `left` / `right` are
 * the flank angles against the axis (90 = square shoulder), `nose` the corner
 * radii that can be chosen, `width` a flat front (grooving, parting).
 *
 * kind  ext = outside, int = inside, tail = held in the tailstock
 */
export const TOOL_TYPES = {
  rough: { kind: 'ext', op: 'turn', left: 90, right: 7, edge: 11, nose: [0.4, 0.8, 1.2], rake: [-6, 0, 6], grades: ['p25', 'k10', 'cermet', 'hss'], strength: 1.0, look: 'cnmg' },
  finish: { kind: 'ext', op: 'turn', left: 90, right: 30, edge: 8, nose: [0.2, 0.4, 0.8], rake: [0, 7, 14], grades: ['p25', 'k10', 'cermet', 'hss'], strength: 0.55, look: 'dcmt' },
  hssRight: { kind: 'ext', op: 'turn', left: 90, right: 15, edge: 9, nose: [0.4, 0.8], rake: [8, 14, 20], grades: ['hss'], strength: 0.9, look: 'hss' },
  chamfer: { kind: 'ext', op: 'chamfer', left: 45, right: 45, edge: 9, nose: [0.4], rake: [0, 6], grades: ['p25', 'k10', 'hss'], strength: 0.9, look: 'square' },
  profile: { kind: 'ext', op: 'turn', left: 72.5, right: 72.5, edge: 8, nose: [0.4, 0.8], rake: [0, 7], grades: ['p25', 'k10', 'hss'], strength: 0.4, look: 'vcmt' },
  groove: { kind: 'ext', op: 'groove', left: 90, right: 90, width: [2, 3, 4], nose: [0.1], maxDepth: 12, rake: [0, 6], grades: ['p25', 'k10', 'hss'], strength: 0.45, look: 'groove' },
  part: { kind: 'ext', op: 'part', left: 90, right: 90, width: [2, 3], nose: [0.1], maxDepth: 34, rake: [0, 6], grades: ['p25', 'hss'], strength: 0.32, look: 'part' },
  thread: { kind: 'ext', op: 'thread', left: 60, right: 60, edge: 3, nose: [0.12], rake: [0], grades: ['p25', 'k10', 'hss'], strength: 0.4, look: 'thread' },
  knurl: { kind: 'ext', op: 'knurl', left: 90, right: 90, width: [10], nose: [0.2], rake: [0], grades: ['hss'], strength: 3, look: 'knurl' },
  bore: { kind: 'int', op: 'bore', left: 90, right: 7, edge: 6, nose: [0.2, 0.4, 0.8], bar: [8, 12, 16], reach: 90, rake: [0, 7], grades: ['p25', 'k10', 'cermet', 'hss'], strength: 0.4, look: 'bore' },
  threadInt: { kind: 'int', op: 'thread', left: 60, right: 60, edge: 3, nose: [0.12], bar: [10, 14], reach: 70, rake: [0], grades: ['p25', 'k10', 'hss'], strength: 0.35, look: 'threadInt' },

  liveCenter: { kind: 'tail', op: 'center', reach: 95, grades: ['hss'] },
  centerDrill: { kind: 'tail', op: 'centerDrill', d: [2.5, 3.15, 4], reach: 105, grades: ['hss'] },
  drill: { kind: 'tail', op: 'drill', d: [5, 6.8, 8, 10, 11.8, 12, 14, 15.8, 16, 17.5, 18, 18.5, 19.8, 20, 24, 28, 30], reach: 190, grades: ['hss', 'k10'] },
  reamer: { kind: 'tail', op: 'ream', d: [10, 12, 16, 20], reach: 180, grades: ['hss'] },
};

const first = (v) => (Array.isArray(v) ? v[0] : v);
let serial = 1;

/** Create a concrete tool from a type and optional variations. */
export function makeTool(type, opts = {}) {
  const t = TOOL_TYPES[type];
  if (!t) throw new Error(`unknown tool type ${type}`);
  const tool = {
    id: opts.id ?? `T${serial++}`,
    type, kind: t.kind, op: t.op,
    grade: opts.grade ?? t.grades[0],
    nose: opts.nose ?? t.nose?.[Math.min(1, t.nose.length - 1)] ?? 0,
    rake: opts.rake ?? t.rake?.[Math.min(1, t.rake.length - 1)] ?? 0,
    width: opts.width ?? first(t.width) ?? 0,
    bar: opts.bar ?? (t.bar ? t.bar[1] : 0),
    d: opts.d ?? first(t.d) ?? 0,
    left: t.left ?? 90, right: t.right ?? 90, edge: t.edge ?? 0,
    maxDepth: t.maxDepth ?? 0, reach: t.reach ?? 0, strength: t.strength ?? 1,
    wear: 0, broken: false, temp: 20,
    height: opts.height ?? 0, // tip above (+) or below (-) centre, mm
    dro: null, // stored tool offset of the digital readout
  };
  return tool;
}

/** Offset of the tip relative to the tool post reference (z, x) in mm. */
export function tipOffset(tool) {
  if (tool.kind === 'int') return [-tool.reach, -2];
  switch (tool.op) {
    case 'groove': case 'part': return [-3, 4];
    case 'thread': return [2, 1];
    case 'chamfer': return [3, -2];
    case 'knurl': return [-2, -4];
    default: return tool.type === 'finish' ? [0.8, 1.5] : tool.type === 'profile' ? [5, 3] : [0, 0];
  }
}

/**
 * Radial clearance profile of the tip sampled with the workpiece cell size.
 * Entry k holds how far the edge stands back from the tip at axial distance
 * (kmin + k) * dz. Everything outside of the table does not touch.
 */
export function tipProfile(tool, dz) {
  const key = `${dz}|${tool.nose}|${tool.width}|${tool.type}`;
  if (tool._profile?.key === key) return tool._profile;
  const rad = Math.PI / 180;
  const r = Math.max(tool.nose, 0.01);
  const out = [];
  let kmin = 0;
  if (tool.width) {
    const n = Math.round(tool.width / dz);
    for (let k = 0; k <= n; k++) {
      const e = Math.min(k, n - k) * dz;
      out.push(e < r ? r - Math.sqrt(Math.max(0, r * r - (r - e) ** 2)) : 0);
    }
  } else {
    const flank = (s, ang) => {
      // distance s >= 0 from the lowest point of the nose, along one flank
      if (ang >= 89) return s <= r ? r - Math.sqrt(Math.max(0, r * r - s * s)) : Infinity;
      const a = ang * rad;
      const sT = r * Math.sin(a);
      if (s <= sT) return r - Math.sqrt(r * r - s * s);
      return r - r * Math.cos(a) + (s - sT) * Math.tan(a);
    };
    // Reference (dz = 0) is the leftmost point for square tools, else the tip.
    const c = tool.left >= 89 ? r : 0;
    const reachL = tool.left >= 89 ? 0 : tool.edge * Math.cos(tool.left * rad);
    const reachR = c + tool.edge * Math.cos(tool.right * rad);
    kmin = -Math.ceil(reachL / dz);
    const kmax = Math.ceil(reachR / dz);
    for (let k = kmin; k <= kmax; k++) {
      const s = k * dz - c;
      out.push(s < 0 ? flank(-s, tool.left) : flank(s, tool.right));
    }
  }
  tool._profile = { key, kmin, h: Float32Array.from(out), low: out.indexOf(Math.min(...out)) };
  return tool._profile;
}

/** Tools that hang ready to use in the cabinet. */
export const DEFAULT_TOOLS = () => [
  makeTool('rough', { id: 'T1', height: 0.35 }),
  makeTool('finish', { id: 'T2', height: -0.25 }),
  makeTool('hssRight', { id: 'T3', height: 0.4 }),
  makeTool('chamfer', { id: 'T4', height: 0.15 }),
  makeTool('groove', { id: 'T5', width: 3, height: -0.15 }),
  makeTool('part', { id: 'T6', width: 3, height: 0.2 }),
  makeTool('thread', { id: 'T7', height: -0.2 }),
  makeTool('knurl', { id: 'T8', height: 0 }),
  makeTool('bore', { id: 'T9', bar: 12, nose: 0.4, height: 0.2 }),
  makeTool('threadInt', { id: 'T10', bar: 10, height: 0.1 }),
];

/**
 * Recommended starting values for a tool in a material. A bench lathe has no
 * power for the usual roughing cut, so it gets less speed, feed and depth.
 * Threads are limited by the hand that has to stop in the undercut, not by the
 * edge: `n` is their speed, the feed is the pitch.
 */
export function recommend(tool, mat, finishing = false, spec = null) {
  const r = book(tool, mat, finishing);
  if (tool.op === 'thread') return { ...r, n: spec?.fixedNut ? 200 : 150, ap: finishing ? 0.05 : 0.15 };
  if (!spec || spec.power[0] > 1) return r;
  const soft = mat.kc11 < 1200, turn = tool.op === 'turn' || tool.op === 'bore' || tool.op === 'chamfer';
  return { vc: Math.min(r.vc, turn ? (finishing ? 120 : soft ? 90 : 40) : soft ? 40 : 25), feed: turn ? 0.07 : r.feed, ap: Math.min(r.ap, finishing ? 0.15 : soft ? 0.8 : 0.5) };
}
function book(tool, mat, finishing) {
  const [lo, hi] = mat.vc[tool.grade];
  const f = { turn: 1, chamfer: 0.7, groove: 0.55, part: 0.5, thread: 0.45, bore: 0.75, knurl: 0.45, drill: 0.75, centerDrill: 0.6, ream: 0.35, center: 0 }[tool.op] ?? 1;
  const vc = (lo + (hi - lo) * (finishing ? 0.8 : 0.45)) * f;
  let feed = finishing ? Math.min(0.12, tool.nose * 0.25) : Math.min(0.3, tool.nose * 0.32);
  if (tool.op === 'groove' || tool.op === 'part') feed = 0.05;
  if (tool.op === 'knurl') feed = 0.2;
  if (tool.op === 'drill') feed = Math.min(0.3, tool.d * 0.013);
  if (tool.op === 'centerDrill') feed = 0.04;
  if (tool.op === 'ream') feed = 0.3;
  return { vc, feed, ap: finishing ? 0.25 : tool.grade === 'hss' ? 1 : 1.5 };
}
export const rpmFor = (vc, d) => (1000 * vc) / (Math.PI * Math.max(d, 0.5));
/** Speed for a recommendation at diameter d. */
export const rpmOf = (rec, d) => Math.min(rec.n ?? Infinity, rpmFor(rec.vc, d));
/** Recommended feed, kept below the fastest feed speed of the machine. */
export const feedFor = (rec, spec, n) => Math.min(rec.feed, (spec.feedMax?.z ?? Infinity) / Math.max(1, n));

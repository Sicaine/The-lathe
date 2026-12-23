import { boreOutline, outline, shoulders } from '../training/parts.js';
import { num, t } from '../i18n/index.js';
import { NT } from '../sim/workpiece.js';
import { tolText } from './texts.js';

/** Live section through the real workpiece with the target contour on top. */
export function drawSection(cv, wp, { spec, cursor, inside, from = 'right', zoom } = {}) {
  const dpr = Math.min(2, devicePixelRatio || 1), W = cv.clientWidth || 320, H = cv.clientHeight || 170;
  if (cv.width !== Math.round(W * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
  const g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H);
  const [z0, z1] = wp.extent(), L = Math.max(5, z1 - z0), R = Math.max(wp.stock.d * 0.72, 6);
  const s = zoom ?? Math.min((W - 28) / L, (H - 26) / (2 * R)), ox = (W - L * s) / 2, cy = H / 2;
  const X = (z) => ox + (z - z0) * s;
  const steps = Math.min(700, Math.round(L * s * 1.5)), top = [], bot = [], it = [], ib = [];
  for (let i = 0; i <= steps; i++) {
    const c = Math.min(wp.n - 1, Math.max(0, wp.cell(z0 + (L * i) / steps - (i === steps ? wp.dz : 0)))), a = c * 2, b = ((NT / 2) * wp.n + c) * 2, x = ox + (i / steps) * L * s;
    top.push([x, cy - wp.R[a] * s]); bot.push([x, cy + wp.R[b] * s]); it.push([x, cy - wp.R[a + 1] * s]); ib.push([x, cy + wp.R[b + 1] * s]);
  }
  const hatch = document.createElement('canvas'); hatch.width = hatch.height = 7 * dpr; const q = hatch.getContext('2d'); q.scale(dpr, dpr); q.strokeStyle = '#8b949b'; q.lineWidth = 0.8; q.beginPath(); q.moveTo(-1, 8); q.lineTo(8, -1); q.stroke();
  const pat = g.createPattern(hatch, 'repeat'); pat.setTransform(new DOMMatrix().scale(1 / dpr));
  for (const [o, i] of [[top, it], [bot, ib]]) {
    g.beginPath(); o.forEach((p, k) => (k ? g.lineTo(...p) : g.moveTo(...p))); [...i].reverse().forEach((p) => g.lineTo(...p)); g.closePath();
    g.fillStyle = '#e6e8e9'; g.fill(); g.fillStyle = pat; g.fill(); g.strokeStyle = '#1a1d21'; g.lineWidth = 1.4; g.stroke();
  }
  g.setLineDash([9, 3, 2, 3]); g.strokeStyle = '#7b858d'; g.lineWidth = 0.8; g.beginPath(); g.moveTo(ox - 10, cy); g.lineTo(ox + L * s + 10, cy); g.stroke(); g.setLineDash([]);
  if (spec) {
    g.strokeStyle = '#0b57c2'; g.lineWidth = 1.3; g.setLineDash([5, 3]);
    const zx = (z) => X(from === 'right' ? z1 - z : z0 + z);
    for (const sgn of [-1, 1]) { g.beginPath(); outline(spec).forEach(([z, d], k) => (k ? g.lineTo(zx(z), cy + sgn * (d / 2) * s) : g.moveTo(zx(z), cy + sgn * (d / 2) * s))); g.stroke(); for (const b of boreOutline(spec)) { g.beginPath(); g.moveTo(zx(b.a), cy + sgn * (b.d / 2) * s); g.lineTo(zx(b.b), cy + sgn * (b.d / 2) * s); g.stroke(); } }
    g.setLineDash([]);
  }
  if (cursor !== undefined && cursor !== null) {
    const x = X(z1 - cursor), o = wp.outer(z1 - cursor, 0.05), i = wp.inner(z1 - cursor), r = (inside ? i.d : o.d) / 2;
    g.strokeStyle = '#d0460b'; g.fillStyle = '#d0460b'; g.lineWidth = 1.6; g.beginPath(); g.moveTo(x, cy - r * s); g.lineTo(x, cy + r * s); g.stroke();
    for (const e of [-1, 1]) { g.beginPath(); g.moveTo(x, cy + e * r * s); g.lineTo(x - 3.5, cy + e * (r * s - 7)); g.lineTo(x + 3.5, cy + e * (r * s - 7)); g.fill(); }
  }
  return { zAt: (px) => Math.min(L, Math.max(0, z1 - (z0 + (px - ox) / s))) };
}

/** Medium general tolerance of ISO 2768 for a length or diameter. */
const general = (v) => (v <= 6 ? 0.1 : v <= 30 ? 0.2 : v <= 120 ? 0.3 : 0.5);
/** Tolerance to write behind a dimension: none if the general one says the same. */
const tolOf = (f, v) => (!f?.tol || (f.tol[1] === general(v) && f.tol[0] === -f.tol[1]) ? '' : ` ${tolText(f)}`);
const size = (v) => num(v, v % 1 ? (Math.round(v * 100) % 10 ? 2 : 1) : 0);

/**
 * Workshop drawing of a course part as SVG with dimensions and tolerances. Solid
 * parts are shown from outside, parts with a hole with the lower half in section.
 */
export function drawing(spec, { width = 340 } = {}) {
  const L = spec.L, R = Math.max(...outline(spec).map((p) => p[1])) / 2, W = 360, pad = 34;
  const s = Math.min((W - pad * 2) / L, 84 / R), lx = (W - L * s) / 2, right = lx + L * s, F = spec.features, holes = boreOutline(spec);
  const total = F.find((f) => f.t === 'len'), lens = shoulders(spec).map((z) => [z, size(z) + tolOf(F.find((f) => f.t === 'step' && f.z === z), z)]);
  lens.push([L, total ? size(L) + tolOf(total, L) : `(${size(L)})`]);
  // what has no place at a line of the drawing is written below it
  const ra = F.find((f) => f.t === 'ra'), notes = [`ISO 2768-m · ${t('draw.turned', { ra: num(ra && holes.length ? ra.max : 6.3, 1) })}`];
  for (const f of F) if (['cyl', 'runout', 'centred', 'center'].includes(f.t)) notes.push(t(`feat.${f.t}`, { max: num(f.max ?? 0, 2) }));
  const cy = 34 + R * s + 8, bottom = cy + R * s, under = bottom + 22 + lens.length * 17, H = under + notes.length * 15, X = (z) => right - z * s;
  const pts = outline(spec), up = pts.map(([z, d]) => `${X(z).toFixed(1)},${(cy - (d / 2) * s).toFixed(1)}`), dn = [...pts].reverse().map(([z, d]) => `${X(z).toFixed(1)},${(cy + (d / 2) * s).toFixed(1)}`);
  const out = [`<polygon points="${[...up, ...dn].join(' ')}" fill="#fff" stroke="#15181b" stroke-width="1.7" stroke-linejoin="round"/>`];
  for (let i = 1; i < pts.length - 1; i++) out.push(`<path d="M${X(pts[i][0])} ${cy - (pts[i][1] / 2) * s}V${holes.length ? cy : cy + (pts[i][1] / 2) * s}" stroke="#15181b" stroke-width="1.1"/>`);
  // hatch the lower half, clear the holes
  const id = `h${spec.id}`;
  const hollow = holes.map((b) => { const y = cy + (b.d / 2) * s, x0 = X(b.b), x1 = X(b.a); return `<rect x="${x0}" y="${cy}" width="${x1 - x0}" height="${y - cy}" fill="#fff"/><path d="M${x0} ${cy}V${y}H${x1}V${cy}" fill="none" stroke="#15181b" stroke-width="1.5"/>`; }).join('');
  const low = [`${X(0)},${cy}`, ...pts.map(([z, d]) => `${X(z)},${cy + (d / 2) * s}`), `${X(L)},${cy}`].join(' ');
  const body = holes.length ? `<polygon points="${low}" fill="url(#${id})" stroke="#15181b" stroke-width="1.7"/>${hollow}` : '';
  const dim = [];
  let k = 0;
  for (const f of F) {
    let txt, z, r, below = false;
    if (f.t === 'od') { txt = `Ø${size(f.d)}${tolOf(f, f.d)}${ra && !holes.length && ra.z > f.a && ra.z < f.b ? ` · Ra ${num(ra.max, 1)}` : ''}`; z = (f.a + f.b) / 2; r = f.d / 2; }
    else if (f.t === 'groove') { txt = `Ø${size(f.d)}${tolOf(f, f.d)}`; z = (f.a + f.b) / 2; r = f.d / 2; }
    else if (f.t === 'thread') { txt = f.name ?? `M${f.d}×${num(f.p, 1)}`; z = (f.a + f.b) / 2; r = f.d / 2; below = f.inside; }
    else if (f.t === 'bore') { const q = holes.find((h) => h.d === f.d); txt = `Ø${size(f.d)}${tolOf(f, f.d)}`; z = (q.a + q.b) / 2; r = f.d / 2; below = true; }
    else if (f.t === 'taper') { dim.push({ txt: `Ø${size(f.db)}`, x: X(f.b), r: f.db / 2, i: k++ }); txt = `1:10 · α/2 = ${num(f.angle, 2)}°`; z = (f.a + f.b) / 2; r = f.db / 2; }
    else if (f.t === 'chamfer') { txt = `${num(f.size, f.size % 1 ? 1 : 0)}×45°`; z = f.z + f.dir * f.size / 2; r = f.d / 2 - f.size / 2; }
    else if (f.t === 'knurl') { txt = 'RGE 1 DIN 82'; z = (f.a + f.b) / 2; r = spec.raw / 2; }
    else continue;
    dim.push({ txt, x: X(z), r, below, i: k++ });
  }
  const upD = dim.filter((d) => !d.below).sort((a, b) => a.x - b.x); let last = -99;
  const rows = [];
  for (const d of upD) { const w = d.txt.length * 6.1, x = Math.max(4, Math.min(W - w - 4, d.x - w / 2)); let row = 0; while (rows[row] !== undefined && rows[row] > x - 6) row++; rows[row] = x + w; d.tx = x; d.row = row; last = x; }
  const extra = Math.max(0, rows.length - 1) * 15;
  for (const d of upD) { const y = 22 - d.row * 15; out.push(`<path d="M${d.x.toFixed(1)} ${cy - d.r * s}V${y + 4}" stroke="#0b57c2" stroke-width=".9"/><circle cx="${d.x.toFixed(1)}" cy="${cy - d.r * s}" r="1.8" fill="#0b57c2"/><text x="${d.tx}" y="${y}">${d.txt}</text>`); }
  lens.sort((a, b) => a[0] - b[0]).forEach(([z, txt], i) => { const y = bottom + 20 + i * 17; out.push(`<path d="M${right} ${bottom - 2}V${y + 4}M${X(z)} ${bottom - 2}V${y + 4}" stroke="#9aa3aa" stroke-width=".7"/><path d="M${right} ${y}H${X(z)}" stroke="#0b57c2" stroke-width=".9" marker-start="url(#a${id})" marker-end="url(#a${id})"/><text x="${(right + X(z)) / 2}" y="${y - 3}" text-anchor="middle" class="len">${txt}</text>`); });
  notes.forEach((q, i) => out.push(`<text x="${W / 2}" y="${under + 6 + i * 15}" text-anchor="middle" class="gen">${q}</text>`));
  return `<svg class="drawing" viewBox="0 ${-extra} ${W} ${H + extra}" width="${width}" role="img"><defs><pattern id="${id}" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><path d="M0 0V5" stroke="#7d868d" stroke-width=".9"/></pattern><marker id="a${id}" viewBox="0 0 8 6" refX="8" refY="3" markerWidth="7" markerHeight="6" orient="auto-start-reverse"><path d="M0 0.5 8 3 0 5.5z" fill="#0b57c2"/></marker></defs>${out.join('')}${body}<path d="M${lx - 12} ${cy}H${right + 12}" stroke="#7b858d" stroke-width=".8" stroke-dasharray="10 3 2 3"/>${dim.filter((d) => d.below).map((d) => `<text x="${d.x}" y="${cy + 13}" text-anchor="middle" class="in">${d.txt}</text>`).join('')}</svg>`;
}

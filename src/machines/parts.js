import { M4 } from '../core/math.js';
import { Builder, MAT, PAT, mat, smooth } from '../gfx/builder.js';
import { Node } from '../gfx/renderer.js';

/**
 * Reusable machine elements. Builders work in the machine frame: x along the
 * spindle towards the tailstock (0 = spindle nose), y up (0 = floor), z towards
 * the operator (0 = spindle axis).
 */
export class Kit {
  constructor(renderer, atlas) { this.r = renderer; this.atlas = atlas; }
  /** Build a node from a drawing function. */
  node(name, draw) {
    const n = new Node(name);
    if (draw) { const b = new Builder(); draw(b); if (!b.empty) n.mesh = this.r.mesh(b); }
    return n;
  }
  text(b, str, h, opt = {}, base) { const t = this.atlas.text(str, opt); b.label(t, h * t.aspect, h, base ?? b.cur); }
}
const { translate: T, rotX, rotY, rotZ } = M4;
export const HALF = Math.PI / 2;

/** Socket head screw facing +z. */
export function screw(b, x, y, z, r = 4) {
  b.at(x, y, z, () => { b.mat(MAT.dark).cylZ(-1, r * 0.55, r, 14, 0.6); b.mat(MAT.black).cylZ(r * 0.5, r * 0.58, r * 0.5, 6, 0); });
}

/** Knob with engraved ring, axis +z. Rotates as one node. */
export function knob(k, positions, r = 21, { span = 300, body = MAT.black, dark = true } = {}) {
  const disc = k.atlas.disc(positions, span, dark);
  return k.node('knob', (b) => {
    b.mat(MAT.satin).cylZ(0, 5, r * 1.12, 32, 1);
    b.mat(body);
    b.at(0, 0, 5, () => {
      b.cylZ(0, 22, r * 0.86, 28, 2.5);
      for (let i = 0; i < 18; i++) { const a = (i / 18) * Math.PI * 2; b.push(rotZ(a)); b.boxAt(-2, r * 0.8, 1.5, 4, 2.8, 17, 1.2); b.pop(); }
    });
    b.at(0, 0, 27.3, () => { b.mat(MAT.alu).cylZ(-1, 0, r * 0.74, 28, 0.2); b.at(0, 0, 0.25, () => b.label(disc, r * 1.44, r * 1.44, mat(0xd3d5d6, 0.35, 0.3, 0, 1))); });
  });
}

/** Ball lever: hub at the origin with axis +z, lever along +y. */
export function lever(k, len = 95, { hub = 17, ball = 11, tilt = 0.35, color = MAT.black, hubMat = MAT.satin } = {}) {
  return k.node('lever', (b) => {
    b.mat(hubMat).cylZ(0, 26, hub, 28, 2);
    const ex = 0, ey = Math.cos(tilt) * len, ez = 14 + Math.sin(tilt) * len;
    b.mat(MAT.chrome).rod([[0, 0, 14], [ex, ey * 0.96, ez * 0.98]], 5, 12, 4);
    b.mat(color);
    b.push(T(ex, ey, ez), rotX(tilt));
    b.push(rotZ(HALF)); b.revolve([[-18, 0], [-18, 5], [-8, 7], [2, ball], [10, ball], [16, ball * 0.72], [19, 0]], 20); b.pop();
    b.pop();
  });
}

/** Spoked or solid handwheel, axis +z, with crank handle and scale ring. */
export function handwheel(k, r, { scale, ringR = r * 0.42, solid = false, rim = MAT.chrome, spokes = 3, grip = MAT.black, hubMat = MAT.satin, handle = true, thick = 9 } = {}) {
  return k.node('wheel', (b) => {
    if (solid) {
      b.mat(rim); b.push(rotY(-HALF)); b.revolve([[14, 0], [14, r * 0.3], [18, r * 0.8], [14, r - 6], [16, r], [30, r + 1], [34, r - 5], [28, r - 12], [26, r * 0.45], [34, r * 0.3], [34, 0]], 48); b.pop();
    } else {
      b.mat(rim); b.at(0, 0, 24, () => { b.push(rotY(-HALF)); b.torus(r - thick, thick, 48, 14); b.pop(); });
      b.mat(rim === MAT.chrome ? MAT.satin : rim);
      for (let i = 0; i < spokes; i++) { b.push(rotZ((i / spokes) * Math.PI * 2)); b.at(0, r / 2 - 2, 20, () => b.box(r * 0.2, r - 14, 9, 3)); b.pop(); }
    }
    b.mat(hubMat).cylZ(12, 36, r * 0.24, 28, 2);
    b.mat(MAT.dark).cylZ(36, 39, r * 0.13, 6, 0.5);
    if (scale) {
      b.mat(MAT.satin).cylZ(-16, 11, ringR - 0.4, 48, 0.8);
      b.mat(mat(0xd6d7d8, 0.3, 0.7)); b.push(rotY(-HALF)); b.scaleRing(scale, -14, 6, ringR, 72); b.pop();
    }
    if (handle) b.at(0, r - 9, 30, () => { b.mat(MAT.satin).cylZ(-4, 8, 7, 16, 1); b.mat(grip); b.push(rotY(-HALF)); b.revolve([[8, 0], [8, 7], [18, 9.5], [44, 11], [56, 9], [62, 5], [63, 0]], 20); b.pop(); });
  });
}

/** Three or four jaw chuck. The jaws are separate nodes so that they can move. */
export function chuck(k, spec, jaws) {
  const { d, body, jaw } = spec.chuck, r = d / 2, q = Math.min(1, d / 160); // details shrink with small chucks
  const root = k.node('chuck', (b) => {
    b.mat(MAT.satin).cyl(0, 20, r * 0.86, 56, 2);
    b.mat(MAT.steelX).revolve([[18, 0], [18, r - 3], [21, r], [body - 5, r], [body - 1.5, r - 1.5], [body, r - 5], [body, spec.bore / 2 + 4], [body - 3, spec.bore / 2 + 1], [body - 3, spec.bore / 2], [10, spec.bore / 2], [10, 0]], 72);
    b.mat(mat(0x9b9da0, 0.3, 1, PAT.turned, 0)).revolve([[body * 0.56, r + 0.3], [body * 0.62, r + 0.35]], 72);
    for (let i = 0; i < jaws; i++) {
      b.push(rotX((i / jaws) * Math.PI * 2));
      b.mat(MAT.dark).boxAt(body - 11 * q, spec.bore / 2 + 3 * q, -11 * q, 11 * q + 0.3, r - spec.bore / 2 - 4 * q, 22 * q, 0.4);
      b.mat(MAT.black).boxAt(body - 9 * q, spec.bore / 2 + 4 * q, -14.5 * q, 5 * q, r - spec.bore / 2 - 5 * q, 29 * q, 0.4);
      b.push(rotX(jaws === 4 ? 0 : Math.PI / jaws));
      b.at(body * 0.4, 0, 0, () => { b.mat(MAT.satin).cylY(r - 3, r + 0.6, 12 * q, 24, 0.5); b.mat(MAT.black).cylY(r, r + 0.75, 6.4 * q, 4, 0); });
      b.pop();
      b.push(rotX(Math.PI / jaws));
      b.at(body + 0.25, r * 0.86, 0, () => { b.push(rotY(HALF)); k.text(b, i ? `${i}·${jaws}` : `Ø${d}`, 7 * q, { px: 44, weight: 600, color: '#2b2d30' }, MAT.steelX); b.pop(); });
      b.at(body, r * 0.68, 0, () => { b.mat(MAT.dark).cyl(-6, 0.3, 8 * q, 18, 0.4); b.mat(MAT.black).cyl(0, 0.5, 4.6 * q, 6, 0); });
      b.pop(); b.pop();
    }
  });
  const jm = k.node('jaw', (b) => {
    const J = jaw;
    b.mat(mat(0xaeb0b3, 0.28, 1, PAT.ground));
    b.prism([[-9, 0], [J, 0], [J, 13], [J * 0.62, 13], [J * 0.62, 26], [J * 0.3, 26], [J * 0.3, 40], [-9, 40]].map(([x, y]) => [x < 0 ? x * q : x, y * q]), -10 * q, 10 * q, 1.1 * q);
    b.mat(MAT.dark); for (let i = 0; i < 5; i++) b.boxAt(4 + i * (J - 8) / 5, -0.5, -8.5 * q, (J - 8) / 9, 1.2, 17 * q, 0.3);
  });
  root.jaws = [];
  for (let i = 0; i < jaws; i++) {
    const n = new Node('jaw'); n.mesh = jm.mesh; n.angle = (i / jaws) * Math.PI * 2; n.set(rotX(n.angle), T(body, 20, 0)); root.add(n); root.jaws.push(n);
  }
  root.setJaws = (rad) => root.jaws.forEach((n) => n.set(rotX(n.angle), T(body, Math.max(1.5, rad), 0)));
  // surface of revolution that stands in for the spinning jaws
  root.blur = k.node('jawBlur', (b) => { const J = jaw; b.mat(mat(0x8f9195, 0.35, 1, PAT.turned, 0)); b.revolve([[body, 40], [body + J * 0.3, 40], [body + J * 0.3, 26], [body + J * 0.62, 26], [body + J * 0.62, 13], [body + J, 13], [body + J, 0]].map(([x, y]) => [x, y * q]), 56); });
  root.jawH = 40 * q; root.blur.visible = false; root.blur.shadow = false; root.add(root.blur);
  return root;
}

export function chuckKey(k, len = 130) {
  return k.node('key', (b) => {
    b.mat(MAT.satin).cylY(0, len, 9, 20, 1); b.cylY(-8, 2, 6.2, 4, 0.4);
    b.push(T(0, len - 12, -75), M4.identity()); b.cylZ(0, 150, 6, 16, 1); b.pop();
    b.mat(MAT.red).cylY(len, len + 4, 9, 20, 1);
  });
}

/** Splined quick-change tool post (Multisuisse pattern), centre at the origin, foot at y = -hh. */
export function toolPost(k, hh, size = 1) {
  return k.node('post', (b) => {
    const r = 33 * size;
    b.mat(MAT.satin).cylY(-hh, -hh + 6, r + 7, 40, 1);
    b.mat(MAT.dark).cylY(-hh + 6, 30 * size, r - 2, 40, 1);
    b.mat(MAT.satin);
    for (let i = 0; i < 40; i++) { b.push(rotY((i / 40) * Math.PI * 2)); b.boxAt(r - 3, -hh + 7, -1.35, 4, hh + 21 * size, 2.7, 0.5); b.pop(); }
    b.mat(MAT.steelY).cylY(30 * size, 38 * size, r + 1, 40, 2);
    b.mat(MAT.satin).cylY(38 * size, 54 * size, 15, 6, 1.5);
    b.mat(MAT.chrome).rod(smooth([[0, 48 * size, 0], [38, 54 * size, 22], [92, 75 * size, 52]]), 5, 12, 4);
    b.mat(MAT.black); b.at(92, 75.5 * size, 52.5, () => b.sphere(12, 20));
  });
}

/**
 * Tool in its holder. Tip at the origin, cutting towards -z; the holder leads
 * towards the tool post at (+75, 0, +75). On a small machine the node is scaled
 * by `g`; boring bars keep their real size.
 */
export function toolModel(k, tool, grade, g = 1) {
  const edge = mat(rgb(grade.color), grade.rough, 0.75), shank = mat(0x2c2d30, 0.42, 0.85), hss = tool.grade === 'hss';
  return k.node('tool', (b) => {
    const block = (x0, x1, z0, z1) => {
      b.mat(mat(0x55575b, 0.36, 0.9, PAT.ground)); b.boxAt(x0, -34, z0, x1 - x0, 58, z1 - z0, 2.5);
      b.mat(MAT.dark); for (const t of [0.22, 0.5, 0.78]) { const x = x0 + (x1 - x0) * (tool.kind === 'int' ? t : 0.4), z = z0 + (z1 - z0) * (tool.kind === 'int' ? 0.4 : t); b.push(T(x, 0, z)); b.cylY(23, 33, 5.2, 16, 0.8); b.mat(MAT.black).cylY(32, 33.4, 2.6, 6, 0); b.mat(MAT.dark); b.pop(); }
      b.at(x0 + (x1 - x0) * 0.75, 24, z0 + (z1 - z0) * 0.88, () => { b.mat(MAT.satin).cylY(0, 17, 3, 16, 0.6); b.mat(mat(0x96989c, 0.34, 1, PAT.knurl)).push(rotZ(HALF)).cyl(1, 8, 7.5, 28, 0.8).pop(); });
    };
    const br = tool.broken;
    if (tool.kind === 'int') {
      const R = tool.bar / 2 / g, L = tool.reach / g;
      b.mat(MAT.satin).at(0, 0, -R + 1.5, () => { b.cyl(4, L + 78, R, 24, 1); });
      b.mat(shank).at(0, 0, 0, () => b.prism([[0, 0], [9, 0], [12, -R], [3, -R]], -R, 0, 0.3));
      if (!br) { b.mat(edge); if (tool.op === 'thread') b.push(rotX(-HALF)).prism([[-2.2, -3.8], [6, -4], [3, 0], [0, 0]], -2.6, 0, 0.1).pop(); else b.push(rotX(-HALF)).prism([[0, 0], [1.2, 6], [7.5, 5.4], [6.2, 0.7]], -3, 0, 0.15).pop(); }
      block(L + 6, L + 74, -R - 8, 40);
      return;
    }
    if (tool.op === 'knurl') {
      b.mat(shank).boxAt(0, -9, 16, 20, 18, 104, 1.5); b.boxAt(-3, -13, 9, 20, 26, 14, 2);
      for (const y of [7.6, -7.6]) { b.mat(mat(0x8e9094, 0.35, 1, PAT.knurl)); b.at(0, y, 9, () => b.cyl(0, 10, 9, 36, 0.6)); b.mat(MAT.dark); b.at(0, y, 9, () => b.cyl(-3.5, 14, 2.6, 14, 0.4)); }
      block(-2, 24, 46, 116); return;
    }
    const W = 20, zS = 12;
    if (tool.op === 'groove' || tool.op === 'part') {
      const w = tool.width, D = tool.maxDepth + 4;
      b.mat(edge); if (!br) b.push(T(0, 0, 0), rotX(-HALF)).prism([[0, 0], [w, 0], [w - 0.25, -9], [0.25, -9]], -4.5, 0, 0.1).pop();
      b.mat(shank).boxAt(0.35, -26, 3, Math.max(1.2, w - 0.7), 25.2, D + 10, 0.3);
      b.boxAt(0.2, -26, D, W, 25.5, 116 - D, 1.4); block(-1, 25, 46, 116); return;
    }
    // indexable or ground tools: outline in the (x, z) plane
    const f = Math.PI / 180;
    let poly;
    switch (tool.type) {
      case 'rough': poly = [[0, 0], [12.2, 1.4], [13.8, 13.2], [1.1, 12.2]]; break;
      case 'finish': poly = [[0, 0], [9.5, 5.4], [10.3, 16.5], [0.9, 10.9]]; break;
      case 'chamfer': poly = [[0, 0], [8.4, 8.4], [0, 16.8], [-8.4, 8.4]]; break;
      case 'profile': poly = [[0, 0], [3.6, 11.5], [0, 23], [-3.6, 11.5]]; break;
      case 'thread': poly = [[0, 0], [8, 13.8], [-8, 13.8]]; break;
      default: poly = [[0, 0], [10, 2.6], [10, 14], [1, 14]];
    }
    const ground = tool.type === 'hssRight' || hss;
    const shift = tool.type === 'chamfer' || tool.type === 'profile' ? -10 : tool.type === 'thread' ? -10 : 0.6;
    if (ground) {
      b.mat(mat(0xa6a8ab, 0.22, 1, PAT.ground));
      const p = tool.type === 'hssRight' || tool.type === 'rough' || tool.type === 'finish' ? [[0, 0], [14, Math.tan(tool.right * f) * 14], [15, 24], [15, 112], [1.2, 112], [1.2, 20]] : [...poly.slice(0, 2), [8, 22], [8, 112], [-8, 112], [-8, 22], poly[poly.length - 1]];
      if (!br) b.push(rotX(-HALF)).prism(p.map(([x, z]) => [x, -z]).reverse(), -15, 0, 0.2).pop();
      else b.boxAt(1, -15, 12, 14, 15, 100, 0.8);
    } else {
      if (!br) { b.mat(edge).push(rotX(-HALF)).prism(poly.map(([x, z]) => [x, -z]).reverse(), -4.6, 0, 0.35).pop(); const c = poly.reduce((a, q) => [a[0] + q[0] / poly.length, a[1] + q[1] / poly.length], [0, 0]); b.mat(MAT.dark).at(c[0], 0, c[1], () => { b.cylY(-1, 0.7, 2.6, 16, 0.3); b.mat(MAT.black).cylY(0.6, 0.85, 1.3, 6, 0); }); }
      const seat = tool.type === 'rough' || tool.type === 'finish' ? [[0.9, 1.3], [12.3, 2.6], [20, 14], [20.6, 116], [0.6, 116], [1.4, 13]] : [[-1, 1.5], [1, 1.5], [9, 14], [10, 26], [10, 116], [-10, 116], [-10, 26], [-9, 14]];
      b.mat(shank).push(rotX(-HALF)).prism(seat.map(([x, z]) => [x, -z]).reverse(), -20, -4.7, 0.5).pop();
      b.boxAt(shift, -20, 19, W, 20, 97, 1.2);
    }
    block(shift - 1.5, shift + W + 5, 46, 116);
  });
}
const rgb = (c) => c.map((v) => Math.round(v * 255)).reduce((a, v) => a * 256 + v, 0);

/** Flutes of a twist drill along x: a core and two helical lands from the tip to `end`. */
export function twist(b, tip, end, r, pt = r * 0.6) {
  const dir = Math.sign(end - tip), len = Math.abs(end - tip), turns = len / (r * 11.2), N = Math.max(24, Math.round(turns * 30));
  b.cyl(Math.min(tip + dir * pt * 0.5, end), Math.max(tip + dir * pt * 0.5, end), r * 0.42, 12, 0.1);
  for (const s of [0, Math.PI]) {
    let prev = null;
    for (let i = 0; i <= N; i++) {
      const q = i / N, a = s + q * turns * Math.PI * 2, ring = [];
      for (let j = 0; j <= 8; j++) {
        const w = a + (j / 8 - 0.5) * 1.75, rr = j === 0 || j === 8 ? r * 0.45 : r, x = tip + dir * (pt * (rr / r) + q * (len - pt));
        ring.push(b.v([x, rr * Math.cos(w), rr * Math.sin(w)], [0.1, Math.cos(w + (j - 4) * 0.14), Math.sin(w + (j - 4) * 0.14)]));
      }
      if (!prev) { const c = b.v([tip, 0, 0], [-dir, 0, 0]); for (let j = 0; j < 8; j++) b.tri(c, ring[j + 1], ring[j]); } else for (let j = 0; j < 8; j++) b.quad(prev[j], prev[j + 1], ring[j + 1], ring[j]);
      prev = ring;
    }
  }
}

/** Drill chuck, drills, centres... tip at the origin, shank towards +x. */
export function tailToolModel(k, tool, g = 1) {
  const L = tool.reach;
  return k.node('tailTool', (b) => {
    if (tool.op === 'center') {
      b.mat(MAT.steelX).revolve([[0, 0.2], [26, 15], [30, 15], [30, 14], [34, 14]], 32);
      b.mat(MAT.dark).revolve([[33, 0], [33, 22], [36, 24], [66, 24], [70, 20], [70, 10]], 36); b.mat(MAT.satin).cyl(66, L + 20, 10.5, 24, 1, 11.5); return;
    }
    const d = tool.d, r = d / 2, hss = tool.grade === 'hss', col = tool.op === 'ream' ? mat(0xb9bbbe, 0.2, 1) : hss ? mat(0x4a4744, 0.34, 0.9) : mat(0xb48a35, 0.3, 0.9);
    const chuckAt = L - 92, c = g < 1 ? Math.max(0.74, (r + 5) / 23) : 1; // a small machine carries a small drill chuck
    b.mat(MAT.satin).cyl(chuckAt + 60, L + 20, 9.5, 24, 1);
    b.mat(MAT.dark).revolve([[chuckAt, 0], [chuckAt, 9 * c], [chuckAt + 14, 21 * c], [chuckAt + 24, 23 * c], [chuckAt + 62, 23 * c], [chuckAt + 66, 18 * c], [chuckAt + 66, 0]], 36);
    b.mat(mat(0x9a9ca0, 0.35, 1, PAT.knurl)).cyl(chuckAt + 26, chuckAt + 42, 23 * c + 0.6, 40, 0.6);
    if (tool.op === 'centerDrill') { b.mat(col).revolve([[0, 0], [d * 0.3, r], [d * 1.1, r], [d * 1.1 + d * 1.0, d * 1.06]], 24); b.cyl(d * 2.1, chuckAt + 4, d * 1.06, 24, 0.2); return; }
    const tip = tool.broken ? chuckAt - 22 : 0, pt = tool.op === 'drill' ? r / Math.tan((59 * Math.PI) / 180) : 1;
    b.mat(col);
    if (tool.op === 'ream') { b.cyl(0, chuckAt - 20, r * 0.8, 20, 0.5); for (let i = 0; i < 8; i++) { b.push(rotX((i / 8) * Math.PI * 2)); b.boxAt(0.5, 0, -r * 0.13, Math.min(60, chuckAt - 24), r, r * 0.26, 0.4); b.pop(); } b.mat(MAT.satin).cyl(chuckAt - 20, chuckAt + 4, Math.min(r * 0.8, 9), 20, 0.5); return; }
    const end = chuckAt - 14; twist(b, tip, end, r, tool.broken ? 0 : pt);
    b.mat(MAT.satin).cyl(end - 1, chuckAt + 4, Math.min(r, 9.5), 24, 0.3);
  });
}

/** Lathe bed: two inverted V ways and flats on a ribbed box. Returns into b. */
export function bed(b, { x0, x1, top, w, h, color, way = MAT.steel }) {
  const f = w / 2, foot = top - h;
  for (const s of [1, -1]) {
    const poly = [[f - 58, top - 30], [f, top - 30], [f, top - 9], [f - 6, top - 6], [f - 17, top + 3], [f - 28, top - 6], [f - 34, top - 4], [f - 56, top - 4], [f - 58, top - 6]];
    b.mat(way).prismX(s > 0 ? poly : poly.map(([z, y]) => [-z, y]).reverse(), x0, x1, 0.6);
    b.mat(color).boxAt(x0, foot, s > 0 ? f - 52 : -f + 14, x1 - x0, h - 29, 38, 4);
  }
  for (let x = x0 + 70; x < x1 - 40; x += 120) b.boxAt(x, foot, -f + 40, 22, h - 52, w - 80, 3);
  b.boxAt(x1 - 26, foot, -f + 14, 26, h - 29, w - 28, 4);
}

/** Tailstock body. Origin: quill nose reference on the spindle axis. */
export function tailstock(k, { ch, w, quillD, color, style }) {
  const R = quillD / 2;
  const n = k.node('tail', (b) => {
    const base = -ch;
    b.mat(color);
    if (style === 'emco') {
      b.prismX([[-w / 2 + 6, base + 4], [w / 2 - 6, base + 4], [w / 2 - 14, base + 34], [48, base + 52], [38, -10], [36, 18], [18, 36], [-18, 36], [-36, 18], [-38, -10], [-52, base + 52], [-w / 2 + 14, base + 34]], 28, 158, 5);
      b.mat(MAT.satin).cyl(8, 30, R + 13, 40, 3); b.mat(MAT.dark).cyl(156, 172, R + 11, 40, 2);
    } else {
      b.boxAt(24, base + 4, -w / 2 + 10, 150, 30, w - 20, 6);
      b.prismX([[-46, base + 32], [52, base + 32], [40, -30], [40, 0], [-40, 0], [-40, -30]], 58, 160, 6);
      b.push(T(0, 0, 0)); b.cyl(6, 176, R + 19, 48, 5); b.pop();
      b.mat(MAT.satin).cyl(174, 188, R + 14, 40, 2);
    }
    b.mat(MAT.satin); // clamping levers
    b.rod([[95, R + 14, 0], [95, R + 34, 0]], 6, 14); b.rod([[95, R + 30, 0], [64, R + 48, 14]], 4.5, 12); b.mat(MAT.black).at(62, R + 49, 15, () => b.sphere(9, 16));
    b.mat(MAT.dark); for (const z of [w / 2 - 26, -w / 2 + 26]) b.at(48, base + 30, z, () => b.cylY(0, 12, 9, 6, 1));
  });
  const q = k.node('quill', (b) => {
    b.mat(MAT.steelX).revolve([[0, R * 0.55], [0, R - 1], [1, R], [165, R]], 40); b.mat(MAT.black).revolve([[8, R * 0.5], [0.1, R * 0.55]], 30);
    b.mat(MAT.dark); for (let i = 1; i < 15; i++) b.at(i * 10, R - 0.2, 0, () => b.box(0.7, 0.5, i % 5 ? 7 : 13, 0.1));
  });
  n.add(q); n.quill = q;
  const lock = lever(k, 78, { hub: 15, ball: 10, tilt: 0.1 });
  lock.set(T(132, -ch + 52, w / 2 - 16), rotY(0)); n.add(lock); n.lock = lock;
  return n;
}

/** Steady rest with three fingers. Origin on the axis. */
export function steadyRest(k, ch, color, w) {
  return k.node('steady', (b) => {
    b.mat(color); b.tube(-11, 11, 98, 74, 56, 3);
    b.boxAt(-13, -ch + 4, -w / 2 + 12, 26, 32, w - 24, 4); b.boxAt(-11, -ch + 30, -48, 22, ch - 118, 96, 4);
    b.mat(MAT.satin).boxAt(-13, 40, 78, 26, 26, 26, 3);
  });
}
export function steadyFinger(k) { return k.node('finger', (b) => { b.mat(MAT.brass).cylY(0, 8, 8, 20, 1.5); b.mat(MAT.satin).cylY(8, 78, 8, 20, 1); b.mat(MAT.black).cylY(94, 106, 12, 24, 2); b.mat(MAT.satin).cylY(76, 95, 5, 16, 0.5); }); }

/** Lever type indicator stand with dial, plunger tip at the origin pointing down. */
export function indicator(k) {
  const face = k.atlas.add('dialface', 256, 256, (g, W) => {
    g.translate(W / 2, W / 2); g.fillStyle = '#fbfbf8'; g.beginPath(); g.arc(0, 0, W / 2, 0, 7); g.fill(); g.fillStyle = g.strokeStyle = '#141618';
    for (let i = 0; i < 100; i++) { g.save(); g.rotate((i / 100) * Math.PI * 2); g.fillRect(-1, -W / 2 + 6, i % 10 ? 1.6 : 3, i % 5 ? 12 : 20); g.restore(); }
    g.font = '600 24px "Barlow", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    for (let i = 0; i < 100; i += 10) { const a = (i / 100) * Math.PI * 2; g.fillText(String(i), Math.sin(a) * 84, -Math.cos(a) * 84); }
    g.font = '600 17px "Barlow", sans-serif'; g.fillText('0,01 mm', 0, 38);
  });
  const n = k.node('indicator', (b) => {
    b.mat(MAT.chrome).cylY(4, 30, 2, 12, 0.2); b.mat(MAT.red).push(T(0, 2, 0)).sphere(2.2, 12).pop(); b.mat(MAT.satin).cylY(24, 48, 4, 16, 0.5);
    b.at(0, 76, 0, () => { b.mat(MAT.satin).cylZ(-11, 9, 29, 48, 2); b.at(0, 0, 9.3, () => b.label(face, 52, 52, mat(0xfbfbf8, 0.4, 0, 0, 1))); });
    b.mat(MAT.chrome).rod([[0, 76, -10], [0, 76, -42], [30, 98, -92]], 4, 12).rod([[30, 98, -92], [30, -118, -92]], 5.5, 14);
    b.mat(MAT.dark).at(30, 98, -92, () => b.box(22, 20, 20, 3)); b.mat(MAT.satin).at(0, 76, -40, () => b.box(14, 14, 14, 3));
    b.mat(MAT.black).boxAt(4, -160, -120, 52, 46, 56, 2);
  });
  n.needle = k.node('needle', (b) => { b.mat(MAT.black).boxAt(-0.6, -6, 0, 1.2, 29, 0.6, 0.1); b.cylZ(0, 1.2, 2.4, 14, 0.2); });
  n.add(n.needle.set(T(0, 76, 9.8)));
  return n;
}
export function hammer(k) {
  return k.node('hammer', (b) => {
    b.mat(mat(0xd8a24e, 0.55, 0)).cylY(0, 16, 15, 28, 2.5); b.mat(MAT.satin).cylY(16, 56, 14, 28, 2); b.mat(mat(0x222326, 0.6, 0)).cylY(56, 72, 15, 28, 2.5);
    b.mat(mat(0xb98a55, 0.5, 0, PAT.wood)).rod([[0, 36, 10], [0, 36, 60], [0, 32, 250]], 9, 14, 12);
  });
}
/** Caliper held from above: origin at the fixed jaw, on the lower edge of the beam. */
export function caliper(k) {
  const n = k.node('caliper', (b) => {
    b.mat(MAT.satin).boxAt(-1.8, 0, -14, 3.6, 16, 165, 0.6).prismX([[0, 0], [0, -40], [-4, -40], [-14, -12], [-14, 0]], -1.8, 1.8, 0.4);
    b.mat(MAT.black); for (let i = 0; i <= 28; i++) b.boxAt(-1.95, 0.6, i * 5 - 0.2, 3.9, i % 2 ? 3 : 5, 0.4, 0.1);
  });
  n.slide = k.node('slide', (b) => {
    b.mat(MAT.satin).prismX([[0, -1], [0, -40], [4, -40], [14, -12], [14, -1]], -1.8, 1.8, 0.4).boxAt(-3.4, -5, 0, 6.8, 5, 46, 1).boxAt(-3.4, 16, 0, 6.8, 3, 46, 1).boxAt(-3.4, -3, 0, 1.4, 20, 46, 0.5);
    b.mat(MAT.dark).at(0, 21, 12, () => b.cylY(0, 5, 3, 16, 0.6)).at(0, -7, 38, () => b.cyl(-4, 4, 5, 20, 0.8));
  });
  n.add(n.slide); return n;
}

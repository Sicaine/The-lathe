import { M4, V3 } from '../core/math.js';

/** Surface patterns understood by the main shader (see shaders.js). */
export const PAT = { plain: 0, paint: 1, ground: 2, turned: 3, cast: 4, floor: 5, decal: 6, wood: 7, wall: 8, emissive: 9, screen: 10, knurl: 11, rubber: 12, mesh: 13, sky: 14, granite: 15 };

const srgb = (hex) => [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255];
/** Material shorthand: colour, roughness, metalness, pattern, pattern parameter. */
export const mat = (hex, rough = 0.5, metal = 0, pat = 0, aux = 0) => ({ c: srgb(hex), rough, metal, pat, aux });

/** Shared finishes. `aux` of turned metal selects the rotation axis x/y/z. */
export const MAT = {
  steel: mat(0xa3a5a8, 0.33, 1, PAT.ground),
  steelX: mat(0xc9cacb, 0.24, 1, PAT.turned, 0),
  steelY: mat(0xc9cacb, 0.24, 1, PAT.turned, 1),
  steelZ: mat(0xc9cacb, 0.24, 1, PAT.turned, 2),
  chrome: mat(0xdcdddf, 0.08, 1),
  satin: mat(0xa6a8ac, 0.36, 1),
  alu: mat(0xb3b6b9, 0.4, 1, PAT.ground),
  dark: mat(0x3a3b3e, 0.42, 1),
  black: mat(0x1c1d1f, 0.42, 0),
  blackGloss: mat(0x141517, 0.18, 0),
  rubber: mat(0x222325, 0.8, 0, PAT.rubber),
  cast: mat(0x77797c, 0.62, 0.4, PAT.cast),
  brass: mat(0xd2a95a, 0.25, 1),
  red: mat(0xc8201c, 0.32, 0, PAT.paint),
  white: mat(0xf2f2ef, 0.4, 0, PAT.paint),
  glass: mat(0xeaf2f2, 0.05, 0),
};

/**
 * Collects triangles with a transform stack and per-vertex materials, so that
 * a whole rigid assembly becomes one draw call.
 *
 * Vertex layout (28 bytes): pos f32x3, normal i8x4, colour u8x4,
 * rough/metal/pattern/aux u8x4, uv u16x2 (normalised).
 */
export class Builder {
  constructor() {
    this.pos = []; this.nor = []; this.col = []; this.mt = []; this.uv = []; this.idx = [];
    this.m = M4.identity(); this.stack = [];
    this.cur = MAT.satin;
  }
  mat(m) { this.cur = m; return this; }
  push(...ms) { this.stack.push(this.m); this.m = M4.chain(this.m, ...ms); return this; }
  pop() { this.m = this.stack.pop(); return this; }
  /** Run fn inside a translated (and optionally rotated) frame. */
  at(x, y, z, fn, rot) { this.push(M4.translate(x, y, z)); if (rot) this.push(rot); fn(this); if (rot) this.pop(); this.pop(); return this; }

  v(p, n, u = 0, v = 0) {
    const q = M4.point(this.m, p), k = V3.norm(M4.dir(this.m, n)), c = this.cur;
    this.pos.push(q[0], q[1], q[2]);
    this.nor.push(k[0] * 127, k[1] * 127, k[2] * 127, 0);
    this.col.push(c.c[0], c.c[1], c.c[2], 255);
    this.mt.push(c.rough * 255, c.metal * 255, c.pat, c.aux);
    this.uv.push(u * 65535, v * 65535);
    return this.pos.length / 3 - 1;
  }
  tri(a, b, c) { this.idx.push(a, b, c); }
  quad(a, b, c, d) { this.idx.push(a, b, c, a, c, d); }

  /** Box centred at the origin of the current frame with rounded edges. */
  box(w, h, d, r = 1.5) {
    const H = [w / 2, h / 2, d / 2];
    r = Math.min(r, H[0] * 0.98, H[1] * 0.98, H[2] * 0.98);
    for (let ax = 0; ax < 3; ax++) for (const s of [1, -1]) {
      const u = (ax + 1) % 3, w2 = (ax + 2) % 3;
      const gu = [-H[u], -H[u] + r, H[u] - r, H[u]], gv = [-H[w2], -H[w2] + r, H[w2] - r, H[w2]];
      const ids = [];
      for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
        const p = [0, 0, 0]; p[ax] = s * H[ax]; p[u] = gu[i]; p[w2] = gv[j];
        const c = p.map((q, k) => Math.max(-(H[k] - r), Math.min(H[k] - r, q)));
        const n = V3.norm(V3.sub(p, c));
        ids.push(this.v(V3.add(c, V3.mul(n, r)), n, i / 3, j / 3));
      }
      for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
        const a = ids[i * 4 + j], b = ids[(i + 1) * 4 + j], c = ids[(i + 1) * 4 + j + 1], e = ids[i * 4 + j + 1];
        s > 0 ? this.quad(a, b, c, e) : this.quad(a, e, c, b);
      }
    }
    return this;
  }
  /** Box given by its corner and size. */
  boxAt(x, y, z, w, h, d, r) { return this.at(x + w / 2, y + h / 2, z + d / 2, () => this.box(w, h, d, r)); }

  /**
   * Revolve a profile [[x, r], ...] around the x axis. The profile runs with
   * the solid on its right hand side; edges sharper than 40° stay sharp.
   */
  revolve(prof, seg = 32, a0 = 0, a1 = Math.PI * 2) {
    const n = prof.length;
    if (seg >= 14) seg = Math.max(seg, roundness(Math.max(...prof.map((q) => q[1])) * M4.size(this.m), a1 - a0));
    const sn = [];
    for (let i = 0; i < n - 1; i++) {
      const dx = prof[i + 1][0] - prof[i][0], dr = prof[i + 1][1] - prof[i][1], l = Math.hypot(dx, dr) || 1;
      sn.push([-dr / l, dx / l]);
    }
    for (let i = 0; i < n - 1; i++) {
      const smooth = (a, b) => a && b && a[0] * b[0] + a[1] * b[1] > 0.77;
      const pick = (a, b) => (smooth(a, b) ? [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] : a);
      const nA = pick(sn[i], sn[i - 1]), nB = pick(sn[i], sn[i + 1]);
      if (prof[i][1] < 1e-6 && prof[i + 1][1] < 1e-6) continue;
      let p0, p1;
      for (let k = 0; k <= seg; k++) {
        const a = a0 + ((a1 - a0) * k) / seg, c = Math.cos(a), s = Math.sin(a);
        const q0 = this.v([prof[i][0], prof[i][1] * c, prof[i][1] * s], [nA[0], nA[1] * c, nA[1] * s], k / seg, 0);
        const q1 = this.v([prof[i + 1][0], prof[i + 1][1] * c, prof[i + 1][1] * s], [nB[0], nB[1] * c, nB[1] * s], k / seg, 1);
        if (k) this.quad(p0, q0, q1, p1);
        p0 = q0; p1 = q1;
      }
    }
    return this;
  }
  /** Solid cylinder along x from x0 to x1 with chamfered rims. */
  cyl(x0, x1, r, seg = 28, b = 0.8, r2 = r) {
    b = Math.min(b, (x1 - x0) / 3, r / 2);
    return this.revolve([[x0, 0], [x0, r - b], [x0 + b, r], [x1 - b, r2], [x1, r2 - b], [x1, 0]], seg);
  }
  cylY(y0, y1, r, seg, b, r2) { this.push(M4.rotZ(Math.PI / 2)); this.cyl(y0, y1, r, seg, b, r2); return this.pop(); }
  cylZ(z0, z1, r, seg, b, r2) { this.push(M4.rotY(-Math.PI / 2)); this.cyl(z0, z1, r, seg, b, r2); return this.pop(); }
  /** Pipe along x. */
  tube(x0, x1, r, ri, seg = 32, b = 0.6) {
    return this.revolve([[x0, ri], [x0, r - b], [x0 + b, r], [x1 - b, r], [x1, r - b], [x1, ri], [x0, ri]], seg);
  }
  sphere(r, seg = 16) {
    const p = [];
    for (let i = 0; i <= seg / 2; i++) { const a = Math.PI * (1 - i / (seg / 2)); p.push([r * Math.cos(a), Math.max(0, r * Math.sin(a))]); }
    return this.revolve(p, seg);
  }
  torus(R, r, seg = 40, ring = 12) {
    const p = [];
    for (let i = 0; i <= ring; i++) { const a = -(i / ring) * Math.PI * 2; p.push([r * Math.cos(a), R + r * Math.sin(a)]); }
    return this.revolve(p, seg);
  }
  /** Extrude a simple polygon [[x,y],...] along z. */
  prism(poly, z0, z1, bevel = 0) {
    let sum = 0;
    poly.forEach((p, i) => { const q = poly[(i + 1) % poly.length]; sum += p[0] * q[1] - q[0] * p[1]; });
    if (sum < 0) poly = [...poly].reverse();
    const n = poly.length;
    const inset = (d) => poly.map((p, i) => {
      const a = poly[(i + n - 1) % n], c = poly[(i + 1) % n];
      const e1 = V3.norm([p[0] - a[0], p[1] - a[1], 0]), e2 = V3.norm([c[0] - p[0], c[1] - p[1], 0]);
      const n1 = [-e1[1], e1[0]], n2 = [-e2[1], e2[0]];
      const k = d / Math.max(0.3, 1 + n1[0] * n2[0] + n1[1] * n2[1]);
      return [p[0] + (n1[0] + n2[0]) * k, p[1] + (n1[1] + n2[1]) * k];
    });
    const cap = bevel ? inset(bevel) : poly;
    const ears = triangulate(cap);
    for (const [z, s, zi] of [[z1, 1, z1 - bevel], [z0, -1, z0 + bevel]]) {
      const id = cap.map((p) => this.v([p[0], p[1], z], [0, 0, s]));
      for (const [a, b, c] of ears) s > 0 ? this.tri(id[a], id[b], id[c]) : this.tri(id[a], id[c], id[b]);
      if (bevel) for (let i = 0; i < n; i++) {
        const j = (i + 1) % n, e = V3.norm([poly[j][0] - poly[i][0], poly[j][1] - poly[i][1], 0]);
        const nn = V3.norm([e[1], -e[0], s]);
        const a = this.v([poly[i][0], poly[i][1], zi], nn), b = this.v([poly[j][0], poly[j][1], zi], nn);
        const c = this.v([cap[j][0], cap[j][1], z], nn), d = this.v([cap[i][0], cap[i][1], z], nn);
        s > 0 ? this.quad(a, b, c, d) : this.quad(a, d, c, b);
      }
    }
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n, e = V3.norm([poly[j][0] - poly[i][0], poly[j][1] - poly[i][1], 0]), nn = [e[1], -e[0], 0];
      const a = this.v([poly[i][0], poly[i][1], z0 + bevel], nn), b = this.v([poly[j][0], poly[j][1], z0 + bevel], nn);
      const c = this.v([poly[j][0], poly[j][1], z1 - bevel], nn), d = this.v([poly[i][0], poly[i][1], z1 - bevel], nn);
      this.quad(a, b, c, d);
    }
    return this;
  }
  /** Extrude a polygon given in the (z, y) plane along x: good for bed profiles. */
  prismX(poly, x0, x1, bevel = 0) {
    this.push(M4.rotY(Math.PI / 2));
    this.prism(poly.map(([z, y]) => [-z, y]).reverse(), x0, x1, bevel);
    return this.pop();
  }
  /** Round rod along a list of points. */
  rod(pts, r, seg = 10, r1 = r) {
    let up = [0, 0, 1], prev = null;
    pts.forEach((p, i) => {
      const t = V3.norm(V3.sub(pts[Math.min(i + 1, pts.length - 1)], pts[Math.max(i - 1, 0)]));
      if (Math.abs(V3.dot(t, up)) > 0.95) up = Math.abs(t[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
      const x = V3.norm(V3.cross(up, t)), y = V3.cross(t, x);
      up = y;
      const rr = r + (r1 - r) * (i / (pts.length - 1)), ring = [];
      for (let k = 0; k <= seg; k++) {
        const a = (k / seg) * Math.PI * 2, n = V3.add(V3.mul(x, Math.cos(a)), V3.mul(y, Math.sin(a)));
        ring.push(this.v(V3.add(p, V3.mul(n, rr)), n, k / seg, i));
      }
      if (prev) for (let k = 0; k < seg; k++) this.quad(prev[k], prev[k + 1], ring[k + 1], ring[k]);
      prev = ring;
    });
    return this;
  }
  /** Flat label from the text atlas, facing +z, centred. */
  label(rect, w, h, base) {
    const old = this.cur;
    this.cur = { ...(base ?? old), pat: PAT.decal };
    const [u0, v0, u1, v1] = rect, n = [0, 0, 1];
    this.quad(this.v([-w / 2, -h / 2, 0], n, u0, v1), this.v([w / 2, -h / 2, 0], n, u1, v1), this.v([w / 2, h / 2, 0], n, u1, v0), this.v([-w / 2, h / 2, 0], n, u0, v0));
    this.cur = old;
    return this;
  }
  /** Scale ring: atlas strip wrapped around a cylinder along x. */
  scaleRing(rect, x0, x1, r, seg = 64, flip = false) {
    seg = Math.max(seg, roundness(r * M4.size(this.m)));
    const old = this.cur;
    this.cur = { ...old, pat: PAT.decal };
    const [u0, v0, u1, v1] = rect;
    let p0, p1;
    for (let k = 0; k <= seg; k++) {
      const a = (k / seg) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), u = u0 + (u1 - u0) * (flip ? 1 - k / seg : k / seg);
      const q0 = this.v([x0, r * c, r * s], [0, c, s], u, v1), q1 = this.v([x1, r * c, r * s], [0, c, s], u, v0);
      if (k) this.quad(p0, q0, q1, p1);
      p0 = q0; p1 = q1;
    }
    this.cur = old;
    return this;
  }
  get empty() { return !this.idx.length; }
  data() {
    const n = this.pos.length / 3, buf = new ArrayBuffer(n * 28), f = new Float32Array(buf), i8 = new Int8Array(buf), u8 = new Uint8Array(buf), u16 = new Uint16Array(buf);
    const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
    for (let i = 0; i < n; i++) {
      for (let k = 0; k < 3; k++) { const p = this.pos[i * 3 + k]; f[i * 7 + k] = p; if (p < lo[k]) lo[k] = p; if (p > hi[k]) hi[k] = p; }
      for (let k = 0; k < 4; k++) { i8[i * 28 + 12 + k] = this.nor[i * 4 + k]; u8[i * 28 + 16 + k] = this.col[i * 4 + k]; u8[i * 28 + 20 + k] = this.mt[i * 4 + k]; }
      u16[i * 14 + 12] = this.uv[i * 2]; u16[i * 14 + 13] = this.uv[i * 2 + 1];
    }
    return { vertices: buf, indices: new Uint32Array(this.idx), count: this.idx.length, lo, hi };
  }
}

/** Segments that keep a circle within 0.05 mm, so that no corner shows in a close-up. */
const roundness = (r, arc = Math.PI * 2) => Math.ceil((Math.min(120, Math.PI / Math.acos(1 - Math.min(0.5, 0.05 / Math.max(r, 0.1)))) * Math.abs(arc)) / (Math.PI * 2));

/** Catmull-Rom through the given points, for hoses and bent rods. */
export function smooth(pts, n = 6) {
  const out = [], P = (i) => pts[Math.max(0, Math.min(pts.length - 1, i))];
  for (let i = 0; i < pts.length - 1; i++) for (let k = 0; k < n; k++) {
    const t = k / n, a = P(i - 1), b = P(i), c = P(i + 1), d = P(i + 2);
    out.push([0, 1, 2].map((j) => 0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t ** 3)));
  }
  out.push(pts[pts.length - 1]);
  return out;
}

function triangulate(p) {
  const n = p.length, V = [...p.keys()], out = [];
  const area = (a, b, c) => (p[b][0] - p[a][0]) * (p[c][1] - p[a][1]) - (p[b][1] - p[a][1]) * (p[c][0] - p[a][0]);
  let guard = n * n;
  while (V.length > 3 && guard--) {
    for (let i = 0; i < V.length; i++) {
      const a = V[(i + V.length - 1) % V.length], b = V[i], c = V[(i + 1) % V.length];
      if (area(a, b, c) <= 0) continue;
      if (V.some((q) => q !== a && q !== b && q !== c && area(a, b, q) >= 0 && area(b, c, q) >= 0 && area(c, a, q) >= 0)) continue;
      out.push([a, b, c]); V.splice(i, 1); break;
    }
  }
  if (V.length === 3) out.push(V);
  return out;
}

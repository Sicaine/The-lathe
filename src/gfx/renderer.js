import { M4, V3 } from '../core/math.js';
import * as S from './shaders.js';
import { NT } from '../sim/workpiece.js';

const SHADOW = 2048, REACH = 4600, DEPTH = 6600, PROBE = [300, 1300, 420];
/** Frames that are averaged once the picture stands still. */
export const REFINE = 24;
const halton = (i, b) => { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r - 0.5; };
// orientation of the six cube map faces: right, up and view direction
const FACES = [[0, 0, -1, 0, -1, 0, 1, 0, 0], [0, 0, 1, 0, -1, 0, -1, 0, 0], [1, 0, 0, 0, 0, 1, 0, 1, 0], [1, 0, 0, 0, 0, -1, 0, -1, 0], [1, 0, 0, 0, -1, 0, 0, 0, 1], [-1, 0, 0, 0, -1, 0, 0, 0, -1]];

/** A rigid set of triangles with a model matrix. Children inherit transforms. */
export class Node {
  constructor(name = '') {
    this.name = name; this.local = M4.identity(); this.world = M4.identity();
    this.children = []; this.parent = null; this.mesh = null;
    this.visible = true; this.alpha = 1; this.tint = null; this.shadow = true; this.screen = null;
  }
  add(...n) { for (const c of n) { c.parent?.remove(c); c.parent = this; this.children.push(c); } return this; }
  remove(c) { const i = this.children.indexOf(c); if (i >= 0) this.children.splice(i, 1); c.parent = null; return this; }
  set(...m) { this.local = m.length > 1 ? M4.chain(...m) : m[0]; return this; }
  move(x, y, z) { this.local[12] = x; this.local[13] = y; this.local[14] = z; return this; }
  update(parent) {
    if (parent) M4.mul(parent, this.local, this.world); else this.world.set(this.local);
    for (const c of this.children) c.update(this.world);
  }
  walk(fn) { if (!this.visible) return; fn(this); for (const c of this.children) c.walk(fn); }
}

/**
 * WebGL2 renderer: one PBR über-shader, image based light captured from the
 * workshop itself, a key light with soft shadows in two cascades, half
 * resolution AO and a neutral tone map. A still picture is refined by averaging
 * jittered frames, so quality does not cost anything while things move.
 */
export class Renderer {
  constructor(canvas) {
    const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'high-performance', stencil: false, depth: false });
    if (!gl) throw new Error('WebGL2');
    this.gl = gl; this.canvas = canvas;
    this.hdr = !!gl.getExtension('EXT_color_buffer_float') || !!gl.getExtension('EXT_color_buffer_half_float');
    this.quality = { scale: 1, ao: true, bloom: true, msaa: 4, taps: 12, deep: true };
    this.prog = {
      main: this.#program(S.mainVS, S.mainFS), shadow: this.#program(S.shadowVS, S.shadowFS),
      work: this.#program(S.workVS, S.workFS), workShadow: this.#program(S.workShadowVS, S.shadowFS),
      chip: this.#program(S.chipVS, S.chipFS), chipShadow: this.#program(S.chipShadowVS, S.shadowFS), dot: this.#program(S.dotVS, S.dotFS),
      ao: this.#program(S.quadVS, S.aoFS), aoBlur: this.#program(S.quadVS, S.aoBlurFS), show: this.#program(S.quadVS, S.showFS), post: this.#program(S.quadVS, S.postFS), blur: this.#program(S.quadVS, S.blurFS),
    };
    this.vao0 = gl.createVertexArray();
    this.ubo = gl.createBuffer();
    this.frame = new Float32Array(16 * 3 + 4 * 17);
    gl.bindBuffer(gl.UNIFORM_BUFFER, this.ubo);
    gl.bufferData(gl.UNIFORM_BUFFER, this.frame.byteLength, gl.DYNAMIC_DRAW);
    gl.bindBufferBase(gl.UNIFORM_BUFFER, 0, this.ubo);
    this.sun = V3.norm([-0.42, 0.86, 0.5]);
    this.sunPower = 2.2; this.exposure = 0.96;
    this.lamp = [0, 0, 0, 0];
    this.#shadowMap(); this.#environment();
    this.view = M4.identity(); this.proj = M4.identity(); this.vp = M4.identity(); this.eye = [0, 0, 0];
    this.works = []; this.chips = null; this.dots = null;
    this.stats = { calls: 0, tris: 0 };
    this.room = null; this.probed = false; this.tick = 0; this.at = [350, 900, 0]; this.dist = 2500;
  }

  #program(vs, fs) {
    const gl = this.gl, p = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
      const s = gl.createShader(type);
      gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(p, s);
      p.src ??= []; p.src.push(s);
    }
    gl.linkProgram(p);
    return { p, u: null, shaders: p.src };
  }
  /** Compile status is only read on first use so the driver can work in parallel. */
  #use(pr) {
    const gl = this.gl;
    if (!pr.u) {
      if (!gl.getProgramParameter(pr.p, gl.LINK_STATUS)) throw new Error(pr.shaders.map((s) => gl.getShaderInfoLog(s)).join('\n') + gl.getProgramInfoLog(pr.p));
      pr.u = {};
      const n = gl.getProgramParameter(pr.p, gl.ACTIVE_UNIFORMS);
      for (let i = 0; i < n; i++) { const a = gl.getActiveUniform(pr.p, i); pr.u[a.name.replace('[0]', '')] = gl.getUniformLocation(pr.p, a.name); }
      const b = gl.getUniformBlockIndex(pr.p, 'Frame');
      if (b !== gl.INVALID_INDEX) gl.uniformBlockBinding(pr.p, b, 0);
      gl.useProgram(pr.p);
      for (const [name, unit] of [['uEnv', 0], ['uShadowMap', 1], ['uAtlas', 2], ['uScreen', 3], ['uMap', 4], ['uAttr', 5], ['uShadowRaw', 6]]) if (pr.u[name]) gl.uniform1i(pr.u[name], unit);
    }
    gl.useProgram(pr.p);
    return pr.u;
  }

  mesh(builder) {
    const gl = this.gl, d = builder.data ? builder.data() : builder;
    const vao = gl.createVertexArray(), vb = gl.createBuffer(), ib = gl.createBuffer();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bufferData(gl.ARRAY_BUFFER, d.vertices, gl.STATIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, d.indices, gl.STATIC_DRAW);
    const a = (i, n, t, norm, off) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, t, norm, 28, off); };
    a(0, 3, gl.FLOAT, false, 0); a(1, 4, gl.BYTE, true, 12); a(2, 4, gl.UNSIGNED_BYTE, true, 16);
    gl.enableVertexAttribArray(3); gl.vertexAttribIPointer(3, 4, gl.UNSIGNED_BYTE, 28, 20);
    a(4, 2, gl.UNSIGNED_SHORT, true, 24);
    gl.bindVertexArray(null);
    return { vao, vb, ib, count: d.count, lo: d.lo, hi: d.hi };
  }
  freeMesh(m) { if (!m) return; const gl = this.gl; gl.deleteVertexArray(m.vao); gl.deleteBuffer(m.vb); gl.deleteBuffer(m.ib); }

  /** Canvas backed texture. Call again with the same handle to update it. */
  canvasTexture(canvas, tex, mip = true) {
    const gl = this.gl;
    const fresh = !tex; tex ??= gl.createTexture();
    gl.activeTexture(gl.TEXTURE7);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    if (fresh) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
    else gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    if (mip) gl.generateMipmap(gl.TEXTURE_2D);
    if (fresh) {
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mip ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      const e = gl.getExtension('EXT_texture_filter_anisotropic');
      if (e) gl.texParameterf(gl.TEXTURE_2D, e.TEXTURE_MAX_ANISOTROPY_EXT, 16);
    }
    return tex;
  }

  #shadowMap() {
    const gl = this.gl, A = gl.TEXTURE_2D_ARRAY;
    this.shadowTex = gl.createTexture();
    gl.bindTexture(A, this.shadowTex);
    gl.texStorage3D(A, 1, gl.DEPTH_COMPONENT24, SHADOW, SHADOW, 2);
    // two ways to read it: compared and filtered, or the plain depth of the blocker
    this.shadowSampler = [gl.LINEAR, gl.NEAREST].map((f, raw) => {
      const q = gl.createSampler();
      for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.samplerParameteri(q, k, f);
      for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.samplerParameteri(q, k, gl.CLAMP_TO_EDGE);
      if (!raw) gl.samplerParameteri(q, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
      return q;
    });
    this.shadowFbo = [0, 1].map((i) => {
      const f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f);
      gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, this.shadowTex, 0, i);
      gl.drawBuffers([gl.NONE]); gl.readBuffer(gl.NONE); return f;
    });
  }
  #bindShadow(on) {
    const gl = this.gl;
    for (const [unit, q] of [[1, 0], [6, 1]]) { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D_ARRAY, on ? this.shadowTex : null); gl.bindSampler(unit, on ? this.shadowSampler[q] : null); }
  }

  #cube(size, mips) {
    const gl = this.gl, t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_CUBE_MAP, t);
    gl.texStorage2D(gl.TEXTURE_CUBE_MAP, mips, gl.RGBA16F, size, size);
    gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    return t;
  }

  /**
   * Photograph the room from the place of the machine and light everything with
   * that picture. `box` = {x, y, z} holds the walls, so reflections line up.
   */
  probe(root, box) {
    const gl = this.gl, size = 512, src = this.#cube(size, 10), fbo = gl.createFramebuffer(), depth = gl.createRenderbuffer();
    root.update(null);
    this.room = [[box.x[0], 0, box.z[0]], [box.x[1], box.y, box.z[1]]];
    const solid = []; root.walk((n) => { if (n.mesh) { bounds(n); if (n.alpha === 1) solid.push(n); } });
    const keep = this.vp; this.eye = PROBE;
    this.#shadows(solid, true);
    gl.bindRenderbuffer(gl.RENDERBUFFER, depth); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, size, size);
    gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.disable(gl.BLEND);
    const near = 60, far = 12000, z = (far + near) / (far - near);
    FACES.forEach((m, f) => {
      const row = (i) => [m[i * 3], m[i * 3 + 1], m[i * 3 + 2]], [a, b, c] = [row(0), row(1), row(2)], t = (v) => -V3.dot(v, PROBE);
      this.vp = Float32Array.from([0, 1, 2, 3].flatMap((i) => (i < 3 ? [a[i], b[i], c[i] * z, c[i]] : [t(a), t(b), t(c) * z - (2 * far * near) / (far - near), t(c)])));
      this.#frame(0, true);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_CUBE_MAP_POSITIVE_X + f, src, 0);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depth);
      gl.viewport(0, 0, size, size); gl.clearColor(0.5, 0.5, 0.5, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      this.#textures(); const u = this.#use(this.prog.main);
      for (const n of solid) this.#draw(n, u, true);
    });
    this.#bindShadow(false); gl.deleteFramebuffer(fbo); gl.deleteRenderbuffer(depth);
    gl.deleteTexture(this.envTex); this.#light(src, size, 10, 0.62);
    this.vp = keep; this.probed = true;
  }

  /** Procedural studio: lights the photograph of the room. */
  #environment() {
    const gl = this.gl, size = 128, mips = 8, src = this.#cube(size, mips), fbo = gl.createFramebuffer(), env = this.#program(S.quadVS, S.envFS);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo); gl.bindVertexArray(this.vao0); gl.disable(gl.DEPTH_TEST); gl.viewport(0, 0, size, size);
    const u = this.#use(env);
    FACES.forEach((m, f) => { gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_CUBE_MAP_POSITIVE_X + f, src, 0); gl.uniformMatrix3fv(u.uFace, false, m); gl.drawArrays(gl.TRIANGLES, 0, 3); });
    gl.deleteFramebuffer(fbo); this.#light(src, size, mips, 0);
  }

  /** Prefilter a cube map for reflections and derive the diffuse light. `level` sets the mean brightness from above. */
  #light(src, size, levels, level) {
    const gl = this.gl, faces = FACES, mips = 7, out = size, dst = this.#cube(out, mips), fbo = gl.createFramebuffer(), pre = (this.pre ??= this.#program(S.quadVS, S.prefilterFS));
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo); gl.bindVertexArray(this.vao0); gl.disable(gl.DEPTH_TEST);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_CUBE_MAP, src); gl.generateMipmap(gl.TEXTURE_CUBE_MAP);
    // diffuse: project a tiny version on spherical harmonics
    const sh = Array.from({ length: 9 }, () => [0, 0, 0]); let W = 0;
    const lvl = levels - 5, n = size >> lvl, px = new Float32Array(n * n * 4);
    for (let f = 0; f < 6; f++) {
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_CUBE_MAP_POSITIVE_X + f, src, lvl);
      gl.readPixels(0, 0, n, n, gl.RGBA, gl.FLOAT, px);
      const M = faces[f];
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
        const a = ((x + 0.5) / n) * 2 - 1, b = ((y + 0.5) / n) * 2 - 1, l = Math.hypot(a, b, 1), w = 1 / l ** 3;
        const d = [0, 1, 2].map((k) => (M[k] * a + M[3 + k] * b + M[6 + k]) / l);
        const B = [0.282095, 0.488603 * d[1], 0.488603 * d[2], 0.488603 * d[0], 1.092548 * d[0] * d[1], 1.092548 * d[1] * d[2], 0.315392 * (3 * d[2] ** 2 - 1), 1.092548 * d[0] * d[2], 0.546274 * (d[0] ** 2 - d[1] ** 2)];
        const o = (y * n + x) * 4; W += w;
        for (let i = 0; i < 9; i++) for (let c = 0; c < 3; c++) sh[i][c] += px[o + c] * B[i] * w;
      }
    }
    // convolution with the cosine lobe, basis constants folded in, divided by pi
    const A = [1, 2 / 3, 2 / 3, 2 / 3, 0.25, 0.25, 0.25, 0.25, 0.25], K = [0.282095, 0.488603, 0.488603, 0.488603, 1.092548, 1.092548, 0.315392, 1.092548, 0.546274];
    const k = (4 * Math.PI) / W, up = [0, 1, 2].map((c) => (sh[0][c] * K[0] + sh[1][c] * A[1] * K[1]) * k), gain = level ? level / (up[0] * 0.3 + up[1] * 0.6 + up[2] * 0.1) : 1;
    this.sh = sh.map((v, i) => v.map((q) => q * k * A[i] * K[i] * (level ? gain : 0.72)));
    const u = this.#use(pre); gl.uniform1i(u.uSrc, 0); gl.uniform1f(u.uGain, gain);
    for (let m = 0; m < mips; m++) {
      gl.uniform1f(u.uCount, [8, 32, 64][m] ?? 96); gl.uniform1f(u.uRough, Math.max(0.03, (m / (mips - 1)) ** 2)); gl.viewport(0, 0, out >> m, out >> m);
      for (let f = 0; f < 6; f++) { gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_CUBE_MAP_POSITIVE_X + f, dst, m); gl.uniformMatrix3fv(u.uFace, false, faces[f]); gl.drawArrays(gl.TRIANGLES, 0, 3); }
    }
    gl.deleteTexture(src); gl.deleteFramebuffer(fbo);
    this.envTex = dst; this.envMips = mips - 1;
  }

  resize(w, h) {
    const q = this.quality;
    const W = Math.max(2, Math.round(w * q.scale)), H = Math.max(2, Math.round(h * q.scale));
    if (this.w === W && this.h === H && this.msaa === q.msaa && this.deep === q.deep) return false;
    const gl = this.gl;
    this.canvas.width = W; this.canvas.height = H;
    this.w = W; this.h = H; this.msaa = q.msaa; this.deep = q.deep;
    for (const t of this.targets ?? []) t();
    const free = this.targets = [];
    const fmt = !this.hdr ? gl.RGBA8 : q.deep ? gl.RGBA16F : gl.R11F_G11F_B10F, wide = this.hdr ? gl.RGBA16F : gl.RGBA8;
    const samples = Math.min(q.msaa, gl.getInternalformatParameter(gl.RENDERBUFFER, fmt, gl.SAMPLES)?.[0] ?? 0);
    const rb = (f) => { const r = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, r); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, f, W, H); free.push(() => gl.deleteRenderbuffer(r)); return r; };
    const tex = (f, w2, h2, filter) => {
      const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE7); gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, 1, f, w2, h2);
      for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, filter);
      for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE);
      free.push(() => gl.deleteTexture(t)); return t;
    };
    const fb = (fn) => { const f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); fn(); free.push(() => gl.deleteFramebuffer(f)); return f; };
    const c = rb(fmt), d = rb(gl.DEPTH_COMPONENT24);
    this.msFbo = fb(() => { gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, c); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, d); });
    this.colorTex = tex(fmt, W, H, gl.LINEAR); this.depthTex = tex(gl.DEPTH_COMPONENT24, W, H, gl.NEAREST);
    this.resFbo = fb(() => { gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.colorTex, 0); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, this.depthTex, 0); });
    this.aoSize = [Math.ceil(W / 2), Math.ceil(H / 2)]; this.blSize = [Math.ceil(W / 4), Math.ceil(H / 4)];
    const target = (f, size, filter) => { const t = tex(f, ...size, filter); return { t, f: fb(() => gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0)) }; };
    this.ao = [0, 1].map(() => target(this.hdr ? gl.RG16F : gl.RGBA8, this.aoSize, gl.NEAREST));
    this.bl = [0, 1].map(() => target(fmt, this.blSize, gl.LINEAR));
    this.sum = target(wide, [W, H], gl.NEAREST);
    return true;
  }

  camera(eye, at, fov, near = 25, far = 24000, shift = [0, 0]) {
    this.eye = eye; this.at = at; this.dist = V3.len(V3.sub(eye, at)); this.near = near; this.far = far;
    this.proj = M4.perspective(fov, this.w / this.h, near, far);
    this.proj[8] = shift[0]; this.proj[9] = shift[1]; // off-centre when a sheet covers part of the picture
    this.view = M4.lookAt(eye, at); this.vp = M4.mul(this.proj, this.view); this.inv = null;
  }
  /** World space ray through a canvas position in CSS pixels. */
  ray(x, y, w, h) {
    this.inv ??= M4.invert(this.vp);
    const nx = (x / w) * 2 - 1, ny = 1 - (y / h) * 2;
    const p = M4.project(this.inv, [nx, ny, 1]).slice(0, 3);
    return { o: this.eye, d: V3.norm(V3.sub(p, this.eye)) };
  }

  /** Shared uniforms of a pass. `raw` writes plain light for the room picture. */
  #frame(time, raw = false) {
    const gl = this.gl, f = this.frame, q = this.quality, [lo, hi] = this.room ?? [[0, 0, 0], [0, 0, 0]];
    f.set(this.vp, 0); this.shadowVP.forEach((m, i) => f.set(m, 16 + i * 16));
    f.set([...this.eye, time % 1000], 48); f.set([...this.sun, this.sunPower], 52);
    this.sh.forEach((v, i) => f.set([...v, 0], 56 + i * 4));
    f.set(raw ? [0, 0, 0, 0] : this.lamp, 92); f.set([raw ? 1 : 0, this.envMips, raw ? 3.2 : 1, raw ? 1.6 : 1], 96);
    f.set([...PROBE, this.probed ? 1 : 0], 100); f.set([...lo, raw ? 24 : q.taps], 104); f.set([...hi, this.tick], 108); f.set([this.near0, REACH, DEPTH, SHADOW], 112);
    gl.bindBuffer(gl.UNIFORM_BUFFER, this.ubo); gl.bufferSubData(gl.UNIFORM_BUFFER, 0, f);
  }
  #textures() {
    const gl = this.gl;
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_CUBE_MAP, this.envTex); this.#bindShadow(true);
    gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, this.atlas);
  }

  /** Depth from the key light: a sharp map around the subject and a coarse one of the whole room. */
  #shadows(solid, far) {
    const gl = this.gl;
    const dist = Math.max(260, Math.min(1700, this.dist * 0.62)), size = this.near0 = 2 ** (Math.ceil(Math.log2(dist) * 4) / 4), step = (size * 2) / SHADOW;
    const maps = [[this.at, size], [[200, 900, 500], REACH]];
    this.shadowVP = maps.map(([c, r]) => {
      const v = M4.lookAt(V3.add(c, V3.mul(this.sun, 3000)), c), s = step * 8, p = V3.dot([v[0], v[4], v[8]], c), q = V3.dot([v[1], v[5], v[9]], c);
      // move in whole texels, otherwise edges crawl with the camera
      const m = M4.ortho(-r, r, -r, r, 100, 100 + DEPTH); if (r === size) { m[12] += (p - Math.round(p / s) * s) / r; m[13] += (q - Math.round(q / s) * s) / r; }
      return M4.mul(m, v);
    });
    this.#frame(0);
    this.#bindShadow(false); gl.viewport(0, 0, SHADOW, SHADOW); gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.disable(gl.BLEND);
    for (const i of far ? [0, 1] : [0]) {
      const m = this.shadowVP[i], r = maps[i][1];
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowFbo[i]); gl.clear(gl.DEPTH_BUFFER_BIT);
      let u = this.#use(this.prog.shadow); gl.uniform1i(u.uLayer, i);
      for (const n of solid) if (n.shadow) { const p = M4.point(m, n.mid), k = 1 + n.rad / r; if (Math.abs(p[0]) < k && Math.abs(p[1]) < k) this.#draw(n, u); }
      if (this.probed) {
        u = this.#use(this.prog.workShadow); gl.uniform1i(u.uLayer, i); this.#works(this.prog.workShadow, true);
        if (!i && this.chips?.count) { u = this.#use(this.prog.chipShadow); gl.uniform1i(u.uLayer, i); this.#instanced(this.prog.chipShadow, this.chips, gl.TRIANGLE_STRIP, 96); }
      }
    }
  }

  /** Draw a frame. `still` counts the frames since the picture last changed; they are averaged. */
  render(root, time, still = 0) {
    const gl = this.gl;
    root.update(null);
    const jx = this.proj[8], jy = this.proj[9], view = this.vp;
    this.tick = still; // same noise in every moving frame, otherwise it shimmers
    if (still) { this.proj[8] += (halton(still, 2) * 2) / this.w; this.proj[9] += (halton(still, 3) * 2) / this.h; this.vp = M4.mul(this.proj, this.view); }
    const solid = [], clear = [], all = [], v = this.vp;
    // side planes of the view, nothing outside is drawn
    const planes = [[0, 1], [0, -1], [1, 1], [1, -1]].map(([i, s]) => { const p = [0, 1, 2, 3].map((k) => v[k * 4 + 3] + s * v[k * 4 + i]), l = Math.hypot(p[0], p[1], p[2]); return p.map((q) => q / l); });
    root.walk((n) => {
      if (!n.mesh) return; bounds(n); const glass = n.alpha > 0 && n.alpha < 1; if (!glass) all.push(n);
      for (const p of planes) if (V3.dot(p, n.mid) + p[3] < -n.rad) return;
      (glass ? clear : solid).push(n);
    });
    this.stats.calls = 0; this.stats.tris = 0;
    this.count = (this.count ?? -1) + 1;
    this.#shadows(all, this.count % 12 === 0 || still === 1);
    this.#frame(time);
    gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.disable(gl.BLEND);

    // main pass
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.msFbo); gl.viewport(0, 0, this.w, this.h);
    gl.clearColor(0.62, 0.65, 0.68, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    this.#textures();
    let u = this.#use(this.prog.main);
    for (const n of solid) this.#draw(n, u, true);
    this.#works(this.prog.work, false);
    if (this.chips?.count) this.#instanced(this.prog.chip, this.chips, gl.TRIANGLE_STRIP, 96);
    if (clear.length) {
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
      u = this.#use(this.prog.main);
      clear.sort((a, b) => dist(b, this.eye) - dist(a, this.eye));
      for (const n of clear) this.#draw(n, u, true);
    }
    if (this.dots?.count) {
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
      u = this.#use(this.prog.dot); gl.uniform2f(u.uView, this.proj[0], this.proj[5]);
      this.#instanced(this.prog.dot, this.dots, gl.TRIANGLE_STRIP, 4);
    }
    gl.disable(gl.BLEND); gl.depthMask(true);

    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, this.msFbo); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, this.resFbo);
    gl.blitFramebuffer(0, 0, this.w, this.h, 0, 0, this.w, this.h, gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT, gl.NEAREST);
    this.#bindShadow(false);
    this.#post(still);
    this.proj[8] = jx; this.proj[9] = jy; this.vp = view;
  }

  #draw(n, u, full) {
    const gl = this.gl;
    gl.uniformMatrix4fv(u.uModel, false, n.world);
    if (full) {
      const t = n.tint; gl.uniform4f(u.uTint, t?.[0] ?? 0, t?.[1] ?? 0, t?.[2] ?? 0, t?.[3] ?? 0);
      gl.uniform1f(u.uAlpha, n.alpha);
      if (n.screen) { gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, n.screen); }
    }
    gl.bindVertexArray(n.mesh.vao); gl.drawElements(gl.TRIANGLES, n.mesh.count, gl.UNSIGNED_INT, 0);
    this.stats.calls++; this.stats.tris += n.mesh.count / 3;
  }
  #works(prog, shadow) {
    const gl = this.gl;
    if (!this.works.length) return;
    const u = this.#use(prog);
    for (const w of this.works) {
      if (!w.rings || !w.visible) continue;
      gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_2D, w.map); gl.activeTexture(gl.TEXTURE5); gl.bindTexture(gl.TEXTURE_2D, w.attr);
      gl.uniformMatrix4fv(u.uModel, false, w.world); gl.uniform4f(u.uGrid, w.part.n, NT, w.part.dz, 0);
      if (!shadow) {
        const l = w.part.mat.look;
        gl.uniform4f(u.uRaw, ...l.raw, l.rawRough); gl.uniform4f(u.uCut, ...l.cut, l.cutRough); gl.uniform4f(u.uRaw2, l.rawMetal, l.rust, w.blur ?? 0, w.part.seed);
      }
      gl.bindVertexArray(w.vao); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, (S.WORK_SEG + 1) * 2, w.rings);
      this.stats.calls++; this.stats.tris += w.rings * S.WORK_SEG * 2;
    }
  }
  /** Instance buffer with `n` vec4 attributes. */
  instances(max, n) {
    const gl = this.gl, vao = gl.createVertexArray(), buf = gl.createBuffer();
    gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, max * n * 16, gl.DYNAMIC_DRAW);
    for (let i = 0; i < n; i++) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 4, gl.FLOAT, false, n * 16, i * 16); gl.vertexAttribDivisor(i, 1); }
    gl.bindVertexArray(null);
    return { vao, buf, data: new Float32Array(max * n * 4), count: 0, n };
  }
  uploadInstances(b, count) { const gl = this.gl; b.count = count; if (!count) return; gl.bindBuffer(gl.ARRAY_BUFFER, b.buf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, b.data, 0, count * b.n * 4); }
  #instanced(prog, b, mode, verts) {
    const gl = this.gl; this.#use(prog); gl.bindVertexArray(b.vao); gl.drawArraysInstanced(mode, 0, verts, b.count);
    this.stats.calls++; this.stats.tris += b.count * (verts - 2);
  }

  #post(still) {
    const gl = this.gl, q = this.quality;
    gl.disable(gl.DEPTH_TEST); gl.bindVertexArray(this.vao0);
    const bind = (unit, t) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t); }, quad = () => gl.drawArrays(gl.TRIANGLES, 0, 3);
    const ao = q.ao && this.hdr, proj = [this.proj[0], this.proj[5], this.near, this.far];
    if (ao) {
      gl.viewport(0, 0, ...this.aoSize); gl.bindFramebuffer(gl.FRAMEBUFFER, this.ao[0].f);
      let u = this.#use(this.prog.ao); bind(4, this.depthTex); gl.uniform1i(u.uDepth, 4); gl.uniform4f(u.uProj, ...proj); gl.uniform4f(u.uShift, this.proj[8], this.proj[9], still, 0); quad();
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.ao[1].f); u = this.#use(this.prog.aoBlur); bind(4, this.ao[0].t); gl.uniform1i(u.uAO, 4); quad();
    }
    if (q.bloom) {
      const u = this.#use(this.prog.blur); gl.uniform1i(u.uSrc, 4); gl.viewport(0, 0, ...this.blSize);
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.bl[0].f); bind(4, this.colorTex); gl.uniform4f(u.uD, 1.4 / this.blSize[0], 0, 1.6, 0); quad();
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.bl[1].f); bind(4, this.bl[0].t); gl.uniform4f(u.uD, 0, 1.4 / this.blSize[1], 0, 0); quad();
    }
    gl.viewport(0, 0, this.w, this.h); gl.bindFramebuffer(gl.FRAMEBUFFER, this.sum.f);
    if (still) { gl.enable(gl.BLEND); gl.blendColor(0, 0, 0, 1 / still); gl.blendFunc(gl.CONSTANT_ALPHA, gl.ONE_MINUS_CONSTANT_ALPHA); }
    let u = this.#use(this.prog.post); bind(4, this.colorTex); bind(5, this.ao[1].t); bind(6, this.bl[1].t); bind(3, this.depthTex);
    gl.uniform1i(u.uColor, 4); gl.uniform1i(u.uAO, 5); gl.uniform1i(u.uBloom, 6); gl.uniform1i(u.uDepth, 3); gl.uniform4f(u.uProj, ...proj);
    gl.uniform4f(u.uP, this.exposure, ao ? 1 : 0, q.bloom ? 0.08 : 0, 0.12); quad();
    gl.disable(gl.BLEND); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    u = this.#use(this.prog.show); bind(4, this.sum.t); gl.uniform1i(u.uSrc, 4); quad();
    bind(4, null); bind(5, null); bind(3, null); // they are render targets again in the next frame
  }
}
/** Bounding sphere of a node in the room. */
function bounds(n) {
  const m = n.mesh, w = n.world, h = V3.mul(V3.sub(m.hi, m.lo), 0.5);
  n.mid = M4.point(w, V3.lerp(m.lo, m.hi, 0.5)); n.rad = V3.len(h) * Math.max(Math.hypot(w[0], w[1], w[2]), Math.hypot(w[4], w[5], w[6]), Math.hypot(w[8], w[9], w[10]));
}
const dist = (n, e) => { const m = n.mesh, c = M4.point(n.world, [(m.lo[0] + m.hi[0]) / 2, (m.lo[1] + m.hi[1]) / 2, (m.lo[2] + m.hi[2]) / 2]); return V3.len(V3.sub(c, e)); };

/** GPU mirror of a workpiece: height map textures plus adaptive ring list. */
export class WorkView {
  constructor(r, part) {
    const gl = this.gl = r.gl; this.r = r; this.part = part; this.visible = true; this.world = M4.identity(); this.version = -1; this.rings = 0; this.blur = 0;
    const tex = (fmt) => { const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE7); gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, 1, fmt, part.n, NT);
      for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.NEAREST); return t; };
    this.map = tex(gl.RG32F); this.attr = tex(gl.RGBA8);
    this.buf = gl.createBuffer(); this.vao = gl.createVertexArray(); this.cap = 0;
    part.dirty = [0, part.n]; part.version++;
    r.works.push(this);
  }
  free() { const gl = this.gl; gl.deleteTexture(this.map); gl.deleteTexture(this.attr); gl.deleteBuffer(this.buf); gl.deleteVertexArray(this.vao); this.r.works.splice(this.r.works.indexOf(this), 1); }
  sync() {
    const p = this.part, gl = this.gl;
    if (this.version === p.version) return false;
    this.version = p.version;
    if (p.dirty) {
      const [a, b] = p.dirty, w = Math.min(p.n, b) - a;
      if (w > 0) {
        gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.pixelStorei(gl.UNPACK_ROW_LENGTH, p.n); gl.pixelStorei(gl.UNPACK_SKIP_PIXELS, a);
        gl.activeTexture(gl.TEXTURE7);
        gl.bindTexture(gl.TEXTURE_2D, this.map); gl.texSubImage2D(gl.TEXTURE_2D, 0, a, 0, w, NT, gl.RG, gl.FLOAT, p.R);
        gl.bindTexture(gl.TEXTURE_2D, this.attr); gl.texSubImage2D(gl.TEXTURE_2D, 0, a, 0, w, NT, gl.RGBA, gl.UNSIGNED_BYTE, p.attr);
        gl.pixelStorei(gl.UNPACK_ROW_LENGTH, 0); gl.pixelStorei(gl.UNPACK_SKIP_PIXELS, 0); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
      }
      p.dirty = null;
    }
    this.#rings();
    return true;
  }
  /** Split the contour in as few conical rings as the shape allows. */
  #rings() {
    const p = this.part, { n, dz, R } = p, rows = [0, 13, 29, 47, 60].map((t) => t * n * 2), out = [];
    const has = (i) => { if (i < 0 || i >= n) return false; for (const o of rows) if (R[o + i * 2] - R[o + i * 2 + 1] > 1e-3) return true; return false; };
    const face = (i, dir, ca, sa, cb, sb) => out.push(i * dz, ca, sa, dir, i * dz, cb, sb, dir);
    const jump = (i, ch) => { for (const o of rows) if (Math.abs(R[o + (i + 1) * 2 + ch] - R[o + i * 2 + ch]) <= Math.max(0.1, 2.6 * dz)) return false; return true; };
    const run = (a, b, ch) => {
      let i = a;
      while (i < b) {
        // greedy: extend while every sampled line stays within tolerance
        const lo = rows.map(() => -1e9), hi = rows.map(() => 1e9); let j = i + 1, last = i;
        const max = Math.min(b, i + 900);
        for (; j <= max; j++) {
          if (j < b && jump(j - 1, ch)) { last = j - 1; break; }
          if (j === b) { last = b - 1; break; }
          let ok = true;
          for (let k = 0; k < rows.length; k++) { const o = rows[k] + ch, r0 = R[o + i * 2], s = (R[o + j * 2] - r0) / (j - i), t = 0.03 / (j - i); if (s > hi[k] || s < lo[k]) { ok = false; break; } hi[k] = Math.min(hi[k], s + t); lo[k] = Math.max(lo[k], s - t); }
          if (!ok) break;
          last = j;
        }
        const end = last >= b - 1 || jump(last, ch);
        const zb = end ? last + 1 : last;
        out.push(i * dz, i, ch, 0, zb * dz, last, ch, 0);
        if (end && last < b - 1) face(last + 1, (R[last * 2 + ch] > R[(last + 1) * 2 + ch] ? 1 : -1) * (ch ? -1 : 1), last, ch, last + 1, ch);
        i = end ? last + 1 : Math.max(last, i + 1);
      }
    };
    for (let i = 0; i < n;) {
      if (!has(i)) { i++; continue; }
      let e = i; while (has(e + 1)) e++;
      face(i, -1, i, 1, i, 0); run(i, e + 1, 0); face(e + 1, 1, e, 0, e, 1);
      let hole = false; for (let k = i; k <= e && !hole; k += 4) hole = R[k * 2 + 1] > 0.05;
      if (hole) run(i, e + 1, 1);
      i = e + 1;
    }
    const gl = this.gl, data = Float32Array.from(out); this.rings = out.length / 8;
    gl.bindVertexArray(this.vao); gl.bindBuffer(gl.ARRAY_BUFFER, this.buf);
    if (data.byteLength > this.cap) {
      this.cap = Math.ceil(data.byteLength * 1.5); gl.bufferData(gl.ARRAY_BUFFER, this.cap, gl.DYNAMIC_DRAW);
      for (let i = 0; i < 2; i++) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 4, gl.FLOAT, false, 32, i * 16); gl.vertexAttribDivisor(i, 1); }
    }
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, data); gl.bindVertexArray(null);
  }
}

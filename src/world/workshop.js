import { M4 } from '../core/math.js';
import { MAT, PAT, mat } from '../gfx/builder.js';
import { Node } from '../gfx/renderer.js';
import { twist } from '../machines/parts.js';
import { MATERIALS } from '../sim/materials.js';

const { translate: T, rotX, rotY, rotZ } = M4, HALF = Math.PI / 2;
const WALL = mat(0xe0dfda, 0.8, 0, PAT.wall), FRAME = mat(0x3d4348, 0.45, 0.2, PAT.paint), STEELBLUE = mat(0x2f4a5f, 0.42, 0, PAT.paint), OAK = mat(0xc6a27c, 0.5, 0, PAT.wood), LOCKER = mat(0xd5d8d8, 0.4, 0, PAT.paint);
export const ROOM = { x: [-3900, 4300], z: [-2300, 3300], y: 3300 };

/** Fixed places of the workshop, used for camera stations and picking. */
export const PLACES = { rack: [-2350, 0, -1820], cabinet: [2500, 0, -1880], bench: [3700, 0, 350], bin: [3480, 900, 1250] };

export class Workshop {
  constructor(kit) {
    this.kit = kit; this.root = new Node('workshop'); this.controls = []; this.slots = [];
    this.#room(); this.#rack(); this.#cabinet(); this.#bench(); this.#details();
  }
  ctrl(id, node, lo, hi, extra = {}) { this.controls.push({ id, node, lo, hi, kind: 'place', ...extra }); }

  #room() {
    const { x: [x0, x1], z: [z0, z1], y: h } = ROOM, k = this.kit, W = x1 - x0;
    const floor = k.node('floor', (b) => { b.mat(mat(0xa5a8a7, 0.4, 0, PAT.floor)).boxAt(x0, -20, z0, W, 20, z1 - z0, 0.1); });
    floor.shadow = false;
    const shell = k.node('shell', (b) => {
      b.mat(WALL);
      // back wall with three window openings
      const wins = [[-2900, -1500], [-700, 1100], [1900, 3300]], lo = 1500, hi = 2750;
      b.boxAt(x0, 0, z0 - 200, W, lo, 200, 0.1); b.boxAt(x0, hi, z0 - 200, W, h - hi, 200, 0.1);
      let x = x0; for (const [a, c] of [...wins, [x1, x1]]) { b.boxAt(x, lo - 2, z0 - 200, a - x, hi - lo + 4, 199.5, 0.1); x = c; }
      b.boxAt(x0 - 200, 0, z0 - 200, 200, h, z1 - z0 + 200, 0.1); b.boxAt(x1, 0, z0 - 200, 200, h, z1 - z0 + 200, 0.1); b.boxAt(x0 - 200, 0, z1, W + 400, h, 200, 0.1);
      b.mat({ ...mat(0xf0f0ec, 0.85), pat: PAT.emissive, aux: 2 }).boxAt(x0, h, z0, W, 60, z1 - z0, 0.1);
      b.mat(mat(0x5d666c, 0.6, 0, PAT.paint)); for (const z of [z0 + 3]) b.boxAt(x0, 0, z - 3, W, 140, 8, 1); b.boxAt(x0, 0, z0, 8, 140, z1 - z0, 1); b.boxAt(x1 - 8, 0, z0, 8, 140, z1 - z0, 1);
      for (const [a, c] of wins) {
        b.mat(FRAME); const n = 3;
        for (let i = 0; i <= n; i++) b.boxAt(a + ((c - a) * i) / n - 18, lo, z0 - 110, 36, hi - lo, 50, 3);
        for (const y of [lo, (lo + hi) / 2 + 180, hi - 36]) b.boxAt(a, y, z0 - 108, c - a, 36, 46, 3);
        b.mat(mat(0xffffff, 0.2, 0, PAT.sky)).boxAt(a, lo, z0 - 190, c - a, hi - lo, 4, 0.1);
        b.mat(MAT.white).boxAt(a - 40, lo - 40, z0 - 60, c - a + 80, 40, 120, 5);
      }
      // ceiling beams, ducts and lights
      b.mat(mat(0xc4c8c8, 0.6, 0, PAT.paint)); for (let bx = x0 + 700; bx < x1; bx += 1500) { b.boxAt(bx, h - 190, z0, 20, 190, z1 - z0, 1); b.boxAt(bx - 60, h - 200, z0, 140, 16, z1 - z0, 1); }
      b.mat(mat(0xb9bdc0, 0.35, 0.8)); b.push(T(0, h - 340, z0 + 420)); b.cyl(x0, x1, 130, 28, 1); for (let q = x0 + 400; q < x1; q += 900) b.cyl(q, q + 18, 137, 28, 2); b.pop();
      for (const z of [-900, 700]) for (const q of [-2200, 300, 2800]) { b.mat(MAT.white).boxAt(q - 800, h - 330, z - 85, 1600, 60, 170, 8); b.mat({ ...mat(0xffffff, 0.5), pat: PAT.emissive, aux: 38 }).boxAt(q - 780, h - 334, z - 68, 1560, 6, 136, 1); b.mat(MAT.dark); for (const e of [-600, 600]) b.at(q + e, h - 270, z, () => b.cylY(0, 270, 3, 8, 0)); }
      // conduit to the machine
      b.mat(MAT.satin).rod([[-620, h, z0 + 30], [-620, 10, z0 + 30]], 14, 12); b.mat(LOCKER).boxAt(-760, 1250, z0, 280, 380, 130, 8); b.mat(MAT.red).at(-620, 1440, z0 + 130, () => b.cylZ(0, 26, 34, 28, 4));
      // yellow floor marking around the machine
      b.mat(mat(0xe2b714, 0.6)); const m = [-1000, 1900, -720, 1250]; b.boxAt(m[0], -0.5, m[3], m[1] - m[0], 1.4, 70, 0.1); b.boxAt(m[0], -0.5, m[2], 70, 1.4, m[3] - m[2], 0.1); b.boxAt(m[1] - 70, -0.5, m[2], 70, 1.4, m[3] - m[2], 0.1);
    });
    shell.shadow = false;
    // duckboard in front of the machine
    const board = k.node('board', (b) => { b.mat(OAK); for (let i = 0; i < 9; i++) b.boxAt(-420, 22, 560 + i * 66, 1500, 24, 52, 3); b.mat(mat(0x7c5b38, 0.6, 0, PAT.wood)); for (const x of [-360, 0, 360, 720, 1010]) b.boxAt(x, 0, 565, 60, 23, 565, 2); });
    this.root.add(floor, shell, board);
  }

  #rack() {
    const k = this.kit, w = 1900, d = 620, H = 1950, rows = 4, cols = 6;
    this.rack = k.node('rack', (b) => {
      b.mat(STEELBLUE);
      for (const x of [-w / 2, 0 - 25, w / 2 - 50]) for (const z of [-d / 2, d / 2 - 50]) b.boxAt(x, 0, z, 50, H, 50, 3);
      for (let r = 0; r <= rows; r++) { const y = 200 + r * 400; b.mat(mat(0xd98a1f, 0.42, 0, PAT.paint)); b.boxAt(-w / 2, y - 55, d / 2 - 12, w, 55, 16, 3); b.boxAt(-w / 2, y - 55, -d / 2 - 4, w, 55, 16, 3); b.mat(mat(0x8f9497, 0.5, 0.7)).boxAt(-w / 2 + 6, y - 6, -d / 2, w - 12, 8, d, 1); if (r < rows) { b.mat(mat(0x9da2a5, 0.5, 0.6)); for (let c = 1; c < cols; c++) b.boxAt(-w / 2 + (c * w) / cols - 3, y, -d / 2 + 20, 5, 110, d - 40, 1); } }
      b.mat(MAT.white).boxAt(-330, H + 10, d / 2 - 30, 660, 120, 14, 4);
      b.at(0, H + 70, d / 2 - 15.4, () => k.text(b, 'WERKSTOFFLAGER  ·  MATERIAL', 54, { px: 60, weight: 700 }, MAT.white));
    });
    this.rack.set(T(...PLACES.rack)); this.root.add(this.rack);
    for (let r = rows - 1; r >= 0; r--) for (let c = 0; c < cols; c++) {
      const hold = new Node('slot').set(T(-w / 2 + ((c + 0.5) * w) / cols, 204 + r * 400, d / 2 - 40));
      this.rack.add(hold); this.slots.push({ hold, item: null, node: null });
    }
    this.ctrl('rack', this.rack, [-w / 2, 0, -d / 2], [w / 2, H + 100, d / 2 + 10]);
  }
  /** Show bars in the rack. */
  setStock(items) {
    this.slots.forEach((s, i) => {
      const it = items[i] ?? null; if (s.item === it) return;
      if (s.node) { s.hold.remove(s.node); this.kit.r.freeMesh(s.node.mesh); this.controls = this.controls.filter((c) => c.node !== s.node); }
      s.item = it; s.node = null; if (!it) return;
      s.node = this.kit.node('bar', (b) => this.#bars(b, it)); s.hold.add(s.node);
      this.ctrl('bar', s.node, [-140, 0, -Math.min(560, it.l + 30)], [140, Math.max(90, it.d * 2), 20], { kind: 'bar', item: it });
    });
  }
  #bars(b, it) {
    const L = MATERIALS[it.material].look, hex = (c) => c.reduce((a, v) => a * 256 + Math.round(Math.min(1, v) ** (1 / 2.2) * 255), 0), r = it.d / 2;
    const skin = mat(hex(L.raw), L.rawRough, L.rawMetal, L.rawRough > 0.55 ? PAT.cast : PAT.plain), cut = mat(hex(L.cut), 0.42, L.rawMetal > 0.1 ? 1 : 0, PAT.turned, 0);
    const n = Math.max(1, Math.min(it.shape === 'round' ? 5 : 3, Math.floor(270 / (it.d + 6)))), len = Math.min(it.l, 560);
    const one = (x, y) => { b.push(T(x, y, 0), rotY(HALF), rotX(x)); b.mat(skin); const seg = it.shape === 'square' ? 4 : it.shape === 'hex' ? 6 : 36, R = it.shape === 'square' ? r * 1.38 : it.shape === 'hex' ? r * 1.14 : r; if (seg < 30) b.push(rotX(Math.PI / seg - x)); b.cyl(0, len, R, seg, 0.8); b.mat(cut); b.cyl(-0.5, 0.2, R - 1.2, seg, 0.1); if (seg < 30) b.pop(); b.pop(); };
    for (let i = 0; i < n; i++) one((i - (n - 1) / 2) * (it.d + 3), r + 1);
    if (it.shape === 'round') for (let i = 0; i < n - 1; i++) one((i - (n - 2) / 2) * (it.d + 3), r + 1 + it.d * 0.88);
    b.mat(MAT.white).at(0, -34, 50, () => { b.box(230, 40, 2, 1); });
    const t = `${MATERIALS[it.material].name}  ${it.shape === 'round' ? 'Ø' : it.shape === 'hex' ? '⬡' : '□'}${it.d}×${it.l}`;
    b.at(0, -34, 51.2, () => this.kit.text(b, t, 24, { px: 28, weight: 600 }, MAT.white));
  }

  #cabinet() {
    const k = this.kit, w = 1300, H = 1080, d = 560;
    this.cabinet = k.node('cabinet', (b) => {
      b.mat(STEELBLUE).boxAt(-w / 2, 60, -d / 2, w, H - 60, d, 6); b.mat(MAT.black).boxAt(-w / 2 + 20, 0, -d / 2 + 20, w - 40, 62, d - 50, 2);
      for (let c = 0; c < 2; c++) for (let i = 0; i < 6; i++) { const y = 100 + i * 158, x = -w / 2 + 16 + (c * w) / 2; b.mat(LOCKER).boxAt(x, y, d / 2 - 6, w / 2 - 32, 148, 16, 4); b.mat(MAT.alu).boxAt(x + 40, y + 108, d / 2 + 8, w / 2 - 112, 22, 16, 5); }
      b.mat(OAK).boxAt(-w / 2 - 20, H, -d / 2 - 10, w + 40, 40, d + 40, 4);
      b.mat(mat(0x3c4146, 0.5, 0.2, PAT.mesh)).boxAt(-w / 2, H + 120, -d / 2 - 10, w, 900, 14, 3); b.mat(FRAME).boxAt(-w / 2 - 20, H + 100, -d / 2 - 14, w + 40, 24, 24, 3).boxAt(-w / 2 - 20, H + 1010, -d / 2 - 14, w + 40, 24, 24, 3);
      // tools on the board
      const y0 = H + 180, z = -d / 2 + 12;
      for (let i = 0; i < 9; i++) { b.push(T(-560 + i * 62, y0 + 610, z + 12), rotZ(-HALF)); const R = 4 + i * 1.3, L = 150 + (i % 5) * 32; b.mat(i < 4 ? mat(0x6a6055, 0.35, 0.9) : MAT.satin).cyl(0, L * 0.38, R, 18, 1); twist(b, L, L * 0.36, R); b.mat(MAT.dark).boxAt(12, -R - 4, -12, 9, R * 2 + 8, 11, 1); b.pop(); }
      for (let i = 0; i < 6; i++) b.at(60 + i * 92, y0 + 640, z + 5, () => wrench(b, 11 + i * 2.6, 200 + i * 30));
      b.mat(MAT.satin).at(-420, y0 + 130, z + 20, () => b.push(rotY(HALF)).torus(100, 8, 40, 10).pop()); b.at(-150, y0 + 130, z + 20, () => { b.cylZ(-10, 14, 105, 48, 2); b.mat(MAT.dark).cylZ(14, 15, 26, 28, 0.2); });
      for (let i = 0; i < 3; i++) { b.push(T(130 + i * 150, y0 + 210, z + 26)); b.mat(mat(0xc27b2f, 0.5)).cylY(0, 0.1, 1, 6, 0); b.mat(OAK).cylY(-210, -20, 13, 14, 2); b.mat([MAT.dark, mat(0xd8a24e, 0.5), MAT.brass][i]).push(rotZ(0)); b.cyl(-48, 48, 19, 26, 3); b.pop(); b.pop(); }
      // holders standing on the top
      for (let i = 0; i < 8; i++) { const x = -540 + i * 78; b.mat(mat(0x55575b, 0.36, 0.9, PAT.ground)).boxAt(x, H + 40, 40, 34, 62, 80, 2.5); b.mat(mat(0x2c2d30, 0.42, 0.85)).boxAt(x + 7, H + 70, 100, 20, 20, 90, 1.5); b.mat(i % 2 ? mat(0xb88f33, 0.3, 0.8) : MAT.satin).boxAt(x + 9, H + 86, 184, 13, 5, 13, 0.8); }
      b.mat(MAT.white).boxAt(-260, H + 1060, -d / 2 - 12, 520, 90, 12, 4); b.at(0, H + 1105, -d / 2 + 0.6, () => k.text(b, 'WERKZEUGE  ·  TOOLS', 44, { px: 60, weight: 700 }, MAT.white));
    });
    this.cabinet.set(T(...PLACES.cabinet)); this.root.add(this.cabinet); this.ctrl('cabinet', this.cabinet, [-w / 2, 0, -d / 2], [w / 2, H + 1000, d / 2 + 30]);
  }

  #bench() {
    const k = this.kit, L = 2300, d = 720, H = 880;
    this.bench = k.node('bench', (b) => {
      b.mat(OAK).boxAt(-L / 2, H - 60, -d / 2, L, 60, d, 6);
      b.mat(STEELBLUE); for (const x of [-L / 2 + 40, L / 2 - 120]) for (const z of [-d / 2 + 40, d / 2 - 110]) b.boxAt(x, 0, z, 80, H - 60, 70, 4);
      b.boxAt(-L / 2 + 60, 170, -d / 2 + 60, L - 120, 30, d - 130, 3); b.boxAt(-L / 2 + 130, H - 360, d / 2 - 90, 620, 300, 60, 5); b.mat(LOCKER); for (let i = 0; i < 2; i++) b.boxAt(-L / 2 + 142, H - 210 - i * 142, d / 2 - 34, 596, 134, 12, 4); b.mat(MAT.alu); for (let i = 0; i < 2; i++) b.boxAt(-L / 2 + 300, H - 120 - i * 142, d / 2 - 24, 280, 20, 16, 5);
      // granite plate, height gauge, vice
      b.mat(mat(0x3a3c3f, 0.3, 0, PAT.granite)).boxAt(-330, H, -210, 560, 90, 380, 4); heightGauge(b, k, 160, H + 90, -98);
      b.mat(mat(0x2a5b86, 0.45, 0, PAT.cast)); b.boxAt(-1000, H, 60, 170, 60, 200, 10); b.boxAt(-1010, H + 50, 110, 60, 90, 180, 8); b.boxAt(-900, H + 50, 110, 60, 90, 180, 8); b.mat(MAT.satin).boxAt(-951, H + 110, 112, 8, 32, 176, 1).boxAt(-900, H + 110, 112, 8, 32, 176, 1); b.push(T(-840, H + 80, 200)).cyl(0, 100, 14, 24, 2).pop(); b.push(T(-750, H + 80, 90)).cylZ(0, 220, 8, 16, 2).pop();
      // cloth, oil can, brush
      b.mat(MAT.red).push(T(-640, H, -210)); b.cylY(0, 90, 38, 28, 3); b.cylY(90, 130, 37, 28, 1, 8); b.mat(MAT.chrome).rod([[0, 128, 0], [30, 190, 20], [90, 210, 60]], 3.5, 10, 1.6); b.pop();
      b.mat(MAT.rubber).boxAt(-196, H + 90, -46, 250, 4, 74, 2);
      b.at(-178, H + 94, -8, () => caliper(b, k));
    });
    this.bench.set(T(...PLACES.bench), rotY(-HALF)); this.root.add(this.bench); this.ctrl('bench', this.bench, [-L / 2, 0, -d / 2], [760, H + 500, d / 2]);
    // delivery bin (Euro container with foam)
    this.bin = k.node('bin', (b) => {
      const w = 420, h = 130, dd = 560, blue = mat(0x1f5f9e, 0.42); b.mat(blue);
      b.boxAt(-w / 2, 0, -dd / 2, w, 8, dd, 2); for (const s of [-1, 1]) { b.boxAt(s > 0 ? w / 2 - 8 : -w / 2, 0, -dd / 2, 8, h, dd, 2); b.boxAt(-w / 2, 0, s > 0 ? dd / 2 - 8 : -dd / 2, w, h, 8, 2); b.boxAt(s > 0 ? w / 2 - 14 : -w / 2 - 6, h - 16, -dd / 2 - 6, 20, 14, dd + 12, 3); b.boxAt(-w / 2 - 6, h - 16, s > 0 ? dd / 2 - 14 : -dd / 2 - 6, w + 12, 14, 20, 3); }
      b.mat(mat(0x3b3e41, 0.95)).boxAt(-w / 2 + 8, 8, -dd / 2 + 8, w - 16, 22, dd - 16, 2);
      b.push(T(-w / 2 - 1, 60, 0), rotY(-HALF)); b.mat(MAT.white).box(300, 62, 2, 2); b.at(0, 0, 1.4, () => k.text(b, 'FERTIGTEILE · PARTS', 26, { px: 40, weight: 700 }, MAT.white)); b.pop();
    });
    this.binHold = new Node('binHold').set(T(PLACES.bench[0] - 20, H, PLACES.bench[2] + 860)); this.binHold.add(this.bin); this.root.add(this.binHold); this.parts = new Node('parts'); this.bin.add(this.parts);
    this.ctrl('bin', this.bin, [-230, 0, -290], [230, 190, 290]);
  }

  #details() {
    const k = this.kit;
    this.root.add(k.node('details', (b) => {
      const { x: [x0, x1], z: [z0] } = ROOM;
      // safety signs and vc chart
      const sign = (key, draw) => k.atlas.add(key, 200, 200, (g) => { g.fillStyle = '#0b4f9e'; g.beginPath(); g.arc(100, 100, 97, 0, 7); g.fill(); g.fillStyle = g.strokeStyle = '#fff'; g.lineWidth = 9; g.lineCap = 'round'; draw(g); });
      const goggles = sign('sg', (g) => { g.beginPath(); g.arc(100, 96, 56, 0, 7); g.fill(); g.fillStyle = '#0b4f9e'; g.beginPath(); g.ellipse(76, 88, 21, 16, 0, 0, 7); g.ellipse(124, 88, 21, 16, 0, 0, 7); g.fill(); g.fillRect(44, 84, 112, 8); });
      const shoes = sign('ss', (g) => { g.beginPath(); g.moveTo(66, 46); g.lineTo(104, 46); g.lineTo(108, 96); g.quadraticCurveTo(152, 106, 154, 138); g.lineTo(62, 138); g.closePath(); g.fill(); });
      const nog = k.atlas.add('ng', 200, 200, (g) => { g.fillStyle = '#fff'; g.beginPath(); g.arc(100, 100, 97, 0, 7); g.fill(); g.fillStyle = '#111'; g.beginPath(); g.roundRect(72, 88, 58, 66, 12); g.fill(); for (let i = 0; i < 4; i++) { g.beginPath(); g.roundRect(72 + i * 15, 42 + Math.abs(i - 1.5) * 7, 12, 62, 6); g.fill(); } g.save(); g.translate(130, 116); g.rotate(-0.7); g.beginPath(); g.roundRect(-4, -34, 14, 44, 7); g.fill(); g.restore(); g.strokeStyle = '#c4141b'; g.lineWidth = 17; g.beginPath(); g.arc(100, 100, 86, 0, 7); g.moveTo(40, 40); g.lineTo(160, 160); g.stroke(); });
      [goggles, shoes, nog].forEach((s, i) => b.at(-1250 + i * 235, 1900, z0 + 14, () => { b.mat(MAT.white).at(0, 0, -6, () => b.box(215, 215, 8, 6)); b.label(s, 190, 190, MAT.white); }));
      const poster = k.atlas.add('poster', 520, 720, (g, w, h) => {
        g.fillStyle = '#fbfaf6'; g.fillRect(0, 0, w, h); g.fillStyle = '#15181b'; g.font = '700 40px "Barlow"'; g.fillText('Schnittgeschwindigkeit', 34, 66); g.font = '500 24px "Barlow"'; g.fillText('Cutting speed  vc  [m/min]', 34, 100); g.fillStyle = '#c4141b'; g.fillRect(34, 118, 90, 6);
        g.fillStyle = '#15181b'; g.font = '700 24px "Barlow"'; ['HSS', 'P25', 'K10'].forEach((t, i) => g.fillText(t, 236 + i * 96, 168)); g.font = '500 22px "Barlow"';
        Object.values(MATERIALS).forEach((m, i) => { const y = 206 + i * 38; g.fillText(m.name, 34, y); ['hss', 'p25', 'k10'].forEach((q, j) => g.fillText(m.vc[q].join('–'), 226 + j * 98, y)); g.fillRect(34, y + 10, 452, 1); });
        g.font = '700 38px "Barlow"'; g.fillText('n = vc · 1000 / (π · d)', 60, 632); g.strokeStyle = '#15181b'; g.lineWidth = 2; g.strokeRect(34, 586, 452, 72);
      });
      b.push(T(x0 + 12, 1650, -300), rotY(HALF)); b.mat(MAT.dark).at(0, 0, -8, () => b.box(720, 990, 14, 4)); b.at(0, 0, 0, () => b.label(poster, 680, 941, MAT.white)); b.pop();
      // clock
      b.at(1500, 2450, z0 + 10, () => { b.mat(MAT.dark).cylZ(-6, 26, 160, 48, 5); b.mat(MAT.white).cylZ(26, 27, 148, 48, 0.2); b.mat(MAT.black); for (let i = 0; i < 12; i++) { b.push(rotZ((i / 12) * Math.PI * 2)); b.boxAt(-4, 118, 27, 8, 24, 1, 0.2); b.pop(); } b.push(rotZ(-0.9)).boxAt(-5, -20, 28, 10, 90, 2, 1).pop(); b.push(rotZ(0.35)).boxAt(-3.5, -24, 30, 7, 128, 2, 1).pop(); });
      // fire extinguisher, broom, chip barrel, stool, hand truck
      b.push(T(x1 - 160, 0, -1350)); b.mat(MAT.red).cylY(260, 700, 80, 32, 24); b.mat(MAT.black).cylY(700, 760, 30, 20, 5); b.rod([[30, 730, 0], [110, 640, 40], [100, 420, 60]], 11, 12); b.pop();
      b.push(T(-1420, 0, -300)); b.mat(mat(0x3f6d4a, 0.5, 0.2, PAT.paint)); b.push(rotZ(HALF)); b.revolve([[0, 0], [0, 230], [500, 260], [500, 252], [14, 222], [14, 0]], 40); b.pop(); b.mat(MAT.satin); b.at(0, 498, 0, () => { b.push(rotZ(HALF)); b.torus(257, 7, 40, 10); b.pop(); });
      for (let i = 0; i < 130; i++) { const a = i * 2.4, r = Math.sqrt(i / 130) * 205; b.mat(i % 3 ? mat(0x9ea0a3, 0.3, 1) : mat(0x6a6e80, 0.3, 1)); b.push(T(Math.cos(a) * r, 380 + (1 - r / 205) * 90 + (i % 5) * 7, Math.sin(a) * r), rotY(a), rotZ(a * 1.7)); b.torus(11 + (i % 4) * 4, 2.2, 10, 4); b.pop(); } b.pop();
      b.push(T(1500, 0, 1500)); b.mat(MAT.black).cylY(620, 670, 175, 40, 14); b.mat(MAT.satin).cylY(90, 620, 24, 20, 2); for (let i = 0; i < 5; i++) { b.push(rotY((i / 5) * Math.PI * 2)); b.boxAt(0, 60, -18, 260, 30, 36, 6); b.mat(MAT.black).at(245, 32, 0, () => b.cylZ(-14, 14, 30, 20, 4)); b.mat(MAT.satin); b.pop(); } b.pop();
    }));
    this.crate = k.node('crate', (b) => { b.mat(mat(0xc49a62, 0.7, 0, PAT.wood)); for (const s of [-1, 1]) { for (let i = 0; i < 4; i++) { b.boxAt(-400, 20 + i * 82, s * 250 - 10, 800, 72, 20, 2); } b.boxAt(s * 390 - 10, 20, -240, 20, 318, 480, 2); } b.boxAt(-400, 8, -250, 800, 14, 500, 1); });
    this.crate.set(T(-2400, 0, -950)); this.crate.visible = false; this.root.add(this.crate);
  }
}

/** Combination spanner hanging from its ring, `w` = half jaw width. */
function wrench(b, w, len) {
  const R = w * 1.75, t = 4;
  b.mat(MAT.chrome).push(rotY(-HALF)); b.revolve([[-t, w * 0.96], [-t, w * 1.5], [-t + 1, w * 1.6], [t - 1, w * 1.6], [t, w * 1.5], [t, w * 0.96], [-t, w * 0.96]], 40); b.pop();
  b.mat(MAT.satin).prism([[-w * 0.62, -w * 1.5], [w * 0.62, -w * 1.5], [w * 0.5, -len * 0.5], [w * 0.7, -len + R], [-w * 0.7, -len + R], [-w * 0.5, -len * 0.5]], -t * 0.7, t * 0.7, 1.4);
  // open jaw, turned by 15 degrees
  const jaw = []; for (let i = 0; i <= 18; i++) { const a = -0.98 + (i / 18) * (Math.PI + 1.96); jaw.push([Math.cos(a) * R, Math.sin(a) * R]); }
  jaw.push([-w * 0.92, -R * 0.82], [-w * 0.92, w * 0.35], [-w * 0.4, w * 0.75], [w * 0.4, w * 0.75], [w * 0.92, w * 0.35], [w * 0.92, -R * 0.82]);
  b.mat(MAT.chrome).push(T(0, -len, 0), rotZ(0.26)); b.prism(jaw, -t, t, 1); b.pop();
}

/** Vernier caliper lying flat, jaws towards +z, beam along +x. */
function caliper(b, k) {
  const flat = mat(0xb9bbbd, 0.34, 1, PAT.ground), ink = { bg: '#c3c5c6' };
  const slab = (poly, y0, y1) => { b.push(rotX(HALF)); b.prism(poly, -y1, -y0, 0.35); b.pop(); };
  b.mat(flat); slab([[0, 0], [228, 0], [228, 16], [14, 16], [12, 56], [8, 56], [0, 26]], 0, 3.4); slab([[3, 0], [12, 0], [9, -20], [7, -20]], 0, 3.4);
  const x = 40; // opening
  slab([[x + 14, 16], [x + 78, 16], [x + 78, 23], [x + 28, 23], [x + 22, 56], [x + 18, 56], [x + 14, 24]], 0, 3.6); slab([[x + 14, -5], [x + 78, -5], [x + 78, 0], [x + 14, 0]], 0, 4.4); slab([[x + 16, 0], [x + 25, 0], [x + 21, -20], [x + 19, -20]], 0, 3.6);
  b.mat(MAT.satin).boxAt(x + 14, 3.2, 11.5, 64, 1.2, 5, 0.3); b.at(x + 66, 5, 19.5, () => { b.mat(mat(0xa9abad, 0.35, 1, PAT.knurl)).cylZ(-3, 4, 5, 28, 0.5); }); b.mat(MAT.dark).at(x + 40, 4, -2.5, () => b.cylY(0, 4, 3, 16, 0.5));
  const beam = k.atlas.add('calBeam', 1700, 72, (g, w, h) => { g.fillStyle = ink.bg; g.fillRect(0, 0, w, h); g.fillStyle = '#101214'; g.font = '600 26px "Barlow"'; g.textAlign = 'center'; for (let i = 0; i <= 150; i++) { const q = 20 + i * 11; g.fillRect(q - 1, h - (i % 10 ? (i % 5 ? 18 : 25) : 33), 2, 40); if (i % 10 === 0) g.fillText(String(i / 10), q, 28); } });
  const vern = k.atlas.add('calVern', 640, 56, (g, w, h) => { g.fillStyle = ink.bg; g.fillRect(0, 0, w, h); g.fillStyle = '#101214'; g.font = '600 20px "Barlow"'; g.textAlign = 'center'; for (let i = 0; i <= 20; i++) { const q = 16 + i * 21; g.fillRect(q - 1, 0, 2, i % 2 ? 16 : 24); if (i % 2 === 0) g.fillText(String(i / 2), q, 44); } g.textAlign = 'left'; g.fillText('0,05 mm', 490, 38); });
  b.at(143, 3.55, 9, () => { b.push(rotX(-HALF)); b.label(beam, 164, 7, flat); b.pop(); }); b.at(x + 46, 4.55, 14, () => { b.push(rotX(-HALF)); b.label(vern, 60, 4.8, flat); b.pop(); });
}

/** Digital height gauge on a cast foot. */
function heightGauge(b, k, x, y, z) {
  b.push(T(x, y, z)); b.mat(mat(0x3f4348, 0.45, 0.3, PAT.cast)).boxAt(-42, 0, -55, 84, 26, 110, 5); b.mat(MAT.satin).boxAt(-43, 0, -56, 86, 5, 112, 1);
  b.mat(mat(0xb4b7ba, 0.3, 1, PAT.ground)).boxAt(-11, 26, -6, 22, 350, 12, 1); b.mat(MAT.dark).boxAt(-15, 370, -9, 30, 14, 18, 3);
  for (let i = 0; i <= 60; i++) b.boxAt(-10, 40 + i * 5, 5.9, i % 10 ? (i % 2 ? 5 : 8) : 12, 0.5, 0.3, 0.05);
  b.mat(mat(0x2a2d31, 0.4)).boxAt(-34, 168, -14, 68, 76, 34, 6); b.mat(mat(0xaeb9b0, 0.15)).boxAt(-25, 206, 19.4, 50, 26, 1.4, 1); b.at(0, 219, 21, () => k.text(b, '128,40', 17, { px: 50, weight: 600, color: '#15191b' }, mat(0xaeb9b0, 0.15)));
  for (let i = 0; i < 3; i++) b.mat(i ? MAT.alu : mat(0xd98a1f, 0.4)).at(-17 + i * 17, 190, 20, () => b.cylZ(0, 2.4, 5.5, 20, 0.8));
  b.mat(mat(0x9a9ca0, 0.35, 1, PAT.knurl)).at(34, 184, 0, () => b.cyl(0, 13, 9, 30, 1)); b.mat(MAT.satin).boxAt(-90, 176, -5, 60, 9, 10, 1); b.mat(mat(0x8d8f93, 0.25, 1)).prism([[-112, 176], [-88, 176], [-88, 181], [-106, 181]], -4, 4, 0.4); b.pop();
}

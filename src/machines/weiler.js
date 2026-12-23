import { MAT, PAT, mat } from '../gfx/builder.js';
import { DriveView } from './drive.js';
import { MachineModel, P, T, rotX, rotY, rotZ, HALF, cylShieldGlass } from './model.js';

const GREY = mat(0x7f8a8c, 0.46, 0, PAT.paint), LIGHT = mat(0xeceeec, 0.38, 0, PAT.paint), BLUE = mat(0x14479a, 0.34, 0, PAT.paint);
const PLATE = mat(0xdfe1e1, 0.34, 0.55), DARKGREY = mat(0x55595c, 0.5, 0, PAT.paint), LOGO = '#0d3f8f';
const APRON = mat(0x9fa2a4, 0.34, 0.9, PAT.ground);

/** Weiler safety hood: white steel hood with a window, hinged at the back. */
const hood = (h = 1) => ({
  frame(b, d) {
    const r = d + 24;
    b.mat(LIGHT);
    b.revolve([[6, r + 2], [40, r + 2], [40, r], [6, r], [6, r + 2]], 26, -1.25, 1.35);
    b.revolve([[140 * h, r + 2], [152 * h, r + 2], [152 * h, r], [140 * h, r], [140 * h, r + 2]], 26, -1.25, 1.35);
    for (const a of [-1.25, 1.31]) { b.push(rotX(a)); b.boxAt(6, r - 0.5, -3, 146 * h, 3, 9, 1); b.pop(); }
    b.push(rotX(1.12)); b.mat(MAT.black).boxAt(55, r + 2, -5, 50, 14, 10, 4); b.pop();
    b.mat(MAT.satin).at(0, r * Math.cos(-1.25), r * Math.sin(-1.25), () => b.cyl(-4, 160 * h, 8, 20, 1));
  },
  glass: (b, d) => cylShieldGlass(d + 25, 40, 140 * h, -1.25, 1.35)(b),
  box: (d) => [[4, 0, -d], [152 * h, d + 44, d + 32]],
  pose(n, a, d) { const r = d + 24, y = r * Math.cos(-1.25), z = r * Math.sin(-1.25); n.set(T(0, y, z), rotX(-a * 1.75), T(0, -y, -z)); },
});

const signal = (kit, b, x, y, z, str, h, base) => b.at(x, y, z, () => kit.text(b, str, h, { px: 34, color: '#1b1d1f' }, base));

function droWeiler(m, x, y, z) {
  m.addScreen(x, y, z, 108, 74, (b) => {
    b.mat(MAT.black).at(0, 0, -24, () => b.box(168, 142, 46, 7)); b.mat(mat(0x2a2d31, 0.25)).at(0, 0, -1.2, () => b.box(126, 92, 3, 2));
  }, 0.12);
}

export function praktikant(kit, spec) {
  const ch = 160, W = 236, f = W / 2;
  const m = new MachineModel(kit, spec, {
    bedWidth: W, bedX1: 820, bedH: 205, bedColor: GREY, saddleColor: DARKGREY, slideColor: DARKGREY, apronMat: APRON,
    apron: { x0: -44, x1: 176, h: 158, d: 62 }, tailColor: LIGHT, tailStyle: 'weiler', wheelRim: MAT.black, bigWheelRim: MAT.black, solidWheels: true, carWheelR: 62, carWheelX: 22, carWheelY: 86, crossWheelR: 40, tailWheelR: 64,
    guard: hood(1),
    apronExtra(b, kit, { f: g, a }) {
      const z = g + 4 + a.d; b.mat(MAT.satin);
      for (const [x, y, r] of [[60, -20, 17], [126, -84, 20], [54, -128, 14]]) b.at(x, -ch + y, z, () => b.cylZ(0, 7, r, 28, 1.5));
      b.mat(MAT.brass).at(28, -ch - 138, z, () => b.cylZ(0, 5, 9, 24, 1)); b.mat(mat(0x5c4a10, 0.1)).at(28, -ch - 138, z, () => b.cylZ(5, 5.6, 6.5, 20, 0.2));
      signal(kit, b, 96, -ch - 26, z + 0.3, '↔  ↕', 11, APRON); signal(kit, b, 126, -ch - 116, z + 0.3, '⌁ mm', 8, APRON);
    },
  });
  const R = m.root;
  // --- headstock
  R.add(kit.node('headstock', (b) => {
    const F = 178;
    b.mat(LIGHT);
    b.prismX([[-190, -ch - 100], [F, -ch - 100], [F, 58], [F - 14, 72], [F - 95, 158], [-110, 172], [-190, 150]], -330, -4, 9);
    b.mat(mat(0xf6f7f5, 0.34, 0, PAT.paint)).prismX([[-196, 62], [F + 6, 62], [F + 6, 70], [F - 90, 166], [-112, 181], [-196, 158]], -338, -28, 7);
    // printed plate
    b.mat(PLATE).boxAt(-318, -72, F - 0.5, 286, 116, 3, 1);
    b.boxAt(-268, -258, F - 0.5, 222, 176, 3, 1);
    for (const [x, y] of [[-311, 37], [-39, 37], [-311, -65], [-39, -65], [-261, -89], [-53, -89], [-261, -251], [-53, -251]]) P.screw(b, x, y, F + 2.5, 3.2);
    const z = F + 2.8;
    const table = kit.atlas.add('prakSpeed', 620, 250, (g) => {
      g.fillStyle = '#15181b'; g.font = '700 26px "Barlow"'; g.fillText('min⁻¹', 8, 28); g.font = '600 23px "Barlow"';
      const S = [48, 80, 125, 200, 315, 500, 800, 1250];
      ['1', '2', '3', '4'].forEach((p, i) => g.fillText(p, 150 + i * 62, 28));
      ['W  I', 'W  II', 'V  I', 'V  II'].forEach((r, j) => { g.fillText(r, 8, 74 + j * 46); for (let i = 0; i < 4; i++) g.fillText(String(S[i + (j > 1 ? 4 : 0)] * (j % 2 ? 2 : 1)), 136 + i * 62, 74 + j * 46); });
      g.fillStyle = '#15181b55'; for (let j = 0; j < 5; j++) g.fillRect(0, 42 + j * 46, 390, 2);
    });
    b.at(-222, -14, z, () => b.label(table, 180, 72.6, PLATE));
    const feed = kit.atlas.add('prakFeed', 560, 300, (g) => {
      g.fillStyle = '#15181b'; g.font = '700 22px "Barlow"'; g.fillText('mm/U', 6, 24); ['E', 'F', 'G', 'H'].forEach((p, i) => g.fillText(p, 160 + i * 98, 24)); g.font = '600 21px "Barlow"';
      let j = 0; for (const c of ['D', 'C']) for (const l of ['K', 'L', 'M']) { g.fillText(c + ' ' + l, 8, 62 + j * 42); for (let i = 0; i < 4; i++) g.fillText(spec.feed({ cd: c === 'C' ? 0 : 1, eh: i, km: 'KLM'.indexOf(l) }).long.toFixed(3).replace('.', ','), 136 + i * 98, 62 + j * 42); j++; }
      g.fillStyle = '#15181b44'; for (let k = 0; k < 7; k++) g.fillRect(0, 34 + k * 42, 560, 2);
    });
    b.at(-157, -170, F + 2.8, () => b.label(feed, 78, 41.8, PLATE));
    b.mat(MAT.red); for (const y of [-128, -212]) b.at(-157, y, F + 2, () => b.cylZ(0, 3, 7, 24, 0.8));
    b.mat(MAT.satin).cyl(-8, 2, 62, 48, 2);
  }));
  const Z = 180.5;
  m.ctrl('plate', R, [-318, -72, 176], [-32, 44, 182], 'plate'); m.ctrl('plate', R, [-268, -258, 176], [-46, -82, 182], 'plate');
  m.addKnob('g14', -112, -14, Z, ['1', '2', '3', '4']); m.addKnob('gwv', -62, -14, Z, ['W', 'V'], { span: 180 });
  m.addKnob('cd', -214, -128, Z, ['C', 'D'], { span: 180 }); m.addKnob('feedDir', -98, -128, Z, ['←', '→'], { span: 180, kind: 'toggle' });
  m.addKnob('eh', -214, -212, Z, ['E', 'F', 'G', 'H']); m.addKnob('km', -98, -212, Z, ['K', 'L', 'M']);

  m.drive = new DriveView(m, {
    x: -332, depth: 66, color: LIGHT, poly: [[-178, -ch - 100], [164, -ch - 100], [164, 50], [146, 70], [-160, 70], [-178, 52]],
    build(b) { b.push(rotY(-HALF)); b.mat(MAT.satin).tube(0, 9, 27, 22, 40, 1); b.mat(MAT.black).cyl(0, 2, 22.5, 32, 0); b.pop(); },
  });

  // --- base cabinet
  const top = -ch - 205;
  R.add(kit.node('base', (b) => {
    const y0 = -spec.axisHeight, g = GREY, zf = 268;
    b.mat(g);
    b.boxAt(-430, y0 + 70, -300, 330, 520, zf + 300, 6); b.boxAt(-98, y0 + 70, -300, 900, 520, zf + 296, 6); b.boxAt(802, y0 + 70, -300, 96, 560, zf + 290, 6);
    b.boxAt(-430, y0 + 590, -300, 330, top - y0 - 590 + 5, zf + 300, 5); b.boxAt(-98, y0 + 590, -300, 996, top - y0 - 590 + 2, zf + 292, 5);
    b.mat(mat(0x747f81, 0.5, 0, PAT.paint)); b.boxAt(-404, y0 + 0, -290, 210, 74, zf + 270, 4); b.boxAt(640, y0, -290, 250, 74, zf + 270, 4);
    b.mat(MAT.black); for (const x of [-300, 760]) b.at(x, y0 + 38, zf - 22, () => b.cylZ(0, 3, 21, 32, 0.5));
    // doors
    b.mat(mat(0x838e90, 0.44, 0, PAT.paint)); b.boxAt(-420, y0 + 92, zf - 2, 305, 420, 8, 4); b.boxAt(-78, y0 + 92, zf - 6, 850, 440, 8, 4);
    for (const [x, y] of [[-60, 110], [754, 110], [-60, 514], [754, 514]]) P.screw(b, x, y0 + y, zf + 2, 7);
    b.mat(MAT.dark).at(-140, y0 + 330, zf + 6, () => { b.cylZ(0, 6, 15, 24, 1); b.boxAt(-4, -14, 6, 8, 28, 5, 1); });
    // chip tray
    b.mat(mat(0x4a4e50, 0.55, 0.3)); b.boxAt(-20, top - 2, -260, 850, 6, zf + 236, 1.5);
    b.mat(PLATE); b.boxAt(430, top - 96, zf - 12, 330, 92, 14, 3);
    const s = 34; b.at(-300, top - 38, zf + 1, () => kit.text(b, 'WEILER', s, { px: 90, weight: 800, color: LOGO, spacing: 2 }, g));
    b.at(735, top - 50, zf + 2.4, () => b.push(rotZ(HALF)) && (kit.text(b, 'WEILER', 13, { px: 60, weight: 800, color: LOGO }, PLATE), b.pop()));
    b.mat(mat(0xf2c200, 0.5)).at(320, y0 + 470, zf + 3.2, () => { b.prism([[-14, -12], [14, -12], [0, 13]], 0, 0.8); b.at(0, -4, 1, () => kit.text(b, '⚡', 15, { px: 50 })); });
    signal(kit, b, 474, top - 86, zf + 2.4, '⟲  0  ⟳', 9, PLATE); signal(kit, b, 570, top - 14, zf + 2.4, 'START', 8, PLATE); signal(kit, b, 685, top - 22, zf + 2.4, 'I   II', 9, PLATE);
  }));
  // --- rear wall with lamp bar
  R.add(kit.node('wall', (b) => {
    b.mat(LIGHT); b.boxAt(-60, top, -300, 950, 640, 16, 4); b.boxAt(-330, 172, -304, 1230, 112, 86, 8); b.boxAt(842, top, -300, 56, 640, 82, 6);
    b.boxAt(-330, 150, -300, 60, 60, 60, 4);
    b.at(560, 232, -217.4, () => kit.text(b, 'PRAKTIKANT', 32, { px: 80, weight: 600, color: '#23272b', spacing: 1 })); b.at(742, 232, -217.4, () => kit.text(b, 'GSD', 32, { px: 80, weight: 700, color: '#4f9a2f' }));
    b.mat({ ...mat(0xffffff, 0.5), pat: PAT.emissive, aux: 40 }).boxAt(80, 168, -290, 560, 5, 50, 1);
  }));
  droWeiler(m, -330, 236, -160);
  // --- lead screw cover
  R.add(kit.node('rods', (b) => { b.mat(MAT.steel).boxAt(-2, -ch - 118, f - 6, 822, 78, 16, 2); b.mat(MAT.black).boxAt(806, -ch - 128, f - 12, 34, 118, 40, 4); b.mat(MAT.satin); for (const y of [-52, -92]) b.at(823, -ch + y, f + 28, () => b.cylZ(0, 9, 10, 20, 1.5)); }));
  const zf = 270;
  m.addButton('main', R, 566, top - 38, zf + 1, 9, mat(0xf4f4f0, 0.3)); m.addButton('estop', R, 624, top - 48, zf + 1, 17, MAT.red, { mushroom: true });
  m.addKnob('motor', 685, top - 58, zf + 1, ['I', 'II'], { r: 13, span: 90 }); m.addKnob('coolant', 720, top - 58, zf + 1, ['0', '1'], { r: 11, span: 90, kind: 'toggle' });
  m.addButton('estop2', R, -165, top - 38, zf + 1, 17, MAT.red, { mushroom: true });
  m.addLever('lever', R, 474, top - 48, zf + 1, [-0.7, 0, 0.7], { len: 96, hub: 24, ball: 14, tilt: 0.12 });
  const az = f + 66;
  m.addLever('feed', m.carriage, 60, -ch - 58, az + 6, [0, -0.6, 0.6], { len: 44, hub: 13, ball: 8, tilt: 0.3 });
  m.addLever('halfNut', m.carriage, 126, -ch - 84, az + 6, [0, -1.0], { len: 52, hub: 15, ball: 9, tilt: 0.3, base: -0.4 });
  return m;
}

export function commodor(kit, spec) {
  const ch = 180, W = 305, f = W / 2;
  const m = new MachineModel(kit, spec, {
    bedWidth: W, bedX1: 1240, bedH: 235, bedColor: DARKGREY, saddleColor: DARKGREY, slideColor: DARKGREY, apronMat: APRON,
    apron: { x0: -44, x1: 262, h: 190, d: 72 }, tailColor: LIGHT, tailStyle: 'weiler', wheelRim: MAT.black, bigWheelRim: MAT.black, solidWheels: true, carWheelR: 74, carWheelX: 22, carWheelY: 96, crossWheelR: 46, tailWheelR: 88, postSize: 1.12,
    guard: hood(1.08),
    apronExtra(b, kit, { f: g, a }) {
      const z = g + 4 + a.d; b.mat(MAT.satin);
      for (const [x, y, r] of [[72, -28, 20], [142, -34, 21], [78, -132, 20], [120, -150, 15]]) b.at(x, -ch + y, z, () => b.cylZ(0, 8, r, 28, 1.5));
      b.mat(MAT.brass).at(36, -ch - 118, z, () => b.cylZ(0, 5, 11, 24, 1)); b.mat(mat(0x5c4a10, 0.1)).at(36, -ch - 118, z, () => b.cylZ(5, 5.7, 8, 20, 0.2));
      b.mat(DARKGREY).boxAt(196, -ch - 186, z - 14, 60, 190, 20, 4); signal(kit, b, 106, -ch - 62, z + 0.3, '↔  ↕', 12, APRON);
      b.mat(MAT.satin).at(262, -ch - 118, g + 52, () => b.cyl(-4, 34, 24, 32, 3));
    },
  });
  const R = m.root;
  R.add(kit.node('headstock', (b) => {
    const F = 214;
    b.mat(BLUE); b.prismX([[-250, -ch - 130], [F + 14, -ch - 130], [F + 14, 62], [F - 4, 92], [-250, 118]], -512, -318, 9);
    b.mat(LIGHT); b.boxAt(-316, -ch - 130, -240, 312, 176 + 0, F + 240, 8); b.prismX([[-240, -128], [F, -128], [F, 40], [F - 30, 62], [F - 116, 172], [-150, 190], [-240, 168]], -316, -4, 9);
    b.mat(mat(0xf7f8f6, 0.34, 0, PAT.paint)).prismX([[-246, 74], [F - 12, 74], [F - 106, 180], [-152, 200], [-246, 176]], -322, -34, 7);
    b.mat(mat(0xd9dbdb, 0.4, 0.4)).boxAt(-498, -120, F + 13, 166, 200, 3, 2);
    b.at(-415, 58, F + 16.5, () => kit.text(b, 'WEILER', 14, { px: 60, weight: 700, color: LOGO }, mat(0xd9dbdb, 0.4, 0.4)));
    const holes = mat(0xe8eae8, 0.4, 0, PAT.mesh); b.mat(holes).boxAt(-312, -110, F - 0.6, 58, 150, 1.6, 0.4); b.boxAt(-96, -110, F - 0.6, 76, 150, 1.6, 0.4);
    b.mat(MAT.satin).at(-176, -30, F, () => { b.cylZ(-2, 8, 47, 48, 2); b.cylZ(8, 26, 38, 48, 8); });
    const t = kit.atlas.add('comSpeed', 460, 330, (g) => {
      g.fillStyle = '#15181b'; g.font = '700 26px "Barlow"'; g.fillText('min⁻¹', 8, 28); ['1', '2', '3'].forEach((p, i) => g.fillText(p, 190 + i * 92, 28)); g.font = '600 24px "Barlow"';
      ['A', 'B', 'C'].forEach((p, j) => ['I', 'II'].forEach((q, n) => { const y = 72 + (j * 2 + n) * 44; g.fillText(`${p}  ${q}`, 8, y); for (let i = 0; i < 3; i++) g.fillText(String(spec.rpm({ k13: i, abc: j, motor: n })), 170 + i * 92, y); g.fillRect(0, y + 10, 460, 1.5); }));
    });
    b.at(-415, -186, F + 14.4, () => b.label(t, 150, 107, mat(0x9fb4cf, 0.34)));
    b.mat(PLATE).boxAt(-300, -ch - 116, F - 0.5, 282, 156, 2.5, 1); b.mat(MAT.red); for (const [x, y] of [[-60, -76], [-186, -152]]) b.at(x, y - 140, F + 1, () => b.cylZ(0, 3, 8, 24, 1));
    b.mat(MAT.satin).cyl(-8, 2, 78, 48, 2);
  }));
  const F = 214;
  m.ctrl('plate', R, [-490, -240, F + 10], [-340, -132, F + 16], 'plate'); m.ctrl('plate', R, [-300, -ch - 116, F - 2], [-18, -ch + 40, F + 3], 'plate');
  m.addKnob('k13', -290 + 14, 6 - 12, F + 1, ['1', '2', '3'], { r: 19 });
  m.addLever('abc', R, -176, -30, F + 26, [0.6, 0, -0.6], { len: 92, hub: 26, ball: 12, tilt: 0.35 });
  m.addKnob('ae', -256, -ch - 80, F + 2, ['A', 'B', 'C', 'D', 'E']); m.addKnob('n18', -96, -ch - 80, F + 2, ['1', '2', '3', '4', '5', '6', '7', '8'], { r: 23 }); m.addKnob('feedDir', -86, -ch - 14, F + 2, ['←', '→'], { r: 18, span: 180, kind: 'toggle' });
  m.addButton('main', R, -462, -10, F + 16, 9, mat(0xf4f4f0, 0.3)); m.addButton('estop', R, -372, -78, F + 16, 18, MAT.red, { mushroom: true });
  m.addKnob('motor', -420, -14, F + 16, ['I', 'II'], { r: 14, span: 90 }); m.addKnob('coolant', -376, -14, F + 16, ['0', '1'], { r: 12, span: 90, kind: 'toggle' });

  const top = -ch - 235;
  R.add(kit.node('base', (b) => {
    const y0 = -spec.axisHeight, zf = 330, g = GREY;
    b.mat(g); b.boxAt(-520, y0 + 0, -340, 500, top - y0 - 100, zf + 320, 8); b.boxAt(860, y0, -340, 560, top - y0 - 100, zf + 320, 8); b.boxAt(-20, y0 + 90, -340, 880, top - y0 - 190, zf + 296, 6);
    b.mat(mat(0x858f91, 0.44, 0, PAT.paint)).boxAt(-8, y0 + 110, zf - 40, 856, top - y0 - 240, 26, 5);
    b.mat(MAT.black); for (const x of [120, 560]) { b.boxAt(x, y0 + 400, zf - 15, 120, 26, 2, 3); } b.boxAt(1330, y0 + 110, zf - 19, 70, 90, 2, 3); b.boxAt(1200, y0 + 40, zf - 19, 80, 90, 2, 3);
    b.mat(MAT.alu).boxAt(-560, top - 104, -350, 2010, 100, zf + 372, 5);
    b.mat(mat(0x4a4e50, 0.55, 0.3)).boxAt(-540, top - 6, -340, 1970, 7, zf + 350, 1.5);
    b.at(-380, top - 54, zf + 22.6, () => kit.text(b, 'WEILER', 50, { px: 90, weight: 800, color: LOGO, spacing: 2 }, mat(0xc3c6c8, 0.5, 0.2)));
  }));
  R.add(kit.node('wall', (b) => {
    b.mat(LIGHT); b.boxAt(-60, top, -350, 1480, 690, 16, 4); b.boxAt(-330, 196, -354, 1760, 84, 96, 8); b.boxAt(1374, top, -350, 56, 690, 92, 6);
    b.boxAt(-60, 60, -336, 1440, 60, 26, 4);
    b.at(1030, 238, -257.4, () => kit.text(b, 'COMMODOR 180', 30, { px: 80, weight: 600, color: '#0d3f8f', spacing: 1 })); b.at(1212, 238, -257.4, () => kit.text(b, 'GSD', 30, { px: 80, weight: 700, color: '#4f9a2f' }));
    b.mat({ ...mat(0xffffff, 0.5), pat: PAT.emissive, aux: 40 }).boxAt(200, 189, -330, 640, 6, 56, 1);
  }));
  m.addScreen(-300, 300, -150, 132, 82, (b) => {
    b.mat(BLUE).at(0, 0, -30, () => b.box(262, 156, 54, 8)); b.mat(mat(0x4b545c, 0.42)).at(0, 0, -3, () => b.box(244, 138, 6, 3));
    b.mat(mat(0xd9dcdd, 0.5)); for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) b.at(84 + i * 9.5, 30 - j * 10, 0.6, () => b.box(7.5, 7, 2, 0.8)); for (let i = 0; i < 6; i++) b.at(-52 + i * 21, -56, 0.6, () => b.box(17, 7, 2, 0.8));
  }, 0.12);
  R.add(kit.node('rods', (b) => { b.mat(MAT.steel).boxAt(-2, -ch - 140, f - 6, 1242, 92, 18, 2); b.mat(MAT.dark).boxAt(1210, -ch - 160, f - 16, 40, 140, 48, 4); b.mat(MAT.black); for (const y of [-64, -112]) b.at(1230, -ch + y, f + 32, () => b.cylZ(0, 10, 12, 20, 1.5)); }));
  const az = f + 76;
  m.addLever('feed', m.carriage, 72, -ch - 28, az + 8, [0, -0.6, 0.6], { len: 46, hub: 14, ball: 9, tilt: 0.3 });
  m.addLever('halfNut', m.carriage, 142, -ch - 34, az + 8, [0, -1.0], { len: 54, hub: 16, ball: 9, tilt: 0.3, base: -0.4 });
  m.addButton('estop2', m.carriage, 176, -ch - 128, az, 13, MAT.red, { mushroom: true });
  m.addLever('lever', m.carriage, 279, -ch - 118, f + 62, [-0.7, 0, 0.7], { len: 88, hub: 22, ball: 13, tilt: 0.2 });
  return m;
}

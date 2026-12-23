import { MAT, PAT, mat } from '../gfx/builder.js';
import { DriveView } from './drive.js';
import { HALF, MachineModel, P, T, rotX, rotY, rotZ, cylShieldGlass } from './model.js';

const RED = mat(0xc4141b, 0.28, 0, PAT.paint), WHITE = mat(0xf1f2f1, 0.36, 0, PAT.paint), DARK = mat(0x33363a, 0.5, 0, PAT.paint), NAVY = mat(0x1f2c44, 0.4, 0, PAT.paint);

export function emcomat(kit, spec) {
  const ch = 170, W = 250, f = W / 2;
  const m = new MachineModel(kit, spec, {
    bedWidth: W, bedX1: 900, bedH: 215, bedColor: mat(0x4a4d50, 0.5, 0, PAT.paint), saddleColor: RED, slideColor: RED, apronMat: RED,
    apron: { x0: -44, x1: 168, h: 176, d: 64 }, tailColor: RED, tailStyle: 'emco', wheelRim: mat(0xd6d8da, 0.2, 1), solidWheels: false, spokes: 3, carWheelR: 80, carWheelX: 26, carWheelY: 92, crossWheelR: 42, tailWheelR: 72,
    guard: {
      frame(b, d) { const r = d + 26; b.mat(WHITE); b.revolve([[2, r + 2], [22, r + 2], [22, r], [2, r], [2, r + 2]], 26, -1.1, 1.3); b.mat(MAT.satin); b.revolve([[150, r + 1.6], [156, r + 1.6], [156, r], [150, r], [150, r + 1.6]], 26, -1.1, 1.3); b.push(rotX(1.05)); b.mat(MAT.black).boxAt(60, r + 2, -5, 46, 13, 10, 4); b.pop(); b.mat(MAT.satin).at(0, r * Math.cos(-1.1), r * Math.sin(-1.1), () => b.cyl(-4, 160, 7, 20, 1)); },
      glass: (b, d) => cylShieldGlass(d + 27, 22, 150, -1.1, 1.3)(b),
      box: (d) => [[2, 0, -d], [156, d + 44, d + 32]],
      pose(n, a, d) { const r = d + 26, y = r * Math.cos(-1.1), z = r * Math.sin(-1.1); n.set(T(0, y, z), rotX(-a * 1.7), T(0, -y, -z)); },
    },
    apronExtra(b, kit, { f: g, a }) {
      const z = g + 4 + a.d; b.mat(MAT.black).at(66, -ch - 58, z, () => b.cylZ(0, 12, 19, 32, 3)); b.mat(MAT.satin).boxAt(98, -ch - 76, z - 1, 44, 34, 4, 1.5); b.boxAt(80, -ch - 146, z - 1, 62, 34, 4, 1.5);
      b.mat(RED).boxAt(168, -ch - 96, g + 4, 92, 96, 60, 6); b.mat(MAT.black).at(262, -ch - 48, g + 34, () => b.cyl(-4, 26, 20, 28, 3));
      b.at(120, -ch - 59, z + 3.4, () => kit.text(b, 'Z ↔  X ↕', 9, { px: 34 }));
    },
  });
  const R = m.root, F = 205;
  R.add(kit.node('headstock', (b) => {
    b.mat(WHITE); b.prismX([[-210, -ch - 190], [F, -ch - 190], [F + 10, -40], [F, 120], [F - 26, 138], [-180, 146], [-210, 130]], -430, -4, 10);
    b.mat(mat(0xdfe1e2, 0.4, 0, PAT.paint)).boxAt(-16, -ch - 186, -206, 14, 300, F + 196, 4);
    b.mat(MAT.satin).cyl(-8, 2, 74, 48, 2);
    const z = F + 10.6; b.push(T(0, 0, 0));
    b.at(-372, -ch - 44, z - 4, () => kit.text(b, 'emco', 42, { px: 100, weight: 800, color: '#c4141b' }, WHITE)); b.at(-130, -ch - 46, z - 4, () => { kit.text(b, 'EMCOMAT 17 D', 17, { px: 60, weight: 700, color: '#23262a' }, WHITE); });
    const t = kit.atlas.add('emcoTable', 420, 900, (g) => {
      g.fillStyle = '#b9bcbe'; g.fillRect(0, 0, 420, 900); g.fillStyle = '#15181b';
      const tab = (y, title, head, rows) => { g.font = '700 26px "Barlow"'; g.fillText(title, 10, y); head.forEach((h, i) => g.fillText(h, 110 + i * 76, y + 32)); g.font = '600 22px "Barlow"'; rows.forEach((r, j) => { r.forEach((v, i) => g.fillText(v, i ? 28 + i * 76 : 12, y + 64 + j * 30)); g.fillRect(8, y + 40 + j * 30, 404, 1.2); }); };
      const c = (n) => String(n).replace('.', ',');
      tab(34, 'min⁻¹', ['A1', 'B1', 'A2', 'B2'], [['', '40', '110', '310', '870'], ['', '130', '360', '1070', '3000']]);
      tab(196, 'mm/U  ↔', ['E', 'F', 'G', 'H'], [3, 4, 5, 6, 7].map((n, j) => [String(n), ...[0, 1, 2, 3].map((i) => c(spec.feed({ n37: j, eh: i }).long))]));
      tab(436, 'mm/U  ↕', ['E', 'F', 'G', 'H'], [3, 4, 5, 6, 7].map((n, j) => [String(n), ...[0, 1, 2, 3].map((i) => c(spec.feed({ n37: j, eh: i }).cross))]));
      tab(676, 'mm  ⌇', ['E', 'F', 'G', 'H'], [3, 4, 5, 6, 7].map((n, j) => [String(n), ...[0, 1, 2, 3].map((i) => c(spec.feed({ n37: j, eh: i }).pitch))]));
    });
    b.at(-352, -40, z + 0.6, () => b.label(t, 112, 240, WHITE)); b.pop();
  }));
  const Z = F + 11;
  m.ctrl('plate', R, [-408, -160, Z - 4], [-296, 80, Z + 2], 'plate');
  m.addLever('ab', R, -222, 66, Z, [0.45, -0.45], { len: 82, hub: 26, ball: 12, tilt: 0.25, hubMat: MAT.black }); m.addLever('r12', R, -112, 66, Z, [0.45, -0.45], { len: 82, hub: 26, ball: 12, tilt: 0.25, hubMat: MAT.black });
  m.addKnob('feedDir', -222, -34, Z, ['←', '→'], { r: 26, span: 180, kind: 'toggle' }); m.addKnob('eh', -222, -126, Z, ['E', 'F', 'G', 'H'], { r: 26 }); m.addKnob('n37', -112, -126, Z, ['3', '4', '5', '6', '7'], { r: 26 });
  m.drive = new DriveView(m, {
    x: -431, depth: 56, color: WHITE, arm: 215, timing: [122, -92, 26], poly: [[-204, -ch - 184], [F - 2, -ch - 184], [F + 4, -44], [F - 4, 112], [F - 26, 128], [-178, 134], [-204, 122]],
    build(b) { b.push(rotY(-HALF)); b.mat(MAT.satin).tube(0, 8, 36, 25, 40, 1); b.mat(MAT.black).cyl(0, 2, 25.5, 32, 0); b.pop(); },
  });
  const top = -ch - 215;
  R.add(kit.node('base', (b) => {
    const y0 = -spec.axisHeight, zf = 262;
    b.mat(DARK); b.boxAt(-440, y0 + 40, -300, 430, top - y0 - 40, zf + 280, 8); b.boxAt(560, y0 + 40, -300, 400, top - y0 - 40, zf + 280, 8); b.boxAt(-20, y0 + 130, -300, 590, top - y0 - 330, zf + 210, 5);
    b.mat(mat(0x3b3e42, 0.48, 0, PAT.paint)); b.boxAt(-460, top - 56, -310, 1440, 60, zf + 360, 6); b.boxAt(-416, y0 + 70, zf - 21, 380, top - y0 - 160, 5, 2);
    b.mat(WHITE).boxAt(-8, top - 160, zf - 160, 566, 88, 170, 4); b.mat(NAVY).boxAt(-8, top - 100, zf + 8, 566, 14, 8, 3);
    b.mat(MAT.dark); for (const x of [-420, 900]) b.boxAt(x, y0, -280, 60, 44, 480, 3); for (const [x, y] of [[-400, 90], [-54, 90], [-400, 520], [-54, 520]]) P.screw(b, x, y0 + y, zf - 16, 6);
  }));
  R.add(kit.node('wall', (b) => {
    b.mat(WHITE); b.boxAt(-20, top + 4, -310, 960, 530, 16, 4); b.boxAt(-20, 176, -314, 980, 60, 130, 8); b.boxAt(190, 236, -314, 330, 74, 120, 6); b.mat(RED).boxAt(110, 236, -300, 80, 74, 100, 5);
    b.mat({ ...mat(0xffffff, 0.5), pat: PAT.emissive, aux: 40 }).boxAt(120, 171, -290, 560, 5, 60, 1);
    b.mat(MAT.satin).at(-60, 158, -120, () => b.cyl(0, 760, 9, 24, 1));
  }));
  // sliding chip guard on the rear rail, parked at the right
  R.add(kit.node('slide', (b) => { b.mat(NAVY); const p = [[-128, 168], [40, 168], [96, 30], [96, 20], [82, 20], [30, 154], [-128, 154]]; b.prismX(p, 640, 660, 2); b.prismX(p, 860, 880, 2); b.boxAt(640, 152, -128, 240, 16, 176, 3); b.push(T(760, 26, 89), rotX(-0.38)).box(240, 16, 14, 3).pop(); }));
  m.addScreen(30, 306, -170, 116, 86, (b) => {
    b.mat(WHITE).at(0, 0, -28, () => b.box(250, 176, 52, 7)); b.mat(mat(0x9ea4a8, 0.4)).at(-0, 0, -1.4, () => b.box(126, 96, 2.4, 2));
    b.mat(mat(0x2f5fa8, 0.4)); for (let i = 0; i < 3; i++) for (let j = 0; j < 5; j++) b.at(78 + i * 16, 46 - j * 15, -1, () => b.box(11, 10, 3, 1)); b.mat(mat(0xd8dadb, 0.5)); for (let i = 0; i < 5; i++) b.at(-48 + i * 24, -62, -1, () => b.box(15, 10, 3, 1));
    b.at(96, 72, -1.4, () => kit.text(b, 'emco', 12, { px: 60, weight: 800, color: '#c4141b' }, WHITE));
  }, 0.1);
  R.add(kit.node('rods', (b) => { b.mat(WHITE).boxAt(-2, -ch - 128, f - 6, 902, 84, 16, 3); b.mat(MAT.dark).boxAt(884, -ch - 136, f - 14, 28, 116, 40, 4); }));
  m.addButton('estop', R, 262, 274, -193, 17, MAT.red, { mushroom: true }); m.addKnob('pot', 456, 274, -194, ['0', '', '', '', '', '', '', '10'], { r: 20, kind: 'pot' });
  m.addButton('main', R, 330, 274, -193, 9, mat(0x3a9b48, 0.3)); m.addKnob('coolant', 388, 274, -194, ['0', '1'], { r: 12, span: 90, kind: 'toggle' });
  const az = f + 68; m.addButton('estop2', m.carriage, 214, -ch - 48, az - 4, 15, MAT.red, { mushroom: true });
  m.addLever('feed', m.carriage, 66, -ch - 58, az + 11, [0, -0.6, 0.6], { len: 46, hub: 13, ball: 9, tilt: 0.3 }); m.addLever('halfNut', m.carriage, 110, -ch - 129, az + 3, [0, -1.0], { len: 48, hub: 13, ball: 9, tilt: 0.3, base: -0.6 });
  m.addLever('lever', m.carriage, 276, -ch - 48, f + 58, [-0.7, 0, 0.7], { len: 84, hub: 20, ball: 13, tilt: 0.2 });
  return m;
}

import { MAT, PAT, mat } from '../gfx/builder.js';
import { DriveView } from './drive.js';
import { MachineModel, P, T, rotX, rotY, cylShieldGlass } from './model.js';

const GREEN = mat(0xaab7ab, 0.42, 0, PAT.paint), DEEP = mat(0x3c4a45, 0.5, 0, PAT.paint), GREY = mat(0x5a5f61, 0.5, 0, PAT.paint);
const PINE = mat(0xc39a66, 0.5, 0, PAT.wood), LEG = mat(0x4a5358, 0.45, 0, PAT.paint);

/**
 * Bench lathe on a workbench. There is no apron and no half nut: the wheel at
 * the right end of the bed turns the lead screw directly.
 */
export function compact5(kit, spec) {
  const ch = spec.centerHeight, g = 0.4, W = 190, f = (W / 2) * g, x1 = 432, top = -ch - 78; // bench top below the spindle axis
  const m = new MachineModel(kit, spec, {
    scale: g, tray: { x: [-20, x1 + 10], z: [-f - 45, f + 75], y: spec.axisHeight + top + 4 },
    bedWidth: W, bedX0: -30, bedX1: x1 / g, bedH: 104, bedColor: DEEP, saddleColor: GREEN, slideColor: GREEN, tailColor: GREEN, tailStyle: 'emco',
    wheelRim: MAT.black, bigWheelRim: MAT.black, solidWheels: true, crossWheelR: 50, crossRing: 36, carWheelR: 72, tailWheelR: 64, screwWheel: [x1 + 6, -ch - 24, f + 9],
    guard: {
      frame(b, d) { const r = d + 14; b.mat(MAT.dark).revolve([[2, r + 1.4], [10, r + 1.4], [10, r], [2, r], [2, r + 1.4]], 22, -0.9, 1.35); b.mat(MAT.satin).revolve([[74, r + 1.2], [77, r + 1.2], [77, r], [74, r], [74, r + 1.2]], 22, -0.9, 1.35); b.at(0, r * Math.cos(-0.9), r * Math.sin(-0.9), () => b.cyl(-6, 80, 3.4, 16, 0.5)); b.push(rotX(1.1)).mat(MAT.black).boxAt(28, r + 1, -3, 24, 8, 6, 2).pop(); },
      glass: (b, d) => cylShieldGlass(d + 14.6, 10, 74, -0.9, 1.35)(b),
      box: (d) => [[2, 0, -d], [78, d + 24, d + 18]],
      pose(n, a, d) { const r = d + 14, y = r * Math.cos(-0.9), z = r * Math.sin(-0.9); n.set(T(0, y, z), rotX(-a * 1.75), T(0, -y, -z)); },
    },
  });
  const R = m.root, F = 58; // front of the headstock
  const chart = kit.atlas.add('compactChart', 460, 300, (c) => {
    c.fillStyle = '#e9ebe7'; c.fillRect(0, 0, 460, 300); c.fillStyle = '#16191b'; c.font = '700 30px "Barlow"'; c.fillText('min⁻¹', 16, 40);
    ['1', '2', '3'].forEach((v, i) => c.fillText(v, 170 + i * 96, 40)); c.font = '600 34px "Barlow"';
    [['BC', 0], ['AC', 3]].forEach(([n, o], j) => { c.fillRect(10, 58 + j * 72, 440, 2); c.fillText(n, 20, 108 + j * 72); for (let i = 0; i < 3; i++) c.fillText(String(spec.rpm({ belt: o + i })), 148 + i * 96, 108 + j * 72); });
    c.fillRect(10, 204, 440, 2); c.fillText('mm/U   0,07   0,14', 20, 254);
  });
  R.add(kit.node('headstock', (b) => {
    b.mat(GREEN); // casting around the spindle, stepped down to the bed
    b.prismX([[-52, -ch - 6], [F - 8, -ch - 6], [F, -ch + 6], [F, 22], [38, 52], [-34, 52], [-52, 30]], -112, -3, 4);
    b.mat(MAT.satin).cyl(-6, 1, 30, 40, 1); b.mat(MAT.black).cyl(-114, -111, 24, 32, 0.5);
    b.mat(DEEP).boxAt(-98, -46, F - 1, 84, 52, 3, 2);
    b.at(-56, -20, F + 2.4, () => kit.text(b, 'COMPACT 5', 11, { px: 60, weight: 700, color: '#f4f5f1' }, DEEP)); b.at(-79, -4, F + 2.4, () => kit.text(b, 'emco', 9, { px: 60, weight: 800, color: '#f4f5f1' }, DEEP));
  }));
  // Motor pulley (A), idler (B) and spindle pulley (C). The radii are worked out
  // from the speeds, the belt from motor to idler always stays on.
  const A = { u: -112, v: -28, r: [20, 25.7, 29, 12], w: [21, 30, 39, 49] }, B = { u: -58, v: 38, r: [12, 15.8, 18.7, 33.6], w: [21, 30, 39, 49] }, C = { u: 0, v: 0, r: [30, 24, 17], w: [21, 30, 39] };
  const at = (p, i) => [p.u, p.v, p.r[i] - 2], motor = (s) => (s.belt < 3 ? (C.r[s.belt] / B.r[s.belt]) * (B.r[3] / A.r[3]) : C.r[s.belt - 3] / A.r[s.belt - 3]);
  A.turn = motor; B.turn = (s) => (motor(s) * A.r[3]) / B.r[3]; C.turn = () => 1;
  m.drive = new DriveView(m, {
    x: -113, depth: 65, color: GREEN, poly: [[-160, -ch - 62], [86, -ch - 62], [86, -34], [F, -20], [F, 34], [30, 80], [-140, 80], [-160, 60]],
    pulleys: [A, B, C],
    face(b) { b.at(F + 0.5, 7, 33, () => { b.push(rotY(Math.PI / 2)).label(chart, 52, 34, mat(0xe9ebe7, 0.4)); b.pop(); }); },
    belts(sel, tight) { const i = sel.belt % 3, w = C.w[i]; return [`${sel.belt}${tight}`, [[[at(A, 3), at(B, 3)], 46.5, 51.5, 2.5], [[at(sel.belt < 3 ? B : A, i), tight ? at(C, i) : [C.u, C.v - 3, C.r[i] + 1]], w - 2.5, w + 2.5, 2.5]]]; },
  });
  R.add(kit.node('motor', (b) => { // behind the headstock, on its own plate
    b.push(T(0, -28, -112)); b.mat(GREY).cyl(-104, 34, 44, 44, 4); b.mat(MAT.dark).cyl(34, 42, 40, 40, 3);
    for (let i = 0; i < 16; i++) { b.push(rotX((i / 16) * Math.PI * 2)).boxAt(-84, 42, -1.3, 100, 5, 2.6, 0.5).pop(); } b.pop();
    b.mat(DEEP).boxAt(-108, -ch - 12, -160, 150, 6, 110, 1.5);
  }));
  R.add(kit.node('bedfeet', (b) => {
    b.mat(GREEN); for (const x of [-104, x1 - 74]) b.prismX([[-f - 14, top], [f + 14, top], [f + 2, -ch - 34], [-f - 2, -ch - 34]], x, x + 72, 3);
    b.mat(MAT.dark); for (const x of [-68, x1 - 38]) for (const z of [-f - 8, f + 8]) b.at(x, top + 6, z, () => b.cylY(0, 7, 5, 6, 0.6));
    b.mat(mat(0x8d9391, 0.4, 0.5)); b.boxAt(-30, top, -f - 60, x1 + 60, 2.5, 2 * f + 150, 1); for (const z of [-f - 60, f + 87]) b.boxAt(-30, top, z, x1 + 60, 13, 3, 1); // chip tray
    // lead screw in front of the bed with its bearings
    b.mat(MAT.steelX).at(0, -ch - 24, f + 9, () => b.cyl(-20, x1 + 2, 6, 24, 0.5)); b.mat(GREEN).boxAt(x1 - 10, -ch - 40, f - 4, 16, 30, 24, 2); b.boxAt(-34, -ch - 44, f - 4, 34, 38, 30, 3);
  }));
  m.carriage.add(kit.node('nut', (b) => { b.mat(GREEN).boxAt(20, (-ch - 34) / g, (f - 2) / g, 90, 22 / g, 20 / g, 4); }));
  // switch box, feed coupling and stop button
  R.add(kit.node('switchbox', (b) => { b.mat(MAT.black).boxAt(-104, -ch - 40, F - 6, 66, 32, 22, 3); b.mat(GREEN).boxAt(-108, -ch - 44, F - 14, 76, 42, 10, 3); }));
  m.addKnob('lever', -56, -ch - 25, F + 16, ['R', '0', 'L'], { span: 135, scale: 0.44 }); m.addButton('estop', R, -86, -ch - 24, F + 16, 16, MAT.red, { mushroom: true, scale: 0.42 });
  m.addButton('feed', R, -17, -ch - 24, f + 26, 17, MAT.black, { scale: 0.5 });
  const socket = kit.node('main', (b) => { b.mat(MAT.white).boxAt(-250, top, -190, 60, 40, 46, 4); b.mat(MAT.red).boxAt(-232, top + 38, -178, 24, 6, 22, 1.5); b.mat(MAT.black).rod([[-190, top + 14, -166], [-160, top + 8, -150], [-120, top + 20, -130], [-104, -60, -120]], 4, 12); });
  R.add(socket); m.ctrl('main', socket, [-255, top, -195], [-185, top + 50, -140], 'button');
  R.add(kit.node('base', (b) => { // workbench
    const y = top - 45, y0 = -spec.axisHeight;
    b.mat(PINE).boxAt(-560, y, -330, 1520, 45, 700, 4); b.mat(LEG); for (const x of [-520, 860]) for (const z of [-300, 270]) b.boxAt(x, y0, z, 60, y - y0, 60, 3);
    for (const z of [-292, 278]) { b.boxAt(-520, y - 70, z, 1440, 66, 44, 3); } b.boxAt(-520, y0 + 160, -286, 1440, 40, 44, 3);
    b.mat(mat(0xd4d8d8, 0.4, 0, PAT.paint)).boxAt(420, y - 400, -290, 430, 396, 590, 4); b.mat(LEG); for (let i = 0; i < 3; i++) b.boxAt(432, y - 132 - i * 130, 300, 406, 122, 6, 2); b.mat(MAT.satin); for (let i = 0; i < 3; i++) b.boxAt(560, y - 60 - i * 130, 306, 150, 10, 14, 3);
  }));
  return m;
}

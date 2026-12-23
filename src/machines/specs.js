import { levers, ratio } from '../sim/drive.js';

/**
 * Machine data. Pure numbers and gearbox logic, no graphics, so the simulation
 * can run without a browser. A new machine needs one entry here and one model
 * builder in src/machines/index.js.
 *
 * z coordinates count from the spindle nose towards the tailstock, x is the
 * radius from the spindle axis towards the operator (all mm).
 *
 * selectors   mechanical gear controls, in the order they appear on the machine
 * rpm(s)      fixed speed, or {min, max} when a potentiometer sets the speed
 * feed(s, i)  {long, cross} in mm/rev and thread pitch in mm. `i` is the ratio of
 *             the change gears, left out for the train the machine comes with
 *
 * dial        slide travel in mm for one turn of each handwheel, and `...Div`,
 *             the value of one line on its scale ring. With `xDia` the ring of
 *             the cross slide shows the diameter, otherwise the slide travel
 * feedMax     fastest power feed the maker allows, mm/min
 *
 * Optional, for machines that differ from a big centre lathe:
 * fixedNut    the lead screw nut cannot be opened: feed and thread share one
 *             coupling, the way back is made by reversing the motor
 * grip        clamping force of the chuck in N (default 21000)
 * maxWork     largest bar the chuck takes
 * oil         a brush with cutting oil instead of a coolant pump
 * drive       wheels or belts behind the end cover that the operator changes by
 *             hand, see src/sim/drive.js:
 *   std         train the machine comes with, null when it is not a gear train
 *   wheels      teeth of the wheels on the shelf
 *   rows        chart: {p: pitch in mm, or threads per inch with `inch`, t: train,
 *               code: lever positions}
 *   beltSel     selector that is really a belt on step pulleys
 *   flips       a gear train turns the feed the other way than `std`
 *   A, D, module, shaft, side, box   first and last shaft, tooth module, shaft
 *               radius, side of the stud and room inside the cover, all in mm
 */

// Manual Praktikant GS, table 5.1.1 (standard change gears 21-120-63)
const PRAKTIKANT_FEED = {
  DK: [0.01926, 0.02311, 0.02697, 0.03082], DL: [0.03852, 0.04623, 0.05393, 0.06164], DM: [0.07704, 0.09245, 0.10786, 0.12327],
  CK: [0.09631, 0.11557, 0.13483, 0.15409], CL: [0.19261, 0.23113, 0.26965, 0.30818], CM: [0.38522, 0.46226, 0.53931, 0.61635],
};
// Table 5.2, lead screw 6 mm
const PRAKTIKANT_PITCH = {
  DK: [0.25, 0.3, 0.35, 0.4], DL: [0.5, 0.6, 0.7, 0.8], DM: [1, 1.2, 1.4, 1.6],
  CK: [1.25, 1.5, 1.75, 2], CL: [2.5, 3, 3.5, 4], CM: [5, 6, 7, 8],
};

// Manual Emcomat 17/20, feed and thread diagrams (change gears 40-120-100-80)
const EMCO_LONG = [[0.045, 0.09, 0.18, 0.36], [0.056, 0.112, 0.225, 0.45], [0.07, 0.14, 0.281, 0.562], [0.084, 0.168, 0.337, 0.675], [0.098, 0.196, 0.393, 0.787]];
const EMCO_CROSS = [[0.023, 0.046, 0.092, 0.185], [0.029, 0.058, 0.118, 0.232], [0.036, 0.072, 0.145, 0.29], [0.043, 0.087, 0.174, 0.348], [0.05, 0.101, 0.203, 0.406]];
const EMCO_PITCH = [[0.4, 0.8, 1.6, 3.2], [0.5, 1, 2, 4], [0.625, 1.25, 2.5, 5], [0.75, 1.5, 3, 6], [0.875, 1.75, 3.5, 7]];

/** Chart rows from [pitch, train, levers]. */
const rows = (list, inch = false) => list.map(([p, t, code = '']) => ({ p, t, code, inch }));

// Manual Praktikant GS, table 5.2.1. Inch pitches need the 127 wheel: 120 to 127
// turns the 6 mm lead screw into one with a quarter of an inch.
const PRAKTIKANT_ROWS = [
  ...rows([[0.45, [21, 120, 120, 56], 'DHK'], [0.75, [28, 120, 120, 56], 'DEL'], [4.5, [21, 120, 120, 56], 'CHL'], [5.5, [33, 120, 120, 63], 'CGL'], [9, [21, 120, 120, 56], 'CHM'], [10, [30, 120, 120, 63], 'CGM'], [11, [33, 120, 120, 63], 'CGM'], [12, [28, 120, 120, 56], 'CHM']]),
  ...rows([[80, 21, 63, 'DFK'], [72, 28, 63, 'DEK'], [64, 28, 56, 'DEK'], [60, 28, 63, 'DFK'], [56, 30, 63, 'DFK'], [52, 24, 39, 'DEK'], [48, 35, 63, 'DFK'], [44, 24, 33, 'DEK'], [40, 21, 63, 'DFL'], [36, 28, 63, 'DEL'], [32, 28, 56, 'DEL'], [30, 28, 63, 'DFL'], [28, 30, 63, 'DFL'], [27, 32, 54, 'DEL'], [26, 24, 39, 'DEL'], [24, 35, 63, 'DFL'], [22, 24, 33, 'DEL'], [20, 21, 63, 'DFM'], [19, 32, 38, 'DEL'], [18, 28, 63, 'DEM'], [16, 21, 63, 'CFK'], [14, 30, 63, 'DFM'], [13, 24, 39, 'DEM'], [12, 35, 63, 'DFM'], [11.5, 32, 46, 'DEM'], [11, 24, 33, 'DEM'], [10, 28, 56, 'DHM'], [9, 35, 63, 'DHM'], [8, 21, 63, 'CFL'], [7, 24, 63, 'CFL'], [6, 28, 63, 'CFL'], [5, 32, 35, 'CGK'], [4.5, 28, 63, 'CHL'], [4, 21, 63, 'CFM'], [3.5, 24, 63, 'CFM'], [3, 28, 63, 'CFM'], [2.75, 32, 33, 'CFL'], [2.5, 32, 35, 'CGL'], [2.25, 28, 63, 'CHM'], [2, 28, 56, 'CHM']]
    .map(([n, a, d, code]) => [n, [a, 120, 127, d], code]), true),
];
// Manual Emcomat 17/20, thread diagrams p. 44. The belt runs like 40-120-100-80.
const INCH = (t, col) => Object.entries(col).flatMap(([lever, n]) => 'EFGH'.split('').map((l, i) => [n / 2 ** i, t, l + lever]));
const EMCO_ROWS = [
  ...rows([['E6', 0.6], ['E7', 0.7], ['F6', 1.2], ['F7', 1.4], ['G6', 2.4], ['G7', 2.8], ['H6', 4.8], ['H7', 5.6]].map(([code, p]) => [p, [40, 120, 80, 80, 100], code])),
  ...rows([
    ...INCH([30, 75, 120, 127, 70], { 7: 32, 4: 56 }), ...INCH([30, 70, 120, 127, 75], { 5: 48, 6: 40 }), ...INCH([40, 70, 120, 127, 75], { 5: 36 }),
    ...INCH([50, 70, 100, 127, 95], { 4: 38 }), ...INCH([40, 70, 110, 127, 80], { 4: 44 }), ...INCH([30, 70, 120, 127, 65], { 4: 52 }),
  ].sort((a, b) => b[0] - a[0]), true),
];
// Compact 5: the manual gives the wheels of the set and says 10 metric and 14 inch
// pitches. The trains are worked out from these wheels and the 1.5 mm lead screw.
// Without a 127 wheel the inch pitches are off by 0.05 to 0.06 %.
const COMPACT_ROWS = [
  ...rows([[0.25, [20, 50, 25, 60]], [0.3, [20, 50, 30, 60]], [0.35, [20, 50, 35, 60]], [0.4, [20, 50, 40, 60]], [0.45, [20, 40, 30, 50]], [0.5, [20, 25, 25, 60]], [0.6, [20, 26, 26, 50]], [0.7, [35, 30, 20, 50]], [0.75, [25, 26, 26, 50]], [0.8, [20, 50, 40, 30]], [1, [20, 36, 36, 30]], [1.25, [25, 34, 34, 30]], [1.5, [40, 20, 25, 50]], [1.75, [35, 34, 34, 30]], [2, [40, 26, 26, 30]], [2.5, [50, 25, 25, 30]]]),
  ...rows([[48, [20, 34, 30, 50]], [44, [30, 26, 20, 60]], [40, [20, 34, 36, 50]], [36, [20, 50, 40, 34]], [32, [20, 34, 36, 40]], [28, [20, 34, 36, 35]], [24, [30, 34, 40, 50]], [22, [20, 40, 40, 26]], [20, [36, 34, 40, 50]], [16, [36, 26, 26, 34]], [14, [36, 34, 40, 35]], [12, [30, 34, 40, 25]], [11, [40, 30, 30, 26]], [10, [36, 25, 40, 34]]], true),
];

const COMMODOR_BASE = [1, 1.125, 1.25, 1.375, 1.5, 1.75, 1.875, 2];
const COMMODOR_MULT = [0.25, 0.5, 1, 2, 4];

export const SPECS = [
  {
    id: 'praktikant-gsd', name: 'WEILER Praktikant GSD', short: 'Praktikant GSD', phase: 1,
    centers: 650, centerHeight: 160, swing: 320, swingCross: 190, bore: 43, power: [2.6, 3.1],
    speedText: '48 – 2 500', speeds: 16, feeds: 24, threads: '0,25 – 8', quill: 85, taper: 'MK3', quillD: 40,
    size: [1770, 900, 1570], mass: 1050, axisHeight: 1060,
    travel: { z: [58, 690], x: [-22, 128], comp: 100 },
    chuck: { d: 160, body: 72, jaw: 34, maxRpm: 4000 },
    // Manual Praktikant GS, 3.3.5 to 3.3.8
    dial: { z: 25, zDiv: 0.1, x: 3, xDiv: 0.02, comp: 3, compDiv: 0.02, quill: 3, quillDiv: 0.02 }, feedMax: { z: 500, x: 200 },
    leadscrew: 6, backlash: 0.14, stiffness: 26000, dro: true, coolantStd: true, accel: 1500,
    selectors: [
      { id: 'g14', group: 'speed', positions: ['1', '2', '3', '4'], value: 2 },
      { id: 'gwv', group: 'speed', positions: ['W', 'V'], value: 1 },
      { id: 'motor', group: 'speed', positions: ['I', 'II'], value: 0, electric: true },
      { id: 'cd', group: 'feed', positions: ['C', 'D'], value: 1 },
      { id: 'eh', group: 'feed', positions: ['E', 'F', 'G', 'H'], value: 1 },
      { id: 'km', group: 'feed', positions: ['K', 'L', 'M'], value: 2 },
    ],
    rpm: (s) => [48, 80, 125, 200, 315, 500, 800, 1250][s.g14 + s.gwv * 4] * (s.motor ? 2 : 1),
    feed(s, i = 1 / 3) {
      const k = 'CD'[s.cd] + 'KLM'[s.km], q = i * 3; // 21-120-63 is one to three
      const long = PRAKTIKANT_FEED[k][s.eh] * q;
      return { long, cross: long * 0.32, pitch: PRAKTIKANT_PITCH[k][s.eh] * q };
    },
    // Teeth from the manual, module and shaft positions estimated from fig. 4-16
    drive: { std: [21, 120, 120, 63], wheels: [21, 24, 28, 30, 32, 33, 35, 38, 39, 46, 54, 56, 63, 105, 120, 127], rows: PRAKTIKANT_ROWS, module: 1.5, shaft: 13, side: -1, A: [90, -40], D: [105, -190], box: [-172, 162, -256, 66] },
  },
  {
    id: 'compact-5', name: 'EMCO Compact 5', short: 'Compact 5', phase: 1,
    centers: 350, centerHeight: 65, swing: 130, swingCross: 80, bore: 16, power: [0.3, 0.3],
    speedText: '200 – 2 400', speeds: 6, feeds: 2, threads: '0,25 – 2,5', quill: 35, taper: 'MK1', quillD: 22,
    size: [760, 410, 230], mass: 20, axisHeight: 1095,
    travel: { z: [44, 385], x: [-10, 46], comp: 45 },
    chuck: { d: 80, body: 42, jaw: 24, maxRpm: 3000 }, grip: 9000, maxWork: 60,
    // Manual: 1.5 mm per turn along, 2.5 mm on the diameter across. Its lines are
    // published for the top slide, but not the travel per turn: 1.25 is assumed,
    // and 1.5 for the quill.
    dial: { z: 1.5, zDiv: 0.05, x: 1.25, xDiv: 0.05, xDia: true, comp: 1.25, compDiv: 0.05, quill: 1.5, quillDiv: 0.05 },
    leadscrew: 1.5, backlash: 0.1, stiffness: 7000, dro: false, coolantStd: false, accel: 2400, fixedNut: true, oil: true,
    selectors: [
      // Belt: BC runs over the idler pulley, AC straight from the motor.
      { id: 'belt', group: 'speed', positions: ['BC1', 'BC2', 'BC3', 'AC1', 'AC2', 'AC3'], value: 2 },
      // Clutch of the feed mechanism, without effect when change gears are fitted
      { id: 'clutch', group: 'feed', unit: 'mm', positions: ['0.07', '0.14'], value: 0 },
    ],
    rpm: (s) => [200, 330, 550, 950, 1500, 2400][s.belt],
    // the lead screw also drives the feed
    feed(s, i) { const pitch = i ? this.leadscrew * i : [0.07, 0.14][s.clutch]; return { long: pitch, cross: 0, pitch }; },
    drive: { std: null, wheels: [20, 25, 26, 30, 34, 35, 36, 40, 50, 60, 72], rows: COMPACT_ROWS, beltSel: 'belt', module: 0.7, shaft: 5, side: 1, A: [30, -50], D: [47, -89], box: [-60, 84, -124, 10] },
  },
  {
    id: 'emcomat-17d', name: 'EMCO Emcomat 17D', short: 'Emcomat 17D', phase: 3,
    centers: 700, centerHeight: 170, swing: 340, swingCross: 190, bore: 50, power: [5.3, 5.3],
    speedText: '40 – 3 000', speeds: 0, feeds: 20, threads: '0,4 – 7', quill: 120, taper: 'MK3', quillD: 50,
    size: [1650, 1060, 1635], mass: 755, axisHeight: 1103,
    travel: { z: [62, 735], x: [-24, 150], comp: 110 },
    chuck: { d: 200, body: 82, jaw: 38, maxRpm: 3500 },
    // Lines per manual p. 18. Travel per turn: top slide read from the ring in the
    // brochure (2 mm), carriage and cross slide counted there (25 and 3 mm fit
    // best), quill assumed.
    dial: { z: 25, zDiv: 0.2, x: 3, xDiv: 0.05, xDia: true, comp: 2, compDiv: 0.025, quill: 5, quillDiv: 0.1 },
    leadscrew: 6, backlash: 0.12, stiffness: 28000, dro: true, coolantStd: false, accel: 1800, pot: true,
    selectors: [
      { id: 'ab', group: 'speed', positions: ['A', 'B'], value: 1 },
      { id: 'r12', group: 'speed', positions: ['1', '2'], value: 1 },
      { id: 'eh', group: 'feed', positions: ['E', 'F', 'G', 'H'], value: 1 },
      { id: 'n37', group: 'feed', positions: ['3', '4', '5', '6', '7'], value: 1 },
    ],
    rpm: (s) => [{ min: 40, max: 130 }, { min: 110, max: 360 }, { min: 310, max: 1070 }, { min: 870, max: 3000 }][s.ab + s.r12 * 2],
    feed: (s, i = 0.5) => ({ long: EMCO_LONG[s.n37][s.eh] * i * 2, cross: EMCO_CROSS[s.n37][s.eh] * i * 2, pitch: EMCO_PITCH[s.n37][s.eh] * i * 2 }), // the belt is one to two
    // Accessory D3Z 200. The manual lists ten wheels for it, the others are the ones its diagrams use.
    drive: { std: null, flips: true, wheels: [30, 40, 50, 60, 63, 65, 70, 75, 75, 80, 95, 100, 110, 120, 127], rows: EMCO_ROWS, module: 1.1, shaft: 10, side: 1, A: [50, -20], D: [100, -260], box: [-200, 200, -350, 122] },
  },
  {
    id: 'commodor-180-gsd', name: 'WEILER Commodor 180 GSD', short: 'Commodor 180 GSD', phase: 4,
    centers: 1000, centerHeight: 180, swing: 380, swingCross: 180, bore: 56, power: [2.2, 4.4],
    speedText: '25 – 2 000', speeds: 18, feeds: 200, threads: '0,3 – 10', quill: 150, taper: 'MK4', quillD: 60,
    size: [2400, 1310, 1585], mass: 1750, axisHeight: 1110,
    travel: { z: [64, 1040], x: [-26, 190], comp: 115 },
    chuck: { d: 200, body: 86, jaw: 40, maxRpm: 3500 },
    // Not published. Same handwheels as the Praktikant of the same maker.
    dial: { z: 25, zDiv: 0.1, x: 3, xDiv: 0.02, comp: 3, compDiv: 0.02, quill: 3, quillDiv: 0.02 },
    leadscrew: 6, backlash: 0.1, stiffness: 42000, dro: true, coolantStd: true, accel: 1100,
    selectors: [
      { id: 'k13', group: 'speed', positions: ['1', '2', '3'], value: 1 },
      { id: 'abc', group: 'speed', positions: ['A', 'B', 'C'], value: 1 },
      { id: 'motor', group: 'speed', positions: ['I', 'II'], value: 0, electric: true },
      { id: 'ae', group: 'feed', positions: ['A', 'B', 'C', 'D', 'E'], value: 1 },
      { id: 'n18', group: 'feed', positions: ['1', '2', '3', '4', '5', '6', '7', '8'], value: 4 },
    ],
    // Published: 25 - 2000 rpm in 9 gears x 2 motor speeds. The steps in
    // between are the standard R5 series that fits these limits.
    rpm: (s) => [25, 40, 63, 100, 160, 250, 400, 630, 1000][s.k13 + s.abc * 3] * (s.motor ? 2 : 1),
    // Published: 200 feeds. A representative 40 of them are modelled.
    feed(s) {
      const pitch = COMMODOR_BASE[s.n18] * COMMODOR_MULT[s.ae];
      return { long: pitch * 0.1125, cross: pitch * 0.05625, pitch };
    },
  },
];

/** Shortest stick-out: bars thicker than the spindle bore cannot go through. */
export function minStickOut(s, d, len) {
  const jaw = s.chuck.jaw - 2, deep = s.chuck.body + s.chuck.jaw + 150;
  return d < s.bore - 1 ? Math.max(8, len - deep) : Math.max(8, len - jaw);
}
/** Feed and pitch with the levers of a chart row and its wheels fitted. */
export const rowFeed = (s, row) => s.feed({ ...Object.fromEntries(s.selectors.map((q) => [q.id, q.value])), ...levers(s, row.code) }, ratio(row.t));
/** Slide travel in mm for one line on the scale ring. */
export const dialStep = (s, axis) => s.dial[`${axis}Div`] * (axis === 'x' && s.dial.xDia ? 0.5 : 1);
export const fits = (s, stock) => stock.d <= (s.maxWork ?? Infinity);
export const spec = (id) => SPECS.find((m) => m.id === id);

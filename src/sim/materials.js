/**
 * Workpiece materials.
 *
 * kc11 / mc   Kienzle constants (N/mm², -)
 * hb          Brinell hardness
 * rho         density (g/cm³)
 * k / cp      thermal conductivity (W/mK) / heat capacity (J/gK)
 * alpha       linear expansion (1/K)
 * E           Young's modulus (N/mm²)
 * vc          recommended cutting speed window per cutting material (m/min)
 * chip        'long' | 'medium' | 'short' | 'dust'
 * breakFeed   feed above which a long chip starts to break (mm/rev)
 * look        rendering hints: raw skin and freshly cut metal
 */
export const MATERIALS = {
  s235: {
    name: 'S235JR', number: '1.0038', group: 'steel',
    kc11: 1780, mc: 0.17, hb: 120, rho: 7.85, k: 54, cp: 0.46, alpha: 12e-6, E: 210000, heat: 1.0,
    vc: { hss: [25, 35], p25: [140, 220], k10: [80, 120], cermet: [180, 300] },
    chip: 'long', breakFeed: 0.22, bue: 1, abrasion: 1, tint: true, wet: true, price: 1.6,
    look: { raw: [0.17, 0.165, 0.17], rawRough: 0.72, rawMetal: 0.35, rust: 0.42, cut: [0.66, 0.655, 0.65], cutRough: 0.2 },
  },
  s11smn30: {
    name: '11SMn30', number: '1.0715', group: 'steel',
    kc11: 1200, mc: 0.18, hb: 130, rho: 7.85, k: 50, cp: 0.46, alpha: 12e-6, E: 210000, heat: 0.9,
    vc: { hss: [35, 50], p25: [180, 280], k10: [100, 150], cermet: [220, 360] },
    chip: 'short', breakFeed: 0.06, bue: 0.3, abrasion: 0.8, tint: true, wet: true, price: 2.1,
    look: { raw: [0.46, 0.46, 0.47], rawRough: 0.42, rawMetal: 0.85, rust: 0.05, cut: [0.7, 0.695, 0.69], cutRough: 0.17 },
  },
  c45: {
    name: 'C45', number: '1.0503', group: 'steel',
    kc11: 2220, mc: 0.14, hb: 200, rho: 7.85, k: 48, cp: 0.47, alpha: 11.5e-6, E: 210000, heat: 1.08,
    vc: { hss: [20, 30], p25: [120, 200], k10: [70, 110], cermet: [160, 260] },
    chip: 'medium', breakFeed: 0.16, bue: 0.6, abrasion: 1.2, tint: true, wet: true, price: 1.9,
    look: { raw: [0.13, 0.13, 0.14], rawRough: 0.66, rawMetal: 0.45, rust: 0.25, cut: [0.63, 0.625, 0.62], cutRough: 0.18 },
  },
  '42crmo4': {
    name: '42CrMo4+QT', number: '1.7225', group: 'steel',
    kc11: 2500, mc: 0.26, hb: 300, rho: 7.8, k: 42, cp: 0.46, alpha: 11.5e-6, E: 210000, heat: 1.18,
    vc: { hss: [12, 18], p25: [90, 150], k10: [50, 80], cermet: [120, 200] },
    chip: 'medium', breakFeed: 0.14, bue: 0.2, abrasion: 1.7, tint: true, wet: true, price: 3.2,
    look: { raw: [0.1, 0.1, 0.115], rawRough: 0.6, rawMetal: 0.5, rust: 0.08, cut: [0.6, 0.6, 0.605], cutRough: 0.15 },
  },
  x5crni: {
    name: 'X5CrNi18-10', number: '1.4301', group: 'stainless',
    kc11: 2350, mc: 0.21, hb: 190, rho: 7.9, k: 15, cp: 0.5, alpha: 16e-6, E: 200000, heat: 1.35,
    vc: { hss: [10, 16], p25: [90, 150], k10: [60, 100], cermet: [100, 170] },
    chip: 'long', breakFeed: 0.3, bue: 1.3, abrasion: 1.6, tint: true, wet: true, price: 5.4,
    look: { raw: [0.52, 0.51, 0.5], rawRough: 0.5, rawMetal: 0.9, rust: 0, cut: [0.68, 0.665, 0.64], cutRough: 0.16 },
  },
  alu6082: {
    name: 'EN AW-6082 T6', number: '3.2315', group: 'alu',
    kc11: 700, mc: 0.25, hb: 95, rho: 2.7, k: 170, cp: 0.9, alpha: 23.4e-6, E: 70000, heat: 0.75,
    vc: { hss: [80, 150], p25: [200, 450], k10: [250, 800], cermet: [200, 400] },
    chip: 'long', breakFeed: 0.25, bue: 1.2, abrasion: 0.5, tint: false, wet: true, price: 6.8,
    look: { raw: [0.62, 0.63, 0.64], rawRough: 0.55, rawMetal: 0.8, rust: 0, cut: [0.88, 0.885, 0.89], cutRough: 0.16 },
  },
  cuzn39pb3: {
    name: 'CuZn39Pb3', number: 'CW614N', group: 'brass',
    kc11: 780, mc: 0.18, hb: 110, rho: 8.47, k: 120, cp: 0.38, alpha: 20.9e-6, E: 97000, heat: 0.7,
    vc: { hss: [60, 120], p25: [180, 350], k10: [200, 450], cermet: [180, 350] },
    chip: 'short', breakFeed: 0.02, bue: 0.1, abrasion: 0.4, tint: false, wet: false, price: 9.5,
    look: { raw: [0.5, 0.36, 0.16], rawRough: 0.48, rawMetal: 0.85, rust: 0, cut: [0.88, 0.68, 0.32], cutRough: 0.14 },
  },
  gjl250: {
    name: 'EN-GJL-250', number: '5.1301', group: 'cast',
    kc11: 1160, mc: 0.26, hb: 210, rho: 7.2, k: 48, cp: 0.5, alpha: 10.5e-6, E: 110000, heat: 0.85,
    vc: { hss: [15, 25], p25: [70, 110], k10: [90, 160], cermet: [100, 160] },
    chip: 'dust', breakFeed: 0, bue: 0, abrasion: 2.0, tint: false, wet: false, price: 3.9,
    look: { raw: [0.11, 0.105, 0.1], rawRough: 0.88, rawMetal: 0.15, rust: 0.3, cut: [0.42, 0.42, 0.425], cutRough: 0.36 },
  },
  pom: {
    name: 'POM-C', number: 'POM', group: 'plastic',
    kc11: 150, mc: 0.2, hb: 25, rho: 1.41, k: 0.31, cp: 1.5, alpha: 110e-6, E: 2800, heat: 0.25,
    vc: { hss: [100, 250], p25: [200, 500], k10: [250, 600], cermet: [200, 500] },
    chip: 'long', breakFeed: 9, bue: 0, abrasion: 0.1, tint: false, wet: false, price: 11,
    look: { raw: [0.86, 0.86, 0.84], rawRough: 0.5, rawMetal: 0, rust: 0, cut: [0.92, 0.92, 0.9], cutRough: 0.34 },
  },
};

export const material = (id) => MATERIALS[id];

/** Bars that are always in the rack: exactly what the handbook needs. */
export const STANDARD_STOCK = [
  { material: 's235', shape: 'round', d: 30, l: 80 },
  { material: 's235', shape: 'round', d: 30, l: 100 },
  { material: 's11smn30', shape: 'round', d: 25, l: 100 },
  { material: 's11smn30', shape: 'round', d: 40, l: 70 },
  { material: 'c45', shape: 'round', d: 30, l: 180 },
  { material: 'c45', shape: 'round', d: 40, l: 90 },
  { material: 'c45', shape: 'round', d: 60, l: 80 },
  { material: 'c45', shape: 'round', d: 80, l: 90 },
  { material: 'c45', shape: 'square', d: 40, l: 60 },
  { material: '42crmo4', shape: 'round', d: 50, l: 100 },
  { material: 'x5crni', shape: 'round', d: 30, l: 100 },
  { material: 'alu6082', shape: 'round', d: 30, l: 100 },
  { material: 'alu6082', shape: 'round', d: 60, l: 70 },
  { material: 'cuzn39pb3', shape: 'round', d: 40, l: 70 },
  { material: 'cuzn39pb3', shape: 'hex', d: 32, l: 70 },
  { material: 'gjl250', shape: 'round', d: 80, l: 60 },
];

export const ORDER_DIAMETERS = [12, 16, 20, 25, 30, 32, 35, 40, 45, 50, 60, 70, 80, 90, 100];
export const ORDER_LENGTHS = [40, 60, 80, 100, 120, 150, 180, 220, 260, 300, 400];

export function stockVolume({ shape, d, l }) {
  const a = shape === 'square' ? d * d : shape === 'hex' ? 0.866 * d * d : (Math.PI / 4) * d * d;
  return a * l; // mm³
}
export const stockMass = (s) => (stockVolume(s) * MATERIALS[s.material].rho) / 1e6; // kg
export const stockPrice = (s) => stockMass(s) * MATERIALS[s.material].price * 1.3 + 1.8;

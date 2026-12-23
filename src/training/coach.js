import { MATERIALS } from '../sim/materials.js';
import { feedFor, recommend } from '../sim/tools.js';

/** Rules in order of importance: [id, severity, condition(lathe, app)] */
const RULES = [
  ['reverse', 'bad', (m) => m.cut.active && m.cut.wrong],
  ['overload', 'bad', (m) => m.cut.active && m.cut.edgeLoad > 0.72 && !m.tail.drilling],
  ['hold', 'bad', (m) => m.cut.active && m.cut.holdLoad > 0.62 && !m.tail.drilling],
  ['power', 'bad', (m) => m.load > 0.95],
  ['packed', 'bad', (m) => m.tail.drilling && m.cut.packed > 0.15],
  ['hot', 'bad', (m, a) => m.cut.active && m.tool && !m.tail.drilling && m.tool.temp > a.grade(m.tool).maxTemp * 0.95],
  ['worn', 'warn', (m) => m.cut.active && !m.tail.drilling && m.tool?.wear > 0.7],
  ['chatter', 'warn', (m) => m.cut.active && m.cut.chatter > 0.3],
  ['height', 'warn', (m) => m.cut.active && turning(m) && Math.abs(m.tool.height) > 0.12],
  ['vcHigh', 'warn', (m) => m.cut.active && turning(m) && m.cut.vc > window(m)[1] * 1.2],
  ['bue', 'info', (m) => m.cut.active && turning(m) && m.cut.bue > 1.2 && slow(m, 0.75)],
  ['vcLow', 'info', (m) => m.cut.active && turning(m) && m.cut.r > 5 && slow(m, 0.55)],
  ['scale', 'info', (m) => m.cut.active && turning(m) && m.cut.raw > 0.5 && m.cut.depth < 0.3 && m.wp?.part.mat.group === 'steel' && !m.wp.part.mat.name.startsWith('11S')],
  ['tangle', 'warn', (m, a) => a.chips?.tangled],
  ['slender', 'warn', (m) => m.spinning && m.wp && !m.wp.supported && !m.steady && m.wp.stickOut > m.wp.part.stock.d * 3.6],
  ['clamp', 'warn', (m) => m.wp && m.wp.clampLen < 14 && m.spinning && !m.wp.supported],
  ['dry', 'info', (m) => m.cut.active && !m.coolant && m.tool?.grade === 'hss' && m.wp?.part.mat.wet && m.cut.temp > 380],
];
const turning = (m) => m.tool && !m.tail.drilling && ['turn', 'bore'].includes(m.cut.kind);
const window = (m) => MATERIALS[m.wp.part.material].vc[m.tool.grade];

/** Diameter the speed is chosen for. On a face that is its rim, the middle is always slow. */
const rim = (m) => { const r = m.cut.r || m.wp.part.stock.d / 2; return Math.max(4, 2 * r, m.cut.inside || !m.cut.active ? 0 : m.wp.part.outer(m.cut.z - m.wp.z0 - 1.5).d || 0); };
const slow = (m, k) => (Math.PI * rim(m) * Math.abs(m.rpm)) / 1000 < window(m)[0] * k;

/** Watches the machine like an instructor and names the most urgent thing. */
export class Coach {
  constructor(app) { this.app = app; this.current = null; this.since = 0; this.cand = null; }
  poll(dt) {
    const m = this.app.lathe; if (!m || m.accident || !this.app.settings.coach) { this.current = null; return; }
    const hit = RULES.find((r) => r[2](m, this.app)), id = hit?.[0] ?? null;
    if (id !== this.cand) { this.cand = id; this.since = 0; } else this.since += dt;
    if (id && this.since >= 0.5) this.current = { id, level: hit[1] }; else if (!id && this.since > 2.5) this.current = null;
  }
  /** Numbers that go into the hint texts. */
  vars() {
    const m = this.app.lathe, tool = m.tool; if (!tool || !m.wp) return {};
    const r = recommend(tool, m.wp.part.mat, false, m.spec), n = Math.min(this.app.maxRpm, (1000 * r.vc) / (Math.PI * rim(m)));
    return { vc: Math.round(r.vc), n: Math.round(n / 10) * 10, f: feedFor(r, m.spec, Math.abs(m.setRpm)).toFixed(2) };
  }
}

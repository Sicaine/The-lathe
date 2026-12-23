import { Sound } from './audio/sound.js';
import { Emitter, clamp } from './core/events.js';
import { M4 } from './core/math.js';
import * as store from './core/store.js';
import { Atlas } from './gfx/atlas.js';
import { Node, REFINE, Renderer, WorkView } from './gfx/renderer.js';
import { num, t } from './i18n/index.js';
import { buildMachine, fits, spec } from './machines/index.js';
import { Kit } from './machines/parts.js';
import { Lathe } from './sim/lathe.js';
import { MATERIALS, STANDARD_STOCK } from './sim/materials.js';
import { DEFAULT_TOOLS, GRADES, makeTool, recommend, rpmFor, tipOffset } from './sim/tools.js';
import { Workpiece } from './sim/workpiece.js';
import { Coach } from './training/coach.js';
import { Trainer } from './training/trainer.js';
import { OrbitCamera } from './world/camera.js';
import { Chips } from './world/chips.js';
import { DroScreen } from './world/dro.js';
import { PLACES, ROOM, Workshop } from './world/workshop.js';

const T = M4.translate, BENCH_TOP = 970, BIN_SHOWN = 6;
/** Closer camera places for a bench lathe: [eye, target]. */
const SMALL = {
  machine: (H) => [[330, H + 400, 1080], [130, H - 60, 0]],
  work: (H, end) => [[end + 78, H + 185, 175], [Math.max(76, end - 14), H - 4, 5]],
  head: (H) => [[-150, H + 90, 520], [-90, H - 20, 40]],
  drive: (H) => [[-690, H + 85, 90], [-140, H + 6, -70]],
  tail: (H, end, L) => [[(end + L.tail.z) / 2 + 170, H + 200, 540], [(end + L.tail.z) / 2 + 55, H - 15, 0]],
};

/**
 * Owns the scene, the machine and everything the trainee carries around.
 * The user interface listens to the events and calls the methods below.
 */
export class App extends Emitter {
  constructor(canvas) {
    super();
    this.canvas = canvas;
    this.r = new Renderer(canvas); this.atlas = new Atlas(); this.kit = new Kit(this.r, this.atlas);
    this.root = new Node('root'); this.shop = new Workshop(this.kit); this.root.add(this.shop.root);
    this.models = {}; this.model = null; this.lathe = null;
    this.cam = new OrbitCamera(); this.sound = new Sound(); this.screen = new DroScreen(this.r);
    this.tools = DEFAULT_TOOLS(); this.tailTools = new Map();
    this.items = []; this.hand = null; this.ordered = []; this.orders = [];
    this.delivered = []; this.views = new Map(); this.flying = null;
    this.keys = new Set(); this.awake = 2; this.time = 0; this.station = 'machine'; this.playing = false; this.stats = { ms: 16, idle: false }; this.still = 0;
    this.trainer = new Trainer(this); this.coach = new Coach(this);
    this.settings = { quality: 'auto', coach: true, muted: false, freeMove: false, ...JSON.parse(localStorage.getItem('lathe.settings') ?? '{}') };
    this.sound.mute(this.settings.muted); this.applyQuality();
    this.shop.setStock(this.stock);
    new ResizeObserver(() => this.wake(0.2)).observe(canvas);
  }
  get stock() { return [...STANDARD_STOCK, ...this.ordered].slice(0, 24); }
  saveSettings() { localStorage.setItem('lathe.settings', JSON.stringify(this.settings)); }
  applyQuality() {
    const q = this.settings.quality, dpr = Math.min(devicePixelRatio || 1, 2), low = q === 'low', high = q === 'high';
    this.maxScale = low ? Math.min(1, dpr * 0.75) : high ? Math.max(1.5, dpr) : dpr;
    Object.assign(this.r.quality, { scale: this.maxScale, ao: !low, bloom: !low, msaa: low ? 2 : 4, deep: !low, taps: low ? 6 : high ? 18 : 12 });
    this.stats.wait = 0;
    this.wake(1);
  }
  grade(tool) { return GRADES[tool.grade]; }
  wake(s = 0.4) { this.awake = Math.max(this.awake, s); }

  // --- machine ---------------------------------------------------------------

  setMachine(id) {
    if (this.lathe?.spec.id === id) return;
    if (this.lathe?.wp) this.unload(true);
    if (this.model) this.root.remove(this.model.root);
    if (!this.models[id]) {
      this.models[id] = buildMachine(id, this.kit);
      this.#lettering();
    }
    const m = this.model = this.models[id], L = this.lathe = new Lathe(spec(id)), s = m.style;
    this.root.add(m.root);
    const f = s.bedWidth / 2, H = L.spec.axisHeight;
    const tray = s.tray ?? { x: [-40, s.bedX1 ?? 900], z: [-f - 130, f + 190], y: H - L.spec.centerHeight - (s.bedH ?? 200) + 8 };
    if (this.chips) { this.chips.clear(); this.chips.tray = tray; } else this.chips = new Chips(this.r, tray);
    this.r.lamp = [250, H + 600, 250, 0.6];
    if (!this.r.probed) this.r.probe(this.shop.root, ROOM);
    if (m.screen) { this.screen.last = ''; this.screen.draw(L, t, num); m.screen.screen = this.screen.tex; }
    L.on('*', (type, d) => this.#event(type, d));
    this.controls = null; this.wake(2);
    this.emit('machine', { id });
  }
  /** New lettering, for example on a delivered bar, has to reach the graphics card. */
  #lettering() { if (this.atlas.fresh) { this.atlas.fresh = false; this.r.atlas = this.r.canvasTexture(this.atlas.canvas, this.r.atlas); } }
  get allControls() {
    const s = this.shop.controls, m = this.model.controls;
    if (this.controls?.a !== s || this.controls?.n !== s.length + m.length) this.controls = { a: s, n: s.length + m.length, list: [...m, ...s] };
    return this.controls.list;
  }
  control(id) { return this.allControls.find((c) => c.id === id); }

  #event(type, d = {}) {
    const s = this.sound, L = this.lathe; this.wake(1.2);
    switch (type) {
      case 'control': ['lever', 'halfNut', 'guard', 'tailLock', 'cover', 'quadrant', 'tension', 'wheel'].includes(d.id) ? s.clack() : s.click(); break;
      case 'hammer': s.tap(d.strength); this.model.ham.hit = 1; break;
      case 'clamp': case 'load': case 'tool': case 'tailTool': case 'supported': s.clack(); break;
      case 'grind': s.grind(); break;
      case 'touch': s.click(); break;
      case 'toolBreak': s.snap(); this.chips.sparks(this.tipWorld(), 26); break;
      case 'accident': this.#accident(d); break;
      case 'parted': s.tap(0.8); this.items.push(d.part); this.hand = d.part; this.flying = { part: d.part, v: [60, -40, 90], w: 1.5, p: [d.z, 0, 0], a: 0, soft: true }; this.emit('parts'); break;
      default:
    }
    if (type !== 'handTurn') this.emit('lathe', { type, ...d });
  }
  #accident({ type, part }) {
    this.sound.crash(); this.cam.shake = 1; this.chips.sparks(this.tipWorld(), 90);
    if (part) { this.flying = { part, v: [260 + Math.random() * 300, 1500, 1900], w: 14, p: [this.lathe.jawFace + 30, 0, 0], a: 0 }; this.items.push(part); this.hand = part; }
    clearTimeout(this.crashTimer); this.crashTimer = setTimeout(() => this.emit('accident', { type }), 1500);
  }
  recover() { this.flying = null; this.lathe.recover(); this.approach(); this.persist(); this.emit('parts'); this.wake(1); }

  // --- parts -----------------------------------------------------------------

  take(stock) {
    const p = new Workpiece(stock); this.items.push(p); this.hand = p; this.sound.tap(0.5);
    this.emit('parts'); this.persist(); return p;
  }
  order(stock) {
    const o = { ...stock, id: Date.now(), custom: true }; this.orders.push(o); this.emit('parts');
    setTimeout(() => {
      this.orders = this.orders.filter((q) => q !== o);
      if (this.ordered.length >= 24 - STANDARD_STOCK.length) this.ordered.shift();
      this.ordered.push(o); this.shop.setStock(this.stock); this.shop.crate.visible = true; this.sound.clack(); this.wake(1);
      clearTimeout(this.crateTimer); this.crateTimer = setTimeout(() => { this.shop.crate.visible = false; this.wake(1); }, 60000);
      this.emit('parts'); this.emit('delivery', o); this.persist();
    }, 4000);
  }
  select(p) { this.hand = p; this.wake(); this.emit('parts'); }
  scrap(p) { this.items = this.items.filter((q) => q !== p); if (this.hand === p) this.hand = this.items.at(-1) ?? null; this.emit('parts'); this.persist(); }
  flip(p) { p.flip(); this.sound.tap(0.3); this.wake(); this.emit('parts'); }

  mount(out) {
    const L = this.lathe, p = this.hand; if (!p || L.wp || L.spinning) return;
    if (!fits(L.spec, p.stock)) { L.emit('blocked', { id: 'tooBig' }); return; }
    this.items = this.items.filter((q) => q !== p); this.hand = null; this.flying = null;
    L.steady = null; L.mount(p, out); this.approach(); this.emit('parts'); this.persist();
  }
  unload(force) {
    const L = this.lathe; if (L.spinning && !force) { L.violate('handsRunning'); return null; }
    if (force) { L.rpm = 0; L.lever = 0; }
    const p = L.unload(); if (p) { this.items.push(p); this.hand = p; this.emit('parts'); this.persist(); } return p;
  }
  /** Bring the carriage up to the work, the tip just in front of its end. */
  approach() {
    const L = this.lathe, w = L.wp; if (!w) return;
    const s = w.part.stock, end = w.z0 + w.part.extent()[1], R = s.d * (s.shape === 'round' ? 0.5 : 0.75), [z, x] = L.tip(L.tool ?? this.tools[0]);
    L.place(L.car + end + 8 - z, L.cross + R + 5 - x); this.clearance();
  }
  /** Tailstock up to the work. Carriage and tool go out of its way. */
  tailNear() {
    const L = this.lathe, T = L.tail, w = L.wp; if (!w || !T.tool) return;
    const end = w.z0 + w.part.extent()[1], open = L.openDepth(), z = end + T.tool.reach + T.quill + (open > 5 ? 0 : 4) - open, over = L.car + L.gap + 2 - z;
    if (over > 0 && L.canSlide) {
      const s = w.part.stock, R = s.d * (s.shape === 'round' ? 0.5 : 0.75), [tz, tx] = L.tip();
      if (!L.tool || tz - over > L.jawFace + 3) L.place(L.car - over, L.cross + Math.max(0, R + 6 - tx));
    }
    if (T.locked) L.lockTail(false); L.moveTail(z); this.wake(1);
  }
  /** Move slides back so that nothing starts inside the work. */
  clearance() {
    const L = this.lathe, w = L.wp; if (!w) return;
    const end = w.z0 + w.part.extent()[1], [z, x] = L.tip(), R = w.part.stock.d * (w.part.stock.shape === 'round' ? 0.5 : 0.75);
    if (L.tool && z < end + 4 && x < R + 5) { L.place(L.car + end + 8 - z); const x2 = L.tip()[1]; if (x2 < R + 5) L.place(L.car, L.cross + R + 5 - x2); }
    if (L.tail.tool ? L.tailTip < end + 1 : L.tail.z - L.tail.quill < end + 5) { L.tail.locked = false; L.tail.quill = 0; L.tail.z = Math.min(L.spec.centers + 60, end + (L.tail.tool?.reach ?? 0) + 60); }
    L.car = clamp(L.car, L.spec.travel.z[0], L.spec.travel.z[1]);
    L.tail.z = Math.max(L.tail.z, Math.min(L.spec.centers + 60, L.car + L.gap + 10));
  }
  deliver(p) {
    this.items = this.items.filter((q) => q !== p); if (this.hand === p) this.hand = this.items.at(-1) ?? null;
    const r = this.trainer.deliver(p); this.delivered.push(p); if (this.delivered.length > BIN_SHOWN) this.delivered.shift();
    r.ok ? this.sound.ding() : this.sound.tap(0.6); this.emit('parts'); this.persist(); return r;
  }

  // --- tools -----------------------------------------------------------------

  mountTool(tool) {
    const L = this.lathe; if (L.setTool(tool) === false) return false;
    if (tool) { L.pending = { z: 0, x: 0, comp: 0, quill: 0 }; if (L.wp && L.tip()[0] > L.wp.z0 + L.wp.part.extent()[1] + 45) this.approach(); else this.clearance(); }
    this.wake(1); return true;
  }
  /** Change grade, nose, rake, width or bar: that is a new edge. */
  vary(tool, patch) {
    if (this.lathe.spinning) { this.lathe.violate('toolRunning'); return tool; }
    const n = makeTool(tool.type, { id: tool.id, grade: tool.grade, nose: tool.nose, rake: tool.rake, width: tool.width, bar: tool.bar, height: tool.height, ...patch });
    this.tools[this.tools.indexOf(tool)] = n; if (this.lathe.tool === tool) this.mountTool(n); else this.emit('lathe', { type: 'tool' });
    return n;
  }
  tailTool(type, d) {
    const k = `${type}${d ?? ''}`; let q = this.tailTools.get(k);
    if (!q || q.broken) { q = makeTool(type, d ? { d } : {}); this.tailTools.set(k, q); } return q;
  }
  mountTail(type, d) { const q = type ? this.tailTool(type, d) : null, ok = this.lathe.setTailTool(q); if (ok) { this.lathe.tail.inHole = 0; this.clearance(); } return ok; }
  get workMaterial() { return MATERIALS[this.lathe?.wp?.part.material ?? this.hand?.material ?? this.trainer.activeSpec?.stock.material ?? 's235']; }
  targetRpm(type, d, finish) {
    const tool = type === 'drill' ? this.tailTool('drill', d) : this.lathe.tool?.type === type ? this.lathe.tool : this.tools.find((q) => q.type === type);
    return Math.min(rpmFor(recommend(tool, this.workMaterial, finish, this.lathe.spec).vc, d), this.lathe.spec.selectors.length ? this.maxRpm : 1e4);
  }
  get maxRpm() {
    const s = this.lathe.spec; if (s._max) return s._max; let best = 0;
    const walk = (i, sel) => { const g = s.selectors.filter((q) => q.group === 'speed'); if (i === g.length) { const r = s.rpm(sel); best = Math.max(best, r.max ?? r); return; } g[i].positions.forEach((_, v) => walk(i + 1, { ...sel, [g[i].id]: v })); };
    walk(0, {}); return (s._max = Math.min(best, s.chuck.maxRpm));
  }

  // --- camera ----------------------------------------------------------------

  goto(name, now) {
    const H = this.lathe.spec.axisHeight, L = this.lathe, w = L.wp, end = w ? w.z0 + w.part.extent()[1] : 170, c = this.cam, tb = this.model.wheels;
    const small = L.spec.centerHeight < 100, P = (small ? SMALL[name]?.(H, end, L) : null) ?? {
      machine: [[620, H + 760, 2350], [300, H - 110, 0]],
      work: [[end + 125, H + 300, 275], [Math.max(120, end - 20), H - 4, 8]],
      head: [[-150, H + 130, 1500], [-150, H - 90, 100]],
      drive: [[-1500, H + 130, 380], [-380, H - 100, 0]],
      apron: [[L.car + 80, H + 200, 1150], [L.car + 20, H - 120, 180]],
      tail: [[(w ? end + L.tail.z : L.tail.z * 2) / 2 + 260, H + 330, 900], [(w ? end + L.tail.z + 60 : L.tail.z * 2) / 2, H - 20, 0]],
      above: [[end - 10, H + 760, 90], [end - 10, H, 10]],
      rack: [[PLACES.rack[0] + 250, 1450, 1100], [PLACES.rack[0], 1000, PLACES.rack[2]]],
      cabinet: [[PLACES.cabinet[0] - 200, 1750, 700], [PLACES.cabinet[0], 1250, PLACES.cabinet[2]]],
      bench: [[PLACES.bench[0] - 620, 1500, PLACES.bench[2] - 60], [PLACES.bench[0] - 30, 975, PLACES.bench[2] - 90]],
      bin: [[PLACES.bench[0] - 950, 1620, PLACES.bench[2] + 860], [PLACES.bench[0], 930, PLACES.bench[2] + 860]],
    }[name] ?? null;
    if (!P || !tb) return;
    this.station = name; c.look(...P, now); this.wake(2); this.emit('station', name);
  }

  // --- frame -----------------------------------------------------------------

  tipWorld() { const [z, x] = this.lathe.tip(); return [z, this.lathe.spec.axisHeight + (this.lathe.tool?.height ?? 0), x]; }

  frame(dt) {
    const L = this.lathe, H = L.spec.axisHeight, cam = this.cam; this.time += dt;
    this.#keys(dt);
    L.advance(dt);
    const tip = L.cut.active && L.tail.drilling ? [L.wp.z0 + L.wp.part.extent()[1], H, 6] : this.tipWorld();
    this.model.sync(L, dt, L.tool ? tipOffset(L.tool) : [0, 0]);
    const chips = this.chips.update(dt, L, tip);
    if (L.cut.active && (L.cut.chipTemp > 600 || (L.coolant && L.cut.chipTemp > 330)) && Math.random() < dt * 9) this.chips.smoke(tip);
    if (this.model.screen && this.screen.draw(L, t, num)) this.wake(0.05);
    this.sound.update(L);
    this.#hammer(dt); this.#caliper();
    const moving = cam.update(dt), busy = L.spinning || L.cut.active || chips || this.flying || this.keys.size || Object.values(L.pending).some((v) => Math.abs(v) > 1e-4);
    this.awake -= dt;
    this.#adapt(dt, busy || moving);
    if (!busy && !moving && this.awake <= 0) {
      // nothing changes any more: spend the time on a cleaner picture, then rest
      if (this.settings.quality === 'low' || this.still >= REFINE) { this.stats.idle = true; return false; }
      this.still++; this.draw(this.still); return true;
    }
    this.stats.idle = false; this.still = 0;
    this.root.update(null); this.#parts(dt, H); this.draw(); return true;
  }
  draw(still = 0) {
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight; if (!w || !h) return;
    this.#lettering(); this.r.resize(w, h); this.cam.apply(this.r, w / h); this.r.render(this.root, this.time, still);
  }
  /** Lower the resolution when frames take too long, raise it again as soon as there is room. */
  #adapt(dt, active) {
    const s = this.stats, q = this.r.quality, max = this.maxScale;
    if (this.settings.quality !== 'auto' || !active) return;
    if (dt > 0.09) { s.hold = Math.max(s.hold ?? 0, 0.5); return; } // a hiccup, not the graphics card
    s.ms += (dt * 1000 - s.ms) * 0.04; s.hold = (s.hold ?? 2) - dt; if (s.hold > 0) return;
    if (s.ms > 21 && q.scale > 0.6) {
      if (s.raised) s.wait = Math.min(240, (s.wait || 6) * 3); // the last step up was too much
      s.raised = false; q.scale = Math.max(0.6, q.scale * 0.86); if (q.scale < 0.8) q.ao = false; s.hold = 2.5;
    } else if (s.ms < 17.6 && q.scale < max) { s.raised = true; q.scale = Math.min(max, q.scale * 1.12); if (q.scale > 0.85) q.ao = true; s.hold = Math.max(4, s.wait || 0); }
  }
  #hammer(dt) {
    const h = this.model.ham, L = this.lathe; h.visible = !!L.indicator && !!L.wp && !!this.centering; if (!h.visible) return;
    h.hit = Math.max(0, (h.hit ?? 0) - dt * 5); const r = L.wp.part.stock.d / 2, k = h.hit > 0 ? Math.sin(h.hit * Math.PI) : 0, z = Math.min(L.indicator.z - 8, L.wp.z0 + L.wp.part.extent()[1] - 6);
    h.set(T(z - 26, r + 6 + 26 * (1 - k), 6), M4.rotX(-0.35 * (1 - k)));
  }
  /** The caliper sits on the work where the measuring sheet reads it. */
  #caliper() {
    const c = this.model.cal, L = this.lathe, z = this.caliper ?? null; c.visible = z !== null && !!L.wp && !L.spinning; if (!c.visible) return;
    const d = L.wp.part.outer(z, 1.2).d, k = Math.max(1, (d / 2 + 5) / 38); // longer jaws for thick bars
    c.set(T(L.wp.z0 + z, 38 * k, d / 2), M4.rotY(Math.PI), M4.scale(1, k, 1)); // beam to the back, clear of the tool
    c.slide.set(T(0, 0, d));
  }
  /** Matrices for every workpiece in the room. */
  #parts(dt, H) {
    const L = this.lathe, seen = new Set(), put = (p, world, blur = 0) => {
      let v = this.views.get(p); if (!v) { v = new WorkView(this.r, p); this.views.set(p, v); }
      v.sync(); v.world = world; v.blur = blur; seen.add(p);
    };
    if (L.wp) {
      const { part, z0 } = L.wp, s = part.setup, cz = L.clampZ, w = M4.identity();
      w[1] = s.tx; w[2] = s.ty; w[12] = z0; w[13] = s.ex - s.tx * cz; w[14] = s.ey - s.ty * cz;
      put(part, M4.mul(this.model.spindle.world, w), clamp((Math.abs(L.rpm) - 150) / 500, 0, 1));
    }
    const fl = this.flying;
    if (fl) {
      const r = fl.part.stock.d / 2; fl.v[1] -= 9810 * dt; for (let i = 0; i < 3; i++) fl.p[i] += fl.v[i] * dt; fl.a += fl.w * dt;
      const floor = fl.soft ? this.chips.tray.y - H + r : r + (fl.p[2] > 560 && fl.p[2] < 1150 ? 46 : 0) - H;
      if (fl.p[1] < floor) { fl.p[1] = floor; if (fl.v[1] < -500) this.sound.tap(Math.min(1, -fl.v[1] / 3000)); fl.v[1] *= -0.28; fl.v[0] *= 0.6; fl.v[2] *= 0.6; fl.w *= 0.45; if (Math.abs(fl.v[1]) < 200) { fl.v = [0, -1, 0]; fl.w = 0; } }
      if (fl.soft && fl.w === 0) { fl.t = (fl.t ?? 0) + dt; if (fl.t > 1.2) { this.flying = null; } }
      const m = fl.part.extent(), c = (m[0] + m[1]) / 2; put(fl.part, M4.chain(T(fl.p[0], fl.p[1] + H, fl.p[2]), M4.rotY(fl.a * 0.4), M4.rotZ(fl.soft ? 0 : fl.w ? fl.a : 0), T(-c, 0, 0)));
    }
    if (this.hand && fl?.part !== this.hand) {
      const p = this.hand, e = p.extent(), r = p.outer((e[0] + e[1]) / 2, 0.1).d / 2 || p.stock.d / 2;
      put(p, M4.mul(this.shop.bench.world, T(-60 - (e[0] + e[1]) / 2, BENCH_TOP + r, 105)));
    }
    this.delivered.forEach((p, i) => { const e = p.extent(), r = p.stock.d / 2; put(p, M4.mul(this.shop.bin.world, T(-10 - (e[0] + e[1]) / 2, 31 + r, -215 + i * 85))); });
    for (const [p, v] of this.views) if (!seen.has(p)) { v.free(); this.views.delete(p); }
  }
  #keys(dt) {
    const k = this.keys; if (!k.size || !this.playing) return; const L = this.lathe, pace = k.has('Shift') ? 2 : 1;
    const go = (axis, dir) => L.crank(axis, dir, dt, pace);
    if (k.has('ArrowLeft')) go('z', -1); if (k.has('ArrowRight')) go('z', 1);
    if (k.has('ArrowUp')) go('x', -1); if (k.has('ArrowDown')) go('x', 1);
    if (k.has('PageUp')) go('comp', 1); if (k.has('PageDown')) go('comp', -1);
    if (k.has('+')) go('quill', 1); if (k.has('-')) go('quill', -1);
    const w = (k.has('d') ? 1 : 0) - (k.has('a') ? 1 : 0), f = (k.has('w') ? 1 : 0) - (k.has('s') ? 1 : 0); if (w || f) this.cam.walk(w, f, dt);
  }

  // --- persistence -----------------------------------------------------------

  persist() { clearTimeout(this.saveTimer); this.saveTimer = setTimeout(() => this.saveNow(), 800); }
  saveNow() {
    const L = this.lathe, w = L?.wp; if (!L) return null;
    return store.save('state', {
      machine: L.spec.id, items: this.items.map((p) => p.serialize()), hand: this.hand?.id, ordered: this.ordered,
      wp: w && !L.accident ? { ...w, part: w.part.serialize(), setup: w.part.setup, chuck: L.chuck } : null,
      tools: this.tools.map(({ _profile, ...q }) => q), tool: L.tool?.id, sel: L.sel, drive: L.drive, pot: L.pot, compAngle: L.compAngle,
    });
  }
  async restore() {
    const s = await store.load('state'); if (!s) return;
    this.ordered = s.ordered ?? []; this.shop.setStock(this.stock);
    this.items = s.items.map((o) => Workpiece.restore(o)); this.hand = this.items.find((p) => p.id === s.hand) ?? null;
    if (s.tools?.length === this.tools.length) this.tools = s.tools;
    const L = this.lathe;
    if (s.wp) {
      const part = Workpiece.restore(s.wp.part); part.setup = s.wp.setup;
      if (s.machine === L.spec.id) { L.chuck = s.wp.chuck; const { setup: _s, chuck: _c, ...w } = s.wp; L.wp = { ...w, part, supported: false }; } else { this.items.push(part); this.hand ??= part; }
    }
    if (s.machine === L.spec.id) { L.sel = { ...L.sel, ...s.sel }; L.restoreDrive(s.drive); L.pot = s.pot ?? L.pot; L.compAngle = s.compAngle ?? 0; }
    const tool = this.tools.find((q) => q.id === s.tool); if (tool) L.tool = tool;
    this.approach(); this.emit('parts'); this.wake(1);
  }
}


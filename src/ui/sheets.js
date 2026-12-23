import { num, t, languages, lang } from '../i18n/index.js';
import { MATERIALS, ORDER_DIAMETERS, ORDER_LENGTHS, stockMass, stockPrice } from '../sim/materials.js';
import { minStickOut, rowFeed } from '../machines/specs.js';
import { PLAY, goodPlay, inStock, layout, levers, mountable, rowPitch, sameTrain } from '../sim/drive.js';
import { GRADES, TOOL_TYPES, feedFor, recommend, rpmFor } from '../sim/tools.js';
import { evaluate } from '../training/inspect.js';
import { btn, h, rich } from './dom.js';
import { featureText } from './texts.js';
import { drawSection } from './section.js';
import { toolIcon } from './toolicon.js';

/**
 * The side sheets. Each one gets (app, ui, live) and returns its content.
 * ui.sheet keeps values that must survive a rebuild (chosen tab, sliders).
 */
export const shape = (s) => (s.shape === 'round' ? 'Ø' : s.shape === 'hex' ? '⬡' : '□');
export const stockName = (s) => `${MATERIALS[s.material].name} ${shape(s)}${s.d}×${s.l}`;
const note = (key, vars) => h('p.note', rich(t(key, vars)));
const field = (label, control, value) => h('label.field', h('span', label), control, value);
const range = (live, { min, max, step, get, set, label, unit = 'mm', digits = 1 }) => {
  const i = h('input', { type: 'range', min, max, step, value: String(get()), 'aria-label': label, oninput: (e) => set(+e.target.value) });
  live.watch(get, (v) => { if (document.activeElement !== i || Math.abs(+i.value - v) > step) i.value = v; });
  return field(label, i, live.text('output', () => `${num(get(), digits)} ${unit}`));
};
const swatch = (mat) => { const c = MATERIALS[mat].look.cut.map((v) => Math.round(Math.min(1, v) ** (1 / 2.2) * 255)); return h('i.swatch', { style: `background:rgb(${c})` }); };
const same = (a, b) => a && b && a.material === b.material && a.shape === b.shape && a.d === b.d;

// --- rack --------------------------------------------------------------------
export function rack(app, ui, live) {
  const need = app.trainer.specs().map((s) => s.stock), st = (ui.state.order ??= { material: 'c45', shape: 'round', d: 40, l: 100 });
  const items = [...app.stock].sort((a, b) => need.some((n) => same(n, b)) - need.some((n) => same(n, a)));
  const list = h('ul.stock', items.map((s) => {
    const want = need.some((n) => same(n, s) && n.l === s.l);
    return h('li', { class: want ? 'want' : '' }, h('button', { type: 'button', onclick: () => { app.take({ material: s.material, shape: s.shape, d: s.d, l: s.l }); ui.toast(t('rack.taken', { stock: stockName(s) }), 'ok'); } }, swatch(s.material), h('b', MATERIALS[s.material].name), h('span', `${shape(s)} ${s.d} × ${s.l}`), h('small', want ? t('rack.need') : s.custom ? t('rack.custom') : `${num(stockMass(s), 2)} kg`)));
  }));
  const sum = live.text('b', () => `${num(stockPrice(st), 2)} €`), mass = live.text('span', () => `${num(stockMass(st), 2)} kg`), up = () => live.tick();
  const pick = (k, opts, name = (v) => v, cast = String) => h('select', { 'aria-label': t(`order.${k}`), onchange: (e) => { st[k] = cast(e.target.value); up(); info.replaceWith(info = card(st.material)); } }, opts.map((o) => h('option', { value: String(o), selected: o === st[k] }, name(o))));
  let info = card(st.material);
  return [note('rack.intro'), list, h('h4', t('order.title')), note('order.intro'),
    h('div.form', field(t('order.material'), pick('material', Object.keys(MATERIALS), (m) => `${MATERIALS[m].name} (${MATERIALS[m].number})`)), field(t('order.shape'), pick('shape', ['round', 'square', 'hex'], (s) => t(`shape.${s}`))), field(t('order.d'), pick('d', ORDER_DIAMETERS, (v) => `${v} mm`, Number)), field(t('order.l'), pick('l', ORDER_LENGTHS, (v) => `${v} mm`, Number))),
    info, h('div.total', mass, sum, btn(t('order.send'), () => { app.order({ ...st }); ui.toast(t('order.sent'), 'info'); }, { cls: 'primary' })),
    app.orders.length > 0 && h('p.wait', t('order.wait', { n: app.orders.length }))];
}
function card(id) {
  const m = MATERIALS[id];
  return h('div.matcard', h('p', t(`mat.${id}`)), h('dl', h('div', h('dt', t('mat.hb')), h('dd', `${m.hb} HB`)), h('div', h('dt', t('mat.kc')), h('dd', `${m.kc11} N/mm²`)), h('div', h('dt', 'vc HSS'), h('dd', m.vc.hss.join('–'))), h('div', h('dt', t('mat.vc.hm')), h('dd', (m.group === 'steel' || m.group === 'stainless' ? m.vc.p25 : m.vc.k10).join('–'))), h('div', h('dt', t('mat.chip')), h('dd', t(`chip.${m.chip}`)))));
}

// --- chuck -------------------------------------------------------------------
function carried(app, ui) {
  if (!app.items.length) return h('div.empty', h('p', t('parts.none')), btn(t('parts.fetch'), () => ui.visit('rack'), { ico: 'rack', cls: 'primary' }));
  return h('ul.parts', app.items.map((p) => h('li', { class: p === app.hand ? 'on' : '' }, h('button', { type: 'button', 'aria-pressed': String(p === app.hand), onclick: () => app.select(p) }, swatch(p.material), h('b', MATERIALS[p.material].name), h('span', `${shape(p.stock)} ${p.stock.d} × ${num(p.extent()[1] - p.extent()[0], 1)}`)), h('button.x', { type: 'button', title: t('parts.scrap'), 'aria-label': t('parts.scrap'), onclick: () => app.scrap(p) }, '×'))));
}
const sketch = (live, part, opt, wake) => { const cv = h('canvas.section'); let last = ''; live.add(() => { const o = opt(), k = `${part.version}|${o.cursor}|${o.spec?.id}|${cv.clientWidth}`; if (k !== last && cv.isConnected) { last = k; cv.map = drawSection(cv, part, o); } }); wake?.(cv); return cv; };
export function chuck(app, ui, live) {
  const L = app.lathe, w = L.wp, stop = () => L.spinning;
  const type = h('div', field(t('chuck.type'), live.seg([['3jaw', t('chuck.3')], ['4jaw', t('chuck.4')]], () => L.chuck, (v) => { if (L.wp) { ui.toast(t('chuck.empty'), 'warn'); return; } L.chuck = v; app.wake(1); app.emit('parts'); })));
  if (!w) {
    const p = app.hand; if (!p) return [note('chuck.intro'), carried(app, ui), type];
    const [a, b] = p.extent(), len = b - a, spec = app.trainer.activeSpec, k = `${p.id}/${p.version}`;
    if (ui.state.outKey !== k) { ui.state.outKey = k; ui.state.out = Math.min(len - 15, app.trainer.nextStep?.v?.out ?? spec?.stick ?? len * 0.6); }
    const min = minStickOut(L.spec, p.stock.d, len);
    ui.state.out = Math.max(min, ui.state.out);
    return [note('chuck.intro'), carried(app, ui), sketch(live, p, () => ({ spec: p === app.hand ? spec : null, cursor: null })), h('div.row', btn(t('chuck.flip'), () => app.flip(p), { title: t('chuck.flip.t') })), type,
      range(live, { min: Math.ceil(min), max: Math.floor(len - 8), step: 1, digits: 0, label: t('chuck.out'), get: () => ui.state.out, set: (v) => { ui.state.out = v; live.tick(); } }),
      live.text('p.note', () => { const held = Math.min(L.spec.chuck.jaw - 2, len - ui.state.out), r = ui.state.out / p.stock.d; return `${t('chuck.held', { mm: num(held, 0) })} ${r > 3 ? t('chuck.long') : held < 15 ? t('chuck.short') : t('chuck.good')}`; }),
      btn(t('chuck.mount'), () => app.mount(ui.state.out), { cls: 'primary wide', ico: 'chuck' })];
  }
  const z = w.part;
  return [h('p.what', swatch(z.material), h('b', stockName(z.stock)), live.text('span', () => t('chuck.outNow', { mm: num(w.stickOut, 0) }))),
    sketch(live, z, () => ({ spec: app.trainer.activeSpec, cursor: null })),
    h('div.status', live.cls(live.text('span', () => t(w.tight >= 1 ? 'chuck.tight' : 'chuck.loose')), 'bad', () => w.tight < 1), live.cls(live.text('span', () => t('chuck.runout', { mm: num(L.runout(w.z0 + z.extent()[1] - 6), 2) })), 'bad', () => L.runout(w.z0 + z.extent()[1] - 6) > 0.15)),
    h('ol.do', h('li', btn(t('chuck.center'), () => ui.open('center'), { ico: 'hammer', cls: 'wide' })),
      h('li', live.switch(t('chuck.key'), () => L.chuckKey, (v) => { if (stop()) L.violate('handsRunning'); else { L.chuckKey = v; app.sound.clack(); app.wake(1); } })),
      h('li.row', btn(t('chuck.light'), () => grip(app, ui, 0.25)), btn(t('chuck.full'), () => grip(app, ui, 1), { cls: 'primary' }))),
    h('h4', t('steady')), note('steady.t'), live.switch(t('steady.on'), () => !!L.steady, (v) => { if (stop()) { L.violate('handsRunning'); return; } L.steady = v ? { z: Math.round(L.jawFace + w.stickOut * 0.6) } : null; app.wake(1); }),
    h('hr'), btn(t('chuck.remove'), () => app.unload(), { cls: 'wide' })];
}
function grip(app, ui, v) {
  const L = app.lathe; if (!L.chuckKey) { ui.toast(t('chuck.needKey'), 'info'); L.chuckKey = true; app.wake(1); setTimeout(() => { L.tighten(v); }, 350); return; } L.tighten(v);
}

// --- centring with the dial gauge ----------------------------------------------
export function center(app, ui, live) {
  const L = app.lathe, w = L.wp; if (!w) return [note('center.empty'), btn(t('nav.chuck'), () => ui.open('chuck'), { cls: 'primary' })];
  const end = w.z0 + w.part.extent()[1], s = (ui.state.center ??= { force: 0.35 });
  L.indicator ??= { z: end - 6, zero: 0 }; L.indicator.z = Math.min(end - 3, Math.max(L.jawFace + 8, L.indicator.z)); app.centering = true;
  if (!s.auto) L.indicator.zero = L.indicatorReading() ?? 0;
  const log = { lo: Infinity, hi: -Infinity, turned: 0 }, val = () => (L.indicatorReading() ?? 0) - L.indicator.zero;
  const ticks = Array.from({ length: 100 }, (_, i) => `<path d="M100 14V${i % 10 ? (i % 5 ? 21 : 25) : 30}" transform="rotate(${i * 3.6} 100 100)"/>${i % 10 ? '' : `<text x="100" y="45" transform="rotate(${i * 3.6} 100 100)">${i > 50 ? 100 - i : i}</text>`}`).join('');
  const dial = h('div.gauge', { html: `<svg viewBox="0 0 200 200" role="img" aria-label="${t('center.gauge')}"><circle cx="100" cy="100" r="97" class="case"/><circle cx="100" cy="100" r="89" class="glass"/><g class="ticks">${ticks}</g><path class="span"/><text x="100" y="138" class="unit">${num(0.01)} mm</text><g class="needle"><path d="M98.5 112 99.3 22h1.4l.8 90z"/><circle cx="100" cy="100" r="7"/></g></svg>`});
  const needle = dial.querySelector('.needle'), arc = dial.querySelector('.span');
  live.watch(() => Math.round(val() * 1000), (v) => { needle.setAttribute('transform', `rotate(${v * 0.36} 100 100)`); });
  live.add(() => { const v = val(); log.lo = Math.min(log.lo, v); log.hi = Math.max(log.hi, v); const a = Math.max(-0.49, log.lo) * 2 * Math.PI, b = Math.min(0.49, log.hi) * 2 * Math.PI, p = (q) => `${100 + 78 * Math.sin(q)} ${100 - 78 * Math.cos(q)}`; if (b > a) arc.setAttribute('d', `M${p(a)}A78 78 0 ${b - a > Math.PI ? 1 : 0} 1 ${p(b)}`); });
  const reset = () => { log.lo = Infinity; log.hi = -Infinity; log.turned = 0; };
  let spin = null; const turn = (rad, sec) => { if (spin || L.spinning) return; let left = rad, t0 = performance.now(); spin = true; if (rad > 6) reset(); const f = (now) => { const d = Math.min(left, (rad / sec) * ((now - t0) / 1000)); t0 = now; left -= d; L.turnByHand(d); log.turned += d; live.tick(); if (left > 1e-4 && app.centering) requestAnimationFrame(f); else { spin = null; } }; requestAnimationFrame(f); };
  let y = null; dial.addEventListener('pointerdown', (e) => { y = e.clientY; dial.setPointerCapture(e.pointerId); }); dial.addEventListener('pointermove', (e) => { if (y === null) return; const d = (y - e.clientY) * 0.018; y = e.clientY; L.turnByHand(d); log.turned += Math.abs(d); }); dial.addEventListener('pointerup', () => { y = null; });
  dial.addEventListener('wheel', (e) => { e.preventDefault(); L.turnByHand(-Math.sign(e.deltaY) * 0.1); }, { passive: false });
  const tir = () => (log.turned >= 6.2 ? log.hi - log.lo : null), hit = () => { if (w.tight >= 1) ui.toast(t('center.tooTight'), 'info'); L.hammer(L.indicator.z, s.force); reset(); };
  return [note('center.intro'), dial,
    h('div.status', live.text('span', () => t('center.now', { v: num(val(), 2) })), live.cls(live.cls(live.text('b', () => (tir() === null ? t('center.turnOnce') : t('center.tir', { v: num(tir(), 2) }))), 'good', () => tir() !== null && tir() <= 0.08), 'bad', () => tir() > 0.2)),
    h('div.row', btn(t('center.turn14'), () => turn(Math.PI / 6, 0.4)), btn(t('center.turn1'), () => turn(Math.PI * 2 + 0.05, 3.4), { cls: 'primary' }), btn(t('center.high'), () => { // help for beginners: finds the high spot
      let best = 0, bv = -Infinity; const p0 = L.phi; for (let i = 0; i < 72; i++) { L.phi = p0 + (i * Math.PI) / 36; const v = L.indicatorReading(); if (v > bv) { bv = v; best = i; } } L.phi = p0; turn((best * Math.PI) / 36 + 1e-3, 1.2); }, { title: t('center.high.t') })),
    h('div.hit', range(live, { min: 0.05, max: 1, step: 0.05, get: () => s.force, set: (v) => { s.force = v; live.tick(); }, label: t('center.force'), unit: '', digits: 2 }), btn(t('center.hit'), hit, { ico: 'hammer', cls: 'primary' })),
    range(live, { min: Math.round(L.jawFace + 8), max: Math.round(end - 3), step: 1, digits: 0, get: () => L.indicator.z, set: (v) => { L.indicator.z = v; L.indicator.zero = L.indicatorReading() ?? 0; reset(); app.wake(); }, label: t('center.pos') }),
    btn(t('center.zero'), () => { L.indicator.zero = L.indicatorReading() ?? 0; reset(); }),
    h('hr'), h('div.row', btn(t('center.auto'), () => { L.autoCenter(); L.indicator.zero = L.indicatorReading() ?? 0; reset(); turn(Math.PI * 2 + 0.05, 1.6); }), btn(t('center.done'), () => ui.open('chuck'), { cls: 'primary' }))];
}

// --- tools -------------------------------------------------------------------
export function tools(app, ui, live) {
  const L = app.lathe, want = app.trainer.nextStep?.v?.types ?? [], sel = app.tools.find((q) => q.id === ui.state.tool) ?? L.tool ?? app.tools[0], T = TOOL_TYPES[sel.type], mat = app.workMaterial;
  const grid = h('div.toolgrid', app.tools.map((q) => h('button', { type: 'button', class: `${q === sel ? 'on' : ''} ${want.includes(q.type) ? 'want' : ''} ${q === L.tool ? 'in' : ''}`, 'aria-pressed': String(q === sel), title: t(`tool.${q.type}`), onclick: () => { ui.state.tool = q.id; ui.refresh(); } }, h('i', { html: toolIcon(q) }), h('b', q.id), h('span', t(`tool.${q.type}`)), live.cls(h('i.w'), 'bad', () => q.wear > 0.7 || q.broken))));
  const opt = (k, list, name, cls) => list?.length > 1 && field(t(`tool.${k}`), live.seg(list.map((v) => [v, name(v)]), () => sel[k], (v) => { const n = app.vary(sel, { [k]: v }); ui.state.tool = n.id; ui.refresh(); }, cls));
  const d = Math.max(5, app.trainer.activeSpec?.stock.d ?? app.lathe.wp?.part.stock.d ?? 30), row = (fin) => { const r = recommend(sel, mat, fin, app.lathe.spec); const n = Math.min(app.maxRpm, rpmFor(r.vc, d)); return h('tr', h('th', t(fin ? 'rec.finish' : 'rec.rough')), h('td', num(r.vc, 0)), h('td', num(feedFor(r, app.lathe.spec, n), 2)), h('td', num(r.ap, 2)), h('td', num(Math.round(n / 10) * 10, 0))); };
  const g = GRADES[sel.grade], turning = ['turn', 'bore'].includes(sel.op);
  const hgt = () => sel.height;
  return [grid, h('div.toolhead', h('h4', `${sel.id} · ${t(`tool.${sel.type}`)}`), h('p', t(`tool.${sel.type}.t`))),
    sel.broken && h('p.alarm', t('tool.broken')), !sel.broken && sel.wear > 0.7 && h('p.alarm', t('tool.worn')),
    h('div.row', sel === L.tool ? h('span.tag', t('tool.mounted')) : btn(t('tool.mount'), () => { if (app.mountTool(sel)) ui.refresh(); }, { cls: 'primary', ico: 'tool' }), btn(t('tool.edge'), () => { const n = app.vary(sel, {}); ui.state.tool = n.id; ui.refresh(); }, { title: t('tool.edge.t') })),
    h('div.fields', opt('grade', T.grades, (v) => t(`grade.${v}.name`), 'wrap'), h('p.note', `${t(`grade.${sel.grade}`)} `, h('b', t('grade.data', { hv: g.hv, temp: g.maxTemp }))),
      turning && opt('nose', T.nose, (v) => `R${num(v, 1)}`), turning && h('p.note', t('nose.t')), opt('rake', T.rake, (v) => `${v}°`), T.rake?.length > 1 && h('p.note', t(sel.rake > 9 ? 'rake.high' : sel.rake < 0 ? 'rake.neg' : 'rake.mid')), opt('width', T.width, (v) => `${v} mm`), opt('bar', T.bar, (v) => `Ø${v}`), T.bar && h('p.note', t('bar.t'))),
    h('h4', t('height')), h('p.note', t('height.t')),
    h('div.height', range(live, { min: -1, max: 1, step: 0.05, digits: 2, get: hgt, set: (v) => { if (L.spinning) { L.violate('toolRunning'); return; } sel.height = v; app.wake(); live.tick(); }, label: t('height.now') }), btn(t('height.auto'), () => { if (!L.spinning) { sel.height = 0; app.sound.clack(); app.wake(); live.tick(); } })),
    sel.op !== 'knurl' && [h('h4', t('rec.title', { mat: mat.name })), h('table.rec', h('thead', h('tr', h('th'), h('th', 'vc m/min'), h('th', 'f mm'), h('th', 'ap mm'), h('th', t('rec.n', { d })))), h('tbody', row(false), turning && row(true)))]];
}

// --- tailstock ---------------------------------------------------------------
export function tail(app, ui, live) {
  const L = app.lathe, T = L.tail, w = L.wp, cur = T.tool, kind = ui.state.tail ?? cur?.type ?? 'liveCenter';
  const need = app.trainer.nextStep?.k?.startsWith('tail.') ? app.trainer.nextStep : null, ds = TOOL_TYPES[kind].d;
  const d = ds ? (ui.state.tailD?.[kind] ?? (cur?.type === kind ? cur.d : ds[Math.floor(ds.length / 2)])) : undefined;
  const depth = () => (T.tool && L.wp ? Math.max(0, L.wp.z0 + L.wp.part.extent()[1] - L.tailTip) : 0), gap = () => (T.tool && L.wp ? L.tailTip - L.wp.z0 - L.wp.part.extent()[1] : 0);
  const near = () => app.tailNear();
  const rec = ds && recommend(app.tailTool(kind, d), app.workMaterial, false, L.spec), n = rec && Math.round(Math.min(app.maxRpm, rpmFor(rec.vc, d)) / 10) * 10;
  return [note('tail.intro'), live.seg(['liveCenter', 'centerDrill', 'drill', 'reamer'].map((k) => [k, t(`tail.${k}`)]), () => kind, (v) => { ui.state.tail = v; ui.refresh(); }, 'wrap two'), h('p.note', t(`tail.${kind}.t`)),
    ds && field(t('tail.d'), h('select', { onchange: (e) => { (ui.state.tailD ??= {})[kind] = +e.target.value; ui.refresh(); } }, ds.map((v) => h('option', { value: String(v), selected: v === d }, `Ø ${num(v, v % 1 ? 2 : 0)}`)))),
    rec && h('p.note', h('b', t('tail.rec', { n, f: num(rec.feed, 2), v: num(rec.feed * n / 60, 1) }))),
    h('div.row', cur?.type === kind && (!ds || cur.d === d) && !cur.broken ? h('span.tag', t('tool.mounted')) : btn(t('tail.put'), () => { if (app.mountTail(kind, d)) ui.refresh(); }, { cls: 'primary' }), cur && btn(t('tail.none'), () => { app.mountTail(null); ui.refresh(); })),
    need?.v?.d && h('p.note', t('tail.need', { d: num(need.v.d, 1) })), h('hr'),
    h('div.row', btn(t('tail.near'), near, { title: t('tail.near.t') }), btn(t('tail.back'), () => { if (L.spinning && T.inHole > 0) return; if (T.locked) L.lockTail(false); T.quill = 0; L.moveTail(L.spec.centers + 60); app.wake(1); })),
    live.switch(t('tail.lock'), () => T.locked, (v) => L.lockTail(v)),
    h('dl.read', h('div', h('dt', t('tail.quill')), h('dd', live.text('b', () => `${num(T.quill, 1)} mm`))), h('div', h('dt', t('tail.gap')), h('dd', live.text('b', () => (w && T.tool ? `${num(Math.max(0, gap()), 1)} mm` : '–')))), h('div', h('dt', t('tail.depth')), h('dd', live.text('b', () => `${num(depth(), 1)} mm`))), h('div', h('dt', t('tail.sup')), h('dd', live.text('b', () => t(L.wp?.supported ? 'yes' : 'no'))))),
    crank(app, t('tail.crank')), h('p.note', t('tail.chips'))];
}
/** Hold-to-turn buttons for the quill wheel. */
function crank(app, label) {
  const hold = (v) => { let id; const go = (e) => { e.preventDefault(); let last = performance.now(); const f = (n) => { app.lathe.jog('quill', v * ((n - last) / 1000)); last = n; id = requestAnimationFrame(f); }; id = requestAnimationFrame(f); }; const end = () => cancelAnimationFrame(id); return { onpointerdown: go, onpointerup: end, onpointerleave: end, onpointercancel: end }; };
  return h('div.crank', h('span', label), [[-3, '⇥'], [-1, '→'], [0.3, '←'], [0.8, '⟵'], [2.5, '⇤']].map(([n, s]) => [n * app.lathe.spec.dial.quill, s]).map(([v, s]) => h('button.btn', { type: 'button', title: `${num(v, 1)} mm/s`, ...hold(v) }, `${s} ${num(Math.abs(v), 1)}`)), h('small', 'mm/s'));
}

// --- top slide ---------------------------------------------------------------
export function swivel(app, ui, live) {
  const L = app.lathe, i = h('input', { type: 'number', step: '0.01', min: -60, max: 60, value: String(L.compAngle), 'aria-label': t('swivel.angle') });
  const set = (v) => { if (L.spinning) { L.violate('handsRunning'); return; } L.setCompAngle(v); i.value = String(v); app.clearance(); };
  const cd = Object.assign(ui.state.cone ??= { D: 30, d: 27, l: 30 }), out = live.text('b', () => `${num((Math.atan((cd.D - cd.d) / 2 / cd.l) * 180) / Math.PI, 2)}°`);
  const f = (k) => field(k, h('input', { type: 'number', value: String(cd[k]), step: '0.1', oninput: (e) => { cd[k] = +e.target.value || 1; live.tick(); } }));
  return [note('swivel.intro'), field(t('swivel.angle'), h('span.row', i, btn(t('set.do'), () => set(+i.value), { cls: 'primary' }))), h('div.row', [0, 2.86, 8, 30, 45].map((v) => btn(`${num(v, v % 1 ? 2 : 0)}°`, () => set(v)))),
    h('h4', t('swivel.calc')), h('p.formula', 'tan(α/2) = (D − d) / (2 · L)'), h('div.form3', f('D'), f('d'), f('l')), h('p.result', t('swivel.half'), ' ', out, ' ', btn(t('swivel.use'), () => set(Math.round((Math.atan((cd.D - cd.d) / 2 / cd.l) * 18000) / Math.PI) / 100))), note('swivel.hint')];
}

// --- change gears and belt -----------------------------------------------------
/** Teeth as they are written on the plate; one wheel on a stud counts once. */
export const trainName = (train, std) => (train ? train.filter((z, i) => !(i === train.length - 2 && z === train[i - 1])).join(' – ') : std);
/** What sits behind the cover as delivered when it is not a gear train. */
export const stdName = (spec) => t(spec.fixedNut ? 'drive.std.box' : 'drive.std.belt');
const gears = (train) => (train.length === 5 ? ['a', 'i', 'b', 'c', 'd'] : ['a', 'b', 'c', 'd']);
/** The train as circles, seen from the left end like the wheels themselves. */
function scheme(drive, train) {
  const ok = inStock(drive, train), list = ok && layout(drive, train); if (!list) return h('p.alarm', t(ok ? 'drive.nofit' : 'drive.twice'));
  const m = drive.module, names = gears(train).filter((n, i) => !(n === 'c' && train[i] === train[i - 1])), R = list.map((q) => (q.z * m) / 2);
  const x0 = Math.min(...list.map((q, i) => q.u - R[i])) - 4 * m, x1 = Math.max(...list.map((q, i) => q.u + R[i])) + 4 * m, y0 = Math.min(...list.map((q, i) => -q.v - R[i])) - 4 * m, y1 = Math.max(...list.map((q, i) => -q.v + R[i])) + 4 * m, f = (y1 - y0) / 17;
  const dot = list.map((q, i) => `<circle cx="${q.u}" cy="${-q.v}" r="${R[i]}" class="${q.plane ? 'front' : ''}"/>`).join('');
  const text = list.map((q, i) => { const twin = list.findIndex((p) => p !== q && p.u === q.u && p.v === q.v), dy = twin < 0 ? 0 : i < twin ? -0.55 : 0.75; return `<text x="${q.u}" y="${-q.v + f * (0.35 + dy)}" font-size="${f}">${names[i]} ${q.z}</text>`; }).join('');
  return h('div.scheme', { html: `<svg viewBox="${x0} ${y0} ${x1 - x0} ${y1 - y0}" role="img" aria-label="${t('drive.scheme')}: ${trainName(train)}">${dot}${text}</svg>` });
}
export function drive(app, ui, live) {
  const L = app.lathe, S = L.spec, D = S.drive; if (!D) return [note('drive.none')];
  const s = L.drive, st = (ui.state.drive ??= {}); if (st.id !== S.id) Object.assign(st, { id: S.id, row: -1, own: null });
  const row = D.rows[st.row], first = D.rows[0].t.length === 5 ? D.rows.find((r) => r.inch).t : D.rows[0].t, own = (st.own ??= [...(s.t ?? D.std ?? first)]), std = stdName(S);
  const name = (r) => (r.inch ? `${num(r.p, r.p % 1 ? (r.p * 2) % 1 ? 2 : 1 : 0)} ${t('drive.tpi')}` : `${num(r.p, 2)} mm`);
  const opt = (r) => h('option', { value: String(D.rows.indexOf(r)), selected: r === row }, name(r));
  const goal = h('select', { 'aria-label': t('drive.goal'), onchange: (e) => { st.row = +e.target.value; ui.refresh(); } }, h('option', { value: '-1', selected: !row }, t('drive.goal.std')), h('optgroup', { label: t('drive.mm') }, D.rows.filter((r) => !r.inch).map(opt)), h('optgroup', { label: t('drive.inch') }, D.rows.filter((r) => r.inch).map(opt)));
  const want = row ? row.t : D.std, need = row?.code && levers(S, row.code), power = live.switch(t('sw.main'), () => L.main, (v) => L.setMain(v));
  const pick = (n, i) => { // the second wheel on a stud may be left out
    const twin = n === 'c', v = own[i], z = [...new Set(D.wheels)], wish = want?.length === own.length ? want[i] : null;
    return h('label', h('b', n), h('select', { onchange: (e) => { const w = +e.target.value; if (n === 'b' && own[i + 1] === own[i]) own[i + 1] = w; own[i] = w || own[i - 1]; ui.refresh(); } }, twin && h('option', { value: '0', selected: v === own[i - 1] }, '–'), z.filter((q) => !twin || q !== own[i - 1]).map((q) => h('option', { value: String(q), selected: q === v && !(twin && v === own[i - 1]) }, q))), wish && h('small', { class: wish === v ? 'ok' : '' }, twin && wish === want[i - 1] ? '–' : wish));
  };
  const fitted = sameTrain(own, s.t), done = !!s.t && goodPlay(s.play), skip = () => { if (L.fitDrive({ train: want })) { for (const k in need ?? {}) L.select(k, need[k]); st.own = null; ui.refresh(); } };
  const belt = D.beltSel && S.selectors.find((q) => q.id === D.beltSel), beltPart = belt && [h('h4', t('drive.belt')), note('drive.belt.t'),
    h('ol.do', h('li', live.switch(t('drive.slack'), () => !s.tight, (v) => L.setBeltTight(!v))), h('li', live.seg(belt.positions.map((p, i) => [i, h('span', p, h('small', String(S.rpm({ ...L.sel, [belt.id]: i }))))]), () => L.sel[belt.id], (v) => L.select(belt.id, v), 'three belts')), h('li', live.text('p.note', () => t(s.tight ? 'drive.belt.ok' : 'drive.belt.slack', { n: num(L.setRpm, 0) })))),
    h('div.row', h('select', { 'aria-label': t('ctl.speed'), onchange: (e) => { if (e.target.value) L.fitDrive({ belt: +e.target.value }); ui.refresh(); } }, h('option', { value: '' }, t('drive.belt.auto')), belt.positions.map((p, i) => h('option', { value: String(i) }, `${p} · ${S.rpm({ ...L.sel, [belt.id]: i })} ${t('u.rpm')}`))))];
  return [note('drive.intro'),
    h('div.status', live.text('span', () => t('drive.now', { t: trainName(s.t, std) })), live.text('b', () => (s.clamped ? `P ${num(L.gear.pitch, 3)} mm` : t('drive.off')))),
    h('div.row.guards', power, live.switch(t('drive.open'), () => s.open, (v) => L.setCover(v))),
    live.text('p.note', () => t(!s.open ? 'drive.tip.open' : L.main ? 'drive.tip.power' : 'drive.tip.go')), beltPart,
    h('h4', t('drive.gears')), field(t('drive.goal'), goal),
    h('div.chart', h('span', t('drive.want')), h('b', trainName(want, std)), row?.code && h('span', t('drive.levers')), row?.code && live.cls(h('b', row.code.split('').join(' ')), 'ok', () => Object.entries(need).every(([k, v]) => L.sel[k] === v)), row && h('span', t('drive.gives')), row && h('b', `${num(rowFeed(S, row).pitch, 3)} mm`)),
    row && Math.abs(rowFeed(S, row).pitch / rowPitch(row) - 1) > 1e-4 && h('p.note', t('drive.near', { p: num(rowPitch(row), 4), e: num((rowFeed(S, row).pitch / rowPitch(row) - 1) * 100, 2) })),
    h('ol.do', h('li', live.switch(t('drive.quad'), () => !s.clamped, (v) => L.setQuadrant(!v))),
      h('li', h('p.note', t(D.std || row ? 'drive.wheels.t' : 'drive.wheels.std', { std }), own.length === 5 && row && ` ${t('drive.idler')}`), (D.std || row) && [h('div.wheelsel', gears(own).map(pick)), scheme(D, own), fitted ? h('span.tag', t('drive.fitted')) : btn(t('drive.put'), () => L.setTrain([...own]), { cls: 'wide', disabled: !mountable(D, own) })],
        !D.std && (s.t ? btn(t('drive.back', { std }), () => L.setTrain(null), { cls: 'wide' }) : !row && h('span.tag', t('drive.fitted')))),
      s.t && h('li', range(live, { min: 0, max: 0.3, step: 0.01, digits: 2, get: () => s.play, set: (v) => { L.setPlay(v); live.tick(); }, label: t('drive.play') }), h('div.row', btn(t('drive.paper'), () => L.setPlay(0.05), { title: t('drive.paper.t') })), live.cls(live.text('p.note', () => t(goodPlay(s.play) ? 'drive.play.ok' : s.play < PLAY[0] ? 'drive.play.tight' : 'drive.play.loose')), 'own', () => goodPlay(s.play))),
      h('li', h('p.note', t('drive.last')))),
    done && s.clamped && S.drive.flips && h('p.own', t('drive.flips')),
    h('hr'), btn(t('drive.auto'), skip, { cls: 'wide', title: t('drive.auto.t') })];
}

// --- measuring ---------------------------------------------------------------
const TOOLS = ['caliper', 'micrometer', 'bore', 'depth', 'thread', 'rough'], RES = { caliper: 0.02, micrometer: 0.002, bore: 0.004 };
export function measure(app, ui, live) {
  const L = app.lathe, part = L.wp?.part ?? app.hand, tr = app.trainer; if (!part) return [note('measure.empty'), carried(app, ui)];
  const s = (ui.state.measure ??= { tool: 'caliper', z: 5 }), spec = tr.activeSpec, onM = !!L.wp;
  const outside = () => ['caliper', 'micrometer'].includes(s.tool), raw = () => !part.turned(part.extent()[1] - s.z);
  /** After a cut, start in the middle of the surface the tool stands at, or else of the first one from the right. */
  const place = () => {
    const inside = s.tool === 'bore', key = `${part.id}/${part.version}/${inside}`; if (L.spinning || s.key === key) return; s.key = key;
    const [a, b] = part.extent(), tip = L.wp && L.tool && (L.tool.kind === 'int') === inside ? 2 * L.tip()[1] : null, all = part.lands(inside), off = (q) => Math.abs(q.d - tip);
    const near = tip === null ? [] : all.filter((q) => off(q) < 0.3), q = near.length ? near.reduce((m, q) => (off(q) < off(m) ? q : m)) : all[0]; s.z = q ? b - (q.a + q.b) / 2 : Math.min(s.z, 5, b - a);
  };
  live.add(place);
  live.watch(() => (onM && s.tool === 'caliper' && !L.spinning ? part.extent()[1] - s.z : null), (z) => { app.caliper = z; app.wake(0.2); });
  const read = () => {
    if (L.spinning) return { txt: '– – –', note: t('measure.stop') };
    const [z0, z1] = part.extent(), z = z1 - s.z, g = part.growth(z), jit = (r) => (Math.sin(z * 91 + part.version) * r) / 2, warm = part.tempAt(z);
    const w = warm > 30 ? t('measure.warm', { t: num(warm, 0), e: num(part.stock.d * (g - 1) * 1000, 0) }) : '';
    if (s.tool === 'caliper') { const d = part.outer(z, 1.2).d * g; return { v: Math.round((d + jit(0.02)) / 0.02) * 0.02, digits: 2, unit: 'mm', pre: 'Ø', note: raw() ? t('measure.raw') : w, x: true }; }
    if (s.tool === 'micrometer') { const o = part.outer(z, 6), d = o.d * g; return { v: Math.round((d + jit(0.004)) * 200) / 200, digits: 3, unit: 'mm', pre: 'Ø', note: o.round > 0.03 ? t('measure.round', { v: num(o.round, 2) }) : raw() ? t('measure.raw') : w, x: true }; }
    if (s.tool === 'bore') { const d = part.inner(z).d * g; return d < 1 ? { txt: '–', note: t('measure.noBore') } : { v: d + jit(0.004), digits: 3, unit: 'mm', pre: 'Ø', note: w, x: L.tool?.kind === 'int' }; }
    if (s.tool === 'depth') { const st = part.steps(0.3).map((q) => z1 - q).filter((q) => q > 0.3), n = st.reduce((a, q) => (Math.abs(q - s.z) < Math.abs(a - s.z) ? q : a), z1 - z0); return { v: n, digits: 2, unit: 'mm', pre: 'L', note: t('measure.steps', { list: [...st.map((q) => num(q, 1)), `${num(z1 - z0, 1)} (${t('measure.total')})`].join(' · ') }) }; }
    if (s.tool === 'thread') { const ins = part.inner(z).d > 5 && part.thread(z - 4, z + 4, 1) ? 1 : 0, q = part.thread(z - 4, z + 4, ins); return q ? { v: q.pitch, digits: 2, unit: 'mm', pre: 'P', note: t('measure.thread', { a: num(q.major, 2), b: num(q.minor, 2) }) } : { txt: '–', note: t('measure.noThread') }; }
    const q = part.surface(z); return { v: q.cut > 0.5 ? q.ra : 25, digits: 1, unit: 'µm', pre: 'Ra', note: q.cut > 0.5 ? '' : t('measure.raw') };
  };
  const cv = sketch(live, part, () => ({ spec, cursor: s.z, inside: s.tool === 'bore' }), (c) => { const mv = (e) => { if (!c.map || (e.type === 'pointermove' && !e.buttons)) return; const [a, b] = part.extent(); s.z = Math.min(b - a - 0.2, Math.max(0.2, c.map.zAt(e.offsetX))); seen(); live.tick(); }; c.addEventListener('pointerdown', mv); c.addEventListener('pointermove', mv); });
  const seen = () => { if (!L.spinning && !(outside() && raw())) tr.flags.measured = true; };
  const out = h('div.lcd', { onclick: seen }, live.text('output', () => { const r = read(); return r.txt ?? `${r.pre} ${num(r.v, r.digits)}`; }), live.text('small', () => read().unit ?? ''));
  const set = L.wp && L.tool && ['caliper', 'micrometer', 'bore'].includes(s.tool) && btn(t('measure.setX'), () => { const r = read(); if (!r.x || !r.v) return;
    const use = () => { L.droSet('x', r.v); seen(); ui.toast(t('measure.setX.ok', { id: L.tool.id, d: num(r.v, 3) }), 'ok'); };
    if (Math.abs(r.v - 2 * L.tip()[1]) < 0.5) use(); // the tool does stand there
    else ui.confirm(outside() && raw() ? t('measure.askRaw') : t('measure.askFar', { a: num(L.droValue().x, 2), b: num(r.v, 2) }), use, t('measure.askYes')); }, { cls: 'primary wide', title: t('measure.setX.t') });
  let table = null;
  if (spec && !L.spinning) { const rs = evaluate(part, spec, false).results; table = h('table.check', h('tbody', rs.map((r) => h('tr', { class: r.ok ? 'ok' : '' }, h('td', r.ok ? '✓' : '·'), h('td', featureText(r.f)), h('td', valueText(r)))))); }
  return [live.seg(TOOLS.map((k) => [k, t(`meas.${k}`)]), () => s.tool, (v) => { s.tool = v; ui.refresh(); }, 'wrap'), h('p.note', t(`meas.${s.tool}.t`)), cv, h('p.cap', t('measure.drag')), out, live.text('p.note.mnote', () => read().note ?? ''), set, set && h('p.note', t('measure.setX.t')),
    !onM && carried(app, ui), spec && h('h4', t('measure.vs', { id: spec.id.toUpperCase() })), table];
}
export function valueText(r) {
  const v = r.value, f = r.f; if (!Number.isFinite(v)) return '–';
  switch (f.t) { case 'ra': return `${num(v, 1)} µm`; case 'taper': return `${num(v, 2)}°`; case 'knurl': return `${num(v * 100, 0)} %`; case 'thread': return `P ${num(v, 2)} · Ø ${num(r.extra, 2)}`; default: return num(v, f.t === 'step' || f.t === 'len' || f.t === 'chamfer' ? 2 : 3); }
}

// --- delivery bin --------------------------------------------------------------
export function bin(app, ui) {
  const tr = app.trainer, p = app.hand, specs = tr.specs(), last = ui.state.last;
  const count = specs.length > 0 && h('ul.count', specs.map((s) => { const c = tr.parts[s.id] ?? { good: 0, bad: 0 }, n = tr.need(s.id); return h('li', h('b', s.id.toUpperCase()), h('span.dots', Array.from({ length: n }, (_, i) => h('i', { class: i < c.good ? 'on' : '' }))), h('span', t('bin.count', { a: c.good, n, b: c.bad }))); }));
  const send = () => { if (app.lathe.wp?.part === p) return; ui.state.last = app.deliver(p); ui.refresh(); };
  return [note('bin.intro'), count, h('h4', t('bin.carry')), app.lathe.wp && !app.items.length ? h('div.empty', h('p', t('bin.inChuck')), btn(t('chuck.remove'), () => { if (app.unload()) ui.refresh(); }, { cls: 'primary' })) : carried(app, ui), p && btn(t('bin.put'), send, { cls: 'primary wide', ico: 'bin' }), last && report(last, app, ui)];
}
function report(r, app, ui) {
  if (!r.spec) return h('p.alarm', t('bin.unknown'));
  return h('div.report', { class: r.ok ? 'ok' : 'no' }, h('h4', r.ok ? t('bin.good') : t('bin.bad')), h('p', t(r.ok ? 'bin.good.t' : 'bin.bad.t', { id: r.spec.id.toUpperCase() })),
    h('table.check', h('tbody', r.results.map((q) => h('tr', { class: q.ok ? 'ok' : 'no' }, h('td', q.ok ? '✓' : '✗'), h('td', featureText(q.f)), h('td', valueText(q)))))), r.finished && btn(t('bin.next'), () => ui.book.next(), { cls: 'primary wide' }));
}

// --- help and settings -----------------------------------------------------------
export function help() {
  const k = (keys, id) => h('tr', h('td', keys.map((q) => h('kbd', q))), h('td', t(`keys.${id}`)));
  return [note('help.intro'), h('table.keys', h('tbody', k(['←', '→'], 'z'), k(['↑', '↓'], 'x'), k([t('key.pgup'), t('key.pgdn')], 'comp'), k(['+', '−'], 'quill'), k(['⇧'], 'fine'), k([t('key.space')], 'stop'), k(['F'], 'feed'), k(['W', 'A', 'S', 'D'], 'walk'), k(['1', '…', '8'], 'place'))), h('h4', t('help.mouse')), h('p.note', rich(t('help.mouse.t'))), h('h4', t('help.about')), h('p.note', t('help.about.t'))];
}
export function settings(app, ui, live) {
  const s = app.settings, set = (k, v) => { s[k] = v; app.saveSettings(); live.tick(); };
  return [field(t('language'), h('select', { onchange: (e) => ui.language(e.target.value) }, languages().map((l) => h('option', { value: l.id, selected: l.id === lang() }, l.name)))),
    field(t('quality'), live.seg([['auto', t('quality.auto')], ['high', t('quality.high')], ['low', t('quality.low')]], () => s.quality, (v) => { set('quality', v); app.applyQuality(); })), live.switch(t('coach.on'), () => s.coach, (v) => set('coach', v)), live.switch(t('sw.free'), () => s.freeMove, (v) => ui.freeMove(v)), h('p.note', t('free.t')),
    live.text('p.note', () => t('fps', { ms: num(app.stats.ms, 1), w: app.r.w, h: app.r.h, c: app.r.stats.calls })), h('hr'), btn(t('chips.sweep'), () => { const n = app.chips.sweep(); app.wake(); ui.toast(t('chips.swept', { n }), 'ok'); }), h('hr'), btn(t('reset'), () => ui.confirm(t('reset.q'), () => { app.trainer.reset(); ui.refresh(); }), { cls: 'danger' })];
}
export const SHEETS = { rack, chuck, drive, center, tools, tail, swivel, measure, bin, help, settings };

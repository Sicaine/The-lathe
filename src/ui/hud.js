import { dialStep } from '../machines/specs.js';
import { num, t } from '../i18n/index.js';
import { feedFor, recommend, rpmFor } from '../sim/tools.js';
import { Live, h, icon } from './dom.js';
import { stdName, trainName } from './sheets.js';

const STATIONS = [['machine', 'machine'], ['work', 'eye'], ['head', 'gear'], ['tail', 'tail'], ['rack', 'rack'], ['cabinet', 'tool'], ['bench', 'measure'], ['bin', 'bin']];
const TAU = Math.PI * 2;

/** Places in the workshop, language, sound and settings. */
export function topBar(app, ui) {
  const live = new Live(), nav = h('nav.stations', { 'aria-label': t('nav.label') }, STATIONS.map(([id, ic]) => {
    const b = h('button', { type: 'button', onclick: () => ui.visit(id) }, icon(ic), h('span', t(`nav.${id}`))); live.watch(() => app.station === id, (v) => b.setAttribute('aria-current', String(v))); return b;
  }));
  const snd = h('button.icon', { type: 'button', title: t('sound'), 'aria-label': t('sound'), onclick: () => ui.toggleSound() });
  live.watch(() => app.settings.muted, (v) => snd.replaceChildren(icon(v ? 'mute' : 'sound')));
  const el = h('header.top', h('button.brand', { type: 'button', title: t('start.change'), onclick: () => ui.toStart() }, h('b', app.lathe.spec.short), h('small', t('start.change'))), nav,
    h('div.right', snd, h('button.icon', { type: 'button', title: t('help'), 'aria-label': t('help'), onclick: () => ui.open('help') }, icon('help')), h('button.icon', { type: 'button', title: t('settings'), 'aria-label': t('settings'), onclick: () => ui.open('settings') }, icon('gear'))));
  return { el, live };
}

/** Handwheel with scale ring. Drag it around, scroll it, or use the keys. */
function wheel(app, live, axis, label) {
  const L = () => app.lathe, per = L().spec.dial[axis], div = dialStep(L().spec, axis), dia = axis === 'x' && L().spec.dial.xDia, sign = axis === 'x' ? -1 : 1;
  const ticks = Array.from({ length: 40 }, (_, i) => `<path d="M50 ${i % 10 ? 7 : 4}V${i % 5 ? 11 : 14}" transform="rotate(${i * 9} 50 50)"/>`).join('');
  const face = h('div.face', { html: `<svg viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="48" class="rim"/><g class="ticks">${ticks}</g><circle cx="50" cy="50" r="31" class="hub"/><circle cx="50" cy="28" r="7.500" class="grip"/></svg>`.replace('7.500', '7.5') });
  const el = h(`div.wheel.w-${axis}`, { role: 'slider', tabindex: 0, 'aria-label': t(`axis.${axis}`), title: (axis === 'x' ? `${t(dia ? 'wheel.dia' : 'wheel.way')} ` : '') + t('wheel.hint') }, h('i.mark'), face, live.text('output', () => (dia ? 'Ø ' : '') + num(L().dialValue(axis), 2)), h('span.name', label), h('button.zero', { type: 'button', title: t('wheel.zero'), onclick: () => L().zeroDial(axis) }, '0'));
  live.watch(() => Math.round((L().dial[axis] / per) * 3600) / 10, (a) => { face.style.transform = `rotate(${a}deg)`; });
  let last = null; const ang = (e) => { const r = face.getBoundingClientRect(); return Math.atan2(e.clientY - r.top - r.height / 2, e.clientX - r.left - r.width / 2); };
  face.addEventListener('pointerdown', (e) => { last = ang(e); face.setPointerCapture(e.pointerId); e.preventDefault(); });
  face.addEventListener('pointermove', (e) => { if (last === null) return; const a = ang(e); let d = a - last; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; last = a; L().jog(axis, sign * (d / TAU) * per * (e.shiftKey ? 0.1 : 1)); });
  const up = () => { last = null; }; face.addEventListener('pointerup', up); face.addEventListener('pointercancel', up);
  el.addEventListener('wheel', (e) => { e.preventDefault(); L().jog(axis, sign * -Math.sign(e.deltaY || e.deltaX) * div * (e.shiftKey ? 10 : 1)); }, { passive: false });
  el.addEventListener('keydown', (e) => { const d = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1 }[e.key]; if (d) { e.preventDefault(); e.stopPropagation(); L().jog(axis, sign * d * div * (e.shiftKey ? 10 : 1)); } });
  return el;
}

/** Digital readout row with "set to measured value". */
function droRow(app, live, axis) {
  const L = () => app.lathe, name = axis === 'x' ? 'X ⌀' : 'Z';
  const out = live.text('output', () => (L().main ? num(L().droValue()[axis] + 0, axis === 'x' ? 3 : 2).replace(/^-(0[.,]0+)$/, '$1') : '– – –'));
  const input = h('input', { type: 'text', inputmode: 'decimal', 'aria-label': t('dro.set', { axis: name }), placeholder: axis === 'x' ? t('dro.dia') : '0' });
  const row = h(`form.dro.a-${axis}`, { onsubmit: (e) => { e.preventDefault(); const v = parseFloat(input.value.replace(',', '.')); if (Number.isFinite(v)) L().droSet(axis, v); row.classList.remove('edit'); input.value = ''; } }, h('b', name), out, input,
    h('button.mini.set', { type: 'button', title: t(`dro.set.${axis}`), onclick: () => { if (row.classList.toggle('edit')) input.focus(); } }, '='), axis === 'z' && h('button.mini', { type: 'button', title: t('dro.zero'), onclick: () => L().droSet('z', 0) }, '0'));
  input.addEventListener('keydown', (e) => { if (e.key === 'Escape') { row.classList.remove('edit'); e.stopPropagation(); } });
  return row;
}

/** Everything the hands do at the machine. */
export function console_(app, ui) {
  const live = new Live(), L = () => app.lathe, spec = L().spec;
  const seg = (q) => live.seg(q.positions.map((p, i) => [i, q.unit ? num(+p, 2) : p]), () => L().sel[q.id], (v) => L().select(q.id, v), q.positions.length > 5 ? 'three' : '');
  // a belt is changed behind the cover, not at the front of the machine
  const behind = (text) => h('button.btn.behind', { type: 'button', title: t('drive.go'), onclick: () => ui.open('drive') }, live.text('span', text));
  const sels = (g) => spec.selectors.filter((q) => q.group === g).map((q) => h('div.sel', { 'data-ctl': q.id }, q.id === spec.drive?.beltSel ? behind(() => `${q.positions[L().sel[q.id]]} · ${Math.round(L().setRpm)}`) : seg(q)));
  const wheels = spec.drive && behind(() => trainName(L().drive.t, stdName(spec)));
  const estop = h('button.estop', { type: 'button', title: t('estop.title'), onclick: () => (L().estop ? L().releaseEstop() : L().pressEstop()) }, h('span', live.text('span', () => t(L().estop ? 'estop.release' : 'estop'))));
  live.cls(estop, 'in', () => L().estop);
  const lever = live.seg([[-1, '↺', t('lever.rev')], [0, t('lever.stop'), `${t('lever.stop')} (${t('key.space')})`], [1, '↻', t('lever.fwd')]], () => L().lever, (v) => L().setLever(v), 'lever'); lever.dataset.ctl = 'lever';
  const pot = spec.pot && h('input.pot', { type: 'range', min: 0, max: 1, step: 0.005, value: String(L().pot), 'aria-label': t('pot'), 'data-ctl': 'pot', oninput: (e) => { L().pot = +e.target.value; app.wake(); } });
  if (pot) live.watch(() => L().pot, (v) => { if (document.activeElement !== pot) pot.value = v; });
  const sw = (id, get, set, title, name) => { const e = live.switch(name || t(`sw.${id}`), get, set, title); e.dataset.ctl = id; return e; };
  const el = h('section.console', { 'aria-label': t('console') },
    h('div.cell.spindle', h('h3', t('cell.spindle')),
      h('div.row', estop, h('div.rpm', { 'data-ctl': 'speed' }, live.text('output', () => String(Math.round(Math.abs(L().rpm)))), h('small', t('u.rpm')), live.text('span.set', () => `${t('set')} ${Math.round(L().setRpm)}`))), lever,
      h('div.row.sw', sw('main', () => L().main, (v) => L().setMain(v)), sw('guard', () => L().guard, (v) => L().setGuard(v)), sw('coolant', () => L().coolant, (v) => L().setCoolant(v), undefined, spec.oil && t('sw.oil')))),
    h('div.cell.gears', h('h3', t(spec.fixedNut ? 'cell.belt' : 'cell.speed')), h('div.sels', { 'data-ctl': 'speed' }, sels('speed'), pot), h('h3', t(spec.fixedNut ? 'cell.change' : 'cell.feed')), h('div.sels', { 'data-ctl': 'feedgear' }, sels('feed'), wheels),
      h('div.feedout', live.text('output', () => `f ${num(L().gear.long, 3)}`), !spec.fixedNut && live.text('output', () => `X ${num(L().gear.cross, 3)}`), live.text('output', () => `P ${num(L().gear.pitch, 2)}`), h('small', t('u.mmrev')))),
    spec.fixedNut ? h('div.cell.feed', h('h3', t('cell.drive')), h('div.col', { 'data-ctl': 'halfNut' }, sw('feed', () => L().feedAxis === 'z', (v) => L().setFeed(v ? 'z' : null), t('coupling.title'), t('sw.coupling')), h('p.note', t('coupling.note'))))
      : h('div.cell.feed', h('h3', t('cell.drive')), h('div.col', h('div', { 'data-ctl': 'feed' }, live.seg([['z', 'Z', t('feed.z')], [null, '0', t('feed.off')], ['x', 'X', t('feed.x')]], () => L().feedAxis, (v) => L().setFeed(v))),
      h('div', { 'data-ctl': 'feedDir' }, live.seg([[-1, '←', t('dir.in')], [1, '→', t('dir.out')]], () => L().feedDir, (v) => L().setFeedDir(v))),
      sw('halfNut', () => L().halfNut, (v) => L().setHalfNut(v), t('nut.title')), sw('stop', () => L().stopZ !== null, (v) => { L().stopZ = v ? L().car : null; app.wake(); }, t('stop.title')))),
    h('div.cell.axes', h('div.wheels', wheel(app, live, 'z', t('axis.z')), wheel(app, live, 'x', t('axis.x')), wheel(app, live, 'comp', t('axis.comp')), wheel(app, live, 'quill', t('axis.quill'))),
      h('div.free', { title: t('free.t') }, sw('free', () => app.settings.freeMove, (v) => ui.freeMove(v)), h('small', t('free.tag')))));
  return { el, live };
}

/** What the cut is doing right now, judged by the coach. */
export function monitor(app, ui) {
  const live = new Live(), L = () => app.lathe, on = () => L().cut.active;
  const row = (id, unit, get, bar, bad) => { const b = h('i.bar', h('i')), r = h('div.m', { title: t(`mon.${id}.t`) }, h('span', t(`mon.${id}`)), live.text('output', get), h('small', unit), bar && b); if (bar) live.watch(() => Math.round(Math.min(1, bar()) * 50) / 50, (v) => { b.firstChild.style.transform = `scaleX(${v})`; }); if (bad) live.cls(r, 'bad', bad); return r; };
  const tempT = () => (L().tail.drilling ? L().tail.tool?.temp : L().tool?.temp) ?? 20;
  const partT = () => { const w = L().wp; return w ? w.part.tempAt(Math.max(1, (w.part.extent()[1] + L().clampZ) / 2)) : 20; };
  const rec = () => { const w = L().wp, q = L().tool; if (!w || !q) return ''; const r = recommend(q, w.part.mat, false, L().spec); return t('mon.rec', { vc: Math.round(r.vc), f: num(feedFor(r, L().spec, Math.min(app.maxRpm, rpmFor(r.vc, Math.max(4, w.part.stock.d)))), 2) }); };
  // one line until the spindle turns, unless it is held open
  const more = h('button.more', { type: 'button', title: t('mon.more'), 'aria-label': t('mon.more'), onclick: () => { app.settings.monitor = !app.settings.monitor; app.saveSettings(); } }, icon('down'));
  live.watch(() => !!app.settings.monitor, (v) => more.setAttribute('aria-expanded', String(v)));
  const el = h('aside.monitor', { 'aria-label': t('mon') },
    h('div.warp', more, h('span', t('warp')), live.seg([[1, '1×'], [4, '4×'], [10, '10×']], () => L().warp, (v) => { L().warp = v; })),
    row('vc', 'm/min', () => (on() ? num(L().cut.vc, 0) : '–')), row('f', 'mm', () => (on() ? num(L().cut.feed, 2) : '–')), row('ap', 'mm', () => (on() ? num(L().cut.depth, 2) : '–')),
    row('p', 'kW', () => num(L().cut.power, 2), () => L().load, () => L().load > 0.9),
    row('edge', '°C', () => num(tempT(), 0), () => (L().tool ? tempT() / app.grade(L().tool).maxTemp : 0), () => L().tool && !L().tail.drilling && tempT() > app.grade(L().tool).maxTemp * 0.95),
    row('part', '°C', () => num(partT(), 0), () => (partT() - 20) / 100, () => partT() > 60),
    row('ra', 'µm', () => (on() ? num(L().cut.ra, 1) : '–')),
    row('wear', '%', () => (L().tool ? num(L().tool.wear * 100, 0) : '–'), () => L().tool?.wear ?? 0, () => L().tool?.wear > 0.7),
    live.text('p.rec', rec));
  live.cls(el, 'small', () => !app.settings.monitor && !L().spinning && !on());
  const dro = h('div.dros', { 'data-ctl': 'dro', title: L().spec.dro ? undefined : t('dro.aid') }, droRow(app, live, 'x'), droRow(app, live, 'z'));
  const hint = h('div.coach', { role: 'status', 'aria-live': 'polite' });
  live.watch(() => app.coach.current?.id ?? '', (id) => { hint.className = `coach ${id ? `on ${app.coach.current.level}` : ''}`; if (id) hint.replaceChildren(h('b', t(`coach.${id}`)), h('span', t(`coach.${id}.t`, app.coach.vars()))); });
  return { el, live, hint, dro };
}

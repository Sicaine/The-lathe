import { num, t } from '../i18n/index.js';
import { MATERIALS } from '../sim/materials.js';
import { rpmFor } from '../sim/tools.js';
import { Live, btn, h } from './dom.js';

/** Interactive figures of the theory pages: name -> (app, ui) => element. */
export const FIGURES = { tour, calc, vernier, edge, axes, chips, tolerance, gauge };

/** Click a machine part to be shown where it is. */
function tour(app, ui) {
  const list = [['lever', 'machine'], ['estop', 'head'], ['guard', 'head'], ['chuck', 'work'], ['speed', 'head'], ['feedgear', 'head'], ['toolpost', 'work'], ['z', 'apron'], ['x', 'apron'], ['comp', 'apron'], ['feed', 'apron'], ['halfNut', 'apron'], ['tailMove', 'tail'], ['quill', 'tail'], ['tailLock', 'tail']];
  return h('ul.tour', list.map(([id, st]) => h('li', h('button', { type: 'button', onclick: (e) => { app.goto(st); ui.highlight(id); e.currentTarget.parentNode.classList.add('seen'); } }, h('b', t(`ctl.${id}`)), h('span', t(`ctl.${id}.t`))))));
}
function calc(app) {
  const live = new Live(), s = { m: 'c45', g: 'p25', d: 40, vc: 120 }, spec = app.lathe.spec;
  const mk = (k, o, name) => h('select', { 'aria-label': k, onchange: (e) => { s[k] = e.target.value; mid(); } }, o.map((v) => h('option', { value: v, selected: v === s[k] }, name(v))));
  const mid = () => { const [a, b] = MATERIALS[s.m].vc[s.g]; s.vc = Math.round((a + b) / 2); live.tick(); };
  const rg = (k, min, max) => { const i = h('input', { type: 'range', min, max, 'aria-label': k, oninput: (e) => { s[k] = +e.target.value; live.tick(); } }); live.watch(() => s[k], (v) => { i.value = v; }); return i; };
  mid();
  return h('div.calc', h('div.row', mk('m', Object.keys(MATERIALS), (v) => MATERIALS[v].name), mk('g', ['hss', 'p25', 'k10'], (v) => ({ hss: 'HSS', p25: 'HM P25', k10: 'HM K10' }[v]))),
    h('label', live.text('span', () => `d = ${s.d} mm`), rg('d', 5, 100)), h('label', live.text('span', () => `vc = ${s.vc} m/min`), rg('vc', 10, 400)),
    h('p.formula', 'n = vc · 1000 / (π · d)'), h('p.result', live.text('b', () => `n = ${num(Math.round(rpmFor(s.vc, s.d)), 0)} ${t('u.rpm')}`)), live.text('p.note', () => { const [a, b] = MATERIALS[s.m].vc[s.g], n = rpmFor(s.vc, s.d); return `${t('calc.window', { a, b })} ${s.vc < a ? t('calc.low') : s.vc > b ? t('calc.high') : t('calc.ok')} ${n > app.maxRpm ? t('calc.max', { n: Math.round(app.maxRpm), m: spec.short }) : ''}`; }));
}
/** Reading exercise on a 1/50 vernier. */
function vernier(app) {
  let v = 0, good = 0; const svg = h('div.vernier'), msg = h('p.note', t('vernier.ask')), inp = h('input', { type: 'text', inputmode: 'decimal', 'aria-label': 'mm', placeholder: 'mm' });
  const next = () => {
    v = Math.round((8 + Math.random() * 60) * 50) / 50; inp.value = '';
    const s = 11, x0 = Math.floor(v) - 7, X = (mm) => (mm - x0) * s + 14; let o = '';
    for (let i = x0; i <= x0 + 62; i++) { const L = i % 10 === 0 ? 26 : i % 5 === 0 ? 20 : 14; o += `<path d="M${X(i)} 60V${60 - L}"/>`; if (i % 10 === 0) o += `<text x="${X(i)}" y="28">${i / 10}</text>`; }
    for (let i = 0; i <= 50; i++) { const L = i % 5 === 0 ? 24 : 13; o += `<path d="M${X(v + i * 0.98)} 62V${62 + L}"/>`; if (i % 5 === 0) o += `<text x="${X(v + i * 0.98)}" y="100">${i / 5}</text>`; }
    svg.innerHTML = `<svg viewBox="0 0 700 110" role="img" aria-label="${t('vernier.alt')}"><rect x="0" y="8" width="700" height="53" class="beam"/><rect x="${X(v) - 14}" y="61" width="${50 * 0.98 * s + 28}" height="46" class="slide"/>${o}</svg>`;
  };
  next();
  return h('form.vern', { onsubmit: (e) => { e.preventDefault(); const q = parseFloat(inp.value.replace(',', '.')); if (!Number.isFinite(q)) return; if (Math.abs(q - v) < 0.011) { good++; msg.textContent = t('vernier.ok', { v: num(v, 2), n: good }); app.sound.ding(); next(); } else msg.textContent = t(Math.abs(q - v) < 1 ? 'vernier.near' : 'vernier.far', { mm: Math.floor(v) }); } }, h('div.scroll', svg), h('div.row', inp, h('button.btn.primary', { type: 'submit' }, t('check')), btn(t('vernier.next'), next)), msg);
}
const fig = (vb, body, label) => h('figure', { html: `<svg viewBox="${vb}" class="fig" role="img" aria-label="${label}">${body}</svg>` });
/** Cutting geometry at the edge. */
function edge() {
  return fig('0 0 360 210', `<circle cx="120" cy="105" r="78" class="work"/><path d="M120 27a78 78 0 0 1 78 78" class="cut"/><path d="M198 105l12-9q16-16 6-34q-9-15-24-10" class="chip"/><path d="M198 105L330 92V150H214z" class="tool"/><path d="M198 105H345M198 105V185" class="dash"/><path d="M262 105a64 64 0 0 0-.4-6.400" class="arc"/><path d="M198 160a55 55 0 0 0 16-3" class="arc"/><text x="268" y="88">γ</text><text x="206" y="180">α</text><text x="236" y="134" class="w">β</text><path d="M120 52a53 53 0 0 1 45 25" class="arrow"/><path d="M120 105h-20M120 105v-20" class="dash"/><text x="24" y="200" class="s">${t('fig.edge')}</text>`.replace('6.400', '6.4'), t('fig.edge'));
}
function axes() {
  return fig('0 0 360 190', `<rect x="14" y="40" width="70" height="110" class="chuckf"/><path d="M84 62h26v24H84zM84 104h26v24H84z" class="jaw"/><rect x="100" y="74" width="140" height="42" class="work"/><path d="M4 95H262" class="dash"/><path d="M196 140h30v44h-30z" class="tool"/><path d="M196 140l-4-8 14 8z" class="cut2"/><path d="M180 170H128" class="arrow"/><text x="112" y="175">Z</text><path d="M242 172v-34" class="arrow"/><text x="250" y="150">X</text><path d="M262 40q18 14 0 30" class="arrow"/><text x="284" y="60" class="s">${t('fig.axes.n')}</text><text x="250" y="180" class="s">${t('fig.axes.x')}</text><text x="100" y="30" class="s">${t('fig.axes.z')}</text>`, t('fig.axes'));
}
function chips() {
  return h('ul.chips', ['long', 'medium', 'short', 'dust'].map((c) => h('li', { html: `<svg viewBox="0 0 90 40" aria-hidden="true">${{ long: '<path d="M4 20q4-14 8 0t8 0 8 0 8 0 8 0 8 0 8 0 8 0 8 0 8 0"/>', medium: '<path d="M10 22q4-12 8 0t8 0 8 0M54 20q4-12 8 0t8 0 8 0"/>', short: '<path d="M12 24q3-10 8-2M34 16q6-6 8 4M56 26q2-10 9-4M74 14q6 0 4 8"/>', dust: Array.from({ length: 22 }, (_, i) => `<circle cx="${8 + ((i * 37) % 76)}" cy="${8 + ((i * 23) % 26)}" r="1.4"/>`).join('') }[c]}</svg>` }, h('b', t(`chip.${c}`)), h('span', t(`chip.${c}.t`)))));
}
function tolerance() {
  return fig('0 0 360 170', `<path d="M20 90H340" class="zero"/><rect x="70" y="66" width="70" height="24" class="tolh"/><rect x="210" y="90" width="70" height="16" class="tols"/><text x="78" y="56">H7</text><text x="218" y="126">g6</text><text x="24" y="82" class="s">+</text><text x="24" y="106" class="s">−</text><text x="148" y="80" class="s">${t('fig.tol.h')}</text><text x="288" y="106" class="s">${t('fig.tol.s')}</text><text x="20" y="158" class="s">${t('fig.tol')}</text>`, t('fig.tol'));
}
function gauge() {
  return fig('0 0 360 190', `<rect x="10" y="60" width="60" height="110" class="chuckf"/><path d="M70 80h24v22H70zM70 130h24v22H70z" class="jaw"/><path d="M84 98L300 86V130L84 134z" class="work"/><path d="M4 116H320" class="dash"/><circle cx="262" cy="34" r="24" class="dialf"/><path d="M262 34l10-14" class="cut2"/><path d="M262 58v30" class="stem"/><path d="M316 30v44" class="arrow"/><text x="326" y="56" class="s">${t('fig.gauge.hit')}</text><text x="100" y="180" class="s">${t('fig.gauge')}</text>`, t('fig.gauge'));
}

import { ratio, sameTrain } from '../sim/drive.js';
import { feedLimit } from '../training/guide.js';
import { num, t } from '../i18n/index.js';
import { btn, h, rich } from './dom.js';

/** Rows and columns for the selectors of a group, like the plate on the headstock. */
export function chartAxes(spec, group) {
  const all = spec.selectors.filter((q) => q.group === group), col = all.length > 1 ? all.find((q) => q.positions.length > 2) ?? all[0] : null;
  const rows = all.filter((q) => q !== col).reduce((list, q) => list.flatMap((r) => q.positions.map((p, i) => ({ name: [...r.name, q.unit ? num(+p, 2) : p], sel: { ...r.sel, [q.id]: i } }))), [{ name: [], sel: {} }]);
  return { rows, cols: col ? col.positions.map((p, i) => ({ name: p, sel: { [col.id]: i } })) : [{ name: '', sel: {} }] };
}
const digits = (v) => (Math.abs(v * 100 - Math.round(v * 100)) > 1e-6 ? 3 : 2);

/** Speeds, feeds and pitches to read. The levers are set by hand, as on the machine. */
export function gears(app, ui, live) {
  const L = app.lathe, S = L.spec, turns = L.drive?.t ? ratio(L.drive.t) : undefined;
  const table = (group, unit, get, tooFast) => {
    const { rows, cols } = chartAxes(S, group);
    return h('table.gearchart', h('thead', h('tr', h('th', unit), cols.map((c) => h('th', c.name)))), h('tbody', rows.map((r) => h('tr', h('th', r.name.join(' ')), cols.map((c) => {
      const sel = { ...r.sel, ...c.sel }, td = h('td', get(sel)); live.cls(td, 'now', () => Object.entries(sel).every(([k, v]) => L.sel[k] === v));
      if (tooFast) live.cls(td, 'fast', () => tooFast(sel)); return td;
    })))));
  };
  const tabs = S.fixedNut ? ['long'] : ['long', 'cross', 'pitch'], tab = tabs.includes(ui.state.chart) ? ui.state.chart : 'long', axis = { long: 'z', cross: 'x' }[tab];
  const feed = (sel) => S.feed({ ...L.sel, ...sel }, turns)[tab], text = (v) => num(v, tab === 'pitch' ? digits(v) : 3), limited = axis && S.feedMax;
  const cover = (label) => btn(label, () => ui.open('drive'), { cls: 'wide' });
  const speeds = [h('h4', t('ctl.speed')), table('speed', t('u.rpm'), (sel) => { const r = S.rpm({ ...L.sel, ...sel }); return r.max ? `${r.min}–${r.max}` : String(r); }), S.pot && h('p.note', t('gears.pot')), S.drive?.beltSel && cover(t('drive.go'))];
  const feeds = [h('h4', t('ctl.feedgear')), tabs.length > 1 && live.seg(tabs.map((k) => [k, t(`gears.${k}`)]), () => tab, (v) => { ui.state.chart = v; ui.refresh(); }, 'wide'),
    table('feed', tab === 'pitch' ? 'mm' : t('u.mmrev'), (sel) => text(feed(sel)), limited && ((sel) => feed(sel) > feedLimit(S, axis, L.setRpm) * 1.02)),
    limited && live.text('p.note', () => t('gears.fast', { n: Math.round(L.setRpm), f: num(feedLimit(S, axis, L.setRpm), 2) })),
    turns && !sameTrain(L.drive.t, S.drive.std) && h('p.own', t('gears.wheels')), S.drive && (tab === 'pitch' || S.fixedNut) && [h('p.note', t('gears.more')), cover(t('sheet.drive'))]];
  return [h('p.note', rich(t('gears.intro'))), ui.state.chartTop === 'feed' ? [feeds, speeds] : [speeds, feeds]];
}

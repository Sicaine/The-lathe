import { languages, lang, num, t } from '../i18n/index.js';
import { SPECS } from '../machines/index.js';
import { btn, h, seg } from './dom.js';

/** First page: pick a machine while it turns in the background. */
export function startPage(app, { onGo, onLang, busy }) {
  const cur = app.lathe.spec, row = (k, v) => h('div', h('dt', t(`spec.${k}`)), h('dd', v));
  const machines = h('ul.machines', { role: 'radiogroup', 'aria-label': t('start.pick') }, SPECS.map((s) => h('li', { class: s === cur ? 'on' : '' }, h('button', { type: 'button', role: 'radio', 'aria-checked': String(s === cur), onclick: () => busy(s.id) }, h('b', s.name), h('span', t(`machine.${s.id}`))),
    s === cur && h('dl', row('swing', `${s.swing} mm`), row('centers', `${s.centers} mm`), row('rpm', `${s.speedText} ${t('u.rpm')}`), row('power', `${num(Math.max(...s.power), 1)} kW`), row('bore', `${s.bore} mm`), row('mass', `${num(s.mass, 0)} kg`)))));
  const started = app.trainer.done.size > 0 || app.trainer.read.size > 0;
  return h('section.start', h('header', h('h1', t('title')), seg(languages().map((l) => [l.id, l.id.toUpperCase(), l.name]), lang(), onLang)), h('p.lead', t('start.lead')), h('h2', t('start.pick')), machines, btn(t(started ? 'start.resume' : 'start.go'), onGo, { cls: 'primary wide go' }), h('p.fine', t('start.fine')));
}

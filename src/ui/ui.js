import { setLanguage, t } from '../i18n/index.js';
import { centre, toScreen } from '../world/picker.js';
import { Live, btn, h, icon, rich } from './dom.js';
import { Handbook } from './handbook.js';
import { console_, monitor, topBar } from './hud.js';
import { SHEETS } from './sheets.js';

const REFRESH = new Set(['load', 'unload', 'tool', 'tailTool', 'toolBreak', 'toolWorn', 'clamp', 'parted', 'recovered', 'supported']);
const DRIVE = new Set(['cover', 'quadrant', 'wheel', 'tension', 'belt']);
const ALIAS = { speed: 'g', feedgear: 'f' };

/** Page layout around the 3D view: panels, side sheet, messages and dialogs. */
export class UI {
  constructor(app, root, onStart) {
    this.app = app; this.root = root; this.onStart = onStart; this.state = {}; this.name = null; this.live = null; this.lives = [];
    app.on('lathe', (e) => this.#lathe(e));
    app.on('parts', () => this.refresh()); app.on('delivery', () => this.toast(t('order.here'), 'ok'));
    app.on('accident', (e) => this.accident(e.type));
    app.on('station', (s) => { if (!['work', 'above', 'machine'].includes(s) && this.name === 'center') this.close(); });
    app.trainer.on('step', () => { app.sound.ding(); }); app.trainer.on('open', () => this.refresh());
    app.trainer.on('delivered', (r) => this.toast(t(r.ok ? 'bin.good' : 'bin.bad'), r.ok ? 'ok' : 'warn'));
  }
  build() {
    const app = this.app, bar = topBar(app, this), con = console_(app, this), mon = monitor(app, this);
    this.book = new Handbook(app, this); this.sheet = h('aside.sheet', { hidden: true }); this.toasts = h('div.toasts', { role: 'status', 'aria-live': 'polite' }); this.ring = h('div.ring', { hidden: true }, h('span')); this.tip = h('div.tip', { hidden: true });
    this.lives = [bar.live, con.live, mon.live];
    this.view = h('main.view', { id: 'view' }, app.canvas, h('div.over', mon.el, mon.dro), this.ring, this.tip, h('div.bottom', mon.hint, this.toasts), this.sheet, h('button.bookopen', { type: 'button', onclick: () => this.toggleBook() }, icon('book'), h('span', t('book'))));
    this.root.className = `shop ${this.app.settings.bookHidden ? 'nobook' : ''}`; this.root.replaceChildren(bar.el, this.book.el, this.view, con.el);
    app.wake(1);
  }
  async language(id) { await setLanguage(id); this.app.screen.last = ''; const n = this.name; this.build(); this.name = null; if (n) this.open(n); document.title = t('title'); }
  /** On a phone the handbook covers the machine, so it steps aside. */
  #uncover() { if (innerWidth <= 900 && !this.app.settings.bookHidden) this.toggleBook(); }
  toggleBook() { const s = this.app.settings; s.bookHidden = !s.bookHidden; this.app.saveSettings(); this.root.classList.toggle('nobook', s.bookHidden); this.app.wake(1); }
  /** Dragging the carriage by mouse: a shortcut no real lathe has. */
  freeMove(v) { this.app.settings.freeMove = v; this.app.saveSettings(); if (v) this.toast(t('free.on'), 'warn'); }
  toggleSound() { const s = this.app.settings; s.muted = !s.muted; this.app.sound.mute(s.muted); this.app.saveSettings(); }
  toStart() { if (this.app.lathe.spinning) { this.toast(t('start.stop'), 'warn'); return; } this.app.saveNow(); this.close(); this.onStart(); }

  /** Walk to a place and open what belongs there. */
  visit(id, quiet) {
    this.#uncover(); this.app.goto(id === 'bench' && this.app.lathe.wp ? 'work' : id); const s = { rack: 'rack', cabinet: 'tools', bench: 'measure', bin: 'bin', tail: 'tail' }[id];
    if (s && !quiet) this.open(s); else if (!quiet && ['machine', 'head'].includes(id)) this.close();
  }
  open(name) {
    this.#uncover(); if (this.name !== name) this.#leave(); this.name = name; this.refresh(true);
    if (name === 'center' && this.app.lathe.wp) { this.app.goto('work'); }
    if (name === 'drive') this.app.goto('drive');
    if ((name === 'chuck' || (name === 'measure' && this.app.lathe.wp)) && !['machine', 'work'].includes(this.app.station)) this.app.goto('work');
    this.app.cam.goalShift[0] = this.root.clientWidth > 900 ? Math.min(0.5, this.sheet.offsetWidth / Math.max(1, this.view.clientWidth)) : 0; this.app.wake(1);
  }
  #leave() { if (this.name === 'measure') { this.app.caliper = null; this.app.wake(1); } if (this.name === 'center') { this.app.centering = false; if (this.app.lathe.indicator) this.app.lathe.indicator = null; this.app.wake(1); } }
  close() { this.#leave(); this.name = null; this.live = null; this.sheet.hidden = true; this.app.cam.goalShift[0] = 0; this.app.wake(1); }
  refresh(fresh) {
    if (!this.name) return; const live = this.live = new Live(), old = this.sheet.querySelector('.scrolly')?.scrollTop ?? 0, body = h('div.scrolly', SHEETS[this.name](this.app, this, live));
    this.sheet.replaceChildren(h('header', h('h2', t(`sheet.${this.name}`)), h('button.icon', { type: 'button', title: t('close'), 'aria-label': t('close'), onclick: () => this.close() }, icon('close'))), body);
    this.sheet.hidden = false; this.sheet.dataset.name = this.name; if (!fresh) body.scrollTop = old; live.tick();
  }
  #lathe(e) {
    if (REFRESH.has(e.type) || (this.name === 'drive' && e.type === 'control' && DRIVE.has(e.id))) this.refresh();
    const msg = { blocked: [`block.${e.id}`, 'warn'], violation: [`viol.${e.id}`, 'bad'], toolBreak: [`break.${e.cause}`, 'bad'], toolWorn: ['ev.toolWorn', 'warn'], drillPacked: ['ev.drillPacked', 'warn'], stall: ['ev.stall', 'bad'], parted: ['ev.parted', 'ok'], supported: ['ev.supported', 'ok'], touch: [`ev.touch.${e.what}`, 'info'], stopHit: ['ev.stopHit', 'info'], feedFlipped: ['ev.feedFlipped', 'info'] }[e.type];
    if (msg) this.toast(t(msg[0]), msg[1]);
  }
  toast(text, level = 'info') {
    const same = [...this.toasts.children].find((c) => c.textContent === text); if (same) { clearTimeout(same.timer); same.timer = setTimeout(() => same.remove(), 4500); return; }
    const el = h('div.toast', { class: level }, rich(text)); el.timer = setTimeout(() => el.remove(), 3800 + text.length * 35); this.toasts.append(el); while (this.toasts.children.length > 3) this.toasts.firstChild.remove();
  }
  dialog(cls, ...body) { const d = h(`dialog.${cls}`, body); document.body.append(d); d.addEventListener('close', () => d.remove()); d.showModal(); return d; }
  confirm(text, yes, label = t('ok')) { const d = this.dialog('ask', h('p', text), h('div.row', btn(t('cancel'), () => d.close()), btn(label, () => { d.close(); yes(); }, { cls: 'danger' }))); }
  accident(type) {
    const d = this.dialog('accident', h('small', t('acc.label')), h('h2', t(`acc.${type}`)), h('p', rich(t(`acc.${type}.what`))), h('h3', t('acc.real')), h('p', rich(t(`acc.${type}.real`))), h('h3', t('acc.avoid')), h('p', rich(t(`acc.${type}.avoid`))), btn(t('acc.clean'), () => d.close(), { cls: 'primary wide' }));
    d.addEventListener('close', () => { this.app.recover(); this.refresh(); });
  }

  // --- pointing at controls -------------------------------------------------
  highlight(id) {
    const s = this.app.lathe.spec, k = ALIAS[id] ? s.selectors.find((q) => q.group === (id === 'speed' ? 'speed' : 'feed')).id : id === 'halfNut' && s.fixedNut ? 'feed' : id;
    this.target = this.app.control(k) ?? this.app.control('cover'); this.until = performance.now() + 9000; this.ring.firstChild.textContent = t(`ctl.${id}`) === `ctl.${id}` ? '' : t(`ctl.${id}`);
    document.querySelectorAll('.glow').forEach((e) => e.classList.remove('glow')); for (const e of document.querySelectorAll(`[data-ctl="${id}"],.w-${id}`)) { e.classList.add('glow'); setTimeout(() => e.classList.remove('glow'), 9000); }
    this.app.wake(1);
  }
  frame(now) {
    this.live?.tick(); for (const l of this.lives) l.tick();
    const on = this.target && now < this.until, r = this.ring; if (r.hidden === on) r.hidden = !on;
    if (on) { const p = toScreen(this.app.r.vp, centre(this.target), this.app.canvas.clientWidth, this.app.canvas.clientHeight); if (p) r.style.transform = `translate(${p[0].toFixed(1)}px,${p[1].toFixed(1)}px)`; }
  }
}

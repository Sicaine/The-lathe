import { chapter, t } from '../i18n/index.js';
import { COURSE } from '../training/course.js';
import { fits } from '../machines/specs.js';
import { PARTS } from '../training/parts.js';
import { btn, h, icon, rich } from './dom.js';
import { FIGURES } from './figures.js';
import { drawing } from './section.js';
import { stockName } from './sheets.js';
import { featureText, howText, stepText } from './texts.js';

/** The smart handbook: contents, pages, self-ticking steps, part counter. */
export class Handbook {
  constructor(app, ui) {
    this.app = app; this.ui = ui; this.tr = app.trainer; this.toc = false; this.quizState = {};
    this.help = null; // step whose instruction is open
    this.away = false; // the reader scrolled off the current step
    this.el = h('aside.book', { 'aria-label': t('book') });
    this.tr.on('change', () => this.render()); this.tr.on('open', () => { this.toc = false; this.quizState = {}; this.away = false; this.at = null; this.render(); this.body?.scrollTo(0, 0); });
    this.render();
  }
  render() {
    this.nextEl = null; const tr = this.tr, top = this.body?.scrollTop ?? 0, pct = Math.round(tr.progress * 100);
    this.body = h('div.scrolly', this.toc ? this.contents() : this.page());
    this.el.replaceChildren(h('div.bookhead', h('button.tocbtn', { type: 'button', 'aria-expanded': String(this.toc), onclick: () => { this.toc = !this.toc; this.body.scrollTop = 0; this.render(); this.body.scrollTo(0, 0); } }, icon('book'), h('b', t('book')), h('small', t('book.progress', { a: tr.done.size, n: COURSE.length }))), h('button.icon', { type: 'button', title: t('book.hide'), 'aria-label': t('book.hide'), onclick: () => this.ui.toggleBook() }, icon('left')), h('i.progress', h('i', { style: `width:${pct}%` }))), this.body, this.nowBar(), this.toc ? '' : this.foot());
    this.body.scrollTop = top; this.#follow();
  }
  /** Keep the current step in view while the work goes on, but never pull the page away from a reader. */
  #follow() {
    const body = this.body, li = this.nextEl; this.watcher?.disconnect(); if (this.toc || !li) { this.at = null; return; }
    const key = `${this.tr.current}/${this.tr.nextStep.i}`; if (this.at && this.at !== key && !this.away) this.seek = true; this.at = key;
    let hand = 0; const mine = () => { hand = performance.now(); this.seek = false; };
    for (const e of ['wheel', 'touchmove', 'pointerdown', 'keydown']) body.addEventListener(e, mine, { passive: true });
    body.addEventListener('scroll', () => { if (performance.now() - hand < 1500) this.away = !this.#seen(li); });
    body.addEventListener('scrollend', () => { this.seek = false; });
    this.watcher = new IntersectionObserver(([e]) => { this.now.hidden = e.isIntersecting; }, { root: body, threshold: 0.6 }); this.watcher.observe(li);
    if (this.seek) this.#toStep();
  }
  #seen(li) { const a = this.body.getBoundingClientRect(), b = li.getBoundingClientRect(); return b.top >= a.top && b.bottom <= a.bottom; }
  #toStep() {
    const a = this.body.getBoundingClientRect(), b = this.nextEl.getBoundingClientRect(); if (this.#seen(this.nextEl)) { this.seek = false; return; }
    this.body.scrollBy({ top: b.top - a.top - Math.max(0, (a.height - b.height) * 0.4), behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }
  /** The current step at the foot of the page while it is out of view. */
  nowBar() {
    const n = this.toc ? null : this.tr.nextStep;
    return (this.now = h('button.nowstep', { type: 'button', hidden: true, title: t('book.toStep'), onclick: () => { this.away = false; this.#toStep(); } }, n && [h('b', String(n.i + 1)), h('span', stepText(n, this.app))]));
  }
  contents() {
    const tr = this.tr, out = []; let ph = -1;
    for (const c of COURSE) {
      if (c.phase !== ph) { ph = c.phase; out.push(h('h3', t(`phase.${ph}`)), h('ol.toc')); }
      const text = chapter(c.id), cnt = c.parts?.reduce((a, id) => a + Math.min(tr.need(id), tr.parts[id]?.good ?? 0), 0), need = c.parts?.reduce((a, id) => a + tr.need(id), 0);
      out.at(-1).append(h('li', { class: `${tr.done.has(c.id) ? 'done' : ''} ${c.id === tr.current ? 'cur' : ''}` }, h('button', { type: 'button', onclick: () => tr.open(c.id) }, h('i.tick', tr.done.has(c.id) ? '✓' : ''), h('span', text.title), h('small', c.parts ? `${cnt}/${need}` : ''))));
    }
    return out;
  }
  page() {
    const c = this.tr.chapter, x = chapter(c.id), no = COURSE.indexOf(c) + 1;
    const head = h('header', h('small', `${t(`phase.${c.phase}`)} · ${t('book.chapter', { n: no })}`), h('h2', x.title));
    if (c.pages) {
      const p = x.pages[this.tr.page] ?? x.pages[0];
      return h('article', head, h('div.pages', x.pages.map((_, i) => h('button', { type: 'button', 'aria-label': t('book.page', { n: i + 1 }), 'aria-current': String(i === this.tr.page), class: this.tr.read.has(`${c.id}/${i}`) ? 'read' : '', onclick: () => this.tr.open(c.id, i) }))), h('h3', p.h), this.paras(p.p), p.fig && FIGURES[p.fig]?.(this.app, this.ui), p.after && this.paras(p.after), p.quiz && this.quiz(`${c.id}/${this.tr.page}`, p.quiz));
    }
    return h('article', head, h('p.goal', rich(x.goal)), this.machineNote(c), c.parts.map((id) => this.partCard(PARTS[id], c)), this.steps(c), h('h3', t('book.how')), this.paras(x.p), x.tips && [h('h3', t('book.tips')), h('ul.tips', x.tips.map((q) => h('li', rich(q))))], x.quiz && this.quiz(c.id, x.quiz));
  }
  /** What is different in this chapter on the chosen machine. */
  machineNote(c) {
    const s = this.app.lathe.spec, big = c.parts.some((id) => !fits(s, PARTS[id].stock)), key = `note.${s.id}.${c.id}`, x = t(key);
    return [big && h('p.alarm', t('book.tooBig', { m: s.short, d: s.maxWork })), !big && x !== key && h('p.own', h('b', s.short), ' ', rich(x))];
  }
  paras(list = []) { return list.map((q) => (Array.isArray(q) ? h('ul', q.map((i) => h('li', rich(i)))) : h('p', rich(q)))); }
  partCard(p, c) {
    const s = this.tr.parts[p.id] ?? { good: 0, bad: 0 }, n = this.tr.need(p.id);
    return h('details.part', { open: c.parts.length === 1 || this.tr.activeSpec === p }, h('summary', h('b', p.id.toUpperCase()), h('span', stockName(p.stock)), h('span.dots', { title: t('bin.count', { a: s.good, n, b: s.bad }) }, Array.from({ length: n }, (_, i) => h('i', { class: i < s.good ? 'on' : '' })))), h('div', { html: drawing(p) }), h('ul.feat', p.features.map((f) => h('li', featureText(f)))));
  }
  steps(c) {
    const set = this.tr.steps[c.id] ?? new Set(), next = this.tr.nextStep;
    const item = (s, i) => {
      const on = next?.i === i, li = h('li', { class: `${set.has(i) ? 'done' : ''} ${on ? 'next' : ''}` }, h('i.tick', set.has(i) ? '✓' : String(i + 1)), h('span', stepText(s, this.app)), on && s.how && this.help === `${c.id}/${s.key}` && h('p.how', rich(howText(s, this.app))), on && h('button.show', { type: 'button', onclick: () => this.show(s) }, t('book.show')));
      if (on) this.nextEl = li; return li;
    };
    return [h('h3', t('book.steps'), set.size > 0 && h('button.link', { type: 'button', onclick: () => this.tr.restart(c.id) }, t('book.restart'))), h('ol.steps', c.steps.map(item))];
  }
  show(s) {
    const st = this.ui.state;
    if (s.how) { this.help = `${this.tr.current}/${s.key}`; this.away = false; this.seek = true; this.render(); }
    if (s.k === 'tool') st.tool = null; if (s.sheet === 'gears') Object.assign(st, { chart: s.chart ?? st.chart, chartTop: s.k === 'speed' ? 'speed' : 'feed' });
    if (s.k.startsWith('tail.')) { const op = s.k.slice(5); st.tail = op === 'center' ? 'liveCenter' : op; if (s.v.d) (st.tailD ??= {})[op] = s.v.d; }
    if (s.k === 'gear' && this.app.lathe.spec.fixedNut) { this.ui.open('drive'); this.ui.highlight('cover'); return; } // pitches are made with change gears there
    if (!s.sheet) this.ui.close();
    if (s.go) this.ui.visit(s.go, !s.sheet && s.go !== 'rack'); if (s.sheet) this.ui.open(s.sheet); if (s.hl) this.ui.highlight(s.hl);
  }
  quiz(key, list) {
    return h('section.quiz', h('h3', t('quiz')), list.map((q, k) => {
      const id = `${key}/${k}`, st = this.quizState[id];
      return h('div.q', h('p', rich(q.q)), q.a.map((a, i) => h('button', { type: 'button', class: st === undefined ? '' : i === q.ok && (st === i || this.tr.quiz[id]) ? 'right' : i === st ? 'wrong' : '', onclick: () => { this.quizState[id] = i; i === q.ok ? this.app.sound.ding() : this.app.sound.click(); this.tr.answer(id, i === q.ok || this.tr.quiz[id] === true); } }, a)), st !== undefined && h('p.why', h('b', t(st === q.ok ? 'quiz.right' : 'quiz.wrong')), ' ', st === q.ok ? rich(q.why) : t('quiz.again')));
    }));
  }
  foot() {
    const c = this.tr.chapter, done = this.tr.done.has(c.id), i = COURSE.indexOf(c), last = !c.pages || this.tr.page >= c.pages - 1;
    return h('footer', btn('', () => this.prev(), { ico: 'left', title: t('book.prev'), disabled: i === 0 && this.tr.page === 0 }), h('label.mark', h('input', { type: 'checkbox', checked: done, onchange: (e) => this.tr.mark(c.id, e.target.checked) }), t('book.mark')), btn(last ? t('book.nextCh') : t('book.nextPage'), () => this.next(), { ico: 'right', cls: 'primary' }));
  }
  next() { const c = this.tr.chapter; if (c.pages && this.tr.page < c.pages - 1) { this.tr.open(c.id, this.tr.page + 1); return; } if (c.pages) this.tr.done.add(c.id); const n = COURSE[COURSE.indexOf(c) + 1]; if (n) this.tr.open(n.id); else { this.toc = true; this.tr.emit('change'); } this.tr.emit('change'); }
  prev() { const c = this.tr.chapter; if (this.tr.page > 0) { this.tr.open(c.id, this.tr.page - 1); return; } const n = COURSE[COURSE.indexOf(c) - 1]; if (n) this.tr.open(n.id, (n.pages ?? 1) - 1); }
}

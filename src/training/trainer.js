import { Emitter } from '../core/events.js';
import { COURSE } from './course.js';
import { inspect } from './inspect.js';
import { PARTS } from './parts.js';

const KEY = 'lathe.progress.v1';

/** Learning progress: pages read, exercise steps, delivered parts, quiz results. */
export class Trainer extends Emitter {
  constructor(app) {
    super();
    this.app = app;
    const s = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    this.done = new Set(s.done ?? []);       // chapter ids marked as done
    this.read = new Set(s.read ?? []);       // "chapter/page"
    this.quiz = s.quiz ?? {};                // question id -> correct
    this.parts = s.parts ?? {};              // part id -> {good, bad, best}
    this.current = s.current ?? COURSE[0].id;
    this.page = s.page ?? 0;
    this.steps = {};                         // chapter id -> Set of finished step indexes, saved by name
    for (const c of COURSE) if (c.steps && s.steps?.[c.id]) {
      const old = typeof s.steps[c.id][0] === 'number'; // saved before steps had names: only finished chapters keep their ticks
      this.steps[c.id] = new Set(c.steps.flatMap((q, i) => ((old ? this.done.has(c.id) : s.steps[c.id].includes(q.key)) ? [i] : [])));
    }
    this.flags = {};
    this.recent = [];                        // tool types, last used first
    app.on('lathe', (e) => { if (e.type === 'tool' && e.tool) this.#toolChanged(e.tool.type); });
  }
  save() {
    localStorage.setItem(KEY, JSON.stringify({ done: [...this.done], read: [...this.read], quiz: this.quiz, parts: this.parts, current: this.current, page: this.page, steps: Object.fromEntries(Object.entries(this.steps).map(([k, v]) => [k, [...v].map((i) => COURSE.find((c) => c.id === k).steps[i].key)])) }));
  }
  reset() { localStorage.removeItem(KEY); this.done.clear(); this.read.clear(); this.quiz = {}; this.parts = {}; this.steps = {}; this.current = COURSE[0].id; this.page = 0; this.flags = {}; this.emit('change'); }
  get chapter() { return COURSE.find((c) => c.id === this.current) ?? COURSE[0]; }
  open(id, page = 0) { if (id !== this.current) this.flags = {}; this.current = id; this.page = page; this.read.add(`${id}/${page}`); this.save(); this.emit('open'); }
  mark(id, on) { on ? this.done.add(id) : this.done.delete(id); this.save(); this.emit('change'); }
  answer(id, ok) { this.quiz[id] = ok; this.save(); this.emit('change'); }
  get progress() { return this.done.size / COURSE.length; }

  /** Part drawings that belong to the open chapter. */
  specs(ch = this.chapter) { return (ch.parts ?? []).map((id) => PARTS[id]); }
  /** The drawing the part on the machine is probably meant for. */
  get activeSpec() {
    const list = this.specs(); if (list.length < 2) return list[0] ?? null;
    const p = this.app.lathe?.wp?.part ?? this.app.hand; if (!p) return list.find((s) => !this.parts[s.id]?.good) ?? list[0];
    return list.find((s) => s.stock.material === p.stock.material && s.stock.shape === p.stock.shape && s.stock.d === p.stock.d) ?? list[0];
  }

  /** Another tool needs another speed and feed: open those steps again until the next tool is in. */
  #toolChanged(type) {
    this.recent = [type, ...this.recent.filter((q) => q !== type)];
    const { steps, id } = this.chapter, set = this.steps[id]; if (!steps || !set) return; let changed = false;
    steps.forEach((s, i) => {
      if (!set.has(i) || !s.v?.tools?.includes(type) || steps.some((q, k) => k > i && q.k === 'tool' && set.has(k)) || s.test(this.app, this)) return;
      set.delete(i); changed = true;
    });
    if (changed) this.save(); this.emit('change');
  }
  /** Called a few times per second. Ticks steps whose condition is met. */
  poll() {
    const ch = this.chapter; if (!ch.steps) return;
    const set = (this.steps[ch.id] ??= new Set()); let changed = false;
    ch.steps.forEach((s, i) => {
      if (set.has(i)) return;
      // steps may be done ahead, but only the next few are watched
      if (i > 0 && [...Array(i).keys()].filter((k) => !set.has(k)).length > 2) return;
      if (s.test(this.app, this)) { set.add(i); changed = true; this.emit('step', { chapter: ch, i }); }
    });
    if (changed) { this.save(); this.emit('change'); }
  }
  get nextStep() { const ch = this.chapter; if (!ch.steps) return null; const set = this.steps[ch.id] ?? new Set(); const i = ch.steps.findIndex((_, k) => !set.has(k)); return i < 0 ? null : { i, ...ch.steps[i] }; }
  restart(id) { this.steps[id] = new Set(); this.flags = {}; this.save(); this.emit('change'); }

  /** Put a part into the delivery bin: it is measured and counted. */
  deliver(part) {
    let best = null;
    const mine = this.specs(), all = Object.values(PARTS).filter(Boolean);
    for (const s of [...mine, ...all.filter((p) => !mine.includes(p))]) {
      if (s.stock.material !== part.stock.material && !mine.includes(s)) continue;
      const r = inspect(part, s), w = r.score + (mine.includes(s) ? 0.35 : 0);
      if (!best || w > best.w) best = { ...r, w, spec: s };
    }
    if (!best) return { ok: false, results: [], spec: null, score: 0 };
    const p = (this.parts[best.spec.id] ??= { good: 0, bad: 0 });
    best.ok ? p.good++ : p.bad++;
    const ch = COURSE.find((c) => c.parts?.includes(best.spec.id));
    if (ch && this.complete(ch)) { this.done.add(ch.id); best.finished = ch.id; }
    this.save(); this.emit('change'); this.emit('delivered', best);
    return best;
  }
  need(id) { return PARTS[id].count ?? 1; }
  complete(ch) { return ch.parts?.length > 0 && ch.parts.every((id) => (this.parts[id]?.good ?? 0) >= this.need(id)); }
}

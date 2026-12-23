/** h('div.card#id', {onclick, class, style}, ...children) */
export function h(sel, props, ...kids) {
  const [, tag, id, cls] = /^([\w-]+)?(?:#([\w-]+))?((?:\.[\w-]+)*)$/.exec(sel);
  const el = document.createElement(tag || 'div');
  if (id) el.id = id;
  if (cls) el.className = cls.slice(1).replaceAll('.', ' ');
  if (props && (typeof props !== 'object' || props instanceof Node || Array.isArray(props))) { kids.unshift(props); props = null; }
  for (const [k, v] of Object.entries(props ?? {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className += ` ${v}`;
    else if (k === 'html') el.innerHTML = v;
    else if (k in el && k !== 'list' && typeof v !== 'string') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...kids.flat(9).filter((c) => c !== null && c !== undefined && c !== false));
  return el;
}
const svg = (d, extra = '') => `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"${extra}>${d}</svg>`;
const ICONS = {
  book: '<path d="M4 5.5A1.5 1.5 0 0 1 5.5 4H11v16H5.500A1.5 1.5 0 0 1 4 18.500zM20 5.500A1.5 1.5 0 0 0 18.5 4H13v16h5.500a1.5 1.5 0 0 0 1.5-1.500z"/>',
  machine: '<path d="M3 18h18M4 18v-4h16v4M4 14V7h5v7M9 9.500h7M16 7.500v4M16 9.500h3M19 14V7"/>',
  rack: '<path d="M4 3v18M20 3v18M4 8h16M4 14h16M4 20h16"/><circle cx="8" cy="6" r="1.2"/><circle cx="12" cy="12" r="1.2"/><circle cx="8.5" cy="12" r="1.2"/><circle cx="15" cy="18" r="1.2"/>',
  tool: '<path d="M4 20 14.5 9.500M14.5 9.500l-1-3.500L17 3l1 3 3 1-3 3.500z"/>',
  measure: '<path d="M3 4h18v3H3zM6 7v9M6 16l-2-2.500V7M12 7v6l-2-2V7M14 4v3M17 4v3"/>',
  bin: '<path d="M4 8h16l-1.5 12h-13zM8 8V4h8v4M9 13l2 2 4-4"/>',
  sound: '<path d="M4 9.500v5h3.500L12 18V6L7.5 9.500zM15.5 9a4 4 0 0 1 0 6M18 6.500a8 8 0 0 1 0 11"/>',
  mute: '<path d="M4 9.500v5h3.500L12 18V6L7.5 9.500zM16 9.500l5 5M21 9.500l-5 5"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.600l2.1 2.100M16.3 16.300l2.1 2.100M5.6 18.400l2.1-2.100M16.3 7.700l2.1-2.1"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>', check: '<path d="M5 12.500l4.5 4.500L19 7"/>', left: '<path d="M14.5 5 8 12l6.5 7"/>', right: '<path d="M9.5 5 16 12l-6.5 7"/>',
  down: '<path d="M5 9.500l7 6.500 7-6.500"/>',
  help: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9.500a2.5 2.5 0 1 1 3.5 2.300c-.7.3-1 .8-1 1.700M12 16.500v.1"/>', hammer: '<path d="M4 20l8-8M10 6l4-3 7 7-3 4zM10 6l8 8"/>', eye: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="2.7"/>',
  chuck: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="2.5"/><path d="M12 3v6.500M4.2 16.500l5.6-3.300M19.8 16.500l-5.6-3.3"/>', tail: '<path d="M3 12h7M10 8.500v7l-3-3.500zM10 9h8v6h-8zM12 15v5h7v-5M18 12h3"/>', flag: '<path d="M6 21V4h12l-2.5 4L18 12H6"/>',
};
export const icon = (name) => { const s = document.createElement('span'); s.className = 'ico'; s.innerHTML = svg(ICONS[name] ?? ''); return s; };
/** Button with optional icon. */
export const btn = (label, onclick, { ico, cls = '', title, ...rest } = {}) => h('button.btn', { type: 'button', class: cls, onclick, title, 'aria-label': title, ...rest }, ico && icon(ico), label && h('span', label));
/** **bold** and line breaks only; everything else stays text. */
export function rich(text) {
  return text.split(/(\*\*[^*]+\*\*)/).map((p) => (p.startsWith('**') ? h('strong', p.slice(2, -2)) : p));
}
export const seg = (options, value, onpick, cls = '') => h('div.seg', { role: 'group', class: cls }, options.map(([v, label, title]) => h('button', { type: 'button', 'aria-pressed': String(v === value), title, onclick: () => onpick(v) }, label)));
/** Keeps small bits of the page in step with the machine; only touches what changed. */
export class Live {
  list = [];
  add(fn) { this.list.push(fn); fn(); }
  watch(get, set) { let last; this.add(() => { const v = get(); if (v !== last) { last = v; set(v); } }); }
  text(sel, get, props) { const el = h(sel, props); this.watch(get, (v) => { el.textContent = v; }); return el; }
  cls(el, name, get) { this.watch(() => !!get(), (v) => el.classList.toggle(name, v)); return el; }
  /** Row of options that follows a value. */
  seg(options, get, pick, cls = '') {
    const el = seg(options, undefined, pick, cls);
    this.watch(get, (v) => [...el.children].forEach((b, i) => b.setAttribute('aria-pressed', String(options[i][0] === v)))); return el;
  }
  switch(label, get, set, title) {
    const el = h('button.switch', { type: 'button', role: 'switch', title, onclick: () => set(!get()) }, h('i'), h('span', label));
    this.watch(() => !!get(), (v) => el.setAttribute('aria-checked', String(v))); return el;
  }
  tick() { for (const f of this.list) f(); }
}

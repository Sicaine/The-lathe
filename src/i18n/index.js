/**
 * Languages. To add one: copy en.js to xx.js, translate it, do the same with
 * src/training/content/en.js and register both here.
 */
const LANGS = {
  de: { name: 'Deutsch', ui: () => import('./de.js'), book: () => import('../training/content/de.js') },
  en: { name: 'English', ui: () => import('./en.js'), book: () => import('../training/content/en.js') },
};
const FALLBACK = 'en';

let current = FALLBACK, ui = {}, base = {}, book = {}, baseBook = {};
export const languages = () => Object.entries(LANGS).map(([id, l]) => ({ id, name: l.name }));
export const lang = () => current;

export function detect() {
  const wish = [new URLSearchParams(location.search).get('lang'), localStorage.getItem('lathe.lang'), ...(navigator.languages ?? [])];
  return wish.map((l) => l?.slice(0, 2).toLowerCase()).find((l) => LANGS[l]) ?? FALLBACK;
}
export async function setLanguage(id) {
  const load = async (l) => [(await LANGS[l].ui()).default, (await LANGS[l].book()).default];
  [base, baseBook] = await load(FALLBACK);
  [ui, book] = id === FALLBACK ? [base, baseBook] : await load(id);
  current = id;
  localStorage.setItem('lathe.lang', id);
  document.documentElement.lang = id;
}
/** Text for a key; {name} is replaced from vars. */
export function t(key, vars) {
  let s = ui[key] ?? base[key] ?? key;
  if (vars) s = s.replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? '');
  return s;
}
export const has = (key) => key in ui || key in base;
export const chapter = (id) => book[id] ?? baseBook[id];
/** Number in the notation of the language. */
export const num = (v, digits = 2) => (Number.isFinite(v) ? v.toLocaleString(current, { minimumFractionDigits: digits, maximumFractionDigits: digits }) : '–');
/** 'T1, T2 or T3' in the language. */
export const either = (list) => new Intl.ListFormat(current, { type: 'disjunction' }).format(list);

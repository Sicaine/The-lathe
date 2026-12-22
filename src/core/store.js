/** Tiny key/value store on IndexedDB for the unfinished workpieces. */
const open = () => new Promise((ok, no) => { const r = indexedDB.open('lathe', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
let db;
async function tx(mode, fn) {
  db ??= open(); const s = (await db).transaction('kv', mode).objectStore('kv'), q = fn(s);
  return new Promise((ok, no) => { q.onsuccess = () => ok(q.result); q.onerror = () => no(q.error); });
}
export const load = (k) => tx('readonly', (s) => s.get(k)).catch(() => null);
export const save = (k, v) => tx('readwrite', (s) => s.put(v, k)).catch(() => null);

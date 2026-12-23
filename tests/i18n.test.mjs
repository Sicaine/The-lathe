import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import test from 'node:test';
import { MATERIALS } from '../src/sim/materials.js';
import { GRADES, TOOL_TYPES } from '../src/sim/tools.js';
import { COURSE } from '../src/training/course.js';

const dir = (p) => new URL(`../src/${p}`, import.meta.url);
const langs = readdirSync(dir('i18n/')).filter((f) => f !== 'index.js').map((f) => f.slice(0, -3));
const ui = {}, book = {};
for (const l of langs) { ui[l] = (await import(dir(`i18n/${l}.js`))).default; book[l] = (await import(dir(`training/content/${l}.js`))).default; }
const vars = (s) => (s.match(/\{\w+\}/g) ?? []).sort().join();

for (const l of langs) test(`${l}: same labels and placeholders as English`, () => {
  assert.deepEqual(Object.keys(ui[l]).sort(), Object.keys(ui.en).sort());
  for (const k in ui.en) assert.equal(vars(ui[l][k]), vars(ui.en[k]), k);
});

for (const l of langs) test(`${l}: handbook is complete`, () => {
  for (const c of COURSE) {
    const x = book[l][c.id], en = book.en[c.id]; assert.ok(x?.title, c.id);
    if (c.pages) assert.equal(x.pages.length, c.pages, c.id); else assert.ok(x.goal && x.p, c.id);
    const quiz = (b) => (b.pages ? b.pages.flatMap((p) => p.quiz ?? []) : b.quiz ?? []).map((q) => [q.a.length, q.ok]);
    assert.deepEqual(quiz(x), quiz(en), c.id);
  }
});

test('every label used in the code exists', () => {
  const files = ['app.js', 'main.js', ...readdirSync(dir('ui/')).map((f) => `ui/${f}`), 'world/dro.js'];
  const used = new Set(files.flatMap((f) => [...readFileSync(dir(f), 'utf8').matchAll(/\b(?:t|note)\('([\w.]+)'/g)].map((m) => m[1])));
  for (const id of Object.keys(MATERIALS)) used.add(`mat.${id}`);
  for (const [id, d] of Object.entries(TOOL_TYPES)) { used.add(`${d.kind === 'tail' ? 'tail' : 'tool'}.${id}`); used.add(`${d.kind === 'tail' ? 'tail' : 'tool'}.${id}.t`); }
  for (const id of Object.keys(GRADES)) { used.add(`grade.${id}`); used.add(`grade.${id}.name`); }
  const lathe = readFileSync(dir('sim/lathe.js'), 'utf8');
  for (const m of lathe.matchAll(/crash\('(\w+)'\)/g)) for (const s of ['', '.what', '.real', '.avoid']) used.add(`acc.${m[1]}${s}`);
  for (const m of lathe.matchAll(/violate\('(\w+)'\)/g)) used.add(`viol.${m[1]}`);
  for (const m of lathe.matchAll(/emit\('blocked', \{ id: '(\w+)'/g)) used.add(`block.${m[1]}`);
  for (const m of readFileSync(dir('training/coach.js'), 'utf8').matchAll(/^ {2}\['(\w+)'/gm)) { used.add(`coach.${m[1]}`); used.add(`coach.${m[1]}.t`); }
  assert.deepEqual([...used].filter((k) => !(k in ui.en)), []);
});

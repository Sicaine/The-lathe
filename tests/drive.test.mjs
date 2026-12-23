import assert from 'node:assert/strict';
import test from 'node:test';
import { SPECS, rowFeed, spec } from '../src/machines/specs.js';
import { layout, mountable, rowPitch } from '../src/sim/drive.js';
import { Lathe } from '../src/sim/lathe.js';

const run = (m, s) => { for (let t = 0; t < s; t += 1 / 60) m.advance(1 / 60); };
const row = (id, p, inch = false) => spec(id).drive.rows.find((r) => r.p === p && r.inch === inch);
function lathe(id) { const m = new Lathe(spec(id)), said = []; m.on('blocked', (e) => said.push(e.id)); m.on('violation', (e) => said.push(e.id)); m.setMain(true); m.setGuard(true); return { m, last: () => said.at(-1) }; }

test('every row of the charts can be mounted and gives its pitch', () => {
  for (const s of SPECS.filter((q) => q.drive)) for (const r of s.drive.rows) {
    const at = `${s.id} ${r.p}${r.inch ? ' TPI' : ' mm'}`;
    assert.ok(mountable(s.drive, r.t), at);
    assert.ok(Math.abs(rowFeed(s, r).pitch / rowPitch(r) - 1) < 1e-3, `${at}: ${rowFeed(s, r).pitch}`);
  }
});

test('wheels in mesh touch at their pitch circles, others keep apart', () => {
  const D = spec('praktikant-gsd').drive, [a, b, c] = layout(D, D.std);
  for (const [p, q] of [[a, b], [b, c]]) assert.ok(Math.abs(Math.hypot(p.u - q.u, p.v - q.v) - ((p.z + q.z) * D.module) / 2) < 1e-6);
  assert.equal(mountable(D, [21, 21, 24, 28]), false); // only one of each
  assert.equal(mountable(D, [21, 24, 24, 28]), false); // too short to reach
});

test('machines without wheels to change have no cover', () => {
  const { m } = lathe('commodor-180-gsd'); assert.equal(m.drive, null); assert.equal(m.setCover(true), false);
});

test('change gears only with the spindle stopped, cover open and power off', () => {
  const { m, last } = lathe('praktikant-gsd'), t = row('praktikant-gsd', 16, true).t;
  m.setLever(1); run(m, 2); assert.equal(m.setCover(true), false); assert.equal(last(), 'coverRunning'); run(m, 8);
  assert.equal(m.setTrain(t), false); assert.equal(last(), 'coverShut');
  m.setCover(true); assert.equal(m.setTrain(t), false); assert.equal(last(), 'powerOn');
  assert.equal(m.setLever(1), false); assert.equal(last(), 'coverOpen');
  m.setMain(false); assert.equal(m.setTrain(t), false); assert.equal(last(), 'quadClamped');
  m.setQuadrant(false); assert.equal(m.gear.pitch, 0); assert.ok(m.setTrain(t));
  m.setQuadrant(true); m.setCover(false); m.setMain(true); m.setLever(1); run(m, 2);
  assert.equal(m.setHalfNut(true), false); assert.equal(last(), 'playLoose');
  m.setLever(0); run(m, 8); m.setCover(true); m.setMain(false); m.setQuadrant(false); m.setPlay(0);
  m.setQuadrant(true); m.setCover(false); m.setMain(true); assert.equal(m.setHalfNut(true), false); assert.equal(last(), 'playTight');
  m.setCover(true); m.setMain(false); m.setQuadrant(false); m.setPlay(0.05); m.setCover(false); m.setMain(true);
  assert.equal(m.setHalfNut(true), false); assert.equal(last(), 'quadLoose');
  m.setCover(true); m.setMain(false); m.setQuadrant(true); m.setCover(false); m.setMain(true); assert.ok(m.setHalfNut(true));
});

test('the belt of the Compact 5 is slackened, moved and tightened', () => {
  const { m, last } = lathe('compact-5'), was = m.setRpm;
  assert.equal(m.select('belt', 4), false); assert.equal(last(), 'coverShut');
  m.setCover(true); m.setMain(false); assert.equal(m.select('belt', 4), false); assert.equal(last(), 'beltTight');
  m.setBeltTight(false); assert.ok(m.select('belt', 4)); m.setCover(false); m.setMain(true);
  assert.equal(m.setLever(1), false); assert.equal(last(), 'beltSlack');
  m.setCover(true); m.setMain(false); m.setBeltTight(true); m.setCover(false); m.setMain(true);
  assert.ok(m.setLever(1)); assert.equal(m.setRpm, 1500); assert.notEqual(was, 1500);
});

test('change gears turn the feed round on the Emcomat only', () => {
  for (const s of SPECS.filter((q) => q.drive)) {
    const { m } = lathe(s.id), dir = m.feedDir, r = s.drive.rows.find((q) => q.inch); m.fitDrive({ train: r.t });
    assert.equal(m.feedDir, s.id === 'emcomat-17d' ? -dir : dir, s.id);
    m.fitDrive({ train: s.drive.std }); assert.equal(m.feedDir, dir, s.id);
  }
});

test('one turn of the spindle moves the carriage one pitch', () => {
  const { m } = lathe('praktikant-gsd'), r = row('praktikant-gsd', 16, true); m.fitDrive({ train: r.t });
  for (const [k, v] of Object.entries({ cd: 0, eh: 1, km: 0 })) m.select(k, v); // C F K as on the plate
  m.car = 300; m.setHalfNut(true); m.setLever(1); run(m, 3); const a = m.car, n = m.revs; run(m, 3);
  assert.ok(Math.abs(Math.abs((m.car - a) / (m.revs - n)) - 25.4 / 16) < 1e-6);
});

test('a saved gear train comes back, nonsense does not', () => {
  const t = row('compact-5', 1.5).t, { m } = lathe('compact-5'); m.restoreDrive({ t, clamped: true, play: 0.05, tight: true, open: true });
  assert.deepEqual(m.drive.t, t); assert.equal(m.drive.open, false);
  m.restoreDrive({ t: [1, 2, 3, 4] }); assert.deepEqual(m.drive.t, t);
});

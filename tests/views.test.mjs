/** Every part of the machine tour has to end up in the free part of the picture. */
import assert from 'node:assert/strict';
import test from 'node:test';
import { Node } from '../src/gfx/renderer.js';
import en from '../src/i18n/en.js';
import { SPECS, buildMachine } from '../src/machines/index.js';
import { controlsOf, nameOf, tourOf } from '../src/machines/tour.js';
import { Lathe } from '../src/sim/lathe.js';
import { Workpiece } from '../src/sim/workpiece.js';
import { closest, freeSpot, isFree } from '../src/ui/free.js';
import { OrbitCamera } from '../src/world/camera.js';
import { centre } from '../src/world/picker.js';
import { homeOf, stationView } from '../src/world/views.js';

/** Builds the skeleton of a machine without drawing anything. */
const atlas = new Proxy({}, { get: () => () => ({ aspect: 1 }) });
const kit = { r: { mesh: () => null, freeMesh() {} }, atlas, node: (name) => new Node(name), text() {} };
const PANELS = [[12, 12, 218, 300], [228, 12, 464, 64], [472, 12, 708, 64]];

for (const spec of SPECS) for (const bar of [false, true]) test(`${spec.id}: tour ${bar ? 'with' : 'without'} a bar`, () => {
  const L = new Lathe(spec), m = buildMachine(spec.id, kit);
  if (bar) L.mount(new Workpiece({ material: 's235', shape: 'round', d: 30, l: 100, seed: 0.4 }), 60);
  m.sync(L, 1, [0, 0]); m.root.update(null);
  const ids = tourOf(spec, m.controls); assert.ok(ids.length > 12);
  for (const id of ids) {
    assert.ok(en[`ctl.${id}`] && en[`ctl.${id}.t`], id);
    const list = controlsOf(id, spec, m.controls);
    for (const [w, h] of [[1084, 700], [1564, 860], [390, 420]]) {
      const cam = new OrbitCamera(), blocks = w > 500 ? PANELS : []; cam.look(...stationView(homeOf(list[0].id), L), true);
      const b = closest(cam, list, w, h, blocks); assert.ok(b, id);
      if (b.off) cam.bring(centre(b.c), b.to, w / h);
      const q = cam.spot(centre(b.c), w / h), p = [q[0] * w, q[1] * h];
      assert.ok(isFree(p, w, h, blocks, [80, 40, 64]), `${id} at ${p.map(Math.round)} of ${w} x ${h}`);
    }
  }
});

test('a machine without half nut and gear levers lists what it has', () => {
  const spec = SPECS.find((s) => s.fixedNut), ids = tourOf(spec, buildMachine(spec.id, kit).controls);
  for (const id of ['belt', 'gears', 'coupling']) assert.ok(ids.includes(id), id);
  for (const id of ['halfNut', 'feed', 'speed', 'feedgear']) assert.ok(!ids.includes(id), id);
  assert.equal(nameOf('halfNut', spec), 'coupling');
});

test('zoom keeps the point under the mouse', () => {
  const cam = new OrbitCamera(); cam.look([-150, 1190, 1500], [-150, 970, 100], true);
  const p = [-300, 1050, 100], a = cam.spot(p, 1.5); cam.zoom(0.5, a, 1.5); const b = cam.spot(p, 1.5);
  assert.ok(Math.abs(a[0] - b[0]) < 0.02 && Math.abs(a[1] - b[1]) < 0.02, `${a} ${b}`);
  assert.ok(b[2] < a[2] * 0.6);
});

test('free spot moves off a panel', () => {
  const p = freeSpot([100, 100], 1084, 700, PANELS); assert.ok(isFree(p, 1084, 700, PANELS));
  assert.deepEqual(freeSpot([600, 400], 1084, 700, PANELS), [600, 400]);
});

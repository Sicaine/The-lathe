/**
 * What the handbook shows on a machine. Everything follows from the machine
 * data and the controls of its model, so a new machine needs no entry here.
 */
const has = (controls, id) => controls.some((c) => c.id === id);
const knobs = (spec, controls, group) => controls.filter((c) => spec.selectors.some((q) => q.group === group && q.id === c.id));

/** Names of the parts in the order of the tour, see `ctl.<name>` in the languages. */
export function tourOf(spec, controls) {
  const drive = !spec.drive ? [] : spec.drive.beltSel ? ['belt', 'gears'] : ['cover'];
  return [
    'lever', 'estop', 'guard', 'chuck', knobs(spec, controls, 'speed').length && 'speed', knobs(spec, controls, 'feed').length && 'feedgear', ...drive,
    'toolpost', 'z', 'x', 'comp', spec.fixedNut ? 'coupling' : 'feed', !spec.fixedNut && 'halfNut', 'tailMove', 'quill', 'tailLock',
  ].filter((id) => id && controlsOf(id, spec, controls).length);
}

/** Controls of the model that a name stands for, for example both emergency stops. */
export function controlsOf(id, spec, controls) {
  const only = (...ids) => controls.filter((c) => ids.includes(c.id));
  switch (id) {
    case 'estop': return only('estop', 'estop2');
    case 'speed': case 'feedgear': { const k = knobs(spec, controls, id === 'speed' ? 'speed' : 'feed'); return k.length ? k : only('cover'); }
    case 'belt': case 'gears': return only('cover');
    case 'coupling': return only('feed');
    case 'halfNut': return only(spec.fixedNut ? 'feed' : 'halfNut');
    default: return has(controls, id) ? only(id) : only(spec.selectors.some((q) => q.id === id) ? 'cover' : '');
  }
}

/** Name of a control on this machine: one coupling can stand for feed and thread. */
export function nameOf(id, spec) {
  if (id === 'estop2') return 'estop';
  if (id === spec.drive?.beltSel) return 'belt';
  if (spec.fixedNut && (id === 'feed' || id === 'halfNut')) return 'coupling';
  const s = spec.selectors.find((q) => q.id === id); return s ? (s.group === 'speed' ? 'speed' : 'feedgear') : id;
}

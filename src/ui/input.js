import { dialStep } from '../machines/specs.js';
import { t } from '../i18n/index.js';
import { nameOf } from '../machines/tour.js';
import { pick, toScreen } from '../world/picker.js';
import { M4 } from '../core/math.js';

const TAU = Math.PI * 2, SHEET = { cover: 'drive', chuck: 'chuck', toolpost: 'tools', compAngle: 'swivel', tailTool: 'tail', rack: 'rack', bar: 'rack', cabinet: 'tools', bench: 'measure', bin: 'bin' };

/** Mouse, touch and keyboard on the 3D view. */
export function bindInput(app, ui, cv) {
  const at = (e) => { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top, r.width, r.height]; };
  const free = () => app.settings.freeMove, FREE = new Set(['carMove', 'toolpost', 'compAngle']);
  const find = (e) => (app.playing ? pick(app.r.ray(...at(e)), free() ? app.allControls : app.allControls.filter((c) => c.id !== 'carMove')) : null);
  /** Where the mouse points at the height of the spindle, [along, across]. */
  const ground = (e) => { const r = app.r.ray(...at(e)), k = (L().spec.axisHeight - r.o[1]) / r.d[1]; return r.d[1] < -0.05 && k > 0 ? [r.o[0] + r.d[0] * k, r.o[2] + r.d[2] * k] : null; };
  /** Free moving: the slide follows the mouse along the bed or across it. */
  function push(e) {
    const f = drag.free, g = ground(e), m = L(); if (!g || drag.moved < 5 || f.off) return;
    const d = [g[0] - f.at[0], g[1] - f.at[1]];
    if (!f.axis) { if (!m.canSlide) { f.off = true; m.emit('blocked', { id: 'slideStill' }); return; } f.axis = Math.abs(d[0]) >= Math.abs(d[1]) ? 'z' : 'x'; }
    m.slide(f.axis, f.axis === 'z' ? f.car + d[0] - m.car : f.cross + d[1] - m.cross); app.wake();
  }
  const pointers = new Map(); let drag = null, hover = null, pinch = 0;
  const L = () => app.lathe;

  function press(id, back) {
    const m = L(), s = m.spec.selectors.find((q) => q.id === id);
    if (s) { const n = s.positions.length; m.select(id, (m.sel[id] + (back ? n - 1 : 1)) % n); return true; }
    switch (id) {
      case 'main': m.setMain(!m.main); return true;
      case 'estop': case 'estop2': m.estop ? m.releaseEstop() : m.pressEstop(); return true;
      case 'lever': m.setLever(m.lever ? 0 : back ? -1 : 1); return true;
      case 'feed': m.setFeed(m.feedAxis ? null : back ? 'x' : 'z'); return true;
      case 'feedDir': m.setFeedDir(-m.feedDir); return true;
      case 'halfNut': m.setHalfNut(!m.halfNut); return true;
      case 'coolant': m.setCoolant(!m.coolant); return true;
      case 'guard': m.setGuard(!m.guard); return true;
      case 'cover': if (ui.name !== 'drive') return false; m.setCover(!m.drive.open); return true;
      case 'tailLock': m.lockTail(!m.tail.locked); return true;
      default: return false;
    }
  }
  const angle = (e, c) => { const p = toScreen(app.r.vp, M4.point(c.node.world, [0, 0, 0]), cv.clientWidth, cv.clientHeight), [x, y] = at(e); return p ? Math.atan2(y - p[1], x - p[0]) : 0; };

  cv.addEventListener('pointerdown', (e) => {
    cv.setPointerCapture(e.pointerId); pointers.set(e.pointerId, [e.clientX, e.clientY]); cv.focus?.(); if (!app.playing) return;
    if (pointers.size === 2) { drag = { cam: true }; pinch = span(); return; }
    const c = e.button === 0 || e.button === 2 ? find(e) : null;
    drag = { c, x: e.clientX, y: e.clientY, moved: 0, button: e.button, shift: e.shiftKey, a: c?.kind === 'wheel' ? angle(e, c) : 0, cam: !c || !['wheel', 'slide', 'pot'].includes(c.kind) };
    if (free() && FREE.has(c?.id) && e.button === 0) { const g = ground(e); if (g) drag.free = { at: g, car: L().car, cross: L().cross }; }
  });
  /** Zoom towards a point on the page. */
  const zoom = (f, [px, py]) => { const r = cv.getBoundingClientRect(); app.cam.zoom(f, [(px - r.left) / r.width, (py - r.top) / r.height], r.width / r.height); };
  const middle = () => { const [a, b] = [...pointers.values()]; return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; };
  const span = () => { const [a, b] = [...pointers.values()]; return Math.hypot(a[0] - b[0], a[1] - b[1]); };
  cv.addEventListener('pointermove', (e) => {
    const p = pointers.get(e.pointerId);
    if (!p) { if (app.playing && e.pointerType === 'mouse') show(find(e), e); return; }
    const dx = e.clientX - p[0], dy = e.clientY - p[1]; pointers.set(e.pointerId, [e.clientX, e.clientY]); if (!drag) return;
    if (pointers.size === 2) { const s = span(); zoom(pinch / Math.max(20, s), middle()); pinch = s; app.cam.pan(dx * 0.5, dy * 0.5); app.wake(); return; }
    drag.moved += Math.hypot(dx, dy); const c = drag.c;
    if (c?.kind === 'wheel') { const a = angle(e, c); let d = a - drag.a; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; drag.a = a; L().jog(c.axis, (c.axis === 'x' ? -1 : 1) * (d / TAU) * L().spec.dial[c.axis] * (e.shiftKey ? 0.1 : 1)); return; }
    if (drag.free) { push(e); return; }
    if (c?.id === 'carMove') return;
    if (c?.kind === 'slide') { if (Math.abs(dx)) L().moveTail(L().tail.z + dx * app.cam.dist * 0.0009); app.wake(); return; }
    if (c?.kind === 'pot') { L().setPot(L().pot + (dx - dy) * 0.004); return; }
    if (drag.moved > 5) { if (drag.button === 2 || drag.button === 1 || e.ctrlKey) app.cam.pan(dx, dy); else app.cam.orbit(dx, dy); app.wake(); }
  });
  const up = (e) => {
    pointers.delete(e.pointerId); const d = drag; if (pointers.size) return; drag = null; if (!d || d.moved > 6 || !d.c || e.type === 'pointercancel') return;
    const id = d.c.id, back = d.button === 2 || d.shift; if (press(id, back)) return;
    if (d.c.kind === 'bar') { ui.visit('rack'); return; }
    if (['rack', 'cabinet', 'bench', 'bin'].includes(id)) ui.visit(id); else if (SHEET[id]) ui.open(SHEET[id]);
  };
  cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up); cv.addEventListener('contextmenu', (e) => e.preventDefault());
  cv.addEventListener('pointerleave', () => show(null));
  cv.addEventListener('wheel', (e) => {
    e.preventDefault(); if (!app.playing) return; const c = find(e), s = Math.sign(e.deltaY), m = L();
    if (c?.kind === 'wheel' && !e.ctrlKey) { const div = dialStep(m.spec, c.axis); m.jog(c.axis, (c.axis === 'x' ? 1 : -1) * s * div * (e.shiftKey ? 10 : 1)); } else if (c?.kind === 'pot') m.setPot(m.pot - s * 0.02); else if (c?.kind === 'selector') { const q = m.spec.selectors.find((k) => k.id === c.id); if (q) m.select(c.id, m.sel[c.id] - s); } else zoom(Math.exp(e.deltaY * 0.0011), [e.clientX, e.clientY]);
    app.wake();
  }, { passive: false });

  /** Name and state of the control under the mouse. */
  function show(c, e) {
    if (!ui.tip) return; // the start page has no panels yet
    const id = c?.id; cv.style.cursor = c ? (c.kind === 'wheel' || (free() && FREE.has(id)) ? 'grab' : 'pointer') : ''; if (id !== hover) { hover = id; ui.tip.hidden = !c; if (c) { const s = L().spec.selectors.find((q) => q.id === id), name = t(`ctl.${nameOf(id, L().spec)}`); ui.tip.replaceChildren(h2(name), document.createTextNode(s ? ` ${s.positions[L().sel[id]]} · ${t('tip.selector')}` : c.kind === 'wheel' ? ` ${t('tip.wheel')}` : free() && FREE.has(id) ? ` ${t('tip.free')}` : '')); } }
    if (c && e) { const [x, y] = at(e); ui.tip.style.transform = `translate(${Math.round(x + 14)}px,${Math.round(y + 16)}px)`; }
  }
  const h2 = (s) => { const b = document.createElement('b'); b.textContent = s; return b; };

  const HOLD = new Set(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', '+', '-', 'w', 'a', 's', 'd', 'Shift']);
  addEventListener('keydown', (e) => {
    if (!app.playing || document.querySelector('dialog[open]')) return; const tag = e.target.tagName; if (['INPUT', 'SELECT', 'TEXTAREA'].includes(tag) && e.key !== 'Escape') return; if (e.ctrlKey || e.metaKey || e.altKey) return;
    const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    if (e.code === 'Space') { e.preventDefault(); L().setLever(0); L().setFeed(null); if (L().halfNut) L().setHalfNut(false); return; }
    if (HOLD.has(k)) { if (k !== 'Shift') e.preventDefault(); app.keys.add(k); if (e.shiftKey) app.keys.add('Shift'); return; }
    if (k === 'f') L().setFeed(L().feedAxis ? null : 'z'); else if (k === 'Escape') ui.close(); else if (k >= '1' && k <= '8') ui.visit(['machine', 'work', 'head', 'tail', 'rack', 'cabinet', 'bench', 'bin'][k - 1]);
  });
  addEventListener('keyup', (e) => { const k = e.key.length === 1 ? e.key.toLowerCase() : e.key; app.keys.delete(k); if (k === 'Shift') app.keys.delete('Shift'); });
  addEventListener('blur', () => app.keys.clear());
}

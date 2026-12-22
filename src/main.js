import { App } from './app.js';
import { detect, setLanguage, t } from './i18n/index.js';
import { SPECS } from './machines/index.js';
import { h } from './ui/dom.js';
import { startPage } from './ui/start.js';
import { UI } from './ui/ui.js';
import { bindInput } from './ui/input.js';

const root = document.getElementById('app');

async function boot() {
  await setLanguage(detect()); document.title = t('title');
  const fonts = [600, 700].map((w) => document.fonts.load(`${w} 20px Barlow`)); await Promise.all(fonts); // lettering on the machines
  const canvas = h('canvas#scene', { 'aria-label': t('scene') });
  let app;
  try { app = new App(canvas); } catch (e) { console.error(e); root.replaceChildren(h('p.fatal', t('fatal.webgl'))); return; }
  const wished = new URLSearchParams(location.search).get('machine') ?? localStorage.getItem('lathe.machine');
  app.setMachine(SPECS.some((s) => s.id === wished) ? wished : SPECS[0].id);
  const ui = new UI(app, root, showStart); bindInput(app, ui, canvas);

  function showStart() {
    app.playing = false; app.keys.clear(); root.className = 'intro';
    const rebuild = () => { const p = startPage(app, { onGo: go, onLang: async (l) => { await setLanguage(l); document.title = t('title'); rebuild(); }, busy: (id) => { app.setMachine(id); localStorage.setItem('lathe.machine', id); app.goto('machine'); rebuild(); } }); root.replaceChildren(p, h('main.view', canvas)); };
    rebuild(); app.goto('machine', true); app.cam.goalShift[0] = 0;
  }
  async function go() {
    app.sound.unlock(); app.sound.mute(app.settings.muted); if (!app.restored) { app.restored = true; await app.restore(); }
    app.playing = true; ui.build(); app.goto('machine');
    if (!app.trainer.read.size) app.trainer.open(app.trainer.current, 0);
  }

  let last = performance.now(), slow = 0;
  const loop = (now) => {
    const dt = Math.min(0.1, (now - last) / 1000); last = now;
    if (!app.playing) { app.cam.goal.yaw = 0.28 + Math.sin(now / 9000) * 0.5; app.cam.k = 1.5; }
    app.frame(dt);
    if (app.playing) { ui.frame(now); slow += dt; if (slow > 0.2) { app.coach.poll(slow); app.trainer.poll(); slow = 0; } }
    if (!app.manual) requestAnimationFrame(loop);
  };
  showStart(); app.start = () => { app.manual = false; last = performance.now(); requestAnimationFrame(loop); }; app.start();
  document.addEventListener('visibilitychange', () => { if (document.hidden) { app.keys.clear(); if (app.playing) app.saveNow(); } });
  window.lathe = { app, ui }; // handy in the console and for the browser test
}
boot().catch((e) => { console.error(e); root.replaceChildren(h('p.fatal', String(e.message ?? e))); });

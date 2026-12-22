/** Picture on the digital readout of the machine. */
export class DroScreen {
  constructor(renderer) { this.r = renderer; this.cv = document.createElement('canvas'); this.cv.width = 512; this.cv.height = 352; this.g = this.cv.getContext('2d'); this.last = ''; this.tex = null; }
  draw(m, t, num) {
    const v = m.droValue(), on = m.main, key = on ? [v.x.toFixed(3), v.z.toFixed(2), Math.round(m.rpm / 5), m.tool?.id, m.feedAxis, m.halfNut, m.gear.long].join() : 'off';
    if (key === this.last && this.tex) return false; this.last = key;
    const g = this.g, W = 512, H = 352;
    g.fillStyle = on ? '#e9eef2' : '#14181c'; g.fillRect(0, 0, W, H);
    if (on) {
      g.fillStyle = '#24415c'; g.fillRect(0, 0, W, 44); g.fillStyle = '#fff'; g.font = '600 25px Barlow'; g.textAlign = 'left'; g.fillText(`${m.tool ? m.tool.id : 'T–'}`, 14, 31); g.textAlign = 'right'; g.fillText(`n ${Math.round(Math.abs(m.rpm))} ${t('u.rpm')}`, W - 14, 31);
      const row = (y, a, val) => { g.fillStyle = '#fff'; g.fillRect(10, y, W - 20, 96); g.fillStyle = '#24415c'; g.font = '700 54px Barlow'; g.textAlign = 'left'; g.fillText(a, 24, y + 68); g.fillStyle = '#0d1114'; g.font = '700 72px Barlow'; g.textAlign = 'right'; g.fillText(val, W - 26, y + 73); };
      row(58, 'X ⌀', num(Math.round(v.x * 200) / 200 + 0, 3)); row(164, 'Z', num(Math.round(v.z * 100) / 100 + 0, 2));
      g.fillStyle = '#24415c'; g.font = '600 30px Barlow'; g.textAlign = 'left'; g.fillText(m.halfNut ? `P ${num(m.gear.pitch, 2)} mm` : `f ${num(m.feedAxis === 'x' ? m.gear.cross : m.gear.long, 3)} mm`, 16, 316);
      g.textAlign = 'right'; g.fillStyle = m.feedAxis || m.halfNut ? '#0a7a3b' : '#7c8a94'; g.fillText(m.halfNut ? '⇆ P' : m.feedAxis ? `⇆ ${m.feedAxis.toUpperCase()}` : '⇆ –', W - 16, 316);
    }
    this.tex = this.r.canvasTexture(this.cv, this.tex); return true;
  }
}

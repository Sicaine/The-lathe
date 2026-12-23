/** Shelf-packed canvas atlas for scales, plates and lettering. */
export class Atlas {
  constructor(width = 2048, height = 4608) {
    this.width = width; this.height = height;
    this.canvas = document.createElement('canvas'); this.canvas.width = width; this.canvas.height = height;
    this.ctx = this.canvas.getContext('2d');
    this.y = 4; this.shelves = []; this.map = new Map(); this.fresh = true;
  }
  add(key, w, h, draw) {
    if (this.map.has(key)) return this.map.get(key);
    let shelf = this.shelves.find((q) => h <= q.h && h > q.h * 0.6 && q.x + w + 4 <= this.width);
    if (!shelf) {
      shelf = { x: 4, y: this.y, h }; this.shelves.push(shelf); this.y += h + 8;
      if (this.y > this.height) throw new Error('atlas full');
    }
    const c = this.ctx;
    c.save(); c.translate(shelf.x, shelf.y); c.beginPath(); c.rect(0, 0, w, h); c.clip(); draw(c, w, h); c.restore();
    const W = this.width, H = this.height, r = [(shelf.x + 0.5) / W, (shelf.y + 0.5) / H, (shelf.x + w - 0.5) / W, (shelf.y + h - 0.5) / H];
    shelf.x += w + 8; this.map.set(key, r); this.fresh = true;
    return r;
  }
  text(str, { px = 40, color = '#111', weight = 600, font = 'Barlow', bg, pad = 6, w, spacing = 0, align = 'center' } = {}) {
    const f = `${weight} ${px}px "${font}", "Bahnschrift", "DIN Alternate", sans-serif`, c = this.ctx;
    c.font = f; c.letterSpacing = `${spacing}px`;
    const lines = str.split('\n'), W = Math.ceil(w ?? Math.max(...lines.map((l) => c.measureText(l).width)) + pad * 2), H = Math.ceil(px * 1.15 * lines.length + pad);
    const r = this.add(`t|${str}|${px}|${color}|${weight}|${bg}|${W}`, W, H, (g) => {
      if (bg) { g.fillStyle = bg; g.fillRect(0, 0, W, H); }
      g.font = f; g.letterSpacing = `${spacing}px`; g.fillStyle = color; g.textAlign = align; g.textBaseline = 'middle';
      lines.forEach((l, i) => g.fillText(l, align === 'center' ? W / 2 : pad, pad / 2 + px * 1.15 * (i + 0.53)));
    });
    r.aspect = W / H;
    return r;
  }
  /** Graduated ring: `div` lines, a number every `major` lines. */
  scale(div, major, step, { bg = '#d9dadb', fg = '#16181a', digits = 0, px = 2048 - 16 } = {}) {
    return this.add(`s|${div}|${major}|${step}|${bg}`, px, 56, (g, W, H) => {
      g.fillStyle = bg; g.fillRect(0, 0, W, H); g.fillStyle = fg; g.font = '600 24px "Barlow", sans-serif'; g.textAlign = 'center';
      for (let i = 0; i <= div; i++) {
        const x = (i / div) * W, big = i % major === 0, mid = i % (major / 2) === 0;
        g.fillRect(x - 1.1, H - (big ? 28 : mid ? 21 : 14), 2.2, 28);
        if (big && i < div) g.fillText((i * step).toFixed(digits).replace('.', ','), x + (i ? 0 : 14), 24);
      }
    });
  }
  /** Round knob face with positions around the rim. */
  disc(positions, span = 300, dark = true) {
    return this.add(`d|${positions}|${span}|${dark}`, 160, 160, (g, W) => {
      g.translate(W / 2, W / 2); g.fillStyle = dark ? '#d3d5d6' : '#f0f0ee'; g.beginPath(); g.arc(0, 0, W / 2 - 1, 0, 7); g.fill();
      g.fillStyle = '#15171a'; g.font = '700 30px "Barlow", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      positions.forEach((p, i) => { g.save(); g.rotate(((i * span) / positions.length) * (Math.PI / 180)); g.fillText(p, 0, -W / 2 + 19); g.restore(); });
    });
  }
}

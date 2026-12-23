// Screen-space name labels (plain DOM, so text stays crisp and clickable).
//
// Callers set each label's x, y, alpha and offset every frame; `flush()` then resolves
// overlaps by priority and writes only what changed to the DOM.

export class Labels {
  constructor(container) {
    this.container = container;
    this.items = [];
    this.enabled = true;
    this._placed = [];
  }

  /**
   * @param {object} o { text, kind, priority (lower wins), onClick }
   * `kind` becomes a CSS class: planet, moon, dwarf, asteroid, comet, sun, star, galaxy, cluster, constellation.
   */
  add(o) {
    const el = document.createElement("div");
    el.className = `label label-${o.kind}`;
    el.textContent = o.text;
    if (o.onClick) {
      el.classList.add("clickable");
      el.addEventListener("click", (e) => { e.stopPropagation(); o.onClick(); });
    }
    el.style.opacity = "0";
    el.style.display = "none";
    this.container.appendChild(el);
    const item = {
      el, text: o.text, kind: o.kind, priority: o.priority ?? 5, x: 0, y: 0, alpha: 0, offset: 0, centered: !!o.centered,
      w: 0, h: 0, shown: false, lastX: -1e9, lastY: -1e9, lastA: -1, wasVisible: false,
    };
    this.items.push(item);
    return item;
  }

  setText(item, text) {
    if (item.text === text) return;
    item.text = text;
    item.el.textContent = text;
    item.w = 0;
  }

  /** Resolve overlaps and update the DOM. Call once per frame after positions are set. */
  flush(width, height) {
    const live = [];
    for (const it of this.items) {
      const on = this.enabled && it.alpha > 0.02 && it.x > -60 && it.x < width + 60 && it.y > -30 && it.y < height + 30;
      if (!on) { this._hide(it); continue; }
      live.push(it);
    }
    // more important first; labels already on screen get a small edge so they don't flicker
    live.sort((a, b) => a.priority - (a.wasVisible ? 0.4 : 0) - (b.priority - (b.wasVisible ? 0.4 : 0)));
    const placed = this._placed;
    placed.length = 0;
    for (const it of live) {
      if (!it.w) {
        it.el.style.display = "block";
        it.w = it.el.offsetWidth; it.h = it.el.offsetHeight;
      }
      const off = Math.min(it.offset, 90) * 0.72 + 7;
      const lx = it.centered ? it.x - it.w / 2 : it.x + off;
      const ly = it.centered ? it.y - it.h / 2 : it.y - off - it.h;
      let clash = false;
      for (const p of placed) {
        if (lx < p.x + p.w + 4 && lx + it.w + 4 > p.x && ly < p.y + p.h + 1 && ly + it.h + 1 > p.y) { clash = true; break; }
      }
      if (clash) { this._hide(it); continue; }
      placed.push({ x: lx, y: ly, w: it.w, h: it.h });
      it.wasVisible = true;
      if (!it.shown) { it.el.style.display = "block"; it.shown = true; }
      if (Math.abs(lx - it.lastX) > 0.25 || Math.abs(ly - it.lastY) > 0.25) {
        it.el.style.transform = `translate3d(${lx.toFixed(1)}px,${ly.toFixed(1)}px,0)`;
        it.lastX = lx; it.lastY = ly;
      }
      const a = Math.min(1, it.alpha);
      if (Math.abs(a - it.lastA) > 0.02) { it.el.style.opacity = a.toFixed(2); it.lastA = a; }
    }
  }

  _hide(it) {
    it.wasVisible = false;
    if (it.shown) { it.el.style.display = "none"; it.shown = false; it.lastA = -1; }
  }
}

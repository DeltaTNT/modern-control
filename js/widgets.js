/* 二维小部件：时间曲线、相平面/散点、复平面（可拖动极点）、矩阵、状态柱。配色与视频 scenes/gfx.py 一致。 */
(function (G) {
  'use strict';
  const MC = (G.MC = G.MC || {});
  const COL = {
    BG: '#0d111a', PANEL: '#181f2d', PANEL2: '#1f283a', GRID: '#303a4e', FG: '#ecf0f7', DIM: '#8c98ae',
    ORANGE: '#ff9628', WHITE: '#f5f7fc', CYAN: '#3cdcf0', RED: '#ff4848', GREEN: '#28d28c', YELLOW: '#ffd646',
    BLUE: '#5a96ff', PURPLE: '#b982ff', PINK: '#ff6eb4',
  };
  const FONT = '"Noto Sans SC","Noto Sans CJK SC","Source Han Sans SC","PingFang SC","Microsoft YaHei",sans-serif';

  function fit(cv) {
    const r = cv.getBoundingClientRect(), dpr = Math.min(G.devicePixelRatio || 1, 2);
    const W = Math.max(10, Math.round(r.width * dpr)), H = Math.max(10, Math.round(r.height * dpr));
    if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
    const ctx = cv.getContext('2d'); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { ctx, w: r.width, h: r.height };
  }
  const niceStep = (span, n) => { const raw = span / Math.max(1, n), p = Math.pow(10, Math.floor(Math.log10(raw))), f = raw / p; return (f < 1.5 ? 1 : f < 3 ? 2 : f < 7 ? 5 : 10) * p; };
  const fmtTick = (v, st) => { const d = Math.max(0, -Math.floor(Math.log10(st) + 1e-9)); const s = v.toFixed(Math.min(3, d)); return s === '-0' ? '0' : s.replace('-', '−'); };

  /** 通用二维坐标系。 */
  class Plot2D {
    constructor(cv, opt) {
      this.cv = cv; this.opt = Object.assign({ pad: [44, 14, 22, 26], xlim: [0, 1], ylim: [-1, 1], logx: false, logy: false }, opt);
      this.xlim = (this.opt.xlim || [0, 1]).slice(); this.ylim = (this.opt.ylim || [-1, 1]).slice();
    }
    tx(v, lim, log) { return log ? (Math.log10(v) - Math.log10(lim[0])) / (Math.log10(lim[1]) - Math.log10(lim[0])) : (v - lim[0]) / (lim[1] - lim[0]); }
    px(x, y) { return [this.x0 + this.tx(x, this.xlim, this.opt.logx) * (this.x1 - this.x0), this.y1 - this.tx(y, this.ylim, this.opt.logy) * (this.y1 - this.y0)]; }
    inv(X, Y) {
      const fx = (X - this.x0) / (this.x1 - this.x0), fy = (this.y1 - Y) / (this.y1 - this.y0);
      const f = (t, lim, log) => (log ? Math.pow(10, Math.log10(lim[0]) + t * (Math.log10(lim[1]) - Math.log10(lim[0]))) : lim[0] + t * (lim[1] - lim[0]));
      return [f(fx, this.xlim, this.opt.logx), f(fy, this.ylim, this.opt.logy)];
    }
    begin() {
      const { ctx, w, h } = fit(this.cv); this.ctx = ctx; this.w = w; this.h = h;
      const p = this.opt.pad; this.x0 = p[0]; this.x1 = w - p[1]; this.y0 = p[2]; this.y1 = h - p[3];
      ctx.clearRect(0, 0, w, h);
      return ctx;
    }
    axes(o) {
      o = o || {}; const ctx = this.ctx;
      ctx.font = `11px ${FONT}`; ctx.lineWidth = 1;
      const ticks = (lim, log, n) => {
        if (log) { const a = []; for (let e = Math.ceil(Math.log10(lim[0]) - 1e-9); e <= Math.log10(lim[1]) + 1e-9; e++) a.push(Math.pow(10, e)); return a; }
        const st = niceStep(lim[1] - lim[0], n), a = []; for (let v = Math.ceil(lim[0] / st) * st; v <= lim[1] + st * 1e-6; v += st) a.push(Math.abs(v) < st * 1e-6 ? 0 : v); a.st = st; return a;
      };
      const xt = o.xticks || ticks(this.xlim, this.opt.logx, Math.max(2, Math.floor((this.x1 - this.x0) / 70)));
      const yt = o.yticks || ticks(this.ylim, this.opt.logy, Math.max(2, Math.floor((this.y1 - this.y0) / 30)));
      ctx.strokeStyle = COL.GRID; ctx.fillStyle = COL.DIM;
      ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
      for (const v of yt) { const [, Y] = this.px(this.xlim[0], v); ctx.globalAlpha = 0.6; ctx.beginPath(); ctx.moveTo(this.x0, Y); ctx.lineTo(this.x1, Y); ctx.stroke(); ctx.globalAlpha = 1; ctx.fillText(o.yfmt ? o.yfmt(v) : this.opt.logy ? fmtLog(v) : fmtTick(v, yt.st || 1), this.x0 - 5, Y); }
      ctx.textAlign = 'center'; ctx.textBaseline = 'top';
      for (const v of xt) { const [X] = this.px(v, this.ylim[0]); ctx.globalAlpha = 0.6; ctx.beginPath(); ctx.moveTo(X, this.y0); ctx.lineTo(X, this.y1); ctx.stroke(); ctx.globalAlpha = 1; ctx.fillText(o.xfmt ? o.xfmt(v) : this.opt.logx ? fmtLog(v) : fmtTick(v, xt.st || 1), X, this.y1 + 4); }
      if (!this.opt.logy && this.ylim[0] < 0 && this.ylim[1] > 0) { const [, Y] = this.px(0, 0); ctx.strokeStyle = '#5f6c84'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(this.x0, Y); ctx.lineTo(this.x1, Y); ctx.stroke(); }
      ctx.strokeStyle = COL.DIM; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(this.x0, this.y0); ctx.lineTo(this.x0, this.y1); ctx.lineTo(this.x1, this.y1); ctx.stroke();
      if (o.xlabel) { ctx.textAlign = 'right'; ctx.textBaseline = 'bottom'; ctx.fillStyle = COL.DIM; ctx.fillText(o.xlabel, this.x1, this.y1 - 3); }
      if (o.title) { ctx.textAlign = 'left'; ctx.textBaseline = 'top'; ctx.font = `bold 12px ${FONT}`; ctx.fillStyle = COL.FG; ctx.fillText(o.title, this.x0 + 6, 4); }
    }
    clip(fn) { const c = this.ctx; c.save(); c.beginPath(); c.rect(this.x0, this.y0 - 1, this.x1 - this.x0, this.y1 - this.y0 + 2); c.clip(); fn(c); c.restore(); }
    line(xs, ys, color, width, dash) {
      const c = this.ctx; if (xs.length < 2) return;
      this.clip(() => {
        c.strokeStyle = color; c.lineWidth = width || 2; c.setLineDash(dash || []); c.lineJoin = 'round'; c.beginPath();
        let started = false;
        for (let i = 0; i < xs.length; i++) {
          const y = Math.max(this.ylim[0] - (this.ylim[1] - this.ylim[0]), Math.min(this.ylim[1] + (this.ylim[1] - this.ylim[0]), ys[i]));
          if (!isFinite(y)) { started = false; continue; }
          const [X, Y] = this.px(xs[i], y); if (!started) { c.moveTo(X, Y); started = true; } else c.lineTo(X, Y);
        }
        c.stroke(); c.setLineDash([]);
      });
    }
    dots(xs, ys, color, r) { const c = this.ctx; this.clip(() => { c.fillStyle = color; for (let i = 0; i < xs.length; i++) { const [X, Y] = this.px(xs[i], ys[i]); c.fillRect(X - r / 2, Y - r / 2, r, r); } }); }
    dot(x, y, color, r, stroke) { const c = this.ctx, [X, Y] = this.px(x, y); c.beginPath(); c.arc(X, Y, r || 5, 0, Math.PI * 2); c.fillStyle = color; c.fill(); if (stroke) { c.strokeStyle = stroke; c.lineWidth = 2; c.stroke(); } }
    hband(y0, y1, color) { const c = this.ctx; this.clip(() => { const [, A] = this.px(this.xlim[0], y0), [, B] = this.px(this.xlim[0], y1); c.fillStyle = color; c.fillRect(this.x0, Math.min(A, B), this.x1 - this.x0, Math.abs(B - A)); }); }
    hline(y, color, dash, label) {
      const c = this.ctx, [, Y] = this.px(this.xlim[0], y); if (Y < this.y0 - 1 || Y > this.y1 + 1) return;
      c.strokeStyle = color; c.lineWidth = 1.3; c.setLineDash(dash || [6, 5]); c.beginPath(); c.moveTo(this.x0, Y); c.lineTo(this.x1, Y); c.stroke(); c.setLineDash([]);
      if (label) { c.font = `11px ${FONT}`; c.fillStyle = color; c.textAlign = 'right'; c.textBaseline = 'bottom'; c.fillText(label, this.x1 - 4, Y - 2); }
    }
    vline(x, color, dash, label) {
      const c = this.ctx, [X] = this.px(x, this.ylim[0]); if (X < this.x0 || X > this.x1) return;
      c.strokeStyle = color; c.lineWidth = 1.3; c.setLineDash(dash || []); c.beginPath(); c.moveTo(X, this.y0); c.lineTo(X, this.y1); c.stroke(); c.setLineDash([]);
      if (label) { c.font = `11px ${FONT}`; c.fillStyle = color; c.textAlign = 'left'; c.textBaseline = 'top'; c.fillText(label, X + 3, this.y0 + 2); }
    }
    legend(items, x, y) {
      const c = this.ctx; c.font = `11px ${FONT}`; c.textBaseline = 'middle'; c.textAlign = 'left';
      let X = x === undefined ? this.x1 : x; const Y = y === undefined ? 10 : y;
      const ws = items.map((it) => c.measureText(it.label).width + 26);
      X -= ws.reduce((a, b) => a + b, 0);
      items.forEach((it, i) => {
        c.strokeStyle = it.color; c.lineWidth = 2.5; c.setLineDash(it.dash || []); c.beginPath(); c.moveTo(X, Y); c.lineTo(X + 14, Y); c.stroke(); c.setLineDash([]);
        c.fillStyle = COL.FG; c.fillText(it.label, X + 18, Y); X += ws[i];
      });
    }
    text(s, x, y, color, opt) {
      opt = opt || {}; const c = this.ctx, [X, Y] = this.px(x, y);
      c.font = `${opt.bold ? 'bold ' : ''}${opt.size || 11}px ${FONT}`; c.fillStyle = color || COL.FG; c.textAlign = opt.align || 'left'; c.textBaseline = opt.base || 'middle';
      c.fillText(s, X + (opt.dx || 0), Y + (opt.dy || 0));
    }
  }
  const fmtLog = (v) => {
    const l = Math.log10(v), e = Math.round(l);
    if (Math.abs(l - e) < 1e-6 && (e < -1 || e > 2)) return '10' + sup(e);
    return String(+v.toPrecision(2));
  };
  const sup = (e) => String(e).replace('-', '⁻').replace(/\d/g, (d) => '⁰¹²³⁴⁵⁶⁷⁸⁹'[d]);

  /** 滚动时间曲线。series: [{label, color, width, dash, dots}] */
  class TimeChart extends Plot2D {
    constructor(cv, opt) {
      super(cv, Object.assign({ window: 8, ylim: null, minSpan: 0.1, sym: false }, opt));
      this.series = opt.series; this.clear();
    }
    clear() { this.t = []; this.v = this.series.map(() => []); this.marks = []; }
    push(t, vals) { this.t.push(t); vals.forEach((v, i) => this.v[i].push(v)); if (this.t.length > 6000) { this.t.shift(); this.v.forEach((a) => a.shift()); } }
    mark(t, label, color) { this.marks.push({ t, label, color }); }
    draw(extra) {
      this.begin();
      const o = this.opt, tl = this.t.length ? this.t[this.t.length - 1] : 0;
      this.xlim = o.window ? [Math.max(0, tl - o.window), Math.max(o.window, tl)] : o.xlim;
      if (o.ylim) this.ylim = o.ylim.slice();
      else {
        let lo = Infinity, hi = -Infinity;
        this.v.forEach((a, k) => { if (this.series[k].noscale) return; for (let i = 0; i < a.length; i++) if (this.t[i] >= this.xlim[0] && isFinite(a[i])) { lo = Math.min(lo, a[i]); hi = Math.max(hi, a[i]); } });
        if (!isFinite(lo)) { lo = -1; hi = 1; }
        if (o.sym) { const m = Math.max(Math.abs(lo), Math.abs(hi), o.minSpan / 2); lo = -m; hi = m; }
        if (hi - lo < o.minSpan) { const c = (hi + lo) / 2; lo = c - o.minSpan / 2; hi = c + o.minSpan / 2; }
        const pad = (hi - lo) * 0.1; this.ylim = [lo - pad, hi + pad];
      }
      (o.bands || []).forEach((b) => this.hband(b[0], b[1], b[2]));
      this.axes({ title: o.title, xlabel: '时间 / 秒' });
      (o.hlines || []).forEach((h) => this.hline(h.y, h.color, h.dash, h.label));
      this.marks.forEach((m) => this.vline(m.t, m.color || COL.YELLOW, [3, 3], m.label));
      if (extra) extra(this);
      this.series.forEach((s, k) => {
        if (s.hidden) return;
        if (s.dots) this.dots(this.t, this.v[k], s.color, s.r || 2);
        else this.line(this.t, this.v[k], s.color, s.width || 2, s.dash);
      });
      this.legend(this.series.filter((s) => !s.hidden && s.label).map((s) => ({ label: s.label, color: s.color, dash: s.dash })));
    }
  }

  /** 复平面：左半平面淡绿、右半平面淡红；可拖动极点。 */
  class CPlane extends Plot2D {
    constructor(cv, opt) {
      super(cv, Object.assign({ pad: [14, 14, 14, 14], xlim: [-8, 2], ylim: [-6, 6], equal: true }, opt));
      this.handles = null; this.onDrag = null; this.drag = null; this.bindDrag();
    }
    begin() {
      super.begin();
      if (this.opt.equal) { // 等比例：按较紧的方向扩展另一方向
        const ax = (this.x1 - this.x0) / (this.opt.xlim[1] - this.opt.xlim[0]), ay = (this.y1 - this.y0) / (this.opt.ylim[1] - this.opt.ylim[0]);
        const s = Math.min(ax, ay), cx = (this.opt.xlim[0] + this.opt.xlim[1]) / 2, cy = (this.opt.ylim[0] + this.opt.ylim[1]) / 2;
        const hx = (this.x1 - this.x0) / s / 2, hy = (this.y1 - this.y0) / s / 2;
        this.xlim = [cx - hx, cx + hx]; this.ylim = [cy - hy, cy + hy];
      } else { this.xlim = this.opt.xlim.slice(); this.ylim = this.opt.ylim.slice(); }
      return this.ctx;
    }
    bg(o) {
      o = o || {}; const c = this.ctx, [X0, Y0] = this.px(0, 0);
      if (o.shade !== false) { c.fillStyle = 'rgba(40,210,140,0.09)'; c.fillRect(this.x0, this.y0, X0 - this.x0, this.y1 - this.y0); c.fillStyle = 'rgba(255,72,72,0.10)'; c.fillRect(X0, this.y0, this.x1 - X0, this.y1 - this.y0); }
      const span = this.xlim[1] - this.xlim[0], st = span > 30 ? 5 : span > 14 ? 2 : 1;
      c.strokeStyle = '#242d3e'; c.lineWidth = 1;
      for (let v = Math.ceil(this.xlim[0] / st) * st; v <= this.xlim[1]; v += st) { const [X] = this.px(v, 0); c.beginPath(); c.moveTo(X, this.y0); c.lineTo(X, this.y1); c.stroke(); }
      for (let v = Math.ceil(this.ylim[0] / st) * st; v <= this.ylim[1]; v += st) { const [, Y] = this.px(0, v); c.beginPath(); c.moveTo(this.x0, Y); c.lineTo(this.x1, Y); c.stroke(); }
      c.strokeStyle = COL.DIM; c.fillStyle = COL.DIM; c.lineWidth = 1.5;
      arrowLine(c, this.x0, Y0, this.x1, Y0, 8); arrowLine(c, X0, this.y1, X0, this.y0, 8);
      c.font = `11px ${FONT}`; c.textAlign = 'right'; c.textBaseline = 'top'; c.fillText('实部', this.x1 - 2, Y0 + 5);
      c.textAlign = 'left'; c.fillText('虚部', X0 + 6, this.y0);
      c.textAlign = 'center';
      const lt = span > 30 ? 10 : span > 14 ? 4 : 2;
      for (let v = Math.ceil(this.xlim[0] / lt) * lt; v <= this.xlim[1] - 0.5; v += lt) { if (v === 0) continue; const [X] = this.px(v, 0); c.fillText(String(v).replace('-', '−'), X, Y0 + 4); }
      c.textAlign = 'right'; c.textBaseline = 'middle';
      for (let v = Math.ceil(this.ylim[0] / lt) * lt; v <= this.ylim[1] - 0.5; v += lt) { if (v === 0) continue; const [, Y] = this.px(0, v); c.fillText(String(v).replace('-', '−'), X0 - 4, Y); }
    }
    pole(z, color, opt) {
      opt = opt || {}; const c = this.ctx, r = opt.r || 7;
      const re = Math.max(this.xlim[0], Math.min(this.xlim[1], z.re)), im = Math.max(this.ylim[0], Math.min(this.ylim[1], z.im));
      const [X, Y] = this.px(re, im);
      if (opt.ring) { c.beginPath(); c.arc(X, Y, r + 5, 0, Math.PI * 2); c.strokeStyle = opt.ring; c.lineWidth = 1.5; c.stroke(); }
      if (opt.shape === 'o') { c.beginPath(); c.arc(X, Y, r * 0.8, 0, Math.PI * 2); c.strokeStyle = color; c.lineWidth = 2.5; c.stroke(); }
      else { c.strokeStyle = color; c.lineWidth = opt.w || 3; c.lineCap = 'round'; c.beginPath(); c.moveTo(X - r, Y - r); c.lineTo(X + r, Y + r); c.moveTo(X - r, Y + r); c.lineTo(X + r, Y - r); c.stroke(); c.lineCap = 'butt'; }
      if (opt.label) { c.font = `${opt.bold ? 'bold ' : ''}11px ${FONT}`; c.fillStyle = color; c.textAlign = 'left'; c.textBaseline = 'bottom'; c.fillText(opt.label, X + r + 3, Y - r + 2); }
    }
    bindDrag() {
      const cv = this.cv;
      const pos = (e) => { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
      cv.addEventListener('pointerdown', (e) => {
        if (!this.handles) return; const [X, Y] = pos(e); let best = null, bd = 16;
        for (const h of this.handles()) { const [hx, hy] = this.px(h.re, h.im), d = Math.hypot(hx - X, hy - Y); if (d < bd) { bd = d; best = h; } }
        if (best) { this.drag = best; cv.setPointerCapture(e.pointerId); e.preventDefault(); }
      });
      cv.addEventListener('pointermove', (e) => {
        const [X, Y] = pos(e);
        if (!this.drag) { if (this.handles) { let near = false; for (const h of this.handles()) { const [hx, hy] = this.px(h.re, h.im); if (Math.hypot(hx - X, hy - Y) < 16) near = true; } cv.style.cursor = near ? 'grab' : 'default'; } return; }
        const [re, im] = this.inv(X, Y); cv.style.cursor = 'grabbing';
        if (this.onDrag) this.onDrag(this.drag, re, im);
      });
      const up = () => { if (this.drag && this.onDragEnd) this.onDragEnd(this.drag); this.drag = null; };
      cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
    }
  }
  function arrowLine(c, x0, y0, x1, y1, h) {
    c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1); c.stroke();
    const a = Math.atan2(y1 - y0, x1 - x0); c.beginPath(); c.moveTo(x1, y1); c.lineTo(x1 - h * Math.cos(a - 0.4), y1 - h * Math.sin(a - 0.4)); c.lineTo(x1 - h * Math.cos(a + 0.4), y1 - h * Math.sin(a + 0.4)); c.closePath(); c.fill();
  }

  // ---------------- HTML 小部件 ----------------
  const num = (v, d) => { if (typeof v === 'string') return v; d = d === undefined ? 2 : d; let s = v.toFixed(d); if (/^-0\.?0*$/.test(s)) s = s.slice(1); return s.replace('-', '−'); };
  /** 带方括号的矩阵。opt: {d 小数位, hl:(i,j)=>class, cls, w 列宽} */
  function mat(M, opt) {
    opt = opt || {}; M = Array.isArray(M[0]) ? M : M.map((v) => [v]);
    const rows = M.map((r, i) => '<tr>' + r.map((v, j) => { const h = opt.hl ? opt.hl(i, j, v) : ''; return `<td class="${h || ''}">${typeof v === 'string' ? v : num(v, opt.d)}</td>`; }).join('') + '</tr>').join('');
    return `<span class="mat ${opt.cls || ''}"><table>${rows}</table></span>`;
  }
  /** 状态柱：items [{label, value, range, color, unit, fmt}] */
  function bars(el, items) {
    if (!el._built) {
      el.innerHTML = items.map((it, i) => `<div class="sbar"><span class="sbar-l">${it.label}</span><div class="sbar-t"><div class="sbar-z"></div><div class="sbar-f" id="${el.id}-f${i}"></div></div><span class="sbar-v" id="${el.id}-v${i}"></span></div>`).join('');
      el._built = true;
    }
    items.forEach((it, i) => {
      const f = Math.max(-1, Math.min(1, it.value / it.range)), fe = el.querySelector(`#${el.id}-f${i}`), ve = el.querySelector(`#${el.id}-v${i}`);
      fe.style.left = f >= 0 ? '50%' : 50 + f * 50 + '%'; fe.style.width = Math.abs(f) * 50 + '%'; fe.style.background = it.color;
      ve.textContent = (it.fmt ? it.fmt(it.value) : num(it.value, 2)) + (it.unit || '');
    });
  }
  /** 滑块 HTML。 */
  function slider(o) {
    return `<div class="ctl"><label for="${o.id}">${o.label}</label><input type="range" id="${o.id}" min="${o.min}" max="${o.max}" step="${o.step}" value="${o.value}"><output id="${o.id}-o"></output></div>`;
  }
  function seg(id, items, active) {
    return `<div class="seg" id="${id}">` + items.map(([k, lab]) => `<button data-k="${k}" class="${k === active ? 'on' : ''}">${lab}</button>`).join('') + '</div>';
  }

  MC.COL = COL; MC.FONT = FONT;
  MC.W = { fit, Plot2D, TimeChart, CPlane, mat, bars, slider, seg, num, arrowLine };
})(window);

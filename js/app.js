/* 页面框架：六节点导航、子页签、主循环、鼠标设目标与加扰动、HUD 与控件绑定。 */
(function (G) {
  'use strict';
  const MC = G.MC;
  const $ = (id) => document.getElementById(id);
  const NODES = ['状态空间', '稳定性', '可控·可观', '状态反馈', '观测·滤波', '分离·合体'];
  const chapters = [];

  const App = {
    chapters, cur: null, paused: false, speed: 1, S: null, dragState: null,
    register(ch) { chapters.push(ch); },

    start() {
      this.S = new MC.Stage($('stage'));
      this.S.onClick = (pt, e) => { if (pt) this.handleGoal(pt, e); };
      this.S.onDisturb = (ev) => this.handleDisturb(ev);
      this.buildProgress();
      this.bindBar();
      const id = (location.hash || '').slice(1);
      this.go(chapters.find((c) => c.id === id) ? id : chapters[0].id);
      G.addEventListener('hashchange', () => {
        const h = location.hash.slice(1);
        if ((!this.cur || h !== this.cur.id) && chapters.find((c) => c.id === h)) this.go(h);
      });
      let last = performance.now();
      const loop = (now) => {
        const dt = Math.min(0.05, (now - last) / 1000); last = now;
        const ch = this.cur;
        try {
          if (ch) {
            this.applyDragForce();
            if (!this.paused && ch.step) ch.step(dt * this.speed);
            this._used = new Set();
            if (ch.frame) ch.frame(dt);
            this.drawDragOverlay();
            this.drawGoalMarker();
            this.S.render(dt);
            if (ch.post) ch.post();
            this.flushLabels();
            if (ch.simT !== undefined) $('sim-time').textContent = `${ch.simT().toFixed(2)} 秒`;
          }
        } catch (err) { console.error(err); }
        requestAnimationFrame(loop);
      };
      requestAnimationFrame(loop);
    },

    buildProgress() {
      const pr = $('progress');
      pr.innerHTML = '<div class="pl"></div><div class="pf"></div>' +
        NODES.map((n, i) => `<div class="pn" data-n="${i}"><i></i><span>${n}</span></div>`).join('');
      pr.querySelectorAll('.pn').forEach((p) => p.addEventListener('click', () => {
        const c = chapters.find((c) => c.node === +p.dataset.n);
        if (c) this.go(c.id);
      }));
    },

    bindBar() {
      $('btn-play').onclick = () => this.setPaused(!this.paused);
      $('btn-reset').onclick = () => this.reset();
      $('sel-speed').onchange = (e) => (this.speed = +e.target.value);
      G.addEventListener('keydown', (e) => {
        const tag = (document.activeElement && document.activeElement.tagName) || '';
        if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
        if (e.code === 'Space') { e.preventDefault(); this.setPaused(!this.paused); }
        else if (e.key === 'PageDown' || e.key === ']') this.step(1);
        else if (e.key === 'PageUp' || e.key === '[') this.step(-1);
        else if (this.cur && this.cur.key) this.cur.key(e);
      });
    },
    setPaused(p) { this.paused = p; $('btn-play').textContent = p ? '▶' : '❚❚'; },
    reset() { this.clearDrag(); this.clearBadges(); if (this.cur && this.cur.reset) this.cur.reset(); },
    step(d) { const i = chapters.indexOf(this.cur) + d; if (i >= 0 && i < chapters.length) this.go(chapters[i].id); },

    // ---------------- 通用鼠标设目标与加扰动 ----------------
    handleGoal(pt, e) {
      const ch = this.cur; if (!ch) return;
      if (ch.click) { ch.click(pt, e); return; }
      if (!ch.goalLimit || !ch.sims) return;
      const map = ch.sims(); if (!map) return;
      const lim = ch.goalLimit, r = Math.max(-lim, Math.min(lim, pt[0]));
      for (const k in map) if (map[k] && 'ref' in map[k]) map[k].ref = r;
      if (ch.onGoal) ch.onGoal(r);
    },
    drawGoalMarker() {
      const ch = this.cur;
      if (!ch || ch.customGoalMarker || !ch.goalLimit || !ch.sims) return;
      const map = ch.sims(); if (!map) return;
      const keys = Object.keys(map); if (!keys.length) return;
      const s0 = map[keys[0]];
      if (!s0 || !('ref' in s0)) return;
      const r = s0.ref || 0;
      const mk = this.S.marker('goal');
      if (Math.abs(r) > 1e-3 || ch.showGoalZero) {
        const y0 = this.S.carts[keys[0]] ? this.S.carts[keys[0]].y : 0;
        mk.set(r, y0);
        this.label('goal', [r, y0, 0.96], `目标 ${MC.U.sgn(r)} 米`, MC.COL.YELLOW);
      } else mk.hide();
    },
    handleDisturb(ev) {
      const ch = this.cur; if (!ch) return;
      if (ch.disturb) { ch.disturb(ev); return; }
      if (!ch.sims) return;
      const map = ch.sims(); if (!map) return;
      const target = map[ev.cart]; if (!target) return;
      if (ev.phase === 'start' || ev.phase === 'move') {
        this.dragState = { kind: ev.kind, cart: ev.cart, pole: ev.pole || 0, pt: ev.pt, sim: target };
      } else if (ev.phase === 'end') {
        if (ev.clicked) {
          if (ev.kind === 'pend') target.x[1] += 2.2 * (Math.random() > 0.5 ? 1 : -1);
          else if (ev.kind === 'bob') {
            const bp = this.S.bobPos(ev.cart, ev.pole || 0);
            const dir = ev.pt && Math.abs(ev.pt[0] - bp[0]) > 0.01 ? Math.sign(bp[0] - ev.pt[0]) : 1;
            if (target.tap) target.tap(0.5 * dir);
            else if (target.x.length >= 6) target.x[ev.pole ? 5 : 3] += 0.35 * dir;
          } else if (ev.kind === 'cart' && target.push) {
            target.push(18 * (Math.random() > 0.5 ? 1 : -1), 0.1);
          }
        }
        this.clearDrag();
      }
    },
    applyDragForce() {
      const d = this.dragState; if (!d || !d.pt || !d.sim) return;
      const s = d.sim;
      if (d.kind === 'pend') {
        const bp = this.S.pendBobPos();
        const dx = d.pt[0] - bp[0];
        s.extTau = Math.max(-8, Math.min(8, dx * 6));
      } else if (d.kind === 'bob') {
        const bp = this.S.bobPos(d.cart, d.pole);
        const dx = d.pt[0] - bp[0];
        const F = Math.max(-10, Math.min(10, dx * 7));
        if (Array.isArray(s.extBobF)) s.extBobF[d.pole] = F;
        else s.extBobF = F;
      } else if (d.kind === 'cart') {
        const c = this.S.carts[d.cart]; if (!c) return;
        const dx = d.pt[0] - c.p;
        s.extCartF = Math.max(-35, Math.min(35, dx * 24));
      }
    },
    drawDragOverlay() {
      const a = this.S.arrow('mouseDist', new G.THREE.Color(1, 0.28, 0.28));
      const d = this.dragState;
      if (!d || !d.pt) { a.hide(); return; }
      let p0, F = 0;
      if (d.kind === 'pend') { p0 = this.S.pendBobPos(); F = d.sim.extTau || 0; }
      else if (d.kind === 'bob') { p0 = this.S.bobPos(d.cart, d.pole); F = Array.isArray(d.sim.extBobF) ? d.sim.extBobF[d.pole] : (d.sim.extBobF || 0); }
      else { const c = this.S.carts[d.cart]; if (!c) { a.hide(); return; } p0 = [c.p, c.y, 0.11]; F = d.sim.extCartF || 0; }
      const dx = Math.max(-0.7, Math.min(0.7, d.pt[0] - p0[0]));
      if (Math.abs(dx) < 0.04) { a.hide(); return; }
      const p1 = [p0[0] + dx, p0[1], p0[2]];
      a.set(p0, p1, 0.028);
      this.label('mdist', p1, `扰动 ${MC.U.sgn(F, 1)} 牛`, MC.COL.RED, 14);
    },
    clearDrag() {
      if (this.dragState && this.dragState.sim) {
        const s = this.dragState.sim;
        if ('extCartF' in s) s.extCartF = 0;
        if (Array.isArray(s.extBobF)) s.extBobF = [0, 0]; else if ('extBobF' in s) s.extBobF = 0;
        if ('extTau' in s) s.extTau = 0;
      }
      this.dragState = null;
      if (this.S && this.S.arrows && this.S.arrows.mouseDist) this.S.arrows.mouseDist.hide();
    },

    go(id) {
      const ch = chapters.find((c) => c.id === id); if (!ch) return;
      this.clearDrag();
      if (this.cur && this.cur.leave) this.cur.leave();
      this.cur = ch;
      if (location.hash.slice(1) !== id) history.replaceState(null, '', '#' + id);
      // 顶栏进度
      document.querySelectorAll('.pn').forEach((p) => {
        const n = +p.dataset.n;
        p.classList.toggle('on', n <= ch.node);
        p.classList.toggle('cur', n === ch.node);
      });
      const pf = document.querySelector('#progress .pf');
      pf.style.width = ch.node <= 0 ? '0px' : `calc((100% - 20px) * ${ch.node / 5})`;
      $('chapter-title').textContent = ch.title;
      // 场景
      this.S.resetView();
      this.S.configure(typeof ch.scene === 'function' ? ch.scene() : ch.scene || {});
      if (ch.cam) this.S.setCamera(ch.cam, true);
      $('hud').innerHTML = ''; $('labels').innerHTML = ''; this._labels = {}; this.clearBadges();
      // 右侧面板：同节点子页签 + 精简内容 + 上/下一节
      const panel = $('panel');
      const siblings = chapters.filter((c) => c.node === ch.node);
      const tabs = siblings.length > 1
        ? `<div class="subtabs">${siblings.map((s) => `<button data-go="${s.id}" class="${s.id === ch.id ? 'on' : ''}">${s.nav}</button>`).join('')}</div>`
        : '';
      const i = chapters.indexOf(ch), prev = chapters[i - 1], next = chapters[i + 1];
      panel.innerHTML = tabs + (typeof ch.panel === 'function' ? ch.panel() : ch.panel || '') +
        `<div class="nextb">${prev ? `<button class="btn" id="go-prev">← ${prev.nav}</button>` : '<span></span>'}${next ? `<button class="btn go" id="go-next">${next.nav} →</button>` : ''}</div>`;
      panel.scrollTop = 0;
      panel.querySelectorAll('.subtabs button').forEach((b) => b.addEventListener('click', () => this.go(b.dataset.go)));
      if (prev) $('go-prev').onclick = () => this.go(prev.id);
      if (next) $('go-next').onclick = () => this.go(next.id);
      this.renderTex(panel);
      this.setPaused(false);
      if (ch.enter) ch.enter(this.ctx);
      if (ch.reset) ch.reset();
    },

    // ---------------- 面板工具 ----------------
    renderTex(root) {
      root.querySelectorAll('[data-tex]').forEach((el) => this.tex(el, el.getAttribute('data-tex'), el.classList.contains('eq')));
      root.querySelectorAll('.tex').forEach((el) => { if (!el.dataset.done) { this.tex(el, el.textContent, el.tagName === 'DIV'); el.dataset.done = 1; } });
    },
    tex(el, s, display) {
      if (typeof el === 'string') el = $(el);
      if (!el) return;
      try { G.katex.render(s, el, { displayMode: !!display, throwOnError: false, strict: false }); } catch (e) { el.textContent = s; }
    },
    slider(id, fmt, cb) {
      const el = $(id), out = $(id + '-o');
      const upd = (fire) => { const v = +el.value; if (out) out.textContent = fmt ? fmt(v) : v; if (fire && cb) cb(v); };
      el.addEventListener('input', () => upd(true)); upd(false);
      return { get: () => +el.value, set: (v, fire) => { el.value = v; upd(fire); }, el };
    },
    seg(id, cb) {
      const el = $(id), st = { v: (el.querySelector('.on') || {}).dataset ? el.querySelector('.on').dataset.k : null };
      el.querySelectorAll('button').forEach((b) => b.addEventListener('click', () => {
        el.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b)); st.v = b.dataset.k; if (cb) cb(b.dataset.k);
      }));
      return { get: () => st.v, set: (k, fire) => { el.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x.dataset.k === k)); st.v = k; if (fire && cb) cb(k); } };
    },
    btn(id, cb) { const el = $(id); if (el) el.addEventListener('click', cb); return el; },

    // ---------------- HUD / 标签 / 徽章 ----------------
    hud(html) { const h = $('hud'); if (h._last !== html) { h.innerHTML = html; h._last = html; } },
    label(key, p3, text, color, dy) {
      this._labels = this._labels || {};
      let el = this._labels[key];
      if (!el) { el = document.createElement('div'); el.className = 'lbl'; $('labels').appendChild(el); this._labels[key] = el; }
      const q = this.S.project(p3);
      el.style.display = q.vis ? '' : 'none';
      el.style.left = q.x + 'px'; el.style.top = q.y - (dy || 6) + 'px';
      el.style.color = color || MC.COL.FG;
      if (el._t !== text) { el.innerHTML = text; el._t = text; }
      this._used.add(key);
    },
    flushLabels() { for (const k in this._labels || {}) if (!this._used.has(k)) this._labels[k].style.display = 'none'; },
    badge(key, text, color) {
      this._badges = this._badges || {};
      if (this._badges[key]) return;
      const el = document.createElement('div'); el.className = 'badge'; el.style.color = color || MC.COL.RED; el.textContent = text;
      $('banner').appendChild(el); this._badges[key] = el;
    },
    unbadge(key) { if (this._badges && this._badges[key]) { this._badges[key].remove(); delete this._badges[key]; } },
    clearBadges() { $('banner').innerHTML = ''; this._badges = {}; },
  };
  App.ctx = App;
  MC.App = App;
  MC.NODES = NODES;

  // ---------------- 公共小工具 ----------------
  MC.U = {
    deg: (r) => (r * 180) / Math.PI,
    sgn: (v, d) => (v >= 0 ? '+' : '−') + Math.abs(v).toFixed(d === undefined ? 2 : d),
    f: (v, d) => MC.W.num(v, d),
    pose: (name, x) => App.S.setCart(name, x[0], [x[2]]),
    forceArrow: (key, p, F, scale, y) => {
      const a = App.S.arrow(key, new G.THREE.Color(1, 0.3, 0.3));
      if (Math.abs(F) < 0.05) { a.hide(); return; }
      const L = Math.max(-1.0, Math.min(1.0, F * (scale || 0.03)));
      const x0 = p - Math.sign(F) * 0.17;
      a.set([x0 - L, y || 0, 0.105], [x0, y || 0, 0.105], 0.022);
    },
    tapArrow: (key, name, dir, on) => {
      const a = App.S.arrow(key, new G.THREE.Color(1, 0.3, 0.3));
      if (!on) { a.hide(); return; }
      const b = App.S.bobPos(name);
      a.set([b[0] - dir * 0.45, b[1], b[2]], [b[0] - dir * 0.07, b[1], b[2]], 0.03);
    },
    stateBars: (id, x, colr) => MC.W.bars($(id), [
      { label: '位置', value: x[0], range: 2, color: colr || MC.COL.ORANGE, unit: ' 米', fmt: (v) => MC.U.sgn(v) },
      { label: '速度', value: x[1], range: 3, color: colr || MC.COL.ORANGE, unit: ' 米/秒', fmt: (v) => MC.U.sgn(v) },
      { label: '角度', value: MC.U.deg(x[2]), range: 30, color: colr || MC.COL.ORANGE, unit: '°', fmt: (v) => MC.U.sgn(v, 1) },
      { label: '角速度', value: MC.U.deg(x[3]), range: 150, color: colr || MC.COL.ORANGE, unit: '°/秒', fmt: (v) => MC.U.sgn(v, 0) },
    ]),
    texMat: (M, d, hl) => {
      M = Array.isArray(M[0]) ? M : M.map((v) => [v]);
      const rows = M.map((r, i) => r.map((v, j) => { const s = typeof v === 'string' ? v : MC.W.num(v, d === undefined ? 2 : d); const h = hl && hl(i, j); return h ? `\\textcolor{${h}}{\\boldsymbol{${s}}}` : s; }).join(' & ')).join(' \\\\ ');
      return `\\begin{bmatrix} ${rows} \\end{bmatrix}`;
    },
    follow: (x, k, z, y) => App.S.look(x * (k === undefined ? 0.6 : k), y || 0, z === undefined ? 0.35 : z),
  };
  MC.ch = (c) => App.register(c);
})(window);

/* 可控·可观：可控性、一车双摆、可观性、对偶原理。 */
(function () {
  'use strict';
  const { Model: Mo, LA, W, COL, U } = MC;
  const A = MC.App;
  const $ = (id) => document.getElementById(id);

  // ================================================================ 可控性
  (function () {
    let sim, stepMode, cv, phaseT;
    const Cc = LA.ctrb(Mo.A, Mo.B), rk = LA.rank(Cc);
    const NODES = {
      u: { x: 0.11, y: 0.50, lab: '推力', col: COL.RED },
      pd: { x: 0.48, y: 0.24, lab: '速度', col: COL.ORANGE },
      td: { x: 0.48, y: 0.76, lab: '角速', col: COL.ORANGE },
      p: { x: 0.86, y: 0.24, lab: '位置', col: COL.ORANGE },
      th: { x: 0.86, y: 0.76, lab: '角度', col: COL.ORANGE },
    };
    const EDGES = [
      { a: 'u', b: 'pd', lb: '+1.00', st: 1, col: COL.YELLOW, off: 0 },
      { a: 'u', b: 'td', lb: '−1.67', st: 1, col: COL.YELLOW, off: 0 },
      { a: 'pd', b: 'p', lb: '积分', st: 2, col: COL.GREEN, off: 0 },
      { a: 'td', b: 'th', lb: '积分', st: 2, col: COL.GREEN, off: 12 },
      { a: 'th', b: 'td', lb: '重力 19.6', st: 3, col: COL.PURPLE, off: 12 },
      { a: 'th', b: 'pd', lb: '−1.96', st: 3, col: COL.PURPLE, off: 0 },
    ];
    function drawGraph(t, step) {
      const { ctx, w, h } = W.fit(cv);
      ctx.clearRect(0, 0, w, h);
      const R = 21;
      EDGES.forEach((e) => {
        const active = step === 0 || e.st <= step;
        const hi = step === 0 || e.st === step;
        const pa = NODES[e.a], pb = NODES[e.b];
        const x0 = pa.x * w, y0 = pa.y * h, x1 = pb.x * w, y1 = pb.y * h;
        const dx = x1 - x0, dy = y1 - y0, L = Math.hypot(dx, dy) || 1;
        const ux = dx / L, uy = dy / L, nx = -uy, ny = ux;
        const sx = x0 + ux * (R + 3) + nx * e.off, sy = y0 + uy * (R + 3) + ny * e.off;
        const ex = x1 - ux * (R + 4) + nx * e.off, ey = y1 - uy * (R + 4) + ny * e.off;
        ctx.strokeStyle = active ? e.col : '#2a3345';
        ctx.fillStyle = active ? e.col : '#2a3345';
        ctx.globalAlpha = hi ? 1 : active ? 0.55 : 0.35;
        ctx.lineWidth = hi ? 2.6 : 1.6;
        W.arrowLine(ctx, sx, sy, ex, ey, 8);
        const mx = (sx + ex) / 2 + nx * 13, my = (sy + ey) / 2 + ny * 13;
        ctx.font = `11px ${MC.FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(e.lb, mx, my);
        if (active) {
          const ph = ((t * 0.75 + e.st * 0.3) % 1);
          ctx.globalAlpha = hi ? 1 : 0.6;
          ctx.beginPath(); ctx.arc(sx + (ex - sx) * ph, sy + (ey - sy) * ph, hi ? 4 : 3, 0, Math.PI * 2); ctx.fillStyle = COL.WHITE; ctx.fill();
        }
      });
      ctx.globalAlpha = 1;
      for (const k in NODES) {
        const n = NODES[k];
        const on = k === 'u' || step === 0 || (step >= 1 && (k === 'pd' || k === 'td')) || (step >= 2 && (k === 'p' || k === 'th'));
        const x = n.x * w, y = n.y * h;
        ctx.beginPath(); ctx.arc(x, y, R, 0, Math.PI * 2);
        ctx.fillStyle = on ? COL.PANEL2 : COL.PANEL; ctx.fill();
        ctx.strokeStyle = on ? n.col : COL.GRID; ctx.lineWidth = 2.5; ctx.stroke();
        ctx.font = `bold 12px ${MC.FONT}`; ctx.fillStyle = on ? n.col : COL.DIM; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(n.lab, x, y + 1);
      }
    }
    MC.ch({
      id: 'ctrb', node: 2, nav: '可控性', title: '可控性：推力传导',
      scene: { tracks: [{ y: 0, half: 2.0 }], carts: [{ name: 'a', y: 0, poles: [[0.6, 0]] }] },
      cam: { lookat: [0, 0, 0.35], dist: 2.5, az: 90, el: -12 },
      goalLimit: 1.5,
      sims: () => ({ a: sim }),
      panel: () => `
        <div class="box"><h3>推力传导路径</h3>
          ${W.seg('ct-st', [['0', '全部通路'], ['1', '直接作用'], ['2', '积分传递'], ['3', '重力耦合']], '0')}
          <canvas class="chart" id="ct-g" style="height:175px"></canvas>
        </div>
        <div class="box"><h3>可控性矩阵</h3>
          <div class="eq tex">\\mathcal{C} = \\begin{bmatrix} B & AB & A^2B & A^3B \\end{bmatrix}</div>
          <div class="matrow" id="ct-mat"></div>
          <div style="text-align:center;margin-top:6px"><span class="tag c-g">秩 = ${rk}（满秩 · 可控）</span></div>
        </div>
        <div class="box"><div id="ct-bars"></div></div>`,
      enter() {
        cv = $('ct-g'); phaseT = 0;
        stepMode = A.seg('ct-st', () => this.showMat());
        this.showMat();
      },
      showMat() {
        const s = +stepMode.get(), colHl = { 1: 0, 2: 1, 3: 2 }[s];
        $('ct-mat').innerHTML = W.mat(Cc, { d: 2, hl: (i, j) => (colHl === j ? 'hl' : Cc[i][j] === 0 ? 'z' : '') });
      },
      reset() {
        sim = new Mo.ContSim({
          x0: [0, 0, 0.08, 0], half: 2.0,
          ctrl: (t, x, r) => -(Mo.K0[0] * (x[0] - r) + Mo.K0[1] * x[1] + Mo.K0[2] * x[2] + Mo.K0[3] * x[3]),
        });
        A.clearBadges();
      },
      step(dt) { phaseT += dt; sim.advance(dt); },
      frame() {
        U.pose('a', sim.x); U.forceArrow('u', sim.x[0], sim.f, 0.03);
        U.stateBars('ct-bars', sim.x);
        A.hud(`<div class="hcard"><div class="hrow"><span>位置 <b class="c-o">${U.sgn(sim.x[0])} 米</b></span><span>角度 <b class="c-o">${U.sgn(U.deg(sim.x[2]), 1)}°</b></span><span>推力 <b class="c-r">${U.sgn(sim.f, 1)} 牛</b></span></div></div>`);
        drawGraph(phaseT, +stepMode.get());
      },
      simT: () => sim.t,
    });
  })();

  // ================================================================ 一车双摆
  (function () {
    let sim, pre, sl2, sd0, ch, lastL2, fallShown;
    const L1 = 0.6, PINK_RGB = [1.0, 0.43, 0.71];
    MC.ch({
      id: 'double', node: 2, nav: '一车双摆', title: '反例：一车双摆',
      scene: { tracks: [{ y: 0, half: 2.0 }], carts: [{ name: 'a', y: 0, poles: [[0.6, -0.07], [0.6, 0.07, PINK_RGB]] }] },
      cam: { lookat: [0, 0, 0.36], dist: 2.3, az: 70, el: -12 },
      goalLimit: 1.4,
      sims: () => ({ a: sim }),
      panel: () => `
        <div class="box"><h3>双杆参数</h3>
          ${W.seg('db-pre', [['eq', '两根等长（不可控）'], ['un', '一长一短（可控）']], 'eq')}
          ${W.slider({ id: 'db-l2', label: '后杆长度', min: 0.25, max: 0.80, step: 0.05, value: 0.60 })}
          ${W.slider({ id: 'db-d0', label: '初始角差', min: 0.2, max: 5.0, step: 0.1, value: 1.7 })}
          <div style="text-align:center;margin:6px 0" id="db-rk"></div>
          <div id="db-eq"></div>
        </div>
        <div class="box">
          <canvas class="chart tall" id="db-c"></canvas>
        </div>`,
      enter() {
        lastL2 = 0.6;
        pre = A.seg('db-pre', (k) => sl2.set(k === 'eq' ? 0.6 : 0.3, true));
        sl2 = A.slider('db-l2', (v) => v.toFixed(2) + ' 米', (v) => {
          pre.set(Math.abs(v - 0.6) < 1e-4 ? 'eq' : Math.abs(v - 0.3) < 1e-4 ? 'un' : null);
          this.rebuild(v);
        });
        sd0 = A.slider('db-d0', (v) => v.toFixed(1) + '°', () => A.reset());
        ch = new W.TimeChart($('db-c'), { window: 6, ylim: [-90, 90], title: '双杆角度 / °', series: [{ label: '前杆', color: COL.ORANGE }, { label: '后杆', color: COL.PINK }, { label: '角度差', color: COL.RED, dash: [5, 3] }] });
      },
      rebuild(l2) {
        if (Math.abs(l2 - lastL2) > 1e-4) {
          lastL2 = l2;
          A.S.configure({ tracks: [{ y: 0, half: 2.0 }], carts: [{ name: 'a', y: 0, poles: [[L1, -0.07], [l2, 0.07, PINK_RGB]] }] });
        }
        A.reset();
      },
      reset() {
        const l2 = sl2.get(), d0 = Mo.rad(sd0.get());
        sim = new Mo.DblSim(L1, l2, [0, 0, 0.05 + d0, 0, 0.05, 0]);
        fallShown = false; ch.clear(); A.clearBadges();
        const r = sim.d.rank, eq = r < 6;
        $('db-rk').innerHTML = `<span class="tag ${eq ? 'c-r' : 'c-g'}">六状态 · 秩 = ${r}（${eq ? '不可控' : '可控'}）</span>`;
        if (eq) {
          $('db-eq').innerHTML = '<div class="eq" id="db-f1"></div>';
          A.tex('db-f1', `l\\,\\ddot\\delta = g\\,\\delta \\;\\Rightarrow\\; \\delta(t) \\propto e^{${Math.sqrt(Mo.g / L1).toFixed(2)}\\,t}`, true);
        } else {
          $('db-eq').innerHTML = '<div class="eq" id="db-f1"></div>';
          A.tex('db-f1', 'l_1 \\neq l_2 \\;\\Rightarrow\\; \\mathrm{rank}\\,\\mathcal{C} = 6', true);
        }
      },
      step(dt) {
        sim.advance(dt);
        const x = sim.x;
        ch.push(sim.t, [U.deg(x[2]), U.deg(x[4]), U.deg(x[2] - x[4])]);
        if (sim.fallen && !fallShown) { fallShown = true; A.badge('f', `角度差失控（${sim.fallT.toFixed(2)} 秒倒下）`, COL.RED); }
        if (!sim.fallen && sim.d.rank === 6 && sim.t > 3.5) A.badge('ok', '两根全部稳住', COL.GREEN);
      },
      frame() {
        const x = sim.x;
        A.S.setCart('a', x[0], [x[2], x[4]]);
        U.forceArrow('u', x[0], sim.u, 0.015);
        U.follow(x[0], 0.6, 0.36);
        A.label('p1', A.S.bobPos('a', 0), `前杆 ${U.sgn(U.deg(x[2]), 1)}°`, COL.ORANGE, 12);
        A.label('p2', A.S.bobPos('a', 1), `后杆 ${U.sgn(U.deg(x[4]), 1)}°`, COL.PINK, 12);
        A.hud(`<div class="hcard"><div class="hrow"><span class="c-o">前杆 <b>${U.sgn(U.deg(x[2]), 1)}°</b></span><span class="c-pk">后杆 <b>${U.sgn(U.deg(x[4]), 1)}°</b></span><span class="c-r">角度差 <b>${U.sgn(U.deg(x[2] - x[4]), 1)}°</b></span></div></div>`);
        ch.draw();
      },
      simT: () => sim.t,
    });
  })();

  // ================================================================ 可观性
  (function () {
    let mode, sv, sth, ch, tS, sim;
    const Oth = LA.obsv(Mo.A, Mo.C_TH), Op = LA.obsv(Mo.A, Mo.C_P);
    MC.ch({
      id: 'obsv', node: 2, nav: '可观性', title: '可观性：传感器选择',
      scene: () => ({ tracks: [{ y: -0.45, half: 1.6 }, { y: 0.45, half: 1.6 }], carts: [{ name: 'a', y: -0.45, poles: [[0.6, 0]] }, { name: 'b', y: 0.45, poles: [[0.6, 0]] }] }),
      cam: { lookat: [0, 0, 0.32], dist: 3.1, az: 84, el: -20 },
      sims: () => (mode && mode.get() === 'p' ? { a: sim } : {}),
      panel: () => `
        <div class="box">
          ${W.seg('ob-m', [['th', '只测角度'], ['p', '只测位置']], 'th')}
          <div id="ob-th-ctl">${W.slider({ id: 'ob-v', label: '后车滑速', min: 0.1, max: 0.8, step: 0.05, value: 0.4 })}</div>
          <div id="ob-p-ctl" style="display:none">
            ${W.slider({ id: 'ob-a0', label: '初始偏角', min: 1, max: 15, step: 0.5, value: 3 })}
            <div class="eq tex">\\ddot p = \\frac{u - m g\\,\\theta}{M}</div>
          </div>
          <canvas class="chart" id="ob-c"></canvas>
        </div>
        <div class="box"><h3>可观性矩阵</h3>
          <div class="eq tex">\\mathcal{O} = \\begin{bmatrix} C \\\\ CA \\\\ CA^2 \\\\ CA^3 \\end{bmatrix}</div>
          <div class="matrow" id="ob-mat"></div>
          <div style="text-align:center;margin-top:6px" id="ob-rk"></div>
        </div>`,
      enter() {
        sv = A.slider('ob-v', (v) => v.toFixed(2) + ' 米/秒');
        sth = A.slider('ob-a0', (v) => v.toFixed(1) + '°', () => A.reset());
        mode = A.seg('ob-m', () => this.switchMode());
        this.switchMode();
      },
      switchMode() {
        const th = mode.get() === 'th';
        $('ob-th-ctl').style.display = th ? '' : 'none';
        $('ob-p-ctl').style.display = th ? 'none' : '';
        if (th) {
          A.S.configure({ tracks: [{ y: -0.45, half: 1.6 }, { y: 0.45, half: 1.6 }], carts: [{ name: 'a', y: -0.45, poles: [[0.6, 0]] }, { name: 'b', y: 0.45, poles: [[0.6, 0]] }] });
          A.S.setCamera({ lookat: [0, 0, 0.32], dist: 3.1, az: 84, el: -20 });
          ch = new W.TimeChart($('ob-c'), { window: 6, ylim: [-5, 5], title: '角度读数 / °', series: [{ label: '停着', color: COL.CYAN, width: 3 }, { label: '滑行', color: COL.YELLOW, dash: [5, 4] }] });
          $('ob-mat').innerHTML = W.mat(Oth, { d: 2, hl: (i, j) => (j < 2 ? 'hr' : '') });
          $('ob-rk').innerHTML = '<span class="tag c-r">秩 = 2（不可观）</span>';
        } else {
          A.S.configure({ tracks: [{ y: 0, half: 1.2 }], carts: [{ name: 'a', y: 0, poles: [[0.6, 0]] }] });
          A.S.setCamera({ lookat: [0, 0, 0.32], dist: 2.0, az: 90, el: -10 });
          ch = new W.TimeChart($('ob-c'), { window: 0, xlim: [0, 1.2], ylim: [-0.08, 0.01], title: '位移读数 / 米', series: [{ label: '位置', color: COL.CYAN, width: 2.5 }] });
          $('ob-mat').innerHTML = W.mat(Op, { d: 2, hl: (i, j) => (i === j ? 'hg' : 'z') });
          $('ob-rk').innerHTML = '<span class="tag c-g">秩 = 4（满秩 · 可观）</span>';
        }
        A.reset();
      },
      reset() {
        tS = 0; ch.clear(); A.clearBadges();
        if (mode.get() === 'p') sim = new Mo.ContSim({ x0: [0, 0, Mo.rad(sth.get()), 0], ctrl: null, half: 1.2 });
      },
      step(dt) {
        if (mode.get() === 'th') { tS += dt; ch.push(tS, [0, 0]); }
        else { sim.advance(dt * 0.5); ch.push(sim.t, [sim.x[0]]); if (sim.t >= 1.35) this.reset(); }
      },
      frame() {
        if (mode.get() === 'th') {
          const v = sv.get(), span = 2.4, px = ((tS * v) % span) - span / 2;
          A.S.setCart('a', 0, [0]); A.S.setCart('b', px, [0]);
          A.label('la', [0, -0.45, 0.88], '静止', COL.ORANGE);
          A.label('lb', [px, 0.45, 0.88], `匀速滑行 ${v.toFixed(2)} 米/秒`, COL.YELLOW);
          A.hud(`<div class="hcard" style="border-color:${COL.RED}"><span class="c-r">两车角度读数完全相同：<b>0.0°</b></span></div>`);
        } else {
          const x = sim.x;
          A.S.setCart('a', x[0], [x[2]]);
          A.label('la', A.S.bobPos('a'), `角度 ${U.sgn(U.deg(x[2]), 1)}°`, COL.ORANGE, 12);
          if (Math.abs(x[0]) > 0.002) A.label('lp', [x[0], 0, 0.02], `反向拉动 ${U.sgn(x[0] * 100, 1)} 厘米`, COL.CYAN, -26);
          A.hud(`<div class="hcard" style="border-color:${COL.GREEN}"><div class="hrow"><span class="c-c">位置 <b>${U.sgn(x[0] * 100, 2)} 厘米</b></span><span class="c-o">角度 <b>${U.sgn(U.deg(x[2]), 1)}°</b></span></div></div>`);
        }
        ch.draw();
      },
      simT: () => (mode.get() === 'th' ? tS : sim.t),
    });
  })();

  // ================================================================ 对偶原理
  (function () {
    let sim;
    const Cc = LA.ctrb(Mo.A, Mo.B), Odual = LA.obsv(LA.T(Mo.A), LA.T(Mo.B));
    MC.ch({
      id: 'dual', node: 2, nav: '对偶原理', title: '可控与可观的对偶镜像',
      scene: { tracks: [{ y: 0, half: 2.0 }], carts: [{ name: 'a', y: 0, poles: [[0.6, 0]] }, { name: 'g', y: 0.03, poles: [[0.6, 0]], ghost: true }] },
      cam: { lookat: [0, 0, 0.35], dist: 2.5, az: 90, el: -12 },
      goalLimit: 1.5,
      sims: () => ({ a: sim }),
      panel: () => `
        <div class="box"><h3>镜像公式</h3>
          <div class="eq tex">\\mathcal{C} = \\big[\\,B \\ \\ AB \\ \\ A^2B \\ \\ A^3B\\,\\big]</div>
          <div class="eq tex">\\mathcal{O} = \\big[\\,C^{\\mathsf T} \\ \\ A^{\\mathsf T}C^{\\mathsf T} \\ \\ (A^{\\mathsf T})^2C^{\\mathsf T} \\ \\ (A^{\\mathsf T})^3C^{\\mathsf T}\\,\\big]^{\\mathsf T}</div>
          <div class="eq tex" style="color:var(--yellow)">(A,\\,B)\\text{ 可控} \\;\\Longleftrightarrow\\; (A^{\\mathsf T},\\,B^{\\mathsf T})\\text{ 可观}</div>
        </div>
        <div class="box"><h3>转置逐元素对照</h3>
          <div class="matrow">${W.mat(LA.T(Cc), { d: 2, hl: (i, j) => (LA.T(Cc)[i][j] !== 0 ? 'hl' : 'z') })}</div>
          <div style="text-align:center;color:var(--yellow);font-weight:700">⇅ 完全一致</div>
          <div class="matrow">${W.mat(Odual, { d: 2, hl: (i, j) => (Odual[i][j] !== 0 ? 'hc' : 'z') })}</div>
        </div>`,
      reset() { sim = new Mo.ObsSim({ x0: [0, 0, 0.08, 0], xh0: [0, 0, -0.05, 0], L: Mo.L_kf, noise: false, useHat: true, half: 2.0 }); },
      step(dt) { sim.advance(dt); },
      frame() {
        U.pose('a', sim.x); U.pose('g', sim.xh);
        U.forceArrow('u', sim.x[0], sim.u, 0.03);
        A.label('in', [sim.x[0], 0, 0.04], `推力 ${U.sgn(sim.u, 1)} 牛`, COL.ORANGE, -24);
        A.label('out', A.S.bobPos('g'), `位置测量 ${U.sgn(sim.y)} 米`, COL.CYAN, 16);
        A.hud(`<div class="hcard"><span class="c-o">可控：推得动</span>　<span class="c-c">可观：看得全</span></div>`);
      },
      simT: () => sim.t,
    });
  })();
})();

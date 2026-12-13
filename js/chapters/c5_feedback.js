/* 状态反馈：极点配置、三车对照、最优权衡。 */
(function () {
  'use strict';
  const { Model: Mo, LA, W, COL, U } = MC;
  const A = MC.App;
  const $ = (id) => document.getElementById(id);

  // ================================================================ 极点配置
  (function () {
    let sim, mode, cp, ch, K, poles, onFB;
    const OPEN_EIG = LA.eig(Mo.A);
    MC.ch({
      id: 'feedback', node: 3, nav: '极点配置', title: '状态反馈与极点配置',
      scene: { tracks: [{ y: 0, half: 2.0 }], carts: [{ name: 'a', y: 0, poles: [[0.6, 0]] }] },
      cam: { lookat: [0, 0, 0.35], dist: 2.5, az: 90, el: -12 },
      goalLimit: 1.5,
      sims: () => ({ a: sim }),
      panel: () => `
        <div class="box">
          <svg viewBox="0 0 380 118" style="width:100%;height:auto;display:block">
            <defs><marker id="m-fb-r" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M0,1 L9,5 L0,9 z" fill="#ff4848"/></marker>
              <marker id="m-fb-o" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M0,1 L9,5 L0,9 z" fill="#ff9628"/></marker></defs>
            <rect x="115" y="12" width="150" height="42" rx="8" fill="#1f283a" stroke="#ff9628" stroke-width="2"/>
            <text x="190" y="38" text-anchor="middle" fill="#ecf0f7" font-size="13.5" font-weight="700">倒立摆小车</text>
            <line x1="42" y1="33" x2="111" y2="33" stroke="#ff4848" stroke-width="2.5" marker-end="url(#m-fb-r)"/>
            <text x="76" y="24" text-anchor="middle" fill="#ff4848" font-size="12" font-weight="700">推力</text>
            <line x1="265" y1="33" x2="352" y2="33" stroke="#ff9628" stroke-width="2.5" marker-end="url(#m-fb-o)"/>
            <text x="312" y="24" text-anchor="middle" fill="#ff9628" font-size="11.5">全部状态</text>
            <polyline points="315,33 315,90 232,90" fill="none" stroke="#ff9628" stroke-width="2.2"/>
            <rect x="144" y="70" width="92" height="38" rx="8" fill="#1f283a" stroke="#ffd646" stroke-width="2"/>
            <text x="190" y="94" text-anchor="middle" fill="#ffd646" font-size="13.5" font-weight="700">状态反馈</text>
            <polyline points="144,90 42,90 42,33" fill="none" stroke="#ffd646" stroke-width="2.2"/>
          </svg>
          <div class="eq tex">u = -Kx \\;\\Longrightarrow\\; \\dot x = (A - BK)\\,x</div>
        </div>
        <div class="box"><h3>拖动复平面上的绿色极点</h3>
          ${W.seg('fb-m', [['lqr', '均衡'], ['soft', '柔和'], ['fast', '激进'], ['open', '关闭反馈']], 'lqr')}
          <canvas class="chart sq" id="fb-cp" style="height:220px;touch-action:none"></canvas>
          <div class="kv"><span>反馈增益</span><b id="fb-k"></b></div>
          <canvas class="chart" id="fb-c"></canvas>
        </div>`,
      enter() {
        mode = A.seg('fb-m', (k) => this.pick(k));
        cp = new W.CPlane($('fb-cp'), { xlim: [-10, 5.5], ylim: [-5.5, 5.5] });
        cp.handles = () => (onFB ? [{ idx: 0, re: poles[0].re, im: Math.abs(poles[0].im) }, { idx: 2, re: poles[2].re, im: Math.abs(poles[2].im) }] : []);
        cp.onDrag = (h, re, im) => {
          re = Math.max(-9.5, Math.min(2, re)); im = Math.max(0, Math.min(5, Math.abs(im)));
          if (im < 0.15) { poles[h.idx] = { re, im: 0 }; poles[h.idx + 1] = { re: re - 0.4, im: 0 }; }
          else { poles[h.idx] = { re, im }; poles[h.idx + 1] = { re, im: -im }; }
          mode.set(null); this.updateK();
        };
        ch = new W.TimeChart($('fb-c'), { window: 6, minSpan: 10, sym: true, title: '倾角与推力', series: [{ label: '倾角', color: COL.ORANGE }, { label: '推力缩放', color: COL.RED }] });
        this.pick('lqr');
      },
      pick(k) {
        onFB = k !== 'open';
        if (k === 'open') { K = [0, 0, 0, 0]; poles = OPEN_EIG.map((z) => ({ re: z.re, im: z.im })); }
        else if (k === 'lqr') { poles = [{ re: -6.4, im: 1.93 }, { re: -6.4, im: -1.93 }, { re: -1.56, im: 1.1 }, { re: -1.56, im: -1.1 }]; this.updateK(); }
        else if (k === 'soft') { poles = [{ re: -1.5, im: 0.8 }, { re: -1.5, im: -0.8 }, { re: -2.0, im: 0 }, { re: -2.5, im: 0 }]; this.updateK(); }
        else if (k === 'fast') { poles = [{ re: -7.5, im: 2.0 }, { re: -7.5, im: -2.0 }, { re: -6.0, im: 0 }, { re: -6.8, im: 0 }]; this.updateK(); }
        this.showK(); A.reset();
      },
      updateK() { try { K = LA.place(Mo.A, Mo.B, poles); } catch (e) { /* keep */ } this.showK(); },
      showK() { $('fb-k').textContent = '[' + K.map((v) => U.f(v, 1)).join('，') + ']'; },
      reset() {
        sim = new Mo.ContSim({
          x0: [0, 0, 0.12, 0], half: 2.0,
          ctrl: (t, x, r) => -(K[0] * (x[0] - r) + K[1] * x[1] + K[2] * x[2] + K[3] * x[3]),
        });
        ch.clear(); A.clearBadges();
      },
      step(dt) {
        sim.advance(dt); ch.push(sim.t, [U.deg(sim.x[2]), sim.u / 2]);
        if (sim.fallen) A.badge('f', onFB ? '右半平面极点导致失稳' : '关闭反馈：杆子倒下', COL.RED);
      },
      frame() {
        U.pose('a', sim.x); U.forceArrow('u', sim.x[0], sim.f, 0.025);
        U.follow(sim.x[0], 0.5, 0.35);
        A.hud(`<div class="hcard"><div class="hrow"><span>角度 <b class="c-o">${U.sgn(U.deg(sim.x[2]), 1)}°</b></span><span>位置 <b class="c-o">${U.sgn(sim.x[0])} 米</b></span><span>推力 <b class="c-r">${U.sgn(sim.u, 1)} 牛</b></span></div></div>`);
        ch.draw();
        cp.begin(); cp.bg();
        OPEN_EIG.forEach((z) => cp.pole(z, 'rgba(255,72,72,.45)', { r: 5, shape: 'o' }));
        LA.eig(LA.sub(Mo.A, LA.mul(Mo.B, [K]))).forEach((z) => {
          cp.pole(z, !onFB ? COL.RED : z.re > 1e-5 ? COL.RED : COL.GREEN, { r: 7, ring: onFB && z.im >= 0 ? 'rgba(40,210,140,.45)' : null });
        });
      },
      simT: () => sim.t,
    });
  })();

  // ================================================================ 三车对照
  (function () {
    let sims, su, camSel, chU, chTh, stats;
    const K_SLOW = LA.place(Mo.A, Mo.B, [{ re: -1.2, im: 0.6 }, { re: -1.2, im: -0.6 }, -1.8, -2.2]);
    const K_FAST = LA.place(Mo.A, Mo.B, [-9, -10, { re: -11, im: 3 }, { re: -11, im: -3 }]);
    const CARS = [
      { id: 'slow', y: -0.65, name: '太软', col: COL.BLUE, rgb: [0.35, 0.59, 1.0], K: K_SLOW },
      { id: 'fast', y: 0.0, name: '太硬', col: COL.RED, rgb: [1.0, 0.28, 0.28], K: K_FAST },
      { id: 'opt', y: 0.65, name: '最优权衡', col: COL.GREEN, rgb: [0.16, 0.82, 0.55], K: Mo.K0 },
    ];
    MC.ch({
      id: 'three', node: 3, nav: '三车对照', title: '极点位置三车对照',
      scene: {
        tracks: CARS.map((c) => ({ y: c.y, half: 4.5 })),
        carts: CARS.map((c) => ({ name: c.id, y: c.y, poles: [[0.6, 0]], accent: c.rgb, bob: c.rgb })),
      },
      cam: { lookat: [0.4, 0, 0.35], dist: 4.1, az: 84, el: -24 },
      goalLimit: 2.5,
      sims: () => ({ slow: sims[0], fast: sims[1], opt: sims[2] }),
      panel: () => `
        <div class="box"><h3>推力上限与视角</h3>
          ${W.slider({ id: 'th-um', label: '推力上限', min: 10, max: 120, step: 5, value: 20 })}
          ${W.seg('th-cam', [['all', '三车全景'], ['slow', '看太软'], ['fast', '看太硬'], ['opt', '看最优']], 'all')}
          <div class="btns"><button class="btn act" id="th-push">同时推一下</button><button class="btn go" id="th-re">↺ 重做</button></div>
        </div>
        <div class="box">
          <canvas class="chart" id="th-u"></canvas>
          <canvas class="chart" id="th-th"></canvas>
          <div id="th-tab" style="font-size:12px;margin-top:6px"></div>
        </div>`,
      enter() {
        su = A.slider('th-um', (v) => '±' + v.toFixed(0) + ' 牛', () => A.reset());
        camSel = A.seg('th-cam');
        A.btn('th-push', () => sims.forEach((s) => s.push(30, 0.1)));
        A.btn('th-re', () => A.reset());
        chU = new W.TimeChart($('th-u'), { window: 8, ylim: [-28, 28], title: '电机推力 / 牛', series: CARS.map((c) => ({ label: c.name, color: c.col })) });
        chTh = new W.TimeChart($('th-th'), { window: 8, ylim: [-45, 45], title: '杆子倾角 / °', series: CARS.map((c) => ({ label: c.name, color: c.col })) });
      },
      reset() {
        const um = su.get(), push = [{ t0: 0.5, dur: 0.1, F: 30 }];
        sims = CARS.map((c) => new Mo.ContSim({
          x0: [0, 0, 0, 0], umax: um, half: 4.5, pushes: push,
          ctrl: (t, x, r) => -(c.K[0] * (x[0] - r) + c.K[1] * x[1] + c.K[2] * x[2] + c.K[3] * x[3]),
        }));
        stats = CARS.map(() => ({ mth: 0, mp: 0, mu: 0 }));
        const yl = Math.max(25, um + 8);
        chU.opt.ylim = [-yl, yl];
        chU.opt.bands = [[um, yl, 'rgba(255,72,72,.18)'], [-yl, -um, 'rgba(255,72,72,.18)']];
        chU.opt.hlines = [{ y: um, color: COL.RED, label: `±${um} 牛` }, { y: -um, color: COL.RED }];
        chU.clear(); chTh.clear(); A.clearBadges();
      },
      step(dt) {
        sims.forEach((s, i) => {
          s.advance(dt);
          const x = s.x;
          stats[i].mth = Math.max(stats[i].mth, Math.abs(U.deg(x[2])));
          stats[i].mp = Math.max(stats[i].mp, Math.abs(x[0]));
          stats[i].mu = Math.max(stats[i].mu, Math.abs(LA.dot(CARS[i].K, x)));
        });
        chU.push(sims[0].t, sims.map((s) => s.u));
        chTh.push(sims[0].t, sims.map((s) => U.deg(s.x[2])));
        if (sims[1].fallen) A.badge('f', '「太硬」推力饱和倒下', COL.RED);
      },
      frame() {
        const um = su.get();
        sims.forEach((s, i) => {
          const c = CARS[i];
          U.pose(c.id, s.x);
          U.forceArrow('p' + i, s.x[0], s.dist(s.t), 0.025, c.y);
          const sat = Math.abs(s.u) >= um - 0.05;
          A.label('l' + i, [s.x[0], c.y, 0.92], `${c.name} ${U.sgn(U.deg(s.x[2]), 1)}°${s.fallen ? ' · 倒了' : sat ? ' · 饱和' : ''}`, c.col);
        });
        const fc = camSel.get();
        if (fc === 'all') A.S.setCamera({ lookat: [Math.min(1.5, (sims[0].x[0] + sims[2].x[0]) * 0.35), 0, 0.35], dist: 4.1, az: 84, el: -24 });
        else { const idx = CARS.findIndex((c) => c.id === fc); A.S.setCamera({ lookat: [sims[idx].x[0], CARS[idx].y, 0.35], dist: 2.4, az: 90, el: -12 }); }
        A.hud(`<div class="hcard">` + CARS.map((c, i) => `<div style="color:${c.col}">${c.name}：位置 <b>${U.sgn(sims[i].x[0])} 米</b> · 角度 <b>${U.sgn(U.deg(sims[i].x[2]), 1)}°</b> · 推力 <b>${U.sgn(sims[i].u, 1)} 牛</b></div>`).join('') + '</div>');
        $('th-tab').innerHTML = '<table style="width:100%;border-collapse:collapse;text-align:right"><tr><th style="text-align:left">方案</th><th>最大倾角</th><th>最大偏移</th><th>需求推力</th><th>结果</th></tr>' +
          CARS.map((c, i) => `<tr style="color:${c.col}"><td style="text-align:left">${c.name}</td><td>${stats[i].mth.toFixed(1)}°</td><td>${stats[i].mp.toFixed(2)} 米</td><td>${stats[i].mu.toFixed(0)} 牛</td><td>${sims[i].fallen ? '倒了' : '稳住'}</td></tr>`).join('') + '</table>';
        chU.draw(); chTh.draw();
      },
      simT: () => sims[0].t,
    });
  })();

  // ================================================================ 最优权衡
  (function () {
    let sim, sR, sQp, sQt, K, P, chTh, chU, parPlot, cp, SWEEP, LOCUS, curMetric;
    function precompute() {
      if (SWEEP) return;
      SWEEP = [];
      for (let i = 0; i < 9; i++) {
        const R = Math.pow(10, -3 + i * 0.5), Kk = LA.lqr(Mo.A, Mo.B, Mo.Q0, R).K;
        const s = new Mo.ContSim({ x0: [0, 0, 0.15, 0], ctrl: (t, x) => -LA.dot(Kk, x) }); s.advance(6);
        let Jx = 0, Ju = 0, umax = 0;
        for (let j = 0; j < s.rec.t.length; j++) {
          const x = s.rec.x[j], u = s.rec.u[j];
          Jx += (10 * x[0] * x[0] + x[1] * x[1] + 50 * x[2] * x[2] + x[3] * x[3]) * 0.01;
          Ju += u * u * 0.01; umax = Math.max(umax, Math.abs(u));
        }
        SWEEP.push({ R, K: Kk, Jx, Ju, umax });
      }
      LOCUS = [[], [], [], []];
      for (let i = 0; i < 45; i++) {
        const R = Math.pow(10, -3.2 + (i / 44) * 4.7), Kk = LA.lqr(Mo.A, Mo.B, Mo.Q0, R).K;
        LA.eig(LA.sub(Mo.A, LA.mul(Mo.B, [Kk]))).forEach((z, j) => LOCUS[j].push(z));
      }
    }
    MC.ch({
      id: 'lqr', node: 3, nav: '最优权衡', title: '最优反馈与代价权衡',
      scene: { tracks: [{ y: 0, half: 2.5 }], carts: [{ name: 'a', y: 0, poles: [[0.6, 0]] }] },
      cam: { lookat: [0, 0, 0.35], dist: 2.6, az: 90, el: -12 },
      goalLimit: 1.8,
      sims: () => ({ a: sim }),
      panel: () => `
        <div class="box">
          <div class="eq tex">J = \\int_0^{\\infty}\\!\\left(x^{\\mathsf T}Q\\,x + u^{\\mathsf T}R\\,u\\right)dt</div>
          <div class="eq tex" style="font-size:.92em">A^{\\mathsf T}P + PA - PBR^{-1}B^{\\mathsf T}P + Q = 0,\\quad K = R^{-1}B^{\\mathsf T}P</div>
          ${W.slider({ id: 'lq-r', label: '省力权重', min: -3, max: 1, step: 0.05, value: -1 })}
          ${W.slider({ id: 'lq-qp', label: '位置权重', min: 1, max: 100, step: 1, value: 10 })}
          ${W.slider({ id: 'lq-qt', label: '角度权重', min: 5, max: 200, step: 5, value: 50 })}
          <div class="btns">
            <button class="btn" data-lr="-3">极硬</button>
            <button class="btn" data-lr="-1">均衡</button>
            <button class="btn" data-lr="1">省力</button>
          </div>
          <div class="kv"><span>峰值推力</span><b id="lq-um" class="c-r"></b></div>
        </div>
        <div class="box"><h3>代价权衡与闭环根轨迹</h3>
          <canvas class="chart" id="lq-par" style="height:175px"></canvas>
          <canvas class="chart" id="lq-cp" style="height:175px"></canvas>
        </div>
        <div class="box">
          <canvas class="chart" id="lq-th"></canvas>
          <canvas class="chart" id="lq-u"></canvas>
        </div>`,
      enter() {
        precompute();
        const upd = () => { this.design(); A.reset(); };
        sR = A.slider('lq-r', (v) => { const r = Math.pow(10, v); return r < 0.01 ? r.toFixed(4) : r < 1 ? r.toFixed(2) : r.toFixed(1); }, upd);
        sQp = A.slider('lq-qp', (v) => v.toFixed(0), upd);
        sQt = A.slider('lq-qt', (v) => v.toFixed(0), upd);
        document.querySelectorAll('[data-lr]').forEach((b) => b.addEventListener('click', () => { sQp.set(10, false); sQt.set(50, false); sR.set(+b.dataset.lr, true); }));
        parPlot = new W.Plot2D($('lq-par'), { xlim: [0.4, 6], ylim: [1.5, 110], logx: true, logy: true, pad: [46, 12, 22, 24] });
        cp = new W.CPlane($('lq-cp'), { xlim: [-22, 2], ylim: [-8, 8], equal: false });
        chTh = new W.TimeChart($('lq-th'), { window: 6, minSpan: 10, sym: true, title: '杆子角度 / °', series: [{ label: '角度', color: COL.ORANGE }] });
        chU = new W.TimeChart($('lq-u'), { window: 6, minSpan: 12, sym: true, title: '电机推力 / 牛', series: [{ label: '推力', color: COL.RED }] });
        this.design();
      },
      design() {
        const R = Math.pow(10, sR.get()), Q = LA.diag([sQp.get(), 1, sQt.get(), 1]);
        const res = LA.lqr(Mo.A, Mo.B, Q, R); K = res.K; P = res.P;
        const s = new Mo.ContSim({ x0: [0, 0, 0.15, 0], ctrl: (t, x) => -LA.dot(K, x) }); s.advance(6);
        let Jx = 0, Ju = 0, umax = 0;
        for (let j = 0; j < s.rec.t.length; j++) {
          const x = s.rec.x[j], u = s.rec.u[j];
          Jx += (10 * x[0] * x[0] + x[1] * x[1] + 50 * x[2] * x[2] + x[3] * x[3]) * 0.01;
          Ju += u * u * 0.01; umax = Math.max(umax, Math.abs(u));
        }
        curMetric = { R, Jx, Ju, umax, eig: LA.eig(LA.sub(Mo.A, LA.mul(Mo.B, [K]))) };
        $('lq-um').textContent = umax.toFixed(1) + ' 牛';
      },
      reset() {
        sim = new Mo.ContSim({
          x0: [0, 0, 0.15, 0], half: 2.5,
          ctrl: (t, x, r) => -(K[0] * (x[0] - r) + K[1] * x[1] + K[2] * x[2] + K[3] * x[3]),
        });
        chTh.clear(); chU.clear(); A.clearBadges();
      },
      step(dt) { sim.advance(dt); chTh.push(sim.t, [U.deg(sim.x[2])]); chU.push(sim.t, [sim.u]); },
      frame() {
        U.pose('a', sim.x); U.forceArrow('u', sim.x[0], sim.u, 0.02);
        U.follow(sim.x[0], 0.5, 0.35);
        const V = LA.dot(sim.x, LA.mv(P, sim.x));
        A.hud(`<div class="hcard"><div class="hrow"><span>角度 <b class="c-o">${U.sgn(U.deg(sim.x[2]), 1)}°</b></span><span>推力 <b class="c-r">${U.sgn(sim.u, 1)} 牛</b></span><span>最优代价 <b class="c-g">${V.toFixed(2)}</b></span></div></div>`);
        parPlot.begin(); parPlot.axes({ title: '横轴：偏差代价　纵轴：推力代价', xticks: [0.5, 1, 2, 5], yticks: [2, 5, 10, 20, 50, 100] });
        parPlot.line(SWEEP.map((z) => z.Jx), SWEEP.map((z) => z.Ju), 'rgba(236,240,247,.5)', 2);
        SWEEP.forEach((z) => parPlot.dot(z.Jx, z.Ju, 'rgba(236,240,247,.55)', 4));
        parPlot.dot(Math.max(0.4, Math.min(6, curMetric.Jx)), Math.max(1.5, Math.min(110, curMetric.Ju)), COL.YELLOW, 7, '#000');
        parPlot.text('快但费力', 0.48, 82, COL.RED, { size: 11 });
        parPlot.text('省力但慢', 3.4, 3.2, COL.CYAN, { size: 11 });
        cp.begin(); cp.bg();
        LOCUS.forEach((br) => cp.line(br.map((z) => z.re), br.map((z) => z.im), 'rgba(185,130,255,.55)', 1.8));
        curMetric.eig.forEach((z) => cp.pole(z, COL.GREEN, { r: 7 }));
        chTh.draw(); chU.draw();
      },
      simT: () => sim.t,
    });
  })();
})();

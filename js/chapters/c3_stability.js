/* 稳定性：自由响应、极点位置、能量地形。 */
(function () {
  'use strict';
  const { Model: Mo, LA, W, COL, U } = MC;
  const A = MC.App;
  const $ = (id) => document.getElementById(id);
  const lam = Mo.lam;

  // ================================================================ 自由响应
  (function () {
    let sim, th0, ch, cp, x0, fallT;
    MC.ch({
      id: 'expat', node: 1, nav: '自由响应', title: '自由响应与特征值',
      scene: { tracks: [{ y: 0, half: 1.5 }], carts: [{ name: 'a', y: 0, poles: [[0.6, 0]] }, { name: 'g', y: 0.03, poles: [[0.6, 0]], ghost: true }] },
      cam: { lookat: [0, 0, 0.32], dist: 1.9, az: 90, el: -12 },
      sims: () => ({ a: sim }),
      panel: () => `
        <div class="box">
          <div class="eq tex">\\dot x = A x\\;\\Rightarrow\\; x(t) = e^{At}x(0) = \\sum_i c_i e^{\\lambda_i t} v_i</div>
          <canvas class="chart" id="ex-cp" style="height:165px"></canvas>
          <div class="kv">
            <span class="c-y">零极点（二重）</span><span>小车匀速滑行</span>
            <span class="c-g">负实极点 −${lam.toFixed(2)}</span><span>自行衰减</span>
            <span class="c-r">正实极点 +${lam.toFixed(2)}</span><span>约 ${(Math.LN2 / lam).toFixed(2)} 秒翻倍发散</span>
          </div>
        </div>
        <div class="box"><h3>不加控制放手</h3>
          ${W.slider({ id: 'ex-th', label: '放手角度', min: 0.2, max: 20, step: 0.05, value: 1.15 })}
          <div class="btns"><button class="btn go" id="ex-go">↺ 放手</button></div>
          <canvas class="chart tall" id="ex-c"></canvas>
          <div class="kv"><span>倒下用时</span><b id="ex-ft">—</b></div>
        </div>`,
      enter() {
        th0 = A.slider('ex-th', (v) => v.toFixed(2) + '°', () => A.reset());
        A.btn('ex-go', () => A.reset());
        ch = new W.TimeChart($('ex-c'), { window: 0, xlim: [0, 1.6], ylim: [0, 70], title: '杆子角度 / °', series: [{ label: '真实', color: COL.WHITE, width: 2.5 }, { label: '线性指数', color: COL.CYAN, dash: [6, 4] }] });
        cp = new W.CPlane($('ex-cp'), { xlim: [-6, 6], ylim: [-2, 2] });
      },
      reset() {
        x0 = [0, 0, Mo.rad(th0.get()), 0]; fallT = null;
        sim = new Mo.ContSim({ x0, ctrl: null });
        ch.clear(); A.clearBadges();
      },
      lin(t) { return LA.mv(LA.expm(LA.scale(Mo.A, t)), x0); },
      step(dt) {
        if (sim.t >= 1.6) return;
        sim.advance(dt);
        const xl = this.lin(sim.t);
        ch.push(sim.t, [U.deg(sim.x[2]), U.deg(xl[2])]);
        if (fallT === null && Math.abs(sim.x[2]) >= 1) { fallT = sim.t; A.badge('f', `${fallT.toFixed(2)} 秒倒下`, COL.RED); }
      },
      frame() {
        const xl = this.lin(sim.t); xl[2] = Math.min(Mo.THETA_STOP, xl[2]); xl[0] = Math.max(-1.3, xl[0]);
        U.pose('a', sim.x); U.pose('g', xl);
        $('ex-ft').textContent = fallT === null ? '—' : fallT.toFixed(2) + ' 秒';
        A.hud(`<div class="hcard"><div class="hrow"><span>真实角度 <b>${U.sgn(U.deg(sim.x[2]), 2)}°</b></span><span class="c-c">指数预测 <b>${U.sgn(U.deg(this.lin(sim.t)[2]), 2)}°</b></span></div></div>`);
        ch.draw();
        cp.begin(); cp.bg();
        cp.pole({ re: 0, im: 0 }, COL.YELLOW, { label: '0' });
        cp.pole({ re: lam, im: 0 }, COL.RED, { label: '+' + lam.toFixed(2), bold: true, ring: 'rgba(255,72,72,.6)' });
        cp.pole({ re: -lam, im: 0 }, COL.GREEN, { label: '−' + lam.toFixed(2) });
      },
      simT: () => sim.t,
    });
  })();

  // ================================================================ 极点位置
  (function () {
    let sim, cp, ch, K, poles, open, pre, loopT, lastK;
    const FIX = [-1.6, -2.0];
    const PRE = [
      ['open', '开环发散', null],
      ['real', '左实轴收敛', [-2.5, -3.0]],
      ['cplx', '左复平面衰减', [-0.8, 5]],
      ['axis', '虚轴临界', [0, 5]],
      ['rhp', '右复平面发散', [0.35, 5]],
    ];
    MC.ch({
      id: 'poles', node: 1, nav: '极点位置', title: '极点位置与运动性格',
      scene: { tracks: [{ y: 0, half: 1.5 }], carts: [{ name: 'a', y: 0, poles: [[0.6, 0]] }] },
      cam: { lookat: [0, 0, 0.4], dist: 2.5, az: 90, el: -10 },
      goalLimit: 1.1,
      sims: () => ({ a: sim }),
      panel: () => `
        <div class="box"><h3>拖动黄色极点</h3>
          ${W.seg('po-pre', PRE.map((p) => [p[0], p[1]]), 'real')}
          <canvas class="chart sq" id="po-cp" style="height:260px;touch-action:none"></canvas>
          <canvas class="chart" id="po-c"></canvas>
        </div>`,
      enter() {
        pre = A.seg('po-pre', (k) => this.preset(k));
        cp = new W.CPlane($('po-cp'), { xlim: [-6.5, 2], ylim: [-7, 7] });
        cp.handles = () => (open ? [] : [{ re: poles[0], im: poles[1] }]);
        cp.onDrag = (h, re, im) => { this.setPoles(Math.max(-6, Math.min(1.5, re)), Math.max(0, Math.min(6.8, Math.abs(im)))); pre.set(null); };
        cp.onDragEnd = () => A.reset();
        cp.cv.addEventListener('pointerdown', () => { if (open && !cp.drag) { open = false; this.setPoles(-2.5, 0); pre.set(null); A.reset(); } });
        ch = new W.TimeChart($('po-c'), { window: 6, minSpan: 8, sym: true, title: '杆子角度 / °', series: [{ label: '角度', color: COL.ORANGE }] });
        this.preset('real');
      },
      preset(k) {
        const p = PRE.find((q) => q[0] === k); open = !p[2];
        if (!open) this.setPoles(p[2][0], p[2][1]); else { K = [0, 0, 0, 0]; poles = [lam, 0]; }
        A.reset();
      },
      setPoles(re, im) {
        if (im < 0.12) im = 0;
        poles = [re, im];
        const P = im ? [{ re, im }, { re, im: -im }, ...FIX] : [re, re - 0.5, ...FIX];
        K = LA.place(Mo.A, Mo.B, P);
      },
      reset() {
        const Kc = K.slice(); lastK = Kc;
        sim = new Mo.ContSim({ x0: [0, 0, 0.08, 0], ctrl: (t, x, r) => -(Kc[0] * (x[0] - r) + Kc[1] * x[1] + Kc[2] * x[2] + Kc[3] * x[3]), half: 1.5 });
        loopT = 0; ch.clear(); A.clearBadges();
      },
      step(dt) {
        sim.advance(dt); ch.push(sim.t, [U.deg(sim.x[2])]);
        if (sim.fallen) A.badge('f', '失稳倒下', COL.RED);
        if ((sim.fallen && sim.t - sim.fallT > 1.5) || sim.hitEnd) { loopT += dt; if (loopT > 0.8) A.reset(); }
      },
      frame() {
        U.pose('a', sim.x); U.forceArrow('u', sim.x[0], sim.u, 0.03);
        const ev = LA.eig(LA.sub(Mo.A, LA.mul(Mo.B, [lastK])));
        const st = ev.every((z) => z.re < -1e-6) ? ['渐近稳定', COL.GREEN] : ev.some((z) => z.re > 1e-6) ? ['不稳定', COL.RED] : ['临界稳定', COL.YELLOW];
        A.hud(`<div class="hcard" style="border-color:${st[1]}"><h4 style="color:${st[1]}">${st[0]}</h4><div class="hrow"><span>角度 <b class="c-o">${U.sgn(U.deg(sim.x[2]), 2)}°</b></span><span>推力 <b class="c-r">${U.sgn(sim.u, 1)} 牛</b></span></div></div>`);
        ch.draw();
        cp.begin(); cp.bg();
        ev.forEach((z) => {
          const main = !open && Math.abs(z.re - poles[0]) < 1e-3 && (Math.abs(Math.abs(z.im) - poles[1]) < 1e-3 || (poles[1] === 0 && Math.abs(z.re - poles[0]) < 1e-3));
          cp.pole(z, main ? COL.YELLOW : z.re > 1e-6 ? COL.RED : COL.WHITE, { ring: main ? 'rgba(255,214,70,.5)' : null, bold: true });
        });
        const c = cp.ctx; c.font = '11px ' + MC.FONT; c.fillStyle = COL.GREEN; c.textAlign = 'left'; c.fillText('稳定收敛 ←', cp.x0 + 6, cp.y1 - 8);
        c.fillStyle = COL.RED; c.textAlign = 'right'; c.fillText('→ 失稳发散', cp.x1 - 6, cp.y1 - 8);
      },
      simT: () => sim.t,
    });
  })();

  // ================================================================ 能量地形
  (function () {
    let sim, kind, k1s, k2s, chV, P;
    const LY = Mo.LY, PIV = 0.95, PX = -1.0;
    const RNG = { hang: [1.2, 6], up: [1.2, 6], ctrl: [0.6, 4] };
    const X0 = { hang: [1.0, 0], up: [0.05, 0], ctrl: [0.5, 0] };
    function Vf(k) { return k === 'ctrl' ? (th, om) => P[0][0] * th * th + 2 * P[0][1] * th * om + P[1][1] * om * om : (th, om) => LY.V(k, th, om); }
    MC.ch({
      id: 'lyap', node: 1, nav: '能量地形', title: '李雅普诺夫能量视角',
      scene: { tracks: [], carts: [], pendulum: { x: PX, y: 0, pivotZ: PIV } },
      cam: { lookat: [-0.15, 0.3, 0.55], dist: 3.1, az: 72, el: -22 },
      sims: () => ({ pend: sim }),
      panel: () => `
        <div class="box">
          ${W.seg('ly-k', [['hang', '下垂阻尼'], ['up', '倒立开环'], ['ctrl', '倒立加反馈']], 'hang')}
          <div id="ly-ctl" style="display:none">
            <div class="eq tex">\\tau = -k_1\\,\\theta - k_2\\,\\dot\\theta</div>
            ${W.slider({ id: 'ly-k1', label: '角度刚度', min: 0.4, max: 8, step: 0.1, value: 4 })}
            ${W.slider({ id: 'ly-k2', label: '阻尼系数', min: 0, max: 2, step: 0.05, value: 0.6 })}
            <div class="matrow" id="ly-P"></div>
          </div>
          <canvas class="chart" id="ly-v"></canvas>
        </div>
        <div class="box">
          <div class="eq tex">V(0)=0,\\quad V(x)>0,\\quad \\dot V(x)<0</div>
          <div class="eq tex">V = x^{\\mathsf T}P\\,x,\\qquad A^{\\mathsf T}P + PA = -Q</div>
        </div>`,
      enter() {
        kind = A.seg('ly-k', () => { this.build(); A.reset(); });
        const up = () => { LY.k1 = k1s.get(); LY.k2 = k2s.get(); this.build(); };
        k1s = A.slider('ly-k1', (v) => v.toFixed(1), up); k2s = A.slider('ly-k2', (v) => v.toFixed(2), up);
        LY.k1 = 4; LY.k2 = 0.6;
        chV = new W.TimeChart($('ly-v'), { window: 8, minSpan: 0.05, title: '能量变化', series: [{ label: '能量', color: COL.YELLOW }] });
        this.build();
      },
      leave() { LY.k1 = 4; LY.k2 = 0.6; },
      build() {
        const k = kind.get();
        $('ly-ctl').style.display = k === 'ctrl' ? '' : 'none';
        const m = Mo.m, l = Mo.l, g = Mo.g;
        const A2 = [[0, 1], [g / l - LY.k1 / (m * l * l), -LY.k2 / (m * l * l)]];
        const stable = LA.eig(A2).every((z) => z.re < 0);
        P = stable ? LA.lyap(A2, LA.eye(2)) : [[g / l - LY.k1 / (m * l * l) < 0 ? 1 : -1, 0], [0, 0.05]];
        if (k === 'ctrl') A.tex('ly-P', `P=${U.texMat(P, 3)}`);
        const r = RNG[k];
        A.S.setSurface(Vf(k), { rth: r[0], rom: r[1], c: [0.45, 0.25, 0.02], sx: 0.75, sy: 0.75, sz: 0.85, cmap: k === 'up' ? MC.cmap.magma : MC.cmap.viridis });
      },
      reset() { sim = new Mo.PendSim(kind.get(), X0[kind.get()]); chV.clear(); if (A.S.surface) A.S.surface.tr.clear(); },
      step(dt) {
        sim.advance(dt);
        chV.push(sim.t, [Vf(kind.get())(sim.x[0], sim.x[1])]);
        if (kind.get() === 'up' && Math.abs(sim.x[0]) >= 1.2 && sim.t > 3.5) this.reset();
      },
      frame() {
        const k = kind.get(), th = sim.x[0], om = sim.x[1];
        A.S.setPendulum(k === 'hang' ? Math.PI + th : th);
        A.S.setBall(th, om, true);
        const V = Vf(k)(th, om);
        A.label('lb', [PX, 0, k === 'hang' ? PIV + 0.16 : 0.22], k === 'hang' ? '下垂单摆' : '倒立摆', COL.FG);
        A.label('sf', [0.45, 0.25, 0.95], '能量曲面', COL.YELLOW);
        A.hud(`<div class="hcard"><div class="hrow"><span>角度 <b>${U.sgn(U.deg(th), 1)}°</b></span><span>角速度 <b>${U.sgn(U.deg(om), 0)}°/秒</b></span><span class="c-y">能量 <b>${V.toFixed(3)}</b></span></div></div>`);
        chV.draw();
      },
      simT: () => sim.t,
    });
  })();
})();

/* 状态空间：状态向量、线性化、系统矩阵。 */
(function () {
  'use strict';
  const { Model: Mo, LA, W, COL, U } = MC;
  const A = MC.App;
  const $ = (id) => document.getElementById(id);
  const K0 = Mo.K0;

  // ================================================================ 状态向量
  (function () {
    let sim, auto, chP, ph, lastSwitch, back, phase;
    const HALF = 1.6;
    MC.ch({
      id: 'state', node: 0, nav: '状态向量', title: '状态向量',
      scene: { tracks: [{ y: 0, half: HALF }], carts: [{ name: 'a', y: 0, poles: [[0.6, 0]] }] },
      cam: { lookat: [0, 0, 0.30], dist: 3.1, az: 90, el: -17 },
      goalLimit: 1.25, showGoalZero: true,
      sims: () => ({ a: sim }),
      panel: () => `
        <div class="box">
          <div class="eq tex">x=\\begin{bmatrix}p\\\\ \\dot p\\\\ \\theta\\\\ \\dot\\theta\\end{bmatrix},\\qquad \\dot x = f(x,\\,u)</div>
          <label class="cap"><input type="checkbox" id="st-auto" checked> 自动往返（单击轨道可手动设目标）</label>
          <div id="st-bars"></div>
        </div>
        <div class="box">
          <canvas class="chart" id="st-p"></canvas>
          <canvas class="chart tall" id="st-ph"></canvas>
        </div>`,
      enter() {
        auto = $('st-auto');
        chP = new W.TimeChart($('st-p'), { window: 10, ylim: [-1.5, 1.5], title: '小车位置 / 米', series: [{ label: '目标', color: COL.YELLOW, dash: [5, 4] }, { label: '位置', color: COL.ORANGE }] });
        ph = new W.Plot2D($('st-ph'), { xlim: [-30, 30], ylim: [-150, 150], pad: [44, 12, 22, 24] });
      },
      reset() {
        lastSwitch = 0; back = null; phase = [];
        sim = new Mo.ContSim({
          x0: [-0.8, 0, 0, 0], ref: -0.8, umax: 30,
          ctrl: (t, x, r) => -(K0[0] * (x[0] - r) + K0[1] * x[1] + K0[2] * x[2] + K0[3] * x[3]),
        });
        chP.clear();
      },
      setRef(r) {
        const old = sim.ref;
        sim.ref = Math.max(-1.25, Math.min(1.25, r)); lastSwitch = sim.t;
        back = { dir: Math.sign(sim.ref - old), p0: sim.x[0], ext: 0, t: sim.t };
      },
      click(pt) { auto.checked = false; this.setRef(pt[0]); },
      step(dt) {
        if (auto.checked && sim.t - lastSwitch >= 5) this.setRef(sim.ref < 0 ? 0.8 : -0.8);
        sim.advance(dt);
        if (back && sim.t - back.t < 1.5) back.ext = Math.max(back.ext, -back.dir * (sim.x[0] - back.p0));
        chP.push(sim.t, [sim.ref, sim.x[0]]);
        phase.push([U.deg(sim.x[2]), U.deg(sim.x[3])]); if (phase.length > 700) phase.shift();
      },
      frame() {
        const x = sim.x;
        U.pose('a', x); U.forceArrow('u', x[0], sim.u, 0.025);
        U.stateBars('st-bars', x);
        if (back && back.ext > 0.01 && sim.t - back.t < 1.3) A.label('back', [x[0], 0, 0.02], `先反向退 ${(back.ext * 100).toFixed(0)} 厘米`, COL.YELLOW, -28);
        A.hud(`<div class="hcard"><div class="hrow"><span>位置 <b class="c-o">${U.sgn(x[0])} 米</b></span><span>角度 <b class="c-o">${U.sgn(U.deg(x[2]), 1)}°</b></span><span>推力 <b class="c-r">${U.sgn(sim.u, 1)} 牛</b></span></div></div>`);
        chP.draw();
        ph.begin(); ph.axes({ title: '相平面：角度（°）— 角速度（°/秒）' });
        ph.line(phase.map((q) => q[0]), phase.map((q) => q[1]), 'rgba(255,214,70,.75)', 2);
        ph.dot(U.deg(x[2]), U.deg(x[3]), COL.ORANGE, 6, '#000');
      },
      simT: () => sim.t,
    });
  })();

  // ================================================================ 线性化
  (function () {
    let sim, th0, mode, ch, sc, x0, Acl, maxErr;
    MC.ch({
      id: 'model', node: 0, nav: '线性化', title: '建模与线性化',
      scene: { tracks: [{ y: 0, half: 2.5 }], carts: [{ name: 'a', y: 0, poles: [[0.6, 0]] }, { name: 'g', y: 0.03, poles: [[0.6, 0]], ghost: true }] },
      cam: { lookat: [0, 0, 0.4], dist: 2.5, az: 90, el: -10 },
      goalLimit: 1.8,
      sims: () => ({ a: sim }),
      panel: () => `
        <div class="box">
          <div class="eq tex">(M+m)\\,\\ddot p + m l\\,(\\ddot\\theta\\cos\\theta - \\dot\\theta^{2}\\sin\\theta) = u</div>
          <div class="eq tex">l\\,\\ddot\\theta + \\ddot p\\cos\\theta - g\\sin\\theta = 0</div>
          <div class="eq tex" style="color:var(--cyan)">\\theta\\text{ 很小时}\\;\\Rightarrow\\;\\dot x = Ax + Bu</div>
          <canvas class="chart" id="md-sin"></canvas>
        </div>
        <div class="box"><h3>非线性真车与线性预测</h3>
          ${W.seg('md-mode', [['fb', '有反馈控制'], ['free', '不加控制']], 'fb')}
          ${W.slider({ id: 'md-th', label: '初始角度', min: 1, max: 55, step: 0.5, value: 1.15 })}
          <div class="btns"><button class="btn" data-th="1.15">小角 1.15°</button><button class="btn" data-th="15">中角 15°</button><button class="btn" data-th="40">大角 40°</button><button class="btn go" id="md-go">↺ 放手</button></div>
          <canvas class="chart tall" id="md-c"></canvas>
          <div class="kv"><span>最大角度偏差</span><b id="md-err">—</b></div>
        </div>`,
      enter() {
        th0 = A.slider('md-th', (v) => v.toFixed(2) + '°', () => A.reset());
        mode = A.seg('md-mode', () => A.reset());
        document.querySelectorAll('[data-th]').forEach((b) => b.addEventListener('click', () => th0.set(+b.dataset.th, true)));
        A.btn('md-go', () => A.reset());
        ch = new W.TimeChart($('md-c'), { window: 0, xlim: [0, 3], minSpan: 2, title: '杆子角度 / °', series: [{ label: '非线性真车', color: COL.WHITE, width: 2.5 }, { label: '线性预测', color: COL.CYAN, dash: [6, 4] }] });
        sc = new W.Plot2D($('md-sin'), { xlim: [0, 90], ylim: [0, 1.6], pad: [36, 10, 22, 24] });
      },
      reset() {
        const fb = mode.get() === 'fb';
        x0 = [0, 0, Mo.rad(th0.get()), 0]; maxErr = 0;
        Acl = fb ? LA.sub(Mo.A, LA.mul(Mo.B, [K0])) : Mo.A;
        sim = new Mo.ContSim({ x0, half: 2.5, ctrl: fb ? (t, x, r) => -(K0[0] * (x[0] - r) + K0[1] * x[1] + K0[2] * x[2] + K0[3] * x[3]) : null });
        ch.opt.xlim = [0, fb ? 3 : 1.6]; ch.clear();
        ch.opt.ylim = fb ? null : [-5, 90];
      },
      lin(t) { return LA.mv(LA.expm(LA.scale(Acl, t)), x0); },
      step(dt) {
        sim.advance(dt);
        if (sim.t <= ch.opt.xlim[1]) {
          const xl = this.lin(sim.t);
          if (!sim.fallen) maxErr = Math.max(maxErr, Math.abs(xl[2] - sim.x[2]));
          ch.push(sim.t, [U.deg(sim.x[2]), U.deg(xl[2])]);
        }
      },
      frame() {
        const xl = this.lin(Math.min(sim.t, ch.opt.xlim[1])), xs = xl.slice();
        xs[2] = Math.max(-Mo.THETA_STOP, Math.min(Mo.THETA_STOP, xs[2])); xs[0] = Math.max(-2.3, Math.min(2.3, xs[0]));
        U.pose('a', sim.x); U.pose('g', xs);
        A.label('ra', A.S.bobPos('a'), '真实', COL.WHITE, 14);
        A.label('rg', A.S.bobPos('g'), '线性预测', COL.CYAN, 14);
        $('md-err').textContent = U.deg(maxErr).toFixed(maxErr < 0.01 ? 4 : 2) + '°';
        A.hud(`<div class="hcard"><div class="hrow"><span>真实角度 <b>${U.sgn(U.deg(sim.x[2]), 2)}°</b></span><span class="c-c">线性预测 <b>${U.sgn(U.deg(xl[2]), 2)}°</b></span></div></div>`);
        ch.draw();
        sc.begin(); sc.axes({ title: '小角线性近似误差', xfmt: (v) => v + '°' });
        const th = Array.from({ length: 91 }, (_, i) => i);
        sc.line(th, th.map((d) => Mo.rad(d)), COL.CYAN, 2, [5, 4]); sc.line(th, th.map((d) => Math.sin(Mo.rad(d))), COL.WHITE, 2);
        const d0 = th0.get(); sc.vline(d0, COL.YELLOW, [3, 3], `${d0}° 误差 ${((Mo.rad(d0) / Math.sin(Mo.rad(d0)) - 1) * 100).toFixed(1)}%`);
        sc.legend([{ label: '线性近似', color: COL.CYAN, dash: [5, 4] }, { label: '正弦曲线', color: COL.WHITE }], sc.x1, sc.y0 + 26);
      },
      simT: () => sim.t,
    });
  })();

  // ================================================================ 系统矩阵
  (function () {
    let sim, par, demo, sens, sM, sm, sl, lastCfg;
    const sensC = { p: [1, 0, 0, 0], th: [0, 0, 1, 0] };
    MC.ch({
      id: 'abc', node: 0, nav: '系统矩阵', title: '系统矩阵的物理角色',
      scene: { tracks: [{ y: 0, half: 2.5 }], carts: [{ name: 'a', y: 0, poles: [[0.6, 0]] }] },
      cam: { lookat: [0, 0, 0.4], dist: 2.6, az: 90, el: -10 },
      goalLimit: 1.8,
      sims: () => ({ a: sim }),
      panel: () => `
        <div class="box">
          <div class="eq tex">\\dot x = A x + B u,\\qquad y = C x + D u</div>
          ${W.seg('abc-demo', [['A', '系统天性'], ['B', '执行器抓手'], ['C', '传感器窗户']], 'A')}
          <div id="abc-mats" class="matrow"></div>
          <div id="abc-sens" style="display:none">${W.seg('abc-c', [['p', '只测位置'], ['th', '只测角度'], ['pth', '位置与角度']], 'p')}</div>
          <div class="btns" id="abc-btns"></div>
        </div>
        <div class="box"><h3>物理参数</h3>
          ${W.slider({ id: 'abc-M', label: '小车质量', min: 0.3, max: 3, step: 0.1, value: 1 })}
          ${W.slider({ id: 'abc-m', label: '摆球质量', min: 0.05, max: 1, step: 0.05, value: 0.2 })}
          ${W.slider({ id: 'abc-l', label: '摆杆长度', min: 0.2, max: 1.2, step: 0.05, value: 0.6 })}
          <div class="kv"><span>发散速率</span><b id="abc-lam"></b><span>偏差翻倍用时</span><b id="abc-dbl"></b></div>
        </div>`,
      enter() {
        par = { M: 1, m: 0.2, l: 0.6 }; lastCfg = 0.6;
        const up = () => {
          par = { M: sM.get(), m: sm.get(), l: sl.get() };
          if (par.l !== lastCfg) { lastCfg = par.l; A.S.configure({ tracks: [{ y: 0, half: 2.5 }], carts: [{ name: 'a', y: 0, poles: [[par.l, 0]] }] }); }
          this.show(); A.reset();
        };
        sM = A.slider('abc-M', (v) => v.toFixed(1) + ' 千克', up);
        sm = A.slider('abc-m', (v) => v.toFixed(2) + ' 千克', up);
        sl = A.slider('abc-l', (v) => v.toFixed(2) + ' 米', up);
        demo = A.seg('abc-demo', () => { this.show(); A.reset(); });
        sens = A.seg('abc-c', () => this.show());
        this.show();
      },
      leave() { A.S.configure({}); },
      lin() { return Mo.lin(par.M, par.m, par.l); },
      show() {
        const { A: Am, B } = this.lin(), d = demo.get();
        const C = d === 'C' && sens.get() === 'pth' ? [[1, 0, 0, 0], [0, 0, 1, 0]] : [d === 'C' ? sensC[sens.get()] : [1, 0, 0, 0]];
        const hA = d === 'A' ? (i, j) => (i === 3 && j === 2 ? '#ffd646' : i === 1 && j === 2 ? '#ff9628' : null) : null;
        const hB = d === 'B' ? (i) => (i === 1 ? '#ffd646' : i === 3 ? '#ff4848' : null) : null;
        const hC = d === 'C' ? (i, j) => (C[i][j] ? '#3cdcf0' : null) : null;
        $('abc-mats').innerHTML = '<span id="tA"></span><span id="tB"></span><span id="tC"></span>';
        A.tex('tA', 'A=' + U.texMat(Am, 2, hA)); A.tex('tB', 'B=' + U.texMat(B, 2, hB)); A.tex('tC', 'C=' + U.texMat(C, 0, hC));
        $('abc-sens').style.display = d === 'C' ? '' : 'none';
        const gA = ((par.M + par.m) * 9.81) / (par.M * par.l);
        $('abc-btns').innerHTML = d === 'B'
          ? '<button class="btn act" id="abc-push">按住：向右推 1 牛</button><button class="btn act" id="abc-push10">脉冲推 10 牛</button><button class="btn go" id="abc-rel">↺ 扶正</button>'
          : '<button class="btn go" id="abc-rel">↺ 重放</button>';
        const pb = $('abc-push');
        if (pb) { const on = () => (this.hold = 1), off = () => (this.hold = 0); pb.addEventListener('pointerdown', on); pb.addEventListener('pointerup', off); pb.addEventListener('pointerleave', off); }
        A.btn('abc-push10', () => sim.push(10, 0.1));
        A.btn('abc-rel', () => A.reset());
        const lam = Math.sqrt(gA);
        $('abc-lam').textContent = lam.toFixed(2) + ' /秒';
        $('abc-dbl').textContent = (Math.LN2 / lam).toFixed(2) + ' 秒';
      },
      reset() {
        this.hold = 0; const d = demo.get(), L = this.lin(), K = LA.lqr(L.A, L.B, Mo.Q0, Mo.R0).K;
        sim = new Mo.ContSim({
          x0: [0, 0, d === 'A' ? Mo.rad(2) : d === 'C' ? 0.05 : 0, 0], half: 2.5, par,
          ctrl: d === 'C' ? (t, x, r) => -(K[0] * (x[0] - r) + K[1] * x[1] + K[2] * x[2] + K[3] * x[3]) : () => (this.hold ? 1 : 0),
        });
        A.clearBadges();
      },
      step(dt) { sim.advance(dt); if (sim.fallen) A.badge('f', demo.get() === 'A' ? `重力拉倒（${sim.fallT.toFixed(2)} 秒）` : '杆子朝推力反方向倾倒', COL.RED); },
      frame() {
        const x = sim.x, d = demo.get(), F = sim.f;
        A.S.setCart('a', x[0], [x[2]]); U.forceArrow('u', x[0], F, d === 'B' ? 0.25 : 0.03);
        U.follow(x[0], 0.7, 0.4);
        let h = `<div class="hcard"><div class="hrow"><span>角度 <b class="c-o">${U.sgn(U.deg(x[2]), 1)}°</b></span><span>位置 <b class="c-o">${U.sgn(x[0])} 米</b></span><span>推力 <b class="c-r">${U.sgn(F, 1)} 牛</b></span></div>`;
        if (d === 'C') {
          const s = sens.get();
          h += `<div class="c-c">传感器读数：${s !== 'th' ? `位置 <b>${U.sgn(x[0], 3)} 米</b>　` : ''}${s !== 'p' ? `角度 <b>${U.sgn(U.deg(x[2]), 2)}°</b>` : ''}</div>`;
        }
        A.hud(h + '</div>');
      },
      simT: () => sim.t,
    });
  })();
})();

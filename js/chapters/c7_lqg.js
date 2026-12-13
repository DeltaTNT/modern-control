/* 分离·合体：分离原理、单传感实战。 */
(function () {
  'use strict';
  const { Model: Mo, LA, W, COL, U } = MC;
  const A = MC.App;
  const $ = (id) => document.getElementById(id);

  function augPoles(K, L) {
    const M11 = LA.sub(Mo.Ad, LA.mul(Mo.Bd, [K]));
    const M12 = LA.mul(Mo.Bd, [K]);
    const M22 = LA.sub(Mo.Ad, LA.mul(LA.col(L), Mo.C_P));
    return Mo.d2cPoles(LA.block([[M11, M12], [LA.zeros(4, 4), M22]]));
  }

  // ================================================================ 分离原理
  (function () {
    let sim, sR, sObs, obsMode, cp, ch, K, L, eK, eL, eAug;
    MC.ch({
      id: 'separation', node: 5, nav: '分离原理', title: '分离原理',
      scene: { tracks: [{ y: 0, half: 2.0 }], carts: [{ name: 'a', y: 0, poles: [[0.6, 0]] }, { name: 'g', y: 0.03, poles: [[0.6, 0]], ghost: true }] },
      cam: { lookat: [0, 0, 0.34], dist: 2.5, az: 90, el: -12 },
      goalLimit: 1.5,
      sims: () => ({ a: sim }),
      panel: () => `
        <div class="box">
          <svg viewBox="0 0 380 112" style="width:100%;height:auto;display:block">
            <defs><marker id="m-sp-c" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M0,1 L9,5 L0,9 z" fill="#3cdcf0"/></marker>
              <marker id="m-sp-r" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M0,1 L9,5 L0,9 z" fill="#ff4848"/></marker></defs>
            <rect x="44" y="10" width="110" height="40" rx="8" fill="#1f283a" stroke="#ff9628" stroke-width="2"/>
            <text x="99" y="35" text-anchor="middle" fill="#ff9628" font-size="13" font-weight="700">倒立摆小车</text>
            <line x1="154" y1="30" x2="216" y2="30" stroke="#3cdcf0" stroke-width="2.2" marker-end="url(#m-sp-c)"/>
            <text x="185" y="21" text-anchor="middle" fill="#3cdcf0" font-size="10.5">位置测量</text>
            <rect x="220" y="10" width="124" height="40" rx="8" fill="#1f283a" stroke="#3cdcf0" stroke-width="2"/>
            <text x="282" y="35" text-anchor="middle" fill="#3cdcf0" font-size="12.5" font-weight="700">幽灵观测器</text>
            <polyline points="344,30 364,30 364,86 238,86" fill="none" stroke="#3cdcf0" stroke-width="2"/>
            <rect x="142" y="68" width="96" height="36" rx="7" fill="#1f283a" stroke="#ffd646" stroke-width="2"/>
            <text x="190" y="91" text-anchor="middle" fill="#ffd646" font-size="13" font-weight="700">状态反馈</text>
            <polyline points="142,86 20,86 20,30 40,30" fill="none" stroke="#ff4848" stroke-width="2.2" marker-end="url(#m-sp-r)"/>
            <text x="82" y="103" text-anchor="middle" fill="#ff4848" font-size="11.5" font-weight="700">按估计发力</text>
          </svg>
          <div class="eq tex">\\frac{d}{dt}\\begin{bmatrix}x\\\\e\\end{bmatrix}=\\begin{bmatrix}A-BK & BK\\\\ \\textcolor{#28d28c}{\\mathbf{0}} & A-LC\\end{bmatrix}\\begin{bmatrix}x\\\\e\\end{bmatrix}</div>
        </div>
        <div class="box"><h3>独立调节：极点互不干扰</h3>
          ${W.slider({ id: 'sp-r', label: '控制器省力权', min: -2, max: 1, step: 0.1, value: -1 })}
          ${W.seg('sp-om', [['kf', '卡尔曼观测'], ['pole', '手动极点']], 'kf')}
          <div id="sp-ow" style="display:none">${W.slider({ id: 'sp-a', label: '观测器速度', min: 0.5, max: 2.0, step: 0.1, value: 1.0 })}</div>
          <canvas class="chart sq" id="sp-cp" style="height:220px"></canvas>
          <p class="cap"><span class="c-o">橙叉</span> 控制器极点 · <span class="c-c">青叉</span> 观测器极点 · <span style="color:#fff">白圈</span> 联合闭环极点</p>
          <canvas class="chart" id="sp-ch"></canvas>
        </div>`,
      enter() {
        const up = () => { this.design(); A.reset(); };
        sR = A.slider('sp-r', (v) => { const r = Math.pow(10, v); return r < 1 ? r.toFixed(2) : r.toFixed(1); }, up);
        obsMode = A.seg('sp-om', (k) => { $('sp-ow').style.display = k === 'pole' ? '' : 'none'; up(); });
        sObs = A.slider('sp-a', (v) => v.toFixed(1) + '倍', up);
        cp = new W.CPlane($('sp-cp'), { xlim: [-18, 1.5], ylim: [-7, 7], equal: false });
        ch = new W.TimeChart($('sp-ch'), { window: 8, minSpan: 10, sym: true, title: '杆子角度 / °', series: [{ label: '真实', color: COL.ORANGE }, { label: '估计', color: COL.CYAN, dash: [5, 3] }] });
        this.design();
      },
      design() {
        const R = Math.pow(10, sR.get());
        K = LA.lqr(Mo.A, Mo.B, Mo.Q0, R).K;
        L = obsMode.get() === 'kf' ? Mo.L_kf : Mo.obsGainPlace([-6, -7, -8, -9].map((v) => v * sObs.get()));
        eK = Mo.d2cPoles(LA.sub(Mo.Ad, LA.mul(Mo.Bd, [K])));
        eL = Mo.obsPoles(L);
        eAug = augPoles(K, L);
      },
      reset() {
        sim = new Mo.ObsSim({ x0: [0, 0, 0.08, 0], xh0: [0, 0, -0.02, 0], K, L, noise: false, useHat: true, half: 2.0 });
        ch.clear(); A.clearBadges();
      },
      step(dt) {
        sim.advance(dt); ch.push(sim.t, [U.deg(sim.x[2]), U.deg(sim.xh[2])]);
        if (sim.fallen) A.badge('f', '偏差过大失稳', COL.RED);
      },
      frame() {
        const xh = sim.xh.slice(); xh[2] = Math.max(-Mo.THETA_STOP, Math.min(Mo.THETA_STOP, xh[2]));
        U.pose('a', sim.x); U.pose('g', xh); U.forceArrow('u', sim.x[0], sim.u, 0.025);
        U.follow(sim.x[0], 0.5, 0.34);
        A.hud(`<div class="hcard"><div class="hrow"><span class="c-o">真实角度 <b>${U.sgn(U.deg(sim.x[2]), 1)}°</b></span><span class="c-c">幽灵估计 <b>${U.sgn(U.deg(sim.xh[2]), 1)}°</b></span><span>推力 <b class="c-r">${U.sgn(sim.u, 1)} 牛</b></span></div></div>`);
        cp.begin(); cp.bg();
        eAug.forEach((z) => cp.pole(z, COL.WHITE, { shape: 'o', r: 10 }));
        eK.forEach((z) => cp.pole(z, COL.ORANGE, { r: 6 }));
        eL.forEach((z) => cp.pole(z, COL.CYAN, { r: 6 }));
        ch.draw();
      },
      simT: () => sim.t,
    });
  })();

  // ================================================================ 单传感实战
  (function () {
    let mode, s1, s2, sTap, sNoise, chTh, chP, maxTh, autoDone;
    MC.ch({
      id: 'lqg', node: 5, nav: '单传感实战', title: '单传感合体实战与对照',
      scene: { tracks: [{ y: 0, half: 2.5 }], carts: [{ name: 'a', y: 0, poles: [[0.6, 0]] }, { name: 'g', y: 0.03, poles: [[0.6, 0]], ghost: true }] },
      cam: { lookat: [0, 0, 0.36], dist: 2.6, az: 90, el: -11 },
      goalLimit: 1.8,
      sims: () => (mode && mode.get() === 'cmp' ? { a1: s1, a2: s2 } : { a: s1 }),
      panel: () => `
        <div class="box">
          <div class="eq tex">u = -K\\hat x</div>
          ${W.seg('lq-m', [['demo', '单车实战'], ['cmp', '重拍对照：仅测位置与全状态']], 'demo')}
          ${W.slider({ id: 'lqg-tap', label: '拍打力度', min: 0.2, max: 1.4, step: 0.05, value: 0.5 })}
          ${W.slider({ id: 'lqg-nv', label: '测量噪声', min: 0.5, max: 6.0, step: 0.5, value: 2.0 })}
          <div class="btns"><button class="btn act" id="lqg-hit">拍一下杆子</button><button class="btn go" id="lqg-re">↺ 重做</button></div>
        </div>
        <div class="box">
          <canvas class="chart tall" id="lqg-th"></canvas>
          <canvas class="chart" id="lqg-p"></canvas>
        </div>`,
      enter() {
        sTap = A.slider('lqg-tap', (v) => v.toFixed(2));
        sNoise = A.slider('lqg-nv', (v) => v.toFixed(1) + ' 毫米', () => A.reset());
        mode = A.seg('lq-m', (k) => { sTap.set(k === 'demo' ? 0.5 : 1.0, false); this.switchMode(); });
        A.btn('lqg-hit', () => { const d = sTap.get(); s1.tap(d); if (s2) s2.tap(d); });
        A.btn('lqg-re', () => A.reset());
        this.switchMode();
      },
      switchMode() {
        const cmp = mode.get() === 'cmp';
        if (!cmp) {
          A.S.configure({ tracks: [{ y: 0, half: 2.5 }], carts: [{ name: 'a', y: 0, poles: [[0.6, 0]] }, { name: 'g', y: 0.03, poles: [[0.6, 0]], ghost: true }] });
          A.S.setCamera({ lookat: [0, 0, 0.36], dist: 2.6, az: 90, el: -11 });
          chTh = new W.TimeChart($('lqg-th'), { window: 10, ylim: [-30, 30], title: '杆子倾角 / °', series: [{ label: '真实', color: COL.ORANGE, width: 2.5 }, { label: '幽灵估计', color: COL.CYAN }] });
          chP = new W.TimeChart($('lqg-p'), { window: 10, ylim: [-2, 2], title: '小车位置与测量 / 米', series: [{ label: '带噪测量', color: COL.CYAN, dots: true, r: 2.2 }, { label: '真实位置', color: COL.ORANGE, width: 2 }] });
        } else {
          A.S.configure({
            tracks: [{ y: -0.45, half: 5.0 }, { y: 0.45, half: 5.0 }],
            carts: [
              { name: 'a1', y: -0.45, poles: [[0.6, 0]], accent: [1, 0.28, 0.28] }, { name: 'g1', y: -0.42, poles: [[0.6, 0]], ghost: true },
              { name: 'a2', y: 0.45, poles: [[0.6, 0]], accent: [0.16, 0.82, 0.55], bob: [0.16, 0.82, 0.55] },
            ],
          });
          A.S.setCamera({ lookat: [0, 0, 0.35], dist: 3.1, az: 78, el: -20 });
          chTh = new W.TimeChart($('lqg-th'), { window: 6, ylim: [-90, 90], title: '重拍倾角对照 / °', series: [{ label: '仅测位置', color: COL.RED, width: 2.5 }, { label: '全状态反馈', color: COL.GREEN, width: 2.5 }] });
          chP = new W.TimeChart($('lqg-p'), { window: 6, ylim: [-3, 3], title: '小车位置对照 / 米', series: [{ label: '仅测位置', color: COL.RED }, { label: '全状态反馈', color: COL.GREEN }] });
        }
        A.reset();
      },
      reset() {
        const cmp = mode.get() === 'cmp', sigV = sNoise.get() / 1000;
        const Lkf = Mo.kalmanGain(Mo.SIG_W, sigV);
        autoDone = false; maxTh = [0, 0]; chTh.clear(); chP.clear(); A.clearBadges();
        if (!cmp) {
          s1 = new Mo.ObsSim({ x0: [0, 0, 0.05, 0], xh0: [0, 0, 0, 0], L: Lkf, noise: true, useHat: true, seed: 5, sigV, half: 2.5 });
          s2 = null;
        } else {
          s1 = new Mo.ObsSim({ x0: [0, 0, 0, 0], xh0: [0, 0, 0, 0], L: Lkf, noise: true, useHat: true, seed: 5, sigV, half: 5.0 });
          s2 = new Mo.ObsSim({ x0: [0, 0, 0, 0], xh0: [0, 0, 0, 0], L: Lkf, noise: true, useHat: false, seed: 5, sigV, half: 5.0 });
        }
      },
      step(dt) {
        const cmp = mode.get() === 'cmp', tapT = cmp ? 1.0 : 3.0;
        if (!autoDone && s1.t >= tapT - 0.005) {
          const d = sTap.get(); s1.tap(d); if (s2) s2.tap(d); autoDone = true;
          chTh.mark(s1.t, '拍一下', COL.RED);
        }
        s1.advance(dt); maxTh[0] = Math.max(maxTh[0], Math.abs(U.deg(s1.x[2])));
        if (!cmp) {
          chTh.push(s1.t, [U.deg(s1.x[2]), U.deg(s1.xh[2])]);
          chP.push(s1.t, [s1.y, s1.x[0]]);
          if (s1.fallen) A.badge('f', '力度过大，接不住了', COL.RED);
          else if (autoDone && s1.t > tapT + 3) A.badge('ok', `接住了 · 最大倾角 ${maxTh[0].toFixed(1)}°`, COL.GREEN);
        } else {
          s2.advance(dt); maxTh[1] = Math.max(maxTh[1], Math.abs(U.deg(s2.x[2])));
          chTh.push(s1.t, [U.deg(s1.x[2]), U.deg(s2.x[2])]);
          chP.push(s1.t, [s1.x[0], s2.x[0]]);
          if (s1.fallen) A.badge('f', `仅测位置倒下 · 全状态仅歪 ${maxTh[1].toFixed(1)}°`, COL.YELLOW);
        }
      },
      frame() {
        const cmp = mode.get() === 'cmp';
        const cl = (x, h) => { const y = x.slice(); y[2] = Math.max(-Mo.THETA_STOP, Math.min(Mo.THETA_STOP, y[2])); y[0] = Math.max(-h, Math.min(h, y[0])); return y; };
        if (!cmp) {
          U.pose('a', s1.x); U.pose('g', cl(s1.xh, 2.4));
          U.tapArrow('tp', 'a', s1.lastTapDir, s1.t - s1.lastTap < 0.35);
          U.follow(s1.x[0], 0.5, 0.36);
          A.hud(`<div class="hcard" style="border-color:${COL.YELLOW}"><div class="hrow"><span>位置测量 <b class="c-c">${U.sgn(s1.y, 3)} 米</b></span><span>真实角度 <b class="c-o">${U.sgn(U.deg(s1.x[2]), 1)}°</b></span><span>估计角度 <b class="c-c">${U.sgn(U.deg(s1.xh[2]), 1)}°</b></span></div></div>`);
        } else {
          U.pose('a1', s1.x); U.pose('g1', cl(s1.xh, 4.9)); U.pose('a2', s2.x);
          U.tapArrow('tp1', 'a1', s1.lastTapDir, s1.t - s1.lastTap < 0.35);
          U.tapArrow('tp2', 'a2', s2.lastTapDir, s2.t - s2.lastTap < 0.35);
          U.follow(s2.x[0], 0.5, 0.35);
          A.label('l1', [s1.x[0], -0.45, 0.92], `前：仅测位置 ${s1.fallen ? '· 倒了' : U.sgn(U.deg(s1.x[2]), 1) + '°'}`, COL.RED);
          A.label('l2', [s2.x[0], 0.45, 0.92], `后：全状态 ${U.sgn(U.deg(s2.x[2]), 1)}°`, COL.GREEN);
          A.hud(`<div class="hcard"><div class="hrow"><span class="c-r">仅测位置最大 <b>${maxTh[0].toFixed(1)}°</b></span><span class="c-g">全状态最大 <b>${maxTh[1].toFixed(1)}°</b></span></div></div>`);
        }
        chTh.draw(); chP.draw();
      },
      simT: () => s1.t,
    });
  })();
})();

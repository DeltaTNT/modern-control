/* 观测·滤波：幽灵观测、卡尔曼滤波。 */
(function () {
  'use strict';
  const { Model: Mo, W, COL, U } = MC;
  const A = MC.App;
  const $ = (id) => document.getElementById(id);

  // ================================================================ 幽灵观测
  (function () {
    let sim, mode, sGuess, ch, L, convT, convShown;
    const L_PRES = {
      zero: { L: [0, 0, 0, 0] },
      slow: { L: Mo.obsGainPlace([-2, -3, -4, -5]) },
      mid: { L: Mo.L_mid },
      fast: { L: Mo.L_hi },
    };
    MC.ch({
      id: 'observer', node: 4, nav: '幽灵观测', title: '龙伯格观测器',
      scene: { tracks: [{ y: 0, half: 1.6 }], carts: [{ name: 'a', y: 0, poles: [[0.6, 0]] }, { name: 'g', y: 0.03, poles: [[0.6, 0]], ghost: true }] },
      cam: { lookat: [0, 0, 0.32], dist: 2.4, az: 90, el: -12 },
      goalLimit: 1.2,
      sims: () => ({ a: sim }),
      panel: () => `
        <div class="box">
          <svg viewBox="0 0 380 122" style="width:100%;height:auto;display:block">
            <defs><marker id="m-ob-r" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M0,1 L9,5 L0,9 z" fill="#ff4848"/></marker>
              <marker id="m-ob-c" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M0,1 L9,5 L0,9 z" fill="#3cdcf0"/></marker>
              <marker id="m-ob-y" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M0,1 L9,5 L0,9 z" fill="#ffd646"/></marker></defs>
            <rect x="78" y="10" width="144" height="40" rx="8" fill="#1f283a" stroke="#ff9628" stroke-width="2"/>
            <text x="150" y="35" text-anchor="middle" fill="#ff9628" font-size="13" font-weight="700">真实小车</text>
            <rect x="78" y="72" width="144" height="40" rx="8" fill="#1f283a" stroke="#3cdcf0" stroke-width="2"/>
            <text x="150" y="97" text-anchor="middle" fill="#3cdcf0" font-size="13" font-weight="700">幽灵小车（估计）</text>
            <line x1="16" y1="30" x2="74" y2="30" stroke="#ff4848" stroke-width="2.2" marker-end="url(#m-ob-r)"/>
            <text x="34" y="21" fill="#ff4848" font-size="11.5" font-weight="700">推力</text>
            <polyline points="46,30 46,92 74,92" fill="none" stroke="#ff4848" stroke-width="2" marker-end="url(#m-ob-r)"/>
            <line x1="222" y1="30" x2="318" y2="30" stroke="#3cdcf0" stroke-width="2.2" marker-end="url(#m-ob-c)"/>
            <text x="270" y="21" text-anchor="middle" fill="#3cdcf0" font-size="11">仅测位置</text>
            <polyline points="318,30 318,92 226,92" fill="none" stroke="#ffd646" stroke-width="2.2" marker-end="url(#m-ob-y)"/>
            <rect x="264" y="74" width="102" height="34" rx="6" fill="#181f2d" stroke="#ffd646" stroke-width="1.8"/>
            <text x="315" y="95" text-anchor="middle" fill="#ffd646" font-size="11.5" font-weight="700">位置差校正</text>
          </svg>
          <div class="eq tex">\\dot{\\hat x}=A\\hat x+Bu+L(y-C\\hat x)</div>
          <div class="eq tex">e = x - \\hat x \\;\\Longrightarrow\\; \\dot e = (A - LC)\\,e</div>
        </div>
        <div class="box"><h3>幽灵收敛速度</h3>
          ${W.seg('ob-lp', [['zero', '不校正'], ['slow', '慢'], ['mid', '标准'], ['fast', '快']], 'mid')}
          ${W.slider({ id: 'ob-g0', label: '初始猜角', min: -30, max: 30, step: 1, value: -14 })}
          <div class="btns"><button class="btn act" id="ob-err">打乱幽灵初值</button><button class="btn go" id="ob-re">↺ 重放</button></div>
          <div class="kv"><span>收敛用时（误差小于 0.5°）</span><b id="ob-ct" class="c-g">—</b></div>
          <canvas class="chart tall" id="ob-ch"></canvas>
        </div>`,
      enter() {
        mode = A.seg('ob-lp', () => A.reset());
        sGuess = A.slider('ob-g0', (v) => U.sgn(v, 0) + '°', () => A.reset());
        A.btn('ob-err', () => { sim.xh = [sim.x[0] + (Math.random() - 0.5) * 0.1, (Math.random() - 0.5) * 0.5, -Math.sign(sim.x[2] || 1) * 0.3, 0]; convT = null; convShown = false; A.clearBadges(); });
        A.btn('ob-re', () => A.reset());
        ch = new W.TimeChart($('ob-ch'), { window: 6, ylim: [-25, 25], title: '杆子角度 / °', series: [{ label: '真实', color: COL.ORANGE, width: 2.5 }, { label: '幽灵估计', color: COL.CYAN, width: 2 }] });
      },
      reset() {
        L = L_PRES[mode.get()].L;
        sim = new Mo.ObsSim({ x0: [0, 0, 0.15, 0], xh0: [0, 0, Mo.rad(sGuess.get()), 0], L, noise: false, useHat: false, half: 1.6 });
        convT = null; convShown = false; ch.clear(); A.clearBadges();
        $('ob-ct').textContent = '—';
      },
      step(dt) {
        sim.advance(dt);
        ch.push(sim.t, [U.deg(sim.x[2]), U.deg(sim.xh[2])]);
        const err = Math.abs(U.deg(sim.x[2] - sim.xh[2]));
        if (err > 0.5) convT = null;
        else if (convT === null) convT = sim.t;
        if (convT !== null && sim.t - convT > 0.25 && !convShown) {
          convShown = true;
          $('ob-ct').textContent = convT.toFixed(2) + ' 秒';
          A.badge('ok', `${convT.toFixed(2)} 秒重合`, COL.GREEN);
        }
        if (mode.get() === 'zero' && Math.abs(sim.xh[2]) > 1.3) A.badge('div', '无校正：幽灵发散', COL.RED);
      },
      frame() {
        const x = sim.x, xh = sim.xh.slice();
        xh[2] = Math.max(-Mo.THETA_STOP, Math.min(Mo.THETA_STOP, xh[2]));
        xh[0] = Math.max(-1.5, Math.min(1.5, xh[0]));
        U.pose('a', x); U.pose('g', xh);
        A.label('la', A.S.bobPos('a'), `真实 ${U.sgn(U.deg(x[2]), 1)}°`, COL.ORANGE, 10);
        A.label('lg', A.S.bobPos('g'), `幽灵 ${U.sgn(U.deg(sim.xh[2]), 1)}°`, COL.CYAN, 36);
        A.hud(`<div class="hcard" style="border-color:${COL.CYAN}"><div class="hrow"><span class="c-o">真实角度 <b>${U.sgn(U.deg(x[2]), 1)}°</b></span><span class="c-c">幽灵估计 <b>${U.sgn(U.deg(sim.xh[2]), 1)}°</b></span><span>偏差 <b>${Math.abs(U.deg(x[2] - sim.xh[2])).toFixed(2)}°</b></span></div></div>`);
        ch.draw();
      },
      simT: () => sim.t,
    });
  })();

  // ================================================================ 卡尔曼滤波
  (function () {
    let sHi, sKf, sv, sw, cmpMode, ch, Lkf, Lcmp, sumHi, sumKf, nRms;
    const L_LOW = Mo.obsGainPlace([-1.5, -2.0, -2.5, -3.0]);
    MC.ch({
      id: 'kalman', node: 4, nav: '卡尔曼滤波', title: '噪声下的最优估计',
      scene: {
        tracks: [{ y: -0.45, half: 1.6 }, { y: 0.45, half: 1.6 }],
        carts: [
          { name: 'a1', y: -0.45, poles: [[0.6, 0]] }, { name: 'g1', y: -0.42, poles: [[0.6, 0]], ghost: true },
          { name: 'a2', y: 0.45, poles: [[0.6, 0]] }, { name: 'g2', y: 0.48, poles: [[0.6, 0]], ghost: true },
        ],
      },
      cam: { lookat: [0, 0, 0.34], dist: 2.9, az: 76, el: -20 },
      goalLimit: 1.1,
      sims: () => ({ a1: sHi, a2: sKf }),
      panel: () => `
        <div class="box"><h3>双轨同噪声对照</h3>
          ${W.seg('kf-cmp', [['hi', '前车：大增益'], ['low', '前车：小增益']], 'hi')}
          ${W.slider({ id: 'kf-v', label: '测量噪声', min: 0.5, max: 6.0, step: 0.5, value: 2.0 })}
          ${W.slider({ id: 'kf-w', label: '随机扰动', min: 0.01, max: 0.40, step: 0.01, value: 0.05 })}
          <div class="kv">
            <span id="kf-l1-k" class="c-r">大增益均方误差</span><b id="kf-r1" class="c-r">—</b>
            <span class="c-g">卡尔曼均方误差</span><b id="kf-r2" class="c-g">—</b>
          </div>
          <canvas class="chart tall" id="kf-c"></canvas>
        </div>
        <div class="box" style="border-color:var(--yellow)"><h3>对偶黎卡提方程</h3>
          <div class="eq tex" style="font-size:.88em">A^{\\mathsf T}P + PA - PBR^{-1}B^{\\mathsf T}P + Q = 0</div>
          <div class="eq tex" style="font-size:.88em;color:var(--cyan)">A\\Sigma + \\Sigma A^{\\mathsf T} - \\Sigma C^{\\mathsf T}V^{-1}C\\Sigma + W = 0</div>
        </div>`,
      enter() {
        const up = () => A.reset();
        cmpMode = A.seg('kf-cmp', up);
        sv = A.slider('kf-v', (v) => v.toFixed(1) + ' 毫米', up);
        sw = A.slider('kf-w', (v) => v.toFixed(2) + ' 牛', up);
        ch = new W.TimeChart($('kf-c'), { window: 8, ylim: [-30, 30], title: '角度估计误差 / °', series: [{ label: '大增益', color: COL.RED, width: 1.6 }, { label: '卡尔曼', color: COL.GREEN, width: 2.2 }] });
      },
      reset() {
        const sigV = sv.get() / 1000, sigW = sw.get(), hi = cmpMode.get() === 'hi';
        Lcmp = hi ? Mo.L_hi : L_LOW;
        Lkf = Mo.kalmanGain(sigW, sigV);
        sHi = new Mo.ObsSim({ x0: [0, 0, 0.12, 0], xh0: [0, 0, 0.12, 0], L: Lcmp, noise: true, useHat: false, seed: 3, sigW, sigV, half: 1.6 });
        sKf = new Mo.ObsSim({ x0: [0, 0, 0.12, 0], xh0: [0, 0, 0.12, 0], L: Lkf, noise: true, useHat: false, seed: 3, sigW, sigV, half: 1.6 });
        sumHi = 0; sumKf = 0; nRms = 0;
        ch.series[0].label = hi ? '大增益' : '小增益';
        ch.series[0].color = hi ? COL.RED : COL.YELLOW;
        $('kf-l1-k').textContent = (hi ? '大增益' : '小增益') + '均方误差';
        $('kf-l1-k').className = hi ? 'c-r' : 'c-y';
        $('kf-r1').className = hi ? 'c-r' : 'c-y';
        ch.clear(); A.clearBadges();
      },
      step(dt) {
        sHi.advance(dt); sKf.advance(dt);
        const e1 = U.deg(sHi.xh[2] - sHi.x[2]), e2 = U.deg(sKf.xh[2] - sKf.x[2]);
        ch.push(sKf.t, [e1, e2]);
        if (sKf.t > 1.0) { sumHi += e1 * e1; sumKf += e2 * e2; nRms++; }
      },
      frame() {
        const clamp = (x) => { const y = x.slice(); y[2] = Math.max(-Mo.THETA_STOP, Math.min(Mo.THETA_STOP, y[2])); y[0] = Math.max(-1.5, Math.min(1.5, y[0])); return y; };
        U.pose('a1', sHi.x); U.pose('g1', clamp(sHi.xh));
        U.pose('a2', sKf.x); U.pose('g2', clamp(sKf.xh));
        const hi = cmpMode.get() === 'hi';
        const r1 = nRms ? Math.sqrt(sumHi / nRms) : 0, r2 = nRms ? Math.sqrt(sumKf / nRms) : 0;
        $('kf-r1').textContent = nRms ? r1.toFixed(1) + '°' : '统计中';
        $('kf-r2').textContent = nRms ? r2.toFixed(1) + '°' : '统计中';
        A.label('l1', [sHi.x[0], -0.45, 0.92], `前：${hi ? '大增益' : '小增益'} 误差 ${U.sgn(U.deg(sHi.xh[2] - sHi.x[2]), 1)}°`, hi ? COL.RED : COL.YELLOW);
        A.label('l2', [sKf.x[0], 0.45, 0.92], `后：卡尔曼 误差 ${U.sgn(U.deg(sKf.xh[2] - sKf.x[2]), 1)}°`, COL.GREEN);
        A.hud(`<div class="hcard"><div class="hrow"><span class="${hi ? 'c-r' : 'c-y'}">${hi ? '大增益' : '小增益'}均方误差 <b>${nRms ? r1.toFixed(1) + '°' : '—'}</b></span><span class="c-g">卡尔曼均方误差 <b>${nRms ? r2.toFixed(1) + '°' : '—'}</b></span></div></div>`);
        ch.draw();
      },
      simT: () => sKf.t,
    });
  })();
})();

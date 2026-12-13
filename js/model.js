/* 倒立摆小车模型与仿真（与视频工程 sim/model.py、sim/run_all.py 同一套方程、参数与控制器）。
 * 物理参数（SI）：小车 M=1.0 kg，摆端质点 m=0.2 kg，摆长 l=0.6 m（无质量刚杆），g=9.81，无摩擦。
 * 坐标：p 小车位置（向右为正，m）；θ 摆杆与竖直向上夹角（摆端偏右为正，rad）。
 *   (M+m) p'' + m l (θ'' cosθ − θ'^2 sinθ) = u
 *   l θ'' + p'' cosθ − g sinθ = 0                                                            */
(function (G) {
  'use strict';
  const MC = (G.MC = G.MC || {});
  const LA = MC.LA;
  const M0 = 1.0, m0 = 0.2, l0 = 0.6, g = 9.81;
  const THETA_STOP = 1.40;        // 摆杆倒到约 80° 靠在挡块上
  const DT = 0.001;               // 积分步长
  const REC = 0.01;               // 记录间隔
  const CART_HALF = 0.17;         // 小车半长（碰端点判定）

  function fNL(x, u, M, m, l, fb) {
    M = M || M0; m = m || m0; l = l || l0; fb = fb || 0;
    const th = x[2], thd = x[3], s = Math.sin(th), c = Math.cos(th);
    const a11 = M + m, a12 = m * l * c, a21 = c, a22 = l;
    const b1 = u + fb + m * l * thd * thd * s, b2 = g * s + (fb / m) * c;
    const det = a11 * a22 - a12 * a21;
    return [x[1], (b1 * a22 - a12 * b2) / det, thd, (a11 * b2 - a21 * b1) / det];
  }
  function rk4(f, x, u, dt) {
    const k1 = f(x, u);
    const k2 = f(x.map((v, i) => v + (dt / 2) * k1[i]), u);
    const k3 = f(x.map((v, i) => v + (dt / 2) * k2[i]), u);
    const k4 = f(x.map((v, i) => v + dt * k3[i]), u);
    return x.map((v, i) => v + (dt / 6) * (k1[i] + 2 * k2[i] + 2 * k3[i] + k4[i]));
  }
  /** 非线性一步；摆杆倒到 THETA_STOP 处被挡块挡住（非弹性）。 */
  function stepNL(x, u, dt, stop, par, fb) {
    if (stop === undefined) stop = true;
    const pM = par ? par.M : M0, pm = par ? par.m : m0, pl = par ? par.l : l0;
    if (stop && Math.abs(x[2]) >= THETA_STOP) {
      x = x.slice(); x[2] = Math.sign(x[2]) * THETA_STOP; x[3] = 0;
      x[1] += (dt * u) / (pM + pm); x[0] += dt * x[1];
      return x;
    }
    const xn = rk4((s, uu) => fNL(s, uu, pM, pm, pl, fb || 0), x, u, dt);
    if (stop && Math.abs(xn[2]) >= THETA_STOP) { xn[2] = Math.sign(xn[2]) * THETA_STOP; xn[3] = 0; }
    return xn;
  }
  function lin(M, m, l) {
    M = M || M0; m = m || m0; l = l || l0;
    const A = [[0, 1, 0, 0], [0, 0, (-m * g) / M, 0], [0, 0, 0, 1], [0, 0, ((M + m) * g) / (M * l), 0]];
    const B = [[0], [1 / M], [0], [-1 / (M * l)]];
    return { A, B };
  }

  // ---------------- 基准设计（与 numbers.json 相同） ----------------
  const { A, B } = lin();
  const C_P = [[1, 0, 0, 0]], C_TH = [[0, 0, 1, 0]];
  const Q0 = LA.diag([10, 1, 50, 1]), R0 = 0.1;
  const K0 = LA.lqr(A, B, Q0, R0).K;
  const Ts = 0.01;
  const { Ad, Bd } = LA.c2d(A, B, Ts);
  const Bdv = Bd.map((r) => r[0]);

  /** 预测型观测器增益：x̂⁺ = Ad x̂ + Bd u + L (y − C x̂)；cpoles 为连续域期望极点（实数）。 */
  function obsGainPlace(cpoles) {
    const zp = cpoles.map((p) => (typeof p === 'number' ? { re: Math.exp(p * Ts), im: 0 } : { re: Math.exp(p.re * Ts) * Math.cos(p.im * Ts), im: Math.exp(p.re * Ts) * Math.sin(p.im * Ts) }));
    return LA.place(LA.T(Ad), LA.T(C_P), zp); // L = place(Adᵀ, Cᵀ)ᵀ
  }
  /** 稳态卡尔曼（预测型）增益：sigW 为随机外力标准差（N，每 10 ms 一个值），sigV 为位置传感器噪声（m）。 */
  function kalmanGain(sigW, sigV) {
    const Qn = LA.add(LA.scale(LA.mul(Bd, LA.T(Bd)), sigW * sigW), LA.scale(LA.eye(4), 1e-9));
    const Rn = [[sigV * sigV]];
    const P = LA.dare(LA.T(Ad), LA.T(C_P), Qn, Rn);
    const PCt = LA.mul(P, LA.T(C_P)), S = LA.mul(C_P, PCt)[0][0] + Rn[0][0];
    return LA.mv(Ad, PCt.map((r) => r[0])).map((v) => v / S);
  }
  /** 离散矩阵特征值 → 等效连续极点 log(z)/Ts。 */
  function d2cPoles(Mz) {
    return LA.eig(Mz).map((z) => {
      const r = Math.hypot(z.re, z.im), a = Math.atan2(z.im, z.re);
      return { re: Math.log(r) / Ts, im: a / Ts };
    }).sort((a, b) => a.re - b.re || a.im - b.im);
  }
  function obsPoles(L) { return d2cPoles(LA.sub(Ad, LA.mul(LA.col(L), C_P))); }

  const SIG_W = 0.05, SIG_V = 0.002;
  const L_mid = obsGainPlace([-6, -7, -8, -9]);
  const L_hi = obsGainPlace([-15, -16, -17, -18]);
  const L_kf = kalmanGain(SIG_W, SIG_V);

  // ---------------- 随机数（可复现） ----------------
  function makeRng(seed) {
    let a = (seed >>> 0) || 1, spare = null;
    const uni = () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    const normal = (mu, sd) => {
      if (spare !== null) { const v = spare; spare = null; return mu + sd * v; }
      let u1 = 0; while (u1 === 0) u1 = uni();
      const u2 = uni(), r = Math.sqrt(-2 * Math.log(u1));
      spare = r * Math.sin(2 * Math.PI * u2);
      return mu + sd * r * Math.cos(2 * Math.PI * u2);
    };
    return { uni, normal };
  }

  // ---------------- 连续时间状态反馈仿真（对应 run_all.run） ----------------
  class ContSim {
    /** opt: {x0, ctrl(t,x)->u, umax, stop, half(轨道半长，碰端点冻结), pushes:[{t0,dur,F}]} */
    constructor(opt) {
      this.opt = opt; this.x = opt.x0.slice(); this.t = 0; this.u = 0; this.f = 0; this.ref = opt.ref || 0;
      this.extCartF = 0; this.extBobF = 0; this.lastTap = -10; this.lastTapDir = 1;
      this.pushes = (opt.pushes || []).slice(); this.fallen = false; this.hitEnd = false; this.fallT = null;
      this.rec = { t: [], x: [], u: [] }; this.acc = 0; this.k = 0;
      this.record();
    }
    record() {
      this.rec.t.push(this.t); this.rec.x.push(this.x.slice()); this.rec.u.push(this.u);
      if (this.rec.t.length > 30000) for (const k in this.rec) this.rec[k] = this.rec[k].slice(-15000);
    }
    tap(dthd) { if (!this.fallen) this.x[3] += dthd; this.lastTap = this.t; this.lastTapDir = Math.sign(dthd) || 1; }
    push(F, dur) { this.pushes.push({ t0: this.t, dur: dur || 0.1, F }); }
    dist(t) { let F = this.extCartF || 0; for (const p of this.pushes) if (t >= p.t0 - 1e-9 && t < p.t0 + p.dur - 1e-9) F += p.F; return F; }
    pushing() { return this.dist(this.t) !== 0; }
    advance(T) {
      this.acc += T;
      const o = this.opt;
      while (this.acc >= DT - 1e-12) {
        this.acc -= DT;
        if (this.hitEnd) { continue; }
        const x = this.x;
        let u = o.ctrl ? o.ctrl(this.t, x, this.ref) : 0;
        if (o.umax != null) u = Math.max(-o.umax, Math.min(o.umax, u));
        const fallen = o.stop !== false && Math.abs(x[2]) >= THETA_STOP - 1e-9;
        if (fallen) { u = 0; x[1] *= 0.997; if (!this.fallen) { this.fallen = true; this.fallT = this.t; } }
        this.u = u;
        const f = fallen ? 0 : u + this.dist(this.t);
        const fb = fallen ? 0 : (this.extBobF || 0);
        this.f = f;
        this.x = stepNL(x, f, DT, o.stop !== false, o.par, fb);
        this.t += DT; this.k++;
        if (o.half) {
          const lim = o.half - CART_HALF;
          if (Math.abs(this.x[0]) >= lim) { this.x[0] = Math.sign(this.x[0]) * lim; this.x[1] = 0; this.hitEnd = true; }
        }
        if (this.k % 10 === 0) this.record();
      }
    }
  }

  // ---------------- 离散时间：观测器 / 卡尔曼 / LQG（对应 run_all.run_dt） ----------------
  class ObsSim {
    /** opt: {x0, xh0, L, noise, useHat, seed, sigW, sigV, K, umax, half} */
    constructor(opt) {
      this.opt = Object.assign({ sigW: SIG_W, sigV: SIG_V, K: K0, umax: 40, seed: 1 }, opt);
      this.x = opt.x0.slice(); this.xh = (opt.xh0 || [0, 0, 0, 0]).slice(); this.t = 0; this.ref = opt.ref || 0;
      this.extCartF = 0; this.extBobF = 0;
      this.rng = makeRng(this.opt.seed); this.acc = 0; this.taps = []; this.pushes = [];
      this.fallen = false; this.fallT = null; this.hitEnd = false; this.y = this.x[0]; this.u = 0;
      this.rec = { t: [], x: [], xh: [], y: [], u: [] };
      this.lastTap = -10; this.lastTapDir = 1;
    }
    tap(dthd) { this.taps.push(dthd); }
    push(F, dur) { this.pushes.push({ t0: this.t, dur: dur || 0.1, F }); }
    advance(T) {
      this.acc += T;
      const o = this.opt;
      while (this.acc >= Ts - 1e-12) {
        this.acc -= Ts;
        if (this.hitEnd) continue;
        let x = this.x;
        const y = x[0] + (o.noise ? this.rng.normal(0, o.sigV) : 0);
        const z = o.useHat ? this.xh : x;
        let u = -(o.K[0] * (z[0] - this.ref) + o.K[1] * z[1] + o.K[2] * z[2] + o.K[3] * z[3]);
        u = Math.max(-o.umax, Math.min(o.umax, u));
        const fallen = Math.abs(x[2]) >= THETA_STOP - 1e-9;
        if (fallen) { u = 0; x[1] *= 0.97; if (!this.fallen) { this.fallen = true; this.fallT = this.t; } }
        if (this.taps.length) { const d = this.taps.shift(); if (!fallen) x[3] += d; this.lastTap = this.t; this.lastTapDir = Math.sign(d) || 1; }
        this.y = y; this.u = u;
        this.rec.t.push(this.t); this.rec.x.push(x.slice()); this.rec.xh.push(this.xh.slice()); this.rec.y.push(y); this.rec.u.push(u);
        if (this.rec.t.length > 30000) for (const k in this.rec) this.rec[k] = this.rec[k].slice(-15000);
        const w = o.noise ? this.rng.normal(0, o.sigW) : 0;
        let F = this.extCartF || 0; for (const p of this.pushes) if (this.t >= p.t0 - 1e-9 && this.t < p.t0 + p.dur - 1e-9) F += p.F;
        const f = fallen ? 0 : u + w + F;
        const fb = fallen ? 0 : (this.extBobF || 0);
        for (let i = 0; i < 10; i++) x = stepNL(x, f, DT, true, null, fb);
        const L = o.L, xh = this.xh, innov = y - xh[0];
        const nx = LA.mv(Ad, xh);
        this.xh = nx.map((v, i) => v + Bdv[i] * u + L[i] * innov);
        this.x = x; this.t += Ts;
        if (o.half) {
          const lim = o.half - CART_HALF;
          if (Math.abs(this.x[0]) >= lim) { this.x[0] = Math.sign(this.x[0]) * lim; this.x[1] = 0; this.hitEnd = true; }
        }
      }
    }
  }

  // ---------------- 一车双摆（可控性反例） ----------------
  function dblLin(l1, l2) {
    const M = M0, m = m0;
    const Mm = [[M + 2 * m, m * l1, m * l2], [1, l1, 0], [1, 0, l2]];
    const Fq = [[0, 0, 0], [0, g, 0], [0, 0, g]];
    const Mi = LA.inv(Mm), accQ = LA.mul(Mi, Fq), accU = LA.mv(Mi, [1, 0, 0]);
    const Adb = LA.zeros(6, 6), Bdb = LA.zeros(6, 1);
    for (let j = 0; j < 3; j++) {
      Adb[2 * j][2 * j + 1] = 1;
      for (let k = 0; k < 3; k++) Adb[2 * j + 1][2 * k] = accQ[j][k];
      Bdb[2 * j + 1][0] = accU[j];
    }
    return { A: Adb, B: Bdb };
  }
  function dblNL(x, u, l1, l2, fb1, fb2) {
    const M = M0, m = m0; fb1 = fb1 || 0; fb2 = fb2 || 0;
    const [, pd, t1, w1, t2, w2] = x;
    const Mm = [[M + 2 * m, m * l1 * Math.cos(t1), m * l2 * Math.cos(t2)], [Math.cos(t1), l1, 0], [Math.cos(t2), 0, l2]];
    const rhs = [u + fb1 + fb2 + m * l1 * w1 * w1 * Math.sin(t1) + m * l2 * w2 * w2 * Math.sin(t2), g * Math.sin(t1) + (fb1 / m) * Math.cos(t1), g * Math.sin(t2) + (fb2 / m) * Math.cos(t2)];
    const a = LA.solve(Mm, rhs);
    return [pd, a[0], w1, a[1], w2, a[2]];
  }
  const dblCache = {};
  function dblDesign(l1, l2) {
    const key = l1 + '_' + l2;
    if (dblCache[key]) return dblCache[key];
    const { A: Ab, B: Bb } = dblLin(l1, l2);
    const Cm = LA.ctrb(Ab, Bb);
    const rank = LA.rank(Cm, 1e-6);
    let ctrl;
    if (rank < 6) {
      // 可控部分 = 两根摆一起倒的共模：把两摆当作一根质量 2m 的摆设计 LQR，作用在平均角上
      const { A: Ac, B: Bc } = lin(M0, 2 * m0, l1);
      const Kc = LA.lqr(Ac, Bc, Q0, R0).K;
      ctrl = (x) => -(Kc[0] * x[0] + Kc[1] * x[1] + Kc[2] * (x[2] + x[4]) / 2 + Kc[3] * (x[3] + x[5]) / 2);
    } else {
      const Kd = LA.lqr(Ab, Bb, LA.diag([10, 1, 50, 1, 50, 1]), R0).K;
      ctrl = (x) => -LA.dot(Kd, x);
    }
    return (dblCache[key] = { A: Ab, B: Bb, Cm, rank, ctrl });
  }
  class DblSim {
    constructor(l1, l2, x0) {
      this.l1 = l1; this.l2 = l2; this.d = dblDesign(l1, l2); this.ref = 0; this.extCartF = 0; this.extBobF = [0, 0];
      this.x = x0.slice(); this.t = 0; this.u = 0; this.acc = 0; this.k = 0; this.fallen = false; this.fallT = null;
      this.rec = { t: [this.t], x: [this.x.slice()], u: [0] };
    }
    advance(T) {
      this.acc += T;
      while (this.acc >= DT - 1e-12) {
        this.acc -= DT;
        let x = this.x;
        const xr = x.slice(); xr[0] -= this.ref;
        const u = Math.max(-80, Math.min(80, this.d.ctrl(xr)));
        this.u = u;
        if (Math.abs(x[2]) > THETA_STOP || Math.abs(x[4]) > THETA_STOP) {
          if (!this.fallen) { this.fallen = true; this.fallT = this.t; }
          x[3] = 0; x[5] = 0; x[2] = Math.max(-THETA_STOP, Math.min(THETA_STOP, x[2])); x[4] = Math.max(-THETA_STOP, Math.min(THETA_STOP, x[4]));
          x[1] *= 0.995; x[0] += DT * x[1]; this.u = 0;
        } else {
          x = rk4((s, uu) => dblNL(s, uu, this.l1, this.l2, this.extBobF[0], this.extBobF[1]), x, u + this.extCartF, DT);
        }
        this.x = x; this.t += DT; this.k++;
        if (this.k % 10 === 0) { this.rec.t.push(this.t); this.rec.x.push(this.x.slice()); this.rec.u.push(this.u); }
      }
    }
  }

  // ---------------- 李雅普诺夫：支点固定的单摆 ----------------
  const LY = { c: 0.05, k1: 4.0, k2: 0.6 };
  LY.A2 = [[0, 1], [g / l0 - LY.k1 / (m0 * l0 * l0), -LY.k2 / (m0 * l0 * l0)]];
  LY.P = LA.lyap(LY.A2, LA.eye(2));   // A2ᵀ P + P A2 = −I
  LY.V = function (kind, th, om) {
    const m = m0, l = l0;
    if (kind === 'hang') return 0.5 * m * l * l * om * om + m * g * l * (1 - Math.cos(th));
    if (kind === 'up') return 0.5 * m * l * l * om * om + m * g * l * (Math.cos(th) - 1);
    const P = LY.P; return P[0][0] * th * th + 2 * P[0][1] * th * om + P[1][1] * om * om;
  };
  class PendSim {
    constructor(kind, x0) { this.kind = kind; this.x = x0.slice(); this.t = 0; this.acc = 0; this.k = 0; this.extTau = 0; this.rec = { t: [0], x: [this.x.slice()] }; }
    advance(T) {
      this.acc += T;
      const up = this.kind !== 'hang', fb = this.kind === 'ctrl', m = m0, l = l0;
      const f = (s, tau) => [s[1], (up ? (g / l) * Math.sin(s[0]) : (-g / l) * Math.sin(s[0])) + tau / (m * l * l)];
      while (this.acc >= DT - 1e-12) {
        this.acc -= DT;
        const [th, w] = this.x;
        const tau = (!up ? -LY.c * w : fb ? -LY.k1 * th - LY.k2 * w : 0) + (this.extTau || 0);
        this.x = rk4(f, this.x, tau, DT);
        if (up && !fb && Math.abs(this.x[0]) > 1.2) { this.x[0] = Math.sign(this.x[0]) * 1.2; this.x[1] = 0; }
        this.t += DT; this.k++;
        if (this.k % 10 === 0) { this.rec.t.push(this.t); this.rec.x.push(this.x.slice()); }
      }
    }
  }

  MC.Model = {
    M: M0, m: m0, l: l0, g, THETA_STOP, DT, REC, Ts, CART_HALF,
    fNL, rk4, stepNL, lin, A, B, C_P, C_TH, Q0, R0, K0, Ad, Bd, Bdv,
    obsGainPlace, kalmanGain, obsPoles, d2cPoles, SIG_W, SIG_V, L_mid, L_hi, L_kf,
    makeRng, ContSim, ObsSim, dblLin, dblNL, dblDesign, DblSim, LY, PendSim,
    lam: Math.sqrt(((M0 + m0) * g) / (M0 * l0)),
    deg: (r) => (r * 180) / Math.PI, rad: (d) => (d * Math.PI) / 180,
  };
})(typeof window !== 'undefined' ? window : globalThis);

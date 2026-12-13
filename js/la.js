/* 线性代数工具：小矩阵（≤ 8×8）运算、矩阵指数、离散化、特征值、秩、
 * 极点配置（Ackermann）、李雅普诺夫方程、连续/离散黎卡提方程。
 * 矩阵统一用二维数组（行优先）。与视频工程 sim/model.py、sim/run_all.py 的算法一一对应。 */
(function (G) {
  'use strict';
  const MC = (G.MC = G.MC || {});
  const LA = {};

  LA.zeros = (n, m) => Array.from({ length: n }, () => new Array(m === undefined ? n : m).fill(0));
  LA.eye = (n) => { const I = LA.zeros(n, n); for (let i = 0; i < n; i++) I[i][i] = 1; return I; };
  LA.diag = (v) => { const D = LA.zeros(v.length, v.length); v.forEach((x, i) => (D[i][i] = x)); return D; };
  LA.clone = (A) => A.map((r) => r.slice());
  LA.T = (A) => A[0].map((_, j) => A.map((r) => r[j]));
  LA.add = (A, B) => A.map((r, i) => r.map((v, j) => v + B[i][j]));
  LA.sub = (A, B) => A.map((r, i) => r.map((v, j) => v - B[i][j]));
  LA.scale = (A, s) => A.map((r) => r.map((v) => v * s));
  LA.col = (v) => v.map((x) => [x]);
  LA.row = (v) => [v.slice()];
  LA.mul = function (A, B) {
    const n = A.length, k = B.length, m = B[0].length, C = LA.zeros(n, m);
    for (let i = 0; i < n; i++) for (let p = 0; p < k; p++) {
      const a = A[i][p]; if (a === 0) continue;
      const Bp = B[p], Ci = C[i];
      for (let j = 0; j < m; j++) Ci[j] += a * Bp[j];
    }
    return C;
  };
  LA.mv = (A, x) => A.map((r) => { let s = 0; for (let j = 0; j < r.length; j++) s += r[j] * x[j]; return s; });
  LA.dot = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; return s; };
  LA.trace = (A) => { let s = 0; for (let i = 0; i < A.length; i++) s += A[i][i]; return s; };
  LA.norm1 = (A) => { let m = 0; for (let j = 0; j < A[0].length; j++) { let s = 0; for (let i = 0; i < A.length; i++) s += Math.abs(A[i][j]); m = Math.max(m, s); } return m; };
  LA.maxabs = (A) => Math.max(...A.map((r) => Math.max(...r.map(Math.abs))));
  LA.sym = (A) => A.map((r, i) => r.map((v, j) => 0.5 * (v + A[j][i])));
  LA.hstack = (...Ms) => Ms[0].map((_, i) => [].concat(...Ms.map((M) => M[i])));
  LA.vstack = (...Ms) => [].concat(...Ms.map((M) => LA.clone(M)));
  LA.block = (rows) => LA.vstack(...rows.map((r) => LA.hstack(...r)));

  /** 高斯消元（列主元）求解 A X = B；B 可以是向量或矩阵。 */
  LA.solve = function (A, B) {
    const n = A.length, vec = !Array.isArray(B[0]);
    const M = A.map((r, i) => r.concat(vec ? [B[i]] : B[i]));
    const m = M[0].length;
    for (let c = 0; c < n; c++) {
      let p = c, best = Math.abs(M[c][c]);
      for (let r = c + 1; r < n; r++) { const v = Math.abs(M[r][c]); if (v > best) { best = v; p = r; } }
      if (best === 0) throw new Error('singular matrix');
      if (p !== c) { const t = M[p]; M[p] = M[c]; M[c] = t; }
      const piv = M[c][c];
      for (let r = c + 1; r < n; r++) {
        const f = M[r][c] / piv; if (f === 0) continue;
        for (let j = c; j < m; j++) M[r][j] -= f * M[c][j];
      }
    }
    const X = LA.zeros(n, m - n);
    for (let j = 0; j < m - n; j++) for (let i = n - 1; i >= 0; i--) {
      let s = M[i][n + j];
      for (let k = i + 1; k < n; k++) s -= M[i][k] * X[k][j];
      X[i][j] = s / M[i][i];
    }
    return vec ? X.map((r) => r[0]) : X;
  };
  LA.inv = (A) => LA.solve(A, LA.eye(A.length));

  /** 矩阵指数：缩放-平方 + 泰勒级数。 */
  LA.expm = function (A) {
    const n = A.length, nr = LA.norm1(A);
    const s = nr > 0.25 ? Math.ceil(Math.log2(nr / 0.25)) : 0;
    const As = LA.scale(A, 1 / Math.pow(2, s));
    let E = LA.eye(n), term = LA.eye(n);
    for (let k = 1; k <= 16; k++) { term = LA.scale(LA.mul(term, As), 1 / k); E = LA.add(E, term); }
    for (let i = 0; i < s; i++) E = LA.mul(E, E);
    return E;
  };

  /** 零阶保持离散化（scipy.signal.cont2discrete 'zoh'）。B 为 n×m。 */
  LA.c2d = function (A, B, Ts) {
    const n = A.length, m = B[0].length, Mx = LA.zeros(n + m, n + m);
    for (let i = 0; i < n; i++) { for (let j = 0; j < n; j++) Mx[i][j] = A[i][j] * Ts; for (let j = 0; j < m; j++) Mx[i][n + j] = B[i][j] * Ts; }
    const E = LA.expm(Mx);
    return { Ad: E.slice(0, n).map((r) => r.slice(0, n)), Bd: E.slice(0, n).map((r) => r.slice(n)) };
  };

  /** 数值秩（全主元消元，相对容差）。 */
  LA.rank = function (A, rtol) {
    rtol = rtol || 1e-9;
    const M = LA.clone(A), n = M.length, m = M[0].length;
    const tol = rtol * Math.max(1e-300, LA.maxabs(M));
    let r = 0;
    const rowsUsed = new Array(n).fill(false);
    for (let c = 0; c < m && r < n; c++) {
      let p = -1, best = tol;
      for (let i = 0; i < n; i++) if (!rowsUsed[i] && Math.abs(M[i][c]) > best) { best = Math.abs(M[i][c]); p = i; }
      if (p < 0) continue;
      rowsUsed[p] = true; r++;
      for (let i = 0; i < n; i++) {
        if (i === p) continue;
        const f = M[i][c] / M[p][c]; if (f === 0) continue;
        for (let j = c; j < m; j++) M[i][j] -= f * M[p][j];
      }
    }
    return r;
  };

  LA.ctrb = function (A, B) {
    const n = A.length; let cols = [], v = B.map((r) => r[0]);
    for (let k = 0; k < n; k++) { cols.push(v); v = LA.mv(A, v); }
    return LA.T(cols);
  };
  LA.obsv = function (A, C) {
    const n = A.length; let rows = [], r = C[0].slice();
    for (let k = 0; k < n; k++) { rows.push(r); r = LA.mv(LA.T(A), r); }
    return rows;
  };

  // ---------------- 复数多项式与特征值 ----------------
  const cmul = (a, b) => [a[0] * b[0] - a[1] * b[1], a[0] * b[1] + a[1] * b[0]];
  const cdiv = (a, b) => { const d = b[0] * b[0] + b[1] * b[1]; return [(a[0] * b[0] + a[1] * b[1]) / d, (a[1] * b[0] - a[0] * b[1]) / d]; };
  const csub = (a, b) => [a[0] - b[0], a[1] - b[1]];

  /** 特征多项式系数 [1, c1, …, cn]（Faddeev–LeVerrier）。 */
  LA.charpoly = function (A) {
    const n = A.length, I = LA.eye(n), c = [1];
    let M = LA.zeros(n, n);
    for (let k = 1; k <= n; k++) {
      M = LA.add(LA.mul(A, M), LA.scale(I, c[k - 1]));
      c.push(-LA.trace(LA.mul(A, M)) / k);
    }
    return c;
  };

  function peval(c, z) { let r = [c[0], 0]; for (let i = 1; i < c.length; i++) r = [r[0] * z[0] - r[1] * z[1] + c[i], r[0] * z[1] + r[1] * z[0]]; return r; }
  function pderiv(c) { const n = c.length - 1; return c.slice(0, n).map((v, i) => v * (n - i)); }

  /** 多项式求根（Aberth–Ehrlich + 牛顿精修）；c[0] 为首项系数。返回 [{re, im}]。 */
  LA.roots = function (c) {
    c = c.slice(); while (c.length > 1 && Math.abs(c[0]) < 1e-300) c.shift();
    const n = c.length - 1; if (n < 1) return [];
    c = c.map((v) => v / c[0]);
    // 零根直接剥离
    let zeros = 0; while (c.length > 1 && Math.abs(c[c.length - 1]) < 1e-14 * (1 + Math.max(...c.map(Math.abs)))) { c.pop(); zeros++; }
    const m = c.length - 1, out = [];
    for (let i = 0; i < zeros; i++) out.push({ re: 0, im: 0 });
    if (m === 0) return out;
    const dc = pderiv(c);
    const R = 1 + Math.max(...c.slice(1).map(Math.abs));
    let z = [];
    const rad = Math.min(R, 2 * Math.pow(Math.abs(c[m]), 1 / m) + 0.5);
    for (let k = 0; k < m; k++) { const a = (2 * Math.PI * k) / m + 0.4; z.push([rad * Math.cos(a), rad * Math.sin(a)]); }
    for (let it = 0; it < 600; it++) {
      let maxStep = 0;
      for (let i = 0; i < m; i++) {
        const p = peval(c, z[i]), dp = peval(dc, z[i]);
        if (p[0] === 0 && p[1] === 0) continue;
        const ratio = cdiv(p, dp);
        let s = [0, 0];
        for (let j = 0; j < m; j++) if (j !== i) { const d = csub(z[i], z[j]); const inv = cdiv([1, 0], d); s = [s[0] + inv[0], s[1] + inv[1]]; }
        const den = csub([1, 0], cmul(ratio, s));
        const w = cdiv(ratio, den);
        z[i] = csub(z[i], w);
        maxStep = Math.max(maxStep, Math.hypot(w[0], w[1]) / (1 + Math.hypot(z[i][0], z[i][1])));
      }
      if (maxStep < 1e-15) break;
    }
    for (const zi of z) {
      let re = zi[0], im = zi[1];
      const sc = 1 + Math.hypot(re, im);
      if (Math.abs(im) < 1e-6 * sc) im = 0;
      if (Math.abs(re) < 1e-7 * sc) re = 0;
      out.push({ re, im });
    }
    // 共轭对称化
    out.sort((a, b) => a.re - b.re || a.im - b.im);
    return out;
  };

  /** 实矩阵特征值：Householder 化为上 Hessenberg + Francis 双步隐式 QR（数值稳定，适用于任意阶小矩阵）。 */
  LA.eig = function (A) {
    const n = A.length;
    if (n === 0) return [];
    if (n === 1) return [{ re: A[0][0], im: 0 }];
    const H = LA.clone(A);
    // 1. Householder 约化为上 Hessenberg 矩阵
    for (let k = 0; k < n - 2; k++) {
      let s = 0; for (let i = k + 1; i < n; i++) s += H[i][k] * H[i][k];
      if (s === 0) continue;
      const alpha = (H[k + 1][k] >= 0 ? -1 : 1) * Math.sqrt(s);
      const v = new Array(n).fill(0); v[k + 1] = H[k + 1][k] - alpha;
      for (let i = k + 2; i < n; i++) v[i] = H[i][k];
      let vn = 0; for (let i = k + 1; i < n; i++) vn += v[i] * v[i];
      if (vn === 0) continue;
      const beta = 2 / vn;
      for (let j = k; j < n; j++) { let d = 0; for (let i = k + 1; i < n; i++) d += v[i] * H[i][j]; for (let i = k + 1; i < n; i++) H[i][j] -= beta * d * v[i]; }
      for (let i = 0; i < n; i++) { let d = 0; for (let j = k + 1; j < n; j++) d += H[i][j] * v[j]; for (let j = k + 1; j < n; j++) H[i][j] -= beta * d * v[j]; }
      for (let i = k + 2; i < n; i++) H[i][k] = 0;
    }
    // 2. Francis 双步 QR 迭代
    const eps = 1e-14, out = [];
    let p = n - 1, iter = 0;
    const hnorm = LA.maxabs(H) || 1;
    while (p >= 0 && iter < 400 * n) {
      if (p === 0) { out.push({ re: H[0][0], im: 0 }); break; }
      // 寻找可分裂的子对角元
      let q = p;
      while (q > 0) {
        const sc = Math.abs(H[q - 1][q - 1]) + Math.abs(H[q][q]) || hnorm;
        if (Math.abs(H[q][q - 1]) <= eps * sc) { H[q][q - 1] = 0; break; }
        q--;
      }
      if (q === p) { out.push({ re: H[p][p], im: 0 }); p--; iter = 0; continue; }
      if (q === p - 1) {
        const a = H[p - 1][p - 1], b = H[p - 1][p], c = H[p][p - 1], d = H[p][p];
        const tr = (a + d) / 2, det = (a - tr) * (d - tr) - b * c;
        if (det <= 0) { const r = Math.sqrt(-det); out.push({ re: tr + r, im: 0 }, { re: tr - r, im: 0 }); }
        else { const r = Math.sqrt(det); out.push({ re: tr, im: r }, { re: tr, im: -r }); }
        p -= 2; iter = 0; continue;
      }
      iter++;
      // 双步位移（每 10 步插入一次例外位移破除对称循环）
      let s, t;
      if (iter % 10 === 0) { const w = Math.abs(H[p][p - 1]) + Math.abs(H[p - 1][p - 2]); s = 1.5 * w; t = w * w; }
      else { s = H[p - 1][p - 1] + H[p][p]; t = H[p - 1][p - 1] * H[p][p] - H[p - 1][p] * H[p][p - 1]; }
      let x = H[q][q] * H[q][q] + H[q][q + 1] * H[q + 1][q] - s * H[q][q] + t;
      let y = H[q + 1][q] * (H[q][q] + H[q + 1][q + 1] - s);
      let z = q + 2 <= p ? H[q + 1][q] * H[q + 2][q + 1] : 0;
      for (let k = q; k <= p - 1; k++) {
        const last = k === p - 1;
        const r = last ? Math.hypot(x, y) : Math.hypot(x, y, z);
        if (r === 0) break;
        const sg = x >= 0 ? 1 : -1;
        const u0 = x + sg * r, u1 = y, u2 = last ? 0 : z;
        const un = u0 * u0 + u1 * u1 + u2 * u2;
        if (un === 0) continue;
        const b = 2 / un, j0 = Math.max(q, k - 1), i1 = Math.min(p, k + 3);
        for (let j = j0; j <= p; j++) {
          const d = u0 * H[k][j] + u1 * H[k + 1][j] + (last ? 0 : u2 * H[k + 2][j]);
          H[k][j] -= b * d * u0; H[k + 1][j] -= b * d * u1; if (!last) H[k + 2][j] -= b * d * u2;
        }
        for (let i = q; i <= i1; i++) {
          const d = H[i][k] * u0 + H[i][k + 1] * u1 + (last ? 0 : H[i][k + 2] * u2);
          H[i][k] -= b * d * u0; H[i][k + 1] -= b * d * u1; if (!last) H[i][k + 2] -= b * d * u2;
        }
        if (k + 1 <= p - 1) { x = H[k + 1][k]; y = H[k + 2][k]; z = k + 3 <= p ? H[k + 3][k] : 0; }
      }
    }
    for (const z of out) { const sc = 1 + Math.hypot(z.re, z.im); if (Math.abs(z.im) < 1e-10 * sc) z.im = 0; if (Math.abs(z.re) < 1e-10 * sc) z.re = 0; }
    out.sort((a, b) => a.re - b.re || a.im - b.im);
    return out;
  };

  /** 由根求实系数多项式 [1, a1, …, an]。roots: [{re, im}] 或数值。 */
  LA.polyFromRoots = function (roots) {
    let p = [[1, 0]];
    for (const r of roots) {
      const z = typeof r === 'number' ? [r, 0] : [r.re, r.im];
      const q = new Array(p.length + 1).fill(0).map(() => [0, 0]);
      for (let i = 0; i < p.length; i++) { q[i] = [q[i][0] + p[i][0], q[i][1] + p[i][1]]; const t = cmul(p[i], z); q[i + 1] = [q[i + 1][0] - t[0], q[i + 1][1] - t[1]]; }
      p = q;
    }
    return p.map((v) => v[0]);
  };

  /** 单输入极点配置（Ackermann）：返回行向量 K（数组），使 eig(A − B K) = poles。 */
  LA.place = function (A, B, poles) {
    const n = A.length, a = LA.polyFromRoots(poles);
    let phi = LA.eye(n);
    for (let i = 1; i <= n; i++) phi = LA.add(LA.mul(phi, A), LA.scale(LA.eye(n), a[i]));
    const Cc = LA.ctrb(A, B);
    const en = new Array(n).fill(0); en[n - 1] = 1;
    const w = LA.solve(LA.T(Cc), en);
    return LA.mv(LA.T(phi), w);
  };

  /** 连续李雅普诺夫方程 Aᵀ X + X A + Q = 0（Kronecker 展开直接求解）。 */
  LA.lyap = function (A, Q) {
    const n = A.length, N = n * n, M = LA.zeros(N, N), rhs = new Array(N);
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      const r = i * n + j; rhs[r] = -Q[i][j];
      for (let k = 0; k < n; k++) { M[r][k * n + j] += A[k][i]; M[r][i * n + k] += A[k][j]; }
    }
    const x = LA.solve(M, rhs), X = LA.zeros(n, n);
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) X[i][j] = x[i * n + j];
    return LA.sym(X);
  };

  /** 离散黎卡提方程 X = AᵀXA − AᵀXB(R + BᵀXB)⁻¹BᵀXA + Q（结构保持倍增算法 SDA，无需初始镇定增益）。 */
  LA.dare = function (A, B, Q, R) {
    const n = A.length;
    let Ak = LA.clone(A), Gk = LA.mul(LA.mul(B, LA.inv(R)), LA.T(B)), Hk = LA.clone(Q);
    for (let it = 0; it < 80; it++) {
      const W = LA.add(LA.eye(n), LA.mul(Gk, Hk));
      const WiA = LA.solve(W, Ak), WiG = LA.solve(W, Gk);
      const A1 = LA.mul(Ak, WiA);
      const G1 = LA.sym(LA.add(Gk, LA.mul(LA.mul(Ak, WiG), LA.T(Ak))));
      const H1 = LA.sym(LA.add(Hk, LA.mul(LA.mul(LA.T(Ak), Hk), WiA)));
      const d = LA.maxabs(LA.sub(H1, Hk)) / (1e-300 + LA.maxabs(H1));
      Ak = A1; Gk = G1; Hk = H1;
      if (d < 1e-14) break;
    }
    return Hk;
  };

  /** 连续 LQR：u = −Kx 使 ∫(xᵀQx + uᵀRu)dt 最小。返回 {K: 行向量数组, P}。
   *  先用细步长离散化 + SDA 得到镇定初值，再用 Kleinman 牛顿迭代精确收敛到 CARE 解。 */
  LA.lqr = function (A, B, Q, R) {
    const n = A.length, r = typeof R === 'number' ? R : R[0][0];
    const h = 0.002, { Ad, Bd } = LA.c2d(A, B, h);
    const X = LA.dare(Ad, Bd, LA.scale(Q, h), [[r * h]]);
    const BtX = LA.mul(LA.T(Bd), X);
    let K = LA.scale(LA.mul(BtX, Ad), 1 / (r * h + LA.mul(BtX, Bd)[0][0]))[0];
    let P = X;
    for (let it = 0; it < 12; it++) {
      const Acl = LA.sub(A, LA.mul(B, [K]));
      const Qk = LA.add(Q, LA.scale(LA.mul(LA.col(K), [K]), r));
      P = LA.lyap(Acl, Qk);
      const Kn = LA.mv(LA.T(P), B.map((b) => b[0])).map((v) => v / r);
      const d = Math.max(...Kn.map((v, i) => Math.abs(v - K[i]))) / (1e-12 + Math.max(...Kn.map(Math.abs)));
      K = Kn;
      if (d < 1e-13) break;
    }
    return { K, P };
  };

  LA.cfmt = function (z, d) {
    d = d === undefined ? 2 : d;
    const re = z.re.toFixed(d), im = Math.abs(z.im).toFixed(d);
    if (Math.abs(z.im) < Math.pow(10, -d) / 2) return (z.re >= 0 ? '' : '−') + Math.abs(z.re).toFixed(d);
    return (z.re < 0 ? '−' : '') + Math.abs(z.re).toFixed(d) + (z.im < 0 ? ' − ' : ' + ') + im + 'j';
  };
  void 0;

  MC.LA = LA;
})(typeof window !== 'undefined' ? window : globalThis);

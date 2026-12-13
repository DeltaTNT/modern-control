/* 主三维场景：用 three.js 复刻视频中 MuJoCo 渲染的倒立摆小车场景（scenes/sim3d.py）。
 * 坐标约定与 MuJoCo 相同（x 向右、y 向里、z 向上），内部转换为 three.js（y 向上）：(x, y, z)_mj → (x, z, −y)。
 * 几何尺寸、颜色、灯光、地面纹理、轨道刻度、端点挡块、幽灵小车全部照搬 sim3d.py。 */
(function (G) {
  'use strict';
  const MC = (G.MC = G.MC || {});
  const T = G.THREE;
  const PIVOT_Z = 0.2;
  const mj = (x, y, z) => new T.Vector3(x, z, -y);
  const col = (r, g, b) => new T.Color(r, g, b);
  const C = {
    cart: col(0.16, 0.19, 0.24), accent: col(0.95, 0.55, 0.15), pole: col(0.92, 0.93, 0.96), bob: col(0.98, 0.55, 0.13),
    wheel: col(0.08, 0.08, 0.09), hinge: col(0.6, 0.62, 0.66), rail: col(0.55, 0.58, 0.64), stop: col(0.85, 0.25, 0.25),
    tick: col(0.6, 0.64, 0.72), zero: col(1, 0.82, 0.2), red: col(0.75, 0.18, 0.18),
    ghostCart: col(0.25, 0.85, 0.95), ghost: col(0.3, 0.9, 1.0),
  };

  function phong(color, opacity) {
    const m = new T.MeshPhongMaterial({ color, specular: new T.Color(0.18, 0.18, 0.18), shininess: 28 });
    if (opacity !== undefined && opacity < 1) { m.transparent = true; m.opacity = opacity; m.depthWrite = false; }
    return m;
  }
  /** MuJoCo box：半尺寸 (hx, hy, hz)，中心 pos（MuJoCo 坐标）。 */
  function box(h, pos, mat) {
    const me = new T.Mesh(new T.BoxGeometry(2 * h[0], 2 * h[2], 2 * h[1]), mat);
    me.position.copy(mj(...pos)); return me;
  }
  /** 竖直圆柱（MuJoCo 默认轴 z）。 */
  function cylZ(r, hh, pos, mat) {
    const me = new T.Mesh(new T.CylinderGeometry(r, r, 2 * hh, 28), mat); me.position.copy(mj(...pos)); return me;
  }
  /** 轴沿 MuJoCo y 的圆柱（euler="90 0 0"）。 */
  function cylY(r, hh, pos, mat) {
    const me = cylZ(r, hh, pos, mat); me.rotation.x = Math.PI / 2; return me;
  }
  function shadowed(o, cast, recv) { o.traverse((c) => { if (c.isMesh) { c.castShadow = cast; c.receiveShadow = recv; } }); return o; }

  function checkerTexture() {
    const N = 512, cv = document.createElement('canvas'); cv.width = cv.height = N;
    const g = cv.getContext('2d');
    const c1 = 'rgb(28,36,48)', c2 = 'rgb(33,41,56)', mk = 'rgb(61,74,94)';
    g.fillStyle = c1; g.fillRect(0, 0, N, N);
    g.fillStyle = c2; g.fillRect(N / 2, 0, N / 2, N / 2); g.fillRect(0, N / 2, N / 2, N / 2);
    g.strokeStyle = mk; g.lineWidth = 3; g.strokeRect(1.5, 1.5, N - 3, N - 3);
    const tex = new T.CanvasTexture(cv);
    tex.wrapS = tex.wrapT = T.RepeatWrapping; tex.repeat.set(40, 40); tex.anisotropy = 8;
    return tex;
  }

  class Arrow {
    constructor(parent, color) {
      this.g = new T.Group();
      const mat = new T.MeshPhongMaterial({ color: color || new T.Color(1, 0.3, 0.3), emissive: new T.Color(0.25, 0.05, 0.05), shininess: 40 });
      this.shaft = new T.Mesh(new T.CylinderGeometry(1, 1, 1, 18), mat);
      this.head = new T.Mesh(new T.ConeGeometry(1, 1, 22), mat);
      this.g.add(this.shaft, this.head); this.g.visible = false; parent.add(this.g);
      shadowed(this.g, true, false);
    }
    /** p0、p1 为 MuJoCo 坐标；w 为箭杆半径。 */
    set(p0, p1, w) {
      const a = mj(...p0), b = mj(...p1), d = new T.Vector3().subVectors(b, a), L = d.length();
      if (L < 1e-4) { this.g.visible = false; return; }
      this.g.visible = true;
      const hl = Math.min(L * 0.45, w * 5), sl = L - hl;
      this.g.position.copy(a);
      this.g.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), d.clone().normalize());
      this.shaft.scale.set(w * 0.55, sl, w * 0.55); this.shaft.position.set(0, sl / 2, 0);
      this.head.scale.set(w * 1.5, hl, w * 1.5); this.head.position.set(0, sl + hl / 2, 0);
    }
    hide() { this.g.visible = false; }
  }

  class Trail {
    constructor(parent, color, n) {
      this.n = n || 600; this.pts = [];
      this.geo = new T.BufferGeometry();
      this.geo.setAttribute('position', new T.BufferAttribute(new Float32Array(this.n * 3), 3));
      this.line = new T.Line(this.geo, new T.LineBasicMaterial({ color: color || 0xffd246, transparent: true, opacity: 0.85 }));
      this.line.frustumCulled = false; parent.add(this.line); this.geo.setDrawRange(0, 0);
    }
    add(p) {
      this.pts.push(mj(...p)); if (this.pts.length > this.n) this.pts.shift();
      const a = this.geo.attributes.position.array;
      this.pts.forEach((v, i) => { a[3 * i] = v.x; a[3 * i + 1] = v.y; a[3 * i + 2] = v.z; });
      this.geo.attributes.position.needsUpdate = true; this.geo.setDrawRange(0, this.pts.length);
    }
    clear() { this.pts = []; this.geo.setDrawRange(0, 0); }
  }

  class Stage {
    constructor(container) {
      this.el = container;
      const r = (this.renderer = new T.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true }));
      r.setPixelRatio(Math.min(G.devicePixelRatio || 1, 2));
      r.shadowMap.enabled = true; r.shadowMap.type = T.PCFSoftShadowMap;
      container.appendChild(r.domElement);
      r.domElement.className = 'stage-canvas';
      const s = (this.scene = new T.Scene());
      this.camera = new T.PerspectiveCamera(45, 1, 0.01, 80);
      s.add(this.camera);
      // 天空：MuJoCo gradient skybox（rgb1 顶部 → rgb2 底部）
      const sky = new T.Mesh(new T.SphereGeometry(50, 32, 16), new T.ShaderMaterial({
        side: T.BackSide, depthWrite: false, fog: false,
        uniforms: { top: { value: col(0.10, 0.13, 0.19) }, bot: { value: col(0.02, 0.03, 0.05) } },
        vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0);}',
        fragmentShader: 'uniform vec3 top; uniform vec3 bot; varying vec3 vP; void main(){ float t = clamp(vP.y*0.5+0.5,0.0,1.0); gl_FragColor = vec4(mix(bot, top, t),1.0);}',
      }));
      sky.renderOrder = -10; this.sky = sky; s.add(sky);
      s.fog = new T.Fog(new T.Color(0.06, 0.075, 0.11), 7, 26);
      // 地面
      const floor = new T.Mesh(new T.PlaneGeometry(40, 40), new T.MeshPhongMaterial({ map: checkerTexture(), specular: new T.Color(0.05, 0.05, 0.06), shininess: 12 }));
      floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; s.add(floor);
      // 灯光（与 sim3d.py 相同的位置/方向/强度）
      s.add(new T.AmbientLight(new T.Color(0.25, 0.25, 0.28), 1));
      this.head = new T.DirectionalLight(new T.Color(0.35, 0.35, 0.38), 1);
      this.head.position.set(0, 0, 0); this.head.target.position.set(0, 0, -1);
      this.camera.add(this.head); this.camera.add(this.head.target);
      const L1 = (this.key = new T.DirectionalLight(new T.Color(0.75, 0.75, 0.75), 1));
      L1.castShadow = true; L1.shadow.mapSize.set(2048, 2048);
      const sc = L1.shadow.camera; sc.left = -5; sc.right = 5; sc.top = 5; sc.bottom = -5; sc.near = 0.5; sc.far = 20;
      L1.shadow.bias = -0.0006; L1.shadow.normalBias = 0.01;
      s.add(L1, L1.target);
      const L2 = new T.DirectionalLight(new T.Color(0.25, 0.27, 0.32), 1);
      L2.position.copy(mj(-3, 3, 4)); L2.target.position.copy(mj(-3 + 0.5, 3 - 0.5, 4 - 1)); s.add(L2, L2.target);
      this.world = new T.Group(); s.add(this.world);
      this.fx = new T.Group(); s.add(this.fx);
      this.carts = {}; this.arrows = {}; this.markers = {}; this.trails = {}; this.hitMeshes = [];
      // 相机（MuJoCo 自由相机语义：lookat / distance / azimuth / elevation）
      this.cam = { lookat: [0, 0, 0.35], dist: 3.0, az: 90, el: -12 };
      this.camGoal = Object.assign({}, this.cam, { lookat: this.cam.lookat.slice() });
      this.user = { daz: 0, del: 0, zoom: 1, pan: [0, 0] };
      this.bindMouse();
      this.resize();
      if (G.ResizeObserver) new ResizeObserver(() => this.resize()).observe(container);
      else G.addEventListener('resize', () => this.resize());
    }

    resize() {
      const w = this.el.clientWidth || 800, h = this.el.clientHeight || 450;
      this.w = w; this.h = h;
      this.renderer.setSize(w, h, false);
      this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
    }

    bindMouse() {
      const cv = this.renderer.domElement; let drag = null;
      cv.addEventListener('contextmenu', (e) => e.preventDefault());
      cv.addEventListener('pointerdown', (e) => {
        if (e.button === 0 && this.onDisturb && this.hitMeshes.length) {
          const hit = this.pickHit(e);
          if (hit) {
            const u = hit.object.userData;
            const yMj = u.kind === 'pend' ? this.pend.y : (this.carts[u.cart] ? this.carts[u.cart].y : 0);
            const pt = this.pickPlaneY(e, yMj);
            drag = { mode: 'disturb', x: e.clientX, y: e.clientY, moved: false, u, yMj, pt };
            cv.setPointerCapture(e.pointerId);
            cv.style.cursor = 'grabbing';
            this.onDisturb({ phase: 'start', ...u, pt });
            return;
          }
        }
        drag = { mode: 'cam', x: e.clientX, y: e.clientY, b: e.button, shift: e.shiftKey, moved: false };
        cv.setPointerCapture(e.pointerId);
      });
      cv.addEventListener('pointermove', (e) => {
        if (!drag) {
          if (this.onDisturb && this.hitMeshes.length) {
            const hit = this.pickHit(e);
            cv.style.cursor = hit ? 'pointer' : 'grab';
          }
          return;
        }
        const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
        if (Math.abs(dx) + Math.abs(dy) > 4) drag.moved = true;
        if (drag.mode === 'disturb') {
          const pt = this.pickPlaneY(e, drag.yMj);
          drag.pt = pt;
          this.onDisturb({ phase: 'move', ...drag.u, pt });
          return;
        }
        drag.x = e.clientX; drag.y = e.clientY;
        if (drag.b === 2 || drag.shift) { const k = this.cam.dist / this.h; this.user.pan[0] -= dx * k; this.user.pan[1] += dy * k; }
        else { this.user.daz -= dx * 0.3; this.user.del = Math.max(-80, Math.min(30, this.user.del - dy * 0.25)); }
      });
      const finish = (e) => {
        if (!drag) return;
        if (drag.mode === 'disturb') {
          this.onDisturb({ phase: 'end', ...drag.u, pt: drag.pt, clicked: !drag.moved });
          cv.style.cursor = 'grab';
        } else if (!drag.moved && drag.b === 0 && this.onClick) {
          this.onClick(this.pickFloor(e), e);
        }
        drag = null;
      };
      cv.addEventListener('pointerup', finish);
      cv.addEventListener('pointercancel', finish);
      cv.addEventListener('wheel', (e) => { e.preventDefault(); this.user.zoom = Math.max(0.35, Math.min(3, this.user.zoom * Math.exp(e.deltaY * 0.001))); }, { passive: false });
      cv.addEventListener('dblclick', () => this.resetView());
    }
    resetView() { this.user = { daz: 0, del: 0, zoom: 1, pan: [0, 0] }; }

    _ray(e) {
      const r = this.renderer.domElement.getBoundingClientRect();
      const v = new T.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
      const rc = new T.Raycaster(); rc.setFromCamera(v, this.camera);
      return rc;
    }
    pickHit(e) {
      const hits = this._ray(e).intersectObjects(this.hitMeshes, false);
      return hits.length ? hits[0] : null;
    }
    /** 鼠标投射到竖直平面 y = yMj（MuJoCo 坐标）。 */
    pickPlaneY(e, yMj) {
      const rc = this._ray(e), pl = new T.Plane(new T.Vector3(0, 0, 1), yMj), hit = new T.Vector3();
      if (!rc.ray.intersectPlane(pl, hit)) return null;
      return [hit.x, -hit.z, hit.y];
    }
    /** 鼠标点到 z=0 地面上的 MuJoCo 坐标。 */
    pickFloor(e) {
      const rc = this._ray(e), pl = new T.Plane(new T.Vector3(0, 1, 0), 0), hit = new T.Vector3();
      if (!rc.ray.intersectPlane(pl, hit)) return null;
      return [hit.x, -hit.z, 0];
    }

    setCamera(c, snap) {
      Object.assign(this.camGoal, c);
      if (c.lookat) this.camGoal.lookat = c.lookat.slice();
      if (snap) { this.cam = Object.assign({}, this.camGoal, { lookat: this.camGoal.lookat.slice() }); }
    }
    look(x, y, z) { this.camGoal.lookat = [x, y === undefined ? this.camGoal.lookat[1] : y, z === undefined ? this.camGoal.lookat[2] : z]; }

    updateCamera(dt) {
      const k = 1 - Math.exp(-dt * 4), c = this.cam, gl = this.camGoal;
      for (let i = 0; i < 3; i++) c.lookat[i] += (gl.lookat[i] - c.lookat[i]) * k;
      c.dist += (gl.dist - c.dist) * k; c.az += (gl.az - c.az) * k; c.el += (gl.el - c.el) * k;
      const az = ((c.az + this.user.daz) * Math.PI) / 180, el = (Math.max(-85, Math.min(5, c.el + this.user.del)) * Math.PI) / 180;
      const d = c.dist * this.user.zoom;
      const fw = [Math.cos(el) * Math.cos(az), Math.cos(el) * Math.sin(az), Math.sin(el)];
      const right = [Math.sin(az), -Math.cos(az), 0];
      const la = [c.lookat[0] + right[0] * this.user.pan[0], c.lookat[1] + right[1] * this.user.pan[0], c.lookat[2] + this.user.pan[1]];
      const pos = [la[0] - d * fw[0], la[1] - d * fw[1], la[2] - d * fw[2]];
      this.camera.position.copy(mj(...pos));
      this.camera.up.set(0, 1, 0);
      this.camera.lookAt(mj(...la));
      // 主光源阴影跟随视点
      const L = this.key, lx = la[0], ly = la[1];
      L.position.copy(mj(lx + 1.5, ly - 2.5, 5)); L.target.position.copy(mj(lx + 1.5 - 0.3 * 5, ly - 2.5 + 0.5 * 5, 0));
      this.sky.position.copy(this.camera.position);
    }

    // ---------------- 场景内容 ----------------
    clear() {
      const disposeTree = (o) => o.traverse((c) => { if (c.geometry) c.geometry.dispose(); if (c.material && c.material.map && c.material.map !== this._keepMap) {} });
      [this.world, this.fx].forEach((g) => { disposeTree(g); while (g.children.length) g.remove(g.children[0]); });
      this.carts = {}; this.arrows = {}; this.markers = {}; this.trails = {}; this.hitMeshes = []; this.surface = null; this.pend = null;
    }

    /** cfg: {tracks:[{y, half, redFrom}], carts:[{name, y, poles:[[L, yoff]], ghost, accent}], pendulum:{x,y,pivotZ}} */
    configure(cfg) {
      this.clear();
      (cfg.tracks || []).forEach((t) => this.addTrack(t.y || 0, t.half || 2.5, t.redFrom));
      (cfg.carts || []).forEach((c) => this.addCart(c));
      if (cfg.pendulum) this.addPendulum(cfg.pendulum);
    }

    addTrack(y, half, redFrom) {
      const g = new T.Group(), railM = phong(C.rail);
      g.add(box([half, 0.012, 0.008], [0, y - 0.085, 0.008], railM));
      g.add(box([half, 0.012, 0.008], [0, y + 0.085, 0.008], railM));
      for (const sx of [-1, 1]) g.add(box([0.03, 0.15, 0.06], [sx * (half + 0.03), y, 0.06], phong(C.stop)));
      const tickM = phong(C.tick), zeroM = phong(C.zero);
      for (let k = -Math.floor(half / 0.5) * 0.5; k <= half + 1e-6; k += 0.5) {
        const big = Math.abs(k) < 1e-6;
        g.add(box([big ? 0.012 : 0.006, 0.05, 0.002], [k, y - 0.2, 0.002], big ? zeroM : tickM));
      }
      if (redFrom) {
        const w = (half - redFrom) / 2, m = phong(C.red, 0.55);
        for (const sx of [-1, 1]) g.add(box([w, 0.16, 0.001], [sx * (redFrom + w), y, 0.0015], m));
      }
      shadowed(g, true, true);
      this.world.add(g);
      return g;
    }

    addCart(c) {
      const ghost = !!c.ghost, a = ghost ? 0.32 : 1;
      const cc = ghost ? C.ghostCart : c.color ? col(...c.color) : C.cart;
      const pc = ghost ? C.ghost : C.pole, bc = ghost ? C.ghost : c.bob ? col(...c.bob) : C.bob;
      const acc = ghost ? C.ghost : c.accent ? col(...c.accent) : C.accent;
      const root = new T.Group(); root.position.copy(mj(0, c.y || 0, c.z || 0));
      const body = new T.Group(); root.add(body);
      body.add(box([0.17, 0.11, 0.045], [0, 0, 0.105], phong(cc, a)));
      body.add(box([0.172, 0.03, 0.009], [0, 0, 0.152], phong(acc, a)));
      if (!ghost) for (const wx of [-0.11, 0.11]) for (const wy of [-0.085, 0.085]) body.add(cylY(0.04, 0.015, [wx, wy, 0.04], phong(C.wheel)));
      body.add(cylZ(0.02, 0.03, [0, 0, PIVOT_Z - 0.02], phong(acc, a)));
      const invMat = new T.MeshBasicMaterial({ visible: false });
      if (!ghost) {
        const ch = new T.Mesh(new T.BoxGeometry(0.42, 0.22, 0.28), invMat);
        ch.position.copy(mj(0, 0, 0.105)); ch.userData = { kind: 'cart', cart: c.name, pole: 0 };
        body.add(ch); this.hitMeshes.push(ch);
      }
      const poles = [];
      (c.poles || [[0.6, 0]]).forEach(([L, yoff, pbc], idx) => {
        const pg = new T.Group(); pg.position.copy(mj(0, yoff, PIVOT_Z));
        const cap = new T.Mesh(new T.CapsuleGeometry(0.014, L, 6, 16), phong(pc, a)); cap.position.set(0, L / 2, 0);
        const bcol = ghost ? C.ghost : pbc ? col(...pbc) : bc;
        const bob = new T.Mesh(new T.SphereGeometry(0.05, 32, 20), phong(bcol, a)); bob.position.set(0, L, 0);
        const hinge = cylY(0.022, 0.03, [0, 0, 0], phong(C.hinge, a));
        pg.add(cap, bob, hinge);
        if (!ghost) {
          const bh = new T.Mesh(new T.SphereGeometry(0.16, 12, 8), invMat);
          bh.position.set(0, L, 0); bh.userData = { kind: 'bob', cart: c.name, pole: idx };
          const ph = new T.Mesh(new T.CylinderGeometry(0.07, 0.07, L, 8), invMat);
          ph.position.set(0, L / 2, 0); ph.userData = { kind: 'bob', cart: c.name, pole: idx };
          pg.add(bh, ph); this.hitMeshes.push(bh, ph);
        }
        body.add(pg); poles.push({ g: pg, L, yoff });
      });
      if (!ghost) shadowed(root, true, true);
      else root.traverse((o) => { if (o.isMesh) o.renderOrder = 5; });
      this.world.add(root);
      this.carts[c.name] = { root, body, poles, y: c.y || 0, z: c.z || 0, p: 0, th: [0] };
      return this.carts[c.name];
    }

    /** 支点固定的单摆（李雅普诺夫一节）：同款摆杆/摆球/铰链装在立柱顶端。 */
    addPendulum(o) {
      const g = new T.Group(), x = o.x || 0, y = o.y || 0, pz = o.pivotZ || 0.8;
      g.add(box([0.16, 0.12, 0.02], [x, y + 0.1, 0.02], phong(C.cart)));
      g.add(box([0.025, 0.025, pz / 2], [x, y + 0.12, pz / 2], phong(C.cart)));
      g.add(box([0.03, 0.08, 0.02], [x, y + 0.06, pz], phong(C.accent)));
      const pg = new T.Group(); pg.position.copy(mj(x, y, pz));
      const cap = new T.Mesh(new T.CapsuleGeometry(0.014, 0.6, 6, 16), phong(C.pole)); cap.position.set(0, 0.3, 0);
      const bob = new T.Mesh(new T.SphereGeometry(0.05, 32, 20), phong(C.bob)); bob.position.set(0, 0.6, 0);
      pg.add(cap, bob, cylY(0.022, 0.03, [0, 0, 0], phong(C.hinge)));
      const bh = new T.Mesh(new T.SphereGeometry(0.16, 12, 8), new T.MeshBasicMaterial({ visible: false }));
      bh.position.set(0, 0.6, 0); bh.userData = { kind: 'pend', cart: 'pend', pole: 0 };
      pg.add(bh); this.hitMeshes.push(bh);
      g.add(pg); shadowed(g, true, true); this.world.add(g);
      this.pend = { g, pg, x, y, pz, phi: 0 };
    }
    setPendulum(phi) { if (this.pend) { this.pend.pg.rotation.z = -phi; this.pend.phi = phi; } }
    pendBobPos() { if (!this.pend) return [0, 0, 0]; return [this.pend.x + 0.6 * Math.sin(this.pend.phi), this.pend.y, this.pend.pz + 0.6 * Math.cos(this.pend.phi)]; }

    setCart(name, p, ths) {
      const c = this.carts[name]; if (!c) return;
      c.p = p; c.th = Array.isArray(ths) ? ths : [ths];
      c.body.position.x = p;
      c.poles.forEach((pl, i) => { pl.g.rotation.z = -(c.th[i] !== undefined ? c.th[i] : c.th[0]); });
    }
    showCart(name, v) { const c = this.carts[name]; if (c) c.root.visible = v; }
    bobPos(name, k) {
      const c = this.carts[name]; k = k || 0; const pl = c.poles[k], th = c.th[k] !== undefined ? c.th[k] : c.th[0];
      return [c.p + pl.L * Math.sin(th), c.y + pl.yoff, c.z + PIVOT_Z + pl.L * Math.cos(th)];
    }
    arrow(key, color) { if (!this.arrows[key]) this.arrows[key] = new Arrow(this.fx, color); return this.arrows[key]; }
    trail(key, color, n) { if (!this.trails[key]) this.trails[key] = new Trail(this.fx, color, n); return this.trails[key]; }

    /** 目标位置标记（黄色半透明旗杆 + 地面圆环）。 */
    marker(key, color) {
      if (this.markers[key]) return this.markers[key];
      const g = new T.Group(), cl = color || new T.Color(1, 0.84, 0.27);
      const ring = new T.Mesh(new T.RingGeometry(0.06, 0.1, 40), new T.MeshBasicMaterial({ color: cl, transparent: true, opacity: 0.8, side: T.DoubleSide, depthWrite: false }));
      ring.rotation.x = -Math.PI / 2; ring.position.y = 0.004;
      const pole = new T.Mesh(new T.CylinderGeometry(0.005, 0.005, 0.9, 8), new T.MeshBasicMaterial({ color: cl, transparent: true, opacity: 0.55 }));
      pole.position.y = 0.45;
      const flag = new T.Mesh(new T.PlaneGeometry(0.14, 0.08), new T.MeshBasicMaterial({ color: cl, transparent: true, opacity: 0.75, side: T.DoubleSide }));
      flag.position.set(0.07, 0.86, 0);
      g.add(ring, pole, flag); this.fx.add(g);
      const mk = { g, set: (x, y) => { g.position.copy(mj(x, y || 0, 0)); g.visible = true; }, hide: () => (g.visible = false) };
      this.markers[key] = mk; return mk;
    }

    /** 能量地形曲面（李雅普诺夫一节）。V(θ, ω) 映射到世界坐标：中心 c、宽 sx、深 sy、高 sz。 */
    setSurface(fn, opt) {
      if (this.surface) { this.fx.remove(this.surface.g); }
      const N = 56, g = new T.Group();
      const geo = new T.PlaneGeometry(1, 1, N, N), pos = geo.attributes.position, colors = new Float32Array(pos.count * 3);
      let vmin = Infinity, vmax = -Infinity; const vals = [];
      for (let i = 0; i < pos.count; i++) {
        const u = pos.getX(i) + 0.5, v = pos.getY(i) + 0.5;
        const th = (u * 2 - 1) * opt.rth, om = (v * 2 - 1) * opt.rom, V = fn(th, om);
        vals.push(V); vmin = Math.min(vmin, V); vmax = Math.max(vmax, V);
      }
      const cmap = opt.cmap || MC.cmap.viridis;
      const map = (th, om, V) => mj(opt.c[0] + (th / opt.rth) * opt.sx, opt.c[1] + (om / opt.rom) * opt.sy, opt.c[2] + ((V - vmin) / (vmax - vmin)) * opt.sz);
      for (let i = 0; i < pos.count; i++) {
        const u = pos.getX(i) + 0.5, v = pos.getY(i) + 0.5, th = (u * 2 - 1) * opt.rth, om = (v * 2 - 1) * opt.rom;
        const p = map(th, om, vals[i]); pos.setXYZ(i, p.x, p.y, p.z);
        const c = cmap((vals[i] - vmin) / (vmax - vmin)); colors[3 * i] = c[0]; colors[3 * i + 1] = c[1]; colors[3 * i + 2] = c[2];
      }
      geo.setAttribute('color', new T.BufferAttribute(colors, 3)); geo.computeVertexNormals();
      const mesh = new T.Mesh(geo, new T.MeshPhongMaterial({ vertexColors: true, side: T.DoubleSide, transparent: true, opacity: 0.9, shininess: 20, specular: new T.Color(0.1, 0.1, 0.1) }));
      const wire = new T.LineSegments(new T.WireframeGeometry(new T.PlaneGeometry(1, 1, 14, 14)), new T.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.12 }));
      // 线框单独计算
      const wp = wire.geometry.attributes.position;
      for (let i = 0; i < wp.count; i++) { const u = wp.getX(i) + 0.5, v = wp.getY(i) + 0.5, th = (u * 2 - 1) * opt.rth, om = (v * 2 - 1) * opt.rom; const p = map(th, om, fn(th, om)); wp.setXYZ(i, p.x, p.y + 0.002, p.z); }
      mesh.castShadow = true; mesh.receiveShadow = true;
      const ball = new T.Mesh(new T.SphereGeometry(0.045, 24, 16), new T.MeshPhongMaterial({ color: 0xffd246, emissive: 0x3a2a00 }));
      ball.castShadow = true;
      g.add(mesh, wire, ball); this.fx.add(g);
      const tr = new Trail(g, 0xffd246, 400);
      this.surface = { g, ball, tr, map: (th, om) => map(Math.max(-opt.rth, Math.min(opt.rth, th)), Math.max(-opt.rom, Math.min(opt.rom, om)), fn(th, om)), opt, fn, vmin, vmax };
      return this.surface;
    }
    setBall(th, om, addTrail) {
      const s = this.surface; if (!s) return;
      const inside = Math.abs(th) <= s.opt.rth && Math.abs(om) <= s.opt.rom;
      const p = s.map(th, om); p.y += 0.045; s.ball.position.copy(p);
      if (addTrail && inside) { const q = s.map(th, om); s.tr.pts.push(new T.Vector3(q.x, q.y + 0.01, q.z)); if (s.tr.pts.length > s.tr.n) s.tr.pts.shift(); const a = s.tr.geo.attributes.position.array; s.tr.pts.forEach((v, i) => { a[3 * i] = v.x; a[3 * i + 1] = v.y; a[3 * i + 2] = v.z; }); s.tr.geo.attributes.position.needsUpdate = true; s.tr.geo.setDrawRange(0, s.tr.pts.length); }
    }

    /** MuJoCo 坐标 → 画布像素。 */
    project(p) {
      const v = mj(...p).project(this.camera);
      return { x: ((v.x + 1) / 2) * this.w, y: ((1 - v.y) / 2) * this.h, vis: v.z < 1 };
    }

    render(dt) { this.updateCamera(dt || 0.016); this.renderer.render(this.scene, this.camera); }
  }

  // viridis / magma 色表（10 个锚点线性插值）
  const VIR = [[0.267, 0.005, 0.329], [0.283, 0.141, 0.458], [0.254, 0.265, 0.53], [0.207, 0.372, 0.553], [0.164, 0.471, 0.558], [0.128, 0.567, 0.551], [0.135, 0.659, 0.518], [0.267, 0.749, 0.441], [0.478, 0.821, 0.318], [0.741, 0.873, 0.15], [0.993, 0.906, 0.144]];
  const MAG = [[0.001, 0.0, 0.014], [0.078, 0.054, 0.211], [0.232, 0.06, 0.437], [0.39, 0.1, 0.502], [0.55, 0.161, 0.506], [0.716, 0.215, 0.475], [0.869, 0.288, 0.409], [0.967, 0.439, 0.359], [0.995, 0.624, 0.427], [0.997, 0.81, 0.565], [0.987, 0.991, 0.75]];
  const mkmap = (tab) => (t) => { t = Math.max(0, Math.min(1, t)) * (tab.length - 1); const i = Math.min(tab.length - 2, Math.floor(t)), f = t - i; return tab[i].map((v, k) => v + (tab[i + 1][k] - v) * f); };
  MC.cmap = { viridis: mkmap(VIR), magma: mkmap(MAG) };
  MC.Stage = Stage;
  MC.PIVOT_Z = PIVOT_Z;
})(window);

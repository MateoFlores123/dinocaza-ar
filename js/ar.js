/* =====================================================================
   DinoCaza AR · ar.js
   Escena 3D + realidad aumentada:
   - Video de la cámara trasera como fondo (getUserMedia)
   - Orientación del celular (giroscopio) para que el dinosaurio quede
     "anclado" en el mundo real mientras mueves el teléfono
   - Arrastrar para mirar si no hay giroscopio
   - Entorno 3D (Dino Park + volcán Misti) cuando no hay cámara
   - Sombras de contacto sobre el piso real (ShadowMaterial)
   ===================================================================== */
(function () {
  var T = THREE;
  var R = {
    renderer: null, scene: null, camera: null, video: null, stream: null,
    mode: '3d', active: false, actors: [], frameCbs: [],
    gyro: { on: false, has: false, q: new T.Quaternion(), alphaOffset: 0, last: null },
    look: { yaw: 0, pitch: -0.12, ty: null, tp: null }, drag: true
  };
  var clock = new T.Clock(), env = null, shadowPlane = null, sun = null, hemi = null, tweens = [];
  var euler = new T.Euler(), zee = new T.Vector3(0, 0, 1), q0 = new T.Quaternion(), q1 = new T.Quaternion(-Math.sqrt(0.5), 0, 0, Math.sqrt(0.5));
  var shakeAmt = 0;

  /* ---------------- Interpolaciones (tweens) ---------------- */
  DC.tween = function (dur, fn, easeName) {
    return new Promise(function (res) { tweens.push({ t: 0, dur: dur, fn: fn, res: res, ease: easeName || 'inout' }); });
  };
  function easeF(name, u) {
    if (name === 'linear') return u;
    if (name === 'out') return 1 - Math.pow(1 - u, 3);
    if (name === 'in') return u * u * u;
    if (name === 'back') { var c = 1.70158; return 1 + (c + 1) * Math.pow(u - 1, 3) + c * Math.pow(u - 1, 2); }
    return u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2;
  }
  DC.wait = function (s) { return DC.tween(s, function () {}); };

  /* ---------------- Inicialización ---------------- */
  R.init = function (stage) {
    var lite = DC.Store.get().settings.lite;
    R.stage = stage;
    R.video = stage.querySelector('video');
    var r = new T.WebGLRenderer({ antialias: !lite, alpha: true, preserveDrawingBuffer: false, powerPreference: 'high-performance' });
    r.setPixelRatio(Math.min(window.devicePixelRatio || 1, lite ? 1 : 2));
    r.setClearColor(0x000000, 0);
    r.shadowMap.enabled = !lite;
    r.shadowMap.type = T.PCFSoftShadowMap;
    R.perf = DC.Perf.attach(r, { max: lite ? 1 : 2, min: 0.9, start: lite ? 1 : 1.6 });
    DC.Look.setup(r, 0.85);
    stage.insertBefore(r.domElement, stage.querySelector('#hud'));
    r.domElement.className = 'gl';
    R.renderer = r;

    var sc = new T.Scene();
    R.scene = sc;
    var cam = new T.PerspectiveCamera(62, 1, 0.05, 900);
    cam.position.set(0, 1.5, 0);
    cam.rotation.order = 'YXZ';
    R.camera = cam;
    sc.add(cam);
    /* luz de relleno desde la cámara: el dinosaurio nunca queda a contraluz */
    var camFill = new T.DirectionalLight('#fff6e8', 0.42); camFill.position.set(0.3, 0.6, 1); cam.add(camFill); cam.add(camFill.target); camFill.target.position.set(0, 0, -5);

    hemi = new T.HemisphereLight('#fff3dd', '#6b5a3a', 0.85);
    sc.add(hemi);
    sun = new T.DirectionalLight('#fff1d6', 1.35);
    sun.position.set(4, 9, 3);
    sun.target.position.set(0, 0, -4);
    sun.castShadow = true;
    var sz = lite ? 512 : 1024;
    sun.shadow.mapSize.set(sz, sz);
    var sh = sun.shadow.camera;
    sh.left = -9; sh.right = 9; sh.top = 9; sh.bottom = -9; sh.near = 0.5; sh.far = 40;
    sun.shadow.bias = -0.0008;
    sun.shadow.radius = 4;
    sc.add(sun); sc.add(sun.target);

    shadowPlane = new T.Mesh(new T.PlaneGeometry(60, 60), new T.ShadowMaterial({ opacity: 0.38 }));
    shadowPlane.rotation.x = -Math.PI / 2;
    shadowPlane.receiveShadow = true;
    sc.add(shadowPlane);

    DC.FX.init(sc);
    buildEnv();
    R.setMode('3d');
    resize();
    window.addEventListener('resize', resize);
    window.addEventListener('orientationchange', function () { setTimeout(resize, 300); });
    bindDrag(r.domElement);
    loop();
  };

  function resize() {
    if (!R.renderer) return;
    var w = R.stage.clientWidth || window.innerWidth, h = R.stage.clientHeight || window.innerHeight;
    R.renderer.setSize(w, h, false);
    R.renderer.domElement.style.width = '100%';
    R.renderer.domElement.style.height = '100%';
    R.camera.aspect = w / h;
    R.camera.fov = w > h ? 50 : 68;
    R.camera.updateProjectionMatrix();
  }
  R.resize = resize;

  /* ---------------- Modo AR / 3D ---------------- */
  /* Ambientación del encuentro según el hábitat (en el modo parque 3D) */
  var themeG = null;
  R.setTheme = function (zid) {
    if (!env) return;
    if (themeG) { env.remove(themeG); themeG.traverse(function (o) { if (o.geometry) o.geometry.dispose(); }); }
    themeG = new T.Group(); env.add(themeG);
    var th = { 1: { g: null, tint: '#ffffff', fog: '#e9cfa4' }, 2: { g: null, tint: '#9cc59a', fog: '#cfe0c2' }, 3: { g: null, tint: '#e2ecc0', fog: '#d8e8ea' },
      4: { g: '#c7a27a', fog: '#e8d3b4' }, 5: { g: '#4a3c37', fog: '#b99a86' }, 6: { g: '#e8c88c', fog: '#f1dcb1' }, 7: { g: '#f2f7fb', fog: '#e4f0f8' } }[zid] || { tint: '#ffffff', fog: '#e9cfa4' };
    var gm = R.grass.material;
    if (th.g) { gm.map = null; gm.color.set(th.g); } else { gm.map = R.grassMap; gm.color.set(th.tint || '#ffffff'); }
    gm.needsUpdate = true;
    R.fogColor = th.fog; if (R.scene.fog) R.scene.fog.color.set(th.fog).convertSRGBToLinear();
    function m(c, o) { o = o || {}; return new T.MeshStandardMaterial({ color: c, roughness: o.r === undefined ? 0.85 : o.r, metalness: o.m || 0, flatShading: true, emissive: o.em || '#000000', emissiveIntensity: o.ei || 0, transparent: !!o.op, opacity: o.op || 1 }); }
    function put(mesh, a, d, y) { mesh.position.set(Math.cos(a) * d, y || 0, Math.sin(a) * d); mesh.castShadow = true; mesh.receiveShadow = true; themeG.add(mesh); return mesh; }
    var r = function () { return Math.random(); };
    if (zid === 7) {
      for (var i = 0; i < 14; i++) put(new T.Mesh(new T.SphereGeometry(1, 12, 8, 0, 6.29, 0, 1.57), m('#ffffff', { r: 1 })), r() * 6.28, 11 + r() * 22).scale.set(2 + r() * 3, 0.6 + r(), 2 + r() * 3);
      for (var k = 0; k < 16; k++) { var ic = put(new T.Mesh(new T.OctahedronGeometry(0.6, 0), m('#bfe9ff', { r: 0.15, op: 0.85, em: '#4fb6ff', ei: 0.3 })), r() * 6.28, 10 + r() * 20, 1); ic.scale.set(0.7, 1.6 + r() * 2, 0.7); }
      var bulbs = ['#ff4d4d', '#ffd23f', '#4dc3ff', '#7dff8a'];
      for (var t = 0; t < 5; t++) { var a = r() * 6.28, d = 12 + r() * 14, tg = new T.Group(); tg.position.set(Math.cos(a) * d, 0, Math.sin(a) * d); themeG.add(tg);
        [[1.8, 2.2, 2.3], [1.35, 1.9, 3.4], [0.9, 1.6, 4.4]].forEach(function (c) { var cn = new T.Mesh(new T.ConeGeometry(c[0], c[1], 8), m('#2f7a3f')); cn.position.y = c[2]; cn.castShadow = true; tg.add(cn); });
        for (var b = 0; b < 10; b++) { var bl = new T.Mesh(new T.SphereGeometry(0.12, 6, 5), m(bulbs[b % 4], { em: bulbs[b % 4], ei: 1.2 })); var lv = r(); bl.position.set(Math.cos(b * 2.3) * (1.6 - lv * 1.2), 1.8 + lv * 2.8, Math.sin(b * 2.3) * (1.6 - lv * 1.2)); tg.add(bl); } }
    } else if (zid === 6) {
      for (var j = 0; j < 12; j++) put(new T.Mesh(new T.SphereGeometry(1, 14, 8, 0, 6.29, 0, 1.57), m('#e6c487', { r: 1 })), r() * 6.28, 14 + r() * 24).scale.set(4 + r() * 5, 1 + r() * 1.5, 3 + r() * 4);
      for (var c2 = 0; c2 < 12; c2++) { var cg = new T.Group(), a2 = r() * 6.28, d2 = 10 + r() * 20; cg.position.set(Math.cos(a2) * d2, 0, Math.sin(a2) * d2); themeG.add(cg);
        var tr = new T.Mesh(new T.CylinderGeometry(0.35, 0.4, 3, 8), m('#4c9a4f')); tr.position.y = 1.5; tr.castShadow = true; cg.add(tr);
        var arm = new T.Mesh(new T.CylinderGeometry(0.2, 0.2, 1, 8), m('#55a858')); arm.position.set(0.6, 1.9, 0); cg.add(arm); }
    } else if (zid === 5) {
      for (var l = 0; l < 6; l++) { var lp = put(new T.Mesh(new T.CircleGeometry(1.5 + r() * 2, 18), m('#ff6a10', { em: '#ff4a10', ei: 1.4, r: 0.4 })), r() * 6.28, 11 + r() * 18, 0.05); lp.rotation.x = -Math.PI / 2; }
      for (var q = 0; q < 18; q++) put(new T.Mesh(new T.DodecahedronGeometry(0.6 + r() * 1.4, 0), m('#2f2624')), r() * 6.28, 10 + r() * 24, 0.3);
    } else if (zid === 3) {
      var wa = new T.Mesh(new T.CircleGeometry(22, 48), m('#2e8fb0', { r: 0.1, m: 0.3 })); wa.rotation.x = -Math.PI / 2; wa.position.set(-30, 0.05, -14); themeG.add(wa);
      for (var e = 0; e < 40; e++) { var ra = r() * 6.28, rd = 21 + r() * 2.5, rd2 = new T.Mesh(new T.CylinderGeometry(0.04, 0.05, 1.4 + r(), 4), m('#6f9a3a')); rd2.position.set(-30 + Math.cos(ra) * rd, 0.7, -14 + Math.sin(ra) * rd); themeG.add(rd2); }
    } else if (zid === 4) {
      var cols = ['#c49a6c', '#b0835a', '#d3ad7d'];
      for (var n = 0; n < 7; n++) { var mg = new T.Group(), a3 = r() * 6.28, d3 = 16 + r() * 20; mg.position.set(Math.cos(a3) * d3, 0, Math.sin(a3) * d3); themeG.add(mg); var h = 0, rad = 3 + r() * 3;
        for (var ly = 0; ly < 4; ly++) { var lh = 1.5 + r(); var cy = new T.Mesh(new T.CylinderGeometry(rad * (1 - ly * 0.08), rad * (1.04 - ly * 0.08), lh, 7), m(cols[ly % 3])); cy.position.y = h + lh / 2; cy.castShadow = true; mg.add(cy); h += lh; } }
    } else if (zid === 2) {
      for (var f = 0; f < 30; f++) { var fg = new T.Group(), a4 = r() * 6.28, d4 = 9 + r() * 16; fg.position.set(Math.cos(a4) * d4, 0, Math.sin(a4) * d4); themeG.add(fg);
        for (var fr = 0; fr < 6; fr++) { var fl = new T.Mesh(new T.ConeGeometry(0.2, 1.6, 4), m('#3f9a4a')); fl.position.set(Math.cos(fr) * 0.5, 0.5, Math.sin(fr) * 0.5); fl.rotation.set(0, -fr, 1.0); fl.scale.z = 0.35; fg.add(fl); } }
    } else if (zid === 1) {
      var cl = ['#ff7aa8', '#ffd84d', '#ffffff', '#b18cff'];
      for (var fw = 0; fw < 120; fw++) { var fm = put(new T.Mesh(new T.IcosahedronGeometry(0.14, 0), m(cl[fw % 4])), r() * 6.28, 9 + r() * 20, 0.3); }
    }
    if (photoG) themeG.visible = false;
    R.photoBackdrop(zid);
  };
  /* ---------- Fondo fotográfico 360° por hábitat (Poly Haven, CC0) cuando no se usa la cámara ---------- */
  var PHOTO = {
    1: { hdri: 'wildflower_field' },
    2: { hdri: 'forest_slope' },
    3: { hdri: 'lakeside' },
    4: { hdri: 'drakensberg_solitary_mountain' },
    5: { hdri: 'klippad_sunrise_1' },
    6: { hdri: 'dry_cracked_lake' },
    7: { hdri: 'snowy_field' }
  };
  var photoG = null, photoTex = {};
  R.photoBackdrop = function (zid) {
    var P = PHOTO[zid] || PHOTO[1];
    if (!DC.Assets || DC.Store.get().settings.lite) return;
    DC.Assets.available().then(function (ok) {
      if (!ok || R.photoZone === zid) return;
      var url = 'assets/hdri/' + P.hdri + '.jpg';
      url = (DC.ASSET_DATA && DC.ASSET_DATA[url]) || url;
      var tex = photoTex[P.hdri] || (photoTex[P.hdri] = new T.TextureLoader().load(url, function () { show(); }, undefined, function () { photoTex[P.hdri] = null; }));
      tex.encoding = T.sRGBEncoding; tex.userData = { lin: true };
      if (tex.image && tex.image.complete) show();
      function show() {
        if (photoG) { R.scene.remove(photoG); }
        photoG = new T.Group(); R.scene.add(photoG);
        var sky = new T.Mesh(new T.SphereGeometry(220, 48, 24), new T.MeshBasicMaterial({ map: tex, side: T.BackSide, fog: false, depthWrite: false, toneMapped: false }));
        sky.material.userData.lin = true; sky.renderOrder = -10; sky.scale.x = -1; sky.rotation.y = Math.PI;
        photoG.add(sky); R.backdrop = sky;
        /* el suelo es el de la foto: solo se agregan las sombras de contacto (como en la cámara AR) */
        photoG.visible = R.mode !== 'ar';
        env.visible = false; shadowPlane.visible = true;
        if (themeG) themeG.visible = false;
        R.photoZone = zid;
      }
    });
  };
  R.setMode = function (m) {
    R.mode = m;
    var ar = m === 'ar';
    env.visible = !ar && !photoG;
    if (photoG) photoG.visible = !ar;
    shadowPlane.visible = ar || !!photoG;
    R.scene.fog = ar ? null : new T.Fog(new T.Color(R.fogColor || '#e9cfa4').convertSRGBToLinear(), 40, 330); if (R.scene.fog) R.scene.fog.userData = { lin: true };
    R.video.hidden = !ar;
    R.stage.classList.toggle('is-ar', ar);
    hemi.intensity = ar ? 0.45 : 0.2;
    sun.intensity = ar ? 2.6 : 2.5;
  };

  R.startCamera = function () {
    if (R.stream) { R.setMode('ar'); return Promise.resolve(true); }
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return Promise.resolve(false);
    return navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } }
    }).then(function (stream) {
      R.stream = stream;
      R.video.srcObject = stream;
      R.video.setAttribute('playsinline', '');
      R.video.muted = true;
      return R.video.play().catch(function () {}).then(function () { R.setMode('ar'); return true; });
    }).catch(function (e) {
      R.cameraError = e && e.name;
      return false;
    });
  };
  R.stopCamera = function () {
    if (R.stream) { R.stream.getTracks().forEach(function (t) { t.stop(); }); }
    R.stream = null;
    if (R.video) R.video.srcObject = null;
    R.setMode('3d');
  };

  /* ---------------- Giroscopio ---------------- */
  function onOrient(e) {
    if (e.alpha === null && e.beta === null) return;
    R.gyro.has = true;
    R.gyro.last = e;
  }
  R.enableGyro = function () {
    if (!DC.Store.get().settings.gyro) return Promise.resolve(false);
    var DOE = window.DeviceOrientationEvent;
    if (!DOE) return Promise.resolve(false);
    var go = function () {
      window.addEventListener('deviceorientation', onOrient, true);
      return new Promise(function (res) { setTimeout(function () { R.gyro.on = R.gyro.has; res(R.gyro.has); }, 450); });
    };
    if (typeof DOE.requestPermission === 'function') {
      return DOE.requestPermission().then(function (st) { return st === 'granted' ? go() : false; }).catch(function () { return false; });
    }
    return go();
  };
  R.disableGyro = function () {
    window.removeEventListener('deviceorientation', onOrient, true);
    R.gyro.on = false;
  };
  function gyroQuat(out, e, offset) {
    var d = Math.PI / 180;
    var orient = (screen.orientation && screen.orientation.angle) || window.orientation || 0;
    euler.set((e.beta || 0) * d, (e.alpha || 0) * d + offset, -(e.gamma || 0) * d, 'YXZ');
    out.setFromEuler(euler);
    out.multiply(q1);
    out.multiply(q0.setFromAxisAngle(zee, -orient * d));
    return out;
  }
  /* Recentrar: lo que miras ahora pasa a ser "adelante" (yaw = 0) */
  R.recenter = function () {
    if (R.gyro.on && R.gyro.last) {
      var q = gyroQuat(new T.Quaternion(), R.gyro.last, 0);
      var f = new T.Vector3(0, 0, -1).applyQuaternion(q);
      R.gyro.alphaOffset = -Math.atan2(-f.x, -f.z);
    }
    R.look.yaw = 0;
  };
  /* Traer un punto al frente de la cámara: con giroscopio se gira el mundo, sin él se gira la vista */
  R.bringToFront = function (p) {
    var dx = p.x - R.camera.position.x, dz = p.z - R.camera.position.z, target = Math.atan2(-dx, -dz);
    if (R.gyro.on && R.gyro.last) {
      var d = target - R.yaw(); while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2;
      R.gyro.alphaOffset += d;
    } else R.lookTowards(p, -0.12);
  };
  /* Ángulo horizontal de un punto respecto a hacia dónde mira la cámara (+ = izquierda) */
  R.relYaw = function (p) {
    var dx = p.x - R.camera.position.x, dz = p.z - R.camera.position.z;
    var d = Math.atan2(-dx, -dz) - R.yaw(); while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2;
    return d;
  };
  R.hfov = function () { return 2 * Math.atan(Math.tan(R.camera.fov * Math.PI / 360) * R.camera.aspect); };
  R.yaw = function () {
    var f = new T.Vector3(0, 0, -1).applyQuaternion(R.camera.quaternion);
    return Math.atan2(-f.x, -f.z);
  };

  /* ---------------- Arrastrar para mirar ---------------- */
  function bindDrag(el) {
    var down = null;
    el.addEventListener('pointerdown', function (e) { if (!R.drag || R.gyro.on) return; down = { x: e.clientX, y: e.clientY, yaw: R.look.yaw, pitch: R.look.pitch }; R.look.ty = null; });
    window.addEventListener('pointermove', function (e) {
      if (!down) return;
      R.look.yaw = down.yaw + (e.clientX - down.x) * 0.006;
      R.look.pitch = Math.max(-0.9, Math.min(0.6, down.pitch + (e.clientY - down.y) * 0.004));
    });
    window.addEventListener('pointerup', function () { down = null; });
    window.addEventListener('pointercancel', function () { down = null; });
  }
  /* Girar la cámara suavemente hacia un punto (modo sin giroscopio) */
  R.lookTowards = function (p, pitch) {
    var dx = p.x - R.camera.position.x, dz = p.z - R.camera.position.z;
    R.look.ty = Math.atan2(-dx, -dz);
    R.look.tp = pitch === undefined ? -0.14 : pitch;
  };

  /* ---------------- Proyección e indicadores ---------------- */
  var tmp = new T.Vector3();
  R.project = function (v) {
    tmp.copy(v).applyMatrix4(R.camera.matrixWorldInverse);
    var behind = tmp.z > 0;
    var p = v.clone().project(R.camera);
    var w = R.stage.clientWidth, h = R.stage.clientHeight;
    return { x: (p.x + 1) / 2 * w, y: (1 - p.y) / 2 * h, on: !behind && Math.abs(p.x) < 1 && Math.abs(p.y) < 1, behind: behind, cx: tmp.x, cy: tmp.y };
  };
  /* Ángulo hacia un punto fuera de pantalla (para la flecha guía) */
  R.offscreen = function (v) {
    var pr = R.project(v);
    if (pr.on) return null;
    var x = pr.cx, y = pr.cy;
    if (pr.behind && Math.abs(x) < 0.3) x = x < 0 ? -1 : 1;
    return Math.atan2(-y, x);
  };

  R.shake = function (a) { shakeAmt = Math.max(shakeAmt, a); };
  R.timeScale = 1; R.stopT = 0;
  R.hitstop = function (sec) { R.stopT = Math.max(R.stopT, sec || 0.07); };
  R.slowmo = function (k, sec) { R.timeScale = k; clearTimeout(R._slowT); R._slowT = setTimeout(function () { R.timeScale = 1; }, (sec || 0.6) * 1000); };
  R.onFrame = function (cb) { R.frameCbs.push(cb); return function () { R.frameCbs = R.frameCbs.filter(function (x) { return x !== cb; }); }; };
  R.add = function (actor) { R.actors.push(actor); R.scene.add(actor.root); DC.Look.linearize(actor.root); };
  R.remove = function (actor) { R.actors = R.actors.filter(function (a) { return a !== actor; }); actor.dispose(); };
  R.clearActors = function () { R.actors.slice().forEach(R.remove); };

  /* ---------------- Bucle principal ---------------- */
  var targetQ = new T.Quaternion();
  function loop() {
    requestAnimationFrame(loop);
    var dt = Math.min(0.1, clock.getDelta());
    if (!R.active) return;
    R.linT = (R.linT || 0) - dt; if (R.linT <= 0) { R.linT = 2; DC.Look.linearize(R.scene); if (!R.scene.environment) R.scene.environment = DC.Look.skyEnvironment(R.renderer, { top: '#6aa6e0', hor: '#f1e2c4', ground: '#8a7a5a' }); }
    animateSnowAR(dt);
    if (R.backdrop) R.backdrop.position.copy(R.camera.position);
    /* hit-stop y cámara lenta: el tiempo del juego (gdt) se frena en los impactos */
    var gdt = dt * R.timeScale;
    if (R.stopT > 0) { R.stopT -= dt; gdt = dt * 0.05; }
    var cam = R.camera;
    if (R.gyro.on && R.gyro.last) {
      gyroQuat(targetQ, R.gyro.last, R.gyro.alphaOffset);
      /* suavizado independiente de los FPS: menos temblor sin retraso */
      var ang = cam.quaternion.angleTo(targetQ);
      cam.quaternion.slerp(targetQ, ang > 0.35 ? 0.6 : 1 - Math.pow(1e-10, dt));
    } else {
      if (R.look.ty !== null) {
        var dy = R.look.ty - R.look.yaw;
        while (dy > Math.PI) dy -= Math.PI * 2;
        while (dy < -Math.PI) dy += Math.PI * 2;
        R.look.yaw += dy * Math.min(1, dt * 4);
        R.look.pitch += (R.look.tp - R.look.pitch) * Math.min(1, dt * 4);
        if (Math.abs(dy) < 0.002) R.look.ty = null;
      }
      cam.rotation.set(R.look.pitch, R.look.yaw, 0);
    }
    if (shakeAmt > 0.001) {
      cam.position.set(0 + (Math.random() - 0.5) * shakeAmt, 1.5 + (Math.random() - 0.5) * shakeAmt, (Math.random() - 0.5) * shakeAmt);
      shakeAmt *= Math.pow(0.02, dt);
    } else cam.position.set(0, 1.5, 0);

    for (var i = tweens.length - 1; i >= 0; i--) {
      var tw = tweens[i];
      tw.t += gdt;
      var u = Math.min(1, tw.t / tw.dur);
      tw.fn(easeF(tw.ease, u));
      if (u >= 1) { tweens.splice(i, 1); tw.res(); }
    }
    R.actors.forEach(function (a) { a.update(gdt); });
    DC.FX.update(gdt);
    if (env && env.visible) animateEnv(dt);
    R.frameCbs.forEach(function (cb) { cb(gdt); });
    if (R.perf) R.perf.tick(dt);
    R.renderer.render(R.scene, cam);
  }

  /* =====================================================================
     Entorno 3D: plaza de sillar, selva jurásica y volcanes de Arequipa
     ===================================================================== */
  var clouds = [];
  function grad(stops, w, h) {
    var c = document.createElement('canvas'); c.width = w || 4; c.height = h || 256;
    var g = c.getContext('2d'), gr = g.createLinearGradient(0, 0, 0, c.height);
    stops.forEach(function (s) { gr.addColorStop(s[0], s[1]); });
    g.fillStyle = gr; g.fillRect(0, 0, c.width, c.height);
    return c;
  }
  function noiseTex(base, var1, size, rep, dots) {
    var c = document.createElement('canvas'); c.width = c.height = size;
    var g = c.getContext('2d');
    g.fillStyle = base; g.fillRect(0, 0, size, size);
    for (var i = 0; i < dots; i++) {
      g.fillStyle = var1[i % var1.length];
      g.globalAlpha = 0.25 + Math.random() * 0.4;
      g.fillRect(Math.random() * size, Math.random() * size, 1 + Math.random() * 3, 1 + Math.random() * 5);
    }
    var t = new T.CanvasTexture(c);
    t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(rep, rep);
    return t;
  }
  function sillarTex() {
    var s = 512, c = document.createElement('canvas'); c.width = c.height = s;
    var g = c.getContext('2d');
    g.fillStyle = '#a89f8c'; g.fillRect(0, 0, s, s);
    var rows = 8;
    for (var r = 0; r < rows; r++) {
      var y = r * s / rows, off = (r % 2) * s / 8;
      for (var x = -s / 8; x < s; x += s / 4) {
        var tone = 178 + Math.random() * 20;
        g.fillStyle = 'rgb(' + tone + ',' + (tone - 8) + ',' + (tone - 26) + ')';
        g.fillRect(x + off + 3, y + 3, s / 4 - 6, s / rows - 6);
      }
    }
    for (var i = 0; i < 3000; i++) { g.fillStyle = 'rgba(120,100,80,' + Math.random() * 0.18 + ')'; g.fillRect(Math.random() * s, Math.random() * s, 2, 2); }
    var t = new T.CanvasTexture(c); t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(3, 3);
    return t;
  }

  function buildEnv() {
    env = new T.Group();
    R.scene.add(env);
    var lite = DC.Store.get().settings.lite;
    /* Cielo */
    var skyC = grad([[0, '#3f78b8'], [0.42, '#8fb9de'], [0.5, '#f3d7a6'], [0.56, '#e8c08a'], [1, '#c7a47a']]);
    var skyT = new T.CanvasTexture(skyC);
    var sky = new T.Mesh(new T.SphereGeometry(600, 32, 16), new T.MeshBasicMaterial({ map: skyT, side: T.BackSide, fog: false, depthWrite: false }));
    sky.rotation.x = 0; env.add(sky);
    var sunGlow = DC.FX.sprite('soft', '#fff2c2', 160, true);
    sunGlow.material.fog = false;
    sunGlow.position.set(240, 160, -380); env.add(sunGlow);
    /* Suelo de pasto */
    var grass = new T.Mesh(new T.CircleGeometry(420, 64), new T.MeshStandardMaterial({
      map: noiseTex('#5d7436', ['#48602a', '#6f8642', '#7f7a45', '#3c5224'], 256, 90, 9000), roughness: 1
    }));
    grass.rotation.x = -Math.PI / 2; grass.receiveShadow = true; env.add(grass);
    R.grass = grass; R.grassMap = grass.material.map;
    /* Plaza circular de sillar (piedra volcánica blanca de Arequipa) */
    var plaza = new T.Mesh(new T.CircleGeometry(8.5, 48), new T.MeshStandardMaterial({ map: sillarTex(), color: '#b9b3a6', roughness: 0.95 }));
    plaza.rotation.x = -Math.PI / 2; plaza.position.y = 0.01; plaza.receiveShadow = true; env.add(plaza);
    var curb = new T.Mesh(new T.TorusGeometry(8.5, 0.12, 6, 64), new T.MeshStandardMaterial({ color: '#d8cdb4', roughness: 0.9 }));
    curb.rotation.x = -Math.PI / 2; curb.position.y = 0.04; curb.receiveShadow = true; env.add(curb);

    /* Volcanes: Misti (cono con nieve), Chachani y Pichu Pichu */
    function volcano(x, z, r, h, color, snow, flat) {
      var gV = new T.Group();
      var c = new T.Mesh(new T.ConeGeometry(r, h, 40, 6), new T.MeshStandardMaterial({ color: color, roughness: 1, flatShading: true }));
      c.position.y = h / 2 - 2; gV.add(c);
      if (flat) { c.scale.set(1.6, 1, 1); }
      if (snow) {
        var sH = h * 0.24, sR = r * 0.24;
        var s = new T.Mesh(new T.ConeGeometry(sR * (flat ? 1.6 : 1), sH, 40, 2), new T.MeshStandardMaterial({ color: '#f7f4ee', roughness: 0.8, flatShading: true }));
        s.position.y = h - sH / 2 - 2 + 0.6; gV.add(s);
      }
      gV.position.set(x, 0, z);
      env.add(gV);
    }
    volcano(70, -360, 150, 118, '#8a7663', true, false);      /* Misti */
    volcano(-230, -330, 190, 92, '#7c6d63', true, true);      /* Chachani */
    volcano(290, -300, 150, 70, '#8f7b6a', false, true);      /* Pichu Pichu */

    /* Vegetación jurásica: araucarias, cícadas y helechos */
    var trunk = new T.MeshStandardMaterial({ color: '#5a4030', roughness: 1 });
    var leafD = new T.MeshStandardMaterial({ color: '#2f5a32', roughness: 0.9, flatShading: true });
    var leafL = new T.MeshStandardMaterial({ color: '#5f8f3c', roughness: 0.9, flatShading: true, side: T.DoubleSide });
    var rockM = new T.MeshStandardMaterial({ color: '#9a8c7a', roughness: 1, flatShading: true });
    var seed = 11;
    function rnd() { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }
    function araucaria(x, z, s) {
      var g = new T.Group();
      var tr = new T.Mesh(new T.CylinderGeometry(0.12 * s, 0.22 * s, 7 * s, 6), trunk);
      tr.position.y = 3.5 * s; tr.castShadow = true; g.add(tr);
      for (var i = 0; i < 4; i++) {
        var c = new T.Mesh(new T.ConeGeometry((2.2 - i * 0.45) * s, 1.4 * s, 7), leafD);
        c.position.y = (4.4 + i * 1.05) * s; c.castShadow = true; g.add(c);
      }
      g.position.set(x, 0, z); g.rotation.y = rnd() * 6; env.add(g);
    }
    function cycad(x, z, s) {
      var g = new T.Group();
      var tr = new T.Mesh(new T.CylinderGeometry(0.25 * s, 0.32 * s, 1.1 * s, 7), trunk);
      tr.position.y = 0.55 * s; tr.castShadow = true; g.add(tr);
      for (var i = 0; i < 9; i++) {
        var f = new T.Mesh(new T.ConeGeometry(0.22 * s, 1.9 * s, 3), leafL);
        f.scale.z = 0.15;
        var holder = new T.Group(); holder.position.y = 1.1 * s; holder.rotation.y = i / 9 * Math.PI * 2;
        f.position.set(0, 0.7 * s, 0.45 * s); f.rotation.x = 0.9; f.castShadow = true;
        holder.add(f); g.add(holder);
      }
      g.position.set(x, 0, z); env.add(g);
    }
    function fern(x, z, s) {
      var g = new T.Group();
      for (var i = 0; i < 7; i++) {
        var f = new T.Mesh(new T.ConeGeometry(0.16 * s, 1.2 * s, 3), leafL);
        f.scale.z = 0.12;
        var h = new T.Group(); h.rotation.y = i / 7 * Math.PI * 2 + rnd();
        f.position.set(0, 0.45 * s, 0.35 * s); f.rotation.x = 1.0 + rnd() * 0.3;
        h.add(f); g.add(h);
      }
      g.position.set(x, 0, z); env.add(g);
    }
    var nTrees = lite ? 26 : 55;
    for (var i = 0; i < nTrees; i++) {
      var a = rnd() * Math.PI * 2, d = 14 + rnd() * 70;
      araucaria(Math.cos(a) * d, Math.sin(a) * d, 0.8 + rnd() * 0.9);
    }
    for (var j = 0; j < (lite ? 14 : 30); j++) {
      var a2 = rnd() * Math.PI * 2, d2 = 9.5 + rnd() * 20;
      if (rnd() < 0.5) cycad(Math.cos(a2) * d2, Math.sin(a2) * d2, 0.8 + rnd() * 0.7);
      else fern(Math.cos(a2) * d2, Math.sin(a2) * d2, 0.8 + rnd() * 0.8);
    }
    for (var k = 0; k < 18; k++) {
      var a3 = rnd() * Math.PI * 2, d3 = 9 + rnd() * 30;
      var rk = new T.Mesh(new T.DodecahedronGeometry(0.4 + rnd() * 0.9, 0), rockM);
      rk.position.set(Math.cos(a3) * d3, 0.2, Math.sin(a3) * d3); rk.scale.y = 0.6; rk.rotation.set(rnd(), rnd(), rnd());
      rk.castShadow = true; rk.receiveShadow = true; env.add(rk);
    }
    /* Nubes */
    for (var n = 0; n < 9; n++) {
      var cl = DC.FX.sprite('soft', '#ffffff', 60 + rnd() * 50, false);
      cl.material.opacity = 0.55; cl.material.fog = false;
      cl.scale.set(110 + rnd() * 90, 26 + rnd() * 14, 1);
      var ca = rnd() * Math.PI * 2;
      cl.position.set(Math.cos(ca) * 380, 110 + rnd() * 70, Math.sin(ca) * 380);
      env.add(cl); clouds.push({ s: cl, a: ca, sp: 0.004 + rnd() * 0.004 });
    }
  }
  /* Nieve navideña: se ve tanto con la cámara como en el parque 3D */
  var arSnow = null;
  function buildSnowAR() {
    var n = DC.Store.get().settings.lite ? 250 : 600, pos = new Float32Array(n * 3), sp = new Float32Array(n);
    for (var i = 0; i < n; i++) { pos[i * 3] = (Math.random() - 0.5) * 30; pos[i * 3 + 1] = Math.random() * 12; pos[i * 3 + 2] = (Math.random() - 0.5) * 30; sp[i] = 0.6 + Math.random() * 0.9; }
    var geo = new T.BufferGeometry(); geo.setAttribute('position', new T.BufferAttribute(pos, 3));
    var c = document.createElement('canvas'); c.width = c.height = 32; var g = c.getContext('2d');
    var gr = g.createRadialGradient(16, 16, 0, 16, 16, 16); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.5, 'rgba(255,255,255,0.75)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 32, 32);
    arSnow = new T.Points(geo, new T.PointsMaterial({ size: 0.09, map: new T.CanvasTexture(c), transparent: true, depthWrite: false }));
    arSnow.userData.sp = sp; arSnow.frustumCulled = false; R.scene.add(arSnow);
  }
  function animateSnowAR(dt) {
    if (!DC.SEASON || !DC.SEASON.xmas) return;
    if (!arSnow) buildSnowAR();
    var p = arSnow.geometry.attributes.position.array, sp = arSnow.userData.sp, t = performance.now() / 1000;
    for (var i = 0; i < sp.length; i++) { p[i * 3 + 1] -= sp[i] * dt; p[i * 3] += Math.sin(t + i) * dt * 0.15; if (p[i * 3 + 1] < 0) p[i * 3 + 1] += 12; }
    arSnow.geometry.attributes.position.needsUpdate = true;
  }
  function animateEnv(dt) {
    clouds.forEach(function (c) {
      c.a += c.sp * dt;
      c.s.position.x = Math.cos(c.a) * 380; c.s.position.z = Math.sin(c.a) * 380;
    });
  }

  /* =====================================================================
     Retratos 3D para el álbum (renderer pequeño aparte)
     ===================================================================== */
  var pr = null, prScene = null, prCam = null, cache = {};
  var PKEY = 'dinocaza_portrait_v9_';
  DC.portrait = function (spId, variant) {
    variant = variant && variant !== 'normal' ? variant : '';
    var key = spId + (DC.GLB.get(spId) ? '_glb' : '') + (variant ? '_' + variant : '');
    if (cache[key]) return cache[key];
    try { var saved = localStorage.getItem(PKEY + key); if (saved) { cache[key] = saved; return saved; } } catch (e) {}
    if (!pr) {
      pr = new T.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
      pr.setSize(200, 200); pr.setPixelRatio(1); DC.Look.setup(pr, 1.1);
      prScene = new T.Scene();
      prScene.add(new T.HemisphereLight('#fff6e6', '#5b4a35', 0.9));
      prScene.environment = DC.Look.skyEnvironment(pr);
      var dl = new T.DirectionalLight('#ffffff', 2.4); dl.position.set(2, 4, 3); prScene.add(dl);
      prCam = new T.PerspectiveCamera(30, 1, 0.05, 100);
    }
    var a = new DC.Models.Actor(DC.SP[spId], { variant: variant || 'normal' });
    a.root.rotation.y = 0.75;
    prScene.add(a.root);
    DC.Look.linearize(a.root);
    for (var i = 0; i < 4; i++) a.update(0.02);
    a.root.updateMatrixWorld(true);
    var box = a.isGLB ? DC.Models.skinnedBox(a.root) : new T.Box3().setFromObject(a.root);
    var c = box.getCenter(new T.Vector3()), sz = box.getSize(new T.Vector3());
    var dist = Math.max(sz.x, sz.y, sz.z) * 1.75;
    prCam.position.set(c.x + dist * 0.15, c.y + dist * 0.18, c.z + dist);
    prCam.lookAt(c);
    pr.render(prScene, prCam);
    var url = pr.domElement.toDataURL('image/webp', 0.85);
    if (url.indexOf('data:image/webp') !== 0) url = pr.domElement.toDataURL('image/png');
    try { localStorage.setItem(PKEY + key, url); } catch (e) {}
    prScene.remove(a.root);
    a.dispose();
    cache[key] = url;
    return url;
  };

  /* Foto: compone la cámara real + la escena 3D */
  R.snapshot = function () {
    var w = R.renderer.domElement.width, h = R.renderer.domElement.height;
    var c = document.createElement('canvas'); c.width = w; c.height = h;
    var g = c.getContext('2d');
    if (R.mode === 'ar' && R.video.videoWidth) {
      var vw = R.video.videoWidth, vh = R.video.videoHeight;
      var s = Math.max(w / vw, h / vh);
      g.drawImage(R.video, (w - vw * s) / 2, (h - vh * s) / 2, vw * s, vh * s);
    }
    R.renderer.render(R.scene, R.camera);
    g.drawImage(R.renderer.domElement, 0, 0);
    return c;
  };

  DC.AR = R;
})();

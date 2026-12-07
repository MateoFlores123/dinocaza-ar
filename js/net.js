/* =====================================================================
   DinoCaza AR · net.js
   La red de captura del explorador. Es una malla circular con textura de
   cuerda y nudos que se puede deformar en tiempo real:
   · vuela girando y se abre como un disco,
   · cae y envuelve al dinosaurio como una cúpula (con pesas en el borde),
   · tiembla cuando el dinosaurio forcejea,
   · se cierra en un fardo atado si la captura sale bien.
   ===================================================================== */
(function () {
  var T = THREE;
  var TYPES = {
    dino: { rope: '#c99a5e', knot: '#8a5a2b', dark: '#5c3a1a', glow: '#ffe2a0', weight: '#5a5f66', em: 0 },
    super: { rope: '#4aa3ff', knot: '#1d5fae', dark: '#123a6b', glow: '#9fe0ff', weight: '#2b3f5c', em: 0.15 },
    ultra: { rope: '#ffd23f', knot: '#c98f00', dark: '#7a5600', glow: '#fff0a8', weight: '#8a6a1a', em: 0.35 }
  };
  var texCache = {};
  function ropeTex(type) {
    if (texCache[type]) return texCache[type];
    var P = TYPES[type], c = document.createElement('canvas'); c.width = c.height = 256;
    var g = c.getContext('2d'), n = 8, step = 256 / n;
    g.clearRect(0, 0, 256, 256);
    g.lineCap = 'round';
    function lines(w, col) {
      g.strokeStyle = col; g.lineWidth = w;
      for (var i = 0; i <= n; i++) {
        var p = i * step;
        g.beginPath(); g.moveTo(p, -4); g.lineTo(p, 260); g.stroke();
        g.beginPath(); g.moveTo(-4, p); g.lineTo(260, p); g.stroke();
      }
    }
    lines(11, P.dark); lines(7, P.rope);
    /* hebra torcida de la cuerda */
    g.strokeStyle = 'rgba(255,255,255,0.35)'; g.lineWidth = 1.5;
    for (var i = 0; i <= n; i++) for (var k = 0; k < 256; k += 8) {
      var p = i * step;
      g.beginPath(); g.moveTo(p - 3, k); g.lineTo(p + 3, k + 5); g.stroke();
      g.beginPath(); g.moveTo(k, p - 3); g.lineTo(k + 5, p + 3); g.stroke();
    }
    for (var a = 0; a <= n; a++) for (var b = 0; b <= n; b++) {
      g.fillStyle = P.dark; g.beginPath(); g.arc(a * step, b * step, 8, 0, 6.29); g.fill();
      g.fillStyle = P.knot; g.beginPath(); g.arc(a * step, b * step, 6, 0, 6.29); g.fill();
    }
    var t = new T.CanvasTexture(c); t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(4, 4); t.anisotropy = 4;
    texCache[type] = t; return t;
  }

  function make(type) {
    type = TYPES[type] ? type : 'dino';
    var P = TYPES[type];
    var geo = new T.RingGeometry(0.02, 1, 40, 16);
    var pos = geo.attributes.position, n = pos.count;
    var pr = new Float32Array(n), pt = new Float32Array(n);
    for (var i = 0; i < n; i++) { var x = pos.getX(i), y = pos.getY(i); pr[i] = Math.min(1, Math.hypot(x, y)); pt[i] = Math.atan2(y, x); }
    var mat = new T.MeshStandardMaterial({ map: ropeTex(type), alphaTest: 0.45, side: T.DoubleSide, roughness: 0.85, emissive: new T.Color(P.glow), emissiveIntensity: P.em });
    var mesh = new T.Mesh(geo, mat); mesh.frustumCulled = false;
    var root = new T.Group(); root.add(mesh);
    var wMat = new T.MeshStandardMaterial({ color: P.weight, metalness: 0.6, roughness: 0.35 });
    var weights = [];
    for (var w = 0; w < 10; w++) { var s = new T.Mesh(new T.SphereGeometry(0.06, 10, 8), wMat); s.castShadow = true; root.add(s); weights.push({ m: s, th: w / 10 * Math.PI * 2 }); }
    /* nudo de cierre (visible cuando se convierte en fardo) */
    var knot = new T.Mesh(new T.TorusKnotGeometry(0.07, 0.025, 40, 6), new T.MeshStandardMaterial({ color: P.knot, roughness: 0.7 }));
    knot.visible = false; root.add(knot);
    var q = new T.Quaternion(), e = new T.Euler(), v = new T.Vector3(), f = new T.Vector3(), d = new T.Vector3();
    var net = {
      type: type, root: root, mesh: mesh, mat: mat, knot: knot, P: P,
      /* estado de la forma */
      center: new T.Vector3(), radius: 0.2, tilt: 0, spin: 0, cup: 0.25,
      dome: { x: 0, z: 0, ax: 1, az: 1, h: 1 }, k: 0, wobble: 0, t: 0, open: 1
    };
    function point(r, th, out) {
      /* disco (en vuelo) */
      var R = net.radius * net.open;
      f.set(Math.cos(th) * r * R, -net.cup * r * r * R, Math.sin(th) * r * R);
      e.set(net.tilt, net.spin, 0, 'YXZ'); q.setFromEuler(e); f.applyQuaternion(q).add(net.center);
      if (net.k <= 0) return out.copy(f);
      /* cúpula sobre el dinosaurio */
      var D = net.dome, phi = r * Math.PI / 2 * 1.04;
      d.set(D.x + Math.sin(phi) * Math.cos(th + net.spin) * D.ax, Math.max(0.02, Math.cos(phi) * D.h), D.z + Math.sin(phi) * Math.sin(th + net.spin) * D.az);
      if (net.wobble > 0) {
        var wv = Math.sin(net.t * 22 + r * 7 + th * 3) * net.wobble * r;
        d.x += Math.cos(th + net.spin) * wv; d.z += Math.sin(th + net.spin) * wv; d.y += Math.sin(net.t * 17 + th * 5) * net.wobble * 0.5;
      }
      return out.copy(f).lerp(d, net.k);
    }
    net.update = function (dt) {
      net.t += dt || 0;
      for (var i = 0; i < n; i++) { point(pr[i], pt[i], v); pos.setXYZ(i, v.x, v.y, v.z); }
      pos.needsUpdate = true; geo.computeVertexNormals(); geo.computeBoundingSphere();
      weights.forEach(function (w) { point(1, w.th, w.m.position); });
      if (net.knot.visible) { point(0, 0, net.knot.position); net.knot.position.y += 0.05; net.knot.rotation.y += (dt || 0) * 2; }
    };
    net.top = function () { return point(0, 0, new T.Vector3()); };
    net.dispose = function () { if (root.parent) root.parent.remove(root); geo.dispose(); mat.dispose(); };
    net.update(0);
    return net;
  }

  DC.Net = { make: make, TYPES: TYPES };
})();

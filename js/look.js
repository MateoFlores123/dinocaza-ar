/* =====================================================================
   DinoCaza AR · look.js
   Imagen "realista": salida sRGB con mapeo de tonos ACES (como en el cine),
   iluminación ambiental desde el cielo (IBL) y conversión de todos los
   colores del juego a espacio lineal, para que la luz se comporte como
   en el mundo real (sombras más naturales, brillos suaves, sin colores lavados).
   ===================================================================== */
(function () {
  var T = THREE;
  var L = {};
  function s2l(c) { return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); }

  L.setup = function (r, exposure) {
    r.outputEncoding = T.sRGBEncoding;
    r.toneMapping = T.ACESFilmicToneMapping;
    r.toneMappingExposure = exposure || 1.0;
    return r;
  };

  /* Convierte materiales y colores de vértice una sola vez (marca userData.lin) */
  function fixMat(m) {
    if (!m || m.userData.lin) return;
    m.userData.lin = true;
    if (m.isShaderMaterial) return;               /* shaders propios: ya escriben su color final */
    if (m.color) m.color.convertSRGBToLinear();
    if (m.envMapIntensity !== undefined) m.envMapIntensity = 0.55;
    if (m.emissive) m.emissive.convertSRGBToLinear();
    ['map', 'emissiveMap'].forEach(function (k) { if (m[k] && m[k].encoding !== T.sRGBEncoding) { m[k].encoding = T.sRGBEncoding; m[k].needsUpdate = true; } });
    if (m.isMeshBasicMaterial || m.isSpriteMaterial || m.isPointsMaterial) m.toneMapped = false;
    m.needsUpdate = true;
  }
  function fixAttr(a) {
    if (!a || a.userData && a.userData.lin) return;
    a.userData = a.userData || {}; a.userData.lin = true;
    var arr = a.array, n = a.itemSize;
    for (var i = 0; i < arr.length; i++) if (i % n < 3) arr[i] = s2l(arr[i]);
    a.needsUpdate = true;
  }
  L.linearize = function (root) {
    if (!root) return;
    root.traverse(function (o) {
      var m = o.material;
      if (m) { if (Array.isArray(m)) m.forEach(fixMat); else fixMat(m); }
      if (o.geometry && o.geometry.attributes && o.geometry.attributes.color) {
        var mm = Array.isArray(m) ? m[0] : m;
        if (mm && !mm.isShaderMaterial) fixAttr(o.geometry.attributes.color);
      }
      if (o.isInstancedMesh && o.instanceColor) fixAttr(o.instanceColor);
    });
  };
  L.fog = function (scene) {
    if (scene.fog && !scene.fog.userData) { scene.fog.userData = { lin: true }; scene.fog.color.convertSRGBToLinear(); }
  };

  /* Luz ambiental desde el cielo: se "fotografía" un cielo con sol a un mapa de entorno filtrado */
  L.skyEnvironment = function (renderer, opts) {
    opts = opts || {};
    if (window.__noEnv) return null;
    try {
      /* cielo equirectangular pintado en canvas → mapa de entorno filtrado (PMREM) */
      var W = 512, H = 256, c = document.createElement('canvas'); c.width = W; c.height = H;
      var g = c.getContext('2d');
      var gr = g.createLinearGradient(0, 0, 0, H);
      gr.addColorStop(0, opts.top || '#3f7fc8'); gr.addColorStop(0.48, opts.hor || '#e3f0fa'); gr.addColorStop(0.52, opts.hor || '#e3f0fa'); gr.addColorStop(1, opts.ground || '#6f7f4f');
      g.fillStyle = gr; g.fillRect(0, 0, W, H);
      var sd = (opts.sun || new T.Vector3(0.45, 0.55, 0.35)).clone().normalize();
      var lon = Math.atan2(sd.x, -sd.z), lat = Math.asin(sd.y);
      var sx = (lon / (Math.PI * 2) + 0.5) * W, sy = (0.5 - lat / Math.PI) * H;
      var sg = g.createRadialGradient(sx, sy, 0, sx, sy, 60); sg.addColorStop(0, 'rgba(255,250,235,1)'); sg.addColorStop(0.15, 'rgba(255,240,210,0.9)'); sg.addColorStop(1, 'rgba(255,240,210,0)');
      g.fillStyle = sg; g.fillRect(0, 0, W, H);
      var tex = new T.CanvasTexture(c); tex.mapping = T.EquirectangularReflectionMapping; tex.encoding = T.sRGBEncoding;
      var pm = new T.PMREMGenerator(renderer);
      var rt = pm.fromEquirectangular(tex);
      pm.dispose(); tex.dispose();
      return rt.texture;
    } catch (e) { console.warn('env', e); return null; }
  };

  DC.Look = L;
})();

/* =====================================================================
   DinoCaza AR · assets.js
   Carga de recursos realistas: texturas PBR de Poly Haven (CC0: color,
   normal y rugosidad) y modelos .glb de rocas y plantas. Todo es opcional:
   si algo no carga, el juego sigue con los gráficos hechos por código.
   En la versión USB los archivos vienen incrustados en DC.ASSET_DATA.
   ===================================================================== */
(function () {
  var T = THREE;
  var A = { tex: {}, glb: {}, failed: {} };
  function url(path) { return (DC.ASSET_DATA && DC.ASSET_DATA[path]) || path; }
  var texLoader = null;
  /* kind: diff | nor | rough */
  A.texture = function (name, kind, repeat, ry) {
    var key = name + '_' + kind + '|' + (repeat || 1) + 'x' + (ry || repeat || 1);
    if (A.tex[key]) return A.tex[key];
    texLoader = texLoader || new T.TextureLoader();
    var t = texLoader.load(url('assets/tex/' + name + '_' + kind + '.jpg'), function () { (t.userData = t.userData || {}).ok = true; }, undefined, function () { A.failed[key] = true; });
    t.userData = t.userData || {};
    t.wrapS = t.wrapT = T.RepeatWrapping;
    if (repeat) t.repeat.set(repeat, ry || repeat);
    t.anisotropy = 8;
    t.encoding = kind === 'diff' ? T.sRGBEncoding : T.LinearEncoding;
    t.userData.lin = true;
    A.tex[key] = t;
    return t;
  };
  /* Material PBR completo a partir de un nombre de Poly Haven */
  A.pbr = function (name, repeat, opts) {
    opts = opts || {};
    var m = new T.MeshStandardMaterial({
      map: A.texture(name, 'diff', repeat), normalMap: A.texture(name, 'nor', repeat), roughnessMap: A.texture(name, 'rough', repeat),
      roughness: opts.roughness === undefined ? 1 : opts.roughness, metalness: 0, color: opts.color || '#ffffff'
    });
    if (opts.normalScale) m.normalScale.set(opts.normalScale, opts.normalScale);
    m.userData.lin = true; /* las texturas ya llevan su espacio de color */
    if (opts.color) m.color.convertSRGBToLinear();
    return m;
  };
  /* Comprueba si existen los recursos (la primera textura de prueba) */
  A.available = function () {
    if (A._avail) return A._avail;
    A._avail = new Promise(function (res) {
      var img = new Image();
      img.onload = function () { res(true); }; img.onerror = function () { res(false); };
      img.src = url('assets/tex/leafy_grass_diff.jpg');
    });
    return A._avail;
  };
  A.model = function (name) {
    if (A.glb[name]) return A.glb[name];
    A.glb[name] = new Promise(function (res) {
      if (!T.GLTFLoader) return res(null);
      new T.GLTFLoader().load(url('assets/ph/' + name + '.glb'), function (g) { res(g.scene); }, undefined, function () { res(null); });
    });
    return A.glb[name];
  };
  /* Primera malla del modelo (geometría + material) para instanciarla muchas veces */
  A.meshOf = function (name) {
    return A.model(name).then(function (sc) {
      if (!sc) return null;
      var list = [];
      sc.updateMatrixWorld(true);
      sc.traverse(function (o) { if (o.isMesh) list.push(o); });
      if (!list.length) return null;
      return list.map(function (o) {
        /* copia plana (sin buffers intercalados) para poder moverla y escalarla sin sorpresas */
        var src = o.geometry, g = new T.BufferGeometry();
        ['position', 'normal', 'uv', 'color'].forEach(function (k) {
          var a = src.attributes[k]; if (!a) return;
          var n = a.itemSize, arr = new Float32Array(a.count * n);
          for (var i = 0; i < a.count; i++) { arr[i * n] = a.getX(i); if (n > 1) arr[i * n + 1] = a.getY(i); if (n > 2) arr[i * n + 2] = a.getZ(i); if (n > 3) arr[i * n + 3] = a.getW(i); }
          g.setAttribute(k, new T.BufferAttribute(arr, n));
        });
        if (src.index) g.setIndex(new T.BufferAttribute(src.index.array.slice(0), 1));
        g.applyMatrix4(o.matrixWorld);
        var m = o.material; m.userData.lin = true;
        if (m.map) m.map.encoding = T.sRGBEncoding;
        if (m.transparent || (m.map && m.alphaTest === 0 && /leaf|leaves|fern|shrub|flower/i.test(name))) { m.alphaTest = 0.5; m.transparent = false; m.side = T.DoubleSide; }
        return { geometry: g, material: m };
      });
    });
  };
  DC.Assets = A;
})();

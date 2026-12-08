/* =====================================================================
   DinoCaza AR · encounter.js
   Encuentro en AR: búsqueda → aparición → pelea en tiempo real
   (atacar con timing, esquivar el aviso rojo, ataque especial) →
   captura con la red del explorador (lanzar tocando o deslizando) → premios.
   También: validar zona con QR y modo foto AR.
   ===================================================================== */
(function () {
  var T = THREE;
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var S = function () { return DC.Store.get(); };
  var U = function () { return DC.UI; };
  var st = null;

  /* ---------------- Escenario ---------------- */
  function showStage() {
    $('#screens').hidden = true;
    $('#stage').hidden = false;
    DC.AR.active = true;
    DC.AR.resize();
    DC.Audio.startAmbient();
  }
  function hideStage() {
    DC.AR.active = false;
    DC.AR.clearActors();
    DC.FX.clear();
    DC.AR.stopCamera();
    DC.AR.disableGyro();
    DC.Audio.stopAmbient();
    $('#hud').innerHTML = '';
    $('#stage').hidden = true;
    $('#screens').hidden = false;
  }
  function prepareView() {
    var s = S();
    DC.AR.look.yaw = 0; DC.AR.look.pitch = -0.12; DC.AR.look.ty = null;
    var cam = s.settings.camera ? DC.AR.startCamera() : Promise.resolve(false);
    return cam.then(function (ok) {
      if (s.settings.camera && !ok) { s.settings.camera = false; DC.Store.save(); U().toast('No se pudo usar la cámara aquí: juegas en el parque 3D. Puedes reactivarla en Ajustes.', 'cube'); }
      return DC.AR.enableGyro();
    }).then(function (g) { DC.AR.recenter(); return g; });
  }

  /* ---------------- HUD ---------------- */
  function icon(id) { return U().icon(id); }
  function hudBase() {
    $('#hud').innerHTML =
      '<div class="hud-top"><button class="icon-btn" data-h="leave" aria-label="Salir">' + icon('back') + '</button>' +
      '<div class="eplate" id="eplate" hidden></div>' +
      '<div class="hud-side"><button class="icon-btn" data-h="mode" aria-label="Cambiar entre cámara AR y parque 3D" id="modebtn">' + icon(DC.AR.mode === 'ar' ? 'cube' : 'camera') + '</button>' +
      '<button class="icon-btn" data-h="center" aria-label="Centrar vista">' + icon('target') + '</button></div></div>' +
      '<div class="passthru" id="fxl" style="position:absolute;inset:0"></div>' +
      '<div class="guide-arrow" id="guide" hidden>' + icon('arrow') + '</div>' +
      '<div class="radar" id="radar" aria-hidden="true"><i class="rd-fov" id="rdfov"></i><i class="rd-me"></i><i class="rd-dot" id="rddot"></i></div>' +
      '<button class="bring-btn" data-h="bring" id="bringbtn" hidden>' + icon('target') + '<span>Traer al frente</span></button>' +
      '<div class="hint" id="hint" hidden></div>' +
      '<div class="hud-bottom" id="hb"></div>';
  }
  function hint(t) { var h = $('#hint'); if (!h) return; h.hidden = !t; if (t) h.textContent = t; }
  function banner(html, ms) {
    var fx = $('#fxl'); if (!fx) return;
    var b = document.createElement('div'); b.className = 'banner'; b.innerHTML = html;
    fx.appendChild(b);
    setTimeout(function () { b.style.transition = 'opacity .35s'; b.style.opacity = '0'; }, ms || 1300);
    setTimeout(function () { b.remove(); }, (ms || 1300) + 400);
  }
  function floatText(pos3, html, cls) {
    var p = DC.AR.project(pos3), fx = $('#fxl'); if (!fx || !p.on) return;
    var d = document.createElement('div'); d.className = 'dmg ' + (cls || ''); d.innerHTML = html;
    d.style.left = p.x + 'px'; d.style.top = p.y + 'px';
    fx.appendChild(d); setTimeout(function () { d.remove(); }, 1000);
  }
  function flashWhite() { var f = document.createElement('div'); f.className = 'flashwhite'; $('#fxl').appendChild(f); setTimeout(function () { f.remove(); }, 520); }
  function enemyName(e) { return e.boss ? e.boss.name : e.xmas ? e.xmas.name : e.unique ? e.unique.name : e.sp.name; }
  function backToWorld() { if (DC.Walk && !DC.Walk.menu) DC.Walk.resume(); else U().render(); }
  function backHome() { if (st && DC.Walk) { cleanup(); hideStage(); DC.Walk.resume(); return true; } return false; }
  function mapLabel() { return 'Volver al parque'; }
  function variantChip(lk) {
    if (!lk) return '';
    return '<span class="vchip' + (lk.unique ? ' unique' : '') + '" style="--vc:' + lk.chip + '">' + (lk.unique ? '★ Único' : U().esc(lk.name)) + '</span>';
  }
  function enemyPlate() {
    var e = st.enemy, el = $('#eplate'); if (!el || !e) return;
    var hp = U().pct(e.hp, e.max);
    el.hidden = false;
    el.innerHTML = '<div class="ep-face">' + U().img(e.sp.id, '', '', e.variant) + '</div>' +
      '<div class="ep-body"><div class="ep-name"><span class="t">' + U().esc(enemyName(e)) + '</span>' + variantChip(e.look) + '</div>' +
      '<div class="ep-meta">' + U().typeChip(e.sp.type) + '<span class="num">Nv. ' + e.lvl + '</span>' + U().stars(e.sp.rarity) + '</div>' +
      '<div class="hpbar ' + U().hpClass(hp) + '"><i style="width:' + hp + '%"></i><span class="num">' + Math.max(0, Math.ceil(e.hp)) + ' / ' + e.max + '</span></div></div>';
    U().fillPortraits(el);
  }
  function meBar() {
    var m = st.me; if (!m) return '';
    var hp = U().pct(m.inst.hp, m.max);
    return '<div class="mecard"><div class="ep-face">' + U().img(m.sp.id, '', '', m.inst.variant) + '</div><div class="ep-body">' +
      '<div class="ep-name"><span class="t">' + U().esc(m.sp.name) + '</span><span class="num lv">Nv. ' + m.inst.lvl + '</span>' + U().typeChip(m.sp.type) + '</div>' +
      '<div class="hpbar ' + U().hpClass(hp) + '" id="mehp"><i style="width:' + hp + '%"></i><span class="num" id="mehpt">' + Math.max(0, m.inst.hp) + ' / ' + m.max + '</span></div></div></div>';
  }
  function updateMe() {
    var m = st && st.me; if (!m) return;
    var hp = U().pct(m.inst.hp, m.max), b = $('#mehp'), t = $('#mehpt');
    if (b) { b.className = 'hpbar ' + U().hpClass(hp); b.firstChild.style.width = hp + '%'; }
    if (t) t.textContent = Math.max(0, m.inst.hp) + ' / ' + m.max;
    var sp = $('#btn-special');
    if (sp) { var ready = m.energy >= 100; sp.disabled = !ready; sp.classList.toggle('ready', ready); sp.style.setProperty('--e', m.energy); }
  }

  /* ---------------- Inicio del encuentro ---------------- */
  function start(zoneId, opts) {
    if (st) cleanup();
    var s = S();
    if (DC.AR.setTheme) { try { DC.AR.setTheme(zoneId); } catch (e) { console.warn(e); } }
    st = { zone: zoneId, opts: opts || {}, phase: 'scan', enemy: null, me: null, unsub: [], toasts: [], levelUps: [], rewards: [], appeared: false, outcome: null };
    showStage();
    hudBase();
    $('#hb').innerHTML = '<div class="hud-pills"><button class="pillbtn" data-h="leave">' + icon('back') + mapLabel() + '</button></div>';
    var sc = document.createElement('div'); sc.className = 'scan'; sc.id = 'scan'; $('#fxl').appendChild(sc);
    hint('Buscando huellas en ' + DC.ZONES[zoneId - 1].short + '…');
    st.unsub.push(DC.AR.onFrame(frame));
    var myst = st;
    prepareView().then(function () {
      if (st !== myst) return;
      hint(DC.AR.gyro.on ? 'Mueve tu celular despacio alrededor' : 'Desliza la pantalla para mirar alrededor');
      setTimeout(function () { if (st === myst) spawn(); }, 1300 + Math.random() * 1300);
    });
  }

  function spawn() {
    var myst = st;
    var roll = st.opts.roll || DC.Store.rollEncounter(st.zone);
    DC.GLB.ready(roll.sp.id, 3000).then(function () { if (st === myst) spawnRoll(roll); });
  }
  function spawnRoll(roll) {
    var s = S();
    var sp = roll.sp;
    var actor = new DC.Models.Actor(sp, { variant: roll.variant });
    /* aparece dentro de la vista actual de la cámara (no fuera de pantalla) */
    var spread = DC.AR.gyro.on ? 0.3 : 0.2;
    var fw = DC.AR.camera.getWorldDirection(new T.Vector3()), base = Math.atan2(fw.x, -fw.z);
    var th = (Math.random() * 2 - 1) * spread;
    var d = sp.id === 'brachiosaurus' ? 7.2 : sp.model.kind === 'ptero' ? 4.4 : 4.9;
    var x = Math.sin(base + th) * d, z = -Math.cos(base + th) * d;
    actor.root.position.set(x, 0, z);
    actor.faceTo(0, 0);
    actor.root.rotation.y += (th > 0 ? 1 : -1) * 0.55; /* de tres cuartos: se ve mejor la silueta */
    DC.AR.add(actor);
    actor.lookTarget = DC.AR.camera.position; /* te mira a ti */
    var stats = DC.Store.stats({ sp: sp.id, lvl: roll.lvl, variant: roll.variant });
    var lk = DC.look(roll.variant);
    var boss = st.opts.boss || null;
    if (boss) { stats = Object.assign({}, stats); stats.maxHp = Math.round(stats.maxHp * 2.2); stats.atk = Math.round(stats.atk * 1.1); actor.root.scale.multiplyScalar(1.25); }
    st.enemy = { actor: actor, sp: sp, lvl: roll.lvl, variant: roll.variant, look: lk, unique: roll.unique, xmas: roll.xmas || DC.XMAS_BY[roll.variant] || null, boss: boss, golden: roll.variant === 'oro', st: stats, hp: stats.maxHp, max: stats.maxHp, pos: new T.Vector3(x, 0, z), exhausted: false };
    st.phase = 'appear';
    var e = DC.Store.albumEntry(sp.id); e.seen++;
    s.totals.encounters++; DC.Store.bump('encounters');
    $('#scan') && $('#scan').remove();
    /* efectos de aparición según la zona */
    var p = st.enemy.pos;
    if (sp.model.kind === 'ptero') DC.FX.burst(new T.Vector3(p.x, 2, p.z), { color: '#ffffff', count: 30, speed: 2.5, size: 0.18, gravity: -1 });
    else if (sp.zone === 3) { DC.FX.ring(p, { color: '#7fe3ff', to: 4 }); DC.FX.burst(new T.Vector3(p.x, 0.2, p.z), { color: '#9feaff', count: 40, speed: 3, up: true, size: 0.16 }); DC.Audio.play('splash'); }
    else { DC.FX.crack(p, 2.8 + actor.radius); DC.FX.burst(new T.Vector3(p.x, 0.15, p.z), { color: '#c9a77a', count: 36, speed: 2.4, up: true, size: 0.3, additive: false, gravity: -3 }); }
    if (sp.zone === 2) DC.FX.leaves(p);
    if (lk) {
      DC.FX.burst(new T.Vector3(p.x, 1, p.z), { tex: 'star', color: lk.aura, count: lk.unique ? 60 : 30, speed: 3, size: 0.22 });
      if (lk.unique) { DC.FX.ring(p, { color: lk.aura, to: 7, life: 1.2 }); DC.Audio.play('levelup'); }
    }
    actor.play('spawn').then(function () { return actor.play('roar', { onPeak: function () { roarFx(actor); } }); });
    DC.Audio.vibe([30, 40, 60]);
    st.appearAt = performance.now();
  }
  function roarFx(actor) {
    var big = actor.sp.id === 'trex' || actor.sp.id === 'spinosaurus' || actor.sp.id === 'brachiosaurus';
    if (actor.sp.model.kind === 'ptero') DC.Audio.play('screech'); else DC.Audio.play('roar', big ? 1.4 : actor.sp.model.kind === 'theropod' ? 1 : 0.8);
    DC.AR.shake(big ? 0.09 : 0.04);
    DC.FX.ring(actor.root.position, { color: '#ffffff', to: big ? 6 : 4, life: 0.8 });
  }

  function onAppear() {
    st.phase = 'menu';
    st.appeared = true;
    var e = st.enemy;
    hint('');
    if (e.boss) banner('<span style="color:#ffc93c">¡Jefe del parque!</span><br>' + U().esc(e.boss.name) + '<small>Réplica real · Nv. ' + e.lvl + ' · véncelo con tu equipo</small>', 2600);
    else if (e.xmas) banner('<span style="color:#ff6b6b">¡Especial navideño!</span><br>' + U().esc(e.xmas.name) + '<small>Muy raro: aparece 1 por visita · +' + DC.POINTS.xmas + ' Dino-puntos</small>', 2600);
    else if (e.unique) banner('<span style="color:' + e.look.aura + '">¡Dinosaurio único!</span><br>' + U().esc(e.unique.name) + '<small>Atrápalo y gana un helado gratis</small>', 2600);
    else banner((e.look ? '<span style="color:' + e.look.aura + '">¡Variante ' + U().esc(e.look.name) + '!</span><br>' : '') + '¡' + U().esc(e.sp.name) + ' salvaje!<small>' + DC.RARITY[e.sp.rarity].name + ' · Nv. ' + e.lvl + '</small>', 1800);
    enemyPlate();
    menu();
  }
  function ballsLeft() { var s = S(); return (s.spheres || 0) + (s.items.super || 0) + (s.items.ultra || 0); }
  function menu() {
    st.phase = 'menu';
    var healthy = DC.Store.healthyTeam().length > 0;
    var nb = ballsLeft();
    if (st.enemy && st.enemy.boss) {
      $('#hb').innerHTML = '<div class="menu-acts">' +
        '<button class="bigbtn glass" data-h="leave">' + icon('run') + '<span>Huir</span></button>' +
        '<button class="bigbtn green" data-h="fight"' + (healthy ? '' : ' disabled') + '>' + icon('claw') + '<span>Pelear</span></button></div>' +
        '<p class="hud-note">' + (healthy ? 'Los jefes no se capturan: vénce al jefe y gana un gran premio' : 'Tu equipo necesita descansar antes de enfrentar al jefe.') + '</p>';
      return;
    }
    $('#hb').innerHTML =
      '<div class="menu-acts">' +
      '<button class="bigbtn glass" data-h="leave">' + icon('run') + '<span>Huir</span></button>' +
      '<button class="bigbtn green" data-h="fight"' + (healthy ? '' : ' disabled') + '>' + icon('claw') + '<span>Pelear</span></button>' +
      '<button class="bigbtn sun" data-h="tocapture"' + (nb > 0 ? '' : ' disabled') + '>' + icon('sphere') + '<span>Capturar</span></button></div>' +
      '<p class="hud-note">' + (healthy ? 'Pelear lo cansa y sube la probabilidad de captura · ' + nb + ' redes' : 'Tu equipo necesita descansar: cúralo en Equipo o vuelve en tu próxima visita.') + '</p>';
  }

  /* =====================================================================
     PELEA
     ===================================================================== */
  function startFight(inst) {
    var s = S();
    inst = inst || DC.Store.partner();
    if (!inst || inst.hp <= 0) inst = DC.Store.healthyTeam()[0];
    if (!inst) return;
    if (st.me && st.me.actor) DC.AR.remove(st.me.actor);
    var sp = DC.SP[inst.sp];
    var a = new DC.Models.Actor(sp, { variant: inst.variant });
    var e = st.enemy;
    var th = Math.atan2(e.pos.x, -e.pos.z);
    var side = th > 0.1 ? -1 : 1;
    var pth = th + side * 0.22, pd = 3.1;
    var px = Math.sin(pth) * pd, pz = -Math.cos(pth) * pd;
    a.root.position.set(px, 0, pz);
    a.root.scale.setScalar(sp.id === 'brachiosaurus' ? 0.4 : 0.58);
    a.faceTo(e.pos.x, e.pos.z);
    DC.AR.add(a);
    var stt = DC.Store.stats(inst);
    st.me = { actor: a, inst: inst, sp: sp, st: stt, max: stt.maxHp, energy: st.me ? st.me.energy : 0, pos: new T.Vector3(px, 0, pz), cd: 0.6, counter: 1 };
    e.actor.faceTo(px, pz);
    e.actor.root.rotation.y += side * 0.35;
    a.lookTarget = e.actor.root.position; e.actor.lookTarget = a.root.position; /* se miran entre ellos */
    st.phase = 'battle';
    st.tele = null;
    st.enemyTimer = 1.6 + Math.random();
    st.ring = 0;
    st.dodgeCd = 0;
    DC.FX.burst(new T.Vector3(px, 0.6, pz), { color: '#ffb84a', count: 30, speed: 2.4, size: 0.18 });
    DC.FX.ring(st.me.pos, { color: '#ffb84a', to: 2.5 });
    DC.Audio.play('pop');
    a.play('grow').then(function () { return a.play('roar', { onPeak: function () { roarFx(a); } }); });
    if (!DC.AR.gyro.on) {
      var mid = new T.Vector3().addVectors(e.pos, st.me.pos).multiplyScalar(0.5);
      DC.AR.lookTowards(mid, -0.2);
    }
    hint('');
    $('#hb').innerHTML = meBar() +
      '<div class="battle-acts"><button class="rb dodge" data-h="dodge" id="btn-dodge">' + icon('dodge') + '<span>Esquivar</span></button>' +
      '<button class="rb attack" data-h="attack" id="btn-attack">' + icon('claw') + '<span>' + U().esc(sp.moves.basic) + '</span></button>' +
      '<button class="rb special" data-h="special" id="btn-special" disabled style="--e:0">' + icon('flame') + '<span>Especial</span></button></div>' +
      '<div class="hud-pills"><button class="pillbtn" data-h="leave">' + icon('run') + 'Huir</button><button class="pillbtn" data-h="tocapture"' + (ballsLeft() > 0 ? '' : ' disabled') + '>' + icon('sphere') + 'Capturar (' + ballsLeft() + ')</button></div>';
    var fx = $('#fxl');
    var rt = document.createElement('div'); rt.className = 'ring-target'; rt.id = 'ringT'; fx.appendChild(rt);
    var rm = document.createElement('div'); rm.className = 'ring-move'; rm.id = 'ringM'; fx.appendChild(rm);
    if (!S().totals.wins && !st.tutorShown) {
      st.tutorShown = true;
      setTimeout(function () { banner('Toca el ataque cuando<br>el anillo coincida<small>Si aparece el aviso rojo, ¡esquiva!</small>', 2600); }, 1400);
    }
    updateMe();
  }

  function damage(att, def, at, dt, q) {
    var base = (att.atk * 0.55 + 6) * (att.atk / (att.atk + def.def * 0.8));
    return Math.max(1, Math.round(base * DC.typeMult(at, dt) * q * (0.9 + Math.random() * 0.2)));
  }
  function ringScale() { var period = 1.15 / DC.DIFF.ringSpeed; var f = (st.ring % period) / period; return 2.0 - 1.5 * f; }

  function playerAttack() {
    var m = st.me, e = st.enemy;
    if (!m || st.phase !== 'battle' || m.cd > 0 || m.busy) return;
    var sc = ringScale(), q = Math.abs(sc - 1);
    var qual = q < 0.13 ? 'crit' : q < 0.33 ? 'good' : 'weak';
    var mult = qual === 'crit' ? 1.6 : qual === 'good' ? 1 : 0.55;
    mult *= m.counter; m.counter = 1;
    var spd = m.st.spd;
    m.cd = 0.8 * (1 - Math.min(0.35, (spd - 20) / 120));
    m.busy = true;
    var dist = m.pos.distanceTo(e.pos);
    DC.Audio.play('whoosh');
    m.actor.play('attack', { reach: dist * 0.42 / m.actor.root.scale.x, onImpact: function () {
      if (!st || st.phase !== 'battle') return;
      var dmg = damage(m.st, e.st, m.sp.type, e.sp.type, mult);
      hitEnemy(dmg, qual);
      m.energy = Math.min(100, m.energy + (qual === 'crit' ? 30 : qual === 'good' ? 20 : 10));
      if (qual === 'crit') { DC.Store.bump('crits'); S().totals.crits++; }
      updateMe();
    } }).then(function () { if (st && st.me === m) m.busy = false; });
  }
  function hitEnemy(dmg, qual, special) {
    var e = st.enemy;
    e.hp -= dmg;
    var tm = DC.typeMult(st.me.sp.type, e.sp.type);
    var chest = e.actor.chestWorld();
    e.actor.hit(qual === 'crit' || special ? '#ffd040' : '#ff3020');
    DC.FX.burst(chest, { color: qual === 'crit' ? '#ffd45a' : '#ffffff', count: qual === 'crit' ? 30 : 16, speed: 3, size: 0.14, tex: qual === 'crit' ? 'star' : 'soft' });
    DC.Audio.play('hit', qual === 'crit' || special);
    DC.Audio.vibe(qual === 'crit' ? 40 : 20);
    DC.AR.shake(special ? 0.08 : qual === 'crit' ? 0.04 : 0.015);
    /* impacto con peso: congelado breve + retroceso + onda en el suelo */
    DC.AR.hitstop(special ? 0.16 : qual === 'crit' ? 0.11 : 0.05);
    if (st.me) {
      var kb = new T.Vector3().subVectors(e.pos, st.me.pos).setY(0).normalize().multiplyScalar(special ? 0.5 : qual === 'crit' ? 0.35 : 0.15);
      var base = e.pos.clone();
      DC.tween(0.4, function (u) { var k = Math.sin(Math.min(1, u * 2.2) * Math.PI / 2) * (1 - u); e.actor.root.position.set(base.x + kb.x * k, 0, base.z + kb.z * k); }, 'linear').then(function () { if (st && st.enemy === e && st.phase === 'battle') e.actor.root.position.copy(e.pos); });
    }
    DC.FX.ring(new T.Vector3(e.pos.x, 0.04, e.pos.z), { color: qual === 'crit' || special ? '#ffd45a' : '#ffffff', from: 0.3, to: 1.6 + (special ? 1 : 0), life: 0.45 });
    var label = special ? '¡ESPECIAL!' : qual === 'crit' ? '¡CRÍTICO!' : qual === 'weak' ? 'roce' : '';
    if (tm > 1) label += (label ? '<br>' : '') + 'súper eficaz';
    else if (tm < 1) label += (label ? '<br>' : '') + 'poco eficaz';
    floatText(chest.clone().add(new T.Vector3(0, 0.3, 0)), dmg + (label ? '<small>' + label + '</small>' : ''), qual === 'crit' || special ? 'crit' : '');
    var interrupt = st.tele && (special || qual === 'crit');
    if (interrupt) {
      st.tele = null; removeWarn();
      st.enemyTimer = 1.4 + Math.random();
      banner('¡Interrumpido!', 900);
    }
    if (!st.tele) e.actor.play('hit');
    enemyPlate();
    if (e.hp <= 0) win();
  }
  function playerSpecial() {
    var m = st.me, e = st.enemy;
    if (!m || st.phase !== 'battle' || m.energy < 100 || m.busy) return;
    m.energy = 0; m.busy = true; updateMe();
    DC.Store.bump('specials'); S().totals.specials++;
    banner(U().esc(m.sp.moves.special), 1100);
    DC.Audio.play('special');
    var dist = m.pos.distanceTo(e.pos);
    var fx = m.sp.moves.fx;
    if (fx === 'roar') setTimeout(function () { roarFx(m.actor); }, 200);
    m.actor.play('special', { reach: dist * 0.5 / m.actor.root.scale.x, onImpact: function () {
      if (!st || st.phase !== 'battle') return;
      var p = e.pos, chest = e.actor.chestWorld();
      if (fx === 'quake') { DC.FX.crack(p, 4); DC.FX.ring(p, { color: '#d9b27a', to: 6 }); DC.Audio.play('quake'); DC.AR.shake(0.14); }
      else if (fx === 'wave') { DC.FX.wave(m.pos, p); DC.Audio.play('splash'); }
      else if (fx === 'dive') { DC.FX.burst(chest, { color: '#cfe8ff', count: 40, speed: 4, size: 0.15 }); }
      else if (fx === 'spikes') { DC.FX.burst(chest, { color: '#f3e6c4', count: 34, speed: 4.5, size: 0.12, additive: false }); }
      else if (fx === 'charge') { DC.FX.burst(new T.Vector3(p.x, 0.2, p.z), { color: '#c9a77a', count: 40, speed: 3, up: true, size: 0.3, additive: false }); DC.FX.ring(p, { color: '#ffffff', to: 4 }); }
      else if (fx === 'slash') { for (var i = 0; i < 3; i++) setTimeout(function () { DC.FX.burst(chest, { tex: 'star', color: '#ffffff', count: 12, speed: 3.5, size: 0.14 }); DC.Audio.play('hit'); }, i * 110); }
      else { DC.FX.ring(p, { color: '#ffd45a', to: 5 }); }
      var dmg = damage(m.st, e.st, m.sp.type, e.sp.type, 2.4);
      hitEnemy(dmg, 'crit', true);
    } }).then(function () { if (st && st.me === m) m.busy = false; });
  }
  function playerDodge() {
    var m = st.me;
    if (!m || st.phase !== 'battle' || st.dodgeCd > 0) return;
    st.dodgeCd = 0.55;
    var dir = Math.random() < 0.5 ? -1 : 1;
    m.actor.play('dodge', { dir: dir }).then(function () {});
    DC.Audio.play('dodge');
    if (st.tele && st.tele.dodgeAt === null) st.tele.dodgeAt = st.tele.t;
  }

  /* IA del enemigo: aviso (telegrafiado) → golpe */
  function enemyUpdate(dt) {
    var e = st.enemy, m = st.me, d = DC.DIFF;
    if (!m) return;
    if (st.tele) {
      st.tele.t += dt;
      if (st.tele.t >= st.tele.dur) {
        var tele = st.tele; st.tele = null; removeWarn();
        if (tele.feint) {
          e.actor.play('roar', { dur: 0.9 });
          banner('¡Fue un amague!', 800);
          st.enemyTimer = 0.9 + Math.random() * 0.6;
          return;
        }
        var dist = m.pos.distanceTo(e.pos);
        DC.Audio.play('whoosh');
        e.actor.play('strike', { reach: dist * 0.45, onImpact: function () { if (st && st.phase === 'battle') enemyImpact(tele); } });
        var combo = Math.random() < d.combo;
        st.enemyTimer = combo ? 0.7 : rand(d.atkEvery[0], d.atkEvery[1]) * (1 - Math.min(0.3, (e.st.spd - 20) / 120));
        st.comboNext = combo;
      }
      return;
    }
    st.enemyTimer -= dt;
    if (st.enemyTimer <= 0 && !e.actor.action) {
      var wind = d.windup * (st.comboNext ? 0.75 : 1) * rand(0.9, 1.12);
      st.comboNext = false;
      st.tele = { t: 0, dur: wind, dodgeAt: null, feint: Math.random() < d.feint };
      e.actor.play('windup', { dur: wind + 0.05 });
      DC.Audio.play('warn');
      showWarn();
      var db = $('#btn-dodge'); if (db) db.classList.add('alert');
    }
  }
  function enemyImpact(tele) {
    var m = st.me, e = st.enemy, d = DC.DIFF;
    var dmg = damage(e.st, m.st, e.sp.type, m.sp.type, 1) * d.enemyDmg * 1.5;
    var chest = m.actor.chestWorld();
    if (tele.dodgeAt !== null) {
      var before = tele.dur - tele.dodgeAt;
      if (before <= d.dodgeWin) {
        floatText(chest, '¡Esquiva perfecta!', 'heal');
        DC.AR.slowmo(0.35, 0.55);
        m.energy = Math.min(100, m.energy + 25); m.counter = 1.3;
        DC.Store.bump('perfect'); S().totals.perfect++;
        DC.Audio.play('pop');
        updateMe();
        return;
      }
      dmg *= 0.5;
      floatText(chest.clone().add(new T.Vector3(0, 0.4, 0)), '<small>muy pronto</small>', 'me');
    }
    dmg = Math.max(1, Math.round(dmg));
    m.inst.hp = Math.max(0, m.inst.hp - dmg);
    m.actor.hit('#ff3020');
    m.actor.play('hit');
    DC.AR.hitstop(0.08);
    DC.FX.burst(chest, { color: '#ff9a7a', count: 16, speed: 2.6, size: 0.13 });
    floatText(chest, '-' + dmg, 'me');
    DC.Audio.play('hit', true);
    DC.Audio.vibe(70);
    DC.AR.shake(0.06);
    var red = document.createElement('div'); red.className = 'flashwhite'; red.style.background = '#e8613c'; $('#fxl').appendChild(red); setTimeout(function () { red.remove(); }, 500);
    updateMe();
    DC.Store.save();
    if (m.inst.hp <= 0) lose();
  }
  function showWarn() {
    removeWarn();
    var w = document.createElement('div'); w.className = 'warn-mark'; w.id = 'warn'; w.textContent = '!';
    $('#fxl').appendChild(w);
  }
  function removeWarn() { var w = $('#warn'); if (w) w.remove(); var db = $('#btn-dodge'); if (db) db.classList.remove('alert'); }
  function rand(a, b) { return a + Math.random() * (b - a); }

  /* ---------------- Ganar / perder ---------------- */
  function win() {
    var s = S(), e = st.enemy, m = st.me, d = DC.DIFF, R = DC.RARITY[e.sp.rarity];
    DC.AR.slowmo(0.3, 0.9);
    if (e.boss) return winBoss();
    st.phase = 'exhausted';
    e.hp = 0; e.exhausted = true;
    st.tele = null; removeWarn(); clearRings();
    e.actor.play('kneel');
    m.actor.play('celebrate');
    DC.Audio.play('win');
    banner('¡Ganaste!<small>' + U().esc(e.sp.name) + ' está agotado</small>', 1500);
    var lvlF = 1 + 0.05 * e.lvl;
    var vm = e.look ? e.look.coins : 1;
    var xp = Math.round(R.xp * lvlF * d.reward * (e.look ? 1.5 : 1));
    var coins = Math.round(R.coins * d.reward * vm);
    s.coins += coins;
    st.levelUps = st.levelUps.concat(DC.Store.addXp(xp));
    var dl = DC.Store.addDinoXp(m.inst, xp * 0.9);
    st.rewards.push(['Experiencia', '+' + xp + ' XP'], ['Dino-monedas', '+' + coins]);
    if (dl) st.rewards.push([m.sp.name + ' subió de nivel', 'Nv. ' + m.inst.lvl]);
    s.totals.wins++;
    collect(DC.Store.bump('wins'));
    var eggP = 0.14 + R.stars * 0.05;
    if (Math.random() < eggP) { s.eggs.push({ id: DC.Store.uid(), laidVisit: s.visits }); st.rewards.push(['¡Huevo de dinosaurio!', 'Eclosiona en tu próxima visita']); }
    if (Math.random() < 0.3) { s.items.leaf = (s.items.leaf || 0) + 1; st.rewards.push(['Hoja medicinal', '+1']); }
    DC.Store.save();
    U().renderTop();
    setTimeout(function () { if (st && st.phase === 'exhausted') toCapture(); }, 1500);
  }
  function winBoss() {
    var s = S(), e = st.enemy, m = st.me;
    st.phase = 'won';
    e.hp = 0; e.exhausted = true;
    st.tele = null; removeWarn(); clearRings();
    e.actor.play('faint');
    m.actor.play('celebrate');
    DC.Audio.play('win'); DC.Audio.play('levelup');
    DC.FX.burst(new T.Vector3(e.pos.x, 1.5, e.pos.z), { tex: 'star', color: '#ffc93c', count: 70, speed: 4, size: 0.3 });
    banner('¡Venciste al jefe!<small>' + U().esc(e.boss.name) + '</small>', 1800);
    var xp = 220 + e.lvl * 12, coins = 300;
    s.coins += coins;
    s.items.ultra = (s.items.ultra || 0) + 1;
    st.levelUps = st.levelUps.concat(DC.Store.addXp(xp));
    var dl = DC.Store.addDinoXp(m.inst, xp * 0.9);
    var bp = DC.Store.addPoints(DC.POINTS.boss);
    st.rewards.push(['Experiencia', '+' + xp + ' XP'], ['Dino-monedas', '+' + coins], ['Red dorada', '+1'], ['Dino-puntos', bp ? '+' + bp : 'Límite de hoy alcanzado']);
    if (dl) st.rewards.push([m.sp.name + ' subió de nivel', 'Nv. ' + m.inst.lvl]);
    if (s.visit) { s.visit.replicas = s.visit.replicas || {}; s.visit.replicas[e.boss.id] = 1; }
    s.bosses = s.bosses || {}; s.bosses[e.boss.id] = (s.bosses[e.boss.id] || 0) + 1;
    var all = DC.REPLICAS.every(function (r) { return s.bosses[r.id]; });
    if (all && !s.bossPrize) { s.bossPrize = true; var c = DC.Store.addPrize('juego', 'Venciste a los 5 jefes del parque'); if (c) { st.prizes = (st.prizes || []).concat([c]); st.rewards.push(['¡Los 5 jefes vencidos!', 'Juego gratis']); } }
    s.totals.wins++;
    collect(DC.Store.bump('wins'));
    DC.Store.save();
    U().renderTop();
    setTimeout(function () { if (st && st.phase === 'won') finish('boss'); }, 1900);
  }
  function lose() {
    var s = S(), m = st.me;
    st.phase = 'lost';
    st.tele = null; removeWarn(); clearRings();
    m.actor.play('faint');
    DC.Audio.play('lose');
    s.totals.losses++; DC.Store.bump('losses');
    banner('¡' + U().esc(m.sp.name) + ' se desmayó!', 1500);
    var others = DC.Store.healthyTeam();
    setTimeout(function () {
      if (!st) return;
      if (others.length) {
        $('#hb').innerHTML = '<div class="glasscard"><b>Elige otro dinosaurio para seguir</b><div class="swap-row">' +
          others.slice(0, 4).map(function (o) { return '<button class="swapbtn" data-h="swap" data-uid="' + o.uid + '">' + U().img(o.sp, '', '', o.variant) + '<span>' + U().esc(DC.SP[o.sp].name) + '</span><small class="num">Nv. ' + o.lvl + '</small></button>'; }).join('') + '</div></div>' +
          '<div class="hud-pills"><button class="pillbtn" data-h="leave">' + icon('run') + 'Retirarse</button></div>';
        U().fillPortraits($('#hb'));
      } else {
        var e = st.enemy;
        e.actor.play('roar', { onPeak: function () { roarFx(e.actor); } }).then(function () { return flee(); }).then(function () { finish('lost'); });
      }
    }, 1500);
  }

  /* =====================================================================
     CAPTURA
     ===================================================================== */
  function ballCount(t) { var s = S(); return t === 'dino' ? s.spheres : (s.items[t] || 0); }
  function chance(fern, ballType) {
    var e = st.enemy, R = DC.RARITY[e.sp.rarity], d = DC.DIFF;
    var hpF = 1 + 1.8 * (1 - Math.max(0, e.hp) / e.max);
    var vm = e.look ? e.look.capture : e.xmas ? 0.6 : 1;
    var bm = DC.BALLS[ballType || 'dino'].mult;
    return Math.min(0.96, R.capture * hpF * d.capture * vm * bm * (fern ? 1.5 : 1));
  }
  function toCapture() {
    var s = S();
    st.phase = 'capture';
    st.useFern = st.useFern && s.items.fern > 0;
    if (!st.ball || ballCount(st.ball) <= 0) st.ball = ['dino', 'super', 'ultra'].find(function (t) { return ballCount(t) > 0; }) || 'dino';
    clearRings();
    if (!DC.AR.gyro.on) DC.AR.lookTowards(st.enemy.pos, -0.12);
    var c = Math.round(chance(st.useFern, st.ball) * 100);
    var color = c >= 50 ? 'green' : c >= 25 ? 'yellow' : 'red';
    var n = ballCount(st.ball);
    var canBuy = ballsLeft() <= 0 && s.coins >= 60 && s.visit.bought < DC.SPHERE_BUY_LIMIT;
    var picker = ['dino', 'super', 'ultra'].map(function (t) {
      var k = ballCount(t), B = DC.BALLS[t];
      return '<button class="ballpick' + (st.ball === t ? ' on' : '') + '" data-h="pickball" data-t="' + t + '"' + (k > 0 ? '' : ' disabled') + ' aria-pressed="' + (st.ball === t) + '">' +
        '<i class="ball-ico ' + t + '"></i><span>' + B.short + '</span><b class="num">' + k + '</b></button>';
    }).join('');
    $('#hb').innerHTML =
      '<div class="cap-panel">' +
      '<p class="hud-note">' + (n > 0 ? 'Lanza la red cuando el anillo esté pequeño · toca o desliza hacia arriba' : 'Te quedaste sin redes') + '</p>' +
      '<div class="chance-meter ' + color + '"><span>Probabilidad</span><div class="cm-track"><i style="width:' + c + '%"></i></div><b class="num">' + c + '%</b></div>' +
      '<div class="ball-row">' + picker + '</div>' +
      '<button class="throw-net ' + st.ball + '" id="ball" aria-label="Lanzar ' + DC.BALLS[st.ball].name + '"' + (n > 0 ? '' : ' disabled') + '><span class="tn-net"></span><span class="tn-label">Lanzar red</span><span class="count num">' + n + '</span></button>' +
      '<div class="hud-pills">' +
      (s.items.fern > 0 ? '<button class="pillbtn fern" data-h="fern" aria-pressed="' + !!st.useFern + '">' + icon('leaf') + 'Helecho (' + s.items.fern + ')</button>' : '') +
      (canBuy ? '<button class="pillbtn" data-h="buyball">' + icon('coin') + 'Comprar 1 · 60</button>' : '') +
      (st.enemy.exhausted ? '<button class="pillbtn" data-h="letgo">' + icon('run') + 'Dejarlo ir</button>'
        : '<button class="pillbtn" data-h="leave">' + icon('run') + 'Huir</button>' + (DC.Store.healthyTeam().length ? '<button class="pillbtn" data-h="fight">' + icon('claw') + 'Pelear</button>' : '')) +
      '</div></div>';
    hint('');
    var rm = document.createElement('div'); rm.className = 'ring-move capture-' + color; rm.id = 'ringC'; $('#fxl').appendChild(rm);
    st.cring = 0;
    bindBall();
  }
  function bindBall() {
    var b = $('#ball'); if (!b) return;
    var start = null;
    b.addEventListener('pointerdown', function (e) { start = { x: e.clientX, y: e.clientY, t: performance.now() }; b.setPointerCapture && b.setPointerCapture(e.pointerId); });
    b.addEventListener('pointerup', function (e) {
      if (!start) return;
      var dy = e.clientY - start.y, dx = e.clientX - start.x;
      start = null;
      throwSphere(dy < -50 ? { swipe: true, dx: dx } : { swipe: false });
    });
    b.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); throwSphere({ swipe: false }); } });
  }
  function captureRingScale() { var period = 1.3 / DC.DIFF.ringSpeed; var f = (st.cring % period) / period; return 1 - 0.75 * f; }

  function throwSphere(o) { return throwNet(o); }
  /* Lanzar la red: vuela girando, se abre, cae sobre el dinosaurio y lo envuelve */
  function throwNet(o) {
    var s = S(), e = st.enemy, type = st.ball || 'dino';
    if (st.phase !== 'capture' || ballCount(type) <= 0 || st.throwing) return;
    st.throwing = true;
    if (type === 'dino') s.spheres--; else s.items[type]--;
    s.totals.throws++; DC.Store.bump('throws');
    DC.Store.save(); U().renderTop();
    var sc = captureRingScale();
    var qual = sc < 0.45 ? 'Excelente' : sc < 0.72 ? 'Genial' : 'Bien';
    var qm = qual === 'Excelente' ? 1.7 : qual === 'Genial' ? 1.3 : 1;
    if (o.swipe) qm *= 1.1;
    if (qual === 'Excelente') { DC.Store.bump('excellent'); s.totals.excellent++; }
    var useFern = st.useFern && s.items.fern > 0;
    if (useFern) { s.items.fern--; st.useFern = false; }
    var p = Math.min(0.97, chance(useFern, type) * qm);
    $('#hb').innerHTML = ''; hint(''); var rc = $('#ringC'); if (rc) rc.remove();
    var A = e.actor, ap = A.root.position, rs = A.root.scale.x;
    var ax = Math.max(0.7, A.radius * rs * 1.15), H = Math.max(0.8, A.height * rs * 1.08);
    if (A.hold === 'kneel' || A.hold === 'faint') H *= 0.7;
    var net = DC.Net.make(type);
    net.dome.x = ap.x; net.dome.z = ap.z; net.dome.ax = ax; net.dome.az = ax; net.dome.h = H;
    var cam = DC.AR.camera;
    var from = cam.localToWorld(new T.Vector3(0, -0.45, -0.75));
    var over = new T.Vector3(ap.x, H * 1.25 + 0.35, ap.z);
    var dodge = !e.exhausted && e.unique && Math.random() < 0.15;
    net.center.copy(from); net.radius = 0.12; net.tilt = 1.2;
    DC.AR.scene.add(net.root);
    DC.Audio.play('whoosh');
    var side = o.swipe ? Math.max(-1, Math.min(1, (o.dx || 0) / 120)) : 0;
    var unsubNet = DC.AR.onFrame(function (dt) { net.update(dt); });
    function done() { unsubNet(); }
    return DC.tween(0.7, function (u) {
      net.center.lerpVectors(from, over, u);
      net.center.y += Math.sin(Math.PI * u) * 1.1;
      net.center.x += Math.sin(Math.PI * u) * side * 0.7;
      net.radius = 0.12 + (ax * 1.15 - 0.12) * Math.min(1, u * 1.25);
      net.tilt = 1.2 * (1 - u);
      net.spin += 0.32;
      net.cup = 0.35 - u * 0.2;
    }, 'out').then(function () {
      if (dodge) {
        A.play('dodge', { dir: 1 });
        banner('¡Lo esquivó!', 900);
        net.dome.h = 0.03; net.dome.x += 1.2;
        return DC.tween(0.45, function (u) { net.k = u; }, 'in').then(function () {
          return DC.tween(0.5, function (u) { net.mat.opacity = 1 - u; net.mat.transparent = true; });
        }).then(function () { done(); net.dispose(); st.throwing = false; afterFail(false); });
      }
      floatText(A.chestWorld().add(new T.Vector3(0, 0.6, 0)), qual + (o.swipe ? '<small>con impulso</small>' : ''), qual === 'Excelente' ? 'crit' : '');
      DC.Audio.play('hit');
      /* cae y envuelve */
      return DC.tween(0.38, function (u) { net.k = u; }, 'in').then(function () {
        DC.FX.burst(new T.Vector3(ap.x, 0.1, ap.z), { color: '#d9c7a2', count: 26, speed: 2.4, up: true, size: 0.22, gravity: -2 });
        DC.FX.ring(new T.Vector3(ap.x, 0.05, ap.z), { color: net.P.glow, from: ax * 0.6, to: ax * 1.6, life: 0.5 });
        DC.AR.shake(0.05);
        A.play('hit');
        var each = Math.pow(p, 1 / 3), i = 0;
        function struggle() {
          DC.Audio.play('click');
          A.play('hit');
          return DC.tween(0.6, function (u) { net.wobble = Math.sin(u * Math.PI) * (0.12 + i * 0.03); }, 'linear').then(function () {
            net.wobble = 0;
            if (Math.random() >= each) return false;
            i++;
            DC.FX.burst(net.top(), { tex: 'star', color: net.P.glow, count: 6, speed: 1, size: 0.1 });
            floatText(net.top().add(new T.Vector3(0, 0.3, 0)), i === 1 ? 'Sujeto…' : i === 2 ? '¡Casi!' : '¡Atrapado!', i === 3 ? 'crit' : '');
            if (i === 3) { DC.AR.slowmo(0.4, 0.7); DC.AR.shake(0.04); }
            return i >= 3 ? true : DC.wait(0.2).then(struggle);
          });
        }
        return DC.wait(0.35).then(struggle);
      }).then(function (ok) {
        if (ok) {
          /* la red se cierra en un fardo atado */
          var start = { ax: net.dome.ax, h: net.dome.h };
          A.play('shrink').then(function () { A.root.visible = false; });
          net.knot.visible = true;
          DC.Audio.play('beam');
          return DC.tween(0.55, function (u) {
            var k = 1 - u * 0.78;
            net.dome.ax = net.dome.az = start.ax * k; net.dome.h = Math.max(0.42, start.h * (1 - u * 0.62));
            net.mat.emissiveIntensity = net.P.em + u * 0.8;
          }, 'in').then(function () {
            done(); st.throwing = false;
            var pos = net.top();
            /* el fardo vuela a la mochila del explorador */
            var from2 = net.root.position.clone(), back = cam.localToWorld(new T.Vector3(0, -0.6, -0.4));
            var c0 = new T.Vector3(net.dome.x, 0, net.dome.z);
            DC.tween(0.6, function (u) {
              var t = new T.Vector3().lerpVectors(c0, back, u); t.y += Math.sin(u * Math.PI) * 0.8;
              net.root.position.set(t.x - c0.x, t.y, t.z - c0.z); net.root.scale.setScalar(1 - u * 0.7);
            }, 'in').then(function () { net.dispose(); });
            captured(pos);
          });
        }
        /* se libera: rompe la red y la lanza lejos */
        DC.Audio.play('fail');
        A.root.visible = true;
        A.play('roar', { onPeak: function () { roarFx(A); } });
        DC.FX.burst(net.top(), { color: net.P.rope, count: 40, speed: 3.4, size: 0.12, gravity: -4 });
        banner('¡Rompió la red!', 1000);
        var c1 = net.dome.x, c2 = net.dome.z;
        DC.tween(0.6, function (u) { net.wobble = 0.25 * (1 - u); net.dome.h *= 1.02; net.root.position.set((Math.random() - 0.5) * 0.05, u * 2.4, u * 1.2); net.root.rotation.z = u * 1.2; net.mat.transparent = true; net.mat.opacity = 1 - u; })
          .then(function () { done(); net.dispose(); });
        st.throwing = false;
        if (e.exhausted) setTimeout(function () { if (st && st.enemy) st.enemy.actor.play('kneel'); }, 900);
        setTimeout(function () { afterFail(true); }, 900);
      });
    });
  }
  function afterFail(broke) {
    var e = st.enemy, R = DC.RARITY[e.sp.rarity];
    var fleeP = R.flee * (e.exhausted ? 0.5 : 1) * (broke ? 1 : 0.6);
    if (Math.random() < fleeP) {
      banner('¡' + U().esc(e.sp.name) + ' huyó!', 1400);
      S().totals.flees++;
      flee().then(function () { finish('escaped'); });
    } else if (ballsLeft() <= 0 && !(S().coins >= 60 && S().visit.bought < DC.SPHERE_BUY_LIMIT)) {
      toCapture();
      hint('Sin redes: compra más en Premios o vuelve en tu próxima visita');
    } else toCapture();
  }
  function captured(at) {
    var s = S(), e = st.enemy, d = DC.DIFF, R = DC.RARITY[e.sp.rarity];
    st.phase = 'done';
    DC.Audio.play('capture');
    DC.Audio.vibe([40, 60, 120]);
    DC.FX.burst(at.clone().add(new T.Vector3(0, 0.2, 0)), { tex: 'star', color: e.look ? e.look.aura : '#ffd45a', count: 44, speed: 3, size: 0.2 });
    DC.FX.ring(new T.Vector3(at.x, 0.05, at.z), { color: '#ffffff', to: 2.2 });
    banner('¡Capturado!<small>' + U().esc(enemyName(e)) + (e.look && !e.unique ? ' · ' + U().esc(e.look.name) : '') + '</small>', 1600);
    var inst = DC.Store.makeInst(e.sp.id, e.lvl, e.variant);
    DC.Store.addToTeam(inst);
    var a = DC.Store.albumEntry(e.sp.id);
    var isNew = a.caught === 0;
    a.caught++; if (!a.first) a.first = Date.now();
    DC.Store.noteVariant(e.sp.id, e.variant);
    s.totals.caps++;
    collect(DC.Store.bump('caps'));
    collect(DC.Store.bump('cap_' + e.sp.type));
    var vm = e.look ? e.look.coins : 1;
    var xp = Math.round(R.xp * 0.8 * d.reward * (isNew ? 1.5 : 1) * (e.look ? 1.4 : 1));
    var coins = Math.round(R.coins * 0.6 * d.reward * vm);
    s.coins += coins;
    st.levelUps = st.levelUps.concat(DC.Store.addXp(xp));
    st.rewards.push(['Captura' + (isNew ? ' (nueva especie)' : ''), '+' + xp + ' XP'], ['Dino-monedas', '+' + coins]);
    if (e.look && !e.unique) st.rewards.push(['Variante ' + e.look.name, 'monedas x' + vm]);
    if (isNew) st.rewards.push(['Ficha desbloqueada', DC.Store.caughtCount() + '/' + DC.SPECIES.length]);
    st.prizes = st.prizes || [];
    if (e.unique) {
      var code = DC.Store.captureUnique(e.unique.id);
      if (code) { st.rewards.push(['¡Helado gratis!', 'Código en Premios']); st.prizes.push(code); }
    }
    var pts = DC.Store.addPoints(DC.POINTS.capture[e.sp.rarity] + (e.look && !e.unique ? DC.POINTS.variant : 0) + (e.unique ? DC.POINTS.unique : 0));
    if (e.xmas) { pts += DC.Store.captureXmas(e.xmas.id); st.rewards.push(['¡Especial navideño!', Object.keys(s.xmas).length + '/' + DC.XMAS.length + ' de la colección']); }
    st.rewards.push(['Dino-puntos', pts ? '+' + pts : 'Límite de hoy alcanzado']);
    DC.Store.checkCollections().forEach(function (c) { st.rewards.push(['¡Colección completa!', c.label]); st.prizes.push(c); });
    st.captured = inst;
    DC.Store.save(); U().renderTop();
    setTimeout(function () { finish('captured'); }, 1700);
  }
  function flee() {
    var e = st.enemy, a = e.actor;
    var dir = new T.Vector3(e.pos.x, 0, e.pos.z).normalize();
    var from = a.root.position.clone();
    a.walk = 1;
    a.play('flee', { dur: 1.8 });
    return DC.tween(1.8, function (u) {
      var k = Math.max(0, (u - 0.2) / 0.8);
      a.root.position.copy(from).addScaledVector(dir, k * k * 6);
    }, 'linear').then(function () { a.root.visible = false; });
  }
  function clearRings() { ['#ringT', '#ringM', '#ringC'].forEach(function (s) { var x = $(s); if (x) x.remove(); }); }
  function collect(missions) { (missions || []).forEach(function (m) { st.toasts.push('Misión completada: ' + U().esc(m.text)); }); }

  /* ---------------- Fin del encuentro y resultados ---------------- */
  function finish(outcome) {
    var s = S();
    st.outcome = outcome;
    st.phase = 'result';
    clearRings(); removeWarn();
    var zr = st.appeared ? DC.Store.markZone(st.zone) : { first: false, route: false };
    st.route = zr.route;
    var e = st.enemy;
    var title = { captured: '¡Capturado!', escaped: 'Se escapó', lost: 'Tu equipo perdió', fled: 'Saliste del encuentro', won: '¡Victoria!', boss: '¡Venciste al jefe!' }[outcome] || 'Encuentro terminado';
    var sub = {
      captured: e.sp.name + ' se unió a tu equipo.',
      escaped: 'Volverás a encontrarlo. Debilitarlo antes ayuda mucho.',
      lost: 'Cura a tu equipo o vuelve en tu próxima visita: se recupera por completo.',
      fled: 'El dinosaurio sigue por aquí.',
      won: 'Lo dejaste ir. Ganaste experiencia igual.',
      boss: 'Derrotaste a la réplica de ' + (e.boss ? e.boss.name : '') + '. Vuelve en tu próxima visita para la revancha.'
    }[outcome] || '';
    if (zr.first) st.rewards.push(['Zona explorada', s.visit.zones.length + '/' + DC.ZONES.length]);
    if (zr.route) st.rewards.push(['¡Ruta del tesoro completa!', '+150 monedas y código']);
    var rw = st.rewards.map(function (r) { return '<li><span>' + U().esc(r[0]) + '</span><b class="num">' + U().esc(r[1]) + '</b></li>'; }).join('');
    var wrap = document.createElement('div');
    wrap.className = 'result ' + outcome;
    var nm = enemyName(e);
    wrap.innerHTML = '<div class="result-card">' +
      '<div class="result-hero' + (e.unique ? ' unique' : '') + '" style="' + (e.look ? '--vc:' + e.look.chip : '') + '">' + U().img(e.sp.id, '', nm, outcome === 'captured' ? e.variant : 'normal') + '</div>' +
      '<div class="eyebrow">' + U().esc(DC.ZONES[st.zone - 1].name) + '</div><h2>' + title + '</h2><p class="muted">' + U().esc(outcome === 'captured' ? nm + ' se unió a tu equipo.' : sub) + '</p>' +
      (rw ? '<ul class="reward-list">' + rw + '</ul>' : '') +
      '<div class="stack">' +
      (outcome === 'captured' ? '<button class="btn block" data-h="seeficha">' + icon('book') + 'Ver ficha y responder pregunta</button>' : '') +
      '<button class="btn ' + (outcome === 'captured' ? 'ghost ' : '') + 'block" data-h="tomap">' + mapLabel() + '</button></div></div>';
    $('#hud').appendChild(wrap);
    U().fillPortraits(wrap);
    DC.Store.save();
  }
  function endToMap(openFicha) {
    var res = st;
    var toWalk = !!DC.Walk;
    if (toWalk) DC.Walk.lastOutcome = res && res.outcome;
    cleanup();
    hideStage();
    if (toWalk) { DC.Walk.resume(); U().wipe('in'); } else U().render();
    res.toasts.forEach(function (t, i) { setTimeout(function () { U().toast(t, 'star'); }, 300 + i * 500); });
    setTimeout(function () { U().checkMedals(); }, 200);
    var chain = Promise.resolve();
    if (res.route) {
      chain = chain.then(function () {
        return new Promise(function (r) {
          var c = S().codes.find(function (x) { return x.prize === 'canchita'; }) || S().codes[0];
          U().prizeModal(c, r, '¡Recorriste los ' + DC.ZONES.length + ' hábitats!');
        });
      });
    }
    (res.prizes || []).forEach(function (c) {
      chain = chain.then(function () { return new Promise(function (r) { U().prizeModal(c, r); }); });
    });
    if (res.levelUps.length) chain = chain.then(function () { return new Promise(function (r) { var m = U().levelUp(res.levelUps[res.levelUps.length - 1]); var mods = document.querySelectorAll('#overlay .modal-back'); var last = mods[mods.length - 1]; var obs = new MutationObserver(function () { if (!last.isConnected) { obs.disconnect(); r(); } }); obs.observe(document.getElementById('overlay'), { childList: true }); }); });
    if (openFicha && res.captured) chain.then(function () { U().ficha(res.captured.sp, true); });
  }
  function cleanup() {
    if (!st) return;
    st.unsub.forEach(function (f) { f(); });
    if (st.qrTimer) clearInterval(st.qrTimer);
    st = null;
  }

  /* ---------------- Bucle por cuadro ---------------- */
  function frame(dt) {
    if (!st) return;
    var e = st.enemy;
    /* aura de variantes y únicos */
    if (e && e.look && e.actor.root.visible && st.phase !== 'result') {
      st.auraT = (st.auraT || 0) + dt;
      if (st.auraT > (e.unique ? 0.12 : 0.22)) {
        st.auraT = 0;
        var ap = e.actor.root.position, hh = e.actor.height;
        DC.FX.burst(new T.Vector3(ap.x + (Math.random() - 0.5) * e.actor.radius * 1.6, 0.2 + Math.random() * hh, ap.z + (Math.random() - 0.5) * e.actor.radius * 1.6),
          { tex: 'star', color: e.look.aura, count: e.unique ? 3 : 2, speed: 0.4, size: 0.09, gravity: 0.6, life: 0.9 });
      }
    }
    /* flecha guía hacia el dinosaurio */
    var g = $('#guide');
    if (e && g && e.actor.root.visible && st.phase !== 'result') {
      var target = e.actor.chestWorld();
      var ang = DC.AR.offscreen(target);
      /* radar: punto del dinosaurio relativo a donde miras */
      var rd = $('#rddot'), rf = $('#rdfov');
      if (rd) {
        var rel = DC.AR.relYaw(target), rr = 19;
        rd.style.transform = 'translate(' + (-Math.sin(rel) * rr) + 'px,' + (-Math.cos(rel) * rr) + 'px)';
        rd.classList.toggle('in', ang === null);
        if (rf && !rf.dataset.set) { var hf = DC.AR.hfov() * 90 / Math.PI; rf.style.background = 'conic-gradient(from ' + (-hf) + 'deg, rgba(255,255,255,0.45) 0deg ' + (hf * 2) + 'deg, transparent ' + (hf * 2) + 'deg)'; rf.dataset.set = 1; }
      }
      var bb = $('#bringbtn');
      if (ang === null) { st.offT = 0; if (bb) bb.hidden = true; }
      else {
        st.offT = (st.offT || 0) + dt;
        if (bb) bb.hidden = st.offT < 1.2 || st.phase === 'done';
        if (st.offT > 5 && !st.throwing && st.phase !== 'done') { DC.AR.bringToFront(target); st.offT = 0; U().toast('Te lo traje al frente', 'target'); }
      }
      if (ang === null) {
        g.hidden = true;
        if (st.phase === 'appear' && performance.now() - st.appearAt > 900) onAppear();
      } else {
        var w = DC.AR.stage.clientWidth, h = DC.AR.stage.clientHeight, R = Math.min(w, h) * 0.36;
        g.hidden = false;
        g.style.left = (w / 2 + Math.cos(ang) * R) + 'px';
        g.style.top = (h / 2 - Math.sin(ang) * R) + 'px';
        g.style.transform = 'rotate(' + (-ang) + 'rad)';
        if (st.phase === 'appear') hint(DC.AR.gyro.on ? '¡Por aquí! Gira tu celular' : '¡Por aquí! Desliza para mirar');
        if (st.phase === 'appear' && performance.now() - st.appearAt > 4500) onAppear();
      }
    } else if (g) g.hidden = true;

    if (st.phase === 'battle') {
      var m = st.me;
      if (m) {
        m.cd = Math.max(0, m.cd - dt);
        st.dodgeCd = Math.max(0, st.dodgeCd - dt);
        st.ring += dt;
        enemyUpdate(dt);
        var rt = $('#ringT'), rm = $('#ringM');
        if (rt && rm && st.phase === 'battle') {
          var c = e.actor.chestWorld(), pc = DC.AR.project(c);
          var top = DC.AR.project(c.clone().add(new T.Vector3(0, Math.max(0.35, e.actor.height * 0.32), 0)));
          var r = Math.max(26, Math.min(120, Math.abs(pc.y - top.y)));
          var ready = m.cd <= 0 && !m.busy && pc.on;
          rt.hidden = rm.hidden = !ready;
          if (ready) {
            var sc = ringScale();
            rt.style.left = rm.style.left = pc.x + 'px'; rt.style.top = rm.style.top = pc.y + 'px';
            rt.style.width = rt.style.height = (r * 2) + 'px';
            rm.style.width = rm.style.height = (r * 2 * sc) + 'px';
            rm.style.borderColor = Math.abs(sc - 1) < 0.13 ? '#ffd45a' : '';
          }
        }
        var ab = $('#btn-attack'); if (ab) ab.disabled = !(m.cd <= 0 && !m.busy);
      }
      var wn = $('#warn');
      if (wn && e) {
        var hp = DC.AR.project(e.actor.root.localToWorld(new T.Vector3(0, e.actor.height + 0.25, 0)));
        wn.style.left = hp.x + 'px'; wn.style.top = Math.max(70, hp.y) + 'px';
        if (st.tele) { var k = st.tele.t / st.tele.dur; wn.style.background = k > 1 - DC.DIFF.dodgeWin / st.tele.dur ? '#ffd45a' : ''; wn.style.color = k > 1 - DC.DIFF.dodgeWin / st.tele.dur ? '#2a1704' : ''; }
      }
    }
    if (st.phase === 'capture') {
      st.cring += dt;
      var rc = $('#ringC');
      if (rc && e) {
        var cc = e.actor.chestWorld(), pcc = DC.AR.project(cc);
        var tp = DC.AR.project(cc.clone().add(new T.Vector3(0, Math.max(0.4, e.actor.height * 0.4), 0)));
        var rr = Math.max(30, Math.min(140, Math.abs(pcc.y - tp.y)));
        rc.hidden = !pcc.on;
        rc.style.left = pcc.x + 'px'; rc.style.top = pcc.y + 'px';
        var s2 = captureRingScale();
        rc.style.width = rc.style.height = (rr * 2 * s2) + 'px';
      }
    }
  }

  /* ---------------- Botones del HUD ---------------- */
  function onHud(ev) {
    var b = ev.target.closest('[data-h]'); if (!b || !st && b.dataset.h !== 'leave' && b.dataset.h !== 'closephoto' && b.dataset.h !== 'shutter' && b.dataset.h !== 'roarbtn') return;
    var h = b.dataset.h;
    DC.Audio.unlock();
    switch (h) {
      case 'leave':
        if (st && st.photo) { cleanup(); hideStage(); U().render(); return; }
        if (!st) { hideStage(); backToWorld(); return; }
        if (!st.appeared && backHome()) return;
        if (st.appeared && (st.phase === 'battle' || st.phase === 'menu' || st.phase === 'capture' || st.phase === 'lost')) {
          if (st.me && st.me.inst.hp <= 0) { finish('lost'); return; }
          finish('fled');
        } else { cleanup(); hideStage(); backToWorld(); }
        break;
      case 'mode':
        if (DC.AR.mode === 'ar') { DC.AR.stopCamera(); S().settings.camera = false; }
        else { DC.AR.startCamera().then(function (ok) { if (!ok) U().toast('No se pudo abrir la cámara. Revisa los permisos del navegador.', 'camera'); else S().settings.camera = true; DC.Store.save(); var mb = $('#modebtn'); if (mb) mb.innerHTML = icon(DC.AR.mode === 'ar' ? 'cube' : 'camera'); }); }
        b.innerHTML = icon(DC.AR.mode === 'ar' ? 'cube' : 'camera');
        DC.Store.save();
        break;
      case 'center':
        if (st && st.enemy) DC.AR.bringToFront(st.me ? new T.Vector3().addVectors(st.enemy.pos, st.me.pos).multiplyScalar(0.5) : st.enemy.actor.chestWorld());
        else { if (DC.AR.gyro.on) DC.AR.recenter(); DC.AR.look.ty = 0; DC.AR.look.tp = -0.12; }
        break;
      case 'bring': if (st && st.enemy) { DC.AR.bringToFront(st.enemy.actor.chestWorld()); st.offT = 0; b.hidden = true; DC.Audio.play('tap'); } break;
      case 'fight': clearRings(); startFight(); break;
      case 'swap':
        var inst = S().team.find(function (x) { return x.uid === b.dataset.uid; });
        S().partner = inst.uid; DC.Store.save();
        startFight(inst);
        break;
      case 'tocapture': clearRings(); removeWarn(); st.tele = null; if (st.me && st.me.actor) st.me.actor.play('wake'); toCapture(); break;
      case 'attack': playerAttack(); break;
      case 'dodge': playerDodge(); break;
      case 'special': playerSpecial(); break;
      case 'fern': st.useFern = !st.useFern; toCapture(); break;
      case 'pickball': st.ball = b.dataset.t; DC.Audio.play('tap'); toCapture(); break;
      case 'buyball':
        var s = S();
        if (s.coins >= 60 && s.visit.bought < DC.SPHERE_BUY_LIMIT) { s.coins -= 60; s.spheres++; s.visit.bought++; st.ball = 'dino'; DC.Store.save(); U().renderTop(); DC.Audio.play('coin'); toCapture(); }
        break;
      case 'letgo': finish('won'); break;
      case 'seeficha': endToMap(true); break;
      case 'tomap': endToMap(false); break;
      case 'shutter': takePhoto(); break;
      case 'roarbtn': if (st && st.photoActor) st.photoActor.play('roar', { onPeak: function () { roarFx(st.photoActor); } }); break;
      case 'closephoto': cleanup(); hideStage(); U().render(); break;
    }
  }
  /* Deslizar a los lados en la pelea = esquivar */
  function bindSwipe() {
    var st0 = null, stage = $('#stage');
    stage.addEventListener('pointerdown', function (e) { if (e.target.closest('button')) return; st0 = { x: e.clientX, y: e.clientY }; });
    stage.addEventListener('pointerup', function (e) {
      if (!st0) return;
      var dx = e.clientX - st0.x; st0 = null;
      if (st && st.phase === 'battle' && Math.abs(dx) > 60) playerDodge();
    });
  }

  /* =====================================================================
     QR de zona (BarcodeDetector) y modo foto
     ===================================================================== */
  function scanQR(zone) {
    if (st) cleanup();
    st = { photo: false, qr: true, unsub: [], toasts: [], rewards: [], levelUps: [] };
    showStage(); hudBase();
    $('#hb').innerHTML = '<div class="glasscard" style="text-align:center"><b>Apunta al código QR de ' + U().esc(DC.ZONES[zone - 1].name) + '</b><div class="muted">Está en el letrero de la zona.</div></div>' +
      '<div class="hud-pills"><button class="pillbtn" data-h="leave">' + icon('back') + 'Cancelar</button></div>';
    var myst = st;
    DC.AR.startCamera().then(function (ok) {
      if (!ok) { U().toast('Necesitas permitir la cámara para leer el QR', 'camera'); return; }
      if (!('BarcodeDetector' in window)) {
        $('#hb').innerHTML = '<div class="glasscard"><b>Tu navegador no lee QR dentro de la app.</b><div class="muted">Abre la cámara normal del celular y escanea el QR de la zona: te traerá aquí con la zona validada.</div></div>' +
          '<div class="hud-pills"><button class="pillbtn" data-h="leave">' + icon('back') + 'Volver</button></div>';
        return;
      }
      var det = new window.BarcodeDetector({ formats: ['qr_code'] });
      myst.qrTimer = setInterval(function () {
        if (st !== myst) return;
        det.detect(DC.AR.video).then(function (codes) {
          if (!codes.length || st !== myst) return;
          var v = codes[0].rawValue || '', m = v.match(/zona[-:](\d)/i);
          if (!m) return;
          var n = +m[1];
          if (n === zone) { clearInterval(myst.qrTimer); DC.Audio.play('capture'); U().toast('Zona validada', 'check'); start(zone); }
          else U().toast('Ese QR es de la zona ' + n + ': ' + DC.ZONES[n - 1].name, 'qr');
        }).catch(function () {});
      }, 400);
    });
  }

  function photo(spId, uid) {
    if (st) cleanup();
    var inst = uid ? S().team.find(function (x) { return x.uid === uid; }) : null;
    st = { photo: true, unsub: [], toasts: [], rewards: [], levelUps: [] };
    showStage(); hudBase();
    var sp = DC.SP[spId];
    var a = new DC.Models.Actor(sp, { variant: inst ? inst.variant : 'normal' });
    a.root.position.set(0, 0, sp.id === 'brachiosaurus' ? -6 : -3.6);
    a.faceTo(0.6, 0);
    DC.AR.add(a);
    st.photoActor = a;
    $('#hb').innerHTML = '<div class="battle-acts"><button class="rb dodge" data-h="closephoto">' + icon('back') + '<span>Salir</span></button>' +
      '<button class="rb attack" data-h="shutter">' + icon('camera') + '<span>Foto</span></button>' +
      '<button class="rb special ready" data-h="roarbtn" style="--e:100">' + icon('sound') + '<span>Rugir</span></button></div>';
    prepareView().then(function () {
      hint(DC.AR.mode === 'ar' ? 'Ponte al lado de tu ' + sp.name + ' y toma la foto' : 'Desliza para encuadrar');
      a.play('roar', { onPeak: function () { roarFx(a); } });
    });
  }
  function takePhoto() {
    var c = DC.AR.snapshot();
    var g = c.getContext('2d');
    var w = c.width, h = c.height, sz = Math.round(w * 0.045);
    g.fillStyle = 'rgba(14,27,23,.75)'; g.fillRect(0, h - sz * 2.4, w, sz * 2.4);
    g.fillStyle = '#f2a531'; g.font = sz + 'px "Lilita One", sans-serif'; g.textBaseline = 'middle';
    g.fillText('DinoCaza AR · Dino Park Arequipa', sz * 0.8, h - sz * 1.2);
    flashWhite(); DC.Audio.play('click');
    var url = c.toDataURL('image/jpeg', 0.9);
    var m = U().modal('<div class="stack"><h2>¡Foto lista!</h2><img src="' + url + '" alt="Foto con tu dinosaurio" style="border-radius:16px;width:100%">' +
      '<a class="btn block" href="' + url + '" download="dinocaza-foto.jpg">' + icon('photo') + 'Guardar foto</a>' +
      '<button class="btn ghost block" id="share-ph">Compartir</button><button class="btn ghost block" data-act="close">Seguir</button></div>', { center: true });
    var sh = m.querySelector('#share-ph');
    sh.addEventListener('click', function () {
      if (!navigator.share) { U().toast('Usa "Guardar foto" y compártela desde tu galería', 'photo'); return; }
      c.toBlob(function (blob) {
        var file = new File([blob], 'dinocaza.jpg', { type: 'image/jpeg' });
        var data = { title: 'DinoCaza AR', text: '¡Mira mi dinosaurio en Dino Park Arequipa!', files: [file] };
        if (navigator.canShare && !navigator.canShare(data)) delete data.files;
        navigator.share(data).catch(function () {});
      }, 'image/jpeg', 0.9);
    });
  }

  DC.Encounter = {
    init: function () { $('#hud').addEventListener('click', onHud); bindSwipe(); },
    start: start, scanQR: scanQR, photo: photo,
    state: function () { return st; }
  };
})();

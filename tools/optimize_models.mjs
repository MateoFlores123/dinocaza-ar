// Optimiza los dinosaurios descargados (models/ov) → models/hd: clips con nombres cortos, texturas JPG, sin datos sobrantes.
// Uso: npm i @gltf-transform/core@4.1.1 @gltf-transform/extensions@4.1.1 @gltf-transform/functions@4.1.1 sharp && node tools/optimize_models.mjs
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { resample, prune, dedup, textureCompress, weld } from '@gltf-transform/functions';
import sharp from 'sharp';
const R = process.cwd() + '/';
const JOBS = {
  trex: ['trex_a', { idle: 'idle', run: 'run', bite: 'attack', roar: 'roar' }, 1024],
  velociraptor: ['velo_k', { loopIdle: 'idle', loopWalk: 'walk', loopRun: 'run', loopAttack: 'attack', loopJumpAtackLegsHead: 'jump', loopEating: 'eat', loopLookRound: 'look', loopFightIdle: 'roar' }, 1024],
  pteranodon: ['ptera_k', { loopFlying: 'idle', loopSoaring: 'walk', AttackBeak01fromairfromFlying: 'attack', 'loopHit01Front(inair)': 'hit', DeathWithTheFall: 'death', AttackClaw01fromairfromFlying: 'roar' }, 1024],
  dimorphodon: ['dimor_k', { loopFlying: 'idle', loopSoaring: 'walk', 'Attack(beak)CaptureFromTheAir': 'attack', 'loopHitBack(inair)': 'hit', 'Death(Air)': 'death', 'Attack(clawtail)CaptureFromTheAir': 'roar' }, 512],
  carnotaurus: ['trex_k', { loopIdle: 'idle', loopWalk: 'walk', loopRuning: 'run', loopAttackJaw: 'attack', loopRoarning: 'roar', loopHitFront: 'hit', loopEating: 'eat', loopJumping: 'jump', loopLookingUp: 'look' }, 1024],
  ankylosaurus: ['ankylo', { idle: 'idle', ankylosaurus_walk: 'walk', ankylosaurus_run: 'run', ankylosaurus_roar: 'roar', ankylosaurus_tail: 'attack' }, 1024],
  triceratops: ['tricera_a', null, 1024],
  brachiosaurus: ['brachio', null, 1024],
  dilophosaurus: ['dilopho', null, 1024],
  plesiosaurus: ['plesio_a', null, 1024],
  quetzalcoatlus: ['quetz', null, 1024, [['Armature', 'translation'], ['Lamp', 'translation'], ['Lamp.001', 'translation']]],
  stegosaurus: ['stego_c', null, 1024, [['Bip001_01_8', 'rotation'], ['Bip001_01_8', 'translationXZ']]],
  spinosaurus: ['spino_d', null, 1024],
  baryonyx: ['austro', null, 1024],
  parasaurolophus: ['para', null, 1024],
};
const only = process.argv[2] ? process.argv[2].split(',') : Object.keys(JOBS);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
for (const id of only) {
  const [src, clips, size, drop] = JOBS[id];
  const doc = await io.read(R + 'models/ov/' + src + '.glb');
  const root = doc.getRoot();
  // animaciones: renombrar / descartar
  for (const a of root.listAnimations()) {
    const full = a.getName();
    let short = null;
    if (!clips) short = 'idle';
    else for (const k of Object.keys(clips)) { const m = full.split('|'); const core = m.length > 1 ? m[1] : full; if (core === k || core.startsWith('Velociraptor 1+motions_' + k + '_') && core === 'Velociraptor 1+motions_' + k + '_Object_9' || core.replace(/_RefId\(0\)_RefId\(0\)_Object_\d+$/, '').replace(/_Object_\d+$/, '') === k || core.replace(/^Velociraptor 1\+motions_/, '').replace(/_Object_\d+$/, '') === k) { short = clips[k]; break; } }
    if (!short || root.listAnimations().some(b => b !== a && b.getName() === short)) { a.listChannels().forEach(c => c.dispose()); a.listSamplers().forEach(s => { const i = s.getInput(), o = s.getOutput(); s.dispose(); i && i.listParents().length <= 1 && i.dispose(); o && o.listParents().length <= 1 && o.dispose(); }); a.dispose(); continue; }
    a.setName(short);
  }
  // en el sitio: sin giros ni desplazamientos de la raíz (el juego mueve al dinosaurio)
  if (drop) for (const a of root.listAnimations()) for (const ch of a.listChannels()) {
    const n = ch.getTargetNode();
    if (n && drop.some(([nm, pth]) => n.getName() === nm && ch.getTargetPath() === pth)) { const sm = ch.getSampler(); ch.dispose(); sm.dispose(); continue; }
    if (n && ch.getTargetPath() === 'translation' && drop.some(([nm, pth]) => n.getName() === nm && pth === 'translationXZ')) {
      const acc = ch.getSampler().getOutput(), o = acc.getArray().slice();
      for (let i = 3; i < o.length; i += 3) { o[i] = o[0]; o[i + 2] = o[2]; }
      acc.setArray(o);
    }
  }
  // materiales: sin extensiones raras ni texturas que three r128 no usa
  for (const m of root.listMaterials()) {
    for (const e of m.listExtensions()) m.setExtension(e.extensionName, null);
    m.setOcclusionTexture(null); m.setMetallicRoughnessTexture(null);
    m.setEmissiveTexture(null); m.setEmissiveFactor([0, 0, 0]);
    if (m.getAlphaMode() === 'BLEND') m.setAlphaMode('OPAQUE');
    m.setMetallicFactor(0); m.setRoughnessFactor(0.8);
  }
  for (const me of root.listMeshes()) for (const pr of me.listPrimitives()) { const t = pr.getAttribute('TANGENT'); if (t) { pr.setAttribute('TANGENT', null); } }
  for (const e of root.listExtensionsUsed()) { if (!/texture_transform/.test(e.extensionName)) e.dispose(); }
  await doc.transform(weld(), resample({ tolerance: 0.0005 }), prune(), dedup(),
    textureCompress({ encoder: sharp, targetFormat: 'jpeg', resize: [size, size], quality: 82 }));
  await io.write(R + 'models/hd/' + id + '.glb', doc);
  console.log(id, root.listAnimations().map(a => a.getName()).join(','), Math.round((await import('fs')).statSync(R + 'models/hd/' + id + '.glb').size / 1024) + 'KB');
}

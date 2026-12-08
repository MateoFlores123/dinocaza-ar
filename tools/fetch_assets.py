"""Descarga y optimiza recursos 3D libres según assets-request.json.
- Objaverse (dinosaurios, licencias CC): GLB → texturas 1024, sin extensiones raras.
- Poly Haven (CC0): texturas 1k (color, normal, rugosidad) y modelos simplificados.
Deja un informe en assets/report.json."""
import json, os, subprocess, struct, urllib.request, shutil, sys

REQ = json.load(open('assets-request.json'))
os.makedirs('assets/tex', exist_ok=True); os.makedirs('assets/ph', exist_ok=True); os.makedirs('models/ov', exist_ok=True)
UA = {'User-Agent': 'DinoCazaAR/1.0 (github actions)'}
report = json.load(open('assets/report.json')) if os.path.exists('assets/report.json') else {'objaverse': {}, 'models': {}, 'textures': {}}
FORCE = os.environ.get('FORCE') == '1'

def get(url, path):
    req = urllib.request.Request(url, headers=UA)
    with urllib.request.urlopen(req, timeout=120) as r, open(path, 'wb') as f: shutil.copyfileobj(r, f)

def gt(*args):
    cmd = ['npx', '--yes', '@gltf-transform/cli@4.1.1'] + list(args)
    r = subprocess.run(cmd, capture_output=True, text=True)
    if r.returncode != 0: print('ERR', ' '.join(args[:2]), r.stderr[-800:]); return False
    return True

def glb_info(path):
    b = open(path, 'rb').read(); l = struct.unpack('<I', b[12:16])[0]; j = json.loads(b[20:20 + l])
    anims = []
    for a in j.get('animations', []):
        dur = 0
        for s in a.get('samplers', []):
            acc = j['accessors'][s['input']]; dur = max(dur, (acc.get('max') or [0])[0])
        anims.append([a.get('name'), round(dur, 2)])
    tris = 0
    for m in j.get('meshes', []):
        for p in m['primitives']:
            if 'indices' in p: tris += j['accessors'][p['indices']]['count'] // 3
            else: tris += j['accessors'][p['attributes']['POSITION']]['count'] // 3
    return {'kb': os.path.getsize(path) // 1024, 'anims': anims, 'tris': tris, 'skins': len(j.get('skins', [])),
            'ext': j.get('extensionsUsed', []), 'images': len(j.get('images', []))}

def optimize(src, dst, ratio=None, size=1024):
    tmp = dst + '.tmp.glb'; shutil.copy(src, tmp)
    gt('metalrough', tmp, tmp)
    gt('resize', tmp, tmp, '--width', str(size), '--height', str(size))
    gt('weld', tmp, tmp)
    if ratio and ratio < 1: gt('simplify', tmp, tmp, '--ratio', str(ratio), '--error', '0.01')
    gt('dedup', tmp, tmp); gt('prune', tmp, tmp)
    os.replace(tmp, dst)

# ---------- Objaverse ----------
try:
    import objaverse
    ov = REQ.get('objaverse', {})
    ov = {k: v for k, v in ov.items() if FORCE or (k not in report['objaverse'] and not os.path.exists(f'models/ov/{k}.glb'))}
    paths = objaverse.load_objects(uids=[v['uid'] for v in ov.values()], download_processes=4) if ov else {}
    for k, v in ov.items():
        p = paths.get(v['uid'])
        if not p: print('no', k); continue
        dst = f'models/ov/{k}.glb'
        faces = v.get('faces') or 0
        optimize(p, dst, ratio=(min(1, 26000 / faces) if faces > 30000 else None))
        info = glb_info(dst); info.update({'orig_kb': os.path.getsize(p) // 1024, 'name': v['name'], 'user': v['user'], 'license': v['license'], 'uid': v['uid']})
        report['objaverse'][k] = info; print(k, info)
except Exception as e:
    print('objaverse error', e)

# ---------- Poly Haven ----------
def ph_files(i):
    req = urllib.request.Request(f'https://api.polyhaven.com/files/{i}', headers=UA)
    return json.load(urllib.request.urlopen(req, timeout=60))

for t in REQ.get('textures', []):
    if not FORCE and os.path.exists(f'assets/tex/{t}_diff.jpg'): continue
    try:
        f = ph_files(t); out = {}
        for key, name in [('Diffuse', 'diff'), ('nor_gl', 'nor'), ('Rough', 'rough')]:
            if key in f and '1k' in f[key]:
                fmt = 'jpg' if 'jpg' in f[key]['1k'] else list(f[key]['1k'].keys())[0]
                dst = f'assets/tex/{t}_{name}.jpg'
                get(f[key]['1k'][fmt]['url'], dst); out[name] = os.path.getsize(dst) // 1024
        report['textures'][t] = out; print('tex', t, out)
    except Exception as e: print('tex error', t, e)

for m, ratio in REQ.get('models', {}).items():
    if not FORCE and os.path.exists(f'assets/ph/{m}.glb'): continue
    try:
        f = ph_files(m); g = f['gltf']['1k']['gltf']
        d = f'/tmp/ph_{m}'; os.makedirs(d, exist_ok=True)
        get(g['url'], f'{d}/{m}.gltf')
        for rel, inc in g.get('include', {}).items():
            os.makedirs(os.path.dirname(f'{d}/{rel}') or d, exist_ok=True); get(inc['url'], f'{d}/{rel}')
        packed = f'{d}/packed.glb'
        gt('copy', f'{d}/{m}.gltf', packed)
        optimize(packed, f'assets/ph/{m}.glb', ratio=ratio, size=1024)
        report['models'][m] = glb_info(f'assets/ph/{m}.glb'); print('model', m, report['models'][m])
    except Exception as e: print('model error', m, e)

# Texturas (atlas de hojas/corteza) de modelos pesados: se usan con geometría propia
os.makedirs('assets/atlas', exist_ok=True)
report.setdefault('atlas', {})
for m in REQ.get('model_textures', []):
    if not FORCE and m in report['atlas']: continue
    try:
        f = ph_files(m); g = f['gltf']['1k']['gltf']; out = []
        for rel, inc in g.get('include', {}).items():
            if not rel.startswith('textures/'): continue
            name = os.path.basename(rel)
            dst = f'assets/atlas/{name}'
            get(inc['url'], dst); out.append([name, os.path.getsize(dst) // 1024])
        report['atlas'][m] = out; print('atlas', m, out)
    except Exception as e: print('atlas error', m, e)

# Fondos de 360° (HDRI ya tonemapeado a JPG, 2048x1024) para el modo 3D sin cámara y el cielo
os.makedirs('assets/hdri', exist_ok=True)
report.setdefault('hdri', {})
for h in REQ.get('hdris', []):
    if not FORCE and os.path.exists(f'assets/hdri/{h}.jpg'): continue
    try:
        f = ph_files(h); print('hdri keys', h, list(f.keys()))
        t = f.get('tonemapped')
        url = t['url'] if t and 'url' in t else None
        if not url: print('sin tonemapped', h, json.dumps(f.get('tonemapped'))[:300]); continue
        tmp = f'/tmp/{h}.jpg'; get(url, tmp)
        from PIL import Image
        Image.MAX_IMAGE_PIXELS = None
        im = Image.open(tmp).convert('RGB').resize((2048, 1024), Image.LANCZOS)
        im.save(f'assets/hdri/{h}.jpg', quality=84, optimize=True, progressive=True)
        report['hdri'][h] = os.path.getsize(f'assets/hdri/{h}.jpg') // 1024; print('hdri', h, report['hdri'][h])
    except Exception as e: print('hdri error', h, e)

json.dump(report, open('assets/report.json', 'w'), indent=1, ensure_ascii=False)

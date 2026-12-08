"""Genera los atlas con transparencia para la vegetación realista.
Entrada: texturas de Poly Haven (CC0) en assets/atlas/*.jpg (descargadas por fetch_assets.py).
Salida: assets/atlas/leaves.png (racimo de hojas), fir.png (rama de abeto), grass.png (4 matas de pasto).
Uso: python3 tools/make_atlas.py"""
import math, random
from PIL import Image, ImageDraw, ImageFilter, ImageEnhance, ImageChops
import numpy as np

A = 'assets/atlas/'
random.seed(7)

def alpha_from_black(im, lo=14, hi=48):
    a = np.asarray(im.convert('RGB')).astype(np.float32)
    m = a.max(axis=2)
    al = np.clip((m - lo) / (hi - lo), 0, 1)
    # colores sin el oscurecimiento del borde
    rgb = np.clip(a / np.maximum(al[..., None], 0.35), 0, 255)
    out = np.dstack([rgb, al * 255]).astype(np.uint8)
    return Image.fromarray(out, 'RGBA')

def bleed(img):
    """Extiende el color a la zona transparente (evita halos negros con mipmaps)."""
    a = img.getchannel('A')
    rgb = img.convert('RGB')
    base = rgb.copy()
    for r in (2, 4, 8, 16, 32):
        blur = rgb.filter(ImageFilter.GaussianBlur(r))
        mask = a.filter(ImageFilter.GaussianBlur(r)).point(lambda v: 255 if v > 3 else 0)
        base = Image.composite(base, blur, a.point(lambda v: 255 if v > 8 else 0))
    out = base.copy(); out.putalpha(a)
    return out

# ---------------- Pasto: 4 matas en una tira 1024x256 ----------------
g = alpha_from_black(Image.open(A + 'grass_medium_01_diff_1k.jpg'))
boxes = [(200, 765, 505, 898), (595, 770, 845, 878), (250, 915, 515, 1012), (585, 880, 805, 1012)]
strip = Image.new('RGBA', (1024, 128), (0, 0, 0, 0))
for i, b in enumerate(boxes):
    c = g.crop(b)
    w, h = c.size; k = min(250 / w, 126 / h)
    c = c.resize((int(w * k), int(h * k)), Image.LANCZOS)
    strip.alpha_composite(c, (i * 256 + (256 - c.width) // 2, 128 - c.height))
bleed(strip).save(A + 'grass.png', optimize=True)

# ---------------- Hojas: racimo denso sobre ramitas ----------------
L = alpha_from_black(Image.open(A + 'island_tree_02_leaves_diff_1k.jpg'), 10, 40)
la = np.asarray(L)[..., 3]
leaves = []
cols = [(0, 0, 210, 520), (170, 0, 360, 410), (360, 0, 500, 380), (510, 0, 680, 380), (700, 0, 860, 420),
        (0, 620, 200, 1024), (210, 580, 380, 1024), (420, 600, 590, 1024)]
for b in cols:
    c = L.crop(b); bb = c.getchannel('A').point(lambda v: 255 if v > 40 else 0).getbbox()
    if bb: leaves.append(c.crop(bb))
S = 1024
cl = Image.new('RGBA', (S, S), (0, 0, 0, 0))
d = ImageDraw.Draw(cl)
for k in range(7):  # ramitas visibles entre las hojas
    ang = math.pi / 2 + random.uniform(-1.2, 1.2)
    d.line([(S / 2, S - 30), (S / 2 + math.cos(ang) * S * 0.2, S - 30 - math.sin(ang) * S * 0.3)], fill=(88, 66, 46, 255), width=6)
for i in range(230):
    t = i / 230  # primero las de adentro (más oscuras), al final las de borde (más claras)
    r = math.sqrt(random.random()) * (0.25 + 0.75 * t)
    th = random.uniform(0, math.tau)
    px, py = S / 2 + math.cos(th) * r * S * 0.42, S * 0.47 + math.sin(th) * r * S * 0.4
    lf = random.choice(leaves)
    sc = random.uniform(0.26, 0.4)
    lf = lf.resize((max(4, int(lf.width * sc)), max(4, int(lf.height * sc))), Image.LANCZOS)
    br = 0.55 + 0.6 * t * random.uniform(0.8, 1.1)
    lf = Image.merge('RGBA', [ch.point(lambda v, br=br: min(255, int(v * br))) for ch in lf.split()[:3]] + [lf.split()[3]])
    rot = math.degrees(-th) - 90 + random.uniform(-40, 40)
    lf = lf.rotate(rot, expand=True, resample=Image.BICUBIC)
    cl.alpha_composite(lf, (int(px - lf.width / 2), int(py - lf.height / 2)))
cl = cl.resize((512, 512), Image.LANCZOS)
bleed(cl).save(A + 'leaves.png', optimize=True)

# ---------------- Abeto: rama con agujas (vista desde arriba) ----------------
S = 1024
fr = Image.new('RGBA', (S, S), (0, 0, 0, 0))
d = ImageDraw.Draw(fr)
def needles(x, y, ang, ln, w, depth):
    steps = int(ln / 5)
    for i in range(steps):
        t = i / steps
        px, py = x + math.cos(ang) * ln * t, y - math.sin(ang) * ln * t
        nl = (26 + 18 * (1 - t)) * (1.0 if depth == 2 else 0.8)
        for s in (-1, 1):
            a2 = ang + s * random.uniform(0.6, 1.1)
            col = random.choice([(34, 66, 34), (44, 82, 40), (52, 96, 46), (30, 58, 32), (62, 104, 52)])
            d.line([(px, py), (px + math.cos(a2) * nl, py - math.sin(a2) * nl)], fill=col + (255,), width=3)
    d.line([(x, y), (x + math.cos(ang) * ln, y - math.sin(ang) * ln)], fill=(84, 62, 40, 255), width=max(2, int(w)))
    if depth > 0:
        n = 5 if depth == 2 else 3
        for k in range(n):
            t = 0.12 + k / n * 0.8
            for s in (-1, 1):
                needles(x + math.cos(ang) * ln * t, y - math.sin(ang) * ln * t, ang + s * random.uniform(0.55, 0.8), ln * (0.42 - 0.25 * t), w * 0.6, depth - 1)
needles(S / 2, S - 20, math.pi / 2, S * 0.9, 8, 2)
fr = fr.resize((512, 512), Image.LANCZOS)
bleed(fr).save(A + 'fir.png', optimize=True)
print('ok', [len(leaves)])

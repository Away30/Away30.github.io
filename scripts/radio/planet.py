"""一首歌 → 一颗星球。用法：python3 scripts/radio/planet.py [编号…]，不写编号就全部重做。需要 numpy、pillow。

读 scripts/radio/planets.json 里的配方，把星球表面摊成 6 块贴面，格式和 scripts/voyage/live/pack.py 一样，由 js/globe.js 实时贴回球上。
写出 img/radio/<编号>-c-s.webp（底色）、-g-s.webp（起伏和灯光）、-h.webp（有星环才有），并更新 img/radio/planets.json（网页用的参数）。
静态图 <编号>.webp 和 <编号>-s.webp 由同目录的 poster.mjs 用网页自己的画法截出来。
"""
import sys, os, json, fcntl, tempfile
import numpy as np
from PIL import Image
HERE = os.path.dirname(os.path.abspath(__file__)); OUT = os.path.join(HERE, '../../img/radio'); N = 512; NEAR = False  # near.py 走近看时设成 True：坑沿和风眼正中画得更细

# ---- 噪声：都在三维空间里取样，所以两极和接缝没有拉伸
def hsh(ix, iy, iz, s):
    h = (ix.astype(np.int64) * 374761393 + iy.astype(np.int64) * 668265263 + iz.astype(np.int64) * 2147483647 + s * 1274126177) & 0xffffffff
    h = ((h ^ (h >> 13)) * 1274126177) & 0xffffffff
    return ((h ^ (h >> 16)) & 0xffffff) / 16777215.
def vn(p, s):
    i = np.floor(p); f = p - i; u = f * f * f * (f * (f * 6 - 15) + 10); i = i.astype(np.int64); r = 0
    for a in (0, 1):
        for b in (0, 1):
            for c in (0, 1):
                r = r + (u[..., 0] if a else 1 - u[..., 0]) * (u[..., 1] if b else 1 - u[..., 1]) * (u[..., 2] if c else 1 - u[..., 2]) * hsh(i[..., 0] + a, i[..., 1] + b, i[..., 2] + c, s)
    return r
def fbm(p, s, o=6):
    r = 0; a = 1; t = 0
    for k in range(o): r = r + a * vn(p * 2.03 ** k + k * 17.3, s + k); t += a; a *= .5
    return r / t
def ridge(p, s, o=5):
    r = 0; a = 1; t = 0
    for k in range(o): r = r + a * (1 - np.abs(2 * vn(p * 2.05 ** k + k * 9.1, s + k) - 1)) ** 2; t += a; a *= .5
    return r / t
def craters(p, s, scale):
    q = p * scale; i = np.floor(q).astype(np.int64); best = np.zeros(p.shape[:-1])
    for a in (-1, 0, 1):
        for b in (-1, 0, 1):
            for c in (-1, 0, 1):
                j = i + np.array([a, b, c]); o = np.stack([hsh(j[..., 0], j[..., 1], j[..., 2], s + t) for t in range(3)], -1)
                rad = .12 + .36 * hsh(j[..., 0], j[..., 1], j[..., 2], s + 7) ** 2; d = np.linalg.norm(q - (j + o), axis=-1) / rad
                best += (np.where(d < 1, -.75 * (1 - d ** 2) + .12, .12 * sm(1.14, 1, d) if NEAR else 0) + .38 * np.exp(-((d - 1.02) / .15) ** 2)) * rad * 1.6
    return best
def rgb(c): return [int(c[1 + 2 * k:3 + 2 * k], 16) / 255 for k in range(3)]
def ramp(t, stops): xs = [a for a, _ in stops]; cs = [rgb(c) for _, c in stops]; return np.stack([np.interp(np.clip(t, 0, 1), xs, [c[k] for c in cs]) for k in range(3)], -1)
def sm(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
def mix(a, b, t): return a * (1 - t[..., None]) + b * t[..., None]

# ---- 6 个方向各一块：每个像素朝哪。块里的坐标和方向的关系同 bake.osl
def faces(n):
    s = n / (n - 4); w = ((np.arange(n) + .5) / n * 2 - 1) * s; w = np.sign(w) * (1.2732395 - np.sqrt(np.maximum(1.2732395 ** 2 - 4 * .2732395 * np.abs(w), 0))) / (2 * .2732395)
    A, B = np.meshgrid(w, w); o = np.ones_like(A); d = np.stack([np.stack(v, -1) for v in ((o, A, B), (-o, A, B), (A, o, B), (A, -o, B), (A, B, o), (A, B, -o))]); return d / np.linalg.norm(d, axis=-1, keepdims=True)

def surface(c, d):
    """返回 底色（显示值）、地形高度、画法线用的高度、发光强度、发光在 LUT 里的位置"""
    Q = np.stack([d[..., 0], d[..., 2], d[..., 1]], -1); s = c['seed']; k = c['kind']; zero = np.zeros(d.shape[:-1]); geo = 0.; emi = zero; hue = zero
    warp = np.stack([fbm(Q * 1.6 + a, s + 50 + a * 3, 4) for a in range(3)], -1) - .5
    if k == 'gas':
        lat = Q[..., 1] + .16 * (fbm(Q * np.array([1.2, 4, 1.2]), s, 5) - .5) + .10 * warp[..., 0]
        t = .62 * (.5 + .5 * np.sin(lat * c.get('bands', 11) + 3 * fbm(Q * np.array([.6, 7, .6]), s + 3, 4))) + .38 * fbm(Q * np.array([2.2, 11, 2.2]) + warp * 2.2, s + 9, 6)
        for la, lo, r in c.get('storm', []):
            x = np.arctan2(d[..., 0], -d[..., 1]) - lo; x = (x + np.pi) % (2 * np.pi) - np.pi; y = np.arcsin(np.clip(d[..., 2], -1, 1)) - la; e = np.hypot(x / 1.7, y) / r; an = np.arctan2(y, x / 1.7); w = np.exp(-e ** 3); calm = sm(.02, .34, e) if NEAR else 1
            t = t * (1 - w) + w * (.80 - .22 * np.exp(-((e - .72) / .16) ** 2) + .30 * (fbm(np.stack([e * 3.2, np.cos(an + e * 2.4) * 1.2, np.sin(an + e * 2.4) * 1.2], -1), s + 60, 4) - .5) * calm)
        col = ramp(t, c['pal']); h = t * .02
    elif k == 'ocean':
        sea = c.get('sea', .53); e = fbm(Q * 1.7 + warp * 1.3, s, 7); land = sm(sea, sea + .02, e); col = mix(ramp(sm(.3, sea, e), c['water']), ramp(e, c['pal']), land); h = np.where(land > 0, (e - sea) * .42, 0); geo = .18
        if c.get('city'): # 岸边和内陆的灯
            shore = sm(sea - .004, sea + .012, e) * (1 - sm(sea + .03, sea + .10, e)); g = sm(.44, .62, vn(Q * 62, s + 120) * vn(Q * 31, s + 121)); emi = g * np.maximum(shore, .35 * land * sm(.5, .6, fbm(Q * 3.1, s + 122, 4))) * 1.5; hue = zero + .5
    elif k == 'ice':
        e = ridge(Q * 2.0 + warp * 1.6, s, 5); cr = sm(.62, .86, e); col = mix(ramp(fbm(Q * 2.6 + warp, s + 4, 6), c['pal']), ramp(cr, c['crack']), cr); h = -cr * .06 + fbm(Q * 6, s + 8, 4) * .05; geo = .2; emi = cr * c.get('glow', .35) * .25; hue = cr
    elif k == 'lava':
        e = ridge(Q * 1.9 + warp * 1.9, s, 5); cr = sm(.66, .9, e); col = ramp(fbm(Q * 3 + warp, s + 4, 6), c['pal']); emi = cr ** 1.2 * c.get('glow', 1.3) * 1.5 + .10 * sm(.45, .72, e); hue = np.maximum(cr, .12); h = -cr * .05 + fbm(Q * 5, s + 8, 5) * .10; geo = .16
    elif k == 'rock':
        e = fbm(Q * 2.0 + warp * 1.1, s, 7); p = craters(Q, s, 2.3) + .6 * craters(Q, s + 21, 5.1) + .35 * craters(Q, s + 33, 10.7); col = ramp(e + p * .25, c['pal']); h = p * .13 + e * .08; geo = .2
        if c.get('city'): g = sm(.42, .60, vn(Q * 62, s + 120) * vn(Q * 31, s + 121)); web = sm(.70, .92, ridge(Q * 4.2 + warp, s + 130, 3)); emi = (g * np.maximum(sm(.48, .60, fbm(Q * 3.1, s + 122, 4)), .8 * web) + .05 * web) * 1.9; hue = zero + .5
    elif k == 'dune':
        w = Q + warp * .5; r = .5 + .5 * np.sin(w[..., 1] * 30 + 6 * fbm(Q * 2.3, s, 4)); e = fbm(Q * 1.5 + warp, s + 2, 6); col = ramp(.55 * e + .45 * r * sm(.4, .6, e) + .1, c['pal']); h = r * .012 * sm(.4, .6, e) + e * .12; geo = .1
    if c.get('cloud'):
        cl = sm(c['ccov'], c['ccov'] + .17, fbm(Q * np.array([1.9, 2.6, 1.9]) + warp * 1.9, s + 90, 7)) * .86; col = mix(col, np.zeros_like(col) + np.array(c['cloud']), cl); h = h * (1 - cl) + cl * .006; emi = emi * (1 - cl)
    return col, (h - h.mean()) * geo, h * c.get('bump', 1.), emi, hue

def normals(d, h):
    """高度 → 每块两个方向上的法线偏移"""
    p = d * (1 + h)[..., None]; n = np.cross(np.gradient(p, axis=2), np.gradient(p, axis=1)); n /= np.linalg.norm(n, axis=-1, keepdims=True); n[(n * d).sum(-1) < 0] *= -1; o = n - d; ax = [(1, 2), (1, 2), (0, 2), (0, 2), (0, 1), (0, 1)]
    return np.stack([o[f][..., ax[f][0]] for f in range(6)]), np.stack([o[f][..., ax[f][1]] for f in range(6)])

u8 = lambda a: (np.clip(a, 0, 1) * 255 + .5).astype('uint8')
gut = lambda q: np.pad(q, [(q.shape[0] // 64,) * 2] * 2 + [(0, 0)] * (q.ndim - 2), mode='edge')
grid = lambda a: np.concatenate([np.concatenate([gut(q) for q in a[:3]], 1), np.concatenate([gut(q) for q in a[3:]], 1)])
line = lambda a: np.concatenate([gut(q) for q in a], 1)
half = lambda a: (a[:, ::2, ::2] + a[:, 1::2, ::2] + a[:, ::2, 1::2] + a[:, 1::2, 1::2]) / 4

def hoop(c, path):
    """星环：俯视图，圆心在正中。返回内外半径和不透明度（给落在星球上的影子用）"""
    g = c['ring']; a, b = g.get('r', [1.38, 2.05]); s = c['seed']; n = 1100; y, x = np.mgrid[0:n, 0:n]; x = ((x + .5) / n * 2 - 1) * b * 1.01; y = ((y + .5) / n * 2 - 1) * b * 1.01
    def at(t): z = np.zeros_like(t); den = sm(0, .04, t) * sm(1, .93, t) * (.30 + .70 * fbm(np.stack([z + 3.1, t * 26, z], -1), s + 140, 4)) * (.72 + .28 * vn(np.stack([z + 7.7, t * 90, z], -1), s + 141)) * (1 - .85 * np.exp(-((t - .62) / .022) ** 2)); return np.where((t > 0) & (t < 1), den, 0) * g.get('d', .85)
    t = (np.hypot(x, y) - a) / (b - a); an = np.arctan2(y, x); den = at(t) * (.86 + .28 * fbm(np.stack([np.cos(an) * 5, np.sin(an) * 5, t * 14], -1), s + 160, 4)); col = ramp(fbm(np.stack([t * 0 + 2.2, t * 18, t * 0], -1), s + 150, 3), g['pal'])
    Image.fromarray(np.dstack([u8(col), u8(den)]), 'RGBA').save(path, quality=72, alpha_quality=80, method=6); r = np.linspace(0, 1, 48)
    return [a, b] + [round(float(v), 2) for v in at(r)]

def recipe(c):
    """给显卡用的那份配方：js/planet.js 照着它现场长出更细的贴面。m、g、h：地形的平均高度、压低的倍数、最低最高"""
    global NEAR
    was, NEAR = NEAR, True; d = faces(192); flat = {**c, 'cloud': None}; flat.pop('cloud'); _, geo, hn, _, _ = surface(flat, d); NEAR = was
    g = {'gas': 0, 'ocean': .18, 'ice': .2, 'lava': .16, 'rock': .2, 'dune': .1}[c['kind']]; h = hn / c.get('bump', 1.)
    return {**{k: v for k, v in c.items() if k not in ('id', 'ring', 'light', 'sun', 'tilt')}, 'm': round(float(h.mean()), 5), 'g': g, 'h': [round(min(float(geo.min()), -1e-3) - 5e-4, 4), round(max(float(geo.max()), 1e-3) + 5e-4, 4)]}

def bake(c):
    d = faces(N); col, geo, hn, emi, hue = surface(c, d); na, nb = normals(d, hn); lo, hi = min(float(geo.min()), -1e-3), max(float(geo.max()), 1e-3); f = os.path.join(OUT, c['id'])
    Image.fromarray(grid(u8(col))).save(f + '-c-s.webp', quality=80, method=6)
    g = np.concatenate([grid(u8(na * 127 / 255 + 128 / 255)), grid(u8(np.sqrt(np.clip(emi / 3, 0, 1)))), line(u8(half(nb) * 127 / 255 + 128 / 255)), line(u8((half(geo) - lo) / (hi - lo))), line(u8(half(hue)))]); Image.fromarray(g).save(f + '-g-s.webp', quality=66, method=6)
    at = [0, .22, .42, .55, .70, .85, 1]; stops = c.get('crack'); glow = [[round(float(v), 3) for v in ramp(np.array(t), stops) ** 2] for t in at] if stops else [c.get('city') and [round(v ** 2, 3) for v in c['city']] or [1, .8, .6]] * 7
    L = c.get('light', [-.62, .52, .58]); rg = c.get('ring'); atm = c['atm']; ai = c.get('ai', 1.); q = {'h': [round(lo, 4), round(hi, 4)], 'glow': glow, 'sun': [L[0], -L[2], L[1]], 'rim': [round(v * .62 * min(ai, 1.1), 3) for v in atm]}
    q['w'] = round(10 / (min(.40, .485 / rg.get('r', [1.38, 2.05])[1]) if rg else .40), 2); q['ax'] = [round(float(np.arcsin(rg['inc'] if 'inc' in rg else .28)), 3), -rg.get('rot', -.32)] if rg else [.25, round(-c.get('tilt', .35), 3)]
    sun = c.get('sun', [1.18, 1.08, .96]); q['col'] = [round((v / max(sun)) ** 2, 3) for v in sun]
    if c.get('city'): q['night'] = .94
    q['r'] = recipe(c)
    if rg: q['ra'] = hoop(c, f + '-h.webp')
    p = os.path.join(OUT, 'planets.json')
    with open(os.path.join(tempfile.gettempdir(), "radio-planets.lock"), "w") as k: # 几个进程一起跑时排队写
        fcntl.flock(k, fcntl.LOCK_EX); J = json.load(open(p)) if os.path.exists(p) else {}; J[c['id']] = q; order = [x['id'] for x in SPEC]; J = {i: J[i] for i in order if i in J}
        open(p, 'w').write('{\n' + ',\n'.join(json.dumps(i) + ':' + json.dumps(J[i], separators=(',', ':')) for i in J) + '\n}\n')
    print(c['id'], '高度', q['h'], '共', sum(os.path.getsize(f + x) for x in ('-c-s.webp', '-g-s.webp', '-h.webp') if os.path.exists(f + x)) // 1024, 'KB', flush=True)

def only_recipes():
    p = os.path.join(OUT, 'planets.json'); J = json.load(open(p))
    for c in SPEC:
        if c['id'] in J: J[c['id']]['r'] = recipe(c)
    open(p, 'w').write('{\n' + ',\n'.join(json.dumps(i) + ':' + json.dumps(J[i], separators=(',', ':')) for i in J) + '\n}\n')

if __name__ == '__main__':
    SPEC = json.load(open(os.path.join(HERE, 'planets.json'))); os.makedirs(OUT, exist_ok=True)
    if sys.argv[1:] == ['--recipe']: only_recipes(); sys.exit()  # 只更新配方，不重做贴面
    for c in SPEC:
        if len(sys.argv) < 2 or c['id'] in sys.argv[1:]: bake(c)

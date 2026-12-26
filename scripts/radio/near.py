"""星球近景：从低轨道往下看，铺在日报头版上。python3 scripts/radio/near.py [编号…]，不写编号就全部重做。
和 planet.py 用同一个公式、同一份配方，所以和整颗星球是同一个地方，只是走近了。写出 img/radio/<编号>-near.webp。
镜头默认就能看；想换个地方，在 planets.json 那颗里加 near：lat、lon 是看哪儿（弧度），far 是离球心几个半径，fov、pitch、roll 是视角、抬头、歪头（度）。有星环的星球用 far 2.3、fov 50、pitch 20、roll 16、lat .14，环会横过画面。上面三分之一和右边要留黑，报头和正文压在那儿。"""
import sys, os, json
import numpy as np
from PIL import Image
sys.dont_write_bytecode = True; import planet as P
P.NEAR = True; fb = P.fbm; P.fbm = lambda p, s, o=6: fb(p, s, o + 2 if o > 5 else o)  # 走近了多看两层细节
sm = P.sm; unit = lambda v: v / np.linalg.norm(v, axis=-1, keepdims=True); lin = lambda c: np.clip(c, 0, 1) ** 2.2

def soft(h):  # 坑沿是突变的，抹一个像素，免得出锯齿
    e = np.pad(h, 1, mode='edge'); return (e[1:-1, 1:-1] * 2 + e[:-2, 1:-1] + e[2:, 1:-1] + e[1:-1, :-2] + e[1:-1, 2:]) / 6

def near(c, W, H, k=1.):
    v = {'lat': .05, 'lon': 0., 'far': 1.66, 'fov': 47, 'pitch': 35, 'roll': 20, 'sun': [-.86, .22, .30], **c.get('near', {})}; W = int(W * k); H = int(H * k)
    u = np.array([np.cos(v['lat']) * np.sin(v['lon']), -np.cos(v['lat']) * np.cos(v['lon']), np.sin(v['lat'])]); O = u * v['far']; east = unit(np.cross([0, 0, 1.], u)); north = np.cross(u, east)
    a = np.radians(v['pitch']); f = -u * np.cos(a) + north * np.sin(a); up = u * np.sin(a) + north * np.cos(a); r = np.cross(f, up); t = np.radians(v['roll']); r, up = r * np.cos(t) + up * np.sin(t), up * np.cos(t) - r * np.sin(t)
    y, x = np.mgrid[0:H, 0:W]; s = np.tan(np.radians(v['fov'] / 2)) / (H / 2); d = unit(f + r * ((x + .5 - W / 2) * s)[..., None] - up * ((y + .5 - H / 2) * s)[..., None])
    b = d @ O; q = b * b - (O @ O - 1); hit = q > 0; T = np.where(hit, -b - np.sqrt(np.maximum(q, 0)), -b); p = O + d * T[..., None]; n = unit(p); L = unit(east * v['sun'][0] + north * v['sun'][1] + u * v['sun'][2])
    col, geo, h, emi, hue = P.surface(c, n); h = soft(h); g = p * (1 + h * .9)[..., None]; m = np.cross(np.gradient(g, axis=1), np.gradient(g, axis=0)); m = m / np.maximum(np.linalg.norm(m, axis=-1, keepdims=True), 1e-12); m[(m * n).sum(-1) < 0] *= -1
    face = np.clip(-(d * n).sum(-1), 0, 1); w = sm(0, .22, face)[..., None]; m = unit(m * w + n * (1 - w)); day = n @ L; sun = np.array(c.get('sun', [1.18, 1.08, .96])); atm = np.array(c['atm']); ai = c.get('ai', 1.)
    lit = np.clip(m @ L, 0, 1) * sm(-.06, .16, day); out = lin(col) * (lit[..., None] * sun ** 2 * 1.75 + .010 * atm)
    if 'ring' in c: # 落在星球上的环影
        den = ringat(c); z = n[..., 2]; tt = np.where(np.abs(L[2]) > 1e-3, -z / L[2], -1); e = n + L * tt[..., None]; out *= 1 - .75 * (np.where(tt > 0, den(np.hypot(e[..., 0], e[..., 1])), 0) * sm(0, .2, day))[..., None]
    stops = c.get('crack')
    if emi.any(): glow = P.ramp(hue, stops) ** 2 if stops else np.zeros_like(col) + np.array(c.get('city', [1, .8, .6])) ** 2; out += glow * (emi * (.94 * (1 - sm(-.12, .22, day)) + .06 if c.get('city') else 1))[..., None] * .62
    haze = (1 - face) ** 3.2 * sm(-.25, .35, day) * .42 * min(ai, 1.1); out = out * (1 - haze[..., None] * .55) + lin(atm) * haze[..., None] * .95
    alt = np.linalg.norm(p, axis=-1) - 1; sky = lin(atm) * ((np.exp(-alt / .010) * .70 + np.exp(-alt / .035) * .10) * sm(-.35, .45, day) * min(ai, 1.1))[..., None] + np.array([.0022, .0026, .0052])
    edge = np.clip(q / (np.abs(np.gradient(q, axis=0)) + np.abs(np.gradient(q, axis=1)) + 1e-9) + .5, 0, 1)[..., None]; img = sky * (1 - edge) + out * edge
    if 'ring' in c:
        z = d[..., 2]; tr = -O[2] / np.where(np.abs(z) < 1e-6, 1e-6, z); e = O + d * tr[..., None]; al = np.where((tr > 0) & (~hit | (tr < T)), ringat(c)(np.hypot(e[..., 0], e[..., 1])), 0); bb = e @ L; dark = (bb < 0) & ((e ** 2).sum(-1) - bb ** 2 < 1); rc = P.ramp(P.fbm(np.stack([al * 0 + 2.2, (np.hypot(e[..., 0], e[..., 1]) - 1.4) * 26, al * 0], -1), c['seed'] + 150, 3), c['ring']['pal'])
        img = img * (1 - al[..., None] * .9) + lin(rc) * (al * np.where(dark, .05, .95))[..., None]
    img = 1 - np.exp(-img * 1.2); im = Image.fromarray(P.u8(img ** (1 / 2.2))); return im if k == 1 else im.resize((int(W / k), int(H / k)), Image.LANCZOS)

def ringat(c):
    g = c['ring']; a, b = g.get('r', [1.38, 2.05]); s = c['seed']; ts = np.linspace(0, 1, 1600); z = ts * 0
    den = sm(0, .04, ts) * sm(1, .93, ts) * (.30 + .70 * fb(np.stack([z + 3.1, ts * 26, z], -1), s + 140, 4)) * (.72 + .28 * P.vn(np.stack([z + 7.7, ts * 90, z], -1), s + 141)) * (1 - .85 * np.exp(-((ts - .62) / .022) ** 2)) * g.get('d', .85)
    return lambda r: np.interp((r - a) / (b - a), ts, den, left=0, right=0)

if __name__ == '__main__':
    k = float(os.environ.get('K', '1')); W, H = 2400, 1200
    for c in json.load(open(os.path.join(P.HERE, 'planets.json'))):
        if c['id'] in sys.argv[1:] or len(sys.argv) < 2 and not c['id'][1:].isdigit(): # y2023 这类是归档用的年份星球，日报用不到
             f = os.path.join(P.OUT, c['id'] + '-near.webp'); near(c, W, H, k).save(f, quality=80, method=6); print(c['id'], os.path.getsize(f) // 1024, 'KB', flush=True)

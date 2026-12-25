// 给电台的星球拍静态图：node scripts/radio/poster.mjs [编号…]，不写编号就全部重拍。需要 playwright 和 pillow。
// 直接用 js/voyage.js 的画法画在透明底上，所以静态图和网页里实时转的那颗完全重合。先跑 planet.py，再跑这个。
// 写出 img/radio/<编号>.webp（900 像素，日报配图、换台时先垫着）和 <编号>-s.webp（168 像素，底下那排小星球）。
import { createServer } from 'node:http';
import { existsSync, readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../..'), all = Object.keys(JSON.parse(readFileSync(join(ROOT, 'img/radio/planets.json'), 'utf8')));
const ids = process.argv.length > 2 ? process.argv.slice(2) : all, tmp = mkdtempSync(join(tmpdir(), 'poster-'));
const HOOK = `window.shoot = function (id, size) { // 在一张透明画布上反复画，等实时贴面到齐、尺寸对了再收
  W = H = size; D = 1; small = false; clock = 0; pace = 1; window.AwayVoyage.pinned = true; g = sheet(size, size).getContext('2d'); g.imageSmoothingQuality = 'high'; delete images[poster(id)]; delete images[thumb(id)];
  return new Promise(function (ok, no) { var n = 0, far = 0; (function again() { // 小图画一次之后再收
    clock = 0; spin0[id] = 0; g.clearRect(0, 0, size, size); var o = orbs[id + '-s']; if (o) { o.shown = -9; o.at = -9; } LIT[id] = { at: -9, still: -9, seen: 0 };
    solid(id, size / 2, size / 2, size, 1, 0); if (o && o.bmp && Math.abs(o.r - size / GLOBES[id].w * 10) < 2 && (!GLOBES[id].hoop || got(dirOf(id) + id + '-h.webp'))) { far += 1; } if (far > 6) { ok(g.canvas.toDataURL('image/png')); return; } if ((n += 1) > 300) { no(new Error(id + ' 没有画出来')); return; } setTimeout(again, 40);
  }()); });
};`;
const TYPE = { html: 'text/html', js: 'text/javascript', json: 'application/json', webp: 'image/webp', css: 'text/css' };
const s = createServer((q, r) => {
  const u = q.url.split('?')[0]; if (u === '/') { r.writeHead(200, { 'content-type': 'text/html' }); r.end('<!doctype html><html><body><script src="/js/voyage.js"></script></body></html>'); return; }
  const f = join(ROOT, decodeURIComponent(u)); if (!f.startsWith(ROOT) || !existsSync(f)) { r.writeHead(404); r.end(); return; }
  let b = readFileSync(f); if (u === '/js/voyage.js') { b = Buffer.from(b.toString('utf8').replace(/\n  start\(\);\n/, () => '\n  window.album0 = function (k) { orb(k, false); };\n' + HOOK + '\n')); } r.writeHead(200, { 'content-type': TYPE[u.split('.').pop()] || 'application/octet-stream' }); r.end(b);
});
await new Promise((ok) => { s.listen(0, ok); });
const browser = await chromium.launch();
await Promise.all([0, 1, 2].map(async (k) => {
  const p = await browser.newPage(); p.on('pageerror', (e) => console.log('出错', e.message)); await p.goto(`http://localhost:${s.address().port}/`);
  for (const id of ids.filter((_, i) => i % 3 === k)) {
    await p.evaluate(([list, v]) => { window.history.replaceState(null, '', '/radio/'); window.AwayVoyage.tune(list, '').then(() => window.album0(v)); }, [all, id]); await p.waitForTimeout(200);
    const url = await p.evaluate((v) => window.shoot(v, 900), id); writeFileSync(join(tmp, id + '.png'), Buffer.from(url.split(',')[1], 'base64')); console.log(id);
  }
}));
await browser.close(); s.close();
execFileSync('python3', ['-c', `
import sys, os; from PIL import Image
for i in sys.argv[3:]:
    m = Image.open(f'{sys.argv[1]}/{i}.png').convert('RGBA'); f = f'{sys.argv[2]}/{i}'; m.save(f + '.webp', quality=82, alpha_quality=85, method=6); b = m.getchannel('A').point(lambda v: 255 if v > 90 else 0).getbbox(); r = max(abs(b[0] - 450), abs(b[2] - 450), abs(b[1] - 450), abs(b[3] - 450)) * 1.06
    m.crop([round(450 - r), round(450 - r), round(450 + r), round(450 + r)]).resize((168, 168), Image.LANCZOS).save(f + '-s.webp', quality=84, alpha_quality=85, method=6); print(i, os.path.getsize(f + '.webp') // 1024, 'KB', os.path.getsize(f + '-s.webp') // 1024, 'KB')
`, tmp, join(ROOT, 'img/radio'), ...ids], { stdio: 'inherit' }); rmSync(tmp, { recursive: true });

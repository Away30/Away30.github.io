// 用网站自己的渲染代码导出静态图和低空循环录像的帧。node still.mjs <站点目录> <输出目录> <任务…>
//   任务：dock:<星>:<边长>   low:<星>:<宽>x<高>   loop:<星>:<宽>x<高>:<帧率>:<起帧>-<止帧>
import { createRequire } from 'node:module'; import { createServer } from 'node:http'; import { readFileSync, existsSync, writeFileSync, mkdirSync } from 'node:fs'; import { join } from 'node:path';
const { chromium } = createRequire(import.meta.url)('playwright'), [R, OUT, ...JOBS] = process.argv.slice(2), T = { html: 'text/html; charset=utf-8', js: 'text/javascript', css: 'text/css', json: 'application/json', webp: 'image/webp', avif: 'image/avif' }; mkdirSync(OUT, { recursive: true });
const HOOK = `
  // 导出时页面的 tick 已停。固定镜头和星球时间，只推进底片所用的帧时钟。
  window.__draw = async function (id, w, h, t, down, fly, dpr, sky) {
    var c = sheet(w, h), ids = id === 'jupiter' && down < .3 ? [id, 'ice'] : [id];
    g = c.getContext('2d'); W = w / dpr; H = h / dpr; D = dpr; small = Math.min(W, H) < 600;
    g.setTransform(D, 0, 0, D, 0, 0); clock = t; fly0 = fly; spin0[id] = t; spin0.ice = 0;
    var p = down ? place(id) : { x: W / 2, y: H / 2, s: Math.min(W, H) };
    ids.forEach(function (key) {
      // 每张图都等当前姿势的完整底片，不能把上一张（甚至另一种尺寸）混进来。
      var set = gpu.sets[key];
      if (!set) return;
      [set.a, set.b, set.c].forEach(function (v) { if (v) set.bin.push(v.film); });
      set.a = set.b = set.c = set.was = set.v = null;
    });
    function render() {
      ids.forEach(function (key) { LIT[key] = { at: t - 9, seen: t, still: -9 }; });
      solid(id, p.x, p.y, p.s, 1, 0, down);
    }
    for (var i = 0; i < 1500; i++) {
      beat += 1 / 60;
      render();
      if (ids.every(function (k) { return gpu.sets[k] && gpu.sets[k].a; })) break;
      if (i % 8 === 7) await new Promise(function (ok) { setTimeout(ok, 5); });
    }
    if (i === 1500) throw new Error(id + ' 底片未完成');
    // 第一遍还会触发天线、空间站、星环等小图下载，全部就绪后在同一帧合成。
    await Promise.all(Object.values(images));
    g.clearRect(0, 0, W, H);
    if (sky) {
      var star = STARS.find(function (q) { return q.id === id; });
      var b = backdrop(star); while (brewing.length) brewing[0].step(200);
      b.since = -9; clock = 20; clear(star, 1); clock = t;
    }
    render();
    return c;
  };
  window.__level = function (id, lv) { return gpu.load(id, lv).then(function (s) { return s && s.fail ? String(s.fail) : gpu.stars[id] ? gpu.stars[id].N : 'ok'; }); }; window.__engine = engine; window.__info = function () { info = info || window.fetch(DIR + 'globe.json').then(function (r) { return r.json(); }).then(function (j) { info.data = j; return j; }); return info; }; window.__gpu = function () { return gpu; };
`;
// 只加载渲染器。普通站点的预取、换页和动画循环会与离线镜头争用同一批底片。
const s = createServer((q, r) => {
  if (q.url === '/') {
    r.writeHead(200, { 'content-type': T.html });
    return r.end('<!DOCTYPE html><body><script src="/js/voyage.js"></script>');
  }
  const path = new URL(q.url, 'http://localhost').pathname;
  const file = join(R, path);
  if (!/^\/(js\/(voyage|planet)\.js|img\/voyage\/[\w.-]+)$/.test(path) || !existsSync(file)) {
    r.writeHead(404); return r.end();
  }
  let body = readFileSync(file);
  if (path === '/js/voyage.js') body = body.toString().replace('  start();', () => HOOK + '\n  here = 0; engine();');
  r.writeHead(200, { 'content-type': T[path.split('.').pop()] || 'application/octet-stream' });
  r.end(body);
});
await new Promise(done => s.listen(0, '127.0.0.1', done));
const b = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] }), p = await b.newPage();
p.on('pageerror', e => console.log('!', e.message));
await p.addInitScript(() => { window.VOYAGE_FORCE = true; });
await p.goto(`http://127.0.0.1:${s.address().port}/`);
await p.waitForFunction(() => window.__gpu?.(), null, { timeout: 20000 });
await p.evaluate(() => window.__info());
for (const job of JOBS) {
  const [kind, id, size, fps, range] = job.split(':'), t0 = Date.now(), lv = +(process.env.LV || 2), got = await p.evaluate(async ([id, lv]) => { const g = window.__gpu(), ids = id === 'jupiter' ? [id, 'ice'] : [id];
    g.keep(ids);
    const levels = await Promise.all(ids.map(k => window.__level(k, k === 'ice' ? Math.min(1, lv) : lv)));
    for (let i = 0; i < 400; i++) {
      if (ids.every(g.ready)) return levels;
      if (!g.ok() || ids.some(k => g.stars[k]?.fail)) break;
      await new Promise(ok => setTimeout(ok, 100));
    }
    throw new Error(id + ' 素材加载失败 ' + levels + ' ' + g.error);
  }, [id, lv]);
  const [w, h] = (size.includes('x') ? size : size + 'x' + size).split('x').map(Number), dpr = kind === 'dock' ? w / 760 : h / 800;
  const shot = async (name, t, down, fly, type) => { const d = await p.evaluate(async ([id, w, h, t, down, fly, dpr, type]) => { const c = await window.__draw(id, w, h, t, down, fly, dpr, type === 'jpg'), o = type === 'jpg' ? (() => { const q = document.createElement('canvas'); q.width = w; q.height = h; const x = q.getContext('2d'); x.fillStyle = '#04070b'; x.fillRect(0, 0, w, h); x.drawImage(c, 0, 0); return q; })() : c; const b = await new Promise((ok) => o.toBlob(ok, type === 'jpg' ? 'image/jpeg' : 'image/png', .95)); const u = new Uint8Array(await b.arrayBuffer()); let s = ''; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode.apply(null, u.subarray(i, i + 32768)); return btoa(s); }, [id, w, h, t, down, fly, dpr, type]); writeFileSync(name, Buffer.from(d, 'base64')); };
  if (kind === 'dock') { await shot(`${OUT}/${id}.png`, 20, 0, 0, 'png'); } else if (kind === 'low') { await shot(`${OUT}/${id}-l.png`, 20, 1, 0, 'png'); }
  else if (kind === 'dive') { mkdirSync(`${OUT}/${id}`, { recursive: true }); for (let i = 0; i < +fps; i += 1) { await shot(`${OUT}/${id}/d${String(i).padStart(2, '0')}.jpg`, 20, i / (+fps - 1), 0, 'jpg'); } }
  else { const [a, z] = range.split('-').map(Number); mkdirSync(`${OUT}/${id}`, { recursive: true }); for (let i = a; i < z; i += 1) { await shot(`${OUT}/${id}/${String(i).padStart(4, '0')}.jpg`, 20 + i / +fps, 1, i / +fps * (id === 'moon' ? .6 : 1), 'jpg'); } }
  console.log(job, JSON.stringify(got), Date.now() - t0 + 'ms');
}
await b.close(); s.close();

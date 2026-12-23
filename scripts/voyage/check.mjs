// 检查星际航行背景有没有碰坏原站。用法：
//   npm i --no-save playwright && node scripts/voyage/check.mjs [基准分支，默认 origin/main]
// 1. HTML 文件和基准分支逐字节一致；2. 每个页面“站内飞过去”和“原站直接打开”内容一致；3. 导航、后退、连点、搜索、降级都正常。
// 外网 CDN 不通时，把用到的库按文件名放进一个目录，用 VOYAGE_LIBS=目录 指过去。
import { execFileSync } from 'node:child_process';
import { createServer } from 'node:http';
import { existsSync, readFileSync, mkdtempSync, statSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, basename, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../..'), BASE = process.argv[2] || 'origin/main', LIBS = process.env.VOYAGE_LIBS;
const git = (...a) => execFileSync('git', ['-c', 'core.quotepath=off', ...a], { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 28 });
let bad = 0;
const ok = (name, pass, detail = '') => { if (!pass) bad += 1; console.log(pass ? '  ok ' : 'FAIL ', name, pass ? '' : detail); };

const old = mkdtempSync(join(tmpdir(), 'voyage-'));
execFileSync('sh', ['-c', `git archive "$1" | tar x -C "$2"`, 'sh', BASE, old], { cwd: ROOT });
const files = git('ls-tree', '-r', BASE, '--name-only').split('\n').filter(Boolean);
const changed = files.filter((f) => !existsSync(join(ROOT, f)) || !readFileSync(join(ROOT, f)).equals(readFileSync(join(old, f))));
ok('原站文件只改了样式和一个脚本', changed.every((f) => ['css/cyberpunk.css', 'js/cyberpunk.js'].includes(f)), changed.join(', '));

const TYPE = { html: 'text/html; charset=utf-8', js: 'text/javascript', css: 'text/css', json: 'application/json', webp: 'image/webp', jpg: 'image/jpeg', png: 'image/png', gif: 'image/gif', xml: 'application/xml', webm: 'video/webm', mp4: 'video/mp4' };
const serve = (dir) => new Promise((done) => {
  const s = createServer((q, r) => {
    let f = join(dir, decodeURIComponent(q.url.split('?')[0])); if (existsSync(f) && statSync(f).isDirectory()) f = join(f, 'index.html');
    if (!f.startsWith(dir) || !existsSync(f)) { r.writeHead(404); r.end(); return; }
    const b = readFileSync(f), m = /bytes=(\d+)-(\d*)/.exec(q.headers.range || ''), h = { 'content-type': TYPE[f.split('.').pop().toLowerCase()] || 'application/octet-stream', 'accept-ranges': 'bytes' };
    if (m) { const a = +m[1], z = m[2] ? +m[2] : b.length - 1; r.writeHead(206, { ...h, 'content-range': `bytes ${a}-${z}/${b.length}` }); r.end(b.subarray(a, z + 1)); } else { r.writeHead(200, h); r.end(b); }
  }).listen(0, () => done({ s, url: `http://localhost:${s.address().port}` }));
});
const A = await serve(old), B = await serve(ROOT), browser = await chromium.launch();
async function open(ctx = {}) {
  const x = await browser.newContext({ viewport: { width: 1440, height: 810 }, colorScheme: 'dark', ...ctx }), errors = [];
  await x.route((u) => u.hostname !== 'localhost', (r) => {
    const n = basename(new URL(r.request().url()).pathname);
    if (/hm\.baidu|busuanzi|utteranc|giscus/.test(r.request().url())) return r.abort(); // 不要把测试算进访问统计
    if (!LIBS) return r.continue();
    return existsSync(join(LIBS, n)) ? r.fulfill({ path: join(LIBS, n) }) : r.abort();
  });
  const p = await x.newPage(); p.on('pageerror', (e) => errors.push(e.message)); return { p, x, errors };
}
const idle = (p) => p.waitForFunction(() => window.AwayVoyage && !window.AwayVoyage.state().busy, null, { timeout: 15000 });

// ---- 逐页对照
const snap = () => {
  const q = (s, r = document) => [...r.querySelectorAll(s)], m = document.querySelector('main'), c = m.cloneNode(true), b = document.querySelector('#banner').cloneNode(true), t = (e) => e.textContent.replace(/\s+/g, ''); // 栏目换装会把段落拆成一行一行，空白不参与比较
  q('.ap-ticket', c).forEach((e) => e.append(e.querySelector('.ap-stamp'))); // “观于……”印在副券上，比较前放回那部电影的末尾
  q('script,#comments,.copy-btn,.ap-ui', c).forEach((e) => e.remove()); q('.typed-cursor,.voyage-log,#subtitle', b).forEach((e) => e.remove());
  return { 标题: document.title + document.querySelector('#subtitle').title, 正文: t(c), 标题区: t(b), 链接: q('a[href]', c).map((a) => a.getAttribute('href')).join(), 图片: q('img:not(.ap-film)', m).map((i) => i.getAttribute('src')).join(), 头部高度: document.querySelector('header').style.height, 元信息: q('meta[name=description],meta[property^="og:"],meta[property^="article:"]').map((e) => e.outerHTML).join(), 目录: q('.tocbot-link').length, 锚点: q('.anchorjs-link').length, 灯箱: q('main .fancybox').length, 复制按钮: q('.copy-btn').length, 顶栏高亮: q('.cyber-active').map(t).join(), 评论区: q('#comments').length };
};
const pages = files.filter((f) => /index\.html$/.test(f)).map((f) => encodeURI('/' + f.replace(/index\.html$/, '')));
const compare = async () => { const diff = (await Promise.all([0, 1, 2].map(async (k) => {
  const mine = pages.filter((_, i) => i % 3 === k), a = await open({ reducedMotion: 'reduce' }), b = await open({ reducedMotion: 'reduce' }), out = [];
  await b.p.goto(B.url + (mine[0] === '/' ? '/tags/' : '/'), { waitUntil: 'load' }); await b.p.waitForFunction(() => window.AwayVoyage);
  for (const u of mine) {
    await a.p.goto(A.url + u, { waitUntil: 'load' }); await a.p.waitForTimeout(300); const x = await a.p.evaluate(snap);
    await b.p.evaluate((v) => window.AwayVoyage.go(v), u); await b.p.waitForFunction((v) => window.location.pathname === v && !window.AwayVoyage.state().busy, u, { timeout: 15000 }); await b.p.waitForTimeout(300); const y = await b.p.evaluate(snap);
    Object.keys(x).forEach((n) => { if (x[n] !== y[n]) out.push(`${decodeURI(u)} ${n}`); });
  }
  if (b.errors.length) out.push(...b.errors); await a.x.close(); await b.x.close(); return out;
}))).flat();
ok(`${pages.length} 个页面内容与原站一致`, !diff.length, diff.join('\n      ')); };

// ---- 导航
const navigate = async () => {
  const { p, errors, x } = await open(); await p.goto(B.url + '/', { waitUntil: 'load' }); await p.waitForFunction(() => window.AwayVoyage); await p.waitForTimeout(800); await p.evaluate(() => { window.stay = 1; window.AwayVoyage.pinned = true; }); // 几组检查同时跑，锁住画质免得被判成慢机器
  const at = () => p.evaluate(() => `${window.location.pathname} ${window.AwayVoyage.state().here} ${document.querySelector('.cyber-active')?.innerText.trim()}`);
  await p.click('#navbar .nav-link[href="/tags/"]'); await idle(p); ok('首页 → 标签', await at() === '/tags/ jupiter 标签', await at());
  await p.click('#navbar .nav-link[href="/archives/"]'); await idle(p); ok('返航到归档', await at() === '/archives/ moon 归档', await at());
  await p.goBack(); await p.waitForTimeout(100); await idle(p); ok('浏览器后退', await at() === '/tags/ jupiter 标签', await at());
  await p.goForward(); await p.waitForTimeout(100); await idle(p); ok('浏览器前进', await at() === '/archives/ moon 归档', await at());
  await p.click('#navbar .nav-link[href="/links/"]'); await idle(p); ok('飞到最远的友链', await at() === '/links/ pluto 友链', await at());
  await p.click('#navbar .nav-link[href="/board/"]'); await idle(p); ok('友链返航到留言板', await at() === '/board/ saturn 留言板', await at());
  // 飞行时内容一直在前面：换字要快，之后到落地为止文字不能再消失
  const seen = await p.evaluate(async () => {
    const t0 = performance.now(); let blank = 0, swapped = 0, flying = 0, last = t0; window.AwayVoyage.go('/categories/');
    while (window.AwayVoyage.state().busy) {
      await new Promise((r) => requestAnimationFrame(r)); const now = performance.now(), e = document.querySelector('#board > *');
      if (window.AwayVoyage.state().u !== null) flying += now - last;
      if (!swapped && /笔记/.test(e.textContent) && !/共计/.test(e.textContent)) swapped = now - t0;
      if (+getComputedStyle(e).opacity < 0.5 || +getComputedStyle(document.querySelector('main')).opacity < 0.5) blank += now - last;
      last = now;
    }
    return { blank, swapped, flying };
  });
  ok(`飞行时内容一直可见（${Math.round(seen.swapped)} 毫秒换好，飞行 ${Math.round(seen.flying)} 毫秒）`, seen.swapped > 0 && seen.swapped < 900 && seen.blank < 450 && seen.flying > 1500, JSON.stringify(seen));
  await p.evaluate((u) => { window.AwayVoyage.go(u); }, '/2023/01/23/' + encodeURIComponent('电影票根博物馆') + '/'); await p.waitForTimeout(300); await idle(p); await p.waitForTimeout(600); await p.evaluate(() => window.scrollTo({ top: 1500, behavior: 'instant' })); await p.waitForTimeout(300);
  await p.click('#navbar .nav-link[href="/categories/"]'); await p.waitForTimeout(300); await idle(p); await p.goBack(); await p.waitForTimeout(300); await idle(p); await p.waitForTimeout(600); const back = await p.evaluate(() => Math.round(window.scrollY)); ok('后退回到上次读到的位置', Math.abs(back - 1500) < 60, back);
  for (const h of ['/categories/', '/tags/', '/']) await p.click(`#navbar .nav-link[href="${h}"]`);
  await p.waitForTimeout(200); await idle(p); await p.waitForTimeout(300); await idle(p); ok('连点只认最后一个', await at() === '/ earth 首页', await at());
  await p.click('#search-btn a'); await p.waitForTimeout(700); await p.fill('#local-search-input', '电影'); await p.waitForTimeout(700); ok('站内搜索', await p.locator('.search-list-title').count() > 0);
  await p.locator('.search-list-title').first().click(); await p.waitForTimeout(200); await idle(p); await p.waitForTimeout(600); ok('从搜索结果进文章，弹窗关闭', await p.evaluate(() => window.location.pathname.startsWith('/20') && !document.querySelector('.modal-backdrop')));
  ok('全程没有整页刷新、没有报错', await p.evaluate(() => window.stay === 1) && !errors.length, errors.join()); await x.close();
};
// ---- 歌词集：深空电台
const radio = async () => {
  const path = '/2022/03/21/' + encodeURIComponent('歌词集（持续更新）') + '/', { p, errors, x } = await open({ viewport: { width: 1280, height: 800 } });
  const at = () => p.evaluate(() => { const s = [...document.querySelectorAll('.ap-song')].filter((e) => !e.hasAttribute('hidden')); return `${s.length} ${s[0]?.querySelector('h3').id} ${document.querySelector('.ap-freq')?.textContent}`; });
  const reach = async (name, want) => { for (let i = 0; i < 80 && await at() !== want; i += 1) await p.waitForTimeout(100); ok(`电台：${name}`, await at() === want, await at()); };
  await p.goto(B.url + '/tags/', { waitUntil: 'load' }); await p.waitForFunction(() => window.AwayVoyage && window.AwayPages);
  await p.evaluate((u) => window.AwayVoyage.go(u), path); await p.waitForSelector('.ap-radio'); await idle(p); await reach('飞到歌词集，停在第一首', '1 wtf 3.25');
  await p.click('.ap-keys button:nth-child(3)'); await reach('下一首', '1 this-city 3.27');
  await p.click('.ap-keys button:nth-child(1)'); await reach('上一首', '1 wtf 3.25'); await p.click('.ap-keys button:nth-child(1)'); await reach('再上一首绕到最后', '1 whataya-want-from-me 7.13');
  const d = await p.locator('.ap-dial').boundingBox(), y = d.y + 60, c = d.x + d.width / 2; await p.mouse.move(c, y); await p.mouse.down(); await p.mouse.move(c + 260, y, { steps: 12 }); await p.mouse.up(); await reach('拖动刻度', '1 come-and-get-your-love 5.5');
  await p.click('.ap-k-all'); ok('电台：展开全部 18 首', (await at()).startsWith('18 '), await at());
  await p.goto('about:blank'); await p.goto(`${B.url}${path}#stan`, { waitUntil: 'load' }); await p.waitForSelector('.ap-radio'); await reach('带锚点的旧链接直接到那首', '1 stan 6.10');
  await p.evaluate(() => { window.AwayVoyage.go('/tags/'); }); await p.waitForTimeout(300); await idle(p); await p.evaluate((u) => { window.AwayVoyage.go(`${u}#sunrise`); }, path); await p.waitForSelector('.ap-radio'); await reach('从别的栏目飞到指定的歌', '1 sunrise 10.4'); await idle(p); await p.waitForTimeout(400);
  const seen = await p.evaluate(() => [Math.round(document.querySelector('.ap-radio').getBoundingClientRect().top), document.querySelector('.tocbot-active-link')?.getAttribute('href')]); ok('电台：停在电台顶上，目录标着正在播的歌', seen[0] > 40 && seen[0] < 140 && seen[1] === '#sunrise', seen.join());
  await p.evaluate(() => { window.AwayVoyage.go('/tags/'); }); await p.waitForTimeout(300); await idle(p); ok('电台：离开后收干净、没有报错', await p.evaluate(() => !document.querySelector('.ap-radio')) && !errors.length, errors.join());
  await x.close(); const f = await open(); await f.x.route('**/css/pages.css', (r) => r.abort()); await f.p.goto(B.url + path, { waitUntil: 'load' }); await f.p.waitForTimeout(500); ok('电台：样式没加载到时保持原页面', await f.p.evaluate(() => !document.querySelector('.ap-radio') && document.querySelectorAll('.markdown-body > h3').length === 18)); await f.x.close();
};
// ---- 电影票根：一部电影一张票
const tickets = async () => {
  const path = '/2023/01/23/' + encodeURIComponent('电影票根博物馆') + '/', { p, errors, x } = await open({ viewport: { width: 1280, height: 800 } }), got = [];
  p.on('request', (r) => { const u = decodeURIComponent(r.url()); if (u.startsWith(B.url) && /\.(jpe?g|png)$/i.test(u)) got.push(basename(u)); });
  await p.goto(B.url + '/tags/', { waitUntil: 'load' }); await p.waitForFunction(() => window.AwayVoyage && window.AwayPages); got.length = 0;
  await p.evaluate((u) => { window.AwayVoyage.go(`${u}#蜘蛛侠纵横宇宙`); }, path); await p.waitForSelector('.ap-ticket'); await p.waitForTimeout(300); await idle(p); await p.waitForTimeout(400);
  const at = (k) => p.evaluate((i) => [Math.round(document.querySelectorAll('.ap-ticket')[i].getBoundingClientRect().top), decodeURIComponent(document.querySelector('.tocbot-active-link')?.getAttribute('href') || '')].join(), k);
  ok('票根：5 部电影 5 张票，日期在副券上', await p.evaluate(() => [...document.querySelectorAll('.ap-stub .ap-stamp')].map((e) => e.textContent).join()) === '观于2023.1.22,观于2023.1.25,观于2023.5.5,观于2023.6.2,观于2023.8.31');
  ok('票根：从别的栏目飞到指定的那张，目录跟着', await at(3) === '84,#蜘蛛侠纵横宇宙', await at(3));
  await p.locator('.tocbot-link', { hasText: '满江红' }).click(); for (let i = 0; i < 40 && await at(1) !== '84,#满江红'; i += 1) await p.waitForTimeout(100); ok('票根：点目录停在那张票顶上', await at(1) === '84,#满江红', await at(1));
  await p.evaluate(async () => { for (let y = 0; y < document.documentElement.scrollHeight; y += 500) { window.scrollTo({ top: y, behavior: 'instant' }); await new Promise((r) => setTimeout(r, 60)); } }); await p.waitForTimeout(300);
  ok('票根：原照片不显示也不下载', !got.length && await p.evaluate(() => [...document.querySelectorAll('.ap-raw')].every((e) => !e.offsetHeight)), got.join());
  const need = ['earth', 'river', 'galaxy', 'spider', 'atom'], miss = need.filter((n) => !existsSync(join(ROOT, 'img/film', `${n}.webp`)));
  const shown = await p.evaluate(() => [...document.querySelectorAll('.ap-film')].filter((i) => i.naturalWidth > 0).length); ok(`票根：票面图显示 ${need.length - miss.length} 张${miss.length ? `（还缺 ${miss.join('、')}）` : ''}`, shown === need.length - miss.length, shown);
  ok('票根：票面图没有单独合成一层（否则高清屏会糊）', await p.evaluate(() => [...document.querySelectorAll('.ap-film')].every((i) => { const s = getComputedStyle(i); return s.willChange === 'auto' && s.transform.startsWith('matrix('); })));
  await p.evaluate(() => { window.AwayVoyage.go('/tags/'); }); await p.waitForTimeout(300); await idle(p); ok('票根：离开后收干净、没有报错', await p.evaluate(() => !document.querySelector('.ap-ticket')) && !errors.length, errors.join()); await x.close();
};
// ---- 降级：没有脚本、没有画布时，底图仍是星球
const degrade = async () => {
  const n = await open({ javaScriptEnabled: false }); await n.p.goto(B.url + '/tags/', { waitUntil: 'load' });
  const c = await open(); await c.p.addInitScript(() => { HTMLCanvasElement.prototype.getContext = () => null; }); await c.p.goto(B.url + '/tags/', { waitUntil: 'load' }); await c.p.waitForTimeout(600);
  ok('没有画布也能跳转、有静态星球', /jupiter/.test(await c.p.evaluate(() => getComputedStyle(document.documentElement).backgroundImage)) && await (async () => { await c.p.click('#navbar .nav-link[href="/archives/"]'); await c.p.waitForURL('**/archives/'); await idle(c.p); return /moon/.test(await c.p.evaluate(() => getComputedStyle(document.documentElement).backgroundImage)); })());
  const stars = await c.p.evaluate(() => window.AwayVoyage.stars.map((s) => [s.id, s.path])), miss = [];
  for (const [id, path] of stars) {
    await c.p.goto(B.url + path, { waitUntil: 'load' }); if (!(await c.p.evaluate(() => getComputedStyle(document.documentElement).backgroundImage)).includes(`/${id}.webp`)) miss.push(`${path} 的底图不是 ${id}`);
    miss.push(...await c.p.evaluate((n) => Promise.all(['.webp', '-s.webp', '.webm', '.mp4'].map((e) => fetch(`/img/voyage/${n}${e}`, { method: 'HEAD' }).then((r) => (r.ok ? '' : `缺 ${n}${e}`)))).then((v) => v.filter(Boolean)), id));
  }
  ok(`${stars.length} 个栏目各有自己的星球，静态图和视频齐全`, stars.length === 8 && !miss.length, miss.join('、'));
  // 量右上角星球所在区域的平均亮度：纯底色约 10，有星球时明显更亮
  const q = await open(), png = (await n.p.screenshot({ clip: { x: 800, y: 90, width: 560, height: 220 } })).toString('base64');
  const lum = await q.p.evaluate(async (d) => { const i = new Image(); i.src = `data:image/png;base64,${d}`; await i.decode(); const k = document.createElement('canvas'); k.width = 56; k.height = 22; const g = k.getContext('2d'); g.drawImage(i, 0, 0, 56, 22); const v = g.getImageData(0, 0, 56, 22).data; let t = 0; for (let j = 0; j < v.length; j += 4) t += (v[j] + v[j + 1] + v[j + 2]) / 3; return t / (v.length / 4); }, png);
  ok('关掉脚本仍能看到星球', lum > 22, `平均亮度 ${lum.toFixed(1)}`);
  for (const t of [n, c, q]) await t.x.close();
};
await Promise.all([compare(), navigate(), degrade(), radio(), tickets()]);
await browser.close(); A.s.close(); B.s.close(); rmSync(old, { recursive: true, force: true });
console.log(bad ? `\n${bad} 项没通过` : '\n全部通过'); process.exit(bad ? 1 : 0);

// 检查星际航行背景有没有碰坏原站。用法：
//   npm i --no-save playwright && node scripts/voyage/check.mjs [基准提交，默认是改版上线前的原站]
//   只跑几组：ONLY=planets,paper node scripts/voyage/check.mjs（电台、日报这两组）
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

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../..'), BASE = process.argv[2] || '26aa2e7', LIBS = process.env.VOYAGE_LIBS;
const git = (...a) => execFileSync('git', ['-c', 'core.quotepath=off', ...a], { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 28 });
let bad = 0;
const ok = (name, pass, detail = '') => { if (!pass) bad += 1; console.log(pass ? '  ok ' : 'FAIL ', name, pass ? '' : detail); };

const old = mkdtempSync(join(tmpdir(), 'voyage-'));
execFileSync('sh', ['-c', `git archive "$1" | tar x -C "$2"`, 'sh', BASE, old], { cwd: ROOT });
const files = git('ls-tree', '-r', BASE, '--name-only').split('\n').filter(Boolean);
const changed = files.filter((f) => !existsSync(join(ROOT, f)) || !readFileSync(join(ROOT, f)).equals(readFileSync(join(old, f))));
// 只允许精确替换一次 KaTeX URL，文章中的其他字节仍须与基准一致。
const mathFile = '2022/06/08/野马优化器算法/index.html';
const mathSource = readFileSync(join(old, mathFile), 'utf8');
const mathCSS = '/css/katex-0.15.2/katex.min.css';
const expectedMath = mathSource.replace('https://lib.baomitu.com/KaTeX/0.15.2/katex.min.css', mathCSS);
ok('公式文章仅替换 KaTeX 样式地址', expectedMath.includes(mathCSS) &&
  readFileSync(join(ROOT, mathFile)).equals(Buffer.from(expectedMath)));
ok('原站文件仅有已批准的样式、脚本、关于页、头像与公式链接改动', changed.every((f) => f === mathFile || ['css/cyberpunk.css', 'js/cyberpunk.js', 'js/local-search.js', 'js/utils.js', 'about/index.html', 'img/avatar.png'].includes(f)), changed.join(', '));

const TYPE = { html: 'text/html; charset=utf-8', js: 'text/javascript', css: 'text/css', json: 'application/json', webp: 'image/webp', avif: 'image/avif', bin: 'application/octet-stream', jpg: 'image/jpeg', png: 'image/png', gif: 'image/gif', xml: 'application/xml', webm: 'video/webm', mp4: 'video/mp4' };
const serve = (dir) => new Promise((done) => {
  const s = createServer((q, r) => {
    let f = join(dir, decodeURIComponent(q.url.split('?')[0])); if (existsSync(f) && statSync(f).isDirectory()) f = join(f, 'index.html');
    if (!f.startsWith(dir) || !existsSync(f)) { r.writeHead(404); r.end(); return; }
    const b = readFileSync(f), m = /bytes=(\d+)-(\d*)/.exec(q.headers.range || ''), h = { 'content-type': TYPE[f.split('.').pop().toLowerCase()] || 'application/octet-stream', 'accept-ranges': 'bytes' };
    if (m) { const a = +m[1], z = m[2] ? +m[2] : b.length - 1; r.writeHead(206, { ...h, 'content-range': `bytes ${a}-${z}/${b.length}` }); r.end(b.subarray(a, z + 1)); } else { r.writeHead(200, h); r.end(b); }
  }).listen(0, () => done({ s, url: `http://localhost:${s.address().port}` }));
});
const A = await serve(old), B = await serve(ROOT), browser = await chromium.launch({ args: ['--disable-3d-apis'] }); // 前面各项都按没有显卡加速来查，显卡路线在最后单独查
async function open(ctx = {}) {
  const x = await browser.newContext({ viewport: { width: 1440, height: 810 }, colorScheme: 'dark', ...ctx }), errors = [];
  await x.route((u) => u.hostname !== 'localhost', (r) => {
    const n = basename(new URL(r.request().url()).pathname);
    if (n === 'board') { // 回归检查不读写线上留言。
      if (r.request().method() !== 'GET') return r.abort();
      return r.fulfill({ headers: { 'Access-Control-Allow-Origin': B.url }, json: { messages: [], replies: [] } });
    }
    if (/hm\.baidu|busuanzi|utteranc|giscus/.test(r.request().url())) return r.abort(); // 不要把测试算进访问统计
    if (!LIBS) return r.continue();
    return existsSync(join(LIBS, n)) ? r.fulfill({ path: join(LIBS, n) }) : r.abort();
  });
  const p = await x.newPage(); p.on('pageerror', (e) => errors.push(e.message)); return { p, x, errors };
}
const idle = (p) => p.waitForFunction(() => window.AwayVoyage && !window.AwayVoyage.state().busy, null, { timeout: 15000 }).catch(async (e) => { throw new Error('15 秒还没停下：' + await p.evaluate(() => location.pathname + ' ' + JSON.stringify(window.AwayVoyage && window.AwayVoyage.state())) + '\n' + e.stack); });

// 直接打开时旧模板立即执行脚本，站内跳转时会再次执行。两种入口都不能请求 GitHub 登录。
const guestPages = async () => {
  const {p, x, errors} = await open({reducedMotion: 'reduce'});
  const hits = [];
  p.on('request', req => { if (new URL(req.url()).hostname === 'utteranc.es') hits.push(req.url()); });
  for (const path of ['/talking/', '/board/', '/talking/index.html', '/board/index.html']) {
    if (path.endsWith('index.html')) {
      await p.evaluate(h => AwayVoyage.go(h), path);
      await p.waitForFunction(h => location.pathname === h, path);
      await idle(p);
    } else { await p.goto(B.url + path); }
    await p.waitForSelector(path.startsWith('/board/') ? '.pk-host' : '.co-talking');
    await p.evaluate(() => window.scrollTo({top:document.body.scrollHeight, behavior:'instant'}));
    await p.waitForTimeout(150);
    const quiet = await p.evaluate(() => {
      const box = document.querySelector('#comments');
      return box?.hidden && !box.querySelector('iframe,script[src]') && document.querySelector('.page-content > p').hidden;
    });
    ok(path + ' 无登录框、旧提示或评论请求', quiet && !hits.length && !errors.length, hits.concat(errors).join());
  }
  await p.goto(B.url + '/links/');
  await p.evaluate(() => window.scrollTo({top:document.body.scrollHeight, behavior:'instant'}));
  await p.waitForTimeout(500);
  ok('其他页面的原评论加载不受影响', hits.length > 0 && !errors.length, errors.join());
  await x.close();
};

// 飞船图集在后台拆分，逐像素对照原图的每一格。没有 Worker 时应当得到同样的画面。
const shipFrames = async () => {
  for (const worker of [true, false]) {
    const {p,x,errors} = await open({viewport:{width:worker?1100:390,height:800},reducedMotion:'reduce'});
    if (!worker) await p.addInitScript(() => { window.Worker = undefined; });
    await p.route('**/js/voyage.js', r => r.fulfill({
      contentType:'text/javascript',
      body:readFileSync(join(ROOT,'js/voyage.js'),'utf8')
        .replace('function start() {','window.shipTest = () => SHIP && [SHIP, SHEET]; function start() {')
        .replace('j.cells = data.cells;', 'j.worker = true; j.cells = data.cells;')
    }));
    await p.goto(B.url+'/talking/');
    await p.waitForFunction(()=>window.shipTest?.(), null, {timeout:18000});
    const result = await p.evaluate(async () => {
      const [j,path] = window.shipTest();
      const atlas = await createImageBitmap(await (await fetch(path)).blob());
      const cv = document.createElement('canvas'), ctx = cv.getContext('2d',{willReadFrequently:true});
      cv.width=j.w; cv.height=j.h;
      function pixels(b) {
        ctx.globalCompositeOperation='copy'; ctx.drawImage(b,0,0);
        return new Uint32Array(ctx.getImageData(0,0,j.w,j.h).data.buffer);
      }
      let bad = 0;
      for (let i=0; i<j.at.length; i++) {
        const ref = await createImageBitmap(atlas,i%j.cols*j.w,Math.floor(i/j.cols)*j.h,j.w,j.h);
        const a = pixels(ref), b = pixels(j.cells[i]);
        ref.close();
        for (let k=0;k<a.length;k++) if (a[k]!==b[k]) { bad++; break; }
      }
      atlas.close(); return {worker:!!j.worker, frames:j.cells.length, bad};
    });
    ok((worker?'桌面后台':'手机无后台线程')+'拆分飞船图集和原图一致', result.worker===worker && result.frames===60 && !result.bad && !errors.length,JSON.stringify(result)+errors.join());
    await x.close();
  }
};

const signal = async () => {
  const {p, x, errors} = await open({viewport:{width:2560,height:1600}});
  await p.goto(B.url + '/about/');
  await p.waitForSelector('.co-who');
  await p.evaluate(async () => {
    await document.fonts.ready;
    const chars = [...document.querySelectorAll('.co-who i')].filter(e => e.textContent.trim());
    const touched = new Set();
    window.signalDone = () => chars.length > 0 && touched.size === chars.length;
    new MutationObserver(records => {
      for (const record of records) if (chars.includes(record.target)) touched.add(record.target);
    }).observe(document.querySelector('.co-who'), {childList:true, subtree:true});
    document.querySelector('.co-send').click();
  });
  const seen = await p.waitForFunction(() => window.signalDone(), null, {timeout:13000}).then(()=>true,()=>false);
  ok('宽屏电波到达每个字，中英文字体都已加载', seen && !errors.length && await p.evaluate(() =>
    ['AwayAbout','AwayJost'].every(f => [...document.fonts].some(t => t.family === f && t.status === 'loaded'))),errors.join());
  await x.close();
};

// ---- 逐页对照
const snap = () => {
  const q = (s, r = document) => [...r.querySelectorAll(s)], m = document.querySelector('main'), c = m.cloneNode(true), b = document.querySelector('#banner').cloneNode(true), t = (e) => e.textContent.replace(/\s+/g, ''); // 栏目换装会把段落拆成一行一行，空白不参与比较
  q('.ap-ticket', c).forEach((e) => e.append(e.querySelector('.ap-stamp'))); // “观于……”印在副券上，比较前放回那部电影的末尾
  q('script,#comments,.copy-btn,.ap-ui', c).forEach((e) => e.remove()); q('.typed-cursor,.voyage-log,#subtitle', b).forEach((e) => e.remove());
  // 仅将已失效的那一张头像与对应的首字装饰排除在原站正文对照之外。
  q('.links a[href="https://liuhd.com/"] .link-initial', c).forEach(e => e.remove());
  return { 标题: document.title + document.querySelector('#subtitle').title, 正文: t(c), 标题区: t(b), 链接: q('a[href]', c).map((a) => a.getAttribute('href')).join(), 图片: q('img:not(.ap-film)', m).filter(i => !i.matches('.links a[href="https://liuhd.com/"] .link-avatar img')).map((i) => i.getAttribute('src')).join(), 头部高度: document.querySelector('header').style.height, 元信息: q('meta[name=description],meta[property^="og:"],meta[property^="article:"]').map((e) => e.outerHTML).join(), 目录: q('.tocbot-link').length, 锚点: q('.anchorjs-link').length, 灯箱: q('main .fancybox').length, 复制按钮: q('.copy-btn').length, 顶栏高亮: q('.cyber-active').map(t).join(), 评论区: q('#comments').length };
};
const pages = files.filter((f) => /index\.html$/.test(f)).map((f) => encodeURI('/' + f.replace(/index\.html$/, '')));
const compare = async () => { const diff = (await Promise.all([0, 1, 2].map(async (k) => {
  const mine = pages.filter((_, i) => i % 3 === k), a = await open({ reducedMotion: 'reduce' }), b = await open({ reducedMotion: 'reduce' }), out = [];
  await b.p.goto(B.url + (mine[0] === '/' ? '/tags/' : '/'), { waitUntil: 'load' }); await b.p.waitForFunction(() => window.AwayVoyage);
  for (const u of mine) {
    await a.p.goto(A.url + u, { waitUntil: 'load' }); await a.p.waitForTimeout(300); const x = await a.p.evaluate(snap);
    await b.p.evaluate((v) => window.AwayVoyage.go(v), u); await b.p.waitForFunction((v) => window.location.pathname === v && !window.AwayVoyage.state().busy, u, { timeout: 15000 }); await b.p.waitForTimeout(300); const y = await b.p.evaluate(snap);
    Object.keys(x).forEach((n) => { if (x[n] !== y[n] && !(u === '/links/' && n === '顶栏高亮') && !(u === '/about/' && /^(正文|元信息)$/.test(n))) out.push(`${decodeURI(u)} ${n}`); }); // 友链已从顶栏撤下，那一页没有高亮；“关于”的介绍 2026-12-25 换过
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
  await p.evaluate(() => window.AwayVoyage.go('/links/')); await p.waitForTimeout(100); await idle(p); ok('友链不在顶栏了，旧地址照样打得开', await at() === '/links/ pluto undefined' && await p.locator('.link-title').count() > 0, await at());
  await p.click('#navbar .nav-link[href="/board/"]'); await idle(p); ok('从最远的冥王星返航到留言板', await at() === '/board/ saturn 留言板', await at());
  // 飞行时内容一直在前面：换字要快，之后到落地为止文字不能再消失
  const seen = await p.evaluate(async () => {
    const t0 = performance.now(); let blank = 0, swapped = 0, flying = 0, last = t0, minOpacity = 1; window.AwayVoyage.go('/categories/');
    while (window.AwayVoyage.state().busy) {
      await new Promise((r) => requestAnimationFrame(r)); const now = performance.now(), e = document.querySelector('#board > *');
      if (window.AwayVoyage.state().u !== null) flying += now - last;
      if (!swapped && /笔记/.test(e.textContent) && !/共计/.test(e.textContent)) swapped = now - t0;
      const opacity = +getComputedStyle(e).opacity * +getComputedStyle(document.querySelector('main')).opacity;
      minOpacity = Math.min(minOpacity, opacity);
      if (opacity < 0.5) blank += now - last;
      last = now;
    }
    return { blank, swapped, flying, minOpacity };
  });
  ok(`飞行时内容一直可见（${Math.round(seen.swapped)} 毫秒换好，飞行 ${Math.round(seen.flying)} 毫秒）`, seen.swapped > 0 && seen.swapped < 900 && seen.blank < 450 && seen.minOpacity >= .8 && seen.flying > 1500, JSON.stringify(seen));
  await p.evaluate((u) => { window.AwayVoyage.go(u); }, '/2023/01/23/' + encodeURIComponent('电影票根博物馆') + '/'); await p.waitForTimeout(300); await idle(p); await p.waitForTimeout(600); await p.evaluate(() => window.scrollTo({ top: 1500, behavior: 'instant' })); await p.waitForTimeout(60); // 刚滚完马上点，位置也要记住
  await p.evaluate(() => document.querySelector('#navbar .nav-link[href="/categories/"]').click()); /* 不用 p.click：顶栏已经滚出屏幕，它会先把页面往上滚，记下的位置就不是 1500 了 */ await p.waitForTimeout(300); await idle(p); await p.goBack(); await p.waitForTimeout(300); await idle(p); await p.waitForTimeout(600); const back = await p.evaluate(() => Math.round(window.scrollY)); ok('后退回到上次读到的位置', Math.abs(back - 1500) < 60, back);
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
  const reach = async (name, want) => { for (let i = 0; i < 150 && await at() !== want; i += 1) await p.waitForTimeout(100); ok(`电台：${name}`, await at() === want, await at()); };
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
// ---- 居中头图：英文、中文和打字光标
const singleTitle = async (p, name) => {
  // 页面不溢出时也可能把最后一个字或打字光标挤到第二行。
  await p.waitForFunction(() => {
    const t = document.getElementById('subtitle');
    return t.title && t.textContent.trim() === t.title;
  });
  for (const width of [1920, 1440, 768, 767, 390, 320]) {
    await p.setViewportSize({ width, height: width >= 1000 ? 1080 : 844 });
    const single = await p.locator('#subtitle').evaluate(async t => {
      await document.fonts.ready;
      await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
      await Promise.all(t.getAnimations().filter(a => a instanceof CSSTransition).map(a => a.finished.catch(() => {})));
      const title = t.getBoundingClientRect(), box = t.parentElement.getBoundingClientRect();
      const cursor = t.parentElement.querySelector('.typed-cursor')?.getBoundingClientRect();
      return title.height <= parseFloat(getComputedStyle(t).lineHeight) + 1 &&
        t.scrollWidth <= t.clientWidth + 1 && title.left >= box.left - 1 && title.right <= box.right + 1 &&
        (!cursor || (cursor.top < title.bottom && cursor.right <= box.right + 1));
    });
    ok(name + '：标题与光标保持一行，宽度 ' + width, single);
  }
};

const headings = async () => {
  const { p, x, errors } = await open();
  await p.goto(B.url + '/');
  await p.waitForSelector('.typed-cursor', { state: 'attached' });
  await singleTitle(p, '首页');
  await p.emulateMedia({ reducedMotion: 'reduce' });
  await p.goto(B.url + '/links/');
  await singleTitle(p, '友链');
  await p.goto(B.url + '/404.html');
  await singleTitle(p, '404');
  ok('头图标题检查无脚本错误', !errors.length, errors.join());
  await x.close();
};

// ---- 留言板：留言在上、写留言的在下，点哪张抽哪张，离开时收干净
const board = async () => {
  const texts = ['还钱！', '福州首富', '笑死 😂说名字才能还啊', '骐宝我来了 😍', '嘿嘿', '留名留名', '太酷啦！', 'Anonymous', '2022.01.22', '2022.03.31'];
  const look = (p) => p.evaluate((ts) => { const h = document.querySelector('.pk-host'), c = [...document.querySelectorAll('.pk-c')], all = h ? h.textContent : ''; return { hosts: document.querySelectorAll('.pk-host').length, cards: c.length, open: c.findIndex((e) => e.getAttribute('aria-expanded') === 'true'), lost: ts.filter((t) => !all.includes(t)), count: h && h.querySelector('.pk-hd').textContent, wide: document.documentElement.scrollWidth - innerWidth, seen: h && getComputedStyle(h.querySelector('.pk-win')).opacity === '1', h: h && h.querySelector('.pk-win').offsetHeight, under: h && h.nextElementSibling && h.nextElementSibling.id }; }, texts);
  const ready = (p) => p.waitForFunction(() => { const w = document.querySelector('.pk-win'); return w && getComputedStyle(w).opacity === '1'; }, null, { timeout: 8000 }).catch(() => {}), strip = (p, i) => p.evaluate((k) => { const q = document.querySelectorAll('.pk-c')[k].getBoundingClientRect(); return [q.left + 90, q.top + 20]; }, i);
  await Promise.all([(async () => {
    const { p, x, errors } = await open(); await p.goto(B.url + '/board/', { waitUntil: 'load' }); await ready(p); await p.waitForTimeout(1800); let v = await look(p);
    ok('留言板：读取成功后显示免登录表单', await p.locator('.pk-w').count() === 1);
    ok('留言板：4 条留言和 2 条回信都在，不显示旧登录框', v.cards === 4 && !v.lost.length && v.count === '留言4' && v.open === 3 && v.under === 'comments' && await p.locator('#comments').isHidden() && !(await p.content()).includes('你才是'), JSON.stringify(v));
    await p.evaluate(() => { document.documentElement.style.scrollBehavior = 'auto'; scrollTo(0, 330); }); await p.waitForTimeout(200); const h = v.h; await p.mouse.click(...await strip(p, 1)); await p.waitForTimeout(1300); v = await look(p); ok('点第 2 张，换它抽出来，整叠高度不变', v.open === 1 && v.h === h, JSON.stringify(v));
    await p.evaluate(() => document.querySelector('.pk-c').focus()); await p.keyboard.press('Enter'); await p.waitForTimeout(300); v = await look(p); ok('键盘也能点开', v.open === 0, JSON.stringify(v));
    await p.evaluate(() => { window.AwayVoyage.pinned = true; window.AwayVoyage.go('/archives/'); }); await idle(p); v = await look(p); ok('离开留言板：明信片收干净', !v.hosts, JSON.stringify(v));
    await p.evaluate(() => window.AwayVoyage.go('/board/')); await idle(p); await ready(p); v = await look(p); ok('再飞回来：还是一叠，不会叠两份', v.hosts === 1 && v.cards === 4 && v.seen && !errors.length, JSON.stringify(v) + errors.join());
    await singleTitle(p, '留言板');
    await x.close();
  })(), (async () => {
    const { p, x, errors } = await open({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }); await p.goto(B.url + '/board/', { waitUntil: 'load' }); await ready(p); await p.evaluate(() => { document.documentElement.style.scrollBehavior = 'auto'; scrollTo(0, 200); }); await p.waitForTimeout(1800);
    await p.touchscreen.tap(...await strip(p, 0)); await p.waitForTimeout(1700); const v = await look(p), t = await p.evaluate(() => { const q = document.querySelector('.pk-c').getBoundingClientRect().top; return q >= 0 && q + 190 < innerHeight; }); ok('手机：点开第 1 张，整张在屏内，不横向溢出', v.open === 0 && t && v.wide <= 0 && !errors.length, JSON.stringify([v, t]) + errors.join()); await x.close();
  })()]); await Promise.all([(async () => { // 用独立表单模拟投递
    const { p, x, errors } = await open(); await p.goto(B.url + '/board/', { waitUntil: 'load' }); await ready(p); const v = await p.evaluate(async () => {
      const at = document.createElement('div'), wait = (ms) => new Promise((f) => setTimeout(f, ms)); document.querySelector('.page-content').append(at); const k = window.AwayBoard.make(at, window.AwayBoard.old.slice(), {}); k.show(); at.scrollIntoView({ behavior: 'instant' }); await wait(1500);
      const under = k.wr.root.getBoundingClientRect().top > k.slot.getBoundingClientRect().bottom; k.wr.$ta.value = '路过，留个脚印'; k.wr.$who.value = '访客'; k.typed(); await wait(300); k.send(); const c = k.cards[4]; for (let i = 0; i < 80 && c && c.root.parentNode !== k.pile; i += 1) await wait(100); const y = c && c.root.getBoundingClientRect(), z = k.pile.getBoundingClientRect(); const out = { under, n: k.cards.length, open: k.state().open, wait: c && /待审核/.test(c.root.textContent), inside: c && c.root.parentNode === k.pile && y.top > z.top, clear: !k.wr.$ta.value && !k.wr.$who.value && !k.wr.busy }; k.kill(); return out; });
    ok('写留言（模拟回执）：在留言下面，寄出后插到最前面、标待审核，凹槽清空', v.under && v.n === 5 && v.open === 4 && v.wait && v.inside && v.clear && !errors.length, JSON.stringify(v) + errors.join()); await x.close();
  })(), (async () => {
    const { p, x, errors } = await open(); await p.addInitScript(() => { const get = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.toBlob = () => {}; HTMLCanvasElement.prototype.getContext = function (k, ...a) { return this.id === 'voyage' ? get.call(this, k, ...a) : null; }; }); await p.goto(B.url + '/board/', { waitUntil: 'load' }); await ready(p); const v = await look(p), solid = await p.evaluate(() => /gradient/.test(getComputedStyle(document.querySelector('.pk-in')).backgroundImage));
    ok('画不出星球和金属纹时，留言照样看得清', v.cards === 4 && v.seen && !v.lost.length && solid, JSON.stringify([v, solid])); await x.close();
  })()]);
};
// ---- 正文框：弧光跟着星球换颜色，不撑出横向滚动条；电台和日报没有框
const frame = async () => {
  const want = { '/': ['earth', '150, 215, 225'], '/archives/': ['moon', '216, 230, 238'], '/categories/': ['mars', '255, 176, 128'], '/tags/': ['jupiter', '255, 205, 150'], '/board/': ['saturn', '255, 205, 150'], '/talking/': ['uranus', '170, 235, 235'], '/about/': ['neptune', '150, 195, 255'], '/links/': ['pluto', '244, 226, 208'], '/voyage/': ['earth', '150, 215, 225'], '/2022/01/21/hello-world/': ['moon', '216, 230, 238'], '/radio/': null, '/daily/': null }, own = /^\/(archives|categories|tags|talking|about)\/$/, miss = []; // own：重新排过的五页没有框，排版没加载到、露出原页面时才有
  const read = (p) => p.evaluate(() => { const b = document.querySelector('#board'), a = getComputedStyle(b, '::after'); return [document.documentElement.dataset.star, a.display === 'none' || a.content === 'none' ? '' : a.backgroundImage, document.documentElement.scrollWidth - innerWidth]; }), test = (u, v, k, bare) => { const w = !bare && (own.test(u) || u === '/') ? null : want[u]; if (w ? v[0] !== w[0] || !v[1].includes(w[1]) : v[1]) miss.push(`${k} ${u} ${v[0]} ${v[1].slice(0, 90)}`); if (v[2] > 0) miss.push(`${k} ${u} 宽出 ${v[2]}`); };
  await Promise.all([['电脑', {}], ['手机', { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }], ['栏目页露出原页面时', {}, true]].map(async ([k, ctx, bare]) => { const { p, x, errors } = await open({ reducedMotion: 'reduce', ...ctx }); if (bare) await x.route('**/css/columns.css', (q) => q.abort()); for (const u of Object.keys(want).filter((v) => !bare || own.test(v))) { await p.goto(B.url + u, { waitUntil: 'load' }); await p.waitForFunction(() => document.documentElement.dataset.star, null, { timeout: 8000 }).catch(() => {}); if ((own.test(u) || u === '/') && !bare) await p.waitForSelector(u === '/' ? '.oh-stage' : '.co', { timeout: 9000 }).catch(() => miss.push(`${k} ${u} 没排出来`)); await p.waitForTimeout(150); test(u, await read(p), k, bare); } if (errors.length) miss.push(errors.join()); await x.close(); }));
  const { p, x } = await open({ reducedMotion: 'reduce' }); await p.goto(B.url + '/tags/', { waitUntil: 'load' }); await p.waitForFunction(() => window.AwayVoyage); for (const [u, star] of [['/2022/01/21/hello-world/', 'jupiter'], ['/about/', 'neptune'], ['/2023/01/23/%E7%94%B5%E5%BD%B1%E7%A5%A8%E6%A0%B9%E5%8D%9A%E7%89%A9%E9%A6%86/', 'neptune']]) { await p.evaluate((v) => window.AwayVoyage.go(v), u); await p.waitForFunction((v) => window.location.pathname === v && !window.AwayVoyage.state().busy, u, { timeout: 15000 }); const v = await p.evaluate(() => document.documentElement.dataset.star); if (v !== star) miss.push(`从站内进 ${decodeURI(u)} 是 ${v}`); } await x.close();
  ok('正文框的弧光跟着星球换颜色，不撑宽页面；首页轨道、电台、日报和重新排过的五页没有框', !miss.length, miss.join('\n      '));
};
// ---- 航程：一把从建站画到今天的尺子
const journey = async () => {
  const { p, errors, x } = await open({ viewport: { width: 1440, height: 900 } });
  await p.goto(B.url + '/', { waitUntil: 'load' }); await p.waitForFunction(() => window.AwayVoyage && window.AwayPages); await p.evaluate(() => { window.stay = 1; window.AwayVoyage.pinned = true; });
  const nav = await p.evaluate(() => [...document.querySelectorAll('#navbar .navbar-nav > li > a')].map((a) => a.getAttribute('href')).join()); ok('航程：原来的七个栏目后面是电台、日报、航程，友链不在顶栏', nav === '/,/archives/,/categories/,/tags/,/board/,/talking/,/about/,/radio/,/daily/,/voyage/,javascript:;,javascript:;', nav);
  const home = /(\d+) 天.*?([\d.]+) AU/.exec(await p.textContent('.voyage-log')); await p.click('.voyage-log a'); await p.waitForSelector('.hc-live'); await p.waitForFunction(() => window.AwayVoyage.state().p !== null, null, { timeout: 15000 }).catch(() => {}); await idle(p);
  const here = await p.evaluate(() => `${window.location.pathname} ${document.querySelector('.cyber-active')?.innerText.trim()} ${window.AwayVoyage.state().p?.toFixed(1)}`); ok('航程：从首页那行航行纪念飞过去', here === '/voyage/ 航程 0.1', here);
  // 清单是写死在页面里的，要和归档、电影票根对得上；以后加了新文章没写进来，这里会提醒
  const list = await p.evaluate(async () => {
    const get = (u) => fetch(u).then((r) => r.text()).then((t) => new DOMParser().parseFromString(t, 'text/html')), q = (d, s) => [...d.querySelectorAll(s)], [mine, arc] = await Promise.all([get('/voyage/'), get('/archives/')]);
    const rows = q(mine, '.hc-list li').map((li) => ({ kind: li.querySelector('small').textContent, text: `${li.querySelector('time').textContent} ${li.querySelector('a').textContent}`, date: li.querySelector('time').getAttribute('datetime'), href: li.querySelector('a').getAttribute('href') }));
    const posts = q(arc, '.list-group-item[href]').filter((a) => /^\/\d{4}\//.test(a.getAttribute('href'))).map((a) => `${a.getAttribute('href').slice(1, 11).replace(/\//g, '.')} ${a.querySelector('.archive-post-title').textContent.trim()}`), film = await get(rows.find((r) => r.kind === '电影').href.split('#')[0]);
    const films = q(film, '.markdown-body h2').map((h) => { let n = h, t = ''; while ((n = n.nextElementSibling) && !/^H[12]$/.test(n.nodeName)) t += n.textContent; const m = /观于\s*(\d+)\.(\d+)\.(\d+)/.exec(t); return `${m[1]}.${m[2].padStart(2, 0)}.${m[3].padStart(2, 0)} ${h.textContent.trim()}`; });
    const of = (k) => rows.filter((r) => r.kind === k).map((r) => r.text).sort().join('、');
    return { n: rows.length, sorted: rows.every((r, i) => !i || rows[i - 1].date <= r.date), posts: of('文章') === posts.sort().join('、'), films: of('电影') === films.sort().join('、'), dates: rows.every((r) => r.text.startsWith(r.date.replace(/-/g, '.'))) };
  });
  ok(`航程：清单 ${list.n} 条，和归档、电影票根的标题日期一致`, list.sorted && list.posts && list.films && list.dates, JSON.stringify(list));
  const order = await p.evaluate(() => { const r = [...document.querySelectorAll('.hc-list li')].map((li) => [li.offsetTop, li.querySelector('time').textContent]).sort((a, b) => a[0] - b[0]); return r.every((v, i) => !i || (v[1] >= r[i - 1][1] && v[0] - r[i - 1][0] > 50)); }); ok('航程：尺子上按日期排、不重叠', order);
  const to = (name) => p.evaluate((n) => { const li = [...document.querySelectorAll('.hc-list li')].find((e) => e.children[1].textContent === n), b = li.getBoundingClientRect(), hud = document.querySelector('.hc-hud').getBoundingClientRect().height + 67; window.scrollTo({ top: b.top + b.height / 2 + window.scrollY - (hud + window.innerHeight) / 2, behavior: 'instant' }); }, name);
  const at = () => p.evaluate(() => `${window.AwayVoyage.where().toFixed(1)} ${document.querySelector('.hc-cap b').textContent} ${document.querySelector('.hc-hud b').textContent} ${document.querySelector('.hc-list .hc-on')?.children[1].textContent}`);
  const reach = async (name, want) => { for (let i = 0; i < 150 && await at() !== want; i += 1) await p.waitForTimeout(100); ok(`航程：${name}`, await at() === want, await at()); };
  await to('木星'); await reach('读到木星，背景正好飞过木星', '3.0 木星 4.20 木星'); await to('火星'); await reach('往回滚就往回飞', '2.0 火星 0.52 火星');
  // “飞到今天”：一路滚过去，天数和航程与首页一致；中途一动滚轮就停
  await p.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' })); await p.waitForTimeout(400); await p.click('.hc-leap'); await p.waitForTimeout(1300); await p.mouse.move(700, 500); await p.mouse.wheel(0, 1); await p.waitForTimeout(200);
  const y1 = await p.evaluate(() => window.scrollY); await p.waitForTimeout(500); const y2 = await p.evaluate(() => window.scrollY); ok('航程：自动飞行时动一下滚轮就停', y1 > 0 && Math.abs(y2 - y1) < 3, `${y1} ${y2}`);
  await p.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' })); await p.waitForTimeout(400); await p.click('.hc-leap'); await p.waitForFunction(() => document.querySelector('.hc-now.hc-on'), null, { timeout: 15000 }); await idle(p);
  const now = await p.evaluate(() => ({ au: document.querySelector('.hc-hud b').textContent, days: document.querySelector('.hc-now small').textContent, km: +document.querySelector('.hc-hud em').textContent.replace(/\D/g, ''), next: document.querySelector('.hc-next')?.innerText.replace(/\s+/g, ' ') })), km = (Date.now() - new Date(2022, 0, 19)) / 1000 * 17;
  ok(`航程：今天 ${now.days}、${now.au} AU，和首页一致`, now.au === home[2] && now.days === `第 ${home[1]} 天` && Math.abs(now.km - km) < 200, JSON.stringify([now, home.slice(1), km]));
  // 点条目再后退，回到刚才读到的地方
  await to('《银河护卫队3》'); await p.waitForTimeout(300); await idle(p); const was = [await p.evaluate(() => Math.round(window.scrollY)), await at()]; await p.click('.hc-list .hc-on a'); await p.waitForSelector('.ap-ticket'); await p.waitForTimeout(300); await idle(p); await p.waitForTimeout(300);
  ok('航程：点电影停在那张票上', await p.evaluate(() => { const t = document.querySelectorAll('.ap-ticket')[2].getBoundingClientRect().top; return t > 40 && t < 140; }));
  // 后退时先不通知航程动画清单已进入视口，首次读数仍应随滚动位置同步恢复。
  await p.evaluate(()=>{
    const observe=IntersectionObserver.prototype.observe;
    IntersectionObserver.prototype.observe=function(node) {
      if (!node.classList.contains('hc')) return observe.call(this,node);
      IntersectionObserver.prototype.observe=observe;
      window.resumeJourney=()=>observe.call(this,node);
    };
  });
  await p.goBack(); await p.waitForSelector('.hc-live'); await p.waitForTimeout(400); await idle(p); await p.waitForTimeout(500); const back = [await p.evaluate(() => Math.round(window.scrollY)), await at()]; ok('航程：后退回到刚才读到的地方', Math.abs(back[0] - was[0]) < 60 && back[1] === was[1], JSON.stringify([was, back]));
  ok('航程：还没收到可见性通知就能恢复读数', await p.evaluate(()=>{
    if (!window.resumeJourney) return false;
    window.resumeJourney(); delete window.resumeJourney;
    return Number(document.querySelector('.hc-hud b').textContent)>0 && !!document.querySelector('.hc-on a');
  }));
  await p.click('#navbar .nav-link[href="/tags/"]'); await p.waitForTimeout(200); await idle(p); await p.waitForTimeout(300);
  ok('航程：离开后收干净，没有整页刷新、没有报错', await p.evaluate(() => window.stay === 1 && !document.querySelector('.hc') && !document.documentElement.classList.contains('at-voyage') && window.AwayVoyage.state().p === null && window.AwayVoyage.state().here === 'jupiter') && !errors.length, errors.join()); await x.close();
};
// ---- 航程的另外几种情况：手机、窄窗口、没有脚本、减少动态、没有画布、时钟不准、归档里多了新文章
const journeyElse = async () => {
  const m = await open({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }); await m.p.goto(B.url + '/voyage/', { waitUntil: 'load' }); await m.p.waitForSelector('.hc-live'); await m.p.evaluate(() => { window.AwayVoyage.pinned = true; window.scrollTo({ top: 1500, behavior: 'instant' }); }); await m.p.waitForTimeout(500); await idle(m.p);
  const port = await m.p.evaluate(() => { const c = getComputedStyle(document.getElementById('voyage')), hud = document.querySelector('.hc-hud').getBoundingClientRect(), cap = document.querySelector('.hc-cap').getBoundingClientRect(), win = parseFloat(document.documentElement.style.getPropertyValue('--hc-win')); return { z: c.zIndex, clip: c.clipPath !== 'none', wide: document.documentElement.scrollWidth - window.innerWidth, hud: hud.top > 60 && hud.bottom < win, cap: cap.bottom < win && cap.top > hud.bottom, cut: [...document.querySelectorAll('.hc-list li > :nth-child(2)')].filter((e) => e.scrollWidth > e.clientWidth + 1).length }; });
  ok('航程：手机上半屏是舷窗，读数和星名都在里面', port.z === '4' && port.clip && !port.wide && port.hud && port.cap && !port.cut, JSON.stringify(port)); await m.x.close();
  const w = await open({ viewport: { width: 992, height: 700 } }), bars = []; for (const u of ['/voyage/', '/tags/']) { await w.p.goto(B.url + u, { waitUntil: 'load' }); await w.p.waitForTimeout(500); bars.push(await w.p.evaluate(() => { const r = [...document.querySelectorAll('#navbar .navbar-nav > li > a')].map((a) => a.getBoundingClientRect()), b = document.querySelector('.navbar-brand').getBoundingClientRect(); return r.length === 12 && r.every((q) => q.right < 992 && q.left > b.right && q.height < 50); })); }
  ok('航程：窄窗口的顶栏放得下', bars.every(Boolean), bars.join()); await w.x.close();
  const n = await open({ javaScriptEnabled: false }); await n.p.goto(B.url + '/voyage/', { waitUntil: 'load' }); await n.p.waitForTimeout(100); ok('航程：没有脚本也看得到清单', await n.p.locator('.hc-list a').count() >= 16 && await n.p.locator('.hc-list a').first().isVisible() && await n.p.evaluate(() => getComputedStyle(document.querySelector('.hc-list')).opacity === '1')); await n.x.close();
  const r = await open({ reducedMotion: 'reduce' }); await r.p.goto(B.url + '/voyage/', { waitUntil: 'load' }); await r.p.waitForSelector('.hc-live'); await r.p.waitForTimeout(300); await r.p.click('.hc-leap'); await r.p.waitForTimeout(400); await idle(r.p); await r.p.waitForTimeout(400);
  const calm = await r.p.evaluate(() => [window.AwayVoyage.state().p, window.AwayVoyage.state().here, window.AwayVoyage.stars[window.AwayVoyage.nearest(window.AwayVoyage.stats(Date.now()).p)].id, !!document.querySelector('.hc-now.hc-on')]); ok('航程：减少动态时不飞，只换成眼前那颗星', calm[0] === null && calm[1] === calm[2] && calm[3], calm.join()); await r.x.close();
  const z = await open({ viewport: { width: 390, height: 844 } }); await z.p.addInitScript(() => { HTMLCanvasElement.prototype.getContext = () => null; }); await z.p.goto(B.url + '/voyage/', { waitUntil: 'load' }); await z.p.waitForSelector('.hc-live'); await z.p.evaluate(() => window.scrollTo({ top: 1500, behavior: 'instant' })); await z.p.waitForFunction(() => +document.querySelector('.hc-hud b').textContent > 1, null, { timeout: 5000 }).catch(() => {});
  ok('航程：没有画布时不开舷窗，读数不和清单叠在一起', await z.p.evaluate(() => getComputedStyle(document.querySelector('.hc-hud')).backgroundImage !== 'none' && !document.querySelector('.hc-cap').offsetHeight && +document.querySelector('.hc-hud b').textContent > 1) && !z.errors.length, z.errors.join()); await z.x.close();
  const o = await open(); await o.p.clock.install({ time: new Date('2021-12-01T12:00:00') }); for (const u of ['/', '/voyage/']) { await o.p.goto(B.url + u, { waitUntil: 'load' }); await o.p.waitForTimeout(700); } ok('航程：设备时间早于建站日也不报错', await o.p.evaluate(() => document.documentElement.classList.contains('voyage-on') && !!document.querySelector('.hc-live')) && !o.errors.length, o.errors.join()); await o.x.close();
  const f = await open(); await f.x.route('**/archives/', async (q) => { const a = await q.fetch(); await q.fulfill({ response: a, body: (await a.text()).replace(/<a href="\/20/, (s) => `<a href="/2026/06/01/new-post/" class="list-group-item"><time>06-01</time><div class="archive-post-title">刚写的文章</div></a>${s}`) }); });
  await f.p.goto(B.url + '/voyage/', { waitUntil: 'load' }); await f.p.waitForTimeout(900); const added = await f.p.evaluate(() => { const li = [...document.querySelectorAll('.hc-list li')], i = li.findIndex((e) => /刚写的文章/.test(e.textContent)); return i > 0 ? `${li[i - 1].querySelector('time').textContent} ${li[i].querySelector('time').textContent} ${li[i].querySelector('small').textContent}` : ''; }); ok('航程：归档里有新文章时自动补进来', added === '2026.04.30 2026.06.01 文章', added); await f.x.close();
};
// ---- 星球电台和深空日报（数据在 scripts/radio，页面由 build.py 生成）。试听用一段 3 秒的静音代替，不去外网取
const wav = (() => { const n = 8000 * 3, b = Buffer.alloc(44 + n, 128); b.write('RIFF', 0); b.writeUInt32LE(36 + n, 4); b.write('WAVEfmt ', 8); [16, 65537, 8000, 8000].forEach((v, i) => b.writeUInt32LE(v, 16 + i * 4)); b.writeUInt32LE(524289, 32); b.write('data', 36); b.writeUInt32LE(n, 40); return b; })();
const planets = async () => {
  const songs = JSON.parse(readFileSync(join(ROOT, 'scripts/radio/songs.json'), 'utf8')), daily = JSON.parse(readFileSync(join(ROOT, 'scripts/radio/daily.json'), 'utf8')), today = daily.issues[daily.first], other = songs.find((s) => s.preview && s.id !== today.song), mute = songs.find((s) => !s.preview);
  const need = songs.flatMap((s) => [`${s.id}.webp`, `${s.id}-s.webp`, `${s.id}-c-s.webp`, `${s.id}-g-s.webp`, `${s.id}-near.webp`]).filter((n) => !existsSync(join(ROOT, 'img/radio', n))); ok(`电台：${songs.length} 首歌的星球贴图齐全`, !need.length, need.join('、'));
  const sound = (t) => t.x.route('**/*.m4a', (r) => r.fulfill({ body: wav, contentType: 'audio/wav' })), at = (p) => p.evaluate(() => `${window.location.pathname}${window.location.hash} ${window.AwayVoyage.state().here} ${document.querySelector('.ra-on h2')?.textContent}`);
  const t = await open({ viewport: { width: 1440, height: 900 } }), { p, errors, x } = t; await sound(t); await p.clock.setFixedTime(new Date(`${daily.first}T04:00:00Z`)); // 固定在创刊那天，结果才不会一天一个样
  await p.goto(B.url + '/', { waitUntil: 'load' }); await p.waitForFunction(() => window.AwayVoyage && window.AwayRadio); await p.evaluate(() => { window.stay = 1; window.AwayVoyage.pinned = true; });
  const name = (id) => songs.find((s) => s.id === id).title, want = (id) => `/radio/#${id} ${id} ${name(id)}`, playing = () => p.waitForFunction(() => document.querySelector('.ra-c.ra-play') && !/^0:00/.test(document.querySelector('.ra-c b').textContent), null, { timeout: 8000 }).then(() => true, () => false);
  await p.click('#navbar .nav-link[href="/radio/"]'); await p.waitForSelector('.ra-live'); await idle(p); ok('电台：从首页飞过去，停在今天这首', await at(p) === want(today.song), await at(p));
  ok('电台：默认展开见闻，一次列出所有已收录的歌词段落', await p.evaluate(() => {
    const current = document.querySelector('.ra-live li.ra-on'), parts = [...current.querySelectorAll('.ra-w p')];
    return current.querySelector('.ra-f')?.open && parts.length > 0 && parts.every((line,i) =>
      line.offsetHeight > 0 && getComputedStyle(line).opacity === '1' && (!i || line.offsetTop >= parts[i-1].offsetTop + parts[i-1].offsetHeight));
  }));
  // 歌词和感想是从原来那篇歌词集抄出来的，一个字都不能差（以后新加的歌不在原文里，不比）
  const lost = await p.evaluate(async ([path, list]) => { const flat = (v) => v.replace(/\s+/g, ''), d = new DOMParser().parseFromString(await (await fetch(path)).text(), 'text/html'), all = flat(d.querySelector('.markdown-body').textContent), miss = []; list.forEach((s) => { [...s.lyrics.flat(), s.note].forEach((l) => { if (!all.includes(flat(l))) miss.push(`${s.id}：${l}`); }); }); return miss; }, ['/2022/03/21/' + encodeURIComponent('歌词集（持续更新）') + '/', songs.filter((s) => s.date < '2023-08-01')]); ok('电台：歌词和感想与原来的歌词集一字不差', !lost.length, lost.join('\n      '));
  await p.click('.ra-c > button'); ok('电台：点一下就放', await playing()); await p.waitForFunction(() => !document.querySelector('.ra-play'), null, { timeout: 8000 }).catch(() => {}); ok('电台：放完停下，时间走到头', await p.evaluate(() => document.querySelector('.ra-c b').textContent) === '0:03 / 0:03');
  await p.click('.ra-c > button'); await playing(); await p.click(`.ra-s button:nth-child(${[...songs].sort((a, b) => (a.date < b.date ? -1 : 1)).findIndex((s) => s.id === other.id) + 1})`); await p.waitForTimeout(200); await idle(p); ok('电台：放着的时候换歌，飞到那颗星球接着放', await at(p) === want(other.id) && await playing(), await at(p));
  await p.click('#navbar .nav-link[href="/daily/"]'); await p.waitForSelector('.np-song a'); await p.waitForTimeout(200); await idle(p); ok('日报：头版是当天那一期，离开电台就停了', (await p.textContent('.np')).includes(today.title.replace(/\|/g, '')) && await p.evaluate(() => !document.querySelector('.ra') && window.location.pathname === '/daily/'));
  await p.click('.np-song a'); await p.waitForSelector('.ra-live'); ok('日报：点播放键飞到电台直接放', await playing() && (await idle(p), await at(p)) === want(today.song), await at(p));
  await p.goBack(); await p.waitForSelector('.np'); await p.waitForTimeout(200); await idle(p); await p.goBack(); await p.waitForSelector('.ra-live'); await p.waitForTimeout(200); await idle(p); ok('电台：后退回到刚才那首', await at(p) === want(other.id), await at(p));
  ok('电台、日报：没有整页刷新、没有报错', await p.evaluate(() => window.stay === 1) && !errors.length, errors.join()); await x.close();
  // 直接打开每一首：不被浏览器滚下去、不横向溢出，文字不压到底下那排星球
  const bads = (await Promise.all([[1440, 900], [1280, 720], [1024, 768], [390, 844]].map(async ([w, h]) => { const v = await open({ viewport: { width: w, height: h }, reducedMotion: w === 1280 ? 'reduce' : 'no-preference' }), out = []; for (const s of songs) { await v.p.goto('about:blank'); await v.p.goto(`${B.url}/radio/#${s.id}`, { waitUntil: 'load' }); await v.p.waitForSelector('.ra-live'); await v.p.waitForTimeout(700); /* 浏览器会在加载完以后才按地址滚页面，要等一下 */ const r = await v.p.evaluate(() => { const li = document.querySelector('.ra-live li.ra-on'), list = li.parentNode;
      const rail = document.querySelector('.ra-s').getBoundingClientRect();
      const clipped = list.getBoundingClientRect().bottom > rail.top + 1;
      const offscreen = innerWidth >= 960 && rail.bottom > innerHeight + 1;
      const start = list.scrollTop;
      list.scrollTop = list.scrollHeight;
      const unreadable = li.getBoundingClientRect().bottom > list.getBoundingClientRect().bottom + 1;
      list.scrollTop = start;
      return [li.querySelector('h2').textContent, window.scrollY, document.documentElement.scrollWidth - window.innerWidth, clipped || offscreen || unreadable || start]; }); if (r[0] !== s.title || r[1] || r[2] > 0 || r[3]) out.push(`${w} ${s.id} ${r.join()}`); } await v.p.goto(B.url + '/daily/', { waitUntil: 'load' }); await v.p.waitForTimeout(500); const n = await v.p.evaluate(() => [window.scrollY, document.documentElement.scrollWidth - window.innerWidth, ...['.np', '.np h1'].map((q) => Math.round(document.querySelector(q).getBoundingClientRect().top - document.querySelector('#navbar').getBoundingClientRect().bottom))]); /* 大图要接着顶栏，不露缝；报头不能被顶栏压住 */ if (n[0] || n[1] > 0 || n[2] > 0 || n[2] < -4 || n[3] < 12 || n[3] > 60) out.push(`${w} 日报 ${n.join()}`); if (v.errors.length) out.push(v.errors.join()); await v.x.close(); return out; }))).flat(); ok(`电台、日报：${songs.length} 首歌和报纸在四种屏幕上直接打开都正常`, !bads.length, bads.join('\n      '));
  // 试听取不到、本来就没有试听、没有脚本、没有画布
  const f = await open({ reducedMotion: 'reduce' }); await f.x.route('**/*.m4a', (r) => r.abort()); await f.x.route('**/lookup?*', (r) => r.abort()); await f.p.goto(`${B.url}/radio/#${other.id}`, { waitUntil: 'load' }); await f.p.waitForSelector('.ra-live'); await f.p.click('.ra-c > button'); await f.p.waitForTimeout(600); ok('电台：试听取不到时说一声，链接还在', /没有加载出来/.test(await f.p.textContent('.ra-c small')) && await f.p.locator('.ra-c .ra-l a').count() > 0 && !f.errors.length, JSON.stringify([await f.p.textContent('.ra-c'), f.errors]));
  if (mute) { await f.p.goto('about:blank'); await f.p.goto(`${B.url}/radio/#${mute.id}`, { waitUntil: 'load' }); await f.p.waitForSelector('.ra-live'); ok('电台：没有试听的歌不放播放键', !(await f.p.locator('.ra-c > button').isVisible()) && await f.p.locator('.ra-c .ra-l a').first().isVisible()); } await f.x.close();
  const n = await open({ javaScriptEnabled: false }); await n.p.goto(B.url + '/radio/', { waitUntil: 'load' }); const list = await n.p.locator('.ra-list li h2').count(), seen = await n.p.locator('.ra-list li').last().isVisible(); await n.p.goto(B.url + '/daily/', { waitUntil: 'load' }); ok('电台、日报：没有脚本也能从头看到尾', list === songs.length && seen && await n.p.locator('.np-hero article p').count() > 1 && await n.p.locator('.np-sky svg').isVisible() && await n.p.locator('.np-next p').isVisible()); await n.x.close();
  const z = await open(); await z.p.addInitScript(() => { HTMLCanvasElement.prototype.getContext = () => null; }); await z.p.goto(`${B.url}/radio/#${other.id}`, { waitUntil: 'load' }); await z.p.waitForSelector('.ra-live'); await z.p.waitForTimeout(400); ok('电台：没有画布时放静态星球', await z.p.evaluate((id) => { const i = document.querySelector('.ra-p'); return !!i && i.naturalWidth > 0 && i.src.endsWith(`/${id}.webp`); }, other.id) && !z.errors.length, z.errors.join());
  await z.p.goto(B.url + '/daily/', { waitUntil: 'load' }); await z.p.waitForSelector('.np[data-live]');
  ok('日报：没有画布时保留静态头图', await z.p.evaluate(() => {
    const img = document.querySelector('.np-bg');
    return !document.documentElement.classList.contains('np-live') && img?.naturalWidth > 0 && img.offsetHeight > 0;
  }) && !z.errors.length, z.errors.join());
  await z.x.close();
};
// ---- 日报每天自己换：把“今天”拨到不同日子，看排版、翻往期、和电台对得上
const REF = [['2026-12-25', 22, '月亮', 41.4, 89.1], ['2026-12-25', 22, '木星', 11.5, 81.6], ['2027-03-10', 18, '水星', -26.0, 271.4], ['2027-03-10', 18, '金星', -37.9, 274.9], ['2027-06-21', 29, '土星', 44.3, 116.9], ['2028-02-29', 22, '月亮', -5.5, 291.7], ['2028-02-29', 29, '火星', -22.2, 82.4], ['2029-11-05', 18, '太阳', -12.3, 259.2], ['2031-07-04', 22, '月亮', 28.5, 149.9], ['2031-07-04', 29, '木星', -18.0, 254.4]];
const paper = async () => {
  for (const f of ['js/sky.js', 'js/daily.js']) (0, eval)(readFileSync(join(ROOT, f), 'utf8')); const { issue, html, song } = globalThis.AwayDaily, add = (d, n) => new Date(Date.parse(d) + n * 864e5).toISOString().slice(0, 10);
  const D = JSON.parse(/<script type="application\/json" class="np-data">(.*?)<\/script>/s.exec(readFileSync(join(ROOT, 'daily/index.html'), 'utf8'))[1]), src = (f) => JSON.parse(readFileSync(join(ROOT, 'scripts/radio', f), 'utf8')), S = src('songs.json'), J = src('daily.json');
  const report = day => html(D, day, day, 8);
  ok('日报：抵达前一天、当天、次日切换到下一站',
    report('2027-02-14').includes('1 天后到天王星') &&
    report('2027-02-15').includes('今天到天王星') &&
    report('2027-02-16').includes('天后到海王星'));
  ok('日报：页面里的资料和 scripts/radio 一致（改完资料要跑 build.py）', JSON.stringify([D.issues, D.tales, D.almanac, D.history, D.stars, D.lines]) === JSON.stringify([J.issues, J.tales, J.almanac, src('history.json'), src('stars.json').stars, src('stars.json').lines]) && S.every((s) => D.songs.some((d) => d.id === s.id && d.note === s.note && JSON.stringify(d.lyrics) === JSON.stringify(s.lyrics))) && D.songs.length === S.length);
  const run = Array.from({ length: 1200 }, (_, i) => add(D.first, i)).map((d) => issue(D, d)), near = run.filter((r, i) => i && run.slice(Math.max(0, i - 10), i).some((q) => q.song.id === r.song.id && q.day !== r.song.date)) /* 新歌本来就连放两天 */.map((r) => r.day), blank = run.filter((r) => /undefined|NaN|null/.test(html(D, r.day, r.day)) || (r.tale ? r.tale.song !== r.song.id : D.tales.some((t) => t.song === r.song.id))).map((r) => r.day);
  ok('日报：往后三年多每天都排得出来，老歌十天内不重复', !near.length && !blank.length && new Set(run.map((r) => r.song.id)).size === S.length, [...near, ...blank].slice(0, 5).join('、'));
  const stale = run.filter((r) => { const age = (Date.parse(r.day) - Date.parse(r.song.date)) / 864e5; return age > 1 && r.song.note && html(D, r.day, r.day).includes(r.song.note); }).map((r) => r.day); ok('日报：以前写的感想不登在当天的报上', !stale.length, stale.slice(0, 5).join('、'));
  // 对照值用 ephem 算的：北纬 35 度、东经 120 度，东八区几点，高度和方位
  const far = REF.map(([d, h, n, alt, az]) => { const a = globalThis.AwaySky.look(n, Date.parse(`${d}T00:00:00Z`) + (h - 8) * 36e5, 120); return [n, d, Math.hypot(a[0] - alt, (((a[1] - az + 540) % 360) - 180) * Math.cos(alt * Math.PI / 180))]; }).filter((r) => r[2] > 0.4); ok('日报：星图上月亮和行星的位置是对的', !far.length, far.map((r) => r.join(' ')).join('；'));
  const day = add(D.first, 40), more = structuredClone(D); more.songs.push({ ...D.songs[0], id: 'new', date: day }); const bare = html(more, day, day); more.tales.push({ ...D.tales[0], song: 'new', from: day }); const pick = (d) => issue(more, d).song.id;
  ok('日报：发新歌的当天和第二天放新歌，头版是它的见闻（没稿子就放歌词和新写的感想），之前的往期不变', pick(day) === 'new' && pick(add(day, 1)) === 'new' && pick(add(day, 2)) !== 'new' && !bare.includes('星球见闻') && bare.includes(D.songs[0].note) && html(more, day, day).includes('星球见闻') && html(more, day, day).includes('/img/radio/new-near.webp') && run.slice(0, 40).every((r) => html(more, r.day, day) === html(D, r.day, day)));
  const t = await open({ viewport: { width: 1440, height: 900 } }), { p, errors } = t, now = add(D.first, 3), seen = () => p.evaluate(() => `${document.querySelector('.np').dataset.day}${window.location.hash} ${window.scrollY} ${[...document.querySelectorAll('.np-more a')].map((a) => a.textContent)}`), live = (d) => p.waitForFunction((v) => document.querySelector('.np')?.dataset.live && document.querySelector('.np').dataset.day === v, d, { timeout: 15000 }).then(() => true, () => false), step = async (name, d, want) => ok(name, await live(d) && (await idle(p), await p.waitForTimeout(150), await seen()) === want, await seen());
  await p.clock.setFixedTime(new Date(`${now}T04:00:00Z`)); await p.goto(B.url + '/daily/', { waitUntil: 'load' }); await step('日报：打开就是当天那一期', now, `${now} 0 上一期`); await p.evaluate(() => { window.stay = 1; });
  const dateBox = p.locator('.np-pick input');
  ok('日报：可选日期从创刊到当天', await dateBox.getAttribute('min') === D.first && await dateBox.getAttribute('max') === now);
  await dateBox.fill(D.first); await step('日报：直接选创刊日', D.first, D.first+'#'+D.first+' 0 下一期');
  await p.click('.np-more .np-today'); await step('日报：从页尾回到今天', now, now+' 0 上一期');
  await p.click('.np-more a'); const d2 = add(now, -1); await step('日报：翻到上一期，回到页首', d2, `${d2}#${d2} 0 上一期,下一期`); await p.click('.np-more a'); await live(add(now, -2)); await p.click('.np-more a'); await step('日报：创刊那期没有上一期', D.first, `${D.first}#${D.first} 0 下一期`);
  await p.click('#navbar .nav-link[href="/radio/"]'); await p.waitForSelector('.ra-live'); await p.waitForTimeout(200); await idle(p);
  ok('日报：离开后退出低空并清掉头图样式', await p.evaluate(() => !document.documentElement.classList.contains('np-live') && window.AwayVoyage.state().land === 0));
  ok('电台：默认停在当天日报头版那首', await p.evaluate(() => window.location.hash.slice(1)) === issue(D, now).song.id && song(D.songs, Object.fromEntries(Object.entries(D.issues).map(([k, v]) => [k, v.song])), D.first, now).id === issue(D, now).song.id);
  await p.goBack(); await step('日报：从电台后退，还是刚才翻到的那期', D.first, `${D.first}#${D.first} 0 下一期`); await p.goBack(); await live(add(D.first, 1)); await p.click('#navbar .nav-link[href="/daily/"]'); await step('日报：点栏目名回到当天', now, `${now} 0 上一期`); const d1 = add(D.first, 1); await p.goBack(); await step('日报：再后退，回到往期', d1, `${d1}#${d1} 0 上一期,下一期`);
  ok('日报：翻期没有整页刷新、没有报错', await p.evaluate(() => window.stay === 1) && !errors.length, errors.join()); const bads = [];
  await p.goto('about:blank'); await p.goto(`${B.url}/daily/#2031-01-01`, { waitUntil: 'load' }); await live(now); if (!(await seen()).startsWith(now)) bads.push('还没到的日子没有退回当天'); await t.x.close();
  // 手机从静态头图恢复时必须回到正在读的期号。独立测试，避免性能降档干扰手动切换。
  const mobile = await open({viewport:{width:390,height:844}, reducedMotion:'reduce'});
  const phone = mobile.p, sample = '2027-02-28', target = issue(D, sample).song.id;
  await phone.clock.setFixedTime(new Date('2027-03-05T04:00:00Z'));
  await phone.goto(B.url + '/daily/#2027-02-30');
  await phone.waitForSelector('.np[data-live]');
  ok('日报：不存在的日期退回当天', await phone.locator('.np').getAttribute('data-day') === '2027-03-05');
  await phone.evaluate(day => { AwayVoyage.pinned = true; location.hash = day; }, sample);
  await phone.waitForFunction(day => document.querySelector('.np').dataset.day === day, sample);
  for (const reduce of [false,true,false]) {
    await phone.emulateMedia({reducedMotion:reduce?'reduce':'no-preference'});
    const restored = await phone.waitForFunction(([reduce,target,day]) => {
      const v = AwayVoyage.state(), live = document.documentElement.classList.contains('np-live');
      const staticImage = document.querySelector('.np-bg').offsetHeight > 0;
      return document.querySelector('.np').dataset.day === day &&
        (reduce ? !live && staticImage : live && !staticImage && v.here === target && v.land === 1);
    }, [reduce,target,sample], {timeout:10000}).then(()=>true,()=>false);
    if (!restored) bads.push(reduce ? '切换静态头图失败' : '未恢复当前期的动态星球');
  }
  ok('日报：手机反复切换动效时保留期号和对应星球', !bads.length && !mobile.errors.length, [...bads, ...mobile.errors].join('、'));
  await mobile.x.close();
  // 有历史、没历史、过了天王星之后，几种内容多少不一的日子，在不同屏幕上都不横向溢出、不挤成一条
  await Promise.all([[1440, 900], [820, 1180], [390, 844]].map(async ([w, h]) => { const v = await open({ viewport: { width: w, height: h }, reducedMotion: 'reduce' }); for (const d of [D.first, add(D.first, 1), add(D.first, 8), '2027-02-13', '2027-02-20', '2027-07-21']) { await v.p.goto('about:blank'); await v.p.clock.setFixedTime(new Date(`${d}T04:00:00Z`)); await v.p.goto(B.url + '/daily/', { waitUntil: 'load' }); await v.p.waitForFunction((x) => document.querySelector('.np')?.dataset.day === x && document.querySelector('.np').dataset.live, d, { timeout: 8000 }).catch(() => bads.push(`${w} ${d} 没换`)); const r = await v.p.evaluate(() => [document.documentElement.scrollWidth - window.innerWidth, [...document.querySelectorAll('.np p, .np td')].filter((e) => { const b = e.getBoundingClientRect(); return b.right > window.innerWidth || (e.textContent.length > 12 && !e.querySelector('b') && b.width < 120) || (e.querySelector(':scope > span') && e.textContent.length > 4 && e.querySelector(':scope > span').getBoundingClientRect().width < 60); }).length]); if (r[0] > 0 || r[1]) bads.push(`${w} ${d} ${r.join()}`);
    if (await v.p.evaluate(() => document.documentElement.classList.contains('np-live') || !document.querySelector('.np-bg')?.offsetHeight)) bads.push(`${w} ${d} 减少动态效果时未保留静态头图`);
    if (await v.p.evaluate(() => { const b = document.querySelector('#scroll-top-button').getBoundingClientRect(), n = document.querySelector('.np').getBoundingClientRect(); return b.width && b.left < n.right; })) bads.push(`${w} ${d} 回顶部按钮压在报纸上`); } if (v.errors.length) bads.push(v.errors.join()); await v.x.close(); })); ok('日报：六种日子在三种屏幕上排版正常', !bads.length, bads.join('；'));
};
// ---- 降级：没有脚本、没有画布时，底图仍是星球
// 网速慢时连点：文字不能被星球图挤在后面，停在上一页（2026-12-25 线上出过，1 Mbps 时等了 15 秒以上）；网页一直取不到就退回普通跳转
const slow = async () => {
  const crawl = async () => {
    const { p, x, errors } = await open(); await p.goto(B.url + '/about/', { waitUntil: 'load' }); await p.waitForFunction(() => window.AwayVoyage); await p.evaluate(() => { window.stay = 1; window.AwayVoyage.pinned = true; }); await p.waitForTimeout(2500);
    const s = await x.newCDPSession(p); await s.send('Network.enable'); await s.send('Network.emulateNetworkConditions', { offline: false, latency: 600, downloadThroughput: 128 * 1024, uploadThroughput: 64 * 1024 });
    const to = async (u, title) => { const t = Date.now(); await p.evaluate((v) => window.AwayVoyage.go(v), u); return p.waitForFunction((w) => document.title.includes(w), title, { timeout: 20000 }).then(() => Date.now() - t, () => 99999); };
    await p.evaluate(() => window.AwayVoyage.go('/archives/')); await p.waitForTimeout(700); const a = await to('/tags/', '标签'); await p.evaluate(() => window.AwayVoyage.go('/categories/')); await p.waitForTimeout(700); const b = await to('/2023/01/23/' + encodeURIComponent('电影票根博物馆') + '/', '电影票根');
    ok(`网速慢时连点，文字也跟得上（栏目 ${a} 毫秒，文章 ${b} 毫秒）`, a < 2500 && b < 5000 && await p.evaluate(() => window.stay === 1) && !errors.length, errors.join()); await x.close();
  };
  const stuck = async () => {
    const { p, x } = await open(); await x.route('**/tags/', (r) => (r.request().isNavigationRequest() ? r.continue() : null)); await p.goto(B.url + '/', { waitUntil: 'load' }); await p.waitForFunction(() => window.AwayVoyage); await p.waitForTimeout(600);
    // 在第一个栏目开始换页的瞬间再点一次，第二个请求一直挂起。
    await p.evaluate(() => new Promise((resolve, reject) => {
      window.stay = 1;
      const root = document.documentElement, observer = new MutationObserver(() => {
        if (!root.classList.contains('voyage-swap')) return;
        clearTimeout(deadline);
        observer.disconnect();
        window.AwayVoyage.go('/tags/');
        resolve();
      });
      const deadline = setTimeout(() => {
        observer.disconnect(); reject(new Error('未开始切换栏目'));
      }, 8000);
      observer.observe(root, {attributes:true, attributeFilter:['class']});
      window.AwayVoyage.go('/categories/');
    }));
    await p.waitForTimeout(1000);
    const visible = await p.evaluate(() => location.pathname === '/' &&
      !document.documentElement.matches('.voyage-swap, .voyage-swap-all') &&
      ['main','#board > *'].every(selector => +getComputedStyle(document.querySelector(selector)).opacity >= .5));
    ok('淡出中改道，等待下一页时原文仍可见', visible);
    ok('网页一直取不到时退回普通跳转', await p.waitForFunction(() => window.stay !== 1 && window.location.pathname === '/tags/' && document.title.includes('标签'), null, { timeout: 15000 }).then(() => true, () => false)); await x.close();
  };
  await Promise.all([crawl(), stuck()]);
};
const degrade = async () => {
  const n = await open({ javaScriptEnabled: false }); await n.p.goto(B.url + '/tags/', { waitUntil: 'load' });
  const c = await open(); await c.p.addInitScript(() => { HTMLCanvasElement.prototype.getContext = () => null; }); await c.p.goto(B.url + '/tags/', { waitUntil: 'load' }); await c.p.waitForTimeout(600);
  ok('没有画布也能跳转、有静态星球', /jupiter/.test(await c.p.evaluate(() => getComputedStyle(document.documentElement).backgroundImage)) && await (async () => { await c.p.click('#navbar .nav-link[href="/archives/"]'); await c.p.waitForURL('**/archives/'); await idle(c.p); return /moon/.test(await c.p.evaluate(() => getComputedStyle(document.documentElement).backgroundImage)); })());
  const stars = await c.p.evaluate(() => window.AwayVoyage.stars.map((s) => [s.id, s.path])), miss = [];
  for (const [id, path] of stars) {
    await c.p.goto(B.url + path, { waitUntil: 'load' }); if (!(await c.p.evaluate(() => getComputedStyle(document.documentElement).backgroundImage)).includes(`/${id}.webp`)) miss.push(`${path} 的底图不是 ${id}`);
    miss.push(...await c.p.evaluate((n) => Promise.all(['.webp', '-s.webp', '-l.webp', '-l.webm', '-g.webp', '-g-s.webp', '-2.avif', ...(/jup|sat|nep/.test(n) ? ['-1.webp', '-1-s.webp', '-f.webp'] : ['-c.webp', '-c-s.webp', '-2n.avif', '-2h.webp']), ...(n === 'earth' ? ['-b.webp', '-b-s.webp', '-f.webp', '-k.webp'] : [])].map((e) => fetch(`/img/voyage/${n}${e}`, { method: 'HEAD' }).then((r) => (r.ok ? '' : `缺 ${n}${e}`)))).then((v) => v.filter(Boolean)), id));
  }
  ok(`${stars.length} 个栏目各有自己的星球，静态图和实时贴面齐全`, stars.length === 8 && !miss.length, miss.join('、'));
  // 量右上角星球所在区域的平均亮度：纯底色约 10，有星球时明显更亮
  const q = await open(), png = (await n.p.screenshot({ clip: { x: 800, y: 90, width: 560, height: 220 } })).toString('base64');
  const lum = await q.p.evaluate(async (d) => { const i = new Image(); i.src = `data:image/png;base64,${d}`; await i.decode(); const k = document.createElement('canvas'); k.width = 56; k.height = 22; const g = k.getContext('2d'); g.drawImage(i, 0, 0, 56, 22); const v = g.getImageData(0, 0, 56, 22).data; let t = 0; for (let j = 0; j < v.length; j += 4) t += (v[j] + v[j + 1] + v[j + 2]) / 3; return t / (v.length / 4); }, png);
  ok('关掉脚本仍能看到星球', lum > 22, `平均亮度 ${lum.toFixed(1)}`);
  for (const t of [n, c, q]) await t.x.close();
};
// ---- 实时星球：每一页都换上了后台线程算的那颗，而且真的在转；没有后台线程时退回静态图，照样能飞
const living = async () => {
  const stars = [['earth', '/'], ['moon', '/archives/'], ['mars', '/categories/'], ['jupiter', '/tags/'], ['saturn', '/board/'], ['uranus', '/talking/'], ['neptune', '/about/'], ['pluto', '/links/']], miss = [];
  await Promise.all([0, 1].map(async (k) => { const t = await open(); for (const [id, path] of stars.filter((_, i) => i % 2 === k)) {
    await t.p.goto(B.url + path, { waitUntil: 'load' }); const on = await t.p.waitForFunction((n) => window.AwayVoyage && window.AwayVoyage.state().live.includes(n), id, { timeout: 20000 }).catch(() => null); if (!on) { miss.push(`${id} 没有换成实时星球`); continue; }
    const count = () => t.p.evaluate((n) => window.AwayVoyage.state().orbs.filter((o) => o[0].replace(/-s$/, '') === n).reduce((a, o) => a + o[4], 0), id), a = await count(); await t.p.waitForTimeout(1500); if (await count() - a < 3) miss.push(`${id} 停着不动`); }
    if (t.errors.length) miss.push(t.errors.join()); await t.x.close(); }));
  ok('八颗星球都是实时算的，停靠时一直在转', !miss.length, miss.join('、'));
  const w = await open(); await w.p.addInitScript(() => { window.Worker = undefined; }); await w.p.goto(B.url + '/', { waitUntil: 'load' }); await w.p.waitForTimeout(800); await w.p.evaluate(() => window.AwayVoyage.go('/tags/')); await w.p.waitForTimeout(400); await idle(w.p); await w.p.waitForTimeout(500);
  const v = await w.p.evaluate(() => { const c = document.querySelector('canvas'), d = c.getContext('2d').getImageData(c.width * .55, c.height * .1, c.width * .4, c.height * .5).data; let a = 0; for (let i = 0; i < d.length; i += 4) a += d[i] + d[i + 1] + d[i + 2]; return [window.AwayVoyage.state().here, window.AwayVoyage.state().live.length, a / d.length * 4 / 3]; });
  ok('没有后台线程时用静态图，照样能飞', v[0] === 'jupiter' && !v[1] && v[2] > 22 && !w.errors.length, JSON.stringify(v) + w.errors.join()); await w.x.close();
};
// ---- 模拟留言接口等待、返回与超时，避免访问线上数据
const guestLoading = async () => {
  const { p, x, errors } = await open({ reducedMotion: 'reduce', viewport: { width: 390, height: 844 } });
  let release, hits = 0;
  const ready = new Promise(resolve => { release = resolve; });
  await p.route('**.workers.dev/board', async route => {
    if (route.request().method() !== 'GET') return route.abort();
    hits++;
    await ready;
    await route.fulfill({ headers: { 'Access-Control-Allow-Origin': B.url }, json: {
      messages: [{ id: 'sample', nick: '甲', text: '测试卡片', date: '2026.12.30' }],
      replies: [{ parent: 'old-2', nick: '乙', text: '测试回信' }]
    }});
  });
  await p.goto(B.url + '/board/', { waitUntil: 'domcontentloaded' });
  const cards = p.locator('.pk-c');
  await cards.first().waitFor({ timeout: 8000 });
  ok('留言接口等待期间旧卡可读、无写入区', await cards.count() === 4 && !await p.locator('.pk-w,.pk-ask').count());
  const second = await cards.nth(1).elementHandle();
  await second.evaluate(el => { el.focus(); el.click(); });
  release();
  await p.waitForSelector('.pk-w', { timeout: 8000 });
  ok('一次 GET 后原地合并已通过的留言和回信，保留展开卡和焦点',
    hits === 1 && await cards.count() === 5 && await cards.last().textContent().then(t => t.includes('测试卡片')) &&
    await second.evaluate(el => el === document.activeElement && el.getAttribute('aria-expanded') === 'true' && el.textContent.includes('测试回信')));
  await p.route('**.workers.dev/board', () => {});
  const stopped = p.waitForEvent('requestfailed', {
    predicate: r => r.url().endsWith('/board') && r.method() === 'GET', timeout: 9000
  });
  await p.reload({ waitUntil: 'domcontentloaded' });
  await cards.first().waitFor();
  await stopped;
  ok('读取超时主动取消 GET，仍可阅读旧留言，拒绝写入', await cards.count() === 4 &&
    !await p.locator('.pk-w,.pk-ask').count() && !errors.length, errors.join());
  await x.close();
};

const layout = async () => {
  const { p, x, errors } = await open({ colorScheme: 'light', reducedMotion: 'reduce' });
  await p.addInitScript(() => localStorage.setItem('Fluid_Color_Scheme', 'light'));
  await p.goto(B.url + '/');
  await p.keyboard.press('Control+/');
  await p.fill('#local-search-input', '电影');
  await p.waitForSelector('.search-list-title');
  const searchColors = await p.evaluate(() => {
    const styles = selector => getComputedStyle(document.querySelector(selector));
    const menu = document.createElement('div');
    menu.className = 'dropdown-menu';
    document.querySelector('#navbar').append(menu);
    const light = styles('#navbar .dropdown-menu').backgroundColor === 'rgb(248, 253, 252)';
    menu.remove();
    return light && styles('#modalSearch .modal-content').backgroundColor === 'rgb(248, 253, 252)' &&
      ['#local-search-input', '#modalSearch .close', '#modalSearch .modal-title', '.search-list-title', '.search-list-content']
        .every(s => styles(s).color.match(/\d+/g).slice(0, 3).every(n => +n < 130) && styles(s).opacity === '1');
  });
  ok('亮色搜索、标题、摘要、关闭按钮与下拉菜单可读', searchColors);
  await p.goto(B.url + '/404.html');
  ok('404 装饰与标题居中，标记为丢失信号', await p.evaluate(() => {
    const h = document.querySelector('#banner .page-header'), after = getComputedStyle(h, '::after');
    return getComputedStyle(h, '::before').content.includes('SIGNAL LOST') &&
      Math.abs(parseFloat(after.marginLeft) * 2 + parseFloat(after.width) - h.clientWidth) < 2;
  }));
  await p.goto(B.url + '/links/');
  await p.waitForSelector('.link-initial');
  ok('友链头像用站名首字', await p.locator('.link-initial').textContent() === '浅');
  const url = '/' + mathFile.replace(/index\.html$/, '');
  const failures = [];
  p.on('console', msg => { if (/OTS parsing error|Failed to decode downloaded font/.test(msg.text())) failures.push(msg.text()); });
  for (const direct of [false, true]) {
    if (direct) await p.goto(B.url + url);
    else await p.evaluate(u => AwayVoyage.go(u), url);
    await p.waitForSelector('main .katex');
    const loaded = await p.evaluate(async css => {
      const fonts = [...document.fonts].filter(f => f.family.startsWith('KaTeX_'));
      await Promise.all(fonts.map(f => f.load()));
      return [...document.styleSheets].filter(sheet => sheet.href === new URL(css, location.href).href).length === 1 &&
        ['Main', 'Size1', 'Size2', 'Size3', 'Size4'].every(n => fonts.some(f => f.family === 'KaTeX_' + n && f.status === 'loaded'));
    }, mathCSS);
    ok((direct ? '直达' : '站内切换') + '公式页加载本地 KaTeX 字体', loaded && !failures.length, failures.join());
  }
  ok('无页面脚本错误', !errors.length, errors.join());
  await x.close();
};

const skin = async () => {
  const { p, x, errors } = await open({ colorScheme: 'light', reducedMotion: 'reduce' });
  await p.addInitScript(() => localStorage.setItem('Fluid_Color_Scheme', 'light'));
  for (const [path, ready] of [
    ['/', '.oh-on'], ['/archives/', '.co-archive'], ['/categories/', '.co-category'], ['/tags/', '.co-tags'],
    ['/talking/', '.co-talking'], ['/about/', '.co-about'], ['/radio/', '.ra-live'], ['/daily/', '.np-pick']
  ]) {
    await p.goto(B.url + path);
    await p.waitForSelector(ready);
    await p.locator('footer').evaluate(el => Promise.all(el.getAnimations({ subtree: true })
      .filter(a => a instanceof CSSTransition).map(a => a.finished.catch(() => {}))));
    const colors = await p.evaluate(() => {
      const style = selector => getComputedStyle(document.querySelector(selector));
      return [document.documentElement.dataset.userColorScheme, style('footer').backgroundColor,
        style('footer').color, style('footer a').color, style('footer .statistics').color];
    });
    ok(path + ' 亮色主题的深空页脚文字、链接和统计可读',
      colors.join('|') === 'light|rgba(0, 0, 0, 0)|rgb(145, 168, 178)|rgb(119, 245, 226)|rgb(145, 168, 178)', colors.join('|'));
  }
  await p.goto(B.url + '/2022/03/21/歌词集（持续更新）/');
  const note = p.locator('.post-content .note-info').first();
  await note.waitFor();
  await p.evaluate(() => { document.documentElement.dataset.userColorScheme = 'dark'; });
  await note.evaluate(el => Promise.all(el.getAnimations().map(a => a.finished.catch(() => {}))));
  ok('深色主题的文章更新提示采用暗底亮字', await note.evaluate(el => {
    const s = getComputedStyle(el);
    return s.backgroundColor === 'rgb(17, 36, 44)' && s.color === 'rgb(197, 218, 221)' && s.filter === 'none';
  }));
  ok('颜色切换无脚本错误', !errors.length, errors.join());
  await x.close();
};

const historySync = async () => {
  const { p, x, errors } = await open({ reducedMotion: 'reduce' });
  await p.goto(B.url + '/tags/');
  await p.waitForSelector('.co-tag');
  const tags = await p.locator('.co-tags').elementHandle();
  // 不悬停，避免预取掩盖重复请求。切标签用 replaceState，页内锚点用浏览器原生历史。
  await p.locator('.co-foot > *', { hasText: 'python' }).first().evaluate(a => a.click());
  await p.waitForFunction(() => location.pathname === '/tags/python/');
  const requests = [];
  p.on('request', r => { if (new URL(r.url()).pathname === '/tags/python/') requests.push(r.url()); });
  await p.evaluate(() => { location.hash = 'board'; });
  await p.waitForFunction(() => location.hash === '#board');
  await p.goBack();
  await p.waitForFunction(() => !location.hash);
  await idle(p);
  ok('标签：replaceState 后跳锚点并后退不重新请求或替换栏目',
    !requests.length && !errors.length && await tags.evaluate(el => el.isConnected && location.pathname === '/tags/python/'),
    requests.concat(errors).join());
  await x.close();
};

// ---- 标签、归档、分类、talking、关于（js/columns.js）
const columns = async () => {
  const xml = readFileSync(join(ROOT, 'local-search.xml'), 'utf8'), urls = [...xml.matchAll(/<url>(\/\d{4}\/[^<]+)<\/url>/g)].map((m) => m[1]), tagged = new Set([...xml.matchAll(/<tag>\s*(.*?)\s*<\/tag>/g)].map((m) => m[1])), says = JSON.parse(readFileSync(join(ROOT, 'data/talking.json'), 'utf8'));
  const { p, x, errors } = await open(), ready = (k) => p.waitForSelector(`.co-${k}`, { timeout: 9000 }), to = async (h) => { await p.click(`#navbar .nav-link[href="${h}"]`); await p.waitForTimeout(150); await idle(p); }, foot = (t) => p.locator('.co-foot > *', { hasText: t }).first().click(), path = () => p.evaluate(() => decodeURIComponent(window.location.pathname)), head = () => p.locator('.co-h').innerText();
  const seen = (s) => p.evaluate((q) => [...document.querySelectorAll(q)].filter((e) => { const r = e.getBoundingClientRect(); return e.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && r.right > 0 && r.left < innerWidth && r.top > 60 && r.bottom < innerHeight; }).map((e) => (e.querySelector('span') || e).textContent), s);
  await p.goto(B.url + '/tags/', { waitUntil: 'load' }); await ready('tags'); await p.evaluate(() => { window.stay = 1; window.AwayVoyage.pinned = true; }); await p.waitForTimeout(900);
  const t = await seen('.co-tag'); ok(`标签：${tagged.size} 个都在图上，每个都是链接`, t.length === tagged.size && t.every((n) => tagged.has(n)) && await p.evaluate(() => [...document.querySelectorAll('.co-tag')].every((a) => /^\/tags\/.+\/$/.test(a.getAttribute('href')))), t.join());
  await foot('python'); await p.waitForTimeout(1900); const list = await seen('.co-list a'); ok('标签：点一个，列出这个标签的文章，地址跟着变', await head() === 'python' && list.length === 2 && await path() === '/tags/python/', `${await head()} ${list} ${await path()}`);
  const checkScroll = async () => {
    const result = await p.evaluate(() => {
      window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' });
      const y = scrollY, top = document.querySelector('#voyage').getBoundingClientRect().top;
      const image = getComputedStyle(document.documentElement).backgroundImage;
      window.scrollTo({ top: 0, behavior: 'instant' });
      return { y, top, image };
    });
    ok(await path() + ' 滚至页脚只显示随正文移动的画布', result.y > 0 && Math.abs(result.top + result.y) < 1 && result.image === 'none', JSON.stringify(result));
  };
  await to('/archives/'); await ready('archive'); await checkScroll(); await p.waitForTimeout(1800); const y22 = urls.filter((u) => u.startsWith('/2022/')), a = await seen('.co-item'); ok('归档：2022 年在月球上，文章都列着', await head() === '2022' && a.length === y22.length && await p.evaluate(() => window.AwayVoyage.at()) === 'moon', `${await head()} ${a}`);
  await foot('2023'); await p.waitForTimeout(400); await p.waitForFunction(() => window.AwayVoyage.at() === 'y2023', null, { timeout: 15000 }).catch(() => 0); await p.waitForTimeout(1200); ok('归档：换到 2023 年，飞到另一颗星球', await head() === '2023' && (await seen('.co-item')).length === urls.filter((u) => u.startsWith('/2023/')).length && await p.evaluate(() => window.AwayVoyage.at()) === 'y2023' && await path() === '/archives/2023/', `${await head()} ${await p.evaluate(() => window.AwayVoyage.at())} ${await path()}`);
  await to('/categories/'); await ready('category'); await checkScroll(); await p.waitForTimeout(1500); const c = await seen('.co-item'); ok('分类：每篇文章都在轨道上', c.length === urls.length, c.join()); await foot('随笔'); await p.waitForTimeout(3200); const c1 = await seen('.co-item'); ok('分类：点一个，只剩这一类', await head() === '随笔' && c1.length === 3 && await path() === '/categories/随笔/', `${await head()} ${c1}`);
  await to('/talking/'); await ready('talking');
  if (!says.length) {
    ok('talking：空模板显示标题和提示，保留星球，不显示短句和日期', await p.evaluate(() =>
      document.querySelector('.co-talking h1')?.innerText === 'Talking' &&
      document.querySelector('.co-talking .co-sub')?.innerText === '暂无动态' &&
      window.AwayVoyage.at() === 'uranus' && !document.querySelector('.co-talking .co-say, .co-talking .co-foot, .co-talking canvas')));
  } else {
    const say = () => p.locator('.co-say').innerText().then(v => v.replace(/\s/g, ''));
    const list = says.slice().sort((a,b) => a.date.localeCompare(b.date));
    ok('talking：先看到最近的一句', await say() === list.at(-1).text.replace(/\s/g, ''), await say());
    await foot(list[0].date.replace(/-/g, '.')); await p.waitForTimeout(3600);
    ok('talking：按日期切换短句', await say() === list[0].text.replace(/\s/g, ''), await say());
  }
  ok('talking：不挂载旧评论区', await p.evaluate(() => {
    const e = document.querySelector('#comments');
    return e && e.hidden && !e.querySelector('script[src], iframe');
  }));
  const sample = await open({ reducedMotion: 'reduce' });
  await sample.x.route('**/data/talking.json', route => route.fulfill({json: [
    {date:'2026-01-02', text:'B'}, {date:'2026-01-01', text:'A'}
  ]}));
  await sample.p.goto(B.url + '/talking/');
  const phrase = sample.p.locator('.co-say');
  const latest = await phrase.innerText();
  await sample.p.locator('.co-foot > *').first().click();
  ok('talking：重新填入数据后仍能按日期切换', latest === 'B' && await phrase.innerText() === 'A' && !sample.errors.length);
  await sample.x.close();
  await to('/about/'); await ready('about'); await checkScroll(); const who = await p.locator('.co-who .co-ear').allInnerTexts(), src = await p.evaluate(() => document.querySelector('.page-content p').innerText.split('\n')); await p.waitForTimeout(2500); ok('关于：介绍和页面里写的一致，头像画出来了', who.length === 1 + src.length && src.every((s, i) => s.trim() === who[i + 1]) && await p.evaluate(() => { const e = document.querySelector('.co canvas'), k = e.width / innerWidth, d = e.getContext('2d').getImageData(100 * k, 100 * k, 320 * k, 300 * k).data; let n = 0; for (let i = 3; i < d.length; i += 4) n += d[i] > 120; return n > 2000; }), who.join('|'));
  await to('/'); ok('离开后收干净、没有整页刷新、没有报错', await p.evaluate(() => window.stay === 1 && !document.querySelector('.co') && !/co-/.test(document.documentElement.className) && document.querySelector('header').offsetHeight > 300) && !errors.length, errors.join()); await x.close();
  await Promise.all([['/tags/', 'tags'], ['/archives/', 'archive'], ['/categories/', 'category'], ['/talking/', 'talking'], ['/about/', 'about']].map(async ([u, k]) => { // 手机：不横向溢出，字都在屏幕宽度里
    const m = await open({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }); await m.p.goto(B.url + u, { waitUntil: 'load' }); await m.p.waitForSelector(`.co-${k}`); await m.p.waitForTimeout(3500);
    const r = await m.p.evaluate(() => [document.documentElement.scrollWidth, [...document.querySelectorAll('.co-item, .co-name, .co-say span, .co-who p, .co-h, .co-list a')].filter((e) => e.checkVisibility({ opacityProperty: true, visibilityProperty: true })).filter((e) => { const q = e.getBoundingClientRect(); return q.left < 0 || q.right > 391; }).map((e) => e.textContent)]); ok(`手机上 ${u} 不溢出`, r[0] === 390 && !r[1].length && !m.errors.length, JSON.stringify(r) + m.errors.join()); await m.x.close();
  }));
  const q = await open({ reducedMotion: 'reduce' }); await q.p.goto(B.url + '/about/', { waitUntil: 'load' }); await q.p.waitForSelector('.co-about'); await q.p.waitForTimeout(1500); ok('减少动态效果时，“关于”的字不挤在一起', await q.p.evaluate(() => [...document.querySelectorAll('.co-who i')].every((e) => e.offsetWidth >= e.scrollWidth - 1) && document.querySelector('.co-who h1 i').offsetWidth > parseFloat(getComputedStyle(document.querySelector('.co-who h1')).fontSize) * .8)); await q.x.close();
  await Promise.all([['站内搜索的索引取不到', '**/local-search.xml', '/tags/', '.tagcloud a'], ['样式取不到', '**/css/columns.css', '/categories/', '.category-list']].map(async ([n, r, u, s]) => { const f = await open(); await f.x.route(r, (q) => q.abort()); await f.p.goto(B.url + u, { waitUntil: 'load' }); await f.p.waitForTimeout(1500); ok(`${n}时保持原页面`, await f.p.evaluate((q) => !document.querySelector('.co') && document.querySelector(q).checkVisibility({ visibilityProperty: true }), s) && await f.p.evaluate(() => getComputedStyle(document.querySelector('#board')).visibility) === 'visible'); await f.x.close(); }));
};
// ---- 没有显卡加速时，文章页背景用事先录好的低空循环录像
const lowland = async () => {
  const { p, x } = await open();
  await p.addInitScript(() => {
    const create = document.createElement.bind(document);
    document.createElement = function (...args) {
      const element = create(...args);
      if (element instanceof HTMLVideoElement) {
        window.lowMovie = element;
        element.addEventListener('seeking', () => { window.firstSeek ??= element.currentTime; });
      }
      return element;
    };
  });
  await p.goto(B.url + '/2022/01/21/hello-world/', { waitUntil: 'load' });
  await p.waitForTimeout(4000);
  const m = await moved(p), s = await p.evaluate(() => window.AwayVoyage.state());
  ok('没有显卡加速：打开文章也是会动的低空画面', s.gpu === -1 && s.land === 1 && m[0] > 1.5 && m[1] > 5, JSON.stringify([m, s.gpu, s.land]));
  const seek = await p.evaluate(() => window.firstSeek);
  ok('月球录像首次播放跳过循环开头的叠化', Math.abs(seek - 16/24) < .042, String(seek));
  for (const reduced of [true, false]) {
    await p.emulateMedia({ reducedMotion: reduced ? 'reduce' : 'no-preference' });
    const changed = await p.waitForFunction(want => window.lowMovie?.paused === want, reduced, {timeout: 5000}).then(() => true, () => false);
    ok(reduced ? '减少动态时暂停录像' : '恢复动态后继续播放录像', changed);
  }
  await x.close();
};
// ---- 显卡路线（js/planet.js）：这里没有真显卡，用浏览器自带的软件模拟，窗口开小一点
const moved = (p) => p.evaluate(async () => { const c = document.getElementById('voyage'), g = c.getContext('2d'), n = Math.floor(c.width * .4), m = Math.floor(c.height * .3), look = () => g.getImageData(c.width - n, c.height - m, n, m).data, a = look(); await new Promise((ok) => setTimeout(ok, 2500)); const b = look(); let d = 0, l = 0; for (let i = 0; i < a.length; i += 4) { d += Math.abs(a[i] - b[i]); l += a[i]; } return [d * 4 / a.length, l * 4 / a.length]; });
const graphics = async () => {
  const soft = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] }), x = await soft.newContext({ viewport: { width: 640, height: 400 }, colorScheme: 'dark' }), p = await x.newPage(), errors = [], lost = []; p.on('pageerror', (e) => errors.push(e.message)); p.on('response', (q) => { if (q.url().includes('/img/voyage/') && q.status() >= 400) lost.push(basename(q.url())); });
  await x.route((u) => u.hostname !== 'localhost', (q) => { const n = basename(new URL(q.request().url()).pathname); return LIBS && existsSync(join(LIBS, n)) ? q.fulfill({ path: join(LIBS, n) }) : q.abort(); });
  await p.addInitScript(() => { window.VOYAGE_FORCE = true; window.addEventListener('load', () => { window.AwayVoyage.pinned = true; }); /* 软件模拟慢，别让它自己退回后备 */ const get = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (k, ...a) { const c = get.call(this, k, ...a); if (k === 'webgl2') { window.__gl = c; } return c; }; });
  const state = () => p.evaluate(() => { const s = window.AwayVoyage.state(); return { gpu: s.gpu, live: s.live, land: s.land, error: s.error }; }), miss = [];
  await p.goto(B.url + '/', { waitUntil: 'load' });
  for (const [id, path] of [['earth', '/'], ['moon', '/archives/'], ['mars', '/categories/'], ['jupiter', '/tags/'], ['saturn', '/board/'], ['uranus', '/talking/'], ['neptune', '/about/'], ['pluto', '/links/']]) { // 直接切过去，不等一整趟飞行
    await p.goto(B.url + path, { waitUntil: 'load' }); await p.waitForFunction((n) => window.AwayVoyage && window.AwayVoyage.state().live.includes(n), id, { timeout: 30000 }).catch(() => miss.push(`${id} 没画出来`)); const s = await state(); if (s.gpu !== 2 || s.error) miss.push(`${id} ${JSON.stringify(s)}`);
  }
  await p.goto(B.url + '/archives/2023/', { waitUntil: 'load' }); await p.waitForFunction(() => window.AwayVoyage && window.AwayVoyage.state().live.some((k) => /^y2023/.test(k)), null, { timeout: 20000 }).catch(() => miss.push('归档 2023 年的星球没画出来')); // 年份星球与电台共用配方和后备路线
  ok('显卡路线：八颗星球都画得出来，文件齐全', !miss.length && !lost.length && !errors.length, [...miss, ...lost, ...errors].join('、'));
  await p.goto(B.url + '/2022/01/21/hello-world/', { waitUntil: 'load' });
  // live 包括只有小份贴面、仍在显示静态图的阶段。等实时地面实际显示再测运动，30 秒内没显示也算失败。
  const projected = await p.waitForFunction(() => window.AwayVoyage?.state().lowFrame === 'moon', null, { timeout: 30000 }).then(() => true, () => false);
  await p.waitForTimeout(1500); const m = await moved(p), s = await state();
  ok('显卡路线：打开文章时停在低空，地面一直在动', projected && s.land === 1 && m[0] > 1.5 && m[1] > 5, JSON.stringify([projected, m, s]));
  await p.evaluate(() => window.__gl.getExtension('WEBGL_lose_context').loseContext()); await p.waitForTimeout(1500); await p.evaluate(() => window.AwayVoyage.go('/tags/')); await p.waitForFunction(() => { const v = window.AwayVoyage.state(); return !v.busy && v.here === 'jupiter' && v.live.some((k) => /^jupiter(-s)?$/.test(k)); }, null, { timeout: 30000 }).catch(() => {}); const e = await state();
  ok('显卡中途被收走时换回后台线程接着画', e.gpu === -1 && e.live.some((k) => /^jupiter(-s)?$/.test(k)) && !errors.length, JSON.stringify(e) + errors.join()); await soft.close();
};
// 高分屏降档和恢复。只在此页的脚本副本内控制时钟和档位，不改站点对外接口。
const resolution = async () => {
  const { p, x, errors } = await open({viewport:{width:2048,height:1280}, deviceScaleFactor:1.25});
  await p.route('**/js/voyage.js', async route => {
    const source = readFileSync(join(ROOT,'js/voyage.js'),'utf8');
    const hook = `
      window.icePar = (a,spin,r,h) => globePar(GLOBES.uranus,a,spin,r,{h:h,N:1024});
      window.checkResolution = function () {
        // 模拟两批同名分片交错到达。先退回上次的迟到分片，再拼四段新画面。
        const loading = orbs.uranus = {id:'uranus',loadId:41,backup:setTimeout(()=>{},10000)};
        const timer = loading.backup;
        heard({data:{decoding:'uranus',loadId:40}});
        const ignored = !loading.decoding && loading.backup===timer;
        heard({data:{decoding:'uranus',loadId:41}});
        const delayed = loading.decoding && loading.backup!==timer;
        heard({data:{ready:'uranus'}});
        const priority = ignored && delayed && !loading.backup && loading.ready;
        var freed = 0, o = orbs.uranus = { id:'uranus', tag:12, parts:4, got:[], ws:[1,2,3,4],
          sent:performance.now()-24, busy:true, asked:300, askedSpin:17 };
        heard({data:{id:'uranus',tag:11,bmp:{close:function(){freed++}}}});
        var stale = freed === 1 && !o.got.length && o.busy;
        [2,0,3,1].forEach(function(y) {
          var part = sheet(4,1); part.close = function(){freed++;};
          heard({data:{id:'uranus',tag:12,y:y,bmp:part,ms:22}});
        });
        var joined = !o.busy && o.n===1 && freed===5 && o.spin===17 &&
          Math.abs(o.ms - (performance.now()-o.sent)) < 8;
        delete orbs.uranus;
        var sampled = [], reloads = 0;
        gpu = {}; tier = 2; dropped = -20000;
        resize();
        var full = [W*D,H*D], capped = scaleFor(3840,2160);
        gpu = null;
        var cpu = scaleFor(W,H);
        compact = true;
        var economy = scaleFor(W,H);
        compact = false; gpu = {};
        var oldWake = wake; wake = function () { reloads++; };
        function run(frames, flying, cost) {
          for (var i = 0; i < frames; i++) recover(1/60, cost, flying);
          sampled.push(tier);
        }
        run(340,true,5); run(340,false,16); run(180,false,5); run(125,false,5); run(330,false,5);
        var desktopReloads = reloads;
        tier = 2; small = true; dropped = -20000; calmFor = 0;
        for (var j = 0; j < 80; j++) recover(1/15, 4, false);
        wake = oldWake;
        var mobileTier = tier;
        small = false;
        var primed, shown = 0;
        clock = 10; info = {data:{}};
        images[poster('moon')] = {img:canvas};
        poster0 = function () { shown++; };
        gpu = {meter:{cost:150}, ready:function(){return true;}, sets:{moon:{a:{o:{R:60}}}},
          develop:function(id,p){primed=p;return true;}};
        trip = {to:{id:'moon'}};
        var docked = place('moon');
        solid('moon',docked.x,docked.y,docked.s*.25,1,30,0);
        var landing = primed.a === 0 && Math.abs(primed.R - docked.s * 10 * D / GLOBES.moon.w) < 1;
        trip = null;
        solid('moon',docked.x,docked.y,docked.s,1,0,0);
        return {priority:priority,stale:stale,joined:joined,full:full,cpu:cpu,economy:economy,capped:capped,tiers:sampled,reloads:desktopReloads,mobileTier:mobileTier,landing:landing,shown:shown};
      };`;
    await route.fulfill({contentType:'text/javascript',body:source.replace('  start();',hook)});
  });
  await p.goto(B.url + '/', {waitUntil:'load'});
  await p.waitForFunction(()=>window.checkResolution);
  const q = await p.evaluate(()=>window.checkResolution());
  ok('天王星下载完成后优先解码大图，旧请求不影响回退计时',q.priority,JSON.stringify(q));
  ok('后台绘制：忽略上一趟的迟到分片，按完整一帧的实际耗时和角度更新', q.stale && q.joined, JSON.stringify(q));
  ok('显卡慢时按到站尺寸预绘，远景小图不接替高清停靠图', q.landing && q.shown === 2, JSON.stringify(q));
  ok('手机待机限帧时仍能恢复画质', q.mobileTier === 1, JSON.stringify(q));
  ok('后台绘制：先保留屏幕分辨率，持续超载后允许降低画布尺寸', q.cpu === 1.25 && q.economy === 1, JSON.stringify(q));
  ok('高分屏：125% 缩放保留物理像素，超大画布限制开销', q.full.join() === '2560,1600' && q.capped === 1, JSON.stringify(q));
  ok('连续稳定后只升一档，飞行和重负载期间不升档', q.tiers.join() === '2,2,2,1,1' && q.reloads === 1 && !errors.length, JSON.stringify(q)+errors.join());
  // 用真实贴图分别启用和关闭高度上界。包含飞行视角、临边冰峰、非整数半径和分片。
  const diffs = await p.evaluate(async () => {
    const worker = new Worker('/js/globe.js');
    const send = msg => new Promise((resolve,reject) => {
      const timeout = setTimeout(()=>reject(new Error('等待天王星超时')),30000);
      worker.onmessage = ({data}) => {
        clearTimeout(timeout);
        if (data.fail) reject(new Error(data.why));
        else resolve(data);
      };
      worker.onerror = event => { clearTimeout(timeout); reject(new Error(event.message)); };
      worker.postMessage(msg);
    });
    try {
      const {uranus:{h}} = await (await fetch('/img/voyage/globe.json')).json();
      await send({op:'load',id:'uranus',N:1024,cyan:true,thr:Math.round(.012*255/(h[1]-h[0])),
        c:'/img/voyage/uranus-c.webp',g:'/img/voyage/uranus-g.webp'});
      let tag=0, different=0;
      for (const [a,spin,r,y0] of [[0,0,516.129,0],[0,90,315,0],[-25,148,145,37],[22,270,96,0]]) {
        const size=Math.ceil(r*1.18)*2, par=window.icePar(a,spin,r,h);
        if (par[60]!==1) throw new Error('天王星未启用高度上界');
        const canvas=document.createElement('canvas');
        canvas.width=size; canvas.height=size-y0;
        const ctx=canvas.getContext('2d',{willReadFrequently:true});
        ctx.globalCompositeOperation='copy';
        async function pixels() {
          const {bmp}=await send({op:'draw',id:'uranus',par,size,y0,tag:++tag});
          ctx.drawImage(bmp,0,0); bmp.close();
          return new Uint32Array(ctx.getImageData(0,0,size,size-y0).data.buffer);
        }
        const fast=await pixels();
        par[60]=0;
        const full=await pixels();
        if (!full.some(v=>v)) throw new Error('球面为空');
        for (let i=0;i<full.length;i++) if (full[i]!==fast[i]) different++;
      }
      return different;
    } finally { worker.terminate(); }
  });
  ok('天王星四种视角和尺寸逐像素一致', diffs===0 && !errors.length, diffs+' 个不同像素 '+errors.join());
  await x.close();
};

// 使用测试留言，不对真实后台发请求。
const postcards = async () => {
  const { p, x, errors } = await open({viewport:{width:390,height:844},reducedMotion:'reduce'});
  await p.goto(B.url+'/board/',{waitUntil:'load'}); await p.waitForSelector('.pk-host');
  const result = await p.evaluate(async () => {
    const mount=document.createElement('div'), items=Array.from({length:12},(_,i)=>({nick:'测试',text:String(i),date:'2026.01.01',id:String(i),re:[]}));
    document.querySelector('.page-content').append(mount);
    let accept, calls=0;
    const k=AwayBoard.make(mount,items,{still:true,manual:true,post:()=>{calls++;return new Promise(done=>{accept=done;});}});
    const rows=()=>k.cards.map(c=>c.d.text).join(), start=rows();
    const lengths = [k.wr.$who, k.wr.$ta, ...k.cards[0].$rf.querySelectorAll('input')].map(field => {
      field.value = '🌏'.repeat(121);
      field.dispatchEvent(new Event('input', { bubbles: true }));
      return [...field.value].length;
    });
    k.wr.$ta.value='新留言'; k.wr.$who.value='测试'; k.typed();
    const sent=k.send(); await k.send(); const pending=rows();
    accept(); await sent; k.step(16);
    const after=rows(), card=k.cards[0]; k.toggle(0);
    const fields=card.$rf.querySelectorAll('input');
    fields[0].value='测试';fields[1].value='回信';const replied=k.reply(card);accept();await replied;
    const reply=card.d.re[0].wait && items.every(v=>!v.re.length);
    const result={start,pending,after,reply,calls,lengths,dom:mount.querySelectorAll('.pk-c').length,wait:k.cards[7].d.wait};
    k.kill(); return result;
  });
  ok('留言板：名字、留言、回信的表情字数与后台一致', result.lengths.join() === '16,120,16,60', JSON.stringify(result.lengths));
  ok('留言板：仅最近八张，未收到回执不插卡，连点不重复，回信不污染原数据',
    result.start==='4,5,6,7,8,9,10,11' && result.start===result.pending && result.after==='5,6,7,8,9,10,11,新留言' &&
    result.calls===2 && result.dom===8 && result.wait && result.reply && !errors.length, JSON.stringify(result)+errors.join());
  await x.close();
};

// 首页原列表保持不变。核对轨道显示的标题、日期和链接，检查降级与跨页恢复。
const home = async () => {
  for (const [w, h] of [[1280, 800], [390, 844]]) {
    const { p, x, errors } = await open({ viewport: { width: w, height: h }, reducedMotion: 'reduce' });
    await p.goto(B.url + '/', { waitUntil: 'load' });
    await p.waitForSelector('.oh-stage');
    const mismatch = await p.evaluate(async () => {
      const list = [...document.querySelectorAll('.index-card')], ticks = [...document.querySelectorAll('.oh-jumps button')], bad = [];
      if (list.length !== ticks.length) return ['数量'];
      for (const [i, b] of ticks.entries()) {
        b.click(); await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
        const a = document.querySelector('.oh-copy a'), t = document.querySelector('.oh-copy time'), orig = list[i].querySelector('.index-header a');
        const r = a.getBoundingClientRect(), f = a.querySelector('svg').getBoundingClientRect();
        if (a.href !== orig.href || a.textContent !== orig.textContent.trim() || t.dateTime !== list[i].querySelector('time').textContent.trim() ||
            !b.hasAttribute('aria-current') || r.left < 0 || r.right > innerWidth || f.top - r.top > 16 ||
            t.getBoundingClientRect().bottom > document.querySelector('.oh-nav').getBoundingClientRect().top) bad.push(i + 1);
      }
      return bad;
    });
    ok('首页：' + w + ' 宽的轨道与原文章逐篇一致', !mismatch.length && !errors.length, [...mismatch, ...errors].join('、'));
    await p.locator('.oh-jumps button').first().click(); await p.waitForSelector('.oh-jumps button:first-child[aria-current]');
    const y = await p.evaluate(() => scrollY);
    await p.keyboard.press('ArrowRight'); await p.waitForSelector('.oh-jumps button:nth-child(2)[aria-current]');
    const second = await p.evaluate(() => [scrollY, document.querySelector('.oh-copy a').href]);
    await p.locator('.oh-copy a').click(); await p.waitForURL(second[1]); await p.waitForSelector('.oh-stage', {state:'detached'});
    await p.goBack(); await p.waitForSelector('.oh-jumps button:nth-child(2)[aria-current]');
    ok('首页：' + w + ' 宽时，打开文章后退回原位置', second[0] > y && await p.evaluate(top => Math.abs(scrollY-top)<2 && document.querySelectorAll('.oh-stage').length === 1, second[0]) && !errors.length, errors.join());
    await x.close();
  }
  for (const missing of ['css/pages.css','js/pages.js']) {
    const {p,x} = await open();
    await x.route('**/' + missing, route => route.abort()); await p.goto(B.url + '/', { waitUntil:'load' });
    await p.waitForSelector('html.voyage-on');
    ok('首页：' + missing + ' 加载失败时仍显示原列表', await p.evaluate(() => !document.querySelector('.oh-stage') && !!document.querySelector('.index-card')?.offsetHeight));
    await x.close();
  }
};
// 发布后各个资源的缓存可能先后更新。旧版接口不能让动画抛错或原文章消失。
const compatibility = async () => {
  const {p,x,errors} = await open({viewport:{width:640,height:400}});
  await x.route('**/css/pages.css', r=>r.fulfill({contentType:'text/css',body:'.ap-ui { display:block; }'}));
  await x.route('**/js/planet.js', r=>r.fulfill({contentType:'text/javascript',body:'window.AwayPlanet={create(){return {ready(){return true}}}};'}));
  await p.goto(B.url + '/', {waitUntil:'load'});
  const fallback = await p.waitForFunction(()=>window.AwayVoyage?.state().gpu === -1 &&
    AwayVoyage.state().live.some(id=>/^earth(-s)?$/.test(id)),null,{timeout:20000}).catch(()=>null);
  ok('渲染脚本版本不兼容时切到后台线程', !!fallback && !errors.length, errors.join());
  ok('旧样式仍在缓存时只显示原列表', await p.evaluate(()=>!document.querySelector('.oh-stage') &&
    !document.documentElement.classList.contains('oh-on') && !!document.querySelector('.index-card')?.offsetHeight));
  await p.emulateMedia({reducedMotion:'reduce'});
  await p.goto(B.url + '/archives/2022/', {waitUntil:'load'});
  await p.waitForSelector('.co-archive .co-item');
  const fits = () => p.evaluate(()=>{
    const end = document.querySelector('.co-year').getBoundingClientRect().bottom;
    const nav = document.querySelector('.co-foot').getBoundingClientRect().top;
    const rows = [...document.querySelectorAll('.co-item span')].map(n=>n.getBoundingClientRect());
    return rows.length && rows.every(r=>r.top >= end && r.bottom <= nav && r.left >= 0 && r.right <= innerWidth);
  });
  const first = await fits();
  await p.locator('.co-foot a').filter({hasText:'2023'}).click();
  await p.waitForFunction(()=>document.querySelector('.co-year')?.textContent==='2023');
  await p.waitForSelector('.co-archive .co-item');
  ok('横屏归档切换年份，文章与年份、导航互不遮挡', first && await fits() && !errors.length, errors.join());
  await x.close();
};
// 短屏菜单和标签详情。用真实的触摸事件测入口，用控件边界测文字能否点到。
const compactPages = async () => {
  const {p,x,errors} = await open({viewport:{width:740,height:360},isMobile:true,hasTouch:true,reducedMotion:'reduce'});
  const fetched = [];
  p.on('request', r=>{ if (/\/(jupiter|ice)-.*-s\.webp$/.test(r.url())) fetched.push(r.url()); });
  await p.addInitScript(()=>{
    const clear=CanvasRenderingContext2D.prototype.clearRect;
    window.coDraws=0;
    CanvasRenderingContext2D.prototype.clearRect=function(...args){
      if(this.canvas.matches('.co > canvas')) window.coDraws++;
      return clear.apply(this,args);
    };
  });
  await p.goto(B.url + '/categories/');
  await p.waitForSelector('.co-category');
  await p.evaluate(()=>document.fonts.ready.then(()=>true));
  await p.waitForFunction(()=>window.coDraws>0);
  await p.waitForTimeout(550);
  const frozen=await p.evaluate(()=>window.coDraws);
  await p.waitForTimeout(650);
  ok('减少动态效果时静置不重画栏目',await p.evaluate(()=>window.coDraws)===frozen);
  const menu = async () => { await p.tap('#navbar-toggler-btn'); await p.waitForSelector('.navbar-collapse.show'); };
  const repeat = () => p.evaluate(()=>{
    const a=document.querySelector('#navbar a[href="/tags/"]');
    for(let i=0;i<4;i++) a.dispatchEvent(new MouseEvent('mouseover',{bubbles:true}));
  });
  await menu();
  ok('短屏菜单所有栏目、搜索和主题开关都在屏内', await p.evaluate(()=>
    [...document.querySelectorAll('#navbar .nav-link')].every(n=>{
      const r=n.getBoundingClientRect();
      return r.top>=0 && r.bottom<=innerHeight && r.height>=43 && r.left>=0 && r.right<=innerWidth;
    })));
  await repeat();
  await p.tap('#navbar a[href="/categories/"]');
  await p.waitForSelector('#navbarSupportedContent',{state:'hidden',timeout:3000});
  ok('点击当前栏目可收起菜单，减少动态效果时不预取实时贴图', !fetched.length);
  await p.emulateMedia({reducedMotion:'no-preference'});
  const resume=await p.evaluate(()=>window.coDraws);
  await p.waitForFunction(n=>window.coDraws>=n+3,resume,{timeout:3000});
  await menu(); await repeat();
  await p.waitForTimeout(300);
  ok('同一入口重复悬停只预取一份贴图',fetched.length>0 && fetched.length===new Set(fetched).size, fetched.join());
  await p.keyboard.press('Escape');
  await p.waitForSelector('#navbarSupportedContent',{state:'hidden',timeout:3000});
  await p.emulateMedia({reducedMotion:'reduce'});
  await menu(); await p.tap('#navbar a[href="/tags/"]');
  await p.waitForSelector('.co-tags .co-foot a');
  await p.locator('.co-foot a').filter({hasText:'感想'}).tap();
  await p.waitForSelector('.co-list a');
  for (const [width,height] of [[740,360],[320,568],[390,844]]) {
    await p.setViewportSize({width,height});
    await p.waitForTimeout(650);
    const good = await p.evaluate(()=>{
      const nodes=[...document.querySelectorAll('.co-tag')].filter(n=>getComputedStyle(n).visibility==='visible');
      const list=document.querySelector('.co-list').getBoundingClientRect();
      return nodes.length && nodes.every(n=>n.getBoundingClientRect().bottom<=list.top+1) &&
        list.bottom<=document.querySelector('.co-foot').getBoundingClientRect().top && document.documentElement.scrollWidth===innerWidth;
    });
    ok('标签、文章与导航互不遮挡 '+width+'×'+height,good && !errors.length,errors.join());
  }
  await p.goto(B.url+'/voyage/');
  await p.waitForSelector('.hc-live');
  ok('减少动态效果时直接显示完整标题，回顶按钮不遮住首屏',await p.evaluate(()=>{
    const title=document.getElementById('subtitle');
    return title.textContent.trim()===title.title && !document.querySelector('.typed-cursor') &&
      getComputedStyle(document.querySelector('#scroll-top-button')).visibility==='hidden';
  }));
  await p.keyboard.press('Control+/');
  const focused=await p.waitForSelector('#local-search-input:focus',{timeout:3500}).catch(()=>null);
  ok('键盘快捷键打开站内搜索并聚焦输入框',!!focused && !errors.length,errors.join());
  await x.close();
};

// 正常打开、首查抢在数据前面、反复开关、网络失败和恢复。保留真实的模态框与搜索入口。
const search = async () => {
  for (const failFirst of [false, true]) {
    const {p,x,errors} = await open({reducedMotion:'reduce'});
    let requests = 0, release;
    const waiting = new Promise(resolve => { release = resolve; });
    await x.route('**/local-search.xml',async route=>{
      const n=++requests;
      await waiting;
      if (failFirst && n===1) return route.abort();
      return route.continue();
    });
    await p.goto(B.url+'/');
    const openSearch=async()=>{
      await p.keyboard.press('Control+/');
      await p.waitForSelector('#local-search-input:focus',{timeout:5000});
    };
    await openSearch();
    const input=p.locator('#local-search-input'), hits=p.locator('.search-list-title');
    await input.fill('电影');
    release();
    if (failFirst) {
      await p.locator('#local-search-result button').click({timeout:5000});
      await hits.first().waitFor({timeout:5000});
      ok('搜索：请求失败可直接重试，不丢失关键词',requests===2 && await input.inputValue()==='电影' && !errors.length,errors.join());
      await x.close();
      continue;
    }
    await hits.first().waitFor({timeout:5000});
    ok('搜索：索引未到时输入的关键词也会生效',await hits.first().innerText()==='电影票根博物馆');
    for (let i=0;i<4;i++) {
      await p.keyboard.press('Escape');
      await p.waitForSelector('#modalSearch',{state:'hidden'});
      await openSearch();
    }
    await p.evaluate(()=>{
      window.searchWrites=0;
      new MutationObserver(records=>records.forEach(r=>{
        for(const node of r.addedNodes) if(node.classList?.contains('search-list-title')) window.searchWrites++;
      })).observe(document.querySelector('#local-search-result'),{childList:true});
    });
    await input.fill('电影');
    await hits.first().waitFor({timeout:5000});
    ok('搜索：打开五次仍只取一次索引，每次输入只写一份结果',requests===1 && await p.evaluate(()=>window.searchWrites===1));
    await input.fill('<a href');
    ok('搜索：代码片段显示原来的尖括号，不插入可点击的 HTML',await p.evaluate(()=>
      [...document.querySelectorAll('.search-list-content')].some(n=>n.textContent.includes('<a href')) &&
      !document.querySelector('.search-list-content a')));
    let misses=[];
    for (const word of ['+','?','[','(','*','-']) {
      await input.fill(word);
      if (!await hits.count() || !await p.evaluate(t=>[...document.querySelectorAll('.search-word')].some(n=>n.textContent===t),word)) misses.push(word);
    }
    await input.fill('bs4 xpath');
    ok('搜索：编程符号按字面匹配，支持多个关键词',!misses.length && await hits.count()===1 && !errors.length,misses.join()+errors.join());
    await hits.first().click();
    await idle(p);
    await p.waitForSelector('.post-content');
    await p.goBack();
    await p.waitForSelector('.index-card',{state:'attached'});
    await idle(p);
    await openSearch();
    ok('搜索：进入结果再后退，搜索框可再次打开，关键词已清空',await input.inputValue()==='' && !await hits.count() && requests===1 && !errors.length,errors.join());
    await x.close();
  }
};

const only = process.env.ONLY && process.env.ONLY.split(','), jobs = { compare, degrade, radio, tickets, board, frame, journey, journeyElse, planets }, heavy = { headings, layout, guestLoading, shipFrames, skin, historySync, guestPages, signal, navigate, slow, columns, paper, living, lowland, graphics, resolution, postcards, home, compatibility, compactPages, search };
const queue = Object.keys(jobs).filter((k) => !only || only.includes(k)); await Promise.all([0, 1, 2, 3].map(async () => { while (queue.length) await jobs[queue.shift()](); })); // 同时最多四组，再多就互相拖慢、误报超时
for (const k of Object.keys(heavy)) if (!only || only.includes(k)) await heavy[k](); // 实时渲染吃 CPU；navigate 和 slow 要量时间；paper 要连算三年多的报纸，会把这个脚本占住二十多秒，别的组等不到回应就会误报超时。都放在最后一项一项跑
await browser.close(); A.s.close(); B.s.close(); rmSync(old, { recursive: true, force: true });
console.log(bad ? `\n${bad} 项没通过` : '\n全部通过'); process.exit(bad ? 1 : 0);

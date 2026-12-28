/*
 * 栏目换装：电影票根博物馆 → 一部电影一张票；歌词集 → 深空电台（日期就是频率，一首歌一个台）；航程 → 一把从建站画到今天的尺子。
 * 前两篇只搬动和包裹原有节点，不改一个字；格式认不出来、样式没加载到、没有脚本时，看到的都是原页面。
 * 标签、归档、分类、talking、关于的排版在 js/columns.js、css/columns.css。
 * 星球电台和日报是单独的两页，代码在 js/radio.js、css/radio.css，这里只负责换页时叫它。
 * 首页从原文章卡提取标题、日期和链接。留言板在 js/board.js。两者的样式都在 css/pages.css。
 * 由 js/cyberpunk.js 加载；站内换页后 js/voyage.js 再调用一次 AwayPages.run()。
 */
(function () {
  'use strict';
  var CJK = /[\u3400-\u9fff]/;
  function el(tag, cls, kids) { var n = document.createElement(tag); if (cls) { n.className = cls; } (kids || []).forEach(function (k) { n.appendChild(k); }); return n; }
  // 把若干段落拆成一行一行（按 <br> 断），每行是一组原节点
  function linesOf(nodes) {
    var out = [];
    nodes.forEach(function (p) {
      if (p.nodeName !== 'P') { return; }
      var cur = [];
      Array.prototype.slice.call(p.childNodes).forEach(function (n) {
        if (n.nodeName === 'BR') { out.push(cur); cur = []; } else if (n.nodeType !== 3 || n.nodeValue.trim()) { cur.push(n); }
      });
      if (cur.length) { out.push(cur); }
    });
    return out.filter(function (l) { return l.length; });
  }
  function plain(nodes) { return nodes.every(function (n) { return n.nodeName === 'P'; }); } // 夹了列表、引用、代码块就不换装，免得漏掉内容
  function textOf(line) { return line.map(function (n) { return n.textContent; }).join('').trim(); }
  // 按标题切块：标题 + 它后面到下一个标题之前的兄弟节点
  function blocks(body, tag, stop) {
    return Array.prototype.slice.call(body.querySelectorAll(tag)).map(function (h) {
      var rest = [], n = h.nextElementSibling;
      while (n && !stop.test(n.nodeName)) { rest.push(n); n = n.nextElementSibling; }
      return { h: h, rest: rest };
    });
  }

  function txt(tag, cls, t) { var n = el(tag, cls); n.textContent = t; return n; }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  var still = matchMedia('(prefers-reduced-motion: reduce)'), alive = [], PAPER = '#0a151d', PTS = 72;
  // 只在元素露在屏幕里、页面在前台时逐帧运行；换页后元素不在文档里就自动停
  function loop(node, step) {
    var on = false, raf = 0, last = 0;
    function tick(t) { raf = 0; if (!on || document.hidden || !node.isConnected) { return; } step(Math.min(50, t - (last || t)), t); last = t; raf = requestAnimationFrame(tick); }
    function wake() { if (on && !raf && !document.hidden) { last = 0; raf = requestAnimationFrame(tick); } }
    var io = new IntersectionObserver(function (e) { on = e[e.length - 1].isIntersecting; wake(); }, { rootMargin: '80px' });
    io.observe(node); document.addEventListener('visibilitychange', wake);
    alive.push(function () { on = false; io.disconnect(); document.removeEventListener('visibilitychange', wake); });
  }

  // 目录插件按标题的位置猜“读到哪了”，标题包进别的盒子后会猜错，这里按 pick() 给出的标题 id 改回来
  function idIn(h) { return decodeURIComponent((h || '').replace(/^#/, '')); }
  function tocMark(pick) {
    var list = document.getElementById('toc-body');
    if (!list) { return function () {}; }
    function fix() {
      var id = pick(), links = Array.prototype.slice.call(list.querySelectorAll('.tocbot-link')), want = id && links.filter(function (a) { return idIn(a.getAttribute('href')) === id; })[0];
      if (!want || want.classList.contains('tocbot-active-link')) { return; }
      links.forEach(function (a) { a.classList.toggle('tocbot-active-link', a === want); a.parentNode.classList.toggle('is-active-li', a === want); });
      Array.prototype.forEach.call(list.querySelectorAll('.tocbot-is-collapsible'), function (l) { l.classList.toggle('tocbot-is-collapsed', !l.contains(want)); });
    }
    var mo = new MutationObserver(fix); mo.observe(list, { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] }); alive.push(function () { mo.disconnect(); });
    return fix;
  }
  // 点目录：to(id) 给出要滚到的盒子，给不出就照原来的走
  function tocJump(to) {
    function go(e) {
      var a = e.target.closest && e.target.closest('a[href^="#"]'), n = a && to(idIn(a.getAttribute('href'))); if (!n) { return; }
      e.preventDefault(); e.stopPropagation(); history.replaceState(history.state, '', a.getAttribute('href')); n.scrollIntoView({ behavior: still.matches ? 'instant' : 'smooth' });
    }
    document.addEventListener('click', go, true); alive.push(function () { document.removeEventListener('click', go, true); });
  }

  // 电影票根博物馆：一部电影一张票，票面是一张合成插画（img/film/ 下，一部一张），跟着鼠标或滚动轻微移动
  var ART = [[/流浪地球/, 'earth'], [/满江红/, 'river'], [/银河护卫队/, 'galaxy'], [/蜘蛛侠/, 'spider'], [/奥本海默/, 'atom', ' ap-mono']]; // 第三项是票面的附加样式
  var SEEN = /^(观于)\s*(\d{4}\.)\s*(\d.*)$/; // 每部电影都要有这一行，它印在副券上
  function films(body) {
    var bs = blocks(body, 'h2', /^H[12]$/), cards = [];
    if (!bs.length || !bs.every(function (b) { return plain(b.rest) && linesOf(b.rest).some(function (l) { return SEEN.test(textOf(l)); }); })) { return; }
    body.classList.add('ap-films');
    bs.forEach(function (b) {
      var shots = [], text = el('div', 'ap-text'), stub = el('div', 'ap-stub'), art = ART.filter(function (a) { return a[0].test(b.h.textContent); })[0];
      linesOf(b.rest).forEach(function (l) {
        var img = l.length === 1 && (l[0].nodeName === 'IMG' ? l[0] : l[0].querySelector && l[0].querySelector('img')), t = textOf(l);
        if (img) { shots.push(l[0]); return; }
        var m = SEEN.exec(t);
        if (m) {
          var s = el('p', 'ap-stamp');
          m.slice(1).forEach(function (x) { s.appendChild(txt('span', '', x.trim())); }); stub.appendChild(s); return;
        }
        text.appendChild(el('p', /^\d{4}\s\S{1,8}$/.test(t) ? 'ap-when' : /^\d\.\D/.test(t) ? 'ap-sub' : /^“.*”$/.test(t) ? 'ap-quote' : '', l));
      });
      var raw = el('div', 'ap-raw', shots), card = el('section', 'ap-ticket'), main = el('div', 'ap-main', [b.h]), pass = el('div', 'ap-pass', [main, stub]);
      b.rest[0].parentNode.insertBefore(card, b.rest[0]); b.rest.forEach(function (p) { p.remove(); });
      if (art) {
        raw.hidden = true; // 原照片留在页面里但不显示；去掉懒加载标记，否则站内换页时会被当成“已经看到”而全部下载
        Array.prototype.forEach.call(raw.querySelectorAll('img'), function (i) { i.removeAttribute('lazyload'); });
        var pic = el('a', 'ap-art ap-ui' + (art[2] || '')), src = '/img/film/' + art[1]; pic.href = src + '.webp'; pic.setAttribute('data-fancybox', 'ap-film'); pic.setAttribute('aria-label', '看大图');
        var im = el('img', 'ap-film'); im.alt = '《' + b.h.textContent.replace(/[《》]/g, '').trim() + '》插画'; im.loading = 'lazy'; im.decoding = 'async'; im.onerror = function () { im.remove(); pic.removeAttribute('href'); pic.removeAttribute('data-fancybox'); }; im.src = src + '.webp'; pic.appendChild(im); // 图还没到位时留一块空票面，版面不跳
        pic.appendChild(el('i', 'ap-foil')); pic.appendChild(el('i', 'ap-glare')); main.appendChild(pic); tilt(pass);
      }
      stub.appendChild(el('i', 'ap-seal')); card.appendChild(pass); card.appendChild(raw); card.appendChild(text); cards.push({ id: b.h.id, n: card });
    });
    function find(id) { return (cards.filter(function (c) { return id && c.id === id; })[0] || {}).n; }
    tocMark(function () { var at = cards[0], line = Math.min(300, window.innerHeight * .4); cards.forEach(function (c) { if (c.n.getBoundingClientRect().top < line) { at = c; } }); return at.id; }); // 票升到屏幕上部就算读到它了
    tocJump(find); var open = find(idIn(window.location.hash)); if (open) { open.scrollIntoView({ behavior: 'instant' }); }
  }
  // 票面倾斜：电脑跟鼠标，手机跟滚动位置
  function tilt(p) {
    var tx = 0, ty = 0, x = 0, y = 0, h = 0, th = 0, shown = '';
    if (still.matches) { return; }
    p.addEventListener('pointermove', function (e) { if (e.pointerType === 'touch') { return; } var r = p.getBoundingClientRect(); tx = clamp((e.clientX - r.left) / r.width * 2 - 1, -1, 1); ty = clamp((e.clientY - r.top) / r.height * 2 - 1, -1, 1); th = 1; });
    p.addEventListener('pointerleave', function () { th = 0; });
    loop(p, function (dt) {
      if (!th) { var r = p.getBoundingClientRect(); ty = clamp((r.top + r.height / 2 - innerHeight / 2) / innerHeight * 1.5, -1, 1); tx = -ty * .55; }
      var k = 1 - Math.exp(-dt / 140); x += (tx - x) * k; y += (ty - y) * k; h += (th - h) * k;
      var v = x.toFixed(3) + '|' + y.toFixed(3) + '|' + h.toFixed(2); if (v === shown) { return; } shown = v;
      p.style.setProperty('--x', x.toFixed(3)); p.style.setProperty('--y', y.toFixed(3)); p.style.setProperty('--h', h.toFixed(2));
    });
  }

  // 歌词集 → 深空电台：日期就是频率，一首歌一个台；每条山脊由那句歌词的字母算出来
  function ridgeOf(t, max) { // 一句歌词 → PTS 个高度
    var n = PTS, out = new Float32Array(n), w = clamp(t.length / max, .30, 1) * .86, i, j;
    for (i = 0; i < t.length; i++) {
      var c = t.charCodeAt(i), a = /\s/.test(t[i]) ? 0 : .22 + ((c * 37 + i * 11) % 29) / 29, q = (.5 - w / 2 + w * (i + .5) / t.length) * n, s = Math.max(1.05, w * n / t.length * .62);
      for (j = Math.max(0, Math.floor(q - s * 3)); j < Math.min(n, q + s * 3); j++) { out[j] += a * Math.exp(-(j - q) * (j - q) / (2 * s * s)); }
    }
    for (i = 0; i < n; i++) { var u = Math.abs(i / n - .5) / (w / 2); out[i] = out[i] / 1.5 * Math.pow(Math.max(0, 1 - u * u), .55); }
    return out;
  }
  var ARCH = []; for (var ai = 0; ai < PTS; ai++) { ARCH.push(Math.sin(Math.PI * ai / (PTS - 1))); }
  var GLYPH = '▖▗▘▙▚▛▜▝▞▟░▒/\\<>+=:·';
  function garble(t) { return t.replace(/\S/g, function () { return GLYPH[Math.random() * GLYPH.length | 0]; }); }
  function lyrics(body) {
    var bs = blocks(body, 'h3', /^H[123]$/);
    if (!bs.length || !bs.every(function (b) { return plain(b.rest) && linesOf(b.rest).some(function (l) { return /^——/.test(textOf(l)); }); })) { return; }
    body.classList.add('ap-lyrics');
    var air = el('div', 'ap-air'), first = bs[0].h.previousElementSibling, songs = [], year = null;
    if (!first || first.nodeName !== 'H2') { first = bs[0].h; } first.parentNode.insertBefore(air, first);
    bs.forEach(function (b) {
      var words = el('div', 'ap-words'), note = el('div', 'ap-note'), signed = false, pair = null, lastEn = null, date = '', pairs = [];
      linesOf(b.rest).forEach(function (l) {
        var t = textOf(l);
        if (/^——/.test(t)) { signed = true; words.appendChild(el('p', 'ap-by', l)); return; }
        if (signed) {
          var m = /^\s*(\d{1,2}\.\d{1,2})(\s*[：:]?\s*)/.exec(l[0].nodeType === 3 ? l[0].nodeValue : ''), p = el('p', '', l);
          if (m) { date = m[1]; note.appendChild(el('p', 'ap-date', [txt('span', '', m[1]), txt('span', 'ap-sep', m[2])])); l[0].nodeValue = l[0].nodeValue.slice(m[0].length); }
          note.appendChild(p); return;
        }
        var zh = CJK.test(t);
        if (!zh && lastEn) { lastEn.appendChild(document.createTextNode(' ')); l.forEach(function (n) { lastEn.appendChild(n); }); return; } // 英文一句被断成两行的，接回一行显示
        if (!pair || !zh || pair.zh) { pair = el('div', 'ap-pair'); pair.zh = false; words.appendChild(pair); pairs.push(pair); }
        var p2 = el('p', zh ? 'ap-zh' : 'ap-en', l); pair.appendChild(p2); if (zh) { pair.zh = true; } lastEn = zh ? null : p2;
      });
      if (b.h.previousElementSibling && b.h.previousElementSibling.nodeName === 'H2') { year = b.h.previousElementSibling; air.appendChild(year); }
      var card = el('section', 'ap-song', [b.h, words, note]); b.rest.forEach(function (p) { p.remove(); }); air.appendChild(card);
      var ls = []; pairs.forEach(function (q, k) { Array.prototype.forEach.call(q.children, function (c) { ls.push([c.textContent.trim(), k]); }); });
      var max = Math.max.apply(null, ls.map(function (q) { return q[0].length; }).concat(24));
      songs.push({ card: card, h: b.h, year: year, date: date, pairs: pairs, ridges: ls.map(function (q) { return [ridgeOf(q[0], max), q[1]]; }), name: textOf([b.h]).replace(/[《》]/g, '').trim() });
    });
    radio(body, air, songs);
  }
  // 波形颜色跟着月份走：冬天偏蓝，春天青绿，夏天琥珀，秋天橙红
  var SEASON = [[122, 176, 255], [128, 200, 255], [119, 236, 232], [119, 245, 210], [150, 236, 160], [214, 232, 132], [255, 214, 122], [255, 194, 112], [255, 168, 100], [255, 138, 104], [226, 138, 168], [168, 150, 236]];
  function radio(body, air, songs) {
    var N = songs.length, box = el('div', 'ap-radio ap-ui'), scope = el('div', 'ap-scope'), cv = el('canvas'), freq = txt('div', 'ap-freq', ''), band = txt('div', 'ap-band', ''), dial = el('div', 'ap-dial'), strip = el('div', 'ap-strip'), keys = el('div', 'ap-keys');
    [cv, freq, band].forEach(function (n) { n.setAttribute('aria-hidden', 'true'); scope.appendChild(n); });
    songs.forEach(function (s, i) { var b = el('div', 'ap-st', [txt('b', '', s.date), txt('span', '', s.name)]); if (!i || songs[i - 1].year !== s.year) { b.setAttribute('data-year', s.year ? s.year.textContent.trim() : ''); } b.style.setProperty('--i', i); strip.appendChild(b); });
    dial.appendChild(strip); dial.appendChild(el('i', 'ap-needle')); dial.tabIndex = 0; dial.setAttribute('role', 'slider'); dial.setAttribute('aria-label', '调频刻度'); dial.setAttribute('aria-valuemin', 1); dial.setAttribute('aria-valuemax', N);
    function key(t, fn) { var b = txt('button', '', t); b.type = 'button'; b.addEventListener('click', fn); keys.appendChild(b); return b; }
    var pos = 0, vel = 0, goal = 0, now = -1, line = -1, held = null, moved = 0, auto = false, all = false, hold = 0, settle = 0, lit = 0, slow = 16, W = 0, H = 0, ctx = cv.getContext('2d');
    key('上一首', function () { setAuto(false); tune(goal - 1); }); var bAuto = key('自动搜台', function () { setAuto(!auto); if (auto) { tune(goal + 1); } }); key('下一首', function () { setAuto(false); tune(goal + 1); });
    var bAll = key('展开全部', function () { setAll(!all); }); bAll.className = 'ap-k-all';
    [scope, dial, keys].forEach(function (n) { box.appendChild(n); });
    var wrap = el('div', 'ap-tuner'); air.parentNode.insertBefore(wrap, air); wrap.appendChild(box); wrap.appendChild(air);

    function setAuto(v) { auto = v; bAuto.setAttribute('aria-pressed', v); }
    function setAll(v) { all = v; bAll.setAttribute('aria-pressed', v); bAll.textContent = v ? '收起' : '展开全部'; air.classList.toggle('ap-all', v); show(); }
    function hide(n, v) { if (v) { n.setAttribute('hidden', 'until-found'); } else { n.removeAttribute('hidden'); } }
    function show() { songs.forEach(function (s, i) { hide(s.card, !all && i !== now); if (s.year) { hide(s.year, !all && s.year !== songs[Math.max(0, now)].year); } }); }
    function tune(i, quick) { goal = (i % N + N) % N; if (quick || still.matches) { pos = goal; vel = 0; } if (still.matches) { lock(goal); move(); draw(0); } }
    function mark(k) { line = k; songs[now].pairs.forEach(function (p, j) { p.classList.toggle('ap-on', j === k); }); songs[now].card.classList.toggle('ap-sing', k >= 0); }
    var tocFix = tocMark(function () { return all || now < 0 || wrap.getBoundingClientRect().top > window.innerHeight * .6 ? '' : songs[now].h.id; }); // 高亮正在播的歌
    function lock(i) { // 对准一个台：换歌词，乱码落定成字
      if (i === now) { return; }
      now = i; show(); hold = 0; settle = 1; var s = songs[i]; mark(-1);
      dial.setAttribute('aria-valuenow', i + 1); dial.setAttribute('aria-valuetext', s.date + ' ' + s.name); band.textContent = s.year ? s.year.textContent.trim() : '';
      Array.prototype.forEach.call(strip.children, function (c, k) { c.classList.toggle('ap-on', k === i); }); tocFix();
      if (still.matches || all) { return; }
      Array.prototype.forEach.call(s.card.querySelectorAll('.ap-en, .ap-zh, .ap-by, .ap-note p'), function (p, k) {
        var t = p.textContent, n = 0, end = 5 + k * 1.6; p.setAttribute('data-s', garble(t)); p.classList.add('ap-dec');
        (function step() { if (n++ > end || now !== i) { p.classList.remove('ap-dec'); p.removeAttribute('data-s'); return; } p.setAttribute('data-s', garble(t)); setTimeout(step, 46); }());
      });
    }
    // 拖动、滚轮、键盘、点台
    var step = 100, gap = function () { return step; };
    dial.addEventListener('pointerdown', function (e) { held = { x: e.clientX, p: pos }; moved = 0; setAuto(false); try { dial.setPointerCapture(e.pointerId); } catch (err) { /* 合成事件没有指针 */ } dial.classList.add('ap-drag'); });
    dial.addEventListener('pointermove', function (e) { if (!held) { return; } var d = (held.x - e.clientX) / gap(); moved = Math.max(moved, Math.abs(held.x - e.clientX)); pos = clamp(held.p + d, -.35, N - .65); goal = clamp(Math.round(pos), 0, N - 1); vel = 0; });
    function drop(e) { if (!held) { return; } held = null; dial.classList.remove('ap-drag'); if (moved < 5 && e.type === 'pointerup') { var r = dial.getBoundingClientRect(); goal = clamp(Math.round(pos + (e.clientX - r.left - r.width / 2) / gap()), 0, N - 1); } if (still.matches) { tune(goal); } }
    dial.addEventListener('pointerup', drop); dial.addEventListener('pointercancel', drop);
    dial.addEventListener('wheel', function (e) { if (Math.abs(e.deltaX) <= Math.abs(e.deltaY)) { return; } e.preventDefault(); pos = clamp(pos + e.deltaX / gap(), 0, N - 1); goal = Math.round(pos); setAuto(false); }, { passive: false });
    dial.addEventListener('keydown', function (e) { var k = { ArrowLeft: goal - 1, ArrowRight: goal + 1, Home: 0, End: N - 1 }[e.key]; if (k === undefined) { return; } e.preventDefault(); setAuto(false); tune(k); });
    air.addEventListener('click', function (e) { var p = e.target.closest('.ap-pair'); if (!p || all) { return; } var k = songs[now].pairs.indexOf(p); if (k >= 0) { mark(k); hold = 0; } });
    songs.forEach(function (s, i) { s.card.addEventListener('beforematch', function () { tune(i, true); lock(i); }); }); // 浏览器页内查找能直接找到没在播的歌
    function byHash(h) { var id = idIn(h); for (var i = 0; i < N; i++) { if (id && (songs[i].h.id === id || songs[i].year && songs[i].year.id === id)) { // 点年份就停在那年第一首
         setAuto(false); tune(i, true); lock(i); return true; } } return false; }
    function reveal() { wrap.scrollIntoView({ behavior: 'instant' }); } // 停在电台顶上，离顶栏的距离写在样式里
    tocJump(function (id) { return box.isConnected && byHash(id) && !all ? wrap : null; });
    function hashed() { if (box.isConnected && byHash(window.location.hash) && !all) { reveal(); } }
    window.addEventListener('hashchange', hashed); alive.push(function () { window.removeEventListener('hashchange', hashed); });

    function size() { var r = scope.getBoundingClientRect(), d = Math.min(2, devicePixelRatio || 1); W = r.width; H = r.height; cv.width = Math.round(W * d); cv.height = Math.round(H * d); ctx.setTransform(d, 0, 0, d, 0, 0); if (strip.children[1]) { step = strip.children[1].offsetLeft - strip.children[0].offsetLeft; } }
    var noise = new Float32Array(4096), i; for (i = 0; i < 4096; i++) { noise[i] = Math.random(); }
    function draw(t) {
      if (!W) { return; } var near = clamp(Math.round(pos), 0, N - 1), s = songs[near], clear = Math.pow(clamp(1 - Math.abs(pos - near) * 2.3, 0, 1), 1.6), M = slow > 30 ? 14 : 22, L = s.ridges.length, x, r, y0 = H * .37, dy = (H - y0 - 14) / (M - 1), amp = H * .19, C = SEASON[(parseInt(s.date, 10) || 1) - 1], hotC = C[2] < 150 ? '234,255,249' : '255,159,85';
      ctx.clearRect(0, 0, W, H); ctx.lineJoin = 'bevel'; var frame = t / 55 | 0;
      for (r = 0; r < M; r++) {
        var q = L > 1 ? r / (M - 1) * (L - 1) : 0, a = Math.floor(q), b = Math.min(L - 1, a + 1), f = q - a, R0 = s.ridges[a][0], R1 = s.ridges[b][0], own = s.ridges[Math.round(q)][1], hot = now === near && line >= 0 && own === line, dep = r / (M - 1), sx = W * (.24 - .20 * dep), sw = W - 2 * sx, yb = y0 + r * dy, sh = r * 397 + frame * 131;
        ctx.beginPath(); ctx.moveTo(sx, yb);
        for (x = 0; x < PTS; x++) {
          var sig = (R0[x] * (1 - f) + R1[x] * f) * (.80 + .20 * Math.sin(t / 420 + x * .25 + r * .7)) * (hot ? 1.35 : 1), nz = noise[(sh + x * 7) & 4095] * noise[(sh * 3 + x * 13) & 4095] * (.9 + .5 * Math.sin(x * .27 + r)) * ARCH[x];
          ctx.lineTo(sx + sw * x / (PTS - 1), yb - amp * (.55 + .45 * dep) * (sig * clear + nz * (1 - clear) + nz * .05));
        }
        ctx.lineTo(sx + sw, yb); ctx.fillStyle = PAPER; ctx.fill();
        ctx.strokeStyle = hot ? 'rgba(' + hotC + ',' + (.35 + .65 * lit) + ')' : 'rgba(' + [0, 1, 2].map(function (k) { return Math.round(C[k] * clear + [170, 186, 194][k] * (1 - clear)); }).join() + ',' + (.18 + .64 * dep * (.55 + .45 * clear)) + ')'; ctx.lineWidth = hot ? 1.8 : 1; ctx.stroke();
      }
      if (settle > 0) { var g = ctx.createLinearGradient(0, 0, 0, H), yy = 1 - settle; g.addColorStop(clamp(yy - .12, 0, 1), 'rgba(119,245,226,0)'); g.addColorStop(clamp(yy, 0, 1), 'rgba(119,245,226,' + .28 * settle + ')'); g.addColorStop(clamp(yy + .01, 0, 1), 'rgba(119,245,226,0)'); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H); }
    }
    var shown = {}, put = function (k, v, fn) { if (shown[k] !== v) { shown[k] = v; fn(v); } }; // 没变就不碰页面，省掉重新排版
    function move() {
      var near = clamp(Math.round(pos), 0, N - 1), s = songs[near];
      put('x', (-pos * gap()).toFixed(1), function (v) { strip.style.transform = 'translate3d(' + v + 'px,0,0)'; });
      var p0 = clamp(Math.floor(pos), 0, N - 1), p1 = Math.min(N - 1, p0 + 1), num = function (d) { d = d.split('.'); return +d[0] + d[1] / 32; }, v = num(songs[p0].date) + (num(songs[p1].date) - num(songs[p0].date)) * clamp(pos - p0, 0, 1), off = Math.abs(pos - near) > .02;
      put('f', off ? Math.floor(v) + '.' + ('0' + Math.max(1, Math.round((v % 1) * 32))).slice(-2) : s.date, function (q) { freq.textContent = q; }); put('off', off, function (q) { box.classList.toggle('ap-off', q); }); 
    }
    var ro = new ResizeObserver(function () { size(); move(); draw(0); }); size(); ro.observe(scope); alive.push(function () { ro.disconnect(); });
    if (byHash(window.location.hash)) { reveal(); } else { tune(0, true); lock(0); } move(); draw(0);
    var drawn = 0, seen = function () { var q = cv.getBoundingClientRect(); return q.bottom > 0 && q.top < window.innerHeight; };
    if (still.matches) { return; }
    loop(wrap, function (dt, t) { // 电台和歌词有一个还在屏幕里就继续走
      if (!held) { var k = dt / 1000, far = goal - pos; vel += (far * 46 - vel * 12.5) * k; pos += vel * k; if (Math.abs(far) < .002 && Math.abs(vel) < .01) { pos = goal; vel = 0; } }
      var near = clamp(Math.round(pos), 0, N - 1); if (Math.abs(pos - near) < .16 && Math.abs(vel) < 1.6) { lock(near); }
      settle = Math.max(0, settle - dt / 700); lit += ((line >= 0 ? 1 : 0) - lit) * .12;
      if (!all && now >= 0 && !held && Math.abs(pos - now) < .1) { // 像歌词跟唱一样一句一句点亮
        hold += dt; var s = songs[now], wait = line < 0 ? 1500 : 1500 + (s.pairs[line] ? s.pairs[line].textContent.length * 34 : 0);
        if (line < s.pairs.length && hold > wait && line !== -2) { hold = 0; if (line + 1 < s.pairs.length) { mark(line + 1); } else if (auto) { tune(goal + 1); } else { mark(-1); line = -2; } }
      }
      move(); slow += (dt - slow) * .05; // 换台时每帧重画；对准以后每秒 30 次，机器慢再减半
      var busy = held || pos !== goal || settle > 0; if (!busy && t - drawn < (slow > 30 ? 62 : 30)) { return; }
      if (seen()) { drawn = t; draw(t); }
    });
  }

  // 航程：从建站那天一路飞到今天。清单写在 voyage/index.html 里，这里按天数摆到一把尺子上，再插进路过的星球和今天的位置；
  // 往下滚时把读到的日期告诉背景（js/voyage.js 的 AwayVoyage.ride），飞船就飞到那天的地方
  var PX = 1.7, DAY0 = Date.UTC(2022, 0, 19); // 一天多少像素；建站那天
  function dayOf(y, m, d) { return (Date.UTC(y, m - 1, d) - DAY0) / 864e5; }
  function dotted(d) { return d.getFullYear() + '.' + ('0' + (d.getMonth() + 1)).slice(-2) + '.' + ('0' + d.getDate()).slice(-2); }
  function comma(n) { return Math.floor(n).toLocaleString('en-US'); }
  function between(xs, ys, x) { // 折线插值，两头截住
    if (x <= xs[0]) { return ys[0]; }
    for (var i = 1; i < xs.length; i++) { if (x <= xs[i]) { return ys[i - 1] + (ys[i] - ys[i - 1]) * (x - xs[i - 1]) / (xs[i] - xs[i - 1]); } }
    return ys[ys.length - 1];
  }
  var syncRoute = null;
  function route(box) {
    var V = window.AwayVoyage; if (!V) { setTimeout(function () { if (box.isConnected) { route(box); } }, 50); return; }
    var list = box.querySelector('.hc-list'), log = el('div', 'hc-log'), hud = el('div', 'hc-hud'), num = txt('b', '', ''), sub = el('p'), main = txt('em', '', ''), rest = txt('span', '', ''), cap = el('div', 'hc-cap'), star = txt('b', '', ''), when = txt('span', '', '');
    var rule = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), gone = el('i', 'hc-gone'), tall = matchMedia('(orientation: portrait), (max-width: 759px)'), rows = [], ys = [], days = [], legY = [], legP = [], now = V.stats(Date.now()), on = null, line = 0, end0 = 0, slim = false, dirty = true, root = document.documentElement, foot = document.querySelector('footer'), sky = !!document.getElementById('voyage'); // sky：有没有画布。没有就没有舷窗，按普通清单排
    [hud, cap, rule].forEach(function (n) { n.setAttribute('aria-hidden', 'true'); }); rule.setAttribute('class', 'hc-rule');
    [num, txt('i', '', 'AU'), sub].forEach(function (n) { hud.appendChild(n); }); [main, rest].forEach(function (n) { sub.appendChild(n); }); [star, when].forEach(function (n) { cap.appendChild(n); });
    box.insertBefore(hud, box.firstChild); box.insertBefore(log, list); [rule, gone, list].forEach(function (n) { log.appendChild(n); }); box.appendChild(cap); box.classList.add('hc-live'); root.classList.toggle('at-voyage', sky);
    alive.push(function () { V.ride(null); root.classList.remove('at-voyage'); root.style.removeProperty('--hc-win'); });

    // 标题下面：现在的总数，和一个直接飞到今天的按钮
    var head = document.querySelector('#banner .page-header'), total = txt('span', '', ''), said = el('p', 'hc-said', [document.createTextNode('已经飞了 ' + now.days + ' 天，'), total, document.createTextNode(' 公里。' + (now.next ? (wait(now.next) ? '再过 ' + wait(now.next) + ' 天到' : '今天到') + now.next.name + '。' : ''))]), leap = txt('button', 'hc-leap', '飞到今天');
    leap.type = 'button'; leap.addEventListener('click', toNow); if (head) { head.appendChild(said); head.appendChild(leap); }

    function wait(s) { return Math.floor(s.au / V.daily) - now.days; } // 还有几天到
    function row(cls, date, name, note) { return el('li', cls, [txt('time', '', date), txt('span', '', name), txt('small', '', note)]); }
    function port() { return sky && tall.matches; } // 竖屏：上半截是舷窗
    function narrow() { return tall.matches || box.clientWidth < 460; } // 放不下一行：日期在上，标题在下
    function onDay(d) { return new Date(new Date(2022, 0, 19).getTime() + d * 864e5); }
    function build() { // 重排一遍：清单、刻度、引线
      now = V.stats(Date.now()); slim = narrow(); box.classList.toggle('hc-slim', slim); var t = now.au / V.daily, X = slim ? 46 : 62, X2 = slim ? 64 : 94, gap = slim ? 64 : 56;
      Array.prototype.forEach.call(list.querySelectorAll('.hc-star, .hc-now'), function (n) { n.remove(); });
      rows = Array.prototype.map.call(list.children, function (li) { var q = li.querySelector('time').getAttribute('datetime').split('-'), k = li.querySelector('small').textContent; li.className = k === '电影' ? 'hc-film' : k === '项目' ? 'hc-proj' : ''; return { li: li, day: dayOf(q[0], q[1], q[2]) }; });
      V.stars.forEach(function (s, i) { if (s.au > now.au) { return; } var d = s.au / V.daily; rows.push({ li: row('hc-star', dotted(onDay(d)), s.name, i ? '第 ' + Math.floor(d) + ' 天飞过' : '出发'), day: d, star: i }); });
      rows.sort(function (a, b) { return a.day - b.day || (a.star === undefined) - (b.star === undefined); });
      rows.push({ li: row('hc-now', dotted(new Date()), '今天', '第 ' + now.days + ' 天'), day: t, now: true });
      var here = rows.length, far = t; // 今天以后：还没到的星球。隔得太远的不按比例画，尺子改成虚线
      V.stars.forEach(function (s, i) { if (s.au <= now.au) { return; } var d = s.au / V.daily; far = Math.min(d, far + 90 / PX); rows.push({ li: row('hc-star hc-next', dotted(onDay(d)), s.name, wait(s) ? '还有 ' + comma(wait(s)) + ' 天' : '今天到'), day: d, tick: far, star: i }); });
      // 标签挤在一起的地方往上下两边匀开，次序不变、离真实位置最近（保序回归），再用引线连回去
      var off = [], pool = [], y = [], i;
      rows.forEach(function (r, k) {
        list.appendChild(r.li); r.t = (r.tick === undefined ? r.day : r.tick) * PX; off[k] = k ? off[k - 1] + gap + (r.star !== undefined || rows[k - 1].star !== undefined ? 14 : 0) : 0; pool.push({ s: r.t - off[k], n: 1 });
        for (var q = pool.length - 1; q && pool[q - 1].s / pool[q - 1].n > pool[q].s / pool[q].n; q--) { pool[q - 1].s += pool[q].s; pool[q - 1].n += pool[q].n; pool.pop(); }
      });
      pool.forEach(function (q) { for (i = 0; i < q.n; i++) { y.push(Math.max(q.s / q.n, -64) + off[y.length]); } }); // 开头几条最多往上挪 64 像素
      var top = 40 - Math.min(0, y[0]), end = top + t * PX, high = top + y[y.length - 1] + 70, d1 = '', d2 = '', nums = '', wires = '';
      for (i = 0; i * .1 <= now.au; i++) { var yy = (top + i * .1 / V.daily * PX).toFixed(1); if (i % 10) { d1 += 'M' + (X - (i % 5 ? 7 : 12)) + ' ' + yy + 'H' + X; } else { d2 += 'M' + (X - 20) + ' ' + yy + 'H' + X; nums += '<text x="' + (X - 26) + '" y="' + (+yy + 4.5) + '">' + i / 10 + '</text>'; } }
      rows.forEach(function (r, k) {
        r.y = top + y[k]; r.t += top; r.li.style.top = r.y.toFixed(1) + 'px';
        wires += '<g class="' + (r.star !== undefined ? 'hc-w-star' : r.now ? 'hc-w-now' : '') + '"><path d="M' + X + ' ' + r.t.toFixed(1) + 'L' + (X + 13) + ' ' + r.y.toFixed(1) + 'H' + X2 + '"/><circle cx="' + X + '" cy="' + r.t.toFixed(1) + '" r="' + (r.star !== undefined ? 5 : 3) + '"/></g>';
      });
      log.style.height = high + 'px'; rule.setAttribute('height', high); rule.setAttribute('width', X2);
      rule.innerHTML = '<path class="hc-t1" d="' + d1 + '"/><path class="hc-t2" d="' + d2 + '"/>' + nums + '<path class="hc-axis" d="M' + X + ' ' + top + 'V' + end + '"/><path class="hc-axis hc-ahead" d="M' + X + ' ' + end + 'V' + high + '"/>' + wires;
      Array.prototype.forEach.call(rule.querySelectorAll('g'), function (n, k) { rows[k].wire = n; });
      gone.style.left = X + 'px'; gone.style.top = top + 'px'; ys = []; days = []; rows.slice(0, here).forEach(function (r) { ys.push(r.y - 7, r.y + 7); days.push(r.day, r.day); }); end0 = rows[here - 1].y; // 每条前后各留几个像素，读数停在它那一天
      on = null; dirty = true; seat();
    }
    // 屏幕上读数的那条线，和“第几颗星出现在哪”
    function seat() {
      var h = window.innerHeight, up = port() ? h * .44 : hud.getBoundingClientRect().height + 67; line = up + (h - up) * (port() ? .42 : .5);
      var y0 = Math.min(line - (log.getBoundingClientRect().top + window.pageYOffset), ys[0] - 40);
      legY = [y0]; legP = [.10]; rows.forEach(function (r) { if (r.star > 0 && r.day <= now.au / V.daily) { legY.push(r.y); legP.push(r.star); } }); legY.push(end0); legP.push(now.p); dirty = true;
    }
    function put(n, v) { if (n.textContent !== v) { n.textContent = v; } }
    var seen = -1, cam = -2, ticked = 0, goal = .1, atNow = false;
    function read() { // 读数线落在尺子上的哪一点；页面快到底时往下补一点，保证能读到今天
      var y = line - log.getBoundingClientRect().top, left = root.scrollHeight - window.innerHeight - window.pageYOffset, end = end0, miss = end - (y + left); return Math.min(end, miss > 0 ? y + miss * Math.pow(clamp(1 - left / 700, 0, 1), 2) : y);
    }
    function show() {
      var y = read(), d = between(ys, days, y), best = null, au = d * V.daily; atNow = y >= end0 - 8; goal = between(legY, legP, y);
      rows.forEach(function (r) { var q = Math.abs(r.y - y); if (q < 31 && (!best || q < Math.abs(best.y - y))) { best = r; } });
      if (best !== on) { if (on) { on.li.classList.remove('hc-on'); on.wire.classList.remove('hc-on'); } on = best; if (on) { on.li.classList.add('hc-on'); on.wire.classList.add('hc-on'); } }
      put(num, au.toFixed(2)); gone.style.transform = 'scaleY(' + Math.max(0, d * PX).toFixed(1) + ')';
      if (!atNow) { put(main, '第 ' + Math.floor(d) + ' 天'); put(rest, d < 1 ? '从地球出发' : '离地球 ' + (au * 1.495978707).toFixed(2) + ' 亿公里'); }
      if (port()) { var head = box.getBoundingClientRect().top, win = Math.max(window.innerHeight * .44, head); root.style.setProperty('--hc-win', win.toFixed(0) + 'px'); cap.classList.toggle('hc-off', head > window.innerHeight * .30); hud.classList.toggle('hc-glass', head < win - 60); } // hc-glass：读数已经挪到舷窗上，用浅色字
      else { cap.style.transform = 'translateY(' + Math.min(0, foot.getBoundingClientRect().top - window.innerHeight + 30).toFixed(0) + 'px)'; } // 页脚上来时星名往上让
    }
    function name(k) { // 右下角：眼前是哪颗星
      cam = k; cap.classList.toggle('hc-dim', k < 0); if (k < 0) { return; }
      var s = V.stars[k], d = dotted(onDay(s.au / V.daily)); put(star, s.name); put(when, !k ? d + ' 出发' : s.au <= now.au ? d + ' 飞过' : (wait(s) ? '还有 ' + comma(wait(s)) + ' 天，' + d + ' 到' : d + ' 今天到'));
    }
    // 从现在读到的地方一直滚到今天，路过每颗星的时间差不多长；中途滚动、点按就停下
    function toNow() {
      var y1 = end0 - line + log.getBoundingClientRect().top + window.pageYOffset, max = root.scrollHeight - window.innerHeight; y1 = Math.min(y1, max);
      if (still.matches) { window.scrollTo({ top: y1, behavior: 'instant' }); return; }
      var p0 = goal, p1 = now.p, T = 900 + 1050 * Math.max(0, p1 - p0), t0 = 0, y0 = window.pageYOffset, base = log.getBoundingClientRect().top + y0, stop = false, evs = ['wheel', 'touchstart', 'pointerdown', 'keydown'];
      function halt() { stop = true; evs.forEach(function (e) { window.removeEventListener(e, halt); }); }
      function step(t) {
        if (stop || !box.isConnected) { halt(); return; } t0 = t0 || t; var k = clamp((t - t0) / T, 0, 1), e = k < .5 ? 2 * k * k : 1 - 2 * (1 - k) * (1 - k), y = between(legP, legY, p0 + (p1 - p0) * e) - line + base;
        window.scrollTo({ top: clamp(k === 1 ? y1 : Math.max(y, y0), 0, max), behavior: 'instant' }); if (k < 1) { requestAnimationFrame(step); } else { halt(); }
      }
      setTimeout(function () { evs.forEach(function (e) { window.addEventListener(e, halt, { passive: true }); }); }, 60); requestAnimationFrame(step);
    }
    // 以后发了新文章、看了新电影，归档页和电影那篇里会先有，自动补进来
    function fresh() {
      var known = {}, film = ''; Array.prototype.forEach.call(list.querySelectorAll('a[href]'), function (a) { known[decodeURI(a.getAttribute('href'))] = a; if (/#/.test(a.getAttribute('href'))) { film = a.getAttribute('href').split('#')[0]; } });
      function add(href, name, y, m, d, kind) {
        var key = decodeURI(href), date = [y, ('0' + +m).slice(-2), ('0' + +d).slice(-2)]; if (known[key]) { put(known[key], name); return 0; }
        var a = txt('a', '', name), li = el('li', '', [txt('time', '', date.join('.')), a, txt('small', '', kind)]); a.href = href; li.firstChild.setAttribute('datetime', date.join('-')); list.appendChild(li); known[key] = a; return 1;
      }
      function page(u) { return fetch(u).then(function (r) { return r.ok ? r.text() : ''; }).then(function (t) { return new DOMParser().parseFromString(t, 'text/html'); }); }
      Promise.all([page('/archives/'), film ? page(film) : null]).then(function (docs) {
        if (!box.isConnected) { return; } var n = 0;
        Array.prototype.forEach.call(docs[0].querySelectorAll('.list-group-item[href]'), function (a) { var m = /^\/(\d{4})\/(\d\d)\/(\d\d)\//.exec(a.getAttribute('href')), t = a.querySelector('.archive-post-title'); if (m && t) { n += add(a.getAttribute('href'), t.textContent.trim(), m[1], m[2], m[3], '文章'); } });
        var body = docs[1] && docs[1].querySelector('.markdown-body'); if (body) { blocks(body, 'h2', /^H[12]$/).forEach(function (b) { var m = /观于\s*(\d{4})\.(\d{1,2})\.(\d{1,2})/.exec(b.rest.map(function (p) { return p.textContent; }).join(' ')); if (m) { n += add(film + '#' + encodeURIComponent(b.h.id), b.h.textContent.trim(), m[1], m[2], m[3], '电影'); } }); }
        if (n) { build(); }
      }).catch(function () { /* 取不到就只显示页面里写好的 */ });
    }
    build(); show(); fresh();
    var ro = new ResizeObserver(function () { seat(); }), flip = function () { build(); }, size = function () { if (narrow() !== slim) { build(); } else { seat(); } }; ro.observe(hud); ro.observe(document.querySelector('header') || hud); window.addEventListener('resize', size); if (tall.addEventListener) { tall.addEventListener('change', flip); }
    alive.push(function () { ro.disconnect(); window.removeEventListener('resize', size); if (tall.removeEventListener) { tall.removeEventListener('change', flip); } });
    // 浏览器后退会先重建清单，再恢复滚动位置。页面就绪时同步一次，避免等可见性回调才更新读数。
    function updateRoute(t) {
      if (window.pageYOffset !== seen || dirty) { seen = window.pageYOffset; dirty = false; show(); }
      V.ride(goal, atNow); var w = V.where(), k = w < 0 ? -1 : V.nearest(w); if (k !== cam) { name(k); }
      if (t - ticked > 70) { ticked = t; var km = V.stats(Date.now()).km; if (atNow) { put(main, comma(km) + ' 公里'); put(rest, '每秒多 17 公里'); } if (seen < window.innerHeight) { put(total, comma(km)); } }
    }
    syncRoute = function () { seat(); updateRoute(performance.now()); };
    alive.push(function () { syncRoute = null; });
    if (window.pageYOffset) { syncRoute(); }
    loop(box, function (dt, t) { updateRoute(t); });
  }

  // 留言板：一叠金属卡放在原来的评论区上面，见 js/board.js
  function guests(box) { if (window.AwayBoard && !document.querySelector('.pk-host')) { window.AwayBoard.run(box, alive); } }

  // 光标附近的边框发亮（有鼠标的设备）
  if (matchMedia('(hover: hover)').matches) {
    document.addEventListener('pointermove', function (e) {
      Array.prototype.forEach.call(document.querySelectorAll('.ap-radio, .ap-main, .ap-all .ap-song'), function (n) { var r = n.getBoundingClientRect(); if (e.clientY > r.top - 260 && e.clientY < r.bottom + 260) { n.style.setProperty('--gx', (e.clientX - r.left).toFixed(0) + 'px'); n.style.setProperty('--gy', (e.clientY - r.top).toFixed(0) + 'px'); } });
    }, { passive: true });
  }

  // 首页环绕轨道。只读原列表，滚动位置由浏览器和站内导航共同保存。
  function homeWhenReady(board) {
    var root = document.documentElement, ready = false, done = false;
    function start() {
      if (done || !ready || !board.isConnected || !root.classList.contains('voyage-on') ||
          !window.AwayVoyage || !window.AwayVoyage.focusHome || !window.CSS || !CSS.supports('position', 'sticky') || !CSS.supports('overflow', 'clip')) { return; }
      done = true;
      homeOrbit(board, window.AwayVoyage);
    }
    window.addEventListener('voyageready', start);
    alive.push(function () { done = true; window.removeEventListener('voyageready', start); });
    var s = style();
    if (s.ready) { ready = true; start(); } else { s.then(function () { ready = true; start(); }, function () {}); }
  }
  function homeOrbit(board, V) {
    var root = document.documentElement, cards = Array.from(board.querySelectorAll('.index-card'));
    var posts = cards.map(function (card) {
      var a = card.querySelector('.index-header a'), t = card.querySelector('time');
      if (!a || !t || !a.getAttribute('href')) { return null; }
      return { title: a.textContent.trim(), href: a.getAttribute('href'), date: t.dateTime.slice(0, 10) };
    });
    if (posts.length < 2 || posts.some(function (p) { return !p; }) || board.querySelector('.oh-stage')) { return; }
    var count = posts.length, last = count - 1, stage = el('section', 'oh-stage ap-ui');
    stage.setAttribute('aria-label', '文章');
    var arrow = '<svg viewBox="0 0 42 20" aria-hidden="true"><path d="M1 10h39m-9-9 9 9-9 9"/></svg>';
    stage.innerHTML = '<svg class="oh-map" aria-hidden="true"><path class="oh-shadow"/><path class="oh-rail"/><path class="oh-cross"/><path class="oh-lead"/></svg>' +
      '<div class="oh-points" aria-hidden="true"></div>' +
      '<div class="oh-copy"><div class="oh-count"><span></span><i></i><span></span></div>' +
      '<div class="oh-post" aria-live="polite" aria-atomic="true"><h2><a><span></span><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M2 18 17 3M4 3h13v13"/></svg></a></h2><time></time></div></div>' +
      '<div class="oh-nav"><button type="button" class="oh-arrow" aria-label="上一篇">' + arrow + '</button>' +
      '<div class="oh-jumps"></div><button type="button" class="oh-arrow" aria-label="下一篇">' + arrow + '</button></div>' +
      '<button type="button" class="oh-top" aria-label="回到页首"><svg viewBox="0 0 24 28" aria-hidden="true"><path d="M12 26V5m-8 8 8-8 8 8M3 1h18"/></svg></button>';
    function q(sel) { return stage.querySelector(sel); }
    function two(i) { return String(i).padStart(2,'0'); }
    var lead = q('.oh-lead'), copy = q('.oh-copy'), num = q('.oh-count span'), title = q('a'), label = q('a span'), date = q('time'), post = q('.oh-post');
    var prev = q('.oh-arrow'), next = q('.oh-arrow:last-child'), pins = [], ticks = [], map = q('.oh-map'), points = q('.oh-points');
    prev.firstChild.style.transform = 'scaleX(-1)';
    q('.oh-count span:last-child').textContent = two(count);
    posts.forEach(function (entry, i) {
      var pin = el('button','oh-pin'), tick = el('button');
      pin.type = tick.type = 'button'; pin.tabIndex = -1;
      pin.appendChild(txt('span','',two(i+1))); pin.title = tick.title = entry.title; tick.setAttribute('aria-label', two(i+1) + ' ' + entry.title);
      points.appendChild(pin); q('.oh-jumps').appendChild(tick); pins.push(pin); ticks.push(tick);
      tick.onclick = function () { goTo(i); };
      pin.onclick = function () { if (i === active) { title.click(); } else { goTo(i); } };
    });
    var top, step, h, w, tall, active = -1, frame = 0, settling = 0, goal = null, ended = false, view;
    var banner = document.getElementById('banner') || root;
    var lastAngle, labelsVisible;
    var tau = Math.PI * 2;
    function smooth(x) { x = clamp(x, 0, 1); return x*x*(3-2*x); }
    function at(angle) {
      var dx = -view.a * Math.cos(angle), dy = view.b * Math.sin(angle);
      return [view.x + view.c * dx + view.s * dy, view.y - view.s * dx + view.c * dy];
    }
    function pt(p) { return p[0].toFixed(2) + ' ' + p[1].toFixed(2); }
    function arc(start, end) {
      var d = 'M' + pt(at(start));
      for (var i=1; i<=96; i++) { d += 'L' + pt(at(start + (end-start)*i/96)); }
      return d;
    }
    function layout() {
      // 旋转屏幕时，继续显示正在读的那一篇。
      var keep = w && w !== root.clientWidth && scrollY >= top - 1 && scrollY <= top + last*step + h*.2;
      w = root.clientWidth; h = stage.clientHeight;
      tall = w/h < 1.08;
      lastAngle = undefined;
      stage.classList.toggle('oh-tall', tall);
      top = board.getBoundingClientRect().top + scrollY;
      step = Math.round(clamp(h * (tall ? .39 : .43), 215, 490));
      board.style.height = (h + last * step + Math.round(.20*h)) + 'px';
      if (keep) { scrollTo({ top: top + active*step, behavior: 'instant' }); }
      var tilt = (tall ? 36 : 24)*Math.PI/180;
      var r = tall ? Math.min(w*.382, h*.199) : Math.min(w*.252, h*.437);
      view = { x: w*(tall ? .55 : .72), y: h*(tall ? .321 : .532), r:r,
        a:r*(tall ? 1.42 : 1.57), b:r*.53, c:Math.cos(tilt), s:Math.sin(tilt) };
      var edge = Math.acos(Math.sqrt((r*r-view.b*view.b)/(view.a*view.a-view.b*view.b)));
      q('.oh-rail').setAttribute('d', arc(0, Math.PI));
      q('.oh-shadow').setAttribute('d', arc(-edge, 0) + arc(Math.PI, Math.PI+edge));
      var d = '';
      for (var j=0; j<100; j++) {
        var a = j*tau/100, m = at(a), n = at(a+.0001);
        if (Math.sin(a)<0 && Math.hypot(m[0]-view.x,m[1]-view.y)<r+3) { continue; }
        var angle = Math.atan2(n[1]-m[1], n[0]-m[0]), len = j%5===0 ? 5 : 1.8;
        d += 'M'+pt(m)+'l'+pt([-Math.sin(angle)*len,Math.cos(angle)*len]);
      }
      q('.oh-cross').setAttribute('d',d);
      var start = at(0), edgeX = copy.offsetLeft, bottom = h*.653;
      if (tall) {
        d = 'M'+pt(start)+'L'+pt([start[0]+h*.063,h*.55])+'H'+(w*.61);
      } else {
        var bend = Math.min(start[0] - w*.04, w*.29);
        d = 'M'+edgeX+' '+bottom+'H'+bend+'L'+pt(start);
      }
      lead.setAttribute('d',d);
      // 将字母和汉字混排的标题连同右上角箭头一起量，防止长标题撞上星球。
      var measure = q('h2').cloneNode(false);
      measure.style.cssText = 'position:absolute;white-space:nowrap;visibility:hidden;width:max-content';
      var spans = posts.map(function (p) { var n = txt('div','',p.title); n.style.width = 'max-content'; measure.appendChild(n); return n; });
      copy.appendChild(measure);
      var base = parseFloat(getComputedStyle(measure).fontSize), room = copy.clientWidth;
      spans.forEach(function (n,j) { posts[j].scale = clamp((room - 3)/(n.offsetWidth + .84*base), .63, 1); });
      measure.remove();
      if (active >= 0) { title.style.setProperty('--fit', posts[active].scale); }
      render();
    }
    function select(i) {
      if (i === active) { return; }
      var p = posts[i];
      active = i; num.textContent = two(i+1); label.textContent = p.title;
      title.style.setProperty('--fit', p.scale);
      title.href = p.href; date.dateTime = p.date; date.textContent = p.date.replace(/-/g,'.');
      prev.disabled = i === 0; next.disabled = i === last;
      pins.forEach(function (b,j) {
        [b,ticks[j]].forEach(function (n) { if (i === j) { n.setAttribute('aria-current','true'); } else { n.removeAttribute('aria-current'); } });
      });
    }
    function render() {
      frame = 0; if (ended) { return; }
      // 先读滚动位置。换标题以后再读 scrollY 会让浏览器当场重新排版。
      var offset = window.scrollY, y = offset - top, into = smooth((offset/top-.09)/.88);
      var progress = clamp(y/step,0,last), i = Math.round(progress), d = progress-i;
      var idx = still.matches ? i : Math.floor(progress)+smooth((progress%1-.13)/.74);
      var entering = smooth((y/h+.44)/.41), leaving = smooth((y-step*last-h*.2)/Math.min(h*.15,110));
      var show = entering*(1-leaving);
      select(i);
      view.k = still.matches ? +(into>.5) : into;
      view.shade = leaving*.69;
      banner.style.setProperty('--oh-hero', String(1-smooth((offset/top-.24)/.48)));
      banner.style.setProperty('--oh-hint', String(1-smooth(offset/top*4)));
      stage.style.setProperty('--oh-in', String(entering));
      V.focusHome(view);
      copy.style.opacity = String(entering);
      post.style.opacity = still.matches ? '1' : String(1-.85*smooth((Math.abs(d)-.2)/.3));
      post.style.transform = 'translateY('+(still.matches ? 0 : -d*Math.abs(d)*100)+'px)';
      map.style.opacity = points.style.opacity = String(show);
      lead.style.opacity = String(.9*(1-smooth(Math.abs(idx-i)*7)));
      map.style.transform = points.style.transform = 'translateY(' + (Math.min(0,y)+Math.max(0,y-step*last-h*.2))+'px)';
      if (show < .01) { points.style.display = 'none'; return; }
      points.style.display = '';
      // 轨道进出场时整层平移，只有角度或标签显隐变化才重算七个落点。
      if (lastAngle === idx && labelsVisible === (show >= .1)) { return; }
      lastAngle = idx; labelsVisible = show >= .1;
      pins.forEach(function (b,j) {
        var a = (j-idx)*tau/count, pos = at(a), depth = Math.sin(a);
        var k = depth>=0 ? 1 : smooth((Math.hypot(pos[0]-view.x,pos[1]-view.y)/view.r-.99)*12);
        b.style.transform = 'translate3d('+pos[0]+'px,'+pos[1]+'px,0) scale('+(1+.16*depth)+')';
        b.style.opacity = String(k*(depth < 0 ? .8 : 1));
        b.firstChild.style.visibility = k < .99 || pos[0]>w-13 || pos[0]<13 || pos[1]<86 || show<.1 ? 'hidden' : 'inherit';
        b.style.visibility = k < .1 ? 'hidden' : 'visible';
      });
    }
    function goTo(i) {
      if (ended || i < 0 || i > last) { return; }
      goal = i;
      scrollTo({top: Math.round(top+i*step),behavior:still.matches ? 'instant' : 'smooth'});
    }
    function move(by) { goTo((goal === null ? active : goal)+by); }
    var origin = null;
    function scroll() {
      if (origin === null) { origin = active; }
      if (!frame) { frame = requestAnimationFrame(render); }
      clearTimeout(settling);
      settling = setTimeout(function () {
        var d = (scrollY-top)/step, target = Math.round(d);
        // 滚轮单格的距离经常小于半篇。保留原生滚动与惯性，只在停下后对齐。
        if (d > 0 && d < last && goal === null && target === origin && Math.abs(d-origin) > .115) {
          target += d > origin ? 1 : -1;
        }
        goal = origin = null;
        if (d >= 0 && d <= last && Math.abs(d-target)>.02 && !still.matches) { goTo(target); }
      },180);
    }
    function keys(e) {
      if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey ||
          e.target.closest('input,textarea,select,[contenteditable],.modal,#navbar') ||
          scrollY < top - .2*h || document.querySelector('.modal.show')) { return; }
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); move(e.key==='ArrowLeft' ? -1 : 1); }
    }
    var drag;
    function begin(e) { drag = e.touches.length === 1 ? e.touches[0] : null; }
    function end(e) {
      if (!drag || e.touches.length) { return; }
      var x = e.changedTouches[0].clientX-drag.clientX, y = e.changedTouches[0].clientY-drag.clientY;
      if (Math.abs(x)>48 && Math.abs(x)>Math.abs(y)*1.6) { move(x < 0 ? 1 : -1); }
      drag = null;
    }
    prev.onclick = function () { move(-1); }; next.onclick = function () { move(1); };
    q('.oh-top').onclick = function () { scrollTo({top:0,behavior:still.matches?'instant':'smooth'}); };
    stage.addEventListener('touchcancel',function () { drag = null; });
    stage.addEventListener('touchstart',begin,{passive:true}); stage.addEventListener('touchend',end,{passive:true});
    var down = document.querySelector('.scroll-down-bar');
    function enter(e) { e.preventDefault(); e.stopPropagation(); goTo(0); }
    if (down) { down.addEventListener('click',enter,true); }
    // 发布后缓存可能短暂混用两版文件。旧样式没有轨道规则时继续使用原列表。
    board.appendChild(stage);
    if (getComputedStyle(stage).position !== 'sticky') {
      stage.remove(); if (down) { down.removeEventListener('click',enter,true); }
      return;
    }
    root.classList.add('oh-on'); layout();
    window.addEventListener('resize',layout); window.addEventListener('scroll',scroll,{passive:true}); window.addEventListener('keydown',keys);
    alive.push(function () {
      ended = true; clearTimeout(settling); cancelAnimationFrame(frame);
      window.removeEventListener('resize',layout); window.removeEventListener('scroll',scroll); window.removeEventListener('keydown',keys);
      if (down) { down.removeEventListener('click',enter,true); }
      banner.style.removeProperty('--oh-hero'); banner.style.removeProperty('--oh-hint');
      root.classList.remove('oh-on'); V.focusHome(null); stage.remove(); board.style.height = '';
    });
  }


  var styled = null;
  function style() { // 样式到了才换装，否则会闪一下没样式的样子；加载失败就不换
    if (!styled) {
      var had = document.querySelector('link[href="/css/pages.css"]'), here = !!(had && had.sheet); // 航程页自己就带着这份样式
      styled = new Promise(function (ok, no) { if (here) { ok(); return; } var l = had || el('link'); l.addEventListener('load', function () { styled.ready = true; ok(); }); l.addEventListener('error', no); if (!had) { l.rel = 'stylesheet'; l.href = '/css/pages.css'; document.head.appendChild(l); } });
      styled.ready = here;
    }
    return styled;
  }
  function run() {
    alive.splice(0).forEach(function (f) { f(); }); // 收掉上一页的监听和动画
    if (/^\/(?:index\.html)?$/.test(location.pathname) && document.querySelector('#board .index-card')) {
      homeWhenReady(document.getElementById('board')); return;
    }
    if (window.AwayColumns && window.AwayColumns.run(alive)) { return; } // 标签、归档、分类、talking、关于
    if (document.querySelector('.ra') && window.AwayRadio) { window.AwayRadio.run(alive); return; } if (document.querySelector('.np') && window.AwayDaily) { window.AwayDaily.run(alive); return; }
    var path = decodeURIComponent(window.location.pathname), dress = /^\/voyage\//.test(path) ? route : /^\/board\//.test(path) ? guests : /电影票根/.test(path) ? films : /歌词集/.test(path) ? lyrics : null, body = document.querySelector(dress === route ? '.hc' : dress === guests ? '#comments' : '.markdown-body');
    if (!body || !dress || /\b(ap-|hc-live)/.test(body.className)) { return; }
    var go = function () { if (body.isConnected) { dress(body); } }, s = style();
    if (s.ready) { go(); } else { s.then(go, function () { /* 保持原页面 */ }); }
  }
  function booted() { // 原站给标题加锚点图标时只认正文的直接子元素，歌名和片名已经包进别的盒子，这里补上
    if (syncRoute && window.pageYOffset) { syncRoute(); }
    if (window.anchors && document.querySelector('.ap-lyrics, .ap-films')) { window.anchors.add('.ap-air h2, .ap-air h3, .ap-main h2'); }
  }
  window.AwayPages = { run: run, booted: booted }; ['/js/columns.js', '/js/sky.js', '/js/daily.js', '/js/radio.js', '/js/board.js'].forEach(function (u) { var own = el('script'); own.src = u; own.async = false; document.body.appendChild(own); }); run(); style().catch(function () { /* 保持原页面 */ }); // 样式先下载好，从别的栏目飞过来时不用等
}());

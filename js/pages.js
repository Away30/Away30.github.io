/*
 * 栏目换装，目前两篇：电影票根博物馆 → 一部电影一张票；歌词集 → 深空电台（日期就是频率，一首歌一个台）。
 * 只搬动和包裹原有节点，不改一个字；格式认不出来、样式没加载到、没有脚本时，看到的都是原页面。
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

  // 光标附近的边框发亮（有鼠标的设备）
  if (matchMedia('(hover: hover)').matches) {
    document.addEventListener('pointermove', function (e) {
      Array.prototype.forEach.call(document.querySelectorAll('.ap-radio, .ap-main, .ap-all .ap-song'), function (n) { var r = n.getBoundingClientRect(); if (e.clientY > r.top - 260 && e.clientY < r.bottom + 260) { n.style.setProperty('--gx', (e.clientX - r.left).toFixed(0) + 'px'); n.style.setProperty('--gy', (e.clientY - r.top).toFixed(0) + 'px'); } });
    }, { passive: true });
  }

  var styled = null;
  function style() { // 样式到了才换装，否则会闪一下没样式的样子；加载失败就不换
    if (!styled) { styled = new Promise(function (ok, no) { var l = el('link'); l.rel = 'stylesheet'; l.href = '/css/pages.css'; l.onload = function () { styled.ready = true; ok(); }; l.onerror = no; document.head.appendChild(l); }); }
    return styled;
  }
  function run() {
    alive.splice(0).forEach(function (f) { f(); }); // 收掉上一页的监听和动画
    var body = document.querySelector('.markdown-body');
    var path = decodeURIComponent(window.location.pathname), dress = /电影票根/.test(path) ? films : /歌词集/.test(path) ? lyrics : null;
    if (!body || !dress || /\bap-/.test(body.className)) { return; }
    var go = function () { if (body.isConnected) { dress(body); } }, s = style();
    if (s.ready) { go(); } else { s.then(go, function () { /* 保持原页面 */ }); }
  }
  function booted() { // 原站给标题加锚点图标时只认正文的直接子元素，歌名和片名已经包进别的盒子，这里补上
    if (window.anchors && document.querySelector('.ap-lyrics, .ap-films')) { window.anchors.add('.ap-air h2, .ap-air h3, .ap-main h2'); }
  }
  window.AwayPages = { run: run, booted: booted }; run(); style().catch(function () { /* 保持原页面 */ }); // 样式先下载好，从别的栏目飞过来时不用等
}());

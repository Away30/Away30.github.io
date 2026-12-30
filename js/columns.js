/*
 * 五个栏目页的排版：标签 = 星座图，归档 = 一年一颗星球，分类 = 绕着火星的几条轨道，talking = 一次一句，关于 = 海王星信号。
 * 原页面的节点一个不删，只是收起来；文章的标题、日期、分类、标签都从站内搜索的索引（local-search.xml）里读，写了新文章会自己长出来。
 * 背景里的星球是 js/voyage.js 画的，这里只问它“星球在屏幕上哪个位置”（disc）和“现在停在哪颗”（at）。
 * 由 js/pages.js 加载，换页后再由它调用一次。脚本、样式或索引没拿到时，看到的都是原页面。
 */
(function () {
  'use strict';
  var root = document.documentElement, still = window.matchMedia('(prefers-reduced-motion: reduce)'), TAU = Math.PI * 2, RAD = Math.PI / 180;
  function el(tag, cls, text) { var n = document.createElement(tag); if (cls) { n.className = cls; } if (text !== undefined) { n.textContent = text; } return n; }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function mix(a, b, t) { return a + (b - a) * t; }
  function sm(a, b, x) { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); }
  function ease(x) { return x < .5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; }
  function rnd(n) { var x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); }
  function nameOf(path) { try { return decodeURIComponent(path); } catch (e) { return path; } }
  function each(list, fn) { Array.prototype.forEach.call(list, fn); }

  // ---------------------------------------------------------------- 全站文章，新的在前
  var index = null, stop = null; // stop：索引还没下完就去了用不着它的页面，停掉，把网速让给那一页的文字
  function posts() {
    if (!index) {
      stop = window.AbortController ? new AbortController() : null;
      var source = window.AwaySearch ? window.AwaySearch.readIndex(stop && stop.signal) :
        window.fetch('/local-search.xml', stop ? { signal: stop.signal } : {}).then(function (r) {
          if (!r.ok) { throw new Error('no index'); }
          return r.text();
        }).then(function (t) { return new DOMParser().parseFromString(t, 'application/xml'); });
      var job = index = source.then(function (d) {
        var pick = function (e, s) { return Array.prototype.map.call(e.querySelectorAll(s), function (n) { return n.textContent.trim(); }); }, out = [];
        each(d.querySelectorAll('entry'), function (e) {
          var url = pick(e, 'url')[0] || '', m = /^\/(\d{4})\/(\d\d)\/(\d\d)\//.exec(url); if (!m) { return; }
          out.push({ title: pick(e, 'title')[0], url: url, y: +m[1], day: m[2] + '.' + m[3], date: m[1] + '.' + m[2] + '.' + m[3], cats: pick(e, 'categories > category'), tags: pick(e, 'tags > tag') });
        });
        if (!out.length) { throw new Error('empty index'); } stop = null;
        return out.sort(function (a, b) { return a.date < b.date ? 1 : a.date > b.date ? -1 : 0; });
      });
      job.catch(function () { if (job === index) { index = stop = null; } });
    }
    return index;
  }

  // ---------------------------------------------------------------- 画布和版面
  var spots = {};
  function spot(c) { // 一颗星的光晕
    if (spots[c]) { return spots[c]; }
    var k = document.createElement('canvas'); k.width = k.height = 64; var q = k.getContext('2d'); if (!q) { return k; } var r = q.createRadialGradient(32, 32, 0, 32, 32, 32);
    [[0, 1], [.16, .75], [.4, .18], [1, 0]].forEach(function (s) { r.addColorStop(s[0], 'rgba(' + c + ',' + s[1] + ')'); }); q.fillStyle = r; q.fillRect(0, 0, 64, 64); return (spots[c] = k);
  }
  /*
   * 一页的版面：铺满一屏，画布在底，字在上。
   * k：字和间距的比例（1440×900 时是 1）；tall：竖屏，星球在上面、内容在下面；u：设计稿里的 1 像素现在是多少。
   */
  function Stage(kind, board, alive) {
    var S = { W: 0, H: 0, vh: 0, k: 1, tall: false, calm: still.matches, T: 0, box: el('section', 'co co-' + kind + ' ap-ui'), cv: el('canvas') };
    S.cv.setAttribute('aria-hidden', 'true'); S.box.appendChild(S.cv); S.g = S.cv.getContext && S.cv.getContext('2d');
    S.add = function (n) { S.box.appendChild(n); return n; };
    S.head = function (t, sub) { S.h = S.add(el('h1', 'co-h', t)); S.sub = S.add(el('p', 'co-sub', sub)); };
    S.foot = function (list, label) { // 底下一排：[[字, 网址或空, 点了做什么]…]
      var nav = el('nav', 'co-foot'); nav.setAttribute('aria-label', label); S.marks = list.map(function (q) {
        var b = nav.appendChild(el(q[1] ? 'a' : 'button', '', q[0])); if (q[1]) { b.href = q[1]; } else { b.type = 'button'; } b.addEventListener('click', function (e) { if (q[1] && (e.metaKey || e.ctrlKey || e.shiftKey || e.button)) { return; } e.preventDefault(); q[2](); }); return b;
      }); S.nav = S.add(nav); return nav;
    };
    S.mark = function (i) {
      if (S.refresh) { S.refresh(); }
      S.marks.forEach(function (b, k) { b.classList.toggle('co-on', k === i); if (k === i) { b.setAttribute('aria-current', 'true'); } else { b.removeAttribute('aria-current'); } });
      var b = S.marks[i]; if (b && S.nav.scrollWidth > S.nav.clientWidth) { S.nav.scrollTo({ left: b.offsetLeft - (S.nav.clientWidth - b.offsetWidth) / 2, behavior: S.calm ? 'instant' : 'smooth' }); }
    };
    S.star = function (x, y, r, a, c) { var g = S.g; if (a <= .01) { return; } g.globalAlpha = Math.min(1, a); g.drawImage(spot(c), x - r * 5, y - r * 5, r * 10, r * 10); g.fillStyle = '#fff'; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); g.globalAlpha = 1; };
    var lines = null;
    S.warp = function (v, vx, vy, d) { // 镜头推进时的星线
      var a = Math.min(1, Math.abs(v) * 1.3), g = S.g; if (a < .02 || S.calm) { return; }
      if (!lines) { lines = []; for (var i = 0; i < 220; i += 1) { lines.push([(rnd(i) - .5) * 1.18, (rnd(i + 500) - .5) * 1.22, .1 + .9 * rnd(i + 900)]); } } g.lineCap = 'round'; g.strokeStyle = '#dbe9f4';
      lines.forEach(function (s) {
        s[2] -= v * d * .95; if (s[2] < .1) { s[2] += .9; } if (s[2] > 1) { s[2] -= .9; }
        var z = s[2], e = z + v * .075, w = S.W * .42, h = S.vh * .42, x = vx + s[0] * w / z, y = vy + s[1] * h / z; if (x < -200 || x > S.W + 200 || y < -200 || y > S.H + 200) { return; }
        g.globalAlpha = a * (1 - z) * .9; g.lineWidth = .7 + 1.3 * (1 - z); g.beginPath(); g.moveTo(vx + s[0] * w / e, vy + s[1] * h / e); g.lineTo(x, y); g.stroke();
      }); g.globalAlpha = 1;
    };
    S.fit = function () {
      S.vh = window.innerHeight; S.W = root.clientWidth; S.tall = S.W < S.vh; S.calm = still.matches;
      S.k = S.tall ? clamp(S.W / 390, .82, 1.5) : clamp(Math.min(S.W / 1440, S.vh / 900), .62, 1.35); S.box.style.setProperty('--k', S.k.toFixed(3)); S.box.classList.toggle('co-tall', S.tall);
      S.x0 = S.tall ? 24 * S.k : Math.max(28, S.W * .0625); S.box.style.setProperty('--x', S.x0.toFixed(1) + 'px'); if (S.before) { S.before(); }
      S.H = Math.min(S.box.offsetHeight, S.vh * 1.8); S.cv.style.height = S.H + 'px'; var D = Math.min(S.tall ? 2 : 1.6, Math.max(1, window.devicePixelRatio || 1)); S.D = D; var width = Math.round(S.W * D), height = Math.round(S.H * D);
      if (S.cv.width !== width) { S.cv.width = width; }
      if (S.cv.height !== height) { S.cv.height = height; }
      S.waiting = false;
      if (S.layout) { S.layout(); }
    };
    S.go = function (draw) { // draw(过了几秒) 返回 true = 这一帧在动，要跟满刷新率；平时 30 帧就够
      board.insertBefore(S.box, board.firstChild); root.classList.add('co-live'); board.classList.add('co-board'); S.fit();
      var raf = 0, last = 0, busy = true, closed = false;
      // 减少动态效果时只在内容、尺寸或交互发生变化后重画。多次请求合并到同一帧。
      function refresh() {
        if (!closed && !raf) { raf = window.requestAnimationFrame(tick); }
      }
      S.refresh = refresh;
      function size() { S.fit(); busy = true; last = 0; refresh(); }
      function tick(t) {
        raf = 0;
        if (closed) { return; }
        var gap = t - last, g = S.g;
        if (!S.calm) {
          refresh();
          // 切换时降低空闲前景的刷新频率，点击和栏目自身的过渡继续响应。
          var cruising = root.classList.contains('voyage-flying');
          if ((last && !busy && gap < (cruising ? 95 : 30)) || window.pageYOffset > S.H) { return; }
        }
        // 飞行期间前景尚未开始发波，保留已画好的头像，避免反复清空整屏透明画布。
        if (S.waiting && S.inFlight && S.inFlight()) { return; }
        var d = last ? Math.min(.1, gap / 1000) : .016;
        last = t;
        if (!S.calm) { S.T += d; }
        g.setTransform(S.D, 0, 0, S.D, 0, 0);
        g.globalAlpha = 1;
        g.globalCompositeOperation = 'source-over';
        g.clearRect(0, 0, S.W, S.H);
        busy = draw(d);
      }
      refresh();
      window.addEventListener('resize', size);
      window.addEventListener('voyageready', refresh);
      if (still.addEventListener) { still.addEventListener('change', size); }
      if (document.fonts) { document.fonts.ready.then(function () { if (!closed && S.box.isConnected) { size(); } }); }
      var interactions = ['pointerover', 'pointerout', 'focusin', 'focusout'];
      interactions.forEach(function (name) { S.box.addEventListener(name, refresh); });
      alive.push(function () {
        closed = true;
        window.cancelAnimationFrame(raf);
        window.removeEventListener('resize', size);
        window.removeEventListener('voyageready', refresh);
        interactions.forEach(function (name) { S.box.removeEventListener(name, refresh); });
        if (still.removeEventListener) { still.removeEventListener('change', size); }
        root.classList.remove('co-live', 'co-tied');
      });
    };
    if (!S.g) { S.g = new Proxy({}, { get: function () { return function () { return { addColorStop: function () {} }; }; }, set: function () { return true; } }); } // 画布用不了：只排字
    return S;
  }
  function put(url) { try { window.history.replaceState(window.history.state, '', url); } catch (e) { /* 地址栏改不了也不影响看 */ } }
  function show(n, a) { n.style.opacity = a.toFixed(3); n.style.visibility = a < .03 ? 'hidden' : 'visible'; }
  // 列表太长时：滚轮、拖动、方向键都能转。off：现在转到第几条
  function reel(S, pad, R) { // R.n() 一共几条，R.half() 上下各露几条，R.off
    var y = null, moved = 0, push = function (v) { var n = R.n(), h = R.half(); if (n <= 2 * h + 1) { return false; } var a = R.want === null ? R.off : R.want, b = clamp(a + v, h - 1, n - h); R.want = b; if (b !== a) { S.refresh(); } return b !== a; };
    pad.addEventListener('wheel', function (e) { if (push(clamp(e.deltaY / 60, -1.2, 1.2))) { e.preventDefault(); } }, { passive: false });
    pad.addEventListener('pointerdown', function (e) { if (e.pointerType !== 'mouse' || !e.button) { y = e.clientY; moved = 0; } });
    pad.addEventListener('pointermove', function (e) { if (y === null) { return; } var v = y - e.clientY; moved += Math.abs(v); push(v / R.gap()); y = e.clientY; });
    ['pointerup', 'pointercancel', 'pointerleave'].forEach(function (t) { pad.addEventListener(t, function () { y = null; }); });
    pad.addEventListener('click', function (e) { if (moved > 8) { e.preventDefault(); e.stopPropagation(); } moved = 0; }, true); pad.addEventListener('dragstart', function (e) { e.preventDefault(); });
    R.mid = function () { var n = R.n(), h = R.half(); R.want = null; R.off = n > 2 * h + 1 ? h - 1 : (n - 1) / 2; }; R.long = function () { return R.n() > 2 * R.half() + 1; };
    R.step = function (d) { if (R.want === null) { return false; } R.off = S.calm ? R.want : mix(R.off, R.want, 1 - Math.exp(-d * 9)); return Math.abs(R.off - R.want) > .002; };
    R.see = function (i) { if (R.long()) { R.want = clamp(i, R.half() - 1, R.n() - R.half()); S.refresh(); } };
    return R;
  }

  // ---------------------------------------------------------------- 标签：写在同一篇文章里的标签连成一个星座
  /*
   * 按写作先后一篇篇读：新标签连到同一篇里已经有的标签上；一个星座超过 15 颗，最大的一枝独立出去。位置全是算出来的，不用手摆。
   * 一屏放得下时直接显示所有标签；放不下（标签很多、手机）时先只写星座名，点一个，镜头推进去再显示里面的标签。
   */
  function chart(list, tall) {
    var tag = {}, groups = [], n = 0, px = tall ? 16 : 18;
    function join(t, par, G) { var o = tag[t] = { n: t, c: 0, par: par, kids: [], g: G, id: n, x: 0, y: 0 }; n += 1; G.list.push(o); if (par) { par.kids.push(o); } return o; }
    list.forEach(function (p) {
      var old = p.tags.filter(function (t) { return tag[t]; }).sort(function (a, b) { return tag[b].c - tag[a].c; })[0], base = old && tag[old];
      p.tags.forEach(function (t) { if (!tag[t]) { if (!base) { var G = { list: [] }; groups.push(G); base = join(t, null, G); } else { join(t, base, base.g); } } tag[t].c += 1; });
    });
    function size(o) { return 1 + o.kids.reduce(function (s, k) { return s + size(k); }, 0); }
    function move(o, G) { o.g = G; G.list.push(o); o.kids.forEach(function (k) { move(k, G); }); }
    function split(G) {
      while (G.list.length > 15) {
        var c = G.list.filter(function (o) { return o.par && size(o) > 4 && size(o) < 14; }).sort(function (a, b) { return size(b) - size(a); })[0]; if (!c) { return; }
        var N = { list: [] }; c.par.kids = c.par.kids.filter(function (k) { return k !== c; }); c.par = null; move(c, N); G.list = G.list.filter(function (o) { return o.g === G; }); groups.push(N);
      }
    }
    for (var gi = 0; gi < groups.length; gi += 1) { split(groups[gi]); }
    function side(p, q, r) { return (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x); }
    function hit(a, b, c, d) { return side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0; }
    function wide(q) { return Array.from(q.n).reduce(function (w, c) { return w + (c.charCodeAt(0) > 255 ? px : px * .52); }, 16); }
    function over(a, b, q) { var w = wide(q); for (var i = 1; i < 14; i += 1) { var x = a.x + (b.x - a.x) * i / 14 - q.x, y = a.y + (b.y - a.y) * i / 14 - q.y; if (x > -9 && x < w && Math.abs(y) < 13) { return true; } } return false; } // 线会不会压到这颗星或它的名字
    var reach = tall ? [[92, 116, 140], [180, 220]] : [[104, 132, 164, 204], [244, 290, 340]], sx = tall ? .84 : 1.2, sy = tall ? .95 : .84, gapX = tall ? 118 : 138, flat = tall ? .8 : 1.7;
    groups.forEach(function (G) {
      var done = []; G.list.sort(function (a, b) { return a.id - b.id; });
      G.list.forEach(function (o) {
        if (!o.par || done.indexOf(o.par) < 0) { if (!done.length) { done.push(o); return; } o.par = done[0]; }
        var best = null, bs = -1e9;
        reach.forEach(function (far) {
          if (best) { return; }
          for (var i = 0; i < 30; i += 1) { far.forEach(function (L) {
            var a = (i + rnd(o.id)) * Math.PI / 15, p = { n: o.n, x: o.par.x + Math.cos(a) * L * sx, y: o.par.y + Math.sin(a) * L * sy }, m = Math.min.apply(null, done.map(function (q) { return Math.max(Math.abs(p.x - q.x) / gapX, Math.abs(p.y - q.y) / 46); })); if (m < 1) { return; }
            var s = Math.min(m, 2) * .8 - L * .004 - Math.hypot(p.x / flat, p.y) * .0046 + rnd(o.id * 31 + i) * .45;
            done.forEach(function (q) {
              if (q !== o.par && over(o.par, p, q)) { s -= 1.6; } if (q.par && over(q.par, q, p)) { s -= 1.6; } if (q.par && q.par !== o.par && q !== o.par && hit(o.par, p, q.par, q)) { s -= 2; }
              var z = q.par === o.par ? q : q === o.par ? o.par.par : null; if (z) { var k = Math.abs(Math.atan2(p.y - o.par.y, p.x - o.par.x) - Math.atan2(z.y - o.par.y, z.x - o.par.x)); k = Math.min(k, TAU - k); if (k < .7) { s -= 1.3; } if (Math.abs(k - Math.PI) < .28) { s -= .8; } }
            });
            if (over(o.par, p, o.par)) { s -= .5; } if (s > bs) { bs = s; best = p; }
          }); }
        });
        o.x = best.x; o.y = best.y; done.push(o);
      });
      G.list.forEach(function (o) { // 线从名字上穿过去，就把名字换到左边
        var w = wide(o), bad = function (l) {
          var v = 0; G.list.forEach(function (q) {
            if (q.par) { for (var i = 0; i <= 24; i += 1) { var x = q.x + (q.par.x - q.x) * i / 24, y = q.y + (q.par.y - q.y) * i / 24, at = l ? o.x - x : x - o.x; if (at > 9 && at < w + 12 && Math.abs(y - o.y) < 12) { v += q === o || q.par === o ? 1 : 1.4; } } } if (q === o) { return; }
            var a0 = q.left ? q.x - wide(q) - 12 : q.x - 10, a1 = q.left ? q.x + 10 : q.x + wide(q) + 12, b0 = l ? o.x - w - 12 : o.x + 10, b1 = l ? o.x - 10 : o.x + w + 12; if (a0 < b1 && a1 > b0 && Math.abs(q.y - o.y) < 25) { v += 30; }
          }); return v;
        }; if (bad(true) < bad(false) - .5) { o.left = true; }
      });
      var ink = function (f, of) { return f.apply(null, G.list.map(of)); }; // 连名字一起算的边界
      G.x0 = ink(Math.min, function (o) { return o.x - (o.left ? wide(o) + 18 : 14); }); G.x1 = ink(Math.max, function (o) { return o.x + (o.left ? 14 : wide(o) + 18); }); G.y0 = ink(Math.min, function (o) { return o.y; }) - 20; G.y1 = ink(Math.max, function (o) { return o.y; }) + 20;
      G.w = G.x1 - G.x0; G.h = G.y1 - G.y0; G.main = G.list.slice().sort(function (a, b) { return b.c - a.c || a.id - b.id; })[0];
    });
    groups.sort(function (a, b) { return b.list.length - a.list.length || b.w * b.h - a.w * a.h; }); return { tag: tag, groups: groups };
  }
  /*
   * 把星座一个个摆进 RW×RH 的版面：换着先后次序各摆一遍，挑放得最大、左右上下最匀称的；还有空地就往四边匀开。
   * lab：每个星座下面给名字留多高。返回缩放倍数。
   */
  function pack(groups, RW, RH, lab) {
    var gap = 46, A = RW / RH, n = groups.length, best = null, i; lab = lab || 0;
    var B = groups.map(function (G) { return { G: G, w: Math.max(G.w, lab ? (Array.from(G.main.n).reduce(function (m, c) { return m + (c.charCodeAt(0) > 255 ? 1 : .56); }, 0) + 2) * lab * .5 : 0), h: G.h + lab }; });
    function lay(order) {
      var put = [], box = null;
      order.forEach(function (b) {
        var pick = null, bs = 1e12, w = (b.w + gap) / 2, h = (b.h + gap) / 2, at = put.length ? [] : [[0, 0]];
        put.forEach(function (q) { var dx = w + (q.b.w + gap) / 2, dy = h + (q.b.h + gap) / 2; for (var t = -1; t <= 1.01; t += .5) { at.push([q.x + dx, q.y + t * dy], [q.x - dx, q.y + t * dy], [q.x + t * dx, q.y + dy], [q.x + t * dx, q.y - dy]); } });
        at.forEach(function (p) {
          if (put.some(function (q) { return Math.abs(q.x - p[0]) < w + (q.b.w + gap) / 2 - 1 && Math.abs(q.y - p[1]) < h + (q.b.h + gap) / 2 - 1; })) { return; }
          var e = box ? [Math.min(box[0], p[0] - w), Math.max(box[1], p[0] + w), Math.min(box[2], p[1] - h), Math.max(box[3], p[1] + h)] : [p[0] - w, p[0] + w, p[1] - h, p[1] + h], s = Math.max(e[1] - e[0], (e[3] - e[2]) * A) + .06 * (e[1] - e[0] + (e[3] - e[2]) * A) + .02 * Math.hypot(p[0], p[1] * A); if (s < bs) { bs = s; pick = [p, e]; }
        }); put.push({ b: b, x: pick[0][0], y: pick[0][1] }); box = pick[1];
      });
      var W = box[1] - box[0] - gap, H = box[3] - box[2] - gap, cx = (box[0] + box[1]) / 2, cy = (box[2] + box[3]) / 2, m = 0, mx = 0, my = 0, s = Math.min(1, RW / W, RH / H); put.forEach(function (q) { var a = q.b.w * q.b.h; q.x -= cx; q.y -= cy; m += a; mx += a * q.x; my += a * q.y; });
      return { put: put, s: s, score: s - .9 * (Math.abs(mx / m) / W + Math.abs(my / m) / H) };
    }
    for (i = 0; i < (n < 3 ? 1 : 40); i += 1) { var L = lay(i ? B.slice().sort(function (a, b) { return rnd(B.indexOf(a) + i * 31.7) - rnd(B.indexOf(b) + i * 31.7); }) : B); if (!best || L.score > best.score + .001) { best = L; } }
    var fx = 1.4, fy = 1.4; best.put.forEach(function (q) { if (Math.abs(q.x) > 1) { fx = Math.min(fx, (RW / best.s - q.b.w) / 2 / Math.abs(q.x)); } if (Math.abs(q.y) > 1) { fy = Math.min(fy, (RH / best.s - q.b.h) / 2 / Math.abs(q.y)); } }); fx = Math.max(1, fx); fy = Math.max(1, fy);
    best.put.forEach(function (q) { var G = q.b.G; G.wx = q.x * fx; G.wy = q.y * fy - lab / 2; var ox = G.wx - (G.x0 + G.x1) / 2, oy = G.wy - (G.y0 + G.y1) / 2; G.list.forEach(function (o) { o.x += ox; o.y += oy; }); G.x0 += ox; G.x1 += ox; G.y0 += oy; G.y1 += oy; }); return best.s;
  }
  function tags(board, alive, all, at) {
    var S = Stage('tags', board, alive), old = all.slice().reverse(), on = null, M = null, OV = 1, cam = null, fly = null, lit = 0, dim = 0, vel = 0, names = [], C = [0, 0], Z = null, F = 1, far = false, build = null, total = {}, V = window.AwayVoyage;
    old.forEach(function (p) { p.tags.forEach(function (t) { total[t] = 1; }); }); if (!Object.keys(total).length) { return false; }
    S.head('标签', ''); S.sub.setAttribute('aria-live', 'polite'); var list = S.add(el('div', 'co-list')), stars = {}, main = [];
    Object.keys(total).forEach(function (t) { var a = el('a', 'co-tag'); a.href = '/tags/' + encodeURIComponent(t) + '/'; a.appendChild(el('span', '', t)); a.addEventListener('click', function (e) { if (e.metaKey || e.ctrlKey || e.shiftKey) { return; } e.preventDefault(); pick(on === t ? null : t); }); stars[t] = S.add(a); });
    S.box.addEventListener('click', function (e) { if (on && (e.target === S.cv || e.target === S.box)) { pick(null); } });

    function aim(t) {
      if (!t) { return { x: 0, y: 0, s: OV }; } var o = M.tag[t], G = o.g, s = clamp(Math.min(1.3 * F, Z.w / G.w, Z.h / G.h), S.tall ? .8 : S.vh < 520 ? .5 : .76, 1.4), fx = G.w * s > Z.w + 4, fy = G.h * s > Z.h + 4; // 星座比版面还大：以点中的那颗为中心
      return { x: fx ? clamp(o.x, G.x0 + Z.w / 2 / s, G.x1 - Z.w / 2 / s) : G.wx, y: fy ? clamp(o.y, G.y0 + Z.h / 2 / s, G.y1 - Z.h / 2 / s) : G.wy, s: s };
    }
    function pick(t, now) {
      var a = cam, b = aim(t); fly = now ? null : { a: a, b: b, t: 0, far: on && t && M.tag[t].g !== M.tag[on].g, stay: Math.abs(a.s - b.s) < .01 && Math.hypot(a.x - b.x, a.y - b.y) < 1 }; if (now) { cam = b; dim = t ? 1 : 0; }
      lit = S.T; on = t; words(); if (!now) { put(t ? stars[t].getAttribute('href') : '/tags/'); }
    }
    function words() {
      var mine = on ? all.filter(function (p) { return p.tags.indexOf(on) >= 0; }) : [], G = on && M.tag[on].g;
      S.h.textContent = on || '标签'; S.sub.textContent = on ? mine.length + ' 篇' : Object.keys(M.tag).length + ' 个'; S.box.classList.toggle('co-in', !!on);
      if (on) { list.textContent = ''; mine.forEach(function (p) { var a = el('a', ''); a.href = p.url; a.appendChild(el('span', '', p.title)); a.appendChild(el('time', '', p.date)); list.appendChild(a); }); list.scrollTop = 0; list.classList.toggle('co-more', mine.length > 3); }
      Object.keys(stars).forEach(function (t) { stars[t].classList.toggle('co-on', t === on); if (t === on) { stars[t].setAttribute('aria-current', 'true'); } else { stars[t].removeAttribute('aria-current'); } }); S.mark(on ? main.indexOf(G) + 1 : 0);
    }
    // 先给星图、文章和导航各留一段高度。小屏能向下滚动，不把文章压到星座上。
    var top;
    S.before = function () {
      var D = V ? V.disc('jupiter') : [0, S.vh * .3, S.vh * .2];
      top = S.tall ? Math.max(S.vh * .47, Math.min(D[1] + D[2], S.vh * .64)) : Math.max(226 * S.k, 162);
      var room = S.tall ? 450 * Math.max(S.k, 1) : 370;
      S.box.style.minHeight = Math.ceil(Math.max(S.vh, top + room)) + 'px';
    };
    S.layout = function () {
      if (build !== S.tall) { // 横竖屏的星图各算一次
        build = S.tall; M = chart(old, S.tall); main = M.groups; names.forEach(function (n) { n.remove(); }); if (S.nav) { S.nav.remove(); }
        names = main.map(function (G) { var b = el('button', 'co-name', G.main.n); b.type = 'button'; b.appendChild(el('small', '', String(G.list.length))); b.addEventListener('click', function () { pick(G.main.n); }); return S.add(b); });
        S.foot([['全部', '/tags/', function () { pick(null); }]].concat(main.map(function (G) { return [G.main.n, stars[G.main.n].getAttribute('href'), function () { pick(G.main.n); }]; })), '星座');
        Object.keys(stars).forEach(function (t) { var o = M.tag[t], s = stars[t].firstChild; stars[t].classList.toggle('co-left', !!o.left); s.style.fontSize = 'calc(' + Math.min(26, 16 + o.c * 2.4).toFixed(1) + 'px * var(--f))'; });
      }
      var low = S.H - (S.tall ? Math.max(96 * S.k, 96) : Math.max(112 * S.k, 84)), R = S.tall ? S.W - 2 * 14 : Math.max(260, S.W * .445 - S.x0); C = [S.tall ? S.W / 2 : S.x0 + R / 2, (top + low) / 2];
      var back = function (G) { G.list.forEach(function (o) { if (o.x9 === undefined) { o.x9 = o.x; o.y9 = o.y; } o.x = o.x9; o.y = o.y9; }); if (G.b9 === undefined) { G.b9 = [G.x0, G.x1, G.y0, G.y1]; } G.x0 = G.b9[0]; G.x1 = G.b9[1]; G.y0 = G.b9[2]; G.y1 = G.b9[3]; }; main.forEach(back); // 摆之前先回到各自的原点
      F = Math.max(S.k, .84); far = false; OV = pack(main, R / F, (low - top) / F) * F; if (OV < .74 * F && main.length > 1) { main.forEach(back); OV = Math.min(pack(main, R / F, (low - top) / F, 84), .5) * F; far = true; } // F：字有多大，星图就跟着放多大
      var tail = (S.tall ? 146 : 170) * F; Z = S.tall ? { w: S.W - 20, h: low - tail - top + S.vh * .02, y: (top - S.vh * .02 + low - tail) / 2 } : { w: R * .92, h: low - tail - top, y: (top + low - tail) / 2 + 12 };
      cam = aim(on); fly = null; words();
    };
    S.go(function (d) {
      var g = S.g, v = 0, T = S.T;
      if (S.calm && fly) { cam = fly.b; fly = null; }
      if (fly) {
        fly.t += d / (S.calm || fly.stay ? .01 : 1.25); var q = Math.min(1, fly.t), e = ease(q), A = fly.a, B = fly.b, s = Math.pow(A.s, 1 - e) * Math.pow(B.s, e), u = Math.abs(A.s - B.s) < .05 ? e : (1 / A.s - 1 / s) / (1 / A.s - 1 / B.s); if (fly.far) { s *= 1 - .6 * Math.sin(Math.PI * e); }
        v = Math.log(s / cam.s) / d * .32; cam = { x: mix(A.x, B.x, u), y: mix(A.y, B.y, u), s: s }; if (q >= 1) { cam = B; fly = null; }
      }
      var sel = on && M.tag[on]; dim = S.calm ? (sel ? 1 : 0) : mix(dim, sel ? 1 : 0, 1 - Math.exp(-d * 4.5)); var CX = C[0], CY = mix(C[1], Z.y, dim); vel = mix(vel, v, .35); S.warp(clamp(vel, -1, 1), CX, CY, d);
      var many = far, deep = many ? Math.max(dim, sm(.5, .72, cam.s / F)) : 1, since = T - lit, lv = {}, X = function (o) { return CX + (o.x - cam.x) * cam.s; }, Y = function (o) { return CY + (o.y - cam.y) * cam.s; };
      if (sel) { (function go(o, k, from) { lv[o.n] = k; o.kids.concat(o.par || []).forEach(function (p) { if (p !== from) { go(p, k + 1, o); } }); }(sel, 0, null)); }
      main.forEach(function (G, i) {
        var mine = sel && sel.g === G, fade = mine ? 1 : 1 - .96 * dim; g.lineWidth = 1;
        G.list.forEach(function (o) {
          if (!o.par) { return; } var x1 = X(o.par), y1 = Y(o.par), x2 = X(o), y2 = Y(o), L = Math.hypot(x2 - x1, y2 - y1), r = Math.min(12, L * .18), ux = (x2 - x1) / L, uy = (y2 - y1) / L, near = mine && (o.n === on || o.par.n === on); if (Math.max(x1, x2) < -50 || Math.min(x1, x2) > S.W + 50) { return; }
          g.globalAlpha = fade * (near ? .85 : .36); g.strokeStyle = near ? '#ffc391' : '#dfeaf0'; g.beginPath(); g.moveTo(x1 + ux * r, y1 + uy * r); g.lineTo(x2 - ux * r, y2 - uy * r); g.stroke();
          if (mine && !S.calm) { var k = Math.min(lv[o.n], lv[o.par.n]), q = since * 1.5 - .5 - k * .8, w = q - Math.floor(q / 9) * 9; if (q > 0 && w < 1) { var t = lv[o.n] > lv[o.par.n] ? w : 1 - w; S.star(x1 + (x2 - x1) * t, y1 + (y2 - y1) * t, 1.5, Math.sin(w * Math.PI), '255,190,130'); } }
        });
        G.list.forEach(function (o) {
          var me = o.n === on, x = X(o), y = Y(o), a = deep * (mine || !sel ? 1 : 1 - dim), n = stars[o.n]; S.star(x, y, (1.9 + Math.min(5, Math.sqrt(o.c) * 1.75)) * mix(.62, 1, deep) * (me ? 1.25 : 1) * (S.tall ? .85 : 1), fade * (.86 + .14 * Math.sin(T * (1.1 + rnd(o.id)) + o.id * 2.1)), me ? '255,170,95' : '190,220,240');
          show(n, a); n.style.transform = 'translate(' + (x - 22).toFixed(1) + 'px,' + (y - 22).toFixed(1) + 'px)' + (o.left ? ' translateX(calc(44px - 100%))' : '');
        });
        show(names[i], (1 - deep) * (1 - dim)); names[i].style.transform = 'translate(' + (CX + (G.wx - cam.x) * cam.s).toFixed(1) + 'px,' + (CY + (G.wy + G.h / 2 - cam.y) * cam.s).toFixed(1) + 'px) translate(-50%,-2px)';
      });
      return !!fly || Math.abs(vel) > .02 || since < 6 && !!sel;
    });
    if (at && M.tag[at]) { pick(at, true); } return true;
  }

  // ---------------------------------------------------------------- 归档：一年一颗星球
  /*
   * 2022 年是月球，之后每年一颗，编号 y年份，配方在 scripts/radio/planets.json；还没做的年份先从 OWN 里轮着借。
   * 换年份是真的飞过去（AwayVoyage.era）。有三年以上时先看总览：所有年份排成一条螺线，越早越远。
   */
  var OWN = [2023, 2026, 2027, 2028, 2029, 2030];
  function ballOf(y) { return y === 2022 ? 'moon' : 'y' + (OWN.indexOf(y) >= 0 ? y : OWN[y % OWN.length]); }
  function archive(board, alive, all, at) {
    var S = Stage('archive', board, alive), V = window.AwayVoyage, live = !!(V && document.getElementById('voyage')), years = [], by = {}, on, was = 0, roll = 9, inn = 0, z = 0, bob = [], items = [], rows, D = [0, 0, 1], A = {}, first = true;
    all.forEach(function (p) { if (!by[p.y]) { by[p.y] = { y: p.y, id: ballOf(p.y), list: [] }; years.unshift(by[p.y]); } by[p.y].list.push(p); }); years.sort(function (a, b) { return a.y - b.y; });
    var map = years.map(function (q) { return [q.y, q.id]; }), whole = years.length > 2; on = by[at] ? years.indexOf(by[at]) : whole ? -1 : 0; root.classList.add('co-tied');
    S.head('', ''); S.h.setAttribute('aria-live', 'polite'); rows = S.add(el('div', 'co-rows'));
    var R = reel(S, rows, { off: 0, want: null, n: function () { return items.length; }, half: function () { return A.half; }, gap: function () { return A.gap; } });
    var balls = whole ? years.map(function (q, i) { var b = el('button', 'co-ball'), im = el('img'); b.type = 'button'; im.src = q.id === 'moon' ? '/img/voyage/moon.webp' : '/img/radio/' + q.id + '.webp'; im.alt = ''; im.decoding = 'async'; b.appendChild(im); b.appendChild(el('span', '', String(q.y))); b.addEventListener('click', function () { go(i); }); return S.add(b); }) : [];
    S.foot((whole ? [['全部', '/archives/', function () { go(-1); }]] : []).concat(years.map(function (q, i) { return [String(q.y), '/archives/' + q.y + '/', function () { go(i); }]; })), '年份');
    function fill() {
      rows.textContent = ''; items = on < 0 ? [] : years[on].list.map(function (p, i) { var a = el('a', 'co-item'); a.href = p.url; a.appendChild(el('span', '', p.title)); a.appendChild(el('time', '', p.day)); a.addEventListener('focus', function () { R.see(i); }); return rows.appendChild(a); }); R.mid();
      S.h.classList.toggle('co-year', on >= 0); S.sub.textContent = (on < 0 ? all.length : items.length) + ' 篇'; S.mark(on + (whole ? 1 : 0)); if (on < 0) { S.h.textContent = '归档'; }
    }
    function go(i, now) {
      if (i === on && !now) { return; } was = (years[on] || years[i] || years[0]).y; on = i; roll = now ? 9 : 0; inn = now && !live ? 1 : 0; S.box.classList.toggle('co-all', i < 0); fill();
      if (!now && S.g && (S.tall || S.short || S.W < 920 || S.vh < 540)) {
        S.fit();
        if (S.short && window.scrollY) { window.scrollTo({top:0, behavior:'instant'}); }
      } if (!now) { put(on < 0 ? '/archives/' : '/archives/' + years[on].y + '/'); }
      if (live) { V.era(map, on < 0 ? 'years' : years[on].id, now && first && !V.state().busy); } first = false;
    }
    S.before = function () { // 竖屏：名单在星球下面，一年十篇以内都排得下
      // 窄横屏在年份下方排一段短弧，给顶栏、年份和换年按钮各留一行。
      S.short = !S.tall && (S.W < 920 || S.vh < 540) && on >= 0;
      S.box.classList.toggle('co-short', S.short);
      S.box.style.minHeight = S.short ? Math.max(S.vh, 192 + Math.min(9,items.length)*42) + 'px' : S.tall && on >= 0 ? Math.max(S.vh, S.vh * .30 + S.W * .49 + (Math.min(10, years[on].list.length) * 48 + 150) * S.k) + 'px' : '';
    };
    S.layout = function () {
      D = V ? V.disc('moon') : [S.W * .735, S.vh * .47, S.vh * .4]; var k = S.k;
      S.nav.style.top = S.tall ? (D[1] + D[2] + 14 * k).toFixed(0) + 'px' : ''; if (S.tall) { var top = D[1] + D[2] + 78 * k, low = S.H - 48 * k, r = 900 * k; A = { x: 34 * k - r, y: (top + low) / 2, r: r, dir: 1, gap: 48 * k, half: Math.max(2, Math.floor((low - top) / 48 / k / 2)) }; } else { A = { x: D[0], y: D[1], r: D[2] * 1.165, dir: -1, gap: 58 * k }; A.half = Math.max(2, Math.floor(.80 * A.r / A.gap)); }
      if (S.short) {
        var left = Math.max(25, S.x0);
        A = { x: left - 1390, y: (128 + S.H - 64) / 2, r: 1400, dir: 1, gap: 42, half: 4 };
      }
      A.step = A.gap / A.r; if (R.want === null) { R.mid(); }
    };
    function spin(i) { // 总览里第 i 年的位置：最近的一年最大，越早越往里收
      var k = years.length - 1 - i, a = (22 - 41 * k) * RAD, q = 560 * Math.pow(.835, k), w = S.tall ? S.W / 1330 : Math.min(S.W / 1440, S.vh / 900), h = S.tall ? S.vh / 1290 : w; return { x: S.W * (S.tall ? .45 : .464) + q * Math.cos(a) * w, y: S.vh * (S.tall ? .56 : .513) + q * Math.sin(a) * .74 * h, r: q * .225 * Math.pow(.985, k) * w * (S.tall ? 1.35 : 1), c: Math.cos(a), s: Math.sin(a) };
    }
    S.go(function (d) {
      var g = S.g, T = S.T, k = S.k; roll = S.calm ? 1 : roll + d / 1.7;
      if (on >= 0) { var y = String(Math.round(mix(was, years[on].y, sm(.1, .8, roll)))); if (S.h.textContent !== y) { S.h.textContent = y; } }
      if (S.calm) { inn = on >= 0 ? 2 : 0; z = on < 0 ? 1 : 0; }
      else { inn = on >= 0 && roll > .3 ? inn + d : 0; z = clamp(z + (on < 0 && roll > .3 ? 1 : -1) * d * (on < 0 ? 1.6 : 3.4), 0, 1); }
      if (whole && z > 0) { // 总览
        g.strokeStyle = '#cfdfe8'; g.lineWidth = 1; g.globalAlpha = .26 * z; g.beginPath(); for (var j = 0, N = years.length - 1; j <= N * 10; j += 1) { var c = spin(N - j / 10); g[j ? 'lineTo' : 'moveTo'](c.x, c.y); } g.stroke(); g.globalAlpha = 1;
      }
      balls.forEach(function (b, i) {
        var p = spin(i), a = sm(0, 1, z), s = p.r * 2.5, f = clamp(14 + 25 * Math.min(1, p.r / 126), 12, 40) * (S.tall ? .8 : 1), h = Math.max(22, p.r), u = p.r + f * .55 + 4, lx = p.c * (u + f * .95 * Math.abs(p.c)), ly = p.s * (u + f * .2); if (p.x + lx + f * 1.2 > S.W - 8) { lx = Math.min(0, S.W - 10 - f * 1.2 - p.x); ly = u + f * .2; } show(b, a); if (a < .03) { return; }
        b.style.width = b.style.height = 2 * h + 'px'; b.style.transform = 'translate(' + (p.x - h).toFixed(1) + 'px,' + (p.y - h + (S.calm ? 0 : Math.sin(T * .5 + i * 1.7) * p.r * .03)).toFixed(1) + 'px)'; b.firstChild.style.width = b.firstChild.style.height = s.toFixed(1) + 'px';
        b.lastChild.style.fontSize = f.toFixed(1) + 'px'; b.lastChild.style.transform = 'translate(-50%,-50%) translate(' + lx.toFixed(1) + 'px,' + ly.toFixed(1) + 'px)';
      });
      S.sub.style.opacity = on < 0 ? 1 : sm(0, .5, roll); var turning = R.step(d); if (on < 0) { return z < 1; }
      var sw = sm(0, .9, inn), big = R.long(), w = (S.tall ? (R.half() + .7) * A.step : 1.05) * sw, at2 = function (a, r) { return [A.x + A.dir * Math.cos(a) * r, A.y + Math.sin(a) * r]; };
      if (S.short) { w = Math.min(w, (Math.min(A.half, (items.length - 1) / 2) + .55) * A.step); }
      if (sw > 0) { // 刻度圈
        g.strokeStyle = '#e6eff3'; g.lineWidth = 1; g.globalAlpha = .42; g.beginPath(); for (var i = 0; i <= 60; i += 1) { var p = at2(mix(-w, w, i / 60), A.r); g[i ? 'lineTo' : 'moveTo'](p[0], p[1]); } g.stroke();
        for (var m = -60; m <= 60; m += 1) { var a = (m / 4 - (R.off - Math.floor(R.off))) * A.step; if (Math.abs(a) > w || m % 4) { continue; } var p1 = at2(a, A.r), p2 = at2(a, A.r - 5); g.globalAlpha = .4 * (1 - Math.pow(Math.abs(a) / (w || 1), 2)); g.beginPath(); g.moveTo(p1[0], p1[1]); g.lineTo(p2[0], p2[1]); g.stroke(); }
        if (!S.calm) { var c2 = (T * .22) % 1, a2 = mix(-w, w, c2), q2 = at2(a2, A.r); S.star(q2[0], q2[1], 1.4, Math.sin(c2 * Math.PI) * .9 * sw, '190,220,240'); }
      }
      items.forEach(function (n, i) {
        var a = (i - R.off) * A.step, near = Math.abs(i - R.off) / (R.half() + .4), s = sm(0, .45, inn - .25 - Math.min(9, Math.abs(i - (big ? R.off : 0))) * .07), al = s * (big ? Math.max(0, 1 - Math.pow(near, 2.4)) : 1); show(n, al); if (al < .03) { return; }
        var p = at2(a, A.r), hot = n.matches(':hover, :focus-visible'), free = S.short ? Math.min(S.W * .46, D[0] - D[2]) - p[0] - 20 : S.tall ? S.W - p[0] - 38 * k : p[0] - 24 * k - S.x0 - (p[1] < 268 * k ? 330 * k : 0); n.style.maxWidth = Math.max(120, free).toFixed(0) + 'px';
        n.style.transform = 'translate(' + (p[0] + A.dir * (22 * k + (1 - s) * 26)).toFixed(1) + 'px,' + (p[1] - 22).toFixed(1) + 'px)' + (A.dir < 0 ? ' translateX(-100%)' : '') + ' scale(' + (big ? 1.08 - .2 * Math.min(1, near) : 1).toFixed(3) + ')'; S.star(p[0], p[1], (hot ? 5 : 3.4) * s * (S.tall ? .85 : 1), al, hot ? '255,190,120' : '190,220,240');
      });
      return roll < 1.2 || inn < 1.6 || turning;
    });
    go(on, true); return true;
  }

  // ---------------------------------------------------------------- 分类：一个分类一条轨道，文章是轨道上的光点
  /*
   * 总览时每条轨道上露出最近几篇；点一个分类，它的文章绕火星飞一圈，再在左侧排好，太多时可以转。竖屏放不下轨道上的字，标题改列在星球下面。
   */
  var SPOTS = [[[186, 0], [163, 0], [144, 0], [126, 0]], [[190, 1], [155, 1], [226, .36]]], NAMES = [[-884, -7], [-562, -281]]; // 最近几篇停在几度、字在点的哪一侧（0 右 1 左）；分类名的位置
  function category(board, alive, all, at) {
    var S = Stage('category', board, alive), V = window.AwayVoyage, cats = [], by = {}, on = null, D = [0, 0, 1], q = 1, many; root.classList.add('co-tied');
    all.forEach(function (p) { p.cats.forEach(function (c) { if (!by[c]) { by[c] = { n: c, list: [], f: 0, dim: 0, lap: 1, na: 1 }; cats.push(by[c]); } by[c].list.push(p); }); }); if (!cats.length) { return false; }
    many = cats.length > 2; cats.sort(function (a, b) { return b.list.length - a.list.length; }); S.head('分类', ''); S.sub.setAttribute('aria-live', 'polite');
    var rows = S.add(el('div', 'co-rows')), half = 4;
    cats.forEach(function (o, j) {
      o.a = cats.length < 3 ? [806, 520][j] : mix(840, 430, j / (cats.length - 1)); o.inc = .372 - .007 * j; o.box = rows.appendChild(el('section', '')); o.name = o.box.appendChild(el('a', 'co-name', o.n)); o.name.href = '/categories/' + encodeURIComponent(o.n) + '/'; o.name.appendChild(el('small', '', String(o.list.length))); o.name.addEventListener('click', function (e) { if (e.metaKey || e.ctrlKey || e.shiftKey) { return; } e.preventDefault(); pick(on === o ? null : o); });
      o.els = o.list.map(function (p, i) { var a = el('a', 'co-item'); a.href = p.url; a.appendChild(el('span', '', p.title)); a.appendChild(el('time', '', p.date)); a.addEventListener('focus', function () { if (on === o) { o.R.see(i); } }); if (i > 4) { a.classList.add('co-rest'); } return o.box.appendChild(a); });
      o.R = reel(S, o.box, { off: 0, want: null, n: function () { return on === o && !S.tall ? o.list.length : 0; }, half: function () { return half; }, gap: function () { return 58 * S.k; } });
    });
    S.foot([['全部', '/categories/', function () { pick(null); }]].concat(cats.map(function (o) { return [o.n, o.name.getAttribute('href'), function () { pick(o); }]; })), '分类');
    function pick(o, now) {
      if (o === on && !now) { return; } cats.forEach(function (c) { if (now) { c.f = c === o ? 1 : 0; c.dim = o && c !== o ? 1 : 0; c.na = o ? 0 : 1; } else if (!o || c === o || c === on) { c.lap = 0; } c.box.classList.toggle('co-on', c === o); }); on = o; if (o) { o.R.mid(); }
      S.box.classList.toggle('co-in', !!o); S.h.textContent = o ? o.n : '分类'; S.sub.textContent = (o ? o.list.length : all.length) + ' 篇'; S.mark(o ? cats.indexOf(o) + 1 : 0); if (S.tall && !now) { S.fit(); } if (!now) { put(o ? o.name.getAttribute('href') : '/categories/'); }
    }
    S.before = function () { var n = on ? on.list.length : cats.reduce(function (m, o) { return m + Math.min(5, o.list.length); }, 0); S.box.style.minHeight = S.tall ? Math.max(S.vh, S.vh * .30 + S.W * .40 + (n * 40 + (on ? 1 : cats.length) * 58 + 130) * S.k) + 'px' : ''; };
    S.layout = function () { D = V ? V.disc('mars') : [S.W * .735, S.vh * .47, S.vh * .3]; q = D[2] / 270; S.nav.style.top = S.tall ? (D[1] + D[2] + 24 * S.k).toFixed(0) + 'px' : ''; rows.style.top = S.tall ? (D[1] + D[2] + 76 * S.k).toFixed(0) + 'px' : ''; each(rows.querySelectorAll('.co-item, .co-name'), function (n) { n.style.cssText = ''; }); };
    function pt(a, inc, t) { var x = a * Math.cos(t), y = a * Math.sin(t) * inc; return { x: D[0] + x * .97437 - y * .22495, y: D[1] + x * .22495 + y * .97437, z: Math.sin(t) }; } // z 大于 0 是绕到火星前面
    function hid(p) { return p.z < 0 && Math.hypot(p.x - D[0], p.y - D[1]) < D[2]; }
    S.go(function (d) {
      var g = S.g, T = S.T, busy = false, taken = [], bs = (S.tall ? .8 : 1) * clamp(S.k, .8, 1.2);
      cats.forEach(function (o, j) {
        if (S.calm) { o.lap = 1; o.na = on ? 0 : 1; }
        var mine = on === o, k = S.calm ? 1 : 1 - Math.exp(-d * 3.2), l0 = ease(o.lap); o.f = mix(o.f, mine ? 1 : 0, k); o.dim = mix(o.dim, on && !mine ? 1 : 0, k); o.lap = Math.min(1, o.lap + d / (S.calm ? .02 : 2)); var turn = (ease(o.lap) - 1) * TAU, sp = (ease(o.lap) - l0) / Math.max(d, .001); busy = busy || o.lap < 1 || Math.abs(o.f - (mine ? 1 : 0)) > .004; busy = o.R.step(d) || busy;
        var a = S.tall ? D[2] * mix(1.62 - .32 * j / Math.max(1, cats.length - 1), 1.46, o.f) : q * mix(o.a, 640, o.f), inc = S.tall ? mix(.40, .52, o.f) : mix(o.inc, .6, o.f), al = 1 - .88 * o.dim, run = [];
        var flush = function () { if (run.length > 1) { g.beginPath(); run.forEach(function (p, i) { g[i ? 'lineTo' : 'moveTo'](p.x, p.y); }); g.stroke(); } run = []; }; g.lineWidth = 1; g.strokeStyle = '#f6ddd0'; // 轨道绕到火星背后的一段不画
        for (var i = 0; i <= 180; i += 1) { var p = pt(a, inc, i * Math.PI / 90), h = hid(p); g.globalAlpha = al * (p.z < 0 ? .26 : .46) * (1 + .5 * o.f); run.push(p); if (h) { run.pop(); flush(); } else if (i % 15 === 0) { flush(); run = [p]; } } flush();
        if (!S.calm) { var t0 = T * (.42 - j * .1) + j * 2; g.fillStyle = '#ffd9c4'; for (var m = 0; m < 26; m += 1) { var c = pt(a, inc, t0 - m * .012); if (!hid(c)) { g.globalAlpha = al * Math.pow(1 - m / 26, 2) * .8; g.beginPath(); g.arc(c.x, c.y, 1.5 * (1 - m / 40), 0, 7); g.fill(); } } }
        var lots = many || S.vh < 520, base = 146 + 62 * j / Math.max(1, cats.length - 1), S0 = lots ? [[base - 8, 0], [base - 17, 0], [base - 26, 0]] : SPOTS[j], n = o.list.length, big = o.R.long(), still2 = 1 - Math.min(1, sp * 6);
        o.els.forEach(function (e, i) {
          var home = S0[i], seat = 156 - (i - (mine ? o.R.off : (n - 1) / 2)) * (S.tall ? 13 : -10.5) * -1, near = Math.abs(i - o.R.off) / (half + .6), out = !home && !mine && o.f < .3 || S.tall && !home || mine && big && near > 1; if (out) { if (!S.tall) { show(e, 0); } return; }
          var drift = S.calm ? 0 : Math.sin(T * .24 + j * 2 + i * .3) * 1.6, A = mix((home ? home[0] : seat) + drift, S.tall ? home[0] + drift : seat + drift * .5, o.f) * RAD + turn, p = pt(a, inc, A), h = hid(p), fade = al * (mine && big ? Math.max(0, 1 - Math.pow(near, 2.4)) : 1);
          if (sp > .02) { var len = .05 + Math.min(.9, Math.abs(sp) * .62), l = p; g.strokeStyle = '#ffb48e'; for (var k2 = 1; k2 < 46; k2 += 1) { var r = pt(a, inc, A - len * k2 / 46); if (!hid(r) && !hid(l)) { g.globalAlpha = fade * Math.pow(1 - k2 / 46, 1.8) * .85; g.lineWidth = 5.4 * (1 - k2 / 50) * bs; g.beginPath(); g.moveTo(l.x, l.y); g.lineTo(r.x + (r.x - l.x) * .06, r.y + (r.y - l.y) * .06); g.stroke(); } l = r; } g.lineWidth = 1; }
          if (!h) { S.star(p.x, p.y, (p.z > 0 ? 4.3 : 3.7) * bs * (!S.tall && e.matches(':hover, :focus-visible') ? 1.35 : 1), fade, '255,160,115'); } if (S.tall) { return; }
          var side = mix(home ? home[1] : 1, 1, o.f), up = home && home[1] === .36 ? (1 - o.f) * -30 * S.k : 0, x = p.x + mix(18, -22, side) * S.k, y = p.y + up, w = e.offsetWidth, r2 = [x - w * side, y - 13, x + w * (1 - side), y + 13], clash = !on && still2 > .9 && (lots || taken.some(function (b) { return r2[0] < b[2] && r2[2] > b[0] && r2[1] < b[3] && r2[3] > b[1]; })); // 总览里字和字撞上了（或者分类有三个以上），就只留光点
          if (!clash && !on) { taken.push(r2); } e.classList.toggle('co-full', o.f > .4); show(e, clash ? 0 : fade * still2 * (1 - o.dim)); e.style.transform = 'translate(' + x.toFixed(1) + 'px,' + (y - 22).toFixed(1) + 'px) translateX(' + (-100 * side).toFixed(1) + '%)'; e.style.maxWidth = Math.max(140, side > .5 ? x - S.x0 * .5 : 320 * S.k).toFixed(0) + 'px';
        });
        if (S.tall) { return; } o.na = mix(o.na, on ? 0 : 1, 1 - Math.exp(-d * 5)); show(o.name, o.na); var N = !lots && NAMES[j], c3 = pt(a, inc, base * RAD); o.name.style.pointerEvents = on ? 'none' : ''; o.name.style.transform = N ? 'translate(' + Math.max(S.x0, D[0] + N[0] * q).toFixed(0) + 'px,' + (D[1] + N[1] * q).toFixed(0) + 'px)' : 'translate(' + (c3.x - 20).toFixed(0) + 'px,' + Math.max(74, c3.y - 32).toFixed(0) + 'px) translateX(-100%)';
      });
      return busy;
    });
    pick(by[at] || null, true); return true;
  }

  // ---------------------------------------------------------------- talking：一次一句，换句时字散成一个小星系，再聚成下一句
  function talking(board, alive, says) {
    // 空态不启动粒子画布和日期导航。
    if (!says.length) {
      var empty = el('section', 'co co-talking co-empty ap-ui');
      empty.appendChild(el('h1', 'co-h', 'Talking'));
      empty.appendChild(el('p', 'co-sub', '暂无动态'));
      board.insertBefore(empty, board.firstChild);
      board.classList.add('co-board');
      root.classList.add('co-live');
      alive.push(function () { root.classList.remove('co-live'); });
      return true;
    }
    var S = Stage('talking', board, alive), on = says.length - 1, text = S.add(el('p', 'co-say')), set = [], pts = null, t = 9, C = [0, 0], px = 2, FONT = 'AwaySong, "Songti SC", "Noto Serif SC", "Source Han Serif SC", serif'; text.setAttribute('aria-live', 'polite');
    S.foot(says.map(function (s, i) { return [s.date.replace(/-/g, '.'), null, function () { go(i); }]; }), '日期');
    function wrap(s) { // 按版面宽度断行，尽量断在标点后面
      var q = document.createElement('canvas').getContext('2d'), n = s.length, fs = Math.round((S.tall ? (n < 24 ? 32 : n < 40 ? 28 : 24) : (n < 24 ? 54 : n < 34 ? 48 : n < 70 ? 42 : 34)) * S.k), wide = S.tall ? S.W - 2 * S.x0 : Math.min(S.W * .425, 640 * S.k), out = [], l = ''; if (!q) { return { fs: fs, lh: Math.round(fs * 1.62), lines: [s] }; } q.font = '700 ' + fs + 'px ' + FONT;
      s.match(/[A-Za-z0-9.'’]+|[^]/gu).forEach(function (w) { if (q.measureText(l + w).width > wide && l && !/^[，。！？、；：”’）…]/.test(w)) { var m = Math.max(l.lastIndexOf('，'), l.lastIndexOf('。'), l.lastIndexOf('！'), l.lastIndexOf('？')) + 1, cut = m > l.length * .42 && m < l.length ? m : l.length; out.push(l.slice(0, cut)); l = (l.slice(cut) + w).replace(/^ /, ''); } else { l += w; } }); out.push(l); return { fs: fs, lh: Math.round(fs * 1.62), lines: out };
    }
    function write() { var s = set[on]; text.textContent = ''; s.lines.forEach(function (l) { text.appendChild(el('span', '', l)); }); text.style.fontSize = s.fs + 'px'; text.style.lineHeight = s.lh + 'px'; text.style.top = (C[1] - s.lines.length * s.lh / 2).toFixed(1) + 'px'; }
    function dust(i) { // 把一句话的字变成一堆点
      var s = set[i], c = document.createElement('canvas'), h = Math.ceil(s.lines.length * s.lh + 40), w = Math.ceil(S.tall ? S.W : S.W * .55), q, p = [], D; c.width = w; c.height = h; q = c.getContext('2d', { willReadFrequently: true }); q.font = '700 ' + s.fs + 'px ' + FONT; q.fillStyle = '#fff'; s.lines.forEach(function (l, k) { q.fillText(l, 10, 20 + k * s.lh + s.lh * .5 + s.fs * .355); });
      D = q.getImageData(0, 0, w, h).data; for (var y = 0; y < h; y += 2) { for (var x = 0; x < w; x += 2) { if (D[(y * w + x) * 4 + 3] > 110) { p.push([x + S.x0 - 10, y + C[1] - s.lines.length * s.lh / 2 - 20]); } } } return p;
    }
    function go(i) {
      if (i === on || i < 0 || i >= says.length || t < .9) { return; } if (S.calm || !S.cv.getContext('2d')) { on = i; write(); S.mark(i); return; }
      var a = dust(on), b = dust(i), N = S.tall ? 2600 : 5200, rad = (S.tall ? S.W * .56 : 540 * S.k), pick = function (l, k) { return l[Math.floor((k + rnd(k)) * l.length / N) % l.length]; }; pts = [];
      for (var k = 0; k < N; k += 1) { var A = pick(a, k), B = pick(b, k), w = rnd(k + 9), r = 26 * S.k + rad * Math.pow(w, 1.35); pts.push({ ax: A[0], ay: A[1], bx: B[0], by: B[1], r: r, f: k % 2 * Math.PI - Math.log(r / 26 / S.k) * 2.05 + (rnd(k + 5) + rnd(k + 6) - 1) * (.9 - .35 * w), z: (rnd(k + 7) - .5) * 46 * (1 - w) * S.k, d: rnd(k + 3) * .16, s: (.7 + rnd(k + 4)) * (S.tall ? .8 : 1), w: w }); } // 两条旋臂
      on = i; t = 0; S.mark(i); text.style.opacity = 0; write();
    }
    S.layout = function () { C = S.tall ? [S.W / 2, S.vh * .665] : [S.x0 + 340 * S.k, S.vh * .478]; set = says.map(function (s) { return wrap(s.text); }); pts = null; t = 9; px = S.tall ? 1.5 : 2; text.style.opacity = 1; write(); };
    var step = function (e) { if (e.altKey || e.ctrlKey || e.metaKey || /input|textarea/i.test(e.target.nodeName) || window.pageYOffset > S.vh * .5) { return; } if (e.key === 'ArrowLeft') { go(on - 1); } if (e.key === 'ArrowRight') { go(on + 1); } }, x0 = null; document.addEventListener('keydown', step); alive.push(function () { document.removeEventListener('keydown', step); });
    S.box.addEventListener('touchstart', function (e) { x0 = e.target.closest('.co-foot') ? null : e.touches[0].clientX; }, { passive: true }); S.box.addEventListener('touchend', function (e) { if (x0 === null) { return; } var v = e.changedTouches[0].clientX - x0; if (Math.abs(v) > 50) { go(on + (v < 0 ? 1 : -1)); } });
    S.go(function (d) {
      if (!pts) { return false; } t += d / 2.9; var g = S.g, u0 = Math.min(1, t), da = 1 - sm(.94, 1.04, t), B = [[], [], [], []], cx = C[0], cy = C[1] - 5 * S.k; text.style.opacity = sm(.9, 1, u0).toFixed(3); if (da <= 0) { pts = null; text.style.opacity = 1; return false; }
      pts.forEach(function (p) {
        var u = sm(p.d, p.d + .3, u0), q = sm(.56 + p.d, .8 + p.d, u0), an = p.f + t * 3.1 * (1.5 - .8 * p.w), gx = p.r * Math.cos(an), gy = p.r * Math.sin(an) * .42 + p.z, x = mix(mix(p.ax, cx + gx * .95 + gy * .33, u), p.bx, q), y = mix(mix(p.ay, cy - gx * .27 + gy * .95, u), p.by, q), fl = u * (1 - q); B[fl < .25 ? 0 : p.w < .22 ? 1 : p.w < .62 ? 2 : 3].push(x, y, p.s * mix(px * .58, p.w < .22 ? 1.5 : 1.25, fl));
      });
      var heart = sm(.2, .42, u0) * (1 - sm(.58, .8, u0)), z = S.tall ? S.W / 800 : S.k; if (heart > .01) { g.globalCompositeOperation = 'lighter'; g.save(); g.translate(cx, cy); g.rotate(-.27); g.scale(z, z * .5); g.globalAlpha = heart * .5; g.drawImage(spot('190,240,240'), -190, -190, 380, 380); g.globalAlpha = heart * .8; g.drawImage(spot('255,236,205'), -66, -66, 132, 132); g.restore(); }
      ['#ffffff', '#ffeccb', '#b6f2f0', '#4fb9c4'].forEach(function (c, k) { var b = B[k]; g.fillStyle = c; g.globalAlpha = da * [1, .95, .9, .8][k]; g.beginPath(); for (var i = 0; i < b.length; i += 3) { g.rect(b[i], b[i + 1], b[i + 2], b[i + 2]); } g.fill(); }); g.globalAlpha = 1; return true;
    }); S.mark(on); return true;
  }

  // ---------------------------------------------------------------- 关于：海王星上的空间站往外发电波，扫到哪里哪里就亮；头像是挂在天上的一个星座
  /*
   * 头像的线条和星点在 img/about/portrait.json（由 img/avatar.png 描出来，512 见方的坐标，镜头圆心 213,286.5）。镜头里映着海王星。
   * 字一直都在，电波只负责点亮；每 9 秒有一道强的，扫过时字会闪成乱码再变回来。点空间站可以马上发一道。
   */
  function about(board, alive) {
    var S = Stage('about', board, alive), V = window.AwayVoyage, D = [0, 0, 1], q = 1, P = null, art = null, X = 0, Y = 0, Z = 1, AX = 0, AY = 0, big = -9, radius = 0, chars = [], ask = document.getElementById('subtitle'), src = [], sea = new Image(), BITS = '01/\\|+=<>:·-'; root.classList.add('co-tied'); sea.onload = function () { S.waiting = false; if (S.refresh) { S.refresh(); } }; sea.src = '/img/voyage/neptune.webp';
    each(board.querySelectorAll('.page-content p'), function (p) { p.innerHTML.split(/<br\s*\/?>/i).forEach(function (h) { var t = el('i'); t.innerHTML = h; if (t.textContent.trim()) { src.push(t.textContent.trim()); } }); }); if (!src.length) { return false; }
    var spell = function (tag, cls, s) { var n = el(tag, cls), v = n.appendChild(el('span', '')); v.setAttribute('aria-hidden', 'true'); n.appendChild(el('span', 'co-ear', s)); (s.match(/[A-Za-z0-9]+|[^]/gu) || []).forEach(function (w) { var b = v.appendChild(el('b', '')); Array.from(w).forEach(function (c) { chars.push({ e: b.appendChild(el('i', '', c)), s: c, now: c, h: tag === 'h1', i: chars.length }); }); }); return n; };
    var words = S.add(el('div', 'co-who')); words.appendChild(spell('h1', '', ask && ask.title || '我是谁？')); src.forEach(function (s) { words.appendChild(spell('p', '', s)); });
    var send = S.add(el('button', 'co-send')); send.type = 'button'; send.setAttribute('aria-label', '再发一道电波'); send.addEventListener('click', function () { if (!S.calm) { big = S.T; } });
    window.fetch('/img/about/portrait.json').then(function (r) { return r.json(); }).then(function (j) { P = j; S.waiting = false; if (S.box.isConnected) { S.layout(); S.refresh(); } }).catch(function () { /* 头像没取到，字照样在 */ });
    S.before = function () { S.box.style.minHeight = S.tall ? Math.max(S.vh, S.vh * .30 + S.W * .455 + (238 + 74 + src.length * 40 + 60) * S.k) + 'px' : Math.round(Math.max(S.vh, 58 + (620 + src.length * 60) * S.k)) + 'px'; };
    S.layout = function () {
      if (S.calm) { big = -9; }
      D = V ? V.disc('neptune') : [S.W * .735, S.vh * .47, S.vh * .36]; q = D[2] / 327; AX = D[0] - 3.4 * q; AY = D[1] - 172 * q; send.style.left = D[0] - 73 * q + 'px'; send.style.top = D[1] - 193 * q + 'px'; send.style.width = 220 * q + 'px'; send.style.height = 210 * q + 'px';
      if (S.tall) { Z = .52 * S.k; X = S.x0 - 30 * S.k; Y = D[1] + D[2] - 28 * S.k; words.style.top = (Y + 454 * Z + 6 * S.k).toFixed(0) + 'px'; } else { Z = .96 * S.k; X = S.x0 - 46 * S.k; Y = Math.max(58, 58 * S.k + (S.vh - 900 * S.k) * .5); words.style.top = (Y + 452 * S.k).toFixed(0) + 'px'; }
      chars.forEach(function (c) { c.e.style.width = ''; if (c.now !== c.s) { c.e.textContent = c.now = c.s; } }); var o = S.box.getBoundingClientRect(), at = chars.map(function (c) { var r = c.e.getBoundingClientRect(); return [r.left - o.left + r.width / 2, r.top - o.top + r.height / 2, r.width]; }); chars.forEach(function (c, i) { c.r = Math.hypot(at[i][0] - AX, at[i][1] - AY); c.e.style.width = at[i][2].toFixed(2) + 'px'; });
      // 按实际最远的字和头像确定传播半径，宽屏与竖屏都要留出褪光距离。
      radius = Math.max(Math.hypot(Math.max(Math.abs(AX - X), Math.abs(AX - X - Z * 512)),
        Math.max(Math.abs(AY - Y), Math.abs(AY - Y - Z * 512))),
        chars.reduce(function (r, c) { return Math.max(r, c.r); }, 0)) + 300;
      if (!P || !window.Path2D || !S.g) { return; }
      var n = Math.ceil(512 * Z * S.D);
      if (art && art.n === n && art.d === S.D) { return; }
      // 字体就绪会重新量字，头像尺寸相同时无需再次描边。光晕也从同一份线稿生成。
      var line = document.createElement('canvas'), glow = document.createElement('canvas'), tmp = document.createElement('canvas');
      line.width = line.height = n;
      glow.width = glow.height = tmp.width = tmp.height = Math.ceil(n / 2);
      var h = line.getContext('2d');
      h.scale(Z * S.D, Z * S.D);
      h.fillStyle = 'rgba(196,218,255,.86)';
      h.beginPath(); h.rect(0, 0, 512, 512); h.arc(213, 286.5, 23, 0, 7); h.clip('evenodd');
      h.fill(new Path2D(P.path), 'evenodd');
      h = glow.getContext('2d');
      h.shadowColor = 'rgba(90,160,255,.95)'; h.shadowBlur = 5.5 * S.D;
      h.drawImage(line, 0, 0, glow.width, glow.height);
      art = { n: n, d: S.D, line: line, glow: glow, tmp: tmp };
    };
    function lens() { // 镜头里的海王星倒影
      var g = S.g, x = X + 213 * Z, y = Y + 286.5 * Z, r = 23.3 * Z; g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1; g.save(); g.beginPath(); g.arc(x, y, r, 0, 7); g.clip(); g.fillStyle = '#02050d'; g.fillRect(x - r, y - r, 2 * r, 2 * r);
      if (sea.naturalWidth) { var s = r * 2.62;
        if (!art.lens) {
          var image = art.lens = document.createElement('canvas');
          image.width = image.height = Math.ceil(s * S.D);
          var ctx = image.getContext('2d');
          ctx.filter = 'brightness(1.45) saturate(1.15)';
          ctx.drawImage(sea, 0, 0, image.width, image.height);
        }
        g.drawImage(art.lens, x - s / 2, y - s / 2, s, s); } g.fillStyle = 'rgba(255,255,255,.92)'; g.beginPath(); g.ellipse(x + r * .36, y - r * .36, r * .2, r * .25, -.6, 0, 7); g.fill(); g.restore();
    }
    function man(W) {
      var g = S.g, T = S.T, w = 512 * Z, n = art.n, cx = X + w / 2, H = 6, hot = W.filter(function (v) { return v[2]; })[0], sp = spot('214,230,255'); g.globalCompositeOperation = 'lighter';
      P.stars.forEach(function (s, i) { var a = X + s[0] * Z, b = Y + s[1] * Z, k = rnd(i * 3.7), z = (k > .95 ? 13 : k > .75 ? 7.4 : 4.4) * (S.tall ? .72 : S.k) * (1 + .18 * Math.sin(T * 1.6 + i)), h = 0, rr = Math.hypot(a - AX, b - AY); W.forEach(function (v) { var u = v[0] - rr; if (u > 0 && u < 260) { h = Math.max(h, v[1] * Math.exp(-u / (v[2] ? 110 : 45))); } }); z *= 1 + 1.5 * h; g.globalAlpha = Math.min(1, .72 + .28 * k + h); g.drawImage(sp, a - z, b - z, z * 2, z * 2); }); g.globalCompositeOperation = 'source-over';
      if (hot) { // 强的那道扫过的地方，人像像信号不稳那样抖一下
        g.save(); g.beginPath(); g.rect(X - 60, Y - 20, w + 120, w + 40); g.arc(AX, AY, hot[0], 0, 7); g.clip('evenodd'); g.drawImage(art.line, X, Y, w, w); g.restore(); g.save(); g.beginPath(); g.arc(AX, AY, hot[0], 0, 7); g.clip();
        for (var y = 0; y < w; y += H) { var u = hot[0] - Math.hypot(cx - AX, Y + y - AY), dx = 0; if (u > -90 && u < 150 && rnd(Math.floor(y / H) * 13 + Math.floor(T * 18)) > .45) { dx = (rnd(y * 3.1 + Math.floor(T * 18) * 7) - .5) * 26 * Z * (1 - Math.abs(u - 30) / 120); } g.drawImage(art.line, 0, y / w * n, n, H / w * n, X + dx, Y + y, w, H); } g.restore();
      } else { g.drawImage(art.line, X, Y, w, w); }
      var h = art.tmp.getContext('2d'), m = art.tmp.width, f = m / w, ax = (AX - X) * f, ay = (AY - Y) * f, far = Math.hypot(AX - X, Math.max(Math.abs(AY - Y), Math.abs(AY - Y - w))) + 10; g.globalCompositeOperation = 'lighter';
      W.forEach(function (v) { var b = (v[2] ? 210 : 80) * Math.max(.5, q); if (v[0] < 40 || v[0] - b > far) { return; } h.setTransform(1, 0, 0, 1, 0, 0); h.globalCompositeOperation = 'copy'; h.drawImage(art.glow, 0, 0); h.globalCompositeOperation = 'destination-in'; var G = h.createRadialGradient(ax, ay, Math.max(0, v[0] - b) * f, ax, ay, (v[0] + 3) * f); G.addColorStop(0, 'rgba(0,0,0,0)'); G.addColorStop(.97, 'rgba(0,0,0,1)'); G.addColorStop(1, 'rgba(0,0,0,0)'); h.fillStyle = G; h.fillRect(0, 0, m, m); g.globalAlpha = Math.min(1, v[1] * (v[2] ? 1 : .8)); g.drawImage(art.tmp, X, Y, w, w); });
      lens(); var lx = X + 213 * Z, ly = Y + 286.5 * Z, fl = hot ? hot[0] - Math.hypot(lx - AX, ly - AY) : -1; if (fl > 0) { var e = Math.exp(-fl / 85), z = (26 + 150 * e) * Z, z2 = 190 * e * Z; g.globalCompositeOperation = 'lighter'; g.globalAlpha = e; g.drawImage(spot('205,228,255'), lx - z, ly - z, z * 2, z * 2); g.drawImage(spot('235,244,255'), lx - z2, ly - 2.5, z2 * 2, 5); } g.globalCompositeOperation = 'source-over'; // 扫到镜头时闪一下，像按了快门
    }
    S.inFlight = function () { return !!(V && document.getElementById('voyage') && V.at() !== 'neptune'); };
    S.go(function () {
      S.waiting = !S.calm && S.inFlight();
      var g = S.g, T = S.T, t = S.calm ? 1.9 : T + 20, W = [], here = !S.inFlight(),
        speed = Math.max(330 * Math.max(.72, q), radius / 4), reach = S.tall ? 1.35 : 1, GAP = 1.15; if (here && S.seen === undefined) { S.seen = T; big = S.calm ? -9 : T + .4; } if (S.seen !== undefined && !S.calm && T - big > 9) { big = T; } // 飞到海王星再开始发
      if (here) { for (var k = Math.floor((t - 4) / GAP); k * GAP <= t; k += 1) { W.push([(t - k * GAP) * speed, .5 + .18 * Math.sin(k * 2.4), 0]); } var br = (T - big) * speed * 1.25; if (big > 0 && br > 0 && br < radius) { W.push([br, 1, 1]); } }
      var from = S.tall ? .36 : .6, to = S.tall ? 1.22 : 1.48, mid = (from + to) / 4; g.globalCompositeOperation = 'lighter';
      W.forEach(function (v) {
        var r = v[0], hot = v[2], life = (1 - sm(760 * Math.max(.7, q), Math.max(radius, 1290 * Math.max(.7, q) * reach), r)) * sm(14, 60, r); if (life <= .01) { return; }
        for (var i = 0; i < (hot ? 7 : 3); i += 1) { var R = r - i * (hot ? 9 + i * 1.6 : 7); if (R < 12) { continue; } var G = g.createConicGradient ? g.createConicGradient(0, AX, AY) : null, c = i ? '96,160,255' : '186,218,255'; if (G) { [[0, 0], [from / 2, 0], [mid - .1, .9], [mid - .02, 1], [mid + .08, .9], [to / 2, 0], [1, 0]].forEach(function (s) { G.addColorStop(clamp(s[0], 0, 1), 'rgba(' + c + ',' + s[1] + ')'); }); } g.strokeStyle = G || 'rgba(' + c + ',.5)'; g.globalAlpha = Math.min(1, life * v[1] * (i ? .62 * Math.pow(1 - i / 8, 1.6) : 1)); g.lineWidth = hot ? (i ? 1.5 : 3) : (i ? 1 : 1.7); g.beginPath(); g.arc(AX, AY, R, from * Math.PI, to * Math.PI); g.stroke(); }
      });
      if (here) { var beat = Math.exp(-(t % GAP) * 3.2), bb = T - big > 0 && T - big < 1.3 && big > 0 ? 1 - (T - big) / 1.3 : 0, z = (20 + 16 * beat + 70 * bb) * Math.max(.6, q); g.globalAlpha = .55 + .45 * beat; g.drawImage(spot('150,200,255'), AX - z, AY - z, z * 2, z * 2); } g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1; if (art) { man(W); }
      chars.forEach(function (c) {
        var hit = 0, mess = false; W.forEach(function (v) { var u = v[0] - c.r; if (u > 0) { hit = Math.max(hit, v[1] * (v[2] ? 1 : .55) * Math.exp(-u / (v[2] ? 190 : 70))); if (v[2] && u < 130) { mess = true; } } });
        var s = mess && c.s !== ' ' ? BITS[Math.floor(rnd(c.i * 7 + Math.floor(T * 20)) * BITS.length)] : c.s, tone = hit > .03 ? Math.round(hit * 24) : 0; if (c.now !== s) { c.e.textContent = c.now = s; }
        if (tone !== c.tone) { c.tone = tone; hit = tone / 24; c.e.style.color = tone ? 'rgb(' + Math.round(242 - 90 * hit) + ',' + Math.round(246 - 26 * hit) + ',255)' : ''; c.e.style.textShadow = tone > 1 ? '0 0 ' + ((c.h ? 36 : 18) * hit).toFixed(1) + 'px rgba(110,170,255,' + Math.min(1, hit * 1.2).toFixed(2) + ')' : ''; }
      });
      return big > 0 && T - big < 4; // 强的那道扫过时跟满刷新率，平时 30 帧
    }); return true;
  }

  // ---------------------------------------------------------------- 入口
  function owns(path) { path = nameOf(path).replace(/index\.html$/, ''); var m = /^\/(tags|archives|categories|talking|about)\/(?:(.*?)\/)?$/.exec(path.replace(/([^/])$/, '$1/')); return m && (!m[2] || m[1] === 'tags' || m[1] === 'categories' || m[1] === 'archives') ? { kind: m[1], at: m[2] ? m[2].split('/')[0] : '' } : null; }
  var style = new Promise(function (ok, no) { var l = el('link'); l.rel = 'stylesheet'; l.href = '/css/columns.css'; l.onload = ok; l.onerror = no; document.head.appendChild(l); }), ready = false, said = null; style.then(function () { ready = true; }, function () {});
  function talk() {
    if (!said) {
      said = window.fetch('/data/talking.json', { cache: 'no-cache' }).then(function (r) {
        if (!r.ok) { throw new Error('talking ' + r.status); }
        return r.json();
      }).then(function (j) {
        if (!Array.isArray(j)) { throw new Error('talking data'); }
        return j.filter(function (item) {
          return item && typeof item.text === 'string' && item.text.trim() && typeof item.date === 'string';
        }).sort(function (a, b) { return a.date.localeCompare(b.date); });
      });
      said.catch(function () { said = null; });
    }
    return said;
  }
  function hush(path) { var to = owns(path); if (stop && !(to && /^(tags|archives|categories)$/.test(to.kind))) { stop.abort(); stop = index = null; } } // 刚点了要去别的页面（js/voyage.js 调用）
  var kept = {}; // 数据取过一次后，换页时不用再等一拍
  function run(alive) { // 是这五个栏目就接手，返回 true
    var me = owns(window.location.pathname), board = document.getElementById('board'); root.classList.remove('co-off'); if (!me || !board) { return false; } if (board.querySelector('.co')) { return true; }
    var back = function () { root.classList.add('co-off'); }, dress = function (data) {
      if (!board.isConnected || board.querySelector('.co')) { return; } var good = false;
      try { good = me.kind === 'tags' ? tags(board, alive, data, me.at) : me.kind === 'archives' ? archive(board, alive, data, me.at) : me.kind === 'categories' ? category(board, alive, data, me.at) : me.kind === 'talking' ? talking(board, alive, data) : about(board, alive); } catch (e) { setTimeout(function () { throw e; }); }
      if (!good) { var s = board.querySelector('.co'); if (s) { s.remove(); } board.classList.remove('co-board'); root.classList.remove('co-live', 'co-tied'); back(); }
    }, key = me.kind === 'talking' ? 'talk' : me.kind === 'about' ? 'none' : 'posts', need = key === 'talk' ? talk : key === 'posts' ? posts : function () { return Promise.resolve(1); };
    if (ready && kept[key]) { dress(kept[key]); return true; }
    Promise.all([need(), style]).then(function (r) { kept[key] = r[0]; dress(r[0]); }, back); return true;
  }
  window.AwayColumns = { run: run, hush: hush, owns: owns, chart: chart, pack: pack };
  if (owns(window.location.pathname) && window.AwayPages) { window.AwayPages.run(); }
  (window.requestIdleCallback || function (f) { setTimeout(f, 1200); })(function () { if (navigator.connection && navigator.connection.saveData) { return; } posts().then(function (v) { kept.posts = v; }, function () {}); talk().then(function (v) { kept.talk = v; }, function () {}); }, { timeout: 2500 });
}());

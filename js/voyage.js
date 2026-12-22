/*
 * 星际航行背景：每个栏目对应一颗星球，点栏目 = 飞船从这颗飞到那颗。
 *
 * 只负责背景和切换动画，不改页面内容：
 *   - 背景画在一张固定的 Canvas 2D 上，不用 WebGL；画不了动画时退回 CSS 里的静态图。
 *   - 站内跳转用 fetch 取回目标页的原始 HTML，只换标题区和正文，再照原站流程重新初始化插件。
 *   - 任何一步失败都退回普通的整页跳转。
 * 说明见仓库根目录的 HANDOFF.md。
 */
(function (window, document) {
  'use strict';
  if (window.AwayVoyage || !window.requestAnimationFrame || !document.documentElement.closest) { return; }

  // ---------------------------------------------------------------- 星图
  // 顺序 = 顶栏从左到右 = 离地球由近到远。au：到地球轨道的距离（天文单位，按行星平均轨道半径算）。
  // art: 有自己的星球画面；没有的先用该页原来的头图，等下一阶段补齐。
  var DIR = '/img/voyage/';
  var STARS = [
    { id: 'earth',   head: 100, name: '地球',   path: '/',            au: 0,      art: true, tint: ['14,52,66', '66,34,16'] },
    { id: 'moon',    head: 60, name: '月球',   path: '/archives/',   au: 0.0026, art: true, tint: ['14,58,66', '62,36,18'] },
    { id: 'mars',    head: 60, name: '火星',   path: '/categories/', au: 0.52,   art: true, tint: ['12,42,54', '78,24,16'] },
    { id: 'jupiter', head: 80, name: '木星',   path: '/tags/',       au: 4.20,   art: true, tint: ['12,40,62', '74,34,18'] },
    { id: 'saturn',  head: 60, name: '土星',   path: '/board/',      au: 8.58,   tint: ['14,48,60', '60,40,22'] },
    { id: 'uranus',  head: 100, name: '天王星', path: '/talking/',    au: 18.2,   tint: ['12,62,72', '30,36,40'] },
    { id: 'neptune', head: 80, name: '海王星', path: '/about/',      au: 29.1,   tint: ['10,38,86', '30,30,44'] },
    { id: 'pluto',   head: 60, name: '冥王星', path: '/links/',      au: 38.5,   tint: ['20,40,54', '40,34,34'] }
  ];
  // 停泊位、远处小船：[x, y, 大小]，都是占屏幕宽高的比例
  var PARK = { earth: [.560, .70, .150], moon: [.625, .455, .150], mars: [.925, .190, .130], jupiter: [.930, .200, .130], def: [.80, .40, .15] };
  var FLEET = {
    earth: [[.945, .16, .020], [.965, .19, .013], [.545, .20, .015]],
    moon: [[.94, .14, .024], [.965, .175, .015], [.60, .62, .016]],
    mars: [[.600, .15, .020], [.622, .180, .013], [.585, .66, .016]],
    jupiter: [[.60, .16, .020], [.625, .19, .013], [.965, .66, .016]],
    def: [[.93, .16, .022], [.955, .195, .015]]
  };
  var BASE = '#05090d', TAU = Math.PI * 2;
  var root = document.documentElement;
  var reduceMQ = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };
  var net = navigator.connection || {};
  var thrifty = !!net.saveData || /(^|-)[23]g$/.test(net.effectiveType || '');

  function clamp(x, a, b) { return x < a ? a : x > b ? b : x; }
  function mix(a, b, t) { return a + (b - a) * t; }
  function smooth(a, b, x) { var t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }
  function cleanPath(p) {
    try { p = decodeURI(p); } catch (e) { /* 保持原样 */ }
    return p.replace(/index\.html$/, '').replace(/([^/])$/, '$1/');
  }
  function starIndex(path) { // 栏目页 → 星球序号；文章页和 404 不属于任何栏目，返回 -1
    path = cleanPath(path);
    if (path === '/') { return 0; }
    for (var i = 1; i < STARS.length; i += 1) { if (path.indexOf(STARS[i].path) === 0) { return i; } }
    return -1;
  }

  // ---------------------------------------------------------------- 素材：用到才下载
  var images = {};
  function load(src) {
    if (!images[src]) {
      images[src] = new Promise(function (ok) {
        var im = new Image();
        im.onload = function () {
          var done = function () { images[src].img = im; ok(im); };
          if (im.decode) { im.decode().then(done, done); } else { done(); }
        };
        im.onerror = function () { delete images[src]; ok(null); };
        im.src = src;
      });
    }
    return images[src];
  }
  function got(src) { return images[src] && images[src].img; }
  function poster(id) { return DIR + id + '.webp'; }
  function thumb(id) { return DIR + id + '-s.webp'; }
  function partsOf(id) { return id === 'earth' ? ['earth', 'ring'] : [id]; }
  function fetchStar(star) { return star.art ? Promise.all(partsOf(star.id).map(function (p) { return load(poster(p)); })) : Promise.resolve(); }

  // 循环视频：黑底，叠加到画布上；下面垫一张同形状的剪影挡住星星
  var reels = {};
  function reel(id) {
    var r = reels[id];
    if (r) { return r; }
    r = reels[id] = { on: false, since: 0, mask: null, video: null };
    var v = document.createElement('video');
    v.muted = true; v.loop = true; v.playsInline = true; v.preload = 'auto';
    v.setAttribute('muted', ''); v.setAttribute('playsinline', ''); v.setAttribute('aria-hidden', 'true'); v.tabIndex = -1;
    v.className = 'voyage-reel';
    [['webm', 'video/webm; codecs="vp9"'], ['mp4', 'video/mp4']].forEach(function (f) {
      var s = document.createElement('source'); s.src = DIR + id + '.' + f[0]; s.type = f[1]; v.appendChild(s);
    });
    v.addEventListener('playing', function () { if (!r.on) { r.on = true; r.since = clock; } });
    r.video = v;
    document.body.appendChild(v);
    return r;
  }
  function playReel(id) {
    var r = reel(id), p = r.video.play();
    if (p && p.catch) { p.catch(function () { /* 省电模式不让自动播放：继续用静态图 */ }); }
  }
  function trimReels(keep) { // 离开的星球停掉并释放，手机上不会越积越多
    Object.keys(reels).forEach(function (id) {
      if (keep.indexOf(id) >= 0) { return; }
      var v = reels[id].video;
      v.pause(); v.innerHTML = ''; v.removeAttribute('src'); v.load(); v.remove();
      delete reels[id];
    });
  }

  // ---------------------------------------------------------------- 画布与画质
  var canvas = document.createElement('canvas');
  canvas.id = 'voyage';
  canvas.setAttribute('aria-hidden', 'true');
  var g = canvas.getContext && canvas.getContext('2d', { alpha: false });
  var W = 0, H = 0, S = 0, D = 1, tier = 0, clock = 0, cover = 0;
  var backs = {}, veil = null;
  var small = Math.min(window.innerWidth, window.innerHeight) < 600;
  if ((navigator.hardwareConcurrency || 8) <= 2 || (navigator.deviceMemory || 8) <= 2) { tier = 1; }
  // 画质档：0 全部效果；1 降分辨率、少星线；2 再降分辨率、只用静态图；3 连待机动画也停掉
  function scaleFor() { return Math.min(window.devicePixelRatio || 1, [1.5, 1, .75, .75][tier]); }

  function rng(seed) { return function () { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }; }
  var rnd = rng(9), sky = [], tube = [], i;
  for (i = 0; i < 520; i += 1) { sky.push([rnd(), rnd(), Math.pow(rnd(), 5), rnd()]); }
  for (i = 0; i < 720; i += 1) { var a0 = rnd() * TAU, r0 = .12 + Math.pow(rnd(), .7) * 1.5; tube.push([Math.cos(a0) * r0, Math.sin(a0) * r0, rnd(), rnd()]); }

  function sheet(w, h) { var c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; }
  function glow(c, x, y, r, col, a) {
    var q = c.createRadialGradient(x, y, 0, x, y, r);
    q.addColorStop(0, 'rgba(' + col + ',' + a + ')'); q.addColorStop(.35, 'rgba(' + col + ',' + a * .4 + ')'); q.addColorStop(1, 'rgba(' + col + ',0)');
    c.fillStyle = q; c.fillRect(x - r, y - r, 2 * r, 2 * r);
  }
  function backdrop(star) { // 每颗星一张静态底：两团色雾 + 不动的远星
    if (backs[star.id]) { return backs[star.id]; }
    var c = sheet(W * D, H * D), x = c.getContext('2d'), m = Math.max(W, H), p = rng(77);
    x.scale(D, D); x.fillStyle = BASE; x.fillRect(0, 0, W, H);
    x.globalCompositeOperation = 'lighter';
    glow(x, W * .10, H * .80, m * .60, star.tint[0], .42); glow(x, W * .92, H * .10, m * .58, star.tint[1], .36); glow(x, W * .62, H * .55, m * .40, star.tint[0], .20);
    x.globalCompositeOperation = 'source-over';
    for (var k = 0; k < 260; k += 1) { x.globalAlpha = .10 + .28 * p(); x.fillStyle = p() < .25 ? '#ffc48a' : '#bfe6ee'; x.fillRect(p() * W, p() * H, .9, .9); }
    backs[star.id] = c; return c;
  }
  function makeVeil() { // 暗角 + 胶片颗粒，合成一张静态图
    veil = sheet(W * D, H * D);
    var x = veil.getContext('2d'), w = veil.width, h = veil.height, m = Math.hypot(w, h) / 2;
    var q = x.createRadialGradient(w / 2, h * .48, m * .42, w / 2, h / 2, m); q.addColorStop(0, 'rgba(3,7,10,0)'); q.addColorStop(1, 'rgba(3,7,10,.74)');
    x.fillStyle = q; x.fillRect(0, 0, w, h);
    var n = sheet(128, 128), y = n.getContext('2d'), d = y.createImageData(128, 128), p = rng(5);
    for (var k = 0; k < d.data.length; k += 4) { d.data[k] = d.data[k + 1] = d.data[k + 2] = p() * 255; d.data[k + 3] = 255; }
    y.putImageData(d, 0, 0); x.globalAlpha = .028; x.fillStyle = x.createPattern(n, 'repeat'); x.fillRect(0, 0, w, h);
  }
  function resize() {
    var w = root.clientWidth || window.innerWidth, h = Math.max(window.innerHeight, small ? canvas.clientHeight : 0), d = scaleFor();
    if (w === W && h === H && d === D && veil) { return; }
    W = w; H = h; D = d; canvas.width = Math.round(W * D); canvas.height = Math.round(H * D);
    backs = {}; makeVeil();
  }
  // 星球在画面里的位置和大小；CSS 静态图用的是同一套公式（css/cyberpunk.css 里的 --star-*），改要一起改
  function place(id) {
    if (W >= H) { S = Math.min(W * .625, H * 1.15); return id === 'ring' ? { x: W * .755, y: H * .49, s: S * 1.06 } : id === 'earth' ? { x: W * .757, y: H * .485, s: S * .60 } : { x: W * .735, y: H * .47, s: S }; }
    S = W * 1.25; return id === 'ring' ? { x: W * .62, y: H * .31, s: S } : id === 'earth' ? { x: W * .625, y: H * .307, s: S * .57 } : { x: W * .64, y: H * .30, s: S };
  }

  // ---------------------------------------------------------------- 画星球
  function maskOf(id, im) { // 星球剪影：把静态图的形状填成底色
    var r = reels[id];
    if (r.mask) { return r.mask; }
    var c = sheet(450, 450), x = c.getContext('2d');
    x.drawImage(im, 0, 0, 450, 450);
    var d = x.getImageData(0, 0, 450, 450), p = d.data; // 光晕是半透明的，只留实心部分
    for (var k = 0; k < p.length; k += 4) { p[k] = 5; p[k + 1] = 9; p[k + 2] = 13; p[k + 3] = clamp((p[k + 3] - 225) * 9, 0, 255); }
    x.putImageData(d, 0, 0); r.mask = c; return c;
  }
  function body(id, x, y, s, al) {
    if (al <= .003 || s < 2) { return; }
    var im = got(poster(id)) || got(thumb(id));
    if (!im || x + s < 0 || x - s > W || y + s < 0 || y - s > H) { return; }
    var r = reels[id], live = r && r.on && r.video.readyState >= 2 && s > 120 ? smooth(0, .9, clock - r.since) : 0;
    if (live < 1) { g.globalAlpha = al * (1 - live); g.drawImage(im, x - s / 2, y - s / 2, s, s); }
    if (live > 0) {
      g.globalAlpha = al * live; g.drawImage(maskOf(id, im), x - s / 2, y - s / 2, s, s);
      g.globalCompositeOperation = 'lighter'; g.drawImage(r.video, x - s / 2, y - s / 2, s, s); g.globalCompositeOperation = 'source-over';
    }
    g.globalAlpha = 1;
  }
  function vp() { return W >= H ? [W * .5, H * .45] : [W * .5, H * .36]; } // 停靠时的画面中心
  /*
   * 航行时内容一直在前面，所以飞船和星线走右侧空处，落点随目标页标题区的高度（head，单位 vh）调整。
   * 返回 [消失点 x, y, 飞船 x, y, 飞船大小]
   */
  function laneOf(star) {
    var h = (star.head - 60) / 40;
    return W >= H ? [W * mix(.68, .60, h), H * mix(.30, .46, h), W * mix(.73, .62, h), H * mix(.37, .71, h), mix(.36, .50, h) * Math.min(1.25, W / 1440)]
      : [W * .56, H * .24, W * .62, H * .335, .22 * Math.min(1.25, H / 844)];
  }
  // z：镜头离目标的远近，1 = 就位，小于 1 在远处，大于 1 正从身边掠过
  function starScene(star, z, al, hero, V) {
    if (al <= .003) { return; }
    V = V || vp();
    var sway = Math.sin(clock * .21) * 2.2, lift = Math.cos(clock * .17) * 1.6;
    if (!star.art) { // 下一阶段才有自己的星球，先放该页原来的头图
      var im = hero && got(hero);
      if (im) {
        var k = Math.max(W / im.width, H / im.height) * (1.03 + .5 * (Math.max(z, .3) - 1)), w = im.width * k, h = im.height * k;
        g.globalAlpha = al * .8 * smooth(.2, .8, z) * (1 - smooth(1.6, 3, z)); g.drawImage(im, W / 2 - w / 2 + sway, H / 2 - h / 2 + lift, w, h); g.globalAlpha = 1;
      }
      return;
    }
    if (star.id === 'earth') { // 地球在环里：环离镜头近，放大得更快，镜头从环中间穿过去
      var e = place('earth'), r = place('ring'), pass = smooth(1, 3.2, z), zr = z < 1 ? z : Math.pow(z, 1.55);
      body('earth', V[0] + (e.x - V[0]) * z + sway * .5, V[1] + (e.y - V[1]) * z + lift * .5, e.s * z, al);
      body('ring', V[0] + (r.x - V[0]) * (z < 1 ? z : mix(1, .10, pass)) + sway, V[1] + (r.y - V[1]) * (z < 1 ? z : mix(1, .2, pass)) + lift, r.s * zr, al);
      return;
    }
    var p = place(star.id);
    body(star.id, V[0] + (p.x - V[0]) * z + sway, V[1] + (p.y - V[1]) * z + lift, p.s * z, al);
  }
  function drift(k) { // 会动的那一层星星：慢慢漂、偶尔闪
    var dx = clock * 1.1, n = tier ? 70 : 130;
    for (var j = 0; j < n; j += 1) {
      var s = sky[j], f = .35 + s[2], x = ((s[0] * W - dx * f) % W + W) % W, r = .7 + 1.5 * s[2];
      g.globalAlpha = k * (.22 + .7 * s[2]) * (.72 + .28 * Math.sin(clock * (.6 + s[3]) + s[3] * 40)); g.fillStyle = s[3] < .25 ? '#ffc48a' : '#c9ecf3'; g.fillRect(x, s[1] * H, r, r);
    }
    g.globalAlpha = 1;
  }

  // ---------------------------------------------------------------- 飞船：两组预渲染姿态，侧面 → 正后方 / 侧面 → 正前方
  var SHIP = null; // 由 ship.json 填充
  function loadShip() {
    if (SHIP || !window.fetch) { return Promise.resolve(); }
    return window.fetch(DIR + 'ship.json').then(function (r) { return r.json(); }).then(function (j) { SHIP = j; return Promise.all([load(DIR + 'ship-rear.webp'), load(DIR + 'ship-front.webp')]); }).catch(function () { });
  }
  function ship(kind, x, y, s, f, thrust, al) {
    var im = got(DIR + 'ship-' + kind + '.webp');
    if (!SHIP || !im || al <= .01) { return; }
    var n = SHIP.n, j = Math.round(clamp(f, 0, 1) * (n - 1)), m = SHIP[kind][j], w = 720 * s * 2, h = 480 * s * 2, cw = im.width / SHIP.cols, ch = im.height / Math.ceil(n / SHIP.cols);
    if (x + w < 0 || x - w > W) { return; }
    g.save(); g.globalAlpha = al; g.globalCompositeOperation = 'lighter';
    var each = function (fn) { m.noz.forEach(function (q, k) { fn(x + (q[0] - .5) * w, y + (q[1] - .5) * h, x + (m.aft[k][0] - .5) * w, y + (m.aft[k][1] - .5) * h, SHIP.r[k] * h * .075, .88 + .12 * Math.sin(clock * 47 + k * 2.1)); }); };
    if (w > 60) {
      each(function (px, py, ex, ey, r, fl) {
        var dx = ex - px, dy = ey - py, L = Math.hypot(dx, dy) || 1, len = L * (.35 + thrust * 1.7) * fl;
        if (L < w * .02) { return; }
        var ux = dx / L, uy = dy / L, q = g.createLinearGradient(px, py, px + ux * len, py + uy * len);
        q.addColorStop(0, 'rgba(215,240,255,' + (.75 * thrust + .1) + ')'); q.addColorStop(.16, 'rgba(95,180,255,' + (.55 * thrust + .06) + ')'); q.addColorStop(1, 'rgba(40,90,255,0)'); g.fillStyle = q;
        [1.5, .8].forEach(function (v) {
          g.beginPath(); g.moveTo(px - uy * r * v * .8, py + ux * r * v * .8);
          g.quadraticCurveTo(px + ux * len * .35 - uy * r * v * 1.5, py + uy * len * .35 + ux * r * v * 1.5, px + ux * len, py + uy * len);
          g.quadraticCurveTo(px + ux * len * .35 + uy * r * v * 1.5, py + uy * len * .35 - ux * r * v * 1.5, px + uy * r * v * .8, py - ux * r * v * .8); g.fill();
        });
      });
    }
    g.globalCompositeOperation = 'source-over'; g.drawImage(im, (j % SHIP.cols) * cw, Math.floor(j / SHIP.cols) * ch, cw, ch, x - w / 2, y - h / 2, w, h);
    g.globalCompositeOperation = 'lighter';
    if (kind === 'rear' || f < .25) {
      each(function (px, py, ex, ey, r, fl) { glow(g, px, py, r * (2 + thrust * 3.4) * fl, '90,175,255', .28 + .26 * thrust); if (w > 60) { glow(g, px, py, r * (.9 + thrust * .5), '215,240,255', .5 + .3 * thrust); } });
    }
    g.restore();
  }
  function fleet(star, al) {
    if (al <= .01 || small) { return; }
    (FLEET[star.id] || FLEET.def).forEach(function (q, k) {
      var x = q[0] * W + Math.sin(clock * .05 + k * 2) * W * .012;
      ship('rear', x, q[1] * H + Math.cos(clock * .07 + k) * 3, q[2] * W / 1440, .1, .25, al * .85);
    });
  }
  function parkOf(star) {
    var p = PARK[star.id] || PARK.def, u = W >= H ? W / 1440 : W / 620;
    return W >= H ? [p[0] * W, p[1] * H, p[2] * u] : [W * .20, H * .405, .14 * u];
  }

  // ---------------------------------------------------------------- 跃迁星线；dir = 1 向外飞，-1 返航时星线往回收
  var run = 0;
  function warp(k, V) {
    if (k <= .01) { return; }
    var F = Math.max(W, H) * .24, n = [720, 420, 260, 200][tier], len = .012 + .22 * k;
    g.save(); g.globalCompositeOperation = 'lighter'; g.lineCap = 'round';
    for (var j = 0; j < n; j += 1) {
      var t = tube[j], z = 1 - (((t[2] + run) % 1) + 1) % 1, z2 = z + len, a = k * smooth(1, .55, z) * .85;
      var x = V[0] + t[0] * F / (z + .03), y = V[1] + t[1] * F / (z + .03);
      if (a < .02 || x < -300 || x > W + 300 || y < -300 || y > H + 300) { continue; }
      var x2 = V[0] + t[0] * F / (z2 + .03), y2 = V[1] + t[1] * F / (z2 + .03), q = g.createLinearGradient(x2, y2, x, y), c = t[3] < .22 ? '255,150,70' : t[3] < .6 ? '119,225,235' : '205,235,255';
      q.addColorStop(0, 'rgba(' + c + ',0)'); q.addColorStop(1, 'rgba(' + c + ',' + a + ')');
      g.strokeStyle = q; g.lineWidth = .7 + 1.9 * (1 - z) * (.5 + t[3]); g.beginPath(); g.moveTo(x2, y2); g.lineTo(x, y); g.stroke();
    }
    glow(g, V[0], V[1], Math.max(W, H) * .30, '90,190,210', .24 * k); g.restore();
  }

  // ---------------------------------------------------------------- 状态与主循环
  var here = 0, hero = null, land = 0, landTo = 0; // land：读文章时镜头推近的程度
  var trip = null, want = null, reading = 0, dip = 0, dipTo = 0, last = 0, frames = 0, spent = 0; // want：排队的下一站；dip：不飞行时换星球用的暗场

  function clear(star, al) { g.globalAlpha = al; g.drawImage(backdrop(star), 0, 0, W, H); g.globalAlpha = 1; }
  function idle() {
    var star = STARS[here], z = 1 + .55 * land;
    clear(star, 1); drift(1 - .5 * land); starScene(star, z, 1, hero); fleet(star, 1 - land);
    var p = parkOf(star); ship('rear', p[0], p[1] + Math.sin(clock * .8) * 2.5, p[2], 0, .12, 1 - land);
  }
  /*
   * 一次航行，u 从 0 到 1：
   *   0   – .40  起飞：飞船点火，当前星球掠过（返航时是缩小远去）
   *   .30 – .72  跃迁：星线拉长；跨几颗星时，中间的星球依次从旁边闪过
   *   .56 – 1    减速：目标星球由远及近，飞船转回侧面靠站
   * 返航 = 同一段镜头倒着走：换成飞船正面，星线往里收，目标星球从身后滑进画面。
   */
  function fly(t) {
    var u = t.u, out = t.dir > 0, A = t.from, B = t.to, L = laneOf(B), V = [L[0], L[1]], O = vp();
    var q0 = t.land0 > .01 ? clamp(land / t.land0, 0, 1) : 0, VA = [mix(V[0], O[0], q0), mix(V[1], O[1], q0)], za = 1 + .55 * land; // 从文章里起飞：先把推近的镜头平滑拉回来
    var dep = clamp(u / .40, 0, 1), arr = clamp((u - .56) / .42, 0, 1), k = smooth(.24, .42, u) * (1 - smooth(.56, .86, u));
    var e = 1 - Math.pow(1 - arr, 3.0);
    clear(A, 1); clear(B, smooth(.3, .7, u)); drift((1 - k) * .9);
    if (out) {
      if (arr > 0) { starScene(B, mix(.03, 1, e), smooth(0, .12, arr), t.hero, V); }
      starScene(A, za * (1 + 4.6 * dep * dep * dep), 1 - smooth(.62, .95, dep), t.heroFrom, VA);
    } else {
      starScene(A, za * mix(1, .03, 1 - Math.pow(1 - dep, 2.2)), 1 - smooth(.80, 1, dep), t.heroFrom, VA);
      if (arr > 0) { starScene(B, 1 + 4.6 * Math.pow(1 - arr, 3), smooth(.02, .34, arr), t.hero, V); }
    }
    t.via.forEach(function (s, j) { // 途经的星球
      var q = (u - .36 - j * (.26 / t.via.length)) / .17; if (q <= 0 || q >= 1) { return; }
      var im = got(poster(s.id)) || got(thumb(s.id)); if (!im) { return; }
      var z = out ? .02 + 2.4 * q * q * q : .02 + 2.4 * Math.pow(1 - q, 3), side = j % 2 ? 1 : -1, w = Math.min(W, H) * z, x = V[0] + side * z * W * .52, y = V[1] - z * H * .14;
      g.globalAlpha = smooth(0, .25, q) * (1 - smooth(.86, 1, q)); g.drawImage(im, x - w / 2, y - w / 2, w, w); g.globalAlpha = 1;
    });
    warp(k, V);
    var pa = parkOf(A), pb = parkOf(B), go = smooth(.03, .36, u), re = smooth(.66, .97, u), big = L[4], fx = L[2], fy = L[3];
    var x = mix(mix(pa[0], fx, go), pb[0], re), y = mix(mix(pa[1], fy, go), pb[1], re), s = mix(mix(pa[2], big, Math.pow(go, 1.3)), pb[2], 1 - Math.pow(1 - re, 1.7));
    var f = smooth(.02, .34, u) * (1 - smooth(.72, .97, u)), th = mix(.12, 1, smooth(.05, .3, u)) * (1 - .85 * smooth(.62, .92, u)), jolt = k * 2.2;
    ship(out ? 'rear' : 'front', x + Math.sin(clock * 31) * jolt + Math.sin(u * 7) * 12 * k, y + Math.cos(clock * 37) * jolt, s, f, th, 1 - q0 * t.land0 * (1 - go));
    var fl = Math.exp(-Math.pow((u - .37) / .035, 2)) * .24; if (fl > .01) { g.globalCompositeOperation = 'lighter'; glow(g, V[0], V[1], Math.max(W, H) * .8, '150,225,240', fl); g.globalCompositeOperation = 'source-over'; }
  }
  function draw() {
    g.setTransform(D, 0, 0, D, 0, 0);
    if (trip) { fly(trip); } else { idle(); }
    g.drawImage(veil, 0, 0, W, H);
    if (cover > .004) { g.globalAlpha = cover; g.fillStyle = BASE; g.fillRect(0, 0, W, H); g.globalAlpha = 1; }
  }
  function coverNow() { // 往下读的时候把背景压暗，文字优先
    var y = window.pageYOffset / Math.max(1, H); return Math.max(clamp(.62 * smooth(.08, .75, y) + .20 * land, 0, .74), dip);
  }
  function tick(now) {
    window.requestAnimationFrame(tick);
    if (document.hidden) { last = 0; return; }
    var dt = last ? (now - last) / 1000 : 0;
    // 待机 30 帧就够，读到页面深处再减半；飞行时跟满屏幕刷新率
    if (!trip && last && dt < (tier > 1 || window.pageYOffset > H * 1.3 ? .062 : .030)) { return; }
    last = now; var real = Math.min(dt, .25); dt = Math.min(dt, .1); // real：飞行按真实时间走，机器再慢也不会拖长
    var still = !trip && (tier > 2 || reduceMQ.matches);
    if (!still) { clock += dt; }
    landTo = trip || want ? 0 : reading;
    if (dip !== dipTo) { dip += (dipTo - dip) * Math.min(1, dt * 12); if (Math.abs(dipTo - dip) < .004) { dip = dipTo; } }
    var c1 = coverNow() - cover; cover += c1 * Math.min(1, dt * 9); land += (landTo - land) * Math.min(1, dt * 3.2);
    if (still && Math.abs(c1) < .003 && Math.abs(landTo - land) < .004 && !dirty) { return; }
    dirty = false;
    if (trip) { step(real); }
    var t0 = window.performance.now(); draw(); measure(real, window.performance.now() - t0);
  }
  var dirty = true, dropped = 0;
  function measure(dt, cost) { // 持续掉帧就降一档画质；只降不升，避免来回跳。最后一档不再飞行，所以低于约 15 帧才用，而且 20 秒后会再试着飞（见 launch），免得临时卡一下就一直不飞
    frames += 1; spent += trip ? Math.max(cost, dt * 1000 - 9) : cost;
    if (frames < (trip ? 24 : 60) && !(frames >= 6 && spent > (trip ? 700 : 1500))) { return; } // 很慢的机器一趟飞不满 24 帧，累计耗时够了也判断
    var avg = spent / frames; frames = 0; spent = 0;
    if (avg > (trip ? [27, 34, 58][tier] : [20, 20, 45][tier]) && tier < 3 && !window.AwayVoyage.pinned) {
      tier += 1; dropped = window.performance.now(); if (tier > 1) { trimReels([]); } resize(); dirty = true;
    }
  }

  // ---------------------------------------------------------------- 飞行控制
  function step(dt) {
    var t = trip, rate = t.rush ? 4 : 1;
    // 目标页或星球图还没到，就停在跃迁段继续飞，不让画面空着
    if (t.u > .50 && !t.ready && t.wait < 6) { t.wait += dt; } else { t.u = Math.min(1, t.u + dt * rate / t.time); }
    run += t.dir * dt * (.15 + 1.5 * smooth(.2, .45, t.u) * (1 - .8 * smooth(.6, .9, t.u)));
    if (t.u >= 1) { trip = null; here = STARS.indexOf(t.to); hero = t.hero; dirty = true; launch(); }
  }
  function artOf(star, heroP) { // 星球图；还没做的星球用目标页自己的头图
    return Promise.resolve(heroP).then(function (u) { return Promise.resolve(star.art ? fetchStar(star) : u && load(u)).then(function () { return u; }); });
  }
  function aim(t, to, heroP) { // 给一次航行设目标；飞到一半前改主意也走这里
    var from = STARS.indexOf(t.from), lo = Math.min(from, to), hi = Math.max(from, to), star = STARS[to], id = t.aim = (t.aim || 0) + 1;
    t.to = star; t.dir = to > from ? 1 : -1; t.time = Math.min(2.5, 2.05 + .09 * (hi - lo)); t.ready = false;
    t.via = STARS.slice(lo + 1, hi).filter(function (s) { return s.art; }); if (to < from) { t.via.reverse(); }
    artOf(star, heroP).then(function (u) { if (t.aim === id) { t.hero = u; t.ready = true; } }, function () { if (t.aim === id) { t.ready = true; } });
  }
  function sailTo(to, heroP) {
    if (trip) {
      if (trip.to === STARS[to]) { want = null; return; }
      if (trip.u < .5 && to !== STARS.indexOf(trip.from) && (to > STARS.indexOf(trip.from)) === (trip.dir > 0)) { want = null; aim(trip, to, heroP); return; } // 同方向、目标还没露面：直接改道
      trip.rush = true;
    }
    want = { to: to, hero: heroP };
    if (!trip) { launch(); }
  }
  function launch() { // 到站或刚点击时调用：有下一站就出发，没有就安顿下来
    var w = want; want = null;
    if (!w || w.to === here) { dipTo = 0; root.classList.remove('voyage-flying'); settle(); return; }
    if (tier > 2 && window.performance.now() - dropped > 20000) { tier = 2; resize(); }
    if (reduceMQ.matches || tier > 2) { // 不飞：压暗、换星球、再亮起来
      want = w; dipTo = 1;
      Promise.all([artOf(STARS[w.to], w.hero), new Promise(function (ok) { setTimeout(ok, 320); })]).then(function (r) { return r[0]; }, function () { return null; }).then(function (u) {
        if (want !== w) { return; }
        want = null; here = w.to; hero = u; dirty = true; dipTo = 0; settle();
      });
      return;
    }
    frames = 0; spent = 0; root.classList.add('voyage-flying');
    trip = { u: 0, wait: 0, from: STARS[here], heroFrom: hero, hero: null, land0: land, rush: false };
    aim(trip, w.to, w.hero);
  }
  function settle() { // 到站：只留当前星球的动态画面，再悄悄准备下一步要用的小图
    var star = STARS[here], ids = star.art ? partsOf(star.id) : [];
    trimReels(ids);
    if (star.art && !reduceMQ.matches && !thrifty && tier < 2) { ids.forEach(playReel); }
  }

  // ---------------------------------------------------------------- 站内跳转
  var noteT = 0, pages = {}, visit = 0, loading = null, scrollFns = []; // visit：第几次跳转，只认最后一次
  function getPage(url) { // 同一地址只取一次；悬停时就开始取
    var key = url.split('#')[0];
    if (!pages[key]) {
      pages[key] = window.fetch(key, { credentials: 'same-origin' }).then(function (r) {
        if (!r.ok || !/text\/html/.test(r.headers.get('content-type') || '')) { throw new Error('not a page'); }
        return r.text();
      });
      pages[key].catch(function () { delete pages[key]; });
    }
    return pages[key];
  }
  function heroOf(doc) { var b = doc.getElementById('banner'), m = b && /url\(['"]?([^'")]+)/.exec(b.getAttribute('data-hero') || b.getAttribute('style') || ''); return m ? m[1] : null; }
  function eachNode(list, fn) { Array.prototype.forEach.call(list, fn); }

  function addStyles(doc) { // 目标页多出来的样式表，插到和原页一样的位置
    var have = {}, anchor = document.querySelector('link[href="/css/main.css"]'), jobs = [];
    eachNode(document.querySelectorAll('link[rel="stylesheet"]'), function (l) { have[l.href] = 1; });
    eachNode(doc.querySelectorAll('head link[rel="stylesheet"]'), function (l) {
      var href = new URL(l.getAttribute('href'), window.location.href).href;
      if (have[href]) { return; }
      var n = document.createElement('link'); n.rel = 'stylesheet'; n.href = href;
      jobs.push(new Promise(function (ok) { n.onload = n.onerror = ok; setTimeout(ok, 2500); }));
      document.head.insertBefore(n, anchor);
    });
    return Promise.all(jobs);
  }
  var scripts = {};
  function addScripts(doc) { // 文章页才有的插件（目录、灯箱、锚点、复制），按顺序补上
    eachNode(document.querySelectorAll('script[src]'), function (s) { scripts[s.src] = 1; });
    var need = [];
    eachNode(doc.querySelectorAll('body script[src]'), function (s) {
      var src = new URL(s.getAttribute('src'), window.location.href).href;
      if (!scripts[src] && !/busuanzi/.test(src)) { need.push(src); }
    });
    return Promise.all(need.map(function (src) {
      return new Promise(function (ok) {
        var n = document.createElement('script'); n.src = src; n.async = false;
        n.onload = function () { scripts[src] = 1; ok(); }; n.onerror = ok; setTimeout(ok, 4000);
        document.body.appendChild(n);
      });
    }));
  }
  function swap(doc, url, push) {
    var F = window.Fluid, $ = window.jQuery, main = document.querySelector('main'), next = doc.querySelector('main');
    // 清掉旧页面留下的监听
    scrollFns.forEach(function (f) { window.removeEventListener('scroll', f); }); scrollFns = [];
    if ($) { $(window).off('resize'); if ($.fancybox) { $.fancybox.close(true); } }
    if (window.tocbot && window.tocbot.destroy) { try { window.tocbot.destroy(); } catch (e) { /* 旧页没有目录 */ } }

    if (push) { window.history.pushState({ voyage: 1, y: 0 }, '', url); }
    document.title = doc.title;
    eachNode(document.querySelectorAll('meta[name="description"],meta[name="keywords"],meta[property^="og:"],meta[property^="article:"],meta[name^="twitter:"],link[rel="canonical"]'), function (m) { m.remove(); });
    eachNode(doc.querySelectorAll('meta[name="description"],meta[name="keywords"],meta[property^="og:"],meta[property^="article:"],meta[name^="twitter:"],link[rel="canonical"]'), function (m) { document.head.appendChild(document.importNode(m, true)); });

    // 标题区：保留原来的 <nav>，换掉高度和里面的字
    document.querySelector('header').style.height = doc.querySelector('header').style.height;
    var banner = document.getElementById('banner'), b2 = doc.getElementById('banner');
    banner.setAttribute('data-hero', b2.getAttribute('style') || ''); banner.style.transform = ''; banner.innerHTML = b2.innerHTML;
    // 正文：搜索框一直用同一个，它的监听在上面；其余整段换成目标页的
    var modal = document.getElementById('modalSearch'), m2 = next.querySelector('#modalSearch');
    if (m2 && modal) { m2.remove(); }
    eachNode(Array.prototype.slice.call(main.childNodes), function (n) { if (n !== modal) { n.remove(); } });
    eachNode(Array.prototype.slice.call(next.childNodes), function (n) { main.insertBefore(document.importNode(n, true), modal); });
    jump(0);

    if (window.AwayCyber) { window.AwayCyber.mark(); }
    voyageLog();
    eachNode(main.querySelectorAll('script'), function (s) { // innerHTML 里的脚本不会自己跑（评论区靠它加载）
      var n = document.createElement('script'); eachNode(s.attributes, function (a) { n.setAttribute(a.name, a.value); }); n.text = s.textContent; s.parentNode.replaceChild(n, s);
    });
    if (F && F.utils) { // 图片懒加载，同 js/img-lazyload.js
      eachNode(main.querySelectorAll('img[lazyload]'), function (im) { F.utils.waitElementVisible(im, function () { im.removeAttribute('srcset'); im.removeAttribute('lazyload'); }, window.CONFIG.lazyload.offset_factor); });
    }
    if (window._hmt) { window._hmt.push(['_trackPageview', window.location.pathname]); }
    var pv = document.querySelector('script[src*="busuanzi"]');
    if (pv) { var n = document.createElement('script'); n.defer = true; n.src = pv.src; pv.parentNode.replaceChild(n, pv); }
  }
  function boot() { // 照 js/boot.js 再走一遍，但只初始化换掉的部分
    var F = window.Fluid; if (!F || !F.events || !window.jQuery) { return; }
    var listen = F.utils.listenScroll;
    F.utils.listenScroll = function (cb) { var d = listen.call(F.utils, cb); scrollFns.push(d); return d; };
    ['registerParallaxEvent', 'registerScrollDownArrowEvent', 'registerScrollTopArrowEvent'].forEach(function (k) { try { F.events[k](); } catch (e) { /* 某页没有这个控件 */ } });
    F.utils.listenScroll = listen;
    try { F.boot.initPlugins(); } catch (e) { /* 插件没加载到（比如 CDN 不通），正文不受影响 */ }
  }
  function typeTitle() {
    var s = document.getElementById('subtitle'), F = window.Fluid;
    if (s && s.title && F && F.plugins && window.Typed && !reduceMQ.matches) { F.plugins.typing(s.title); } else if (s && s.title && !s.textContent.trim()) { s.textContent = s.title; }
  }
  function jump(y) { try { window.scrollTo({ top: y, behavior: 'instant' }); } catch (e) { window.scrollTo(0, y); } } // 样式里开了平滑滚动，这里要立刻到位
  function frameNow() { // 正文框现在在屏幕上的位置；不在屏幕里就返回 null
    var b = document.getElementById('board'), v = window.innerHeight; if (!b) { return null; }
    var r = b.getBoundingClientRect(); return r.top < v - 40 && r.bottom > 0 ? { top: r.top, bottom: Math.min(r.bottom, v + 60) } : null;
  }
  function morph(old) { // 正文框不消失，从旧的高矮位置平滑变成新的
    var b = document.getElementById('board'), now = frameNow(); if (!old || !now || !b.animate) { return; }
    var dy = old.top - now.top, h0 = old.bottom - old.top, h1 = now.bottom - now.top; if (Math.abs(dy) < 1 && Math.abs(h0 - h1) < 1) { return; }
    b.animate([{ transform: 'translateY(' + dy + 'px)', height: h0 + 'px', overflow: 'hidden' }, { transform: 'none', height: h1 + 'px', overflow: 'hidden' }], { duration: 420, easing: 'cubic-bezier(.3,0,.15,1)' });
  }
  function wait(ms) { return new Promise(function (ok) { setTimeout(ok, ms); }); }

  /*
   * 内容和背景各走各的：
   *   内容 —— 目标页一到手，旧文字 0.13 秒淡出、换页、新文字淡入，随时能读能点；
   *   背景 —— 同时起飞，全程只在画布上，不影响内容。
   */
  function go(url, opt) { // opt: {push, y}
    var target = new URL(url, window.location.href), to = starIndex(target.pathname), id = visit += 1, y = opt.y || 0;
    loading = target.href; clearTimeout(noteT);
    if (window.jQuery) { window.jQuery('#modalSearch').modal && window.jQuery('#modalSearch').modal('hide'); window.jQuery('#navbarSupportedContent').collapse && window.jQuery('#navbarSupportedContent').collapse('hide'); window.jQuery('#navbar').removeClass('navbar-col-show'); window.jQuery('.animated-icon').removeClass('open'); }
    if (to >= 0 && window.AwayCyber) { window.AwayCyber.mark(target.pathname); } // 顶栏高亮立刻跟上
    var doc = getPage(target.href).then(function (html) {
      var d = new DOMParser().parseFromString(html, 'text/html');
      if (!d.querySelector('main') || !d.getElementById('banner')) { throw new Error('unexpected page'); }
      return Promise.all([d, addStyles(d)]);
    }).then(function (r) { return r[0]; });
    if (to >= 0) { sailTo(to, doc.then(heroOf)); }

    doc.then(function (d) {
      if (id !== visit) { return null; }
      var home = !!document.querySelector('.index-card') || !!d.querySelector('.index-card'), low = window.innerWidth > window.innerHeight && parseFloat(d.querySelector('header').style.height) > 90;
      var frame = !home && !low && !root.classList.contains('voyage-swap-all') && frameNow(); // 两边都有正文框：只换框里的字
      root.classList.add('voyage-swap'); if (!frame) { root.classList.add('voyage-swap-all'); }
      return wait(reduceMQ.matches ? 0 : 130).then(function () {
        if (id !== visit) { return null; }
        if (frame) { frame = frameNow(); }
        swap(d, target.href, opt.push); reading = to < 0 ? 1 : 0; dirty = true;
        var at = target.hash && document.getElementById(decodeURIComponent(target.hash.slice(1)));
        if (at) { at.scrollIntoView({ behavior: 'instant' }); } else { jump(y); }
        if (frame && !reduceMQ.matches) { morph(frame); }
        void document.body.offsetHeight; // 让新内容先以透明状态排好版，再淡入
        root.classList.remove('voyage-swap', 'voyage-swap-all'); typeTitle();
        if (document.activeElement === document.body) { var m = document.querySelector('main'); m.tabIndex = -1; m.focus({ preventScroll: true }); }
        return addScripts(d).then(function () { if (id === visit) { boot(); loading = null; } });
      });
    }).catch(function () { // 出错就退回普通跳转
      if (id !== visit) { return; }
      if (window.location.href === target.href) { window.location.reload(); } else { window.location.href = target.href; }
    });
  }

  function linkFor(e) {
    if (e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) { return null; }
    var a = e.target.closest && e.target.closest('a[href]');
    if (!a || (a.target && a.target !== '_self') || a.hasAttribute('download') || a.hasAttribute('data-fancybox')) { return null; }
    if (a.origin !== window.location.origin || /\.(?!html?$)[a-z0-9]{2,5}$/i.test(a.pathname)) { return null; }
    if (/^#/.test(a.getAttribute('href')) || (cleanPath(a.pathname) === cleanPath(window.location.pathname) && a.hash)) { return null; }
    return a;
  }

  // ---------------------------------------------------------------- 首页那行航行纪念
  /*
   * 天数：从 2022-01-19 00:00 算起（和页脚“此博客已生存”用同一个起点）。
   * 航程：假设飞船当天从地球出发，一直以旅行者一号的速度（约 17 公里/秒）往外飞；航程 = 天数 × 86400 × 17 ÷ 1.496 亿公里。
   * 飞越几颗星：航程超过了上面星图里几颗星到地球轨道的距离。
   */
  var BORN = new Date(2022, 0, 19), KMS = 17, AU = 149597870.7;
  function voyageStats(now) {
    var days = Math.floor((now - BORN) / 864e5), au = days * 86400 * KMS / AU;
    return { days: days, au: au, passed: STARS.filter(function (s) { return s.au > 0 && s.au <= au; }) };
  }
  function voyageLog() {
    if (starIndex(window.location.pathname) !== 0) { return; }
    var head = document.querySelector('#banner .page-header'); if (!head || head.querySelector('.voyage-log')) { return; }
    var v = voyageStats(Date.now()), p = document.createElement('p');
    p.className = 'voyage-log';
    p.textContent = '🚀 已在宇宙中航行 ' + v.days + ' 天 · 飞越 ' + v.passed.length + ' 颗星球 · 累计航程 ' + v.au.toFixed(2) + ' AU';
    p.title = '从 2022 年 1 月 19 日建站起，按旅行者一号的速度（每秒约 17 公里）计算；已飞越：' + v.passed.map(function (s) { return s.name; }).join('、');
    head.appendChild(p);
  }

  // ---------------------------------------------------------------- 启动
  window.AwayVoyage = { stats: voyageStats, stars: STARS, go: function (u) { go(u, { push: true }); }, pinned: false, state: function () { return { here: STARS[here].id, u: trip && trip.u, tier: tier, reels: Object.keys(reels).filter(function (k) { return reels[k].on; }), busy: !!(loading || trip || want || dip) }; } };
  function start() {
    here = Math.max(0, starIndex(window.location.pathname));
    if (starIndex(window.location.pathname) < 0) { here = document.querySelector('.post-content') ? 1 : 0; land = landTo = reading = 1; } // 直接打开文章：落在月球档案库
    hero = heroOf(document); voyageLog();
    if (!g) { return; }
    document.body.insertBefore(canvas, document.body.firstChild);
    resize();
    var star = STARS[here];
    (star.art ? fetchStar(star) : hero ? load(hero) : Promise.resolve()).then(function () {
      dirty = true; window.requestAnimationFrame(tick); window.requestAnimationFrame(function () { root.classList.add('voyage-on'); });
      var idleRun = window.requestIdleCallback || function (f) { setTimeout(f, 400); };
      idleRun(function () { settle(); loadShip().then(function () { dirty = true; if (!thrifty) { STARS.forEach(function (s) { if (s.art) { partsOf(s.id).forEach(function (p) { load(thumb(p)); }); } }); } }); }, { timeout: 2500 });
    });
    window.addEventListener('resize', function () { resize(); dirty = true; });
    document.addEventListener('visibilitychange', function () { // 切到别的标签页就停掉视频
      Object.keys(reels).forEach(function (id) { if (document.hidden) { reels[id].video.pause(); } else { playReel(id); } });
    });
    if (reduceMQ.addEventListener) { reduceMQ.addEventListener('change', function () { settle(); dirty = true; }); }

    if (!window.history.pushState || !window.fetch || !window.DOMParser || !/^http/.test(window.location.protocol)) { return; }
    window.history.scrollRestoration = 'manual';
    window.history.replaceState({ voyage: 1, y: window.pageYOffset }, '');
    document.addEventListener('click', function (e) {
      var a = linkFor(e); if (!a) { return; }
      e.preventDefault();
      if (cleanPath(a.pathname) === cleanPath(window.location.pathname) && !loading) { window.scrollTo({ top: 0, behavior: 'smooth' }); return; }
      go(a.href, { push: true });
    });
    var warm = function (e) { // 鼠标停上去就先取页面和星球图
      var a = e.target.closest && e.target.closest('a[href]'); if (!a || thrifty || a.origin !== window.location.origin || (a.target && a.target !== '_self') || /\.(?!html?$)[a-z0-9]{2,5}$/i.test(a.pathname) || cleanPath(a.pathname) === cleanPath(window.location.pathname)) { return; }
      getPage(a.href).catch(function () { }); var i2 = starIndex(a.pathname); if (i2 >= 0) { fetchStar(STARS[i2]); }
    };
    document.addEventListener('mouseover', warm, { passive: true }); document.addEventListener('touchstart', warm, { passive: true }); document.addEventListener('focusin', warm);
    var path = window.location.pathname;
    window.addEventListener('popstate', function (e) {
      if (window.location.pathname === path) { return; } // 只是页内锚点
      go(window.location.href, { push: false, y: e.state && e.state.y });
    });
    var mark = window.history.pushState; window.history.pushState = function () { mark.apply(window.history, arguments); path = window.location.pathname; };
    window.addEventListener('popstate', function () { path = window.location.pathname; });
    window.addEventListener('scroll', function () { // 记住读到哪里，后退时回到原处
      clearTimeout(noteT); if (loading) { return; }
      noteT = setTimeout(function () { try { window.history.replaceState({ voyage: 1, y: window.pageYOffset }, ''); } catch (e) { /* 忽略 */ } }, 250);
    }, { passive: true });
    // 飞行途中按 Esc：加速到站
    document.addEventListener('keydown', function (e) { if (trip && e.key === 'Escape') { trip.rush = true; } });
  }
  start();
}(window, document));

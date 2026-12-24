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
  var DIR = '/img/voyage/';
  var STARS = [
    { id: 'earth',   head: 100, name: '地球',   path: '/',            au: 0, tint: ['14,52,66', '66,34,16'] },
    { id: 'moon',    head: 60, name: '月球',   path: '/archives/',   au: 0.0026, tint: ['14,58,66', '62,36,18'] },
    { id: 'mars',    head: 60, name: '火星',   path: '/categories/', au: 0.52, tint: ['12,42,54', '78,24,16'] },
    { id: 'jupiter', head: 80, name: '木星',   path: '/tags/',       au: 4.20, tint: ['12,40,62', '74,34,18'] },
    { id: 'saturn',  head: 60, name: '土星',   path: '/board/',      au: 8.58, tint: ['14,48,60', '60,40,22'] },
    { id: 'uranus',  head: 100, name: '天王星', path: '/talking/',    au: 18.2, tint: ['12,62,72', '30,36,40'] },
    { id: 'neptune', head: 80, name: '海王星', path: '/about/',      au: 29.1, tint: ['10,38,86', '30,30,44'] },
    { id: 'pluto',   head: 60, name: '冥王星', path: '/links/',      au: 38.5, tint: ['20,40,54', '40,34,34'] }
  ];
  // 停泊位、远处小船：[x, y, 大小]，都是占屏幕宽高的比例
  var PARK = { earth: [.560, .70, .150], moon: [.930, .175, .125], mars: [.928, .180, .125], jupiter: [.932, .185, .125], saturn: [.935, .435, .115], uranus: [.93, .20, .125], neptune: [.932, .185, .125], pluto: [.932, .185, .125] }; // 都在星球轮廓外面，船不压在星球正面
  var FLEET = {
    earth: [[.945, .16, .020], [.965, .19, .013], [.545, .20, .015]],
    moon: [[.560, .13, .020], [.582, .160, .013], [.60, .62, .016]],
    mars: [[.600, .15, .020], [.622, .180, .013], [.585, .66, .016]],
    jupiter: [[.60, .16, .020], [.625, .19, .013], [.965, .66, .016]],
    saturn: [[.545, .150, .020], [.567, .180, .013], [.90, .62, .016]],
    uranus: [[.565, .22, .020], [.587, .25, .013], [.955, .70, .016]],
    neptune: [[.575, .15, .020], [.597, .18, .013], [.962, .64, .016]],
    pluto: [[.975, .30, .013], [.60, .165, .018], [.622, .195, .012]]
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
  var ROUTE = '/voyage/'; // 航程页不属于某一颗星：它从地球一路飞到今天的位置
  function isRoute(path) { return cleanPath(path).indexOf(ROUTE) === 0; }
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
  function fetchStar(star) { return Promise.all(partsOf(star.id).map(function (p) { return load(poster(p)); })); }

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
  var rnd = rng(9), sky = [], field = [], i;
  for (i = 0; i < 520; i += 1) { sky.push([rnd(), rnd(), Math.pow(rnd(), 5), rnd()]); }
  for (i = 0; i < 900; i += 1) { field.push([rnd() * 12 - 6, (rnd() * 2 - 1) * 2.4, rnd() * 5.4, rnd()]); } // 跃迁时从身边掠过的星：在镜头周围的一个大盒子里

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
   * 航行时内容一直在前面，所以飞船走右侧空处，落点随目标页标题区的高度（head，单位 vh）调整。
   * 返回 [地平线 y, 跃迁时飞船 x, y, 大小, 到站前飞船 x, y]。到站前船要让到星球轮廓外面，从旁边掠过，不能对着星球冲。
   */
  function laneOf(star) {
    var k = Math.min(1.25, W / 1440);
    if (W < H) { k = Math.min(1.25, H / 844); return [H * .25, W * .58, H * .335, .21 * k].concat(star.id === 'earth' ? [W * .40, H * .385] : [W * .72, H * .135]); }
    if (star.id === 'saturn') { return [H * .37, W * .72, H * .35, .32 * k, W * .885, H * .17]; } // 星环占了右上角，从外侧绕下来
    return star.head < 100 ? [H * .37, W * .72, H * .35, .32 * k, W * .775, H * .215] : [H * .46, W * .62, H * .70, .42 * k, W * .60, H * .72];
  }
  // 停靠时的星球。z：读文章时镜头推近一点，平时 = 1
  function starScene(star, z) {
    var O = vp(), sway = Math.sin(clock * .21) * 2.2, lift = Math.cos(clock * .17) * 1.6;
    partsOf(star.id).forEach(function (id) {
      var p = place(id), k = id === 'earth' ? .5 : 1; body(id, O[0] + (p.x - O[0]) * z + sway * k, O[1] + (p.y - O[1]) * z + lift * k, p.s * z, 1);
    });
  }

  // ---------------------------------------------------------------- 航行镜头：按真实的三维位置算
  /*
   * 镜头一直陪在飞船旁边。右 = x，朝屏幕里 = z，停靠时星球在正前方距离 1 处，镜头不偏转，画面和待机时完全重合。
   *   离开：飞船斜着驶离星球（离镜头这边更近），镜头回望，星球在船后越来越小；
   *   到达：镜头转向前方，下一颗星从前方远处出现、变大，飞船从它旁边切过去，停在一侧。
   * dir = 1 向右飞（出航），-1 向左飞（返航），整套镜头左右对称。
   */
  var RAD = Math.PI / 180, FAR = 16;
  function lens() { return .62 * Math.max(W, H * .62); }
  function leave(s) { return FAR * (Math.exp(4.5 * Math.pow(s, 1.25)) - 1) / (Math.exp(4.5) - 1); }     // 驶离多远：越飞越快
  function reach(v) { return FAR * (Math.exp(5 * Math.pow(1 - v, 1.5)) - 1) / (Math.exp(5) - 1); }       // 还剩多远：越来越慢，最后稳稳停住
  function course(u) { // [航向（正 = 朝屏幕里）, 镜头偏转]，都按向右飞算，单位度
    return [-30 + 54 * smooth(.36, .60, u), -28 * smooth(0, .30, u) * (1 - smooth(.36, .60, u)) + 20 * smooth(.40, .60, u) * (1 - smooth(.64, 1, u))];
  }
  function eye(px, py, own, dx, dz, yaw, cy) { // 停靠时在 (px, py)、离镜头 own 的东西，挪了 (dx, dz) 之后出现在哪、多大
    var F = lens(), X = (px - W / 2) / F * own + dx, Z = own + dz, c = Math.cos(yaw), n = Math.sin(yaw), z = X * n + Z * c;
    return z < .1 ? null : [W / 2 + F * (X * c - Z * n) / z, cy + (py - cy) * own / z, own / z];
  }
  function planet(star, dist, dir, sign, yaw, cy, al, near, off) { // sign：-1 留在身后，1 在前方；near：读文章时推近的倍数，起飞后很快回到 1；off：起飞前已经偏了多少（从航程页出发时）
    var tilt = (sign < 0 ? 30 : 24) * RAD;
    orbit(star, (off ? off[0] : 0) + sign * dir * dist * Math.cos(tilt), (off ? off[1] : 0) + dist * Math.sin(tilt), yaw, cy, al, near);
  }
  function orbit(star, dx, dz, yaw, cy, al, near) { // 星球比停靠时挪了 (dx, dz)
    if (al <= .003) { return; }
    var O = vp(), sway = Math.sin(clock * .21) * 2.2, lift = Math.cos(clock * .17) * 1.6;
    partsOf(star.id).forEach(function (id) { // 环比地球离镜头近一点，飞的时候有前后错开
      var p = place(id), q = eye(p.x, p.y, id === 'earth' ? 1.10 : id === 'ring' ? .96 : 1, dx, dz, yaw, cy);
      var k = id === 'earth' ? .5 : 1; // 和待机时同样的轻微晃动，起飞和到站都接得上
      if (q) { body(id, O[0] + (q[0] - O[0]) * near + sway * k, O[1] + (q[1] - O[1]) * near + lift * k, p.s * q[2] * near, al); }
    });
  }
  function drift(k, p) { // 会动的那一层星星：慢慢漂、偶尔闪。p：航程页飞到哪了，星空跟着挪一点
    var dx = clock * 1.1 + (p || 0) * W * .09, n = tier ? 70 : 130;
    for (var j = 0; j < n; j += 1) {
      var s = sky[j], f = .35 + s[2], x = ((s[0] * W - dx * f) % W + W) % W, r = .7 + 1.5 * s[2];
      g.globalAlpha = k * (.22 + .7 * s[2]) * (.72 + .28 * Math.sin(clock * (.6 + s[3]) + s[3] * 40)); g.fillStyle = s[3] < .25 ? '#ffc48a' : '#c9ecf3'; g.fillRect(x, s[1] * H, r, r);
    }
    g.globalAlpha = 1;
  }

  // ---------------------------------------------------------------- 飞船：绕一圈 60 个朝向的预渲染图
  // 朝向 face（度）：0 船头向右，正数 = 船头朝屏幕里，-90 = 船头正对镜头，-180 = 船头向左
  var SHIP = null, FACE = [14.24, -194.24], face = FACE[0]; // SHIP 由 ship.json 填充；停靠时船头略朝里，正好对上图集里的一格，不用两格叠着画
  var SHEET = DIR + (small ? 'ship-s.webp' : 'ship.webp');
  function loadShip() {
    if (SHIP || !window.fetch) { return Promise.resolve(); }
    return window.fetch(DIR + 'ship.json').then(function (r) { return r.json(); }).then(function (j) {
      // 整张图集在后台线程解码一次，再切成小图；不支持的老浏览器用普通图片
      var im = window.createImageBitmap ? window.fetch(SHEET).then(function (r) { return r.blob(); }).then(function (b) { return window.createImageBitmap(b); }) : load(SHEET);
      return im.then(function (im) { return im && slice(j, im); });
    }).catch(function () { });
  }
  function slice(j, im) { // 拆成 60 张小图再用：每帧都到 1500 万像素的大图里取一格很慢。分批拆，不占住页面
    var n = j.at.length, cw = im.width / j.cols, ch = im.height / Math.ceil(n / j.cols), cells = [];
    function done() { j.w = cw; j.h = ch; j.cells = cells; SHIP = j; dirty = true; delete images[SHEET]; if (im.close) { im.close(); } }
    function next(k) {
      if (k >= n) { done(); return null; }
      var jobs = [];
      for (var i = k; i < Math.min(n, k + 6); i += 1) {
        var x = (i % j.cols) * cw, y = Math.floor(i / j.cols) * ch;
        if (window.createImageBitmap) { jobs.push(window.createImageBitmap(im, x, y, cw, ch)); } else { var c = sheet(cw, ch); c.getContext('2d').drawImage(im, x, y, cw, ch, 0, 0, cw, ch); jobs.push(c); }
      }
      return Promise.all(jobs).then(function (got6) { cells = cells.concat(got6); return new Promise(function (ok) { setTimeout(ok, 16); }); }).then(function () { return next(k + 6); });
    }
    return next(0);
  }
  function ship(dirn, x, y, s, thrust, al, roll) {
    if (!SHIP || al <= .01) { return; }
    var n = SHIP.at.length, f = clamp((90 - dirn - SHIP.from) / (SHIP.to - SHIP.from), 0, 1) * (n - 1), j = Math.floor(f), t = f - j;
    var w = 1440 * s, h = w * SHIP.h / SHIP.w, back = Math.sin(dirn * RAD);
    if (x + w < 0 || x - w > W) { return; }
    if (t < .04 || t > .96) { j = Math.round(f); t = 0; }
    var A = SHIP.at[j], B = SHIP.at[Math.min(n - 1, j + 1)];
    g.save(); g.translate(x, y); if (roll) { g.rotate(roll); } g.globalAlpha = al; g.globalCompositeOperation = 'lighter';
    var each = function (fn) { // 每个喷口：[喷口 x, y, 尾焰方向上的一点 x, y]
      SHIP.r.forEach(function (rr, k) {
        var a = A[k], b = B[k], q = [0, 1, 2, 3].map(function (i) { return (mix(a[i], b[i], t) - .5) * (i % 2 ? h : w); }); fn(q[0], q[1], q[2], q[3], rr * w, .88 + .12 * Math.sin(clock * 47 + k * 2.1));
      });
    };
    if (w > 60) {
      each(function (px, py, ex, ey, r, fl) {
        var dx = ex - px, dy = ey - py, L = Math.hypot(dx, dy) || 1, len = L * (.35 + thrust * 1.5) * fl; if (L < w * .02) { return; }
        var ux = dx / L, uy = dy / L, q = g.createLinearGradient(px, py, px + ux * len, py + uy * len);
        q.addColorStop(0, 'rgba(215,240,255,' + (.75 * thrust + .08) + ')'); q.addColorStop(.18, 'rgba(95,180,255,' + (.5 * thrust + .05) + ')'); q.addColorStop(1, 'rgba(40,90,255,0)'); g.fillStyle = q;
        [1.15, .6].forEach(function (v) {
          g.beginPath(); g.moveTo(px - uy * r * v * .8, py + ux * r * v * .8);
          g.quadraticCurveTo(px + ux * len * .35 - uy * r * v * 1.3, py + uy * len * .35 + ux * r * v * 1.3, px + ux * len, py + uy * len);
          g.quadraticCurveTo(px + ux * len * .35 + uy * r * v * 1.3, py + uy * len * .35 - ux * r * v * 1.3, px + uy * r * v * .8, py - ux * r * v * .8); g.fill();
        });
      });
    }
    var cell = function (i, a) { g.globalAlpha = al * a; g.drawImage(SHIP.cells[i], -w / 2, -h / 2, w, h); };
    g.globalCompositeOperation = 'source-over'; cell(j, 1); if (t) { cell(j + 1, t); } // 两个朝向之间叠化，转身就不会一格一格跳
    var seen = smooth(.02, .45, back); // 从后面才看得到喷口里的光
    if (seen > .01) { g.globalAlpha = al * seen; g.globalCompositeOperation = 'lighter'; each(function (px, py, ex, ey, r, fl) { glow(g, px, py, r * (1.5 + thrust * 2.6) * fl, '90,175,255', .22 + .28 * thrust); if (w > 60) { glow(g, px, py, r * (.7 + thrust * .5), '215,240,255', .35 + .4 * thrust); } }); }
    g.restore();
  }
  function fleet(star, al) {
    if (al <= .01 || small) { return; }
    FLEET[star.id].forEach(function (q, k) {
      var x = q[0] * W + Math.sin(clock * .05 + k * 2) * W * .012;
      ship(k % 2 ? 20 : 8, x, q[1] * H + Math.cos(clock * .07 + k) * 3, q[2] * W / 1440, .25, al * .85);
    });
  }
  function parkOf(star) {
    var p = PARK[star.id], u = W >= H ? W / 1440 : W / 620;
    return W >= H ? [p[0] * W, p[1] * H, p[2] * u] : star.id === 'earth' ? [W * .20, H * .405, .14 * u] : [W * .81, H * .115, .125 * u];
  }

  // ---------------------------------------------------------------- 跃迁星线：一盒子真实位置的星，被镜头甩在身后
  var runX = 0, runZ = 0;
  function wrap(v, lo, size) { return ((v - lo) % size + size) % size + lo; }
  function warp(k, yaw, tx, tz, cy, part) { // tx, tz：飞行方向；part：只画其中一部分
    if (k <= .01) { return; }
    var F = lens(), c = Math.cos(yaw), n = Math.sin(yaw), len = .10 + 1.5 * k, N = [900, 520, 320, 240][tier] * (part || 1);
    g.save(); g.globalCompositeOperation = 'lighter'; g.lineCap = 'round';
    for (var j = 0; j < N; j += 1) {
      var q = field[j], X = wrap(q[0] - runX, -6, 12), Z = wrap(q[2] - runZ, 0, 5.4), z = X * n + Z * c; if (z < .16) { continue; }
      var X2 = X + tx * len * .5, Z2 = Z + tz * len * .5, z2 = X2 * n + Z2 * c; if (z2 < .12) { continue; }
      var x = W / 2 + F * (X * c - Z * n) / z, y = cy + F * q[1] / z, x2 = W / 2 + F * (X2 * c - Z2 * n) / z2, y2 = cy + F * q[1] / z2;
      if (Math.max(x, x2) < 0 || Math.min(x, x2) > W || Math.max(y, y2) < 0 || Math.min(y, y2) > H) { continue; }
      var a = k * 1.15 * smooth(.16, .5, z) * smooth(7, 2.4, z) * smooth(6, 4.6, Math.abs(X)), m = q[3] < .22 ? '255,150,70' : q[3] < .6 ? '119,225,235' : '205,235,255', e = g.createLinearGradient(x, y, x2, y2); if (a < .02) { continue; }
      e.addColorStop(0, 'rgba(' + m + ',0)'); e.addColorStop(1, 'rgba(' + m + ',' + a + ')'); g.strokeStyle = e; g.lineWidth = clamp(1.9 / z, .8, 3.2) * (.6 + .5 * q[3]); g.beginPath(); g.moveTo(x, y); g.lineTo(x2, y2); g.stroke();
    }
    g.restore();
  }

  // ---------------------------------------------------------------- 状态与主循环
  var here = 0, land = 0, landTo = 0; // land：读文章时镜头推近的程度
  var calm = 1; // 远处小船的显隐：到站后慢慢出现
  var trip = null, want = null, reading = 0, dip = 0, dipTo = 0, last = 0, frames = 0, spent = 0; // want：排队的下一站；dip：不飞行时换星球用的暗场
  var ride = null, heading = null, coming = false, away = false, shipAt = null; // 航程页用，见下面“航程页”一节；shipAt：船刚才画在哪

  function clear(star, al) { g.globalAlpha = al; g.drawImage(backdrop(star), 0, 0, W, H); g.globalAlpha = 1; }
  function idle() {
    var star = STARS[here], z = 1 + .55 * land;
    clear(star, 1); drift(1 - .5 * land); starScene(star, z); fleet(star, calm * (1 - land));
    var p = shipAt = parkOf(star); ship(face, p[0], p[1] + Math.sin(clock * .8) * 2.5, p[2], .12, 1 - land);
  }
  /*
   * 一次航行，u 从 0 到 1：
   *   0   – .46  驶离：飞船点火转向，当前星球在船后越来越小
   *   .20 – .80  跃迁：星线拉长；镜头从回望转到前望；隔着几颗星时，中间的星球从旁边掠过
   *   .46 – 1    到达：目标星球从远处迎面变大，飞船减速、转回侧面，停在它旁边
   */
  function fly(t) {
    var u = t.u, d = t.dir, A = t.from, B = t.to, L = laneOf(B), cy = t.off ? mix(t.off[2], L[0], smooth(0, .3, u)) : L[0], c = course(u), yaw = d * c[1] * RAD, k = smooth(.18, .40, u) * (1 - smooth(.56, .84, u));
    var s = clamp(u / .46, 0, 1), v = clamp((u - .46) / .54, 0, 1);
    clear(A, 1); clear(B, smooth(.3, .7, u)); drift(1 - k);
    warp(k, yaw, d * Math.cos(c[0] * RAD), Math.sin(c[0] * RAD), cy);
    if (v > 0) { planet(B, reach(v), d, 1, yaw, cy, smooth(0, .12, v), 1); }
    t.via.forEach(function (star, j) { // 途经的星球：从前方来，从身后走；都赶在目标变大之前过完，不和目标叠在一起
      var q = (u - .32 + .045 * (t.via.length - 1) - j * .09) / .20; if (q <= 0 || q >= 1) { return; }
      var im = got(poster(star.id)) || got(thumb(star.id)), e = im && eye(W / 2, cy + H * (j % 2 ? .10 : -.10), 1, d * 7 * (1 - 2 * q), 1.6 + j % 2, yaw, cy); if (!e) { return; }
      var w = Math.min(W, H) * 1.1 * e[2]; g.globalAlpha = smooth(0, .2, q) * (1 - smooth(.8, 1, q)); g.drawImage(im, e[0] - w / 2, e[1] - w / 2, w, w); g.globalAlpha = 1;
    });
    fleet(A, calm * (1 - smooth(0, .10, u)));
    if (s < 1) { planet(A, leave(s), d, -1, yaw, cy, 1 - smooth(.82, 1, s), 1 + .55 * land, t.off); }
    var pa = t.pa, pb = t.berth ? berth() : parkOf(B), go = smooth(.02, .34, u), up = smooth(.40, .62, u), re = smooth(.60, .97, u), big = L[3] * (1 + .10 * go - .30 * up), jolt = k * 1.6;
    var x = mix(mix(pa[0], mix(L[1], L[4], up), go), pb[0], re), y = mix(mix(pa[1], mix(L[2], L[5], up), go), pb[1], re), z = mix(mix(pa[2], big, go), pb[2], re);
    var f = mix(c[0] + c[1], FACE[0], smooth(.60, .90, u)); f = mix(t.face, d > 0 ? f : -180 - f, smooth(0, .30, u)); face = f;
    var th = mix(.12, 1, smooth(.04, .28, u)) * (1 - .86 * smooth(.60, .90, u)), roll = d * (.13 * Math.sin(Math.PI * clamp(u / .42, 0, 1)) - .09 * Math.sin(Math.PI * clamp((u - .5) / .45, 0, 1)));
    shipAt = [x, y, z];
    ship(f, x + Math.sin(clock * 31) * jolt, y + Math.cos(clock * 37) * jolt + Math.sin(clock * .8) * 2.5 * Math.max(1 - go, re), z, th, 1 - land, roll);
  }

  // ---------------------------------------------------------------- 航程页：跟着滚动从地球一路飞到今天
  /*
   * 镜头跟在飞船后面朝前看。p = 飞到哪了：整数正好经过 STARS 里的第几颗，小数是去下一颗的路上。
   *   经过以后，这颗星往左退到内容框后面；下一颗从右上方的远处出现，越来越大。船一直在右下方，不朝星球里飞。
   * 网页那边（js/pages.js）按读到的日期给出目标，这里平滑地追过去；滚得越快，星线越长，停下来就慢慢往前漂。
   */
  function lookout() { // 正前方在画面上的哪一点、对应的飞行方向：[x, y, 方向 x, 方向 z]
    var x = W >= H ? W * .80 : W * .74, a = Math.atan2(x - W / 2, lens()); return [x, H * (W >= H ? .30 : .17), Math.sin(a), Math.cos(a)];
  }
  function berth() { // 船的位置。竖屏在最上面时先让开标题，往下滚再挪到左边
    var k = Math.min(1.25, W / 1440), q = smooth(0, .15, window.pageYOffset / H); return W >= H ? [W * .655, H * .805, .20 * k] : [W * mix(.72, .25, q), H * mix(.40, .272, q), .125 * W / 620];
  }
  function around(star, a, b) { // 停泊位 a 和航程位 b 之间绕着星球外侧走，不从星球正面穿过：[圆心 x, 圆心 y, 起始角, 转过的角, 两头的半径, 中间再往外让多少]
    var p = place(star.id), A = Math.atan2(a[1] - p.y, a[0] - p.x), t = Math.atan2(b[1] - p.y, b[0] - p.x) - A, ra = Math.hypot(a[0] - p.x, a[1] - p.y), rb = Math.hypot(b[0] - p.x, b[1] - p.y);
    if (t > Math.PI) { t -= 2 * Math.PI; } else if (t < -Math.PI) { t += 2 * Math.PI; }
    return [p.x, p.y, A, t, ra, rb, W >= H ? Math.max(0, p.s * .36 + 1440 * a[2] * .45 - (ra + rb) / 2) * Math.min(1, Math.abs(t) / 2.2) : 10];
  }
  function passed(u) { var a = clamp(u / .42, 0, 1); return [-1.75 * Math.pow(a, 1.7), .22 * a]; }                              // 刚经过的星挪了多少
  function ahead(u) { return 12 * (Math.exp(3.4 * (1 - clamp((u - .14) / .86, 0, 1))) - 1) / (Math.exp(3.4) - 1); }                // 离下一颗还有多远
  function nearest(p) { var i = clamp(Math.floor(p), 0, STARS.length - 1); return Math.min(STARS.length - 1, p - i < .2 ? i : i + 1); } // 画面里看得到的是哪颗
  function offset(p) { // here 那颗星现在挪了多少，第三项是地平线的高度
    var i = Math.floor(p), L = lookout(), q = here > i ? ahead(p - i) : 0, o = here > i ? [q * L[2], q * L[3]] : passed(p - i); return [o[0], o[1], L[1]];
  }
  function cruise() {
    var r = ride, i = clamp(Math.floor(r.p), 0, STARS.length - 1), u = r.p - i, A = STARS[i], B = STARS[i + 1] || A, L = lookout(), z = 1 + .55 * land;
    var w = smooth(.08, .40, u), q = ahead(u), o = passed(u), lit = smooth(.14, .26, u);
    clear(A, 1); if (u > 0) { clear(B, smooth(.10, .55, u)); }
    drift(1 - .55 * r.k, r.p);
    warp(.11 + .74 * r.k, 0, mix(1, L[2], w), mix(.04, L[3], w), L[1], .30 + .70 * r.k);
    if (u > 0) { orbit(B, q * L[2], q * L[3], 0, L[1], lit, z); fleet(B, (1 - land) * smooth(.90, 1, u)); }
    if (u < .42) { orbit(A, o[0], o[1], 0, L[1], 1 - smooth(.34, .42, u), z); fleet(A, (1 - land) * (1 - smooth(0, .07, u))); }
    var a = parkOf(STARS[here]), b = berth(), e = smooth(0, 1, r.pose), m = Math.sin(Math.PI * e), c = around(STARS[here], a, b), R = mix(c[4], c[5], e) + c[6] * m, x = c[0] + R * Math.cos(c[2] + c[3] * e), y = c[1] + R * Math.sin(c[2] + c[3] * e) - H * .016 * r.k, s = mix(a[2], b[2], e);
    shipAt = [x, y, s];
    if (r.line > .01) { path(B, q, L, z, x, y, 1440 * s, r.line * lit * (1 - land)); }
    ship(face, x + Math.sin(clock * 31) * r.k * 1.2, y + Math.cos(clock * 37) * r.k * 1.2 + Math.sin(clock * .8) * 2.5, s, Math.min(1, .26 + .74 * r.k + .5 * m), 1 - land, clamp(r.v, -1.6, 1.6) * .045 + r.bank);
  }
  function path(star, q, L, z, x, y, w, al) { // 今天的位置：从船头到下一颗星的虚线
    var p = place(star.id), e = eye(p.x, p.y, 1, q * L[2], q * L[3], 0, L[1]), rad = p.s * e[2] * z * .36, a = Math.atan2(y - e[1], x + w * .42 - e[0]), x0 = x + w * .44, y0 = y - w * .16, x1 = e[0] + Math.cos(a) * rad, y1 = e[1] + Math.sin(a) * rad;
    if (Math.hypot(x1 - x0, y1 - y0) < 24) { return; }
    g.save(); g.globalAlpha = .9 * al; g.strokeStyle = '#77f5e2'; g.lineWidth = 2.4; g.lineCap = 'round'; g.setLineDash([.1, 10]); g.lineDashOffset = -clock * 9;
    g.beginPath(); g.moveTo(x0, y0); g.quadraticCurveTo(mix(x0, x1, .62) + 14, mix(y0, y1, .30), x1, y1); g.stroke(); g.restore();
  }
  function rideStep(dt) {
    var r = ride, far = r.goal - r.p, u, turn;
    r.v += (clamp(far * 3.6, -2.4, 2.4) - r.v) * Math.min(1, dt * 14); r.p = Math.max(0, r.p + r.v * dt); // 一秒最多飞过两颗多一点，跳着滚也看得清路上经过谁
    if (Math.abs(far) < .0008 && Math.abs(r.v) < .01) { r.p = r.goal; r.v = 0; }
    r.k += (smooth(.10, 1.5, Math.abs(r.v)) - r.k) * Math.min(1, dt * 7); var arc = Math.abs(around(STARS[here], parkOf(STARS[here]), berth())[3]), pace = dt * 1.6 / (1 + arc * .5); r.pose += clamp((r.dock ? 0 : 1) - r.pose, -pace, pace);
    r.bank += ((r.dock ? -.8 : .8) * Math.sin(Math.PI * smooth(0, 1, r.pose)) * Math.min(1, arc / 2.6) * Math.cos(face * RAD) - r.bank) * Math.min(1, dt * 8); // 绕弯时船头跟着抬起、压低
    r.line += ((r.dock || !r.now ? 0 : smooth(.5, .1, Math.abs(far))) - r.line) * Math.min(1, dt * 4);
    here = nearest(r.p); u = r.p - Math.floor(r.p);
    turn = FACE[0] + 30.51 * smooth(.10, .42, u) * (1 - smooth(.76, 1, u)); face += (turn - face) * Math.min(1, dt * 3.4);
    var L = lookout(), w = smooth(.08, .40, u), v = dt * (.10 + r.v * 4.2); runX += mix(1, L[2], w) * v; runZ += mix(.04, L[3], w) * v;
    if (r.i !== Math.floor(r.p)) { r.i = Math.floor(r.p); [0, 1, 2].forEach(function (k) { if (STARS[r.i + k]) { fetchStar(STARS[r.i + k]); } }); }
    // 停下来一会儿，眼前这颗星够大才放它的动态画面
    r.rest = Math.abs(r.v) < .04 ? r.rest + dt : 0; var near = here > r.p ? ahead(u) < 1.1 : u < .2;
    if (r.rest > .5 && r.reel !== (near ? here : -1)) { r.reel = near ? here : -1; if (near) { settle(); } else { trimReels([]); } }
    if (r.dock && Math.abs(far) < .004 && r.pose <= 0 && Math.abs(face - FACE[0]) < 1) { ride = null; face = FACE[0]; settle(); }
  }
  function dock() { ride.dock = true; ride.goal = here; }
  function embark(kick) { ride = { p: here, goal: heading === null ? here : heading, v: 0, k: kick, pose: 0, bank: 0, line: 0, rest: 0, reel: here, i: -1, now: false, dock: false }; }
  function rideTo(goal, now) { // 网页告诉背景读到哪了（goal 同上面的 p，now = 正好读到今天）；离开航程页时传 null
    heading = goal; if (goal === null || away || !g) { return; }
    var n = nearest(goal);
    if (reduceMQ.matches || tier > 2) { ride = null; if (n !== (want ? want.to : here)) { sailTo(n); } return; } // 不飞的时候：只换成眼前那颗星
    if (trip) { if (trip.u < .44 && trip.to !== STARS[n]) { sailTo(n); } return; }
    if (want) { return; }
    if (!ride) { if (n !== here) { sailTo(n); return; } embark(.9); }
    ride.dock = false; ride.goal = goal; ride.now = !!now; dirty = true;
  }

  function draw() {
    g.setTransform(D, 0, 0, D, 0, 0);
    if (trip) { fly(trip); } else if (ride) { cruise(); } else { idle(); }
    g.drawImage(veil, 0, 0, W, H);
    if (cover > .004) { g.globalAlpha = cover; g.fillStyle = BASE; g.fillRect(0, 0, W, H); g.globalAlpha = 1; }
  }
  function coverNow() { // 往下读的时候把背景压暗，文字优先；航程页的背景就是内容，不压
    if (heading !== null || ride) { return dip; }
    var y = window.pageYOffset / Math.max(1, H); return Math.max(clamp(.62 * smooth(.08, .75, y) + .20 * land, 0, .74), dip);
  }
  function tick(now) {
    window.requestAnimationFrame(tick);
    if (document.hidden) { last = 0; return; }
    var dt = last ? (now - last) / 1000 : 0;
    // 待机 30 帧就够，读到页面深处再减半；飞行时跟满屏幕刷新率
    var flying = trip || ride && (ride.dock || ride.v !== 0 || ride.goal !== ride.p);
    if (!flying && last && dt < (tier > 1 || heading === null && window.pageYOffset > H * 1.3 ? .062 : .030)) { return; }
    last = now; var real = Math.min(dt, .25); dt = Math.min(dt, .1); // real：飞行按真实时间走，机器再慢也不会拖长
    var still = !trip && (tier > 2 || reduceMQ.matches);
    if (!still) { clock += dt; }
    landTo = trip || want ? 0 : reading;
    if (dip !== dipTo) { dip += (dipTo - dip) * Math.min(1, dt * 12); if (Math.abs(dipTo - dip) < .004) { dip = dipTo; } }
    var c1 = coverNow() - cover; cover += c1 * Math.min(1, dt * 9); land += (landTo - land) * Math.min(1, dt * 3.2);
    if (still && Math.abs(c1) < .003 && Math.abs(landTo - land) < .004 && !dirty) { return; }
    dirty = false;
    if (trip) { step(real); } else { calm = Math.min(1, calm + dt * .9); if (ride) { rideStep(dt); } }
    var t0 = window.performance.now(); draw(); measure(real, window.performance.now() - t0, flying);
  }
  var dirty = true, dropped = 0;
  function measure(dt, cost, flying) { // 持续掉帧就降一档画质；只降不升，避免来回跳。最后一档不再飞行，所以低于约 15 帧才用，而且 20 秒后会再试着飞（见 launch），免得临时卡一下就一直不飞
    frames += 1; spent += flying ? Math.max(cost, dt * 1000 - 9) : cost;
    if (frames < (flying ? 24 : 60) && !(frames >= 6 && spent > (flying ? 700 : 1500))) { return; } // 很慢的机器一趟飞不满 24 帧，累计耗时够了也判断
    var avg = spent / frames; frames = 0; spent = 0;
    if (avg > (flying ? [27, 34, 58][tier] : [20, 20, 45][tier]) && tier < 3 && !window.AwayVoyage.pinned) {
      tier += 1; dropped = window.performance.now(); if (tier > 1) { trimReels([]); } resize(); dirty = true;
    }
  }

  // ---------------------------------------------------------------- 飞行控制
  function step(dt) {
    var t = trip, rate = t.rush ? 4 : 1;
    // 目标页或星球图还没到，就停在跃迁段继续飞，不让画面空着
    if (t.u > .45 && !t.ready && t.wait < 6) { t.wait += dt; } else { t.u = Math.min(1, t.u + dt * rate / t.time); }
    var c = course(t.u)[0] * RAD, v = dt * (.3 + 6.5 * smooth(.14, .42, t.u) * (1 - .92 * smooth(.56, .88, t.u))); runX += t.dir * Math.cos(c) * v; runZ += Math.sin(c) * v;
    if (t.u >= 1) { trip = null; calm = 0; face = FACE[t.dir > 0 ? 0 : 1]; here = STARS.indexOf(t.to); dirty = true; if (t.berth) { embark(.3); ride.pose = 1; } launch(); }
  }
  function aim(t, to) { // 给一次航行设目标；飞到一半前改主意也走这里
    var from = STARS.indexOf(t.from), lo = Math.min(from, to), hi = Math.max(from, to), star = STARS[to], id = t.aim = (t.aim || 0) + 1;
    t.to = star; t.berth = coming; t.dir = to > from ? 1 : -1; t.time = Math.min(2.5, 2.25 + .05 * (hi - lo)); t.ready = false;
    t.via = STARS.slice(lo + 1, hi); if (to < from) { t.via.reverse(); }
    if (t.via.length > 3) { t.via = [0, 1, 2].map(function (k) { return t.via[Math.floor((k + .5) * t.via.length / 3)]; }); } // 隔得远时只露三颗，挤在一起反而看不清
    fetchStar(star).then(function () { if (t.aim === id) { t.ready = true; } });
  }
  function sailTo(to) {
    if (trip) {
      if (trip.to === STARS[to]) { want = null; return; }
      if (trip.u < .44 && to !== STARS.indexOf(trip.from) && (to > STARS.indexOf(trip.from)) === (trip.dir > 0)) { want = null; aim(trip, to); return; } // 同方向、目标还没露面：直接改道
      trip.rush = true;
    }
    want = { to: to };
    if (!trip) { launch(); }
  }
  function launch() { // 到站或刚点击时调用：有下一站就出发，没有就安顿下来
    var w = want; want = null;
    if (!w || w.to === here) { dipTo = 0; root.classList.remove('voyage-flying'); if (ride && away) { dock(); } else { settle(); } return; }
    if (tier > 2 && window.performance.now() - dropped > 20000) { tier = 2; resize(); }
    if (reduceMQ.matches || tier > 2) { // 不飞：压暗、换星球、再亮起来
      want = w; dipTo = 1;
      Promise.all([fetchStar(STARS[w.to]), wait(320)]).then(function () {
        if (want !== w) { return; }
        want = null; ride = null; here = w.to; dirty = true; dipTo = 0; settle();
      });
      return;
    }
    frames = 0; spent = 0; root.classList.add('voyage-flying');
    trip = { u: 0, wait: 0, from: STARS[here], face: face, rush: false, pa: shipAt || parkOf(STARS[here]), off: ride && offset(ride.p) }; ride = null;
    aim(trip, w.to);
  }
  function settle() { // 到站：只留当前星球的动态画面，再悄悄准备下一步要用的小图
    var star = STARS[here], ids = partsOf(star.id);
    trimReels(ids);
    if (!reduceMQ.matches && !thrifty && tier < 2) { ids.forEach(playReel); }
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
    banner.style.transform = ''; banner.innerHTML = b2.innerHTML;
    // 正文：搜索框一直用同一个，它的监听在上面；其余整段换成目标页的
    var modal = document.getElementById('modalSearch'), m2 = next.querySelector('#modalSearch');
    if (m2 && modal) { m2.remove(); }
    eachNode(Array.prototype.slice.call(main.childNodes), function (n) { if (n !== modal) { n.remove(); } });
    eachNode(Array.prototype.slice.call(next.childNodes), function (n) { main.insertBefore(document.importNode(n, true), modal); });
    jump(0);

    if (window.AwayCyber) { window.AwayCyber.mark(); }
    if (window.AwayPages) { window.AwayPages.run(); }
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
    if (window.AwayPages) { window.AwayPages.booted(); }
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
  function note() { clearTimeout(noteT); if (loading) { return; } try { window.history.replaceState({ voyage: 1, y: window.pageYOffset }, ''); } catch (e) { /* 忽略 */ } } // 记住读到哪里
  function go(url, opt) { // opt: {push, y}
    if (opt.push) { note(); }
    var target = new URL(url, window.location.href), to = starIndex(target.pathname), id = visit += 1, y = opt.y || 0;
    coming = isRoute(target.pathname); away = !coming; if (coming && !y) { to = 0; } // 航程页从地球开始；后退回到半路时，等页面排好了再决定飞去哪
    loading = target.href; clearTimeout(noteT);
    if (window.jQuery) { window.jQuery('#modalSearch').modal && window.jQuery('#modalSearch').modal('hide'); window.jQuery('#navbarSupportedContent').collapse && window.jQuery('#navbarSupportedContent').collapse('hide'); window.jQuery('#navbar').removeClass('navbar-col-show'); window.jQuery('.animated-icon').removeClass('open'); }
    if ((to >= 0 || coming) && window.AwayCyber) { window.AwayCyber.mark(target.pathname); } // 顶栏高亮立刻跟上
    var doc = getPage(target.href).then(function (html) {
      var d = new DOMParser().parseFromString(html, 'text/html');
      if (!d.querySelector('main') || !d.getElementById('banner')) { throw new Error('unexpected page'); }
      return Promise.all([d, addStyles(d)]);
    }).then(function (r) { return r[0]; });
    if (to >= 0) { sailTo(to); } else if (ride && away) { dock(); }

    doc.then(function (d) {
      if (id !== visit) { return null; }
      var home = !!document.querySelector('.index-card') || !!d.querySelector('.index-card'), low = window.innerWidth > window.innerHeight && parseFloat(d.querySelector('header').style.height) > 90;
      var frame = !home && !low && !coming && heading === null && !root.classList.contains('voyage-swap-all') && frameNow(); // 两边都有正文框：只换框里的字
      root.classList.add('voyage-swap'); if (!frame) { root.classList.add('voyage-swap-all'); }
      return wait(reduceMQ.matches ? 0 : 130).then(function () {
        if (id !== visit) { return null; }
        if (frame) { frame = frameNow(); }
        swap(d, target.href, opt.push); reading = to < 0 && !coming ? 1 : 0; dirty = true;
        var at = target.hash && document.getElementById(decodeURIComponent(target.hash.slice(1)));
        if (at) { (at.closest('.ap-tuner, .ap-ticket') || at).scrollIntoView({ behavior: 'instant' }); } else { jump(y); } // 歌名在电台里、片名在票上，停在整块的顶上
        if (frame && !reduceMQ.matches && window.scrollY < 4) { morph(frame); } // 要落在页面中间时不做：框变高变矮会把滚动位置带偏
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
   * 航程：假设飞船当天从地球出发，一直以旅行者一号的速度（约 17 公里/秒）往外飞；航程 = 秒数 × 17 ÷ 1.496 亿公里。
   * 飞越几颗星：航程超过了上面星图里几颗星到地球轨道的距离。航程页（js/pages.js）用的也是这里的数。
   */
  var BORN = new Date(2022, 0, 19), KMS = 17, AU = 149597870.7, DAILY = 86400 * KMS / AU; // DAILY：一天飞多少天文单位
  function voyageStats(now) {
    var t = (now - BORN) / 864e5, au = t * DAILY, next = STARS.filter(function (s) { return s.au > au; })[0] || null, left = next ? Math.floor(next.au / DAILY) - Math.floor(t) : 0, last = Math.max(0, STARS.filter(function (s) { return s.au <= au; }).length - 1), gone = Math.min(1, (t - STARS[last].au / DAILY) / 60);
    return {
      days: Math.floor(t), au: au, km: t * 86400 * KMS, passed: STARS.filter(function (s) { return s.au > 0 && s.au <= au; }), next: next,
      p: last + (next ? gone * (.14 + .86 / (1 + Math.pow(left / 88, .8))) : 0) // 今天在两颗星之间的哪里（见 cruise）：下一颗星每天近一点，到的那天正好在眼前，之后两个月慢慢飞离
    };
  }
  function voyageLog() {
    if (starIndex(window.location.pathname) !== 0) { return; }
    var head = document.querySelector('#banner .page-header'); if (!head || head.querySelector('.voyage-log')) { return; }
    var v = voyageStats(Date.now()), p = document.createElement('p'), a = document.createElement('a');
    p.className = 'voyage-log'; a.href = ROUTE;
    a.textContent = '🚀 已在宇宙中航行 ' + v.days + ' 天 · 飞越 ' + v.passed.length + ' 颗星球 · 累计航程 ' + v.au.toFixed(2) + ' AU';
    a.title = '从 2022 年 1 月 19 日建站起，按旅行者一号的速度（每秒约 17 公里）计算；已飞越：' + v.passed.map(function (s) { return s.name; }).join('、');
    p.appendChild(a); head.appendChild(p);
  }

  // ---------------------------------------------------------------- 启动
  window.AwayVoyage = { stats: voyageStats, stars: STARS, daily: DAILY, ride: rideTo, nearest: nearest, where: function () { return ride && !trip ? ride.p : trip || want || dip > .3 ? -1 : here; }, go: function (u) { go(u, { push: true }); }, pinned: false, state: function () { return { here: STARS[here].id, u: trip && trip.u, tier: tier, reels: Object.keys(reels).filter(function (k) { return reels[k].on; }), p: ride && ride.p, busy: !!(loading || trip || want || dip || ride && (ride.dock || Math.abs(ride.goal - ride.p) > .01)) }; } };
  function start() {
    here = Math.max(0, starIndex(window.location.pathname)); coming = isRoute(window.location.pathname);
    if (starIndex(window.location.pathname) < 0 && !isRoute(window.location.pathname)) { here = document.querySelector('.post-content') ? 1 : 0; land = landTo = reading = 1; } // 直接打开文章：落在月球档案库
    voyageLog();
    if (!g) { return; }
    document.body.insertBefore(canvas, document.body.firstChild);
    resize();
    fetchStar(STARS[here]).then(function () {
      dirty = true; window.requestAnimationFrame(tick); window.requestAnimationFrame(function () { root.classList.add('voyage-on'); });
      var idleRun = window.requestIdleCallback || function (f) { setTimeout(f, 400); };
      idleRun(function () { settle(); loadShip().then(function () { dirty = true; if (!thrifty) { STARS.forEach(function (s) { partsOf(s.id).forEach(function (p) { load(thumb(p)); }); }); } }); }, { timeout: 2500 });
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
      getPage(a.href).catch(function () { }); var i2 = isRoute(a.pathname) ? 0 : starIndex(a.pathname); if (i2 >= 0) { fetchStar(STARS[i2]); }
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
      clearTimeout(noteT); noteT = setTimeout(note, 250);
    }, { passive: true });
    // 飞行途中按 Esc：加速到站
    document.addEventListener('keydown', function (e) { if (trip && e.key === 'Escape') { trip.rush = true; } });
  }
  start();
}(window, document));

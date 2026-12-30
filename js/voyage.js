/*
 * 星际航行背景：每个栏目对应一颗星球，点栏目 = 飞船从这颗飞到那颗。
 *
 * 只负责背景和切换动画，不改页面内容：
 *   - 背景画在一张固定的 Canvas 2D 上。星球和巨环由显卡逐像素画好（js/planet.js）再叠上来；没有显卡加速时退回后台线程（js/globe.js），再不行就用静态图。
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
  // 电台和日报不在这条航线上：先飞进“深空”，电台再从那里飞到某首歌的星球。SKY = 深空 + 电台的歌 + 归档每一年的星球，排在八颗星后面，见 tune()、era()
  var DEEP = 8, SKY = STARS.concat({ id: 'deep', head: 100, name: '深空', au: 0, tint: ['16,44,58', '58,34,40'] }), SONGS = {};
  // 停泊位、远处小船：[x, y, 大小]，都是占屏幕宽高的比例
  var PARK = { earth: [.546, .672, .150], moon: [.922, .150, .120], mars: [.912, .170, .125], jupiter: [.922, .150, .120], saturn: [.928, .437, .115], uranus: [.916, .165, .125], neptune: [.920, .155, .120], pluto: [.915, .170, .125], deep: [.945, .240, .075] }; // 都在星球轮廓外面，船不压在星球正面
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
  var BASE = '#020509', TAU = Math.PI * 2, RAD = Math.PI / 180;
  var root = document.documentElement;
  var reduceMQ = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };
  var net = navigator.connection || {};
  var thrifty = !!net.saveData || /(^|-)[23]g$/.test(net.effectiveType || '');

  function clamp(x, a, b) { return x < a ? a : x > b ? b : x; }
  function mix(a, b, t) { return a + (b - a) * t; }
  function smooth(a, b, x) { var t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }
  function ease(a, b, x) { var t = clamp((x - a) / (b - a), 0, 1); return t * t * t * (t * (6 * t - 15) + 10); } // 比 smooth 更柔：起步和停下时加速度也是 0
  function wob(t) { return (Math.sin(t) + .6 * Math.sin(1.73 * t + 1.3) + .35 * Math.sin(2.9 * t + 4)) / 1.95; } // 不成倍数的几个波叠在一起，看不出在重复
  function track(k, v, u) { // 过一串路标的曲线：k 时刻，v 数值。两头停住，中间的路标只是经过，不停
    var n = k.length - 1, i = 0; while (i < n - 1 && u > k[i + 1]) { i += 1; }
    var h = k[i + 1] - k[i], t = clamp((u - k[i]) / h, 0, 1), a = t * t, b = a * t, m = function (j) { return j < 1 || j >= n ? 0 : (v[j + 1] - v[j - 1]) / (k[j + 1] - k[j - 1]); };
    return v[i] * (2 * b - 3 * a + 1) + v[i + 1] * (3 * a - 2 * b) + h * (m(i) * (b - 2 * a + t) + m(i + 1) * (b - a));
  }
  function cleanPath(p) {
    try { p = decodeURI(p); } catch (e) { /* 保持原样 */ }
    return p.replace(/index\.html$/, '').replace(/([^/])$/, '$1/');
  }
  var ROUTE = '/voyage/'; // 航程页不属于某一颗星：它从地球一路飞到今天的位置
  function isRoute(path) { return cleanPath(path).indexOf(ROUTE) === 0; }
  function starIndex(path) { // 栏目页 → 星球序号；文章页和 404 不属于任何栏目，返回 -1
    path = cleanPath(path);
    if (path === '/') { return 0; }
    if (/^\/(radio|daily)\//.test(path)) { return DEEP; }
    for (var i = 1; i < STARS.length; i += 1) { if (path.indexOf(STARS[i].path) === 0) { return i; } }
    return -1;
  }

  // ---------------------------------------------------------------- 素材：用到才下载
  /*
   * 排队下，最多同时三张；这一程要用的先下，备用小图（spare）最后下。正在取网页时（held）先不开始新的：
   * 网速慢时十几张图一起下，会把几 KB 的网页挤到后面，菜单已经切过去，文字却还停在上一页。
   */
  var images = {}, queue = [], pulling = 0, held = false, round = 1;
  function pump() {
    while (!held && pulling < 3 && queue.length) {
      var k = 0; queue.forEach(function (q, j) { if (q.rank > queue[k].rank) { k = j; } });
      pulling += 1; queue.splice(k, 1)[0].go();
    }
  }
  function load(src, spare) {
    var rank = spare ? 0 : round;
    queue.forEach(function (q) { if (q.src === src) { q.rank = Math.max(q.rank, rank); } });
    if (!images[src]) {
      images[src] = new Promise(function (ok) {
        queue.push({ src: src, rank: rank, go: function () {
          var im = new Image();
          im.onload = function () {
            var done = function () { images[src].img = im; ok(im); };
            pulling -= 1; pump(); if (im.decode) { im.decode().then(done, done); } else { done(); }
          };
          im.onerror = function () { pulling -= 1; pump(); delete images[src]; ok(null); };
          im.src = src;
        } });
      });
      pump();
    }
    return images[src];
  }
  var idles = [];
  function loose() { held = false; pump(); idles.splice(0).forEach(function (f) { f(); }); }
  function quiet() { return (held ? new Promise(function (ok) { idles.push(ok); }) : Promise.resolve()).then(function () { return fetchStar(trip ? trip.to : SKY[here]); }); } // 大贴面开始下载之前等一等：网页文件取完、眼前这颗星的静态图也到了
  function got(src) { return images[src] && images[src].img; }
  function dirOf(id) { return SONGS[id] ? '/img/radio/' : DIR; }
  function poster(id) { return dirOf(id) + id + '.webp'; }
  function thumb(id) { return dirOf(id) + id + '-s.webp'; }
  function partsOf(id) { return id === 'earth' ? ['earth', 'ring'] : id === 'deep' || id === 'years' ? [] : [id]; }
  function fetchStar(star) { return Promise.all(partsOf(star.id).map(function (p) { return load(poster(p)); })); }

  // ---------------------------------------------------------------- 画布与画质
  var canvas = document.createElement('canvas');
  canvas.id = 'voyage';
  canvas.setAttribute('aria-hidden', 'true');
  var g = canvas.getContext && canvas.getContext('2d', { alpha: true });
  var W = 0, H = 0, S = 0, D = 1, tier = 0, clock = 0, cover = 0;
  var backs = {}, veil = null, gpu = null; // gpu：显卡画星球的那一套，见下面“用显卡画”
  var small = Math.min(window.innerWidth, window.innerHeight) < 600;
  if ((navigator.hardwareConcurrency || 8) <= 2 || (navigator.deviceMemory || 8) <= 2) { tier = 1; }
  var initialTier = tier;
  // 小屏也可能是高分屏。先按物理像素画，后台路线连续超载时才缩减画布。
  var compact = false;
  function scaleFor(w, h) {
    var dpr = window.devicePixelRatio || 1;
    if (gpu && tier === 0) { return Math.min(dpr, 2); }
    var limited = !gpu && !reduceMQ.matches && tier === 2 && compact;
    var budget = limited ? 1800000 : 4096000;
    return Math.min(dpr, limited ? 1.5 : 2, Math.max(1, Math.sqrt(budget / (w * h))));
  }

  function rng(seed) { return function () { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }; }
  var rnd = rng(9), field = [], i;
  for (i = 0; i < 900; i += 1) { field.push([rnd() * 12 - 6, (rnd() * 2 - 1) * 2.4, rnd() * 5.4, rnd()]); } // 跃迁时从身边掠过的星：在镜头周围的一个大盒子里

  function sheet(w, h) { var c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; }
  function glow(c, x, y, r, col, a) {
    var q = c.createRadialGradient(x, y, 0, x, y, r);
    q.addColorStop(0, 'rgba(' + col + ',' + a + ')'); q.addColorStop(.35, 'rgba(' + col + ',' + a * .4 + ')'); q.addColorStop(1, 'rgba(' + col + ',0)');
    c.fillStyle = q; c.fillRect(x - r, y - r, 2 * r, 2 * r);
  }
  /*
   * 星空：全部由代码逐点算出来，不用任何图片。每颗星球一片，由远到近四层：
   *   远处的气体和尘埃带、两三万颗暗星（合成一张不透明的底）；近处的薄气体（带透明，会挡住后面的星）；几百颗亮星，每帧现画，各有各的远近。
   * 镜头转头、往前飞时各层挪动的快慢不同，所以有纵深。SPACE = [气体带的倾斜角, 上下位置, 随机种子]，颜色取自星球的 tint。
   */
  var SPACE = { earth: [-32, -.10, 3], moon: [28, .16, 11], mars: [-24, .20, 23], jupiter: [38, -.06, 31], saturn: [22, .10, 47], uranus: [-40, .04, 53], neptune: [30, -.14, 67], pluto: [-18, .06, 71], deep: [-26, .12, 83] };
  function skyOf(star) { return star.song ? 'deep' : homeOf(star); }
  function homeOf(star) { return star.era ? 'moon' : star.id; } // 归档里每一年的星球都在月球这片天上：星空、飞船停泊位、远处小船都照月球的
  var LAT = null, brewing = [], PAD = .035;
  function side() { return Math.max(W, H * .62) * .42; } // 左右多画的宽度，够镜头转头再加近处那层的错位
  function lattice() { var p = rng(4211), t = new Float32Array(65536); for (var k = 0; k < 65536; k += 1) { t[k] = p(); } return t; }
  function noise(x, y) {
    var a = Math.floor(x), b = Math.floor(y), u = x - a, v = y - b, i = (b & 255) << 8, j = (b + 1 & 255) << 8, c = a & 255, d = a + 1 & 255; u = u * u * u * (u * (6 * u - 15) + 10); v = v * v * v * (v * (6 * v - 15) + 10);
    a = LAT[i + c]; b = LAT[j + c]; a += (LAT[i + d] - a) * u; b += (LAT[j + d] - b) * u; return a + (b - a) * v;
  }
  function cloud(x, y, n) { // 分形噪声：每层转个角度、频率翻倍
    var z = 0, a = .5, t = 0, q; for (var k = 0; k < n; k += 1) { z += a * noise(x, y); t += a; a *= .52; q = 1.62 * x + 1.21 * y + 17.3; y = 1.62 * y - 1.21 * x + 9.1; x = q; } return z / t;
  }
  function tone(t) { // 色温（百开）→ 颜色
    var r = t <= 66 ? 255 : 329.7 * Math.pow(t - 60, -.1332), v = t <= 66 ? 99.47 * Math.log(t) - 161.12 : 288.12 * Math.pow(t - 60, -.0755), b = t >= 66 ? 255 : t <= 19 ? 0 : 138.52 * Math.log(t - 10) - 305.04;
    return [r, v, b].map(function (c) { return clamp(c, 0, 255); });
  }
  var DOTS = null;
  function dots() { // 十种色温的亮星：很小的亮芯 + 一圈极淡的散光
    if (DOTS) { return DOTS; }
    DOTS = [30, 36, 43, 51, 58, 66, 78, 95, 130, 200].map(function (t) {
      var c = sheet(48, 48), x = c.getContext('2d'), d = x.createImageData(48, 48), p = d.data, m = tone(t);
      for (var j = 0; j < 2304; j += 1) {
        var r = Math.hypot(j % 48 - 23.5, Math.floor(j / 48) - 23.5) / 24, core = Math.exp(-r * r / .016), a = clamp(core + .12 * Math.exp(-r / .17) * smooth(1, .5, r), 0, 1);
        for (var i = 0; i < 3; i += 1) { p[j * 4 + i] = mix(m[i], 255, core * .5); } p[j * 4 + 3] = a * 255;
      }
      x.putImageData(d, 0, 0); return c;
    });
    return DOTS;
  }
  function backdrop(star) { // 交给 tick 分帧慢慢算，算好之前先是底色
    if (star.song) { star = SKY[DEEP]; } if (star.era) { star = STARS[1]; } if (backs[star.id]) { return backs[star.id]; }
    var keys = Object.keys(backs);
    if (keys.length > 2) {
      keys.forEach(function (k) {
        if (k === skyOf(SKY[here]) || trip && (skyOf(trip.from) === k || skyOf(trip.to) === k)) { return; }
        var index = brewing.indexOf(backs[k]);
        if (index >= 0) { brewing.splice(index, 1); }
        delete backs[k];
      });
    }
    LAT = LAT || lattice(); dots();
    var bw = W + 2 * side(), bh = H * (1 + 2 * PAD), far = sheet(bw * D, bh * D), near = sheet(Math.min(small ? 280 : !gpu ? 440 : 760, bw / 2.4), Math.min(small ? 280 : !gpu ? 440 : 760, bw / 2.4) * bh / bw), fine = sheet(Math.min(small ? 440 : !gpu ? 720 : 1240, bw * D / 1.5), Math.min(small ? 440 : !gpu ? 720 : 1240, bw * D / 1.5) * bh / bw);
    var q = SPACE[star.id], p = rng(100 + q[2] * 77), ca = Math.cos(q[0] * RAD), sa = Math.sin(q[0] * RAD), T = star.tint.map(function (c) { return c.split(',').map(function (v) { return v / 255; }); }), unit = Math.max(W, H * 1.2), glowing = new Float32Array(fine.width * fine.height), dim = new Float32Array(fine.width * fine.height);
    var job = { D: D, far: far, near: near, live: [], done: false, since: 0 }, j = 0, k = 0, stage = 0, few = small ? 16000 : Math.round(52000 * Math.min(1.6, bw * bh / 2.2e6)), fx = fine.getContext('2d'), fd = fx.createImageData(fine.width, fine.height), nx = near.getContext('2d'), nd = nx.createImageData(near.width, near.height), x = far.getContext('2d');
    for (var h = 0; h < (small ? 110 : 320); h += 1) { // 亮星：越亮越少（星等每暗一等，数量约多一倍半）
      var m = Math.pow(p(), 4.2); job.live.push([p() * bw, p() * bh, .25 + .95 * p(), (small ? 5 : 6) + (small ? 12 : 17) * m, .30 + .70 * Math.pow(m, .45), Math.floor(10 * Math.pow(p(), .8))]);
    }
    function gas(X, Y, z, far) { // 返回 [发光, 尘埃, 冷暖]
      var c = X * ca + Y * sa, d = Y * ca - X * sa - q[1], f = far ? 2.4 : 1.5, a = q[2] * 3.7 + z, u = cloud(c * f + a, d * f, 4), v = cloud(c * f + 40 + a, d * f + 11, 4), wx = c * f + 1.05 * (u - .5) + a, wy = d * f + 1.05 * (v - .5);
      var e = d + .55 * (u - .5) + .10 * Math.sin(c * 2.1 + a), B = Math.exp(-e * e / (far ? .050 : .085)), r = cloud(wx * 2.1, wy * 2.1, far ? 7 : 5), g0 = smooth(.34, .80, r), k = cloud(wx * 2.7 + 21, wy * 3.4 + 5, far ? 7 : 5);
      return [B * (.22 + .34 * u + 1.05 * g0 * g0) + .09 * g0, smooth(.40, .74, k) * Math.exp(-e * e / .026) + .4 * smooth(.52, .82, k) * B, smooth(.38, .64, .6 * v + .4 * r)];
    }
    function row() { // 一行一行算
      var w, n, o, X, Y, e, i, c, K, A;
      if (stage === 0) {
        if (j >= fine.height) { fx.putImageData(fd, 0, 0); x.fillStyle = BASE; x.fillRect(0, 0, far.width, far.height); x.imageSmoothingEnabled = true; x.imageSmoothingQuality = 'high'; x.drawImage(fine, 0, 0, far.width, far.height); x.globalCompositeOperation = 'lighter'; stage = 1; return true; }
        w = fine.width; o = fd.data; Y = ((j + .5) / fine.height - .5) * bh / unit;
        for (i = 0; i < w; i += 1) {
          X = ((i + .5) / w - .5) * bw / unit; e = gas(X, Y, 0, true); K = e[0] * (1 - .88 * Math.min(1, e[1])); n = (j * w + i) * 4; glowing[j * w + i] = K; dim[j * w + i] = e[1]; A = .62 * K; // 气体本身很暗，主要靠里面密密的暗星亮起来
          for (c = 0; c < 3; c += 1) { o[n + c] = [2, 5, 9][c] + 255 * A * (mix(T[0][c], T[1][c], e[2]) + .055 * K) + LAT[(j * 311 + i * 7 + c) & 65535] - .5; } o[n + 3] = 255;
        }
        j += 1; return true;
      }
      if (stage === 1) { // 暗星：气体亮的地方多，尘埃带里少；亮度也是越亮越少
        var px = Math.max(1, D * .78);
        for (i = 0; i < 900 && k < few; i += 1, k += 1) {
          var sx = p(), sy = p(), at = Math.floor(sy * fine.height) * fine.width + Math.floor(sx * fine.width), v = p(), tt = p(); if (p() > (.10 + 1.25 * glowing[at]) * (1 - .85 * Math.min(1, dim[at]))) { continue; }
          v = Math.pow(v, 6); x.globalAlpha = .07 + .78 * v; x.fillStyle = tt < .22 ? '#ffcf9e' : tt < .55 ? '#fff1de' : tt < .85 ? '#dfe9ff' : '#b9cfff'; n = px * (1 + .7 * v); x.fillRect(sx * far.width, sy * far.height, n, n);
        }
        if (k < few) { return true; } stage = 2; j = 0; glowing = dim = null; return true;
      }
      if (j >= near.height) { nx.putImageData(nd, 0, 0); if (far.width * far.height < 3e6) { var wide = sheet(far.width, far.height), wx = wide.getContext('2d'); wx.imageSmoothingQuality = 'high'; wx.drawImage(near, 0, 0, far.width, far.height); job.near = wide; } return false; } // 先放大好，飞行时每帧就不用再缩放；屏幕太大就省点内存
      w = near.width; o = nd.data; Y = ((j + .5) / near.height - .5) * bh / unit;
      for (i = 0; i < w; i += 1) {
        X = ((i + .5) / w - .5) * bw / unit; e = gas(X * .8 + .31, Y * .8 - .12, 9.4, false); K = e[0] * e[0] * .55; n = (j * w + i) * 4; A = clamp(.10 * K + .40 * Math.min(1, e[1]) * smooth(.1, .5, e[0]), 0, .8); // A：挡住后面多少
        for (c = 0; c < 3; c += 1) { o[n + c] = 255 * clamp((.42 * K * mix(T[1][c], T[0][c], e[2]) + A * .012) / Math.max(A, .004), 0, 1); } o[n + 3] = 255 * A;
      }
      j += 1; return true;
    }
    job.step = function (ms) { var t = window.performance.now(); while (row()) { if (window.performance.now() - t > ms) { return; } } job.done = true; job.since = clock; dirty = true; brewing.splice(brewing.indexOf(job), 1); };
    brewing.push(job); backs[star.id] = job; return job;
  }
  function makeVeil() { // 暗角 + 胶片颗粒，合成一张静态图
    veil = sheet(W * D, H * D);
    var x = veil.getContext('2d'), w = veil.width, h = veil.height, m = Math.hypot(w, h) / 2;
    var q = x.createRadialGradient(w / 2, h * .48, m * .42, w / 2, h / 2, m); q.addColorStop(0, 'rgba(3,7,10,0)'); q.addColorStop(1, 'rgba(1,3,5,.50)');
    x.fillStyle = q; x.fillRect(0, 0, w, h);
    var n = sheet(128, 128), y = n.getContext('2d'), d = y.createImageData(128, 128), p = rng(5);
    for (var k = 0; k < d.data.length; k += 4) { d.data[k] = d.data[k + 1] = d.data[k + 2] = p() * 255; d.data[k + 3] = 255; }
    y.putImageData(d, 0, 0); x.globalAlpha = .028; x.fillStyle = x.createPattern(n, 'repeat'); x.fillRect(0, 0, w, h);
  }
  function resize() {
    var w = root.clientWidth || window.innerWidth, h = Math.max(window.innerHeight, small ? canvas.clientHeight : 0), d = scaleFor(w, h);
    if (w === W && h === H && d === D && veil) { return; } if (w !== W || h !== H) { craft = null; } // 窗口变了，飞船直接到新位置
    if (w !== W || h !== H) { backs = {}; brewing = []; } // 只是降画质时星空照旧用，不重算
    W = w; H = h; D = d; makeVeil(); textEdge();
  }
  // 星球在画面里的位置和大小；CSS 静态图用的是同一套公式（css/cyberpunk.css 里的 --star-*），改要一起改
  // 首页沿用同一颗地球。镜头靠近时让巨环从画外掠过，留出文章轨道。
  var homeLens = null, departing = null, homeZoom = 0, homeShade = 0, zoomUntil = 0;
  function focusHome(view) {
    // 正文先于起飞或降落完成切换。让上一帧的镜头跟着地球退场，避免回弹到首页巨环。
    departing = !view && homeLens && homeLens.k && !reduceMQ.matches ? homeLens : null;
    if (view && view === homeLens && view.k === homeZoom && view.shade === homeShade) { return; }
    homeShade = view ? view.shade : 0;
    if (view && view.k !== homeZoom) { zoomUntil = performance.now() + 95; }
    homeZoom = view ? view.k : 0;
    homeLens = view; dirty = true;
  }
  function earthAlpha(id) {
    var v = homeLens || departing;
    return v && id === 'ring' ? 1 - smooth(.05, .74, v.k) : 1;
  }
  function place(id) {
    var p = dockPlace(id), v = homeLens || departing;
    if (!v || !v.k) { return p; }
    if (id === 'earth') { return { x: mix(p.x, v.x, v.k), y: mix(p.y, v.y, v.k), s: mix(p.s, v.r * GLOBES.earth.w / 10, v.k) }; }
    if (id === 'ring') { p.s *= 1 + 1.5 * v.k; p.y += v.k * H * .42; }
    return p;
  }
  function dockPlace(id) {
    if (SONGS[id] && !SONGS[id].era) { return W >= H ? { x: W / 2 - .262 * Math.min(1300, W * .92), y: H * .458, s: Math.min(W * .42, H * .667) } : { x: W / 2, y: H * .27, s: Math.min(W * .80, H * .37) }; }
    if (W >= H) { S = Math.min(W * .625, H * 1.15); return id === 'ring' ? { x: W * .755, y: H * .49, s: S * 1.06 } : id === 'earth' ? { x: W * .757, y: H * .485, s: S * .60 } : { x: W * .735, y: H * .47, s: S }; }
    S = W * 1.25; return id === 'ring' ? { x: W * .62, y: H * .31, s: S } : id === 'earth' ? { x: W * .625, y: H * .307, s: S * .57 } : { x: W * .64, y: H * .30, s: S };
  }

  // ---------------------------------------------------------------- 画星球：后台线程实时算（js/globe.js），这里只管排版、叠放
  /*
   * 停靠和飞行用的是同一颗实时星球：没有“换图”，所以到站时没有接缝；尺寸按屏幕算，所以放多大都清楚；一直在自转。
   * 每颗两份贴面：-s 小份先到先用，大份随后换上（手机和慢网只用小份）。素材没到、浏览器太老、机器太慢时，显示原来的静态图。
   * 球以外的东西（喷焰、空间站、星环、轮环）在主线程用普通贴图画，位置按同一个镜头算，跟着一起转。
   */
  var SIMD = [0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11];
  var alive = !!(window.Worker && window.OffscreenCanvas && window.createImageBitmap && window.fetch && window.WebAssembly && window.WebAssembly.validate(new Uint8Array(SIMD)));
  var cores = navigator.hardwareConcurrency || 4, crew = [], orbs = {}, info = null, spin0 = {}, toll = {}, pace = 0; // toll：这台机器算一个像素要多少纳秒；pace：刚停下来时从“快”慢慢过渡到“清楚”
  var rich = !small && !thrifty && (navigator.deviceMemory || 8) > 2; // 用不用大份贴面
  // ---------------------------------------------------------------- 实时星球：js/globe.js 在后台线程里逐像素算
  /*
   * 每颗星一份：w 画幅对应的世界宽度（球半径 = 10），x、y 球心偏移，ax 自转轴，sp 自转快慢（度/秒），s 三盏灯 [朝向太阳的方向, 颜色, 强度]，rim 边光颜色，ring 星环内外半径。
   * 坐标沿用 Blender 场景：x 向右，z 向上，停靠时镜头在 -y。
   */
  var GAS = /^(jupiter|saturn|neptune)$/;
  function skinOf(id) { return GAS.test(id) ? '-1' : id === 'earth' ? '-b' : '-c'; } // 后备路线用哪张底色：气体行星用云图，地球用合进了云层的那张
  var GLOBES = {
    earth: { w: 33, x: 0, y: 0, ax: [0, 0, 1], sp: 1.12, amb: .22, rim: [.1, .28, .52], s: [[[.86, -.34, .38], [1, .93, .84], 7.29], [[-.93, -.3, -.12], [.211, .789, 1], .597], [[-.2, -1, .2], [.20, .40, .52], .10]] },
    moon: { w: 25.5, x: 0, y: 0, ax: [0, 0, 1], sp: .90, amb: .22, rim: [.05, .12, .15], s: [[[.86, -.3, .36], [1, .86, .7], 7.54], [[-.93, -.3, -.12], [.19, .81, 1], .66], [[-.2, -1, .2], [.20, .40, .52], .10]] },
    mars: { w: 33.5, x: 0, y: 0, ax: null, sp: 1.04, amb: .22, rim: [.42, .17, .09], s: [[[.86, -.32, .38], [1, .78, .62], 6.79], [[-.93, -.3, -.12], [.529, .706, 1], .534], [[-.2, -1, .2], [.20, .40, .52], .10]] },
    jupiter: { w: 29, x: 1.6, y: 0, ax: [0, 0, 1], sp: 1.55, amb: .22, rim: [.26, .15, .08], s: [[[.84, -.42, .34], [1, .8, .6], 3.64], [[-.93, -.3, -.12], [.421, .632, 1], .239], [[-.2, -1, .2], [.20, .40, .52], .10]] },
    saturn: { w: 39.5, x: 0, y: -2.6, ax: null, sp: 1.42, amb: .22, rim: [.32, .22, .12], s: [[[.8, -.4, .44], [1, .86, .68], 3.39], [[-.93, -.3, -.12], [.471, .706, 1], .214], [[-.2, -1, .2], [.20, .40, .52], .10]] },
    uranus: { w: 31, x: 0, y: 0, ax: null, sp: .96, amb: .22, rim: [.12, .42, .47], s: [[[.84, -.36, .4], [1, .93, .84], 5.78], [[-.93, -.3, -.12], [.141, .824, 1], .534], [[-.2, -1, .2], [.20, .40, .52], .10]] },
    neptune: { cut: .25, w: 27.5, x: 0, y: 0, ax: [0, 0, 1], sp: 1.14, amb: .22, rim: [.08, .24, .62], s: [[[.8, -.46, .34], [.92, .96, 1], 4.78], [[-.93, -.3, -.12], [.2, .433, 1], .377], [[-.2, -1, .2], [.20, .40, .52], .10]] },
    pluto: { w: 30.5, x: .6, y: 3, ax: [0, 0, 1], sp: .82, amb: .22, rim: [.18, .27, .4], s: [[[.34, .1, .93], [1, .9, .78], 8.04], [[-.93, -.3, -.12], [.211, .737, 1], .597], [[-.2, -1, .2], [.20, .40, .52], .10]] }
  };
  function unit(v) { var l = Math.hypot(v[0], v[1], v[2]); return [v[0] / l, v[1] / l, v[2] / l]; }
  function turnAbout(k, a, v) { // 绕轴 k 转 a 弧度
    var c = Math.cos(a), s = Math.sin(a), d = (k[0] * v[0] + k[1] * v[1] + k[2] * v[2]) * (1 - c); return [v[0] * c + (k[1] * v[2] - k[2] * v[1]) * s + k[0] * d, v[1] * c + (k[2] * v[0] - k[0] * v[2]) * s + k[1] * d, v[2] * c + (k[0] * v[1] - k[1] * v[0]) * s + k[2] * d];
  }
  function lift(a) { return -13 * (1 - Math.cos(Math.PI * Math.min(Math.abs(a), 80) / 80)) / 2; } // 绕得越远镜头抬得越高（度）
  function camera(a) { // 镜头的三根轴在世界里的方向：右、上、朝着镜头
    var e = lift(a) * Math.PI / 180, z = a * Math.PI / 180; return [[1, 0, 0], [0, 0, 1], [0, -1, 0]].map(function (v) { return turnAbout([0, 0, 1], z, turnAbout([1, 0, 0], e, v)); });
  }
  function tilt(t, r) { return [Math.cos(t) * Math.sin(r), -Math.sin(t), Math.cos(t) * Math.cos(r)]; } // 和 world.py 的 rot() 一致：环面的法线
  GLOBES.mars.ax = tilt(.30, .34); GLOBES.saturn.ax = tilt(.25, -.40); GLOBES.uranus.ax = unit([.93, -.27, .26]);
  GLOBES.ice = { r: 3.9, c: [-6.6, -15, -4.3], ax: [0, 0, 1], sp: 0, amb: 1, rim: [.10, .20, .30], s: GLOBES.jupiter.s };
  GLOBES.ring = { sp: 4.6 };
  [['mars', .30, .34, 31.8], ['saturn', .25, -.40, 41.2]].forEach(function (h) { var t = h[1], r = h[2]; GLOBES[h[0]].hoop = { a: [Math.cos(r), 0, -Math.sin(r)], b: [Math.sin(r) * Math.sin(t), Math.cos(t), Math.cos(r) * Math.sin(t)], w: h[3] }; });
  (function (q) { var a = unit([q.ax[1], -q.ax[0], 0]), n = q.ax; q.th = { a: a, b: [n[1] * a[2] - n[2] * a[1], n[2] * a[0] - n[0] * a[2], n[0] * a[1] - n[1] * a[0]], r: [[14.75, .15, .80], [14.25, .07, .42], [13.95, .08, .48], [13.5, .06, .34], [13.2, .06, .36]] }; }(GLOBES.uranus));
  function globePar(q, a, spin, radius, info, out) { // 填 globe.c 里的 Par
    var p = out || new Float32Array(64), C = camera(a), back = function (v) { return turnAbout(q.ax, -spin * Math.PI / 180, v); }, k, i, L = unit(q.s[0][0]);
    for (k = 0; k < 3; k += 1) { var v = back(C[k]); p[k * 3] = v[0]; p[k * 3 + 1] = v[1]; p[k * 3 + 2] = v[2]; var l = back(unit(q.s[k][0])); for (i = 0; i < 3; i += 1) { p[9 + k * 3 + i] = l[i]; p[18 + k * 4 + i] = q.s[k][1][i] * q.s[k][2] * (k === 1 ? .4 : 1) / Math.PI; } }
    p[30] = .05 * .35 * q.amb; p[31] = .12 * .35 * q.amb; p[32] = .15 * .35 * q.amb; p[33] = q.night || 0; p[34] = q.rim[0]; p[35] = q.rim[1]; p[36] = q.rim[2];
    var lx = L[0] * C[0][0] + L[1] * C[0][1] + L[2] * C[0][2], ly = L[0] * C[1][0] + L[1] * C[1][1] + L[2] * C[1][2]; p[38] = lx * .87; p[39] = ly * .53; p[40] = -Math.sign(lx || 1);
    p[41] = info.h[0]; p[42] = info.h[1]; p[43] = radius; p[52] = Math.log2(Math.max(1, .652 * info.N / 1.024 / radius / 1)); p[58] = q === GLOBES.uranus ? -.94 : q.cut === undefined ? -.5 : q.cut; p[59] = q.cut === undefined ? .22 : .13; p[53] = 3; p[54] = .045; p[55] = .032; p[56] = 1;
    p[60] = q === GLOBES.uranus ? 1 : 0; // 用地形高度上界跳过冰峰之外的空域，旧版后台线程忽略此项。
    if (info.ra) { var n = back(q.ax); p[44] = n[0]; p[45] = n[1]; p[46] = n[2]; p[47] = info.ra[0]; p[48] = info.ra[1]; } // 星环落在星球上的影子
    return p;
  }
  /* 巨环的镜头：透视，离环心 46，和 ring.py 一致；a 为绕行角度。size 是图的边长（像素），scale 是画幅边长（像素） */
  var RINGCAM = { c: [0.601815, 0.0, 0.798636], rt: [-0.774913, -0.241922, 0.583939], up: [0.193207, -0.970296, -0.145592] };
  function ringPar(a, size, scale) {
    var q = RINGCAM, e = lift(a) * Math.PI / 180, z = a * Math.PI / 180, turn = function (v) { return turnAbout(q.up, z, turnAbout(q.rt, e, v)); }, p = new Float32Array(20), P = [0, 0, -1.6], C = turn([q.c[0] * 46 - q.rt[0] * .9, q.c[1] * 46 - q.rt[1] * .9, q.c[2] * 46 - q.rt[2] * .9]), R = turn(q.rt), U = turn(q.up), F = turn([-q.c[0], -q.c[1], -q.c[2]]), i;
    for (i = 0; i < 3; i += 1) { p[i] = C[i] + P[i]; p[3 + i] = R[i]; p[6 + i] = U[i]; p[9 + i] = F[i]; }
    p[12] = (size & ~7) / 2; p[13] = 36.5 / 46 / scale; p[14] = 9; p[15] = .6; p[16] = .6; p[17] = 13.8; p[18] = -8.8; p[19] = -8.8; return p; // 后六个：三面贴面的纵向范围
  }
  // ---------------------------------------------------------------- 用显卡画：js/planet.js 按屏幕的像素画星球和巨环，这里决定画多大、贴在哪
  /*
   * 停靠、飞行、读文章是同一颗星球、同一个镜头：读文章时镜头真的降到低空，贴着地面慢慢往前飞，不是把图放大。
   * 底片分帧画好，再按镜头位置投影。steady 根据帧间隔调整每帧的绘制量，持续过慢时由 measure 降档。
   */
  var gpuState = 0, waiting = [], pulse = { sum: 0, n: 0 }, fly0 = 0, beat = 0; // gpuState：0 还没问，1 正在问，2 能用，-1 不能用
  function engine() {
    if (gpuState) { return; } gpuState = 1; var tag = document.createElement('script'), off = function () { if (gpuState !== 1) { return; } gpuState = -1; waiting.splice(0).forEach(function (f) { f(); }); };
    tag.src = '/js/planet.js'; tag.async = true; tag.onerror = off; setTimeout(off, 9000);
    tag.onload = function () {
      if (gpuState !== 1) { return; } var P = null; try { P = window.AwayPlanet.create({ force: window.VOYAGE_FORCE, before: quiet, camera: camera, lift: lift }); } catch (e) { /* 当作不能用 */ }
      // 遇到缓存里的旧渲染器时走后台线程，避免首帧调用不存在的接口而中断。
      if (!P || !P.develop || !P.ringDevelop || !P.enrol || !P.late) { off(); return; }
      gpu = P; gpuState = 2; P.onlost = lost; resize(); dirty = true; waiting.splice(0).forEach(function (f) { f(); }); P.load('ship', small || thrifty ? 0 : 1);
    }; document.head.appendChild(tag);
  }
  function lost() { if (!gpu) { return; } gpu.onlost = null; if (gpu.ok()) { gpu.keep([]); } gpu = null; gpuState = -1; tier = 0; frames = 0; spent = 0; blunt.id = ''; resize(); dirty = true; settle(); } // 显卡被系统收走了：换后台线程接着画
  function level(big) { return big && !thrifty ? trip || small || tier > 0 || (net.downlink || 9) < 3 || (navigator.deviceMemory || 8) < 8 ? 1 : 2 : 0; } // 用多大的贴面
  function lode(id, big) {
    // 天王星的冰缝对缩图敏感。停靠时先用中档直接接替海报，避免长时间放大远景贴面。
    if (id === 'uranus' && big && level(true)) {
      var renderer = gpu;
      renderer.load(id, 1).then(function (q) {
        if (renderer !== gpu || renderer.stars[id] !== q) { return; }
        if (!q.N) { renderer.load(id, 0); }
        if (!trip && level(true) > 1) { renderer.load(id, 2); }
        dirty = true;
      });
      return;
    }
    if (big && glide && glide.id === id && land === 1 && !trip) {
      // 日报直接进低空，512 贴图不能用于低空，先准备实际要显示的 1024 档。
      var engineAtStart = gpu;
      gpu.load(id, 1).then(function (star) {
        if (gpu !== engineAtStart || !glide || glide.id !== id || gpu.stars[id] !== star) { return; }
        dirty = true;
        if (!star.fail && level(true) === 2) { gpu.load(id, 2); }
      });
      return;
    }
    if (SONGS[id]) { var t = SONGS[id], n = small || tier > 0 || (navigator.deviceMemory || 8) < 8 ? 1 : 2; gpu.load(id, 0).then(function () { if (big && gpu && gpu.stars[id]) { gpu.load(id, 1).then(function () { dirty = true; if (n > 1 && gpu && gpu.stars[id]) { gpu.load(id, n); } }); } }); return; } gpu.load(id, id === 'ring' ? small ? 0 : big && !trip ? 2 : 1 : id === 'ice' ? Math.min(1, level(big)) : 0); if (big && id !== 'ring' && level(true)) { gpu.load(id, 0).then(function () { if (gpu && gpu.stars[id]) { gpu.load(id, level(true)).then(function (q) { if (q.fail && gpu && gpu.stars[id]) { gpu.load(id, 1); } dirty = true; }); } }); } }
  function fit(id) { return gpu && (!SONGS[id] || gpu.enrol(id, SONGS[id])) ? gpu : null; } // 这颗能不能用显卡画
  function pose(id, X, Y, R, a, spin, down) { // 星球在画布上占哪一块、什么姿势
    var x0 = -4, y0 = -4, x1 = W + 4, y1 = H + 4, m = R * 1.16; if (!down) { x0 = Math.max(-4, X - m); y0 = Math.max(-4, Y - m); x1 = Math.min(W + 4, X + m); y1 = Math.min(H + 4, Y + m); if (x1 - x0 < 1 || y1 - y0 < 1) { return null; } }
    x0 = Math.floor(x0 * D) / D; y0 = Math.floor(y0 * D) / D; var w = Math.max(2, Math.ceil((x1 - x0) * D)), h = Math.max(2, Math.ceil((y1 - y0) * D));
    var capture = down === 1 && freezePaper();
    return { capture: capture, a: a, spin: spin, t: clock, now: beat, R: R * D, cx: (X - x0) * D, cy: h - (Y - y0) * D, w: w, h: h, land: down, W: w, H: h, sink: down && glide ? horizon(capture) : 0, fly: fly0, x0: x0, y0: y0 };
  }
  var lowFrame = null; // 本帧实际贴出的实时低空画面。贴面就绪后还要等底片完成、静态图淡出。
  function paint(id, o, al, full) { // 画一颗星球，贴到画布上
    var cv = o && gpu.globe(id, o), w, h; if (!cv) { return; } w = o.w; h = o.h;
    if (full && o.land === 1) { lowFrame = id; }
    if (glide && o.capture) {
      // 滚动或连续慢帧时保留透明球面层，星空、文字和导航都不在其中。
      var layer = sheet(w, h);
      layer.getContext('2d').drawImage(cv, 0, cv.height - h, w, h, 0, 0, w, h);
      glide.frame = { image: layer, id: id, scale: D, width: W, height: H, at: clock };
      showPaperFrame(al);
      if (!full) { glide.frame = null; }
      return;
    }
    g.globalAlpha = al; g.imageSmoothingQuality = 'low'; g.drawImage(cv, 1, cv.height - h + 1, w - 2, h - 2, o.x0 + 1 / D, o.y0 + 1 / D, (w - 2) / D, (h - 2) / D); g.globalAlpha = 1; // 四周各让一个像素：图转着贴的时候，边上不会带进旁边的内容
  }
  function steady(gap) { // 看两次刷新之间隔了多久：跟不上时，让后台少冲洗一点底片。清晰度不降
    if (!gpu || gap <= 0 || gap > .3) { return; } var p = pulse; p.sum += gap; p.n += 1; if (p.sum < .25 && p.n < 24) { return; } var a = p.sum / p.n; p.sum = 0; p.n = 0; gpu.late(clamp((a - .0185) / .012, 0, 1));
  }
  function hire() { // 开后台线程：手机一个，电脑两到四个，大份贴面每个线程各画一段
    if (crew.length || !alive) { return; }
    try { for (var k = 0; k < (small || cores < 4 ? 1 : cores < 8 ? 2 : 4); k += 1) { var w = new Worker('/js/globe.js'); w.load = 0; w.onmessage = heard; w.onerror = function () { alive = false; }; crew.push(w); } } catch (e) { alive = false; }
  }
  function bands(n) { // 圆分成 n 段，每段的面积一样，几个线程差不多同时画完
    if (bands[n]) { return bands[n]; } var out = [0]; for (var i = 1; i < n; i += 1) { for (var a = -1, b = 1, k = 0; k < 24; k += 1) { var t = (a + b) / 2; if ((Math.asin(t) + t * Math.sqrt(1 - t * t)) / Math.PI + .5 < i / n) { a = t; } else { b = t; } } out.push(.5 + t * .5 / 1.18); } out.push(1); bands[n] = out; return out;
  }
  function hush(on) { crew.forEach(function (w) { w.postMessage({ op: 'hold', on: on }); }); } // 刚起飞、网页正在换内容时，后台先不解码贴面
  var frameTag = 0;
  function heard(e) {
    var m = e.data, o = orbs[m.ready || m.id || m.fail];
    if (m.decoding) {
      // 贴图都已到齐，给解码留时间。下载卡住仍按原时限启用小图，失败立即回退。
      var full = orbs[m.decoding];
      if (full && full.backup && full.loadId === m.loadId && !full.decoding) {
        full.decoding = true;
        clearTimeout(full.backup);
        full.backup = setTimeout(function () { useBackup(full); }, 5200);
      }
      return;
    }
    if (m.fail) {
      if (m.fail === true) { alive = false; }
      else if (o) {
        o.dead = true; o.busy = false;
        if (o.backup) { clearTimeout(o.backup); useBackup(o); }
      }
      return;
    }
    if (!o || (m.tag !== undefined && m.tag !== o.tag)) {
      // 同一栏目短时间内离开又返回时，旧任务的分片可能比新任务更晚到。
      if (m.bmp) { m.bmp.close(); } return;
    }
    if (m.ready) {
      o.up = (o.up || 0) + 1;
      if (o.ws && o.up < o.ws.length) { return; }
      if (o.backup) { clearTimeout(o.backup); o.backup = 0; }
      o.ready = true; o.since = clock; dirty = true; return;
    }
    if (o.ws && o.parts > 1 && m.bmp) { // 分段画的：凑齐了再拼成一张
      o.got.push(m); if (o.got.length < o.parts) { return; } var n = m.bmp.width, c = o.back && o.back.width === n ? o.back : sheet(n, n), cx = c.getContext('2d'); cx.globalCompositeOperation = 'copy'; o.got.forEach(function (p, i) { if (i) { cx.globalCompositeOperation = 'source-over'; } cx.drawImage(p.bmp, 0, p.y); p.bmp.close(); });
      // 分片同时计算，整帧用时从派发算到最后一片合成完成。
      m = { bmp: c, ms: performance.now() - o.sent }; o.got = []; o.back = o.bmp && !o.bmp.close ? o.bmp : null; }
    o.busy = false; if (!m.bmp) { return; } if (o.bmp && o.bmp.close) { o.bmp.close(); } o.bmp = m.bmp; o.r = o.asked; o.spin = o.askedSpin; if (!o.shown) { o.shown = clock; }
    var px = o.id === 'ring' ? o.r * o.r * .32 : 3.14 * o.r * o.r, ns = m.ms * 1e6 / px, was = toll[o.id]; o.ms = m.ms;
    // 解码第一张贴面时耗时可能偏高，不用这一次的峰值决定后面的自转频率。
    o.cost = o.n > 1 ? mix(o.cost, Math.min(m.ms, o.cost * 2 + 8), .32) : m.ms;
    o.n = (o.n || 0) + 1; if (o.id !== 'ring') { toll.any = toll.any || ns; } if (!(m.geo > 3 && m.geo > m.ms * .3)) { toll[o.id] = was ? was + (ns - was) * .15 : ns; }
  }
  function orb(id, big) { // 取一份贴面；big：大份
    var key = id + (big ? '' : '-s'), o = orbs[key]; if (o || !alive || tier > 2) { return o; }
    hire(); if (!crew.length) { return null; } o = orbs[key] = { id: id, key: key, big: big, toil: id === 'ring' ? 2 : big ? 4 : 1, w: null, ready: false, busy: false, bmp: null, r: 0, cap: 0, at: 0 };
    info = info || window.fetch(DIR + 'globe.json').then(function (r) { return r.json(); }).then(function (j) { info.data = j; return j; });
    Promise.all([info, quiet()]).then(function (got2) { // 眼前要用的静态图先到，再下大得多的实时贴面
      var j = got2[0]; if (orbs[key] !== o || id !== 'ring' && !(j[id] && j[id].h)) { o.dead = true; return; } var x = big ? '' : '-s', url = new URL(dirOf(id), window.location.href).href + id, h = j[id] && j[id].h, d = h ? h[1] - h[0] : 0, mate = orbs[id + (big ? '-s' : '')];
      o.w = mate && mate.w || crew.slice().sort(function (a, b) { return a.load - b.load; })[0]; o.w.load += o.toil; if (id === 'ring') { o.w.postMessage({ op: 'load', id: key, ring: 1, c: url + '-c.webp' }); return; }
      o.ws = [o.w]; o.got = [];
      if (big && id !== 'ice' && (navigator.deviceMemory || 8) >= 8) {
        // 每个线程都要解码完整六面贴图。小球只分两段，优先把高清图画出来。
        var count = vp0(id) * D * 10 >= 460 ? 4 : 2;
        o.ws = o.ws.concat(crew.filter(function (worker) { return worker !== o.w; }).slice(0, count - 1));
      }
      if (key === 'uranus') { o.loadId = ++frameTag; }
      o.ws.forEach(function (w) { w.postMessage({ op: 'load', id: key, loadId: o.loadId, ra: j[id].ra, cyan: j[id].cy, glow: j[id].glow, N: big ? 1024 : 512, thr: d > .02 ? Math.round(.012 / d * 255) : 255, c: url + skinOf(id) + x + '.webp', g: url + '-g' + x + '.webp' }); });
    }).catch(function () { o.dead = true; }); return o;
  }
  function trimOrbs(keep) { // 只留当前这颗和正要去的
    if (gpu) { gpu.keep(keep); }
    Object.keys(orbs).forEach(function (k) { var o = orbs[k]; if (keep.indexOf(o.id) >= 0) { return; } if (o.w) { (o.ws || [o.w]).forEach(function (w) { w.postMessage({ op: 'drop', id: k }); }); o.w.load -= o.toil; } if (o.bmp && o.bmp.close) { o.bmp.close(); }
      if (o.backup) { clearTimeout(o.backup); }
      if (o.got) { o.got.forEach(function (part) { part.bmp.close(); }); }
      delete orbs[k]; });
  }
  function also(id) { return id === 'jupiter' ? ['jupiter', 'ice'] : [id]; }
  function useBackup(o) {
    o.backup = 0;
    if (orbs[o.id] === o && !o.ready && tier < 3 && !reduceMQ.matches && !net.saveData) {
      orb(o.id, false);
    }
  }
  function wake(star, big) {
    if (net.saveData || reduceMQ.matches || tier > 2) { return; } if (gpuState >= 0 && gpuState < 2) { waiting.push(function () { if (star === SKY[here] || trip && (star === trip.to || trip.via.indexOf(star) >= 0)) { wake(star, big); } }); engine(); return; }
    if (partsOf(star.id).every(fit) && gpu) { info = info || window.fetch(DIR + 'globe.json').then(function (r) { return r.json(); }).then(function (j) { info.data = j; return j; }); partsOf(star.id).forEach(function (p) { also(p).forEach(function (id) { lode(id, big); }); }); return; }
    // 无 WebGL 的日报只显示近景，停靠球面等真正进入电台再算。
    if (glide && star.id === glide.id && !trip && land === 1) { lowReady(star.id); return; }
    partsOf(star.id).forEach(function (p) {
      also(p).forEach(function (id) {
        if (id === 'ring') { orb(id, true); return; }
        // 天王星已有高清停靠图兜底，直接准备清晰球面，避免先解码一份用不上的小图。
        if (id === 'uranus' && big && (rich || !thrifty && (navigator.deviceMemory || 4) >= 4 && vp0(id) * D >= 20)) {
          var full = orb(id, true);
          if (full && !full.ready && !full.backup && !orbs[id + '-s']) {
            full.backup = setTimeout(function () { useBackup(full); }, 2100);
          }
          return;
        }
        orb(id, false);
        if (big && rich && id !== 'ice' && !SONGS[id]) { refine(id); }
      });
    });
  }
  function refine(id) {
    var light = orbs[id + '-s'], deadline = performance.now() + 4500;
    if (!light || light.upgrade || orbs[id]) { return; }
    function ready() {
      if (light !== orbs[id + '-s'] || tier > 2 || !alive) { return; }
      light.upgrade = null;
      if (reduceMQ.matches) { return; }
      if (trip || loading || document.hidden || performance.now() < scrollUntil ||
          ((light.n || 0) < 4 && !light.dead && !reading && performance.now() < deadline)) {
        light.upgrade = setTimeout(ready, 400); return;
      }
      orb(id, true);
    }
    light.upgrade = setTimeout(ready, 850);
  }
  function keepers(list) { var ids = []; list.forEach(function (s) { if (s) { partsOf(s.id).forEach(function (p) { ids = ids.concat(also(p)); }); } }); return ids; }
  function spinOf(id) { var q = GLOBES[id] || { sp: 0 }; if (spin0[id] === undefined) { spin0[id] = clock; } return q.sp * (clock - spin0[id]); }
  function faceUp(star, at) { partsOf(star.id).forEach(function (p) { also(p).forEach(function (id) { spin0[id] = at; }); }); } // 到站那一刻正好是最好看的一面
  function frameOf(id, r, par, spin) { // 要一张：上一张还没算完就先用手上的（位置和大小照样每帧更新）。r 是想要的半径（像素），机器慢就小一点
    var b = orbs[id], s = orbs[id + '-s'], o = b && b.ready ? b : s, big = id === 'ring', q; if (!o) { return null; }
    // 飞行时工作线程优先让出算力。出发星球沿用最近一帧，目的地临近时再准备全尺寸球面。
    if (trip && !SONGS[id]) {
      var recent = o.bmp ? o : s && s.bmp ? s : null;
      if (trip.from.id === id || (id === 'ring' && trip.from.id === 'earth') || (id === 'ice' && trip.from.id === 'jupiter')) {
        if (recent && beat - recent.at < .15) { return recent; }
      } else if (trip.u < .84 && got(poster(id))) { return recent; }
    }
    // 降落时复用上一张，马上会被低空镜头盖住，不再计算画面以外的球面。
    if (land > 0 && !trip && !ride && !SONGS[id]) { return o.bmp ? o : s && s.bmp ? s : null; }
    // 首页滚动只改变取景。预先按轨道上的最大尺寸画地球，巨环退场时直接放大已有画面。
    if (homeLens && !trip && !land && !ride) {
      if (id === 'earth') { r = Math.max(r, homeLens.r * D); }
      if ((big && homeLens.k > 0 || performance.now() < zoomUntil) && o.bmp) { return o; }
    }
    if (homeLens && !trip && !land && !ride && performance.now() < zoomUntil && !o.bmp) {
      return s && s.bmp ? s : null;
    }
    var yieldFrame = tier > 0 && !trip && !ride && o.bmp && performance.now() < scrollUntil && beat - o.at < .32;
    if (o.ready && !o.busy && !document.hidden && !yieldFrame) {
      // 慢速自转按像素位移更新，预留空闲时间给滚动和正文。
      // 用真实秒数判断工作线程是否歇够，动画时钟在长帧时会减速。
      var cost = o.cost || 0, rest = small ? 1.65 : 1.22;
      var px = r * (big ? .35 : 1) * (GLOBES[id].sp || 1.2) * RAD, gap = Math.max((small ? .8 : .45) / Math.max(5, px), cost * rest / 1000, window.pageYOffset > H * .8 ? .15 : 0) - .012;
      if (!(pace > .9 && o.bmp && Math.abs(o.want - r) < 1 && beat - o.at < gap && beat >= o.at)) {
        var ns = toll[id] || toll.any || 90, ms = mix(trip || ride && ride.k > .1 ? 20 : 30, small ? 55 : 48, pace), most = window.AwayVoyage.pinned ? 4000 : Math.sqrt(ms * 1e6 / ns / (big ? .32 : 3.14)); o.cap = o.cap ? o.cap + (most - o.cap) * .12 : most; // 停靠时优先保证细节。算得慢时延长两次自转采样的间隔，飞行时继续按耗时控制。
        var target = !trip && !ride && !land && !SONGS[id] ? Math.min(r, big ? 1640 : 680) : 0;
        // 最后约半秒开始给目的地补细节，避免到站时还在把远景的小球放大。
        if (trip && trip.to.id === id && !SONGS[id] && trip.u > .84) {
          target = Math.min(r, 680) * smooth(.84, 1, trip.u);
        }
        // 长时间出不来一帧时只收紧求解范围，画布大小不变。负载恢复后逐步放开。
        if (target && !trip && o.n && !window.AwayVoyage.pinned) {
          var ice = id === 'uranus';
          o.quality = clamp((o.quality || 1) + (cost > (ice ? 270 : 170) ? -.04 : cost < (ice ? 180 : 85) ? .03 : 0), .87, 1);
          target *= o.quality;
        }
        q = Math.max(90, target, Math.min(r, o.cap, big ? 2040 : 860));
        o.tag = ++frameTag; o.sent = performance.now(); o.askedSpin = spin;
        if (big) { q = Math.round(q / 8) * 8; o.w.postMessage({ op: 'draw', id: o.key, tag: o.tag, size: q, par: par(q), spin: spin, halo: 1 }); } else { var S2 = Math.ceil(q * 1.18) * 2, cut = bands(o.ws ? o.ws.length : 1), pr = par(q, o.big ? 1024 : 512); o.parts = cut.length - 1; (o.ws || [o.w]).forEach(function (w, i) { w.postMessage({ op: 'draw', id: o.key, tag: o.tag, size: S2, par: pr, y0: Math.round(cut[i] * S2), y1: Math.round(cut[i + 1] * S2) }); }); }
        o.busy = true; o.asked = q; o.want = r; o.at = beat; weak = pace > .95 && toll[id] && q < Math.min(r, 860) * .5 ? weak + 1 : 0; if (weak > 25) { alive = false; trimOrbs([]); return null; } // 实在太慢，画出来还不如原来的静态图清楚，就用静态图
      }
    }
    return o.bmp ? o : s && s.bmp ? s : null;
  }
  /* 从静态图换成实时画面：静态图只有正对着的一个角度，飞行途中两张叠在一起会有重影，所以途中只用一种，等停稳、角度对上了再换。返回 0（还用静态图）到 1 */
  function lit(id, o, small, a) {
    var q = LIT[id] || (LIT[id] = { at: 0, still: -9 }), was = clock - q.still < .15; if (clock < q.still) { q.still = -9; }
    if (!o) { q.at = 0; q.still = clock; return 0; } // 贴面到了、首帧还在计算时保留停靠图。
    if (!q.at || clock - q.seen > 1) { if (was && !small && Math.abs(a) > .6 && (!fit(id) || trip || ride && Math.abs(ride.v) > .3)) { q.still = clock; return 0; } q.at = was ? clock : clock - 9; if (was && Math.abs(a) <= .6) { spin0[id] = clock; } } q.seen = clock; return smooth(0, .6, clock - q.at);
  }
  function stamp(id, o, x, y, w) {
    // 停靠时若刚好是 1:1，按整数物理像素贴。镜头在动时保留亚像素位置。
    if (id === 'uranus' && !trip && !ride && !land && !homeLens && Math.abs(2 * w * D - o.bmp.width) < .01) {
      x = Math.round(x * D) / D; y = Math.round(y * D) / D;
    }
    g.imageSmoothingQuality = 2 * w * D < .6 * o.bmp.width ? 'medium' : 'low';
    // 大图完成时小图已不再更新，混合两张不同角度的球面会让细节重影。
    g.drawImage(o.bmp, x - w, y - w, 2 * w, 2 * w);
  }
  function follow(a, near) { var b = Math.abs(a); return (a < 0 ? -1 : 1) * (Math.min(b, 6) * near + Math.max(b - 6, 0) * .36); } // 远处的前景（空间站、冰卫星）只跟着镜头转一部分
  function dot(u, v) { return u[0] * v[0] + u[1] * v[1] + u[2] * v[2]; }
  var BEAM = null;
  function beam() { // 喷焰：一根由粗到细、越远越淡的光柱
    if (BEAM) { return BEAM; } var w = 256, h = 48, c = sheet(w, h), x = c.getContext('2d'), d = x.createImageData(w, h), p = d.data;
    for (var j = 0; j < h; j += 1) { for (var k = 0; k < w; k += 1) {
      var u = (k + .5) / w, v = Math.abs((j + .5) / h * 2 - 1), on = smooth(0, .02, u), fade = Math.pow(1 - u, 1.25), wide = .30 + .22 * u, out = on * fade * Math.exp(-v * v / (wide * wide)) * smooth(1, .75, v), core = on * Math.pow(1 - u, 2.6) * Math.exp(-v * v / (wide * wide * .22));
      var a = clamp(out * .80 + core * .9, 0, 1), n = (j * w + k) * 4, m = a > .002 ? 1 / a : 0; p[n] = 255 * clamp((out * .15 + core * .80) * m, 0, 1); p[n + 1] = 255 * clamp((out * .42 + core * .93) * m, 0, 1); p[n + 2] = 255 * clamp((out * .95 + core) * m, 0, 1); p[n + 3] = a * 255;
    } }
    x.putImageData(d, 0, 0); BEAM = c; return c;
  }
  function flames(list, C, U, x, y, R, al, turn, front, seed) { // list：每条 [起点 xyz, 方向 xyz, 长, 半径]；U：每单位多少像素；front：只画朝着镜头这一面的
    g.save(); g.globalCompositeOperation = 'lighter'; var im = beam();
    list.forEach(function (f, k) {
      var o = turn([f[0], f[1], f[2]]), z = dot(o, C[2]); if (z > 0 !== front) { return; } var d = turn([f[3], f[4], f[5]]), L = f[6] * (1 + .05 * wob(clock * 2.1 + k * 1.7 + seed) + .025 * wob(clock * 17 + k * 3.1)), ox = x + U * dot(o, C[0]), oy = y - U * dot(o, C[1]), ex = U * L * dot(d, C[0]), ey = -U * L * dot(d, C[1]), len = Math.hypot(ex, ey), h = f[7] * U;
      if (!front && Math.hypot(ox + ex - x, oy + ey - y) < R * .98) { return; } // 整条都在星球背后
      g.save(); g.translate(ox, oy); g.rotate(Math.atan2(ey, ex)); g.globalAlpha = al * (.90 + .10 * wob(clock * 11 + k * 5.3)) * (front ? 1 : .9); g.drawImage(im, 0, -h * 3.2, Math.max(len, h * 2), h * 6.4); g.restore();
    }); g.restore();
  }
  function dishes(id, list, C, U, x, y, R, al, turn, front) { // 地面上的天线：按朝向取小图，跟着星球一起转
    var im = got(DIR + id + '-d.webp'); if (!im) { load(DIR + id + '-d.webp'); return; } var n = im.height / 2, L = unit(GLOBES[id].s[0][0]);
    list.forEach(function (f) {
      var o = turn([f[0], f[1], f[2]]), z = dot(o, C[2]), ox = U * dot(o, C[0]), oy = -U * dot(o, C[1]), s = f[6] * U * 1.25; if (z > 0 !== front || !front && Math.hypot(ox, oy) + s < R) { return; }
      var d = turn([f[3], f[4], f[5]]), q = Math.acos(clamp(dot(d, C[2]), -1, 1)) / RAD / 15, k = Math.min(11, Math.floor(q)), lit = (id === 'uranus' ? .42 : 1) * smooth(-.02, .22, dot(unit(o), L)), put = function (c, r, a) { if (a > .01) { g.globalAlpha = al * a; g.drawImage(im, c * n, r * n, n, n, -s, -s, 2 * s, 2 * s); } };
      g.save(); g.translate(x + ox, y + oy); g.rotate(Math.atan2(-dot(d, C[1]), dot(d, C[0]))); put(k, 1, 1); put(k + 1, 1, smooth(.2, .8, q - k)); put(k, 0, lit); put(k + 1, 0, lit * smooth(.2, .8, q - k)); g.restore();
    }); g.globalAlpha = 1;
  }
  var VEIL = null, VEILS = [[.34, 2.1, 0, 3, .62], [.38, 1.5, 1, 5, .50]]; // 极光：[张开的角度, 高, 哪种颜色, 起伏的种子, 亮度]
  function aurora(C, U, x, y, R, al, turn, front) { // 天王星磁极上的一圈光幕，慢慢飘动
    if (!VEIL) { VEIL = sheet(8, 64); var v = VEIL.getContext('2d'), d = v.createImageData(8, 64); for (var j = 0; j < 64; j += 1) { for (var i = 0; i < 8; i += 1) { var h = (63.5 - j) / 64, n = (j * 8 + i) * 4, c = i < 4 ? [70, 255, 200] : [120, 185, 255]; d.data[n] = c[0]; d.data[n + 1] = c[1]; d.data[n + 2] = c[2]; d.data[n + 3] = 255 * Math.min(1, h * 8) * Math.pow(1 - h, 1.8); } } v.putImageData(d, 0, 0); }
    var c0 = unit([Math.cos(1.02) * Math.cos(-2), Math.cos(1.02) * Math.sin(-2), Math.sin(1.02)]), p = unit([c0[1], -c0[0], 0]), q = [c0[1] * p[2] - c0[2] * p[1], c0[2] * p[0] - c0[0] * p[2], c0[0] * p[1] - c0[1] * p[0]], N = small ? 90 : 150; c0 = turn(c0); p = turn(p); q = turn(q);
    g.save(); g.globalCompositeOperation = 'lighter';
    VEILS.forEach(function (e) {
      var pt = [], k; for (k = 0; k <= N; k += 1) { var t = k / N * 2 * Math.PI, w = .5 * Math.sin(2 * t + e[3] + clock * .11) + .33 * Math.sin(3 * t - e[3] - clock * .16) + .2 * Math.sin(5 * t + 2 * e[3] + clock * .23), A = e[0] * (1 + .16 * w), s = Math.sin(A), o = Math.cos(A), dd = [0, 1, 2].map(function (m) { return c0[m] * o + s * (Math.cos(t) * p[m] + Math.sin(t) * q[m]); }), top = 10.35 + e[1] * (.7 + .3 * Math.sin(5 * t + e[3])); pt.push([dot(dd, C[0]) * U, -dot(dd, C[1]) * U, dot(dd, C[2]), top, t]); }
      for (k = 0; k < N; k += 1) {
        var a = pt[k], b = pt[k + 1], T = a[4]; if (a[2] > 0 !== front || !front && Math.hypot(a[0], a[1]) * a[3] < R) { continue; }
        var ray = (.55 + .45 * Math.abs(Math.sin(T * 35 + 2 * Math.sin(T * 9) + clock * .35))) * clamp(.6 + .6 * Math.sin(3 * T + e[3] + clock * .3), 0, 1); if (ray < .02) { continue; }
        g.save(); g.transform((b[0] - a[0]) * 10.35, (b[1] - a[1]) * 10.35, a[0] * (a[3] - 10.35), a[1] * (a[3] - 10.35), x + a[0] * 10.35, y + a[1] * 10.35); g.globalAlpha = al * e[4] * ray; g.scale(1, -1); g.drawImage(VEIL, e[2] * 4 + 1, 0, 2, 64, 0, -1, 1.12, 1); g.restore();
      }
    }); g.restore();
  }
  // 几簇反光的碎冰，按各自轨道半径公转。背面的碎冰先画，由球体遮住。
  var iceArc = [];
  function iceGrains(q, C, U, x, y, al, front) {
    if (U < 8 || reduceMQ.matches || tier > 2) { return; }
    if (!iceArc.length) {
      var rand = rng(431);
      q.r.forEach(function (ring, j) {
        for (var m = 0; m < 3; m++) {
          var start = j * 1.31 + m * TAU / 3 + rand() * .6;
          for (var k = 0; k < 7; k++) {
            var r = ring[0] + (rand() - .5) * ring[1] * 1.8;
            iceArc.push([r, start + (rand() - .5) * .14, .036 * Math.pow(14 / r, 1.5),
              (k ? .012 + rand() * .023 : .05 + rand() * .025), rand() * TAU]);
          }
        }
      });
    }
    var ax = dot(q.a, C[0]), ay = -dot(q.a, C[1]), az = dot(q.a, C[2]),
        bx = dot(q.b, C[0]), by = -dot(q.b, C[1]), bz = dot(q.b, C[2]);
    g.save(); g.fillStyle = '#deffff';
    for (var i = 0; i < iceArc.length; i++) {
      var h = iceArc[i], a = h[1] + clock * h[2], u = Math.cos(a), v = Math.sin(a), z = az * u + bz * v;
      if ((z > 0) !== front) { continue; }
      var r0 = U * h[0], px = x + r0 * (ax * u + bx * v), py = y + r0 * (ay * u + by * v);
      var b = al * (.4 + .55 * Math.pow(.5 + .5 * Math.cos(clock * .63 + h[4]), 4));
      var d = Math.max(.42 / D, h[3] * U);
      g.globalAlpha = b; g.beginPath(); g.arc(px, py, d, 0, TAU); g.fill();
      if (h[3] > .04) { glow(g, px, py, d * 4, '161,227,246', .42); }
    }
    g.restore();
  }
  function threads(id, C, U, x, y, al, front) { // 天王星那几道细环
    var q = GLOBES[id].th, t; if (!q) { return; } t = Math.atan2(dot(q.b, C[2]), dot(q.a, C[2])); g.save(); g.transform(U * dot(q.a, C[0]), -U * dot(q.a, C[1]), U * dot(q.b, C[0]), -U * dot(q.b, C[1]), x, y); g.rotate(t); g.strokeStyle = 'rgb(163,188,190)';
    q.r.forEach(function (r) { g.globalAlpha = al * r[2]; g.lineWidth = r[1]; g.beginPath(); g.arc(0, 0, r[0], front ? -Math.PI / 2 : Math.PI / 2, front ? Math.PI / 2 : Math.PI * 1.5); g.stroke(); }); g.restore();
    iceGrains(q, C, U, x, y, al, front);
  }
  var SUN = null;
  function farSun(a, x, y, U, al) { // 冥王星背后那颗遥远的太阳，星芒微微闪动
    if (!SUN) { var n = 256, c = SUN = sheet(n * 2, n * 2), v = c.getContext('2d'), k; v.scale(2, 2); v.globalCompositeOperation = 'lighter'; glow(v, 128, 128, 120, '255,170,90', .13); glow(v, 128, 128, 44, '255,196,128', .34); glow(v, 128, 128, 11, '255,238,206', 1); glow(v, 128, 128, 6, '255,255,250', 1);
      for (k = 0; k < 8; k += 1) { var L = k % 2 ? 70 : 126, f = v.createLinearGradient(0, 0, L, 0); f.addColorStop(0, 'rgba(255,226,180,' + (k % 2 ? .22 : .60) + ')'); f.addColorStop(1, 'rgba(255,196,130,0)'); v.save(); v.translate(128, 128); v.rotate(k * Math.PI / 4); v.fillStyle = f; v.beginPath(); v.moveTo(0, -.8); v.lineTo(L, 0); v.lineTo(0, .8); v.fill(); v.restore(); } }
    var px = x + (3.06 + 16 * Math.sin(a * RAD)) * U, py = y - (12.15 - 5 * (1 - Math.cos(a * RAD))) * U, s = U * 13 * (1 + .035 * wob(clock * 1.3) + .02 * wob(clock * 5.1)); g.globalCompositeOperation = 'lighter'; g.globalAlpha = al * (.92 + .08 * wob(clock * 2.3)); g.drawImage(SUN, px - s / 2, py - s / 2, s, s); g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1;
  }
  function shade(q, id, ra) { // 星球的影子落在星环上（在环面的坐标里画）
    var L = unit(GLOBES[id].s[0][0]), n = GLOBES[id].ax, la = dot(L, q.a), lb = dot(L, q.b), e = Math.max(.12, Math.abs(dot(L, n))); if (!ra) { return; }
    g.beginPath(); g.arc(0, 0, ra[1] * 10, 0, 7); g.arc(0, 0, ra[0] * 10, 0, 7, true); g.clip('evenodd'); g.rotate(Math.atan2(-lb, -la)); g.fillStyle = BASE; [1.03, 1, .96].forEach(function (k) { g.beginPath(); g.ellipse(0, 0, 10 * k / e, 10 * k, 0, -Math.PI / 2, Math.PI / 2); g.fill(); });
  }
  function wheel(q, id, C, U, x, y, al, rel, behind) { // 空间站的轮环：真的在转。前后两半分开画，中间的轴从里面穿过去
    var im = got(DIR + id + '-w.webp'), n = q.z.length, h = im && im.height, back = function (v) { return turnAbout([0, 0, 1], rel, v); }; if (!im) { return; }
    q.z.forEach(function (z, i) {
      var a = back(q.a), b = back(q.b), c = back([q.ax[0] * z, q.ax[1] * z, q.ax[2] * z]), k = behind ? -1 : 1, da = dot(a, C[2]), db = dot(b, C[2]), t = Math.atan2(db, da);
      g.save(); g.transform(U * dot(a, C[0]), -U * dot(a, C[1]), U * dot(b, C[0]), -U * dot(b, C[1]), x + U * dot(c, C[0]), y - U * dot(c, C[1])); g.rotate(t); g.beginPath(); g.rect(behind ? -9 : -.01, -9, 9, 18); g.clip(); g.rotate(-t + (i % 2 ? -1 : 1) * clock * .20 * k * k); g.scale(1, -1); g.globalAlpha = al; g.drawImage(im, i * im.width / n, 0, im.width / n, h, -q.r, -q.r, 2 * q.r, 2 * q.r); g.restore();
    });
  }
  function tether(q, C, U, x, y, al, near) { // 海王星基地垂向风暴眼的探测缆：慢慢晃，灯一盏接一盏往下亮
    var n = 40, pt = [], k; for (k = 0; k <= n; k += 1) { var s = k / n, e = 4 * s * (1 - s), sway = s * s * (.34 * Math.sin(clock * .37 - s * 1.6) + .16 * Math.sin(clock * .83 - s * 2.4)), o = near([mix(q[0][0], q[1][0], s) + sway, mix(q[0][1], q[1][1], s), mix(q[0][2], q[1][2], s) - .825 * e + .4 * sway]); pt.push([x + U * dot(o, C[0]), y - U * dot(o, C[1])]); }
    g.save(); g.lineCap = 'round'; g.lineJoin = 'round'; g.beginPath(); pt.forEach(function (p, i) { if (i) { g.lineTo(p[0], p[1]); } else { g.moveTo(p[0], p[1]); } });
    g.globalAlpha = al * .85; g.strokeStyle = '#0b1520'; g.lineWidth = Math.max(1, .10 * U); g.stroke(); g.globalAlpha = al * .5; g.strokeStyle = '#5b7690'; g.lineWidth = Math.max(.5, .035 * U); g.stroke();
    g.globalCompositeOperation = 'lighter'; for (k = 2; k <= n; k += 2) { var run = Math.pow(.5 + .5 * Math.cos(2 * Math.PI * (clock * .45 - k / n * 1.4)), 4); glow(g, pt[k][0], pt[k][1], U * (.13 + .10 * run), '255,164,70', al * (.45 + .55 * run)); }
    g.restore();
  }
  function outpost(id, a, x, y, U, al) { // 空间站、基地：高清小图，按镜头角度取相邻两张
    var j = info && info.data && info.data[id], p = j && j.p; if (!p) { return; } var im = got(DIR + id + '-p.webp'); if (!im) { load(DIR + id + '-p.webp'); if (p.wheel) { load(DIR + id + '-w.webp'); } return; }
    var C = camera(a), rel = (a - (a ? (a < 0 ? -1 : 1) * (Math.min(Math.abs(a), 6) * p.n + Math.max(Math.abs(a) - 6, 0) * .36) : 0)) * RAD, s = turnAbout([0, 0, 1], rel, p.s), X = x + U * dot(s, C[0]), Y = y - U * dot(s, C[1]), k = 0, u = p.u * U; while (k < p.a.length - 2 && p.a[k + 1] < a) { k += 1; }
    var t = clamp((a - p.a[k]) / (p.a[k + 1] - p.a[k]), 0, 1), put = function (i, al2) { g.globalAlpha = al2; g.drawImage(im, (i % p.c) * p.w, Math.floor(i / p.c) * p.h, p.w, p.h, X + (p.x * p.k - p.w / 2) * u, Y + (p.y * p.k - p.h / 2) * u, p.w * u, p.h * u); };
    var near = function (v) { return turnAbout([0, 0, 1], rel, v); }; if (j.pc) { tether(j.pc, C, U, x, y, al, near); } var jets = function (ahead) { if (j.pf) { flames(j.pf.filter(function (f) { return f[1] < p.s[1] === ahead; }), C, U, x, y, 0, al, near, true, 80); } }; jets(false); // 远的两根喷焰在基地后面，近的两根在前面
    if (p.wheel) { wheel(p.wheel, id, C, U, X, Y, al, rel, true); } put(k, al * (t < .999 ? 1 : 0)); if (t > .001) { put(k + 1, al * smooth(.25, .75, t)); } if (p.wheel) { wheel(p.wheel, id, C, U, X, Y, al, rel, false); } jets(true); g.globalAlpha = 1;
    if (id === 'pluto') { g.globalCompositeOperation = 'lighter'; for (var m = 0; m < 22; m += 1) { // 进站的引导灯，一盏接一盏往站口亮过去
      var v = (m % 11 + 1) / 11, f = m < 11 ? 1 : -1, w = f * (.22 + .30 * v), q = turnAbout([0, 0, 1], rel, [p.s[0] - 1.2 - 4.6 * Math.pow(v, 1.15) + w * .2425, p.s[1] - 3 - 9 * v, p.s[2] - .5 - 1.5 * Math.pow(v, 1.4) - w * .9701]), run = Math.pow(.5 + .5 * Math.cos(2 * Math.PI * (clock * .7 + v * 1.6)), 3), d = (.10 + .13 * v) * U; glow(g, x + U * dot(q, C[0]), y - U * dot(q, C[1]), d * (.75 + .5 * run), f > 0 ? '255,190,110' : '150,232,255', al * (.55 + .45 * run)); }
      g.globalCompositeOperation = 'source-over'; }
  }
  function vp0(id) { return (W >= H ? H : W) * 1.3 / GLOBES[id].w; } // 停靠时每单位大约多少像素，用来选大图小图
  function hoop(id, a, x, y, U, al, front) { // 星环、轨道环：俯视的贴图转着画，前后两半分开，中间夹着星球
    var q = GLOBES[id].hoop; if (!q) { return; } var f = dirOf(id) + id + (!SONGS[id] && (thrifty || q.w * vp0(id) * D < 1100) ? '-h-s.webp' : '-h.webp'), im = got(f); if (!im) { load(f); return; }
    var C = camera(a), n = GLOBES[id].ax, da = dot(q.a, C[2]), db = dot(q.b, C[2]), t = Math.atan2(db, da), e = dot(n, C[2]); if (Math.abs(e) < .012) { return; }
    g.save(); g.transform(U * dot(q.a, C[0]), -U * dot(q.a, C[1]), U * dot(q.b, C[0]), -U * dot(q.b, C[1]), x, y); g.rotate(t); g.beginPath(); g.rect(front ? 0 : -q.w, -q.w, q.w, 2 * q.w); g.clip(); g.rotate(-t); g.save(); g.rotate(spinOf(id) * (q.sp || 1) * RAD); g.scale(1, -1); g.globalAlpha = al * (e > 0 ? 1 : .6); g.imageSmoothingQuality = 'medium'; g.drawImage(im, -q.w / 2, -q.w / 2, q.w, q.w); g.restore(); g.globalAlpha = al * .46; shade(q, id, info.data[id].ra); g.restore();
    g.globalAlpha = 1;
  }
  function poster0(id, x, y, s, al) { var im = got(poster(id)) || got(thumb(id)); if (im && al > .003) { g.globalAlpha = al; g.drawImage(im, x - s / 2, y - s / 2, s, s); g.globalAlpha = 1; } }
  var LIT = {}, weak = 0;
  var blunt = { id: '', at: 0 };
  function hopes() { return gpuState >= 0 && !(net.saveData || reduceMQ.matches || tier > 2); } // 显卡能用，或者还没问出来
  function brew(id) { // 歌的星球还在长：低空要等长到每面 1024
    if (!hopes()) { return false; } if (!gpu) { return true; } if (!fit(id)) { return false; } var q = gpu.stars[id]; return !(q && (q.fail || q.N >= 1024 && gpu.ready(id)));
  }
  function dull(id, down) { // 低空要看清地面，每面 512 的贴面不够：1 = 先用低空图顶着，等大份到了在 0.9 秒里换过去
    if (SONGS[id]) { return gpu.stars[id] && gpu.stars[id].fail ? 1 : 0; } var q = gpu.stars[id], ok = q && q.N >= 1024 && gpu.ready(id); if (blunt.id !== id) { if (ok) { return 0; } blunt.id = id; blunt.at = 0; }
    if (!blunt.at) { if (!ok || down < .999) { return 1; } blunt.at = clock; } var k = 1 - smooth(0, .9, clock - blunt.at); if (k <= 0) { blunt.id = ''; } return k;
  }
  function solid(id, x, y, s, al, a, down) { // 画一颗星。(x, y, s)：画幅的中心和边长；a：镜头绕到多少度看它；down：读文章时降到低空的程度 0–1
    var G = fit(id); down = SONGS[id] && !glide ? 0 : down || 0; if (SONGS[id] && down > 0 && brew(id)) { ground(id, al); return; } if (al <= .003 || s < 2 || !down && (x + s < 0 || x - s > W || y + s < 0 || y - s > H)) { return; }
    a = clamp(a || 0, -83, 83); var j = info && info.data, o, k, on = G && G.ready(id);
    if (id === 'ring') {
      if (G && down > 0) { var up = Math.exp(1.5 * down); x += (x - W * .5) * (up - 1) * .55; y -= (H * .72 - y) * (up - 1) * .30; s *= up; al *= 1 - smooth(.25, .85, down); if (al <= .003) { return; } } // 降落时从环旁边穿过去
      if (G) {
        // 滚动中巨环向外淡出。沿用首屏大小，避免逐帧扩大 WebGL 画布。
        var span = homeLens && !trip && !down ? dockPlace('ring').s : s;
        var n = Math.round(clamp(span * D, 48, small ? 1100 : 1792) / 8) * 8, turnR = { a: a, lift: lift(a), spin: spinOf('ring'), t: clock, now: beat }; on = on && G.ringDevelop(n, turnR); k = lit('ring', on ? G : null, s < H * .3, a); if (k >= 0 && k < 1) { poster0(id, x, y, s, al * (1 - k * k)); } if (!on || k <= 0) { return; }
        var cv = G.ring(n, turnR); if (cv) { g.globalAlpha = al * k; g.drawImage(cv, 1, cv.height - n + 1, n - 2, n - 2, x - s / 2 + s / n, y - s / 2 + s / n, s * (n - 2) / n, s * (n - 2) / n); g.globalAlpha = 1; } return;
      }
      o = frameOf('ring', s * D, function (n) { return ringPar(a, n, n); }, spinOf('ring')); k = lit(id, o, s < H * .3, a); if (k >= 0 && k < 1) { poster0(id, x, y, s, al * (1 - k * k)); } if (!o || k <= 0) { return; }
      g.globalAlpha = al * k; g.drawImage(o.bmp, x - s / 2, y - s / 2, s, s); g.globalAlpha = 1; return;
    }
    var dim = G && down > 0 ? dull(id, down) : 0; if (!down && blunt.id === id) { blunt.id = ''; }
    if (dim > 0 && dim < 1) { ground(id, al); al *= 1 - dim; } else if ((!G || dim) && down > 0) { // 没有显卡加速、或者精细贴面还没到：靠近的时候叠化到事先录好的低空画面
      var low = lowReady(id === 'ring' ? 'earth' : id); if (id === 'ring') { var grow = Math.exp(1.2 * down); x += (x - W * .5) * (grow - 1) * .4; y += (y - H * .5) * (grow - 1) * .4; s *= grow; al *= 1 - smooth(.10, .50, down) * low; } else {
        ground(id, al * smooth(.45, .72, down) * low); var tallScreen = W < H * .8, Q = GLOBES[id], e = smooth(0, .66, down), v = s / Q.w, r0 = v * 10, r1 = Math.exp(mix(Math.log(r0), Math.log(H * (tallScreen ? 1.44 : 1.2)), e)), lx = mix(x + Q.x * v, W * .455, e), ly = mix(y + Q.y * v - r0, H * (tallScreen ? .304 : .42), e);
        v = r1 / 10; s = v * Q.w; x = lx - Q.x * v; y = ly + r1 - Q.y * v; al *= 1 - smooth(.50, .85, down) * low;
      }
      if (al <= .003) { return; }
    }
    var q = GLOBES[id], U = s / q.w, X = x + q.x * U, Y = y + q.y * U, R = U * 10, sp = spinOf(id), C = camera(a);
    // 高清图还没接手时对准停靠图的正面，避免等了几秒才把自转角突然归零。
    if (!trip && !ride && !down && !SONGS[id] && got(poster(id)) && (!LIT[id] || !LIT[id].at)) { sp = 0; }
    var P = G && on && j ? pose(id, X, Y, R, a, sp, dim === 1 ? 0 : down) : null;
    // 极慢的显卡没法在靠近的几帧里画完大图。沿用已下载的停靠图，同时按到站的尺寸和角度画第一张底片。
    if (P && !down && trip && trip.to.id === id && !SONGS[id] && got(poster(id))) {
      if (trip.prime === undefined) { trip.prime = (tier > 0 || G.meter.cost > 34) && !(LIT[id] && LIT[id].at && clock - LIT[id].seen < .15); }
      if (trip.prime) {
        var docked = place(id), u0 = docked.s / q.w;
        var stillPose = pose(id, docked.x + q.x * u0, docked.y + q.y * u0, 10 * u0, 0, 0, 0);
        if (stillPose) { G.develop(id, stillPose); }
        LIT[id] = { at: 0, still: clock }; poster0(id, x, y, s, al); return;
      }
    }
    // 首页只移动镜头，球面朝向不变。用完整圆面预备轨道近景，显示时仍按本帧取景。
    var exposure = P;
    if (P && homeLens && id === 'earth' && !down && !trip && !ride) {
      var radius = Math.max(R, homeLens.r) * D, half = Math.ceil(radius * 1.16);
      exposure = Object.assign({}, P, {R: radius, cx: half, cy: half, w: half*2, h: half*2, W: half*2, H: half*2});
    }
    o = G ? exposure && G.develop(id, exposure) ? G : null : j && j[id] && j[id].h ? frameOf(id, R * D, function (r, N) { return globePar(q, a, sp, r, { h: j[id].h, ra: j[id].ra, N: N }); }, sp) : null;
    // 已显示高清静态图时，不让远景的小底片接手近景。等原尺寸底片显示后再叠化。
    if (!G && o && !down && !trip && !ride && !SONGS[id] && got(poster(id)) &&
        !(LIT[id] && LIT[id].at) && o.r < Math.min(680, R * D * .85)) { o = null; }
    if (G && o && !down && !SONGS[id] && got(poster(id)) && LIT[id] && !LIT[id].at &&
        G.sets[id].a.o.R < Math.min(1400, P.R * .85)) { o = null; }
    if (id === 'uranus' && o && (!trip || trip.to.id === id) && !ride && !down && got(poster(id)) && !(LIT[id] && LIT[id].at)) {
      // 只在大图确实正在准备时短暂等待。网络出错或内存不足时仍要能转。
      var low = G ? G.sets[id].a.N < 1024 : !o.big;
      var pending = G ? !G.stars[id].fail && G.stars[id].wait[1024] :
        orbs[id] && !orbs[id].dead;
      if (low && pending) {
        // 飞行中保持一个清晰的朝向。等待上限从到站算起，每次进入独立计时。
        var first = LIT[id] || (LIT[id] = { at: 0, still: clock });
        if (trip) { first.until = 0; }
        else if (!first.until) { first.until = beat + 2; }
        if (trip || beat < first.until) { o = null; }
      }
    }
    k = lit(id, o, s < H * .3 || down > .5, a); if (k >= 0 && k < 1) { if (down > .5) { ground(id, al * (1 - k * k)); } else { poster0(id, x, y, s, al * (1 - k * k)); } } if (!o || k <= 0) { return; }
    // 天线、推进器与冰面用同一帧的自转角，避免后台计算慢时装置滑过地表。
    if (!G && o.spin !== undefined) { sp = o.spin; }
    var A = al * k, b = G ? 0 : o.bmp.width / 2 / o.r * R, F = j[id].f, turn = function (v) { return turnAbout(q.ax, sp * RAD, v); }, A1 = A * (1 - smooth(0, .30, down)); // A1：球以外的东西，降落一开始就淡出，之后由低空镜头自己画
    var extra = function (front) { if (A1 < .004) { return; } if (F) { flames(F, C, U, X, Y, R, A1, turn, front, 0); } if (j[id].d) { dishes(id, j[id].d, C, U, X, Y, R, A1, turn, front); } if (id === 'uranus') { aurora(C, U, X, Y, R, A1, turn, front); threads(id, C, U, X, Y, A1, front); } hoop(id, a, X, Y, U, A1, front); };
    if (id === 'pluto' && A1 > .004) { farSun(a, X, Y, U, A1); } extra(false);
    if (G) { paint(id, P, A, !dim && k === 1); } else { g.globalAlpha = A; stamp(id, o, X, Y, b); g.globalAlpha = 1; }
    extra(true); if (A1 < .004) { return; } outpost(id, a, X, Y, U, A1);
    if (id === 'jupiter' && j.ice && j.ice.h) { // 木星前面那颗装了发动机的冰卫星，也是一颗实时的球
      var m = GLOBES.ice, rel = a - follow(a, 1), c = turnAbout([0, 0, 1], rel * RAD, m.c), sway = rel + 5 * Math.sin(clock * .13), mx = X + U * dot(c, C[0]), my = Y - U * dot(c, C[1]), r1 = m.r * U, tn = function (v) { return turnAbout([0, 0, 1], sway * RAD, v); };
      if (G) { var Pi = pose('ice', mx, my, r1, a, sway, 0); if (!Pi || !G.develop('ice', Pi)) { return; } LIT.ice = LIT.ice || { at: clock }; flames(j.ice.f, C, U, mx, my, r1, A1, tn, false, 50); paint('ice', Pi, A1 * smooth(0, .5, clock - LIT.ice.at)); flames(j.ice.f, C, U, mx, my, r1, A1, tn, true, 50); return; }
      var n1 = frameOf('ice', r1 * D, function (r) { return globePar(m, a, sway, r, { h: j.ice.h, N: 512 }); }); if (!n1) { return; }
      var w = n1.bmp.width / 2 / n1.r * r1; flames(j.ice.f, C, U, mx, my, r1, A, tn, false, 50); g.globalAlpha = A * smooth(0, .5, clock - n1.shown); g.drawImage(n1.bmp, mx - w, my - w, 2 * w, 2 * w); g.globalAlpha = 1; flames(j.ice.f, C, U, mx, my, r1, A, tn, true, 50);
    }
  }
  var films = {};
  function pauseFilms() {
    Object.keys(films).forEach(function (id) { films[id].pause(); });
  }
  document.addEventListener('visibilitychange', function () { if (document.hidden) { pauseFilms(); } });

  // 录像的开头是上一圈和本圈的叠化。首次播放从与低空图最接近的一帧切入，之后维持原本的完整循环。
  var entryFrame = { earth: 19, moon: 16, mars: 16, jupiter: 17, saturn: 19, uranus: 18, neptune: 16, pluto: 16 };
  function film(id) { // 低空飞行的循环录像，只有没有显卡加速时才用
    if (films[id]) { return films[id]; } var v = films[id] = document.createElement('video'); v.muted = v.loop = v.playsInline = true; v.setAttribute('playsinline', ''); v.preload = 'auto'; v.onplaying = function () { if (v.since === undefined) { v.since = clock; } };
    v.addEventListener('loadedmetadata', function () {
      var t = (entryFrame[id] || 0) / 24;
      if (t > 0 && t < v.duration) { try { v.currentTime = t; } catch (e) { /* 不支持定位就从头播 */ } }
    }, { once: true });
    v.onerror = function () { v.bad = true; }; if (v.canPlayType && v.canPlayType('video/webm; codecs="vp9"')) { v.src = DIR + id + '-l.webm'; } else { v.bad = true; } return v;
  }
  var low0 = {};
  function lowName(id) { return SONGS[id] ? '/img/radio/' + id + '-near.webp' : DIR + id + '-l.webp'; }
  function lowReady(id) { // 低空图到了没有：没到是 0，到了以后半秒内升到 1
    var name = lowName(id); if (!got(name)) { load(name).then(function () { dirty = true; }); return 0; } if (tier > 2 || reduceMQ.matches) { return 1; } if (!low0[id]) { low0[id] = { at: clock }; } return smooth(0, .5, clock - low0[id].at);
  }
  // 备用近景是带天空的整幅照片。只缓存当前一张，让上沿渐隐到星空，沉下去时不会露出直边。
  var nearPhoto;
  function soften(im) {
    if (nearPhoto && nearPhoto.src === im) { return nearPhoto.canvas; }
    var c = sheet(im.width, im.height), ctx = c.getContext('2d'), mask = ctx.createLinearGradient(0, 0, 0, c.height * .28);
    ctx.drawImage(im, 0, 0); mask.addColorStop(0, 'transparent'); mask.addColorStop(1, '#000');
    ctx.globalCompositeOperation = 'destination-in'; ctx.fillStyle = mask; ctx.fillRect(0, 0, c.width, c.height);
    nearPhoto = { src: im, canvas: c }; return c;
  }
  function ground(id, al) { // 低空镜头：直接打开文章时先显示静态图，显卡那边准备好、或者录像能放了再换上
    if (al <= .003) { return; } var name = lowName(id), im = got(name), v = gpuState < 0 && tier < 3 && !SONGS[id] && !thrifty && !reduceMQ.matches ? film(id) : null, put = function (m, w, h, a) { var up = W < H * .8 ? 1.2 : 1, k = Math.max(H * up / h, W / w); g.globalAlpha = a; if (SONGS[id]) { k = Math.max((H + 1) / h, (W + 1) / w); g.drawImage(soften(m), W >= H * .8 ? W - w * k : (W - w * k) * .3, H * sink, w * k, h * k); g.globalAlpha = 1; return; } g.drawImage(m, (W - w * k) / 2, up > 1 ? H - h * k : (H - h * k) / 2, w * k, h * k); g.globalAlpha = 1; };
    if (!im) { load(name).then(function () { dirty = true; }); } if (v && !v.bad && v.paused && !document.hidden) { var pr = v.play(); if (pr) { pr.catch(function () { }); } }
    var k = v && !v.bad && v.readyState >= 2 && v.since !== undefined ? smooth(0, .8, clock - v.since) : 0; if (im && k < 1) { put(im, im.width, im.height, al); } if (k > 0) { put(v, v.videoWidth, v.videoHeight, al * k); }
  }
  var SWING = .56, NEAR = { earth: 1.10, ring: .96 }; // SWING：靠近和离开时镜头绕着星球多走的弧度；NEAR：停靠时离镜头多远
  /*
   * 航行时内容一直在前面，所以飞船走右侧空处，落点随目标页标题区的高度（head，单位 vh）调整。
   * 返回 [地平线 y, 跃迁时飞船 x, y, 大小, 到站前飞船 x, y]。到站前船要让到星球轮廓外面，从旁边掠过，不能对着星球冲。
   */
  function laneOf(star) {
    var k = Math.min(1.25, W / 1440);
    if (star.song) { return W < H ? [H * .25, W * .56, H * .40, .20 * H / 844, W * .10, H * .34] : [H * .46, W * .40, H * .70, .31 * k, W * .10, H * .60]; } // 歌的星球在左边，从它下面绕上来
    if (W < H) { k = Math.min(1.25, H / 844); return [H * .25, W * .58, H * .335, .21 * k].concat(star.id === 'earth' ? [W * .40, H * .385] : [W * .72, H * .135]); }
    if (star.id === 'saturn') { return [H * .37, W * .72, H * .33, .33 * k, W * .875, H * .165]; } // 星环占了右上角，从外侧绕下来
    if (star.id === 'uranus') { return [H * .42, W * .70, H * .42, .35 * k, W * .775, H * .185]; } // 标题在中间，从上面过，不从星球正面穿过去
    return star.head < 100 ? [H * .37, W * .72, H * .33, .33 * k, W * .775, H * .195] : [H * .46, W * .70, H * .655, .41 * k, W * .60, H * .735];
  }
  // 停靠时的星球。down：读文章时镜头降到低空的程度
  function starScene(star, down) {
    var sway = Math.sin(clock * .21) * 2.2, bob = Math.cos(clock * .17) * 1.6;
    partsOf(star.id).forEach(function (id) {
      var p = place(id), k = id === 'earth' ? .5 : id === 'uranus' && !gpu ? 0 : 1; solid(id, p.x + sway * k, p.y + bob * k, p.s, earthAlpha(id), 0, down);
    });
  }

  // ---------------------------------------------------------------- 航行镜头：按真实的三维位置算
  /*
   * 镜头一直陪在飞船旁边。右 = x，朝屏幕里 = z，停靠时星球在正前方距离 1 处，镜头不偏转，画面和待机时完全重合。
   *   离开：飞船斜着驶离星球（离镜头这边更近），镜头回望，星球在船后越来越小；
   *   到达：镜头转向前方，下一颗星从前方远处出现、变大，飞船从它旁边切过去，停在一侧。
   * dir = 1 向右飞（出航），-1 向左飞（返航），整套镜头左右对称。
   */
  var FAR = 16, fov = 1; // fov：跃迁时镜头拉广一点，两头都是 1
  function lens() { return .62 * Math.max(W, H * .62) * fov; }
  function leave(s) { return FAR * (Math.exp(4.5 * Math.pow(s, 1.45)) - 1) / (Math.exp(4.5) - 1); }     // 驶离多远：越飞越快
  function reach(v) { return FAR * (Math.exp(5 * Math.pow(1 - v, 2.35)) - 1) / (Math.exp(5) - 1); }      // 还剩多远：越来越慢。指数大于 2，停下那一刻减速也刚好收完，看不出“刹”的一下
  function course(u) { // [航向（正 = 朝屏幕里）, 镜头偏转]，都按向右飞算，单位度
    return [-30 + 54 * ease(.28, .66, u), -28 * ease(0, .34, u) * (1 - ease(.30, .64, u)) + 20 * ease(.38, .66, u) * (1 - ease(.62, 1, u))];
  }
  function eye(px, py, own, dx, dz, yaw, cy) { // 停靠时在 (px, py)、离镜头 own 的东西，挪了 (dx, dz) 之后出现在哪、多大
    var F = lens(), X = (px - W / 2) / F * own + dx, Z = own + dz, c = Math.cos(yaw), n = Math.sin(yaw), z = X * n + Z * c;
    return z < .1 ? null : [W / 2 + F * (X * c - Z * n) / z, cy + (py - cy) * own / z, own / z, Math.atan2(X, Z) - Math.atan2((px - W / 2) / F * own, own)]; // 最后一项：视线比停靠时偏了多少
  }
  function planet(star, dist, dir, sign, yaw, cy, al, down, off) { // sign：-1 留在身后，1 在前方；down：读文章时降到低空的程度，起飞后很快升回来；off：起飞前已经偏了多少（从航程页出发时）
    var tilt = (sign < 0 ? 30 : 24) * RAD;
    orbit(star, (off ? off[0] : 0) + sign * dir * dist * Math.cos(tilt), (off ? off[1] : 0) + dist * Math.sin(tilt), yaw, cy, al, down);
  }
  function orbit(star, dx, dz, yaw, cy, al, down) { // 星球比停靠时挪了 (dx, dz)
    if (al <= .003) { return; }
    var sway = Math.sin(clock * .21) * 2.2, lift2 = Math.cos(clock * .17) * 1.6;
    partsOf(star.id).forEach(function (id) { // 环比地球离镜头近一点，飞的时候有前后错开
      var p = place(id), q = eye(p.x, p.y, NEAR[id] || 1, dx, dz, yaw, cy), k = id === 'earth' ? .5 : 1, m = Math.hypot(dx, dz); // 和待机时同样的轻微晃动，起飞和到站都接得上
      if (q) { solid(id, q[0] + sway * k, q[1] + lift2 * k, p.s * q[2], al * earthAlpha(id), -(q[3] + (dx < 0 ? -1 : 1) * SWING * (1 - Math.exp(-1.5 * m))) / RAD, down); }
    });
  }
  // ---------------------------------------------------------------- 飞船：显卡可用时每帧现画真的模型；远处的小船和没有显卡时，用绕一圈 60 个朝向的预渲染图
  // 朝向 face（度）：0 船头向右，正数 = 船头朝屏幕里，-90 = 船头正对镜头，-180 = 船头向左
  var SHIP = null, FACE = [14.24, -163.73], face = FACE[0]; // SHIP 由 ship.json 填充。停靠时正好对上图集里的一格，不用两格叠着画；朝右时船头略朝里、朝左时略朝外，侧面都接得到右边来的太阳光
  var SHEET = DIR + (small ? 'ship-s.webp' : 'ship.webp');
  function loadShip() {
    if (SHIP || !window.fetch) { return Promise.resolve(); }
    var meta = window.fetch(DIR + 'ship.json').then(function (r) { return r.json(); });
    var data = window.createImageBitmap && window.fetch(SHEET, { priority: 'low' }).then(function (r) { return r.blob(); });
    return Promise.all([meta, data]).then(function (pair) {
      var j = pair[0], blob = pair[1];
      function fallback() {
        var image = blob ? window.createImageBitmap(blob).catch(function () { return load(SHEET); }) : load(SHEET);
        return image.then(function (im) { return im && slice(j, im); });
      }
      if (!blob || !window.Worker) { return fallback(); }
      return new Promise(function (resolve, reject) {
        var worker = new Worker('/js/ship-frames.js');
        var timer = setTimeout(function () { finish(null); }, 8000);
        function finish(data) {
          if (!worker) { return; }
          clearTimeout(timer); worker.terminate(); worker = null;
          if (!data || !data.cells || data.cells.length !== j.at.length) { reject(); return; }
          j.w = data.w; j.h = data.h; j.cells = data.cells; SHIP = j; dirty = true; resolve();
        }
        worker.onmessage = function (e) { finish(e.data); };
        worker.onerror = worker.onmessageerror = function (e) { e.preventDefault(); finish(null); };
        worker.postMessage({ blob: blob, n: j.at.length, cols: j.cols });
      }).catch(fallback);
    }).catch(function () { /* 船体素材不可用时仍能切换栏目 */ });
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
  /*
   * 尾焰：一张软边的小图，按喷口方向拉长叠上去。白芯、青蓝外焰，芯里有一点明暗相间的激波。
   */
  var PLUME = null;
  function plume() {
    if (PLUME) { return PLUME; }
    var w = 192, h = 64, c = sheet(w, h), x = c.getContext('2d'), d = x.createImageData(w, h), p = d.data;
    for (var j = 0; j < h; j += 1) {
      for (var k = 0; k < w; k += 1) {
        var u = (k + .5) / w, v = Math.abs((j + .5) / h * 2 - 1), on = smooth(0, .035, u), wide = (.22 + .16 * smooth(0, .22, u)) * (1 - .62 * u);
        var out = on * Math.exp(-v * v / (wide * wide)) * Math.pow(1 - u, 1.7) * smooth(1, .8, v), core = on * Math.exp(-v * v / (wide * wide * .16)) * Math.pow(1 - u, 4) * (1 + .30 * Math.cos(u * 46) * Math.exp(-u * 5));
        var a = clamp(out * .85 + core, 0, 1), n = (j * w + k) * 4, m = a > .002 ? 1 / a : 0; // 乘到透明度里，边缘才是干净的淡出
        p[n] = clamp((out * .16 + core * .86) * m, 0, 1) * 255; p[n + 1] = clamp((out * .46 + core * .96) * m, 0, 1) * 255; p[n + 2] = clamp((out + core) * m, 0, 1) * 255; p[n + 3] = a * 255;
      }
    }
    x.putImageData(d, 0, 0); PLUME = c; return c;
  }
  function ship(dirn, x, y, s, thrust, al, roll, bank) { // bank：绕船身的滚转（度），只有真模型用得上
    if (!SHIP || al <= .01) { return; }
    var sq = 1; dirn = ((dirn + 240) % 360 + 360) % 360 - 240; var dir0 = dirn; if (dirn > 60) { sq = mix(1, .45, smooth(0, 1, 1 - Math.abs(dirn - 90) / 30)); dirn = dirn < 90 ? 60 : -240; } // 图集里没有正对着船尾的那 60 度（绕圈时才会经过）：把两头的图横向收窄来接
    var n = SHIP.at.length, f = clamp((90 - dirn - SHIP.from) / (SHIP.to - SHIP.from), 0, 1) * (n - 1), j = Math.floor(f), t = f - j;
    var w = 1440 * s, h = w * SHIP.h / SHIP.w, back = Math.sin(dirn * RAD);
    if (x + w < 0 || x - w > W) { return; }
    if (t < .04 || t > .96) { j = Math.round(f); t = 0; }
    var A = SHIP.at[j], B = SHIP.at[Math.min(n - 1, j + 1)], pw = Math.min(1500, Math.ceil(w * D)), ph = Math.ceil(pw * h / w), real = gpu && w > 60 && gpu.ready('ship') ? gpu.ship(pw, ph, { az: 90 - dir0, el: 9, bank: bank || 0, th: thrust, t: clock }) : null, seen3 = 0;
    if (real) { sq = 1; back = Math.sin(dir0 * RAD); SHIP.since = SHIP.since || clock; seen3 = smooth(0, .5, clock - SHIP.since); if (seen3 > .5) { A = B = real.noz.map(function (q, k) { return [q[0], q[1], real.aft[k][0], real.aft[k][1]]; }); } }
    g.save(); g.translate(x, y); if (roll) { g.rotate(roll); } if (sq < 1) { g.scale(sq, 1); } g.globalAlpha = al; g.globalCompositeOperation = 'lighter';
    var each = function (fn) { // 每个喷口：[喷口 x, y, 尾焰方向上的一点 x, y, 半径, 闪动, 是不是中间的主喷口]。五个喷口各闪各的
      SHIP.r.forEach(function (rr, k) {
        var a = A[k], b = B[k], q = [0, 1, 2, 3].map(function (i) { return (mix(a[i], b[i], t) - .5) * (i % 2 ? h : w); }); fn(q[0], q[1], q[2], q[3], rr * w, .92 + .10 * wob(clock * 21 + k * 7.3) + .05 * wob(clock * 5.3 + k * 3.1), k === 4);
      });
    };
    if (w > 60) {
      each(function (px, py, ex, ey, r, fl, main) {
        glow(g, px, py, r * (4 + 5 * thrust) * fl, '70,150,255', .05 + .20 * thrust); // 垫在船体下面的光：船头朝着镜头时，也看得到发动机亮着
        var L = Math.hypot(ex - px, ey - py), len = L * (.34 + thrust * (main ? 2.05 : 1.45)) * fl; if (L < w * .012) { return; }
        g.save(); g.translate(px, py); g.rotate(Math.atan2(ey - py, ex - px));
        g.globalAlpha = al * Math.min(1, .10 + .34 * thrust); g.drawImage(plume(), -len * .03, -r * 7, len * 1.35, r * 14); // 外面一层淡雾
        g.globalAlpha = al * Math.min(1, .26 + .84 * thrust); g.drawImage(plume(), -len * .03, -r * 3.1, len, r * 6.2);
        g.restore();
      });
    }
    var tail = mix(A[4][0], B[4][0], t) - .5, cell = function (i, a) { // 先把两格横向拉到一样长（船头船尾对齐）再叠化：转身不会一格一格跳，也没有重影
      var q = SHIP.at[i][4][0] - .5, m = w * mix(1, q * tail > 0 ? clamp(tail / q, .84, 1.2) : 1, smooth(.04, .12, Math.abs(q))); g.globalAlpha = al * a; g.drawImage(SHIP.cells[i], -m / 2, -h / 2, m, h);
    };
    g.globalCompositeOperation = 'source-over'; if (seen3 < 1) { cell(j, 1); if (t) { cell(j + 1, smooth(.3, .7, t)); } } if (real) { g.globalAlpha = al * seen3; g.drawImage(real.cv, 1, real.cv.height - ph + 1, pw - 2, ph - 2, -w / 2 + w / pw, -h / 2 + h / ph, w * (pw - 2) / pw, h * (ph - 2) / ph); }
    g.globalCompositeOperation = 'lighter'; g.globalAlpha = al;
    var seen = smooth(.02, .45, back); // 从后面才看得到喷口里的光
    if (w <= 60) { glow(g, (A[4][0] - .5) * w, (A[4][1] - .5) * h, w * .30, '95,185,255', .55 + .12 * wob(clock * 3 + x)); glow(g, (A[4][0] - .5) * w, (A[4][1] - .5) * h, w * .09, '225,245,255', .9); } // 远处的小船只剩一点推进器的光
    else if (seen > .01) { g.globalAlpha = al * seen; each(function (px, py, ex, ey, r, fl) { glow(g, px, py, r * (1.5 + thrust * 2.6) * fl, '90,175,255', .22 + .28 * thrust); glow(g, px, py, r * (.7 + thrust * .5), '215,240,255', .35 + .4 * thrust); }); }
    g.restore();
  }
  function fleet(star, al) { // 远处的小船：一直慢慢往前开，开出一段就淡出，再从后面淡入
    if (al <= .01 || small || !FLEET[homeOf(star)]) { return; }
    FLEET[homeOf(star)].forEach(function (q, k) {
      var p = (clock / (30 + 7 * k) + .5 + k * .37) % 1, far = W * .05 * (p - .5);
      ship(k % 2 ? 20 : 8, q[0] * W + far, q[1] * H - far * .10 + 2 * wob(clock * .3 + k * 5), q[2] * W / 1440, .25, al * .85 * smooth(0, .16, p) * smooth(1, .84, p));
    });
  }
  /*
   * 船不压字，也不躲进顶栏后面：
   *   首页停在标题下面，标题折成两行、小字被挤低时，船跟着往下让；
   *   竖屏的其他栏目停在标题右上方；标题折行把那行小字顶上来，或者屏幕矮、快碰到顶栏时，船缩小一点让到右上角（tuck 从 0 到 1）；
   *   横屏很矮时（手机横着拿），船往下让开顶栏，同时缩小、靠右，离星球远一点。
   */
  var below = 0, bar = 67, tuck = 0, tuckTo = 0; // below：首页文字的下边缘（像素），0 = 不用避；bar：顶栏的高度
  function topOf(e) { var y = 0; while (e) { y += e.offsetTop; e = e.offsetParent; } return y; }
  function textEdge() {
    var head = document.querySelector('#banner .page-header'), log = head && head.querySelector('.voyage-log'), e = W < H ? head : log, nav = document.getElementById('navbar'), y = log ? topOf(e) + e.offsetHeight : 0; // 竖屏时左下那行小字也在船的位置上
    var h = nav && nav.offsetHeight ? Math.min(nav.offsetHeight, 90) : bar, r = 1440 * .125 * W / 620 * .17, k = head && !log && W < H && (topOf(head) < H * .125 + r + 2 || H * .125 - r < h + 2) ? 1 : 0; // 手机上菜单展开时顶栏会变得很高，不算
    if (y !== below || h !== bar || k !== tuckTo) { below = y; bar = h; tuckTo = k; dirty = true; } if (!craft) { tuck = tuckTo; }
  }
  function watchHead() { // 标题是逐字打出来的，折行以后要再量一次
    var head = document.querySelector('#banner .page-header'); if (head && window.ResizeObserver) { new window.ResizeObserver(textEdge).observe(head); } else { textEdge(); }
  }
  function parkOf(star) { // 108：居中那行小字的一半宽，再加一点空隙
    if (star.song) { return lapAt(star, 0); }
    var p = PARK[homeOf(star)], u = W >= H ? W / 1440 : W / 620, w, y, k;
    if (star.id === 'earth') { w = (W >= H ? p[2] : .14) * u; y = Math.max(H * (W >= H ? p[1] : .405), Math.min(below ? below + 1440 * w * .17 + 12 : 0, H * .84)); return [W * (W >= H ? p[0] : .20), y, w]; }
    if (W >= H) { w = p[2] * u; y = p[1] * H; k = clamp((bar + 1440 * w * .17 + 6 - y) / 20, 0, 1); w *= 1 - .25 * k; return [mix(p[0] * W, W - 720 * w - 8, k), Math.max(y, bar + 1440 * w * .17 + 6), w]; }
    w = mix(.125 * u, Math.min(.09 * u, (W / 2 - 108) / 1440), tuck); return [mix(W * .81, W - 720 * w - 6, tuck), mix(H * .125, bar + 1440 * w * .17 + 4, tuck), w];
  }

  // ---------------------------------------------------------------- 跃迁星线：一盒子真实位置的星，被镜头甩在身后
  var runX = 0, runZ = 0;
  function wrap(v, lo, size) { return ((v - lo) % size + size) % size + lo; }
  function warp(k, yaw, tx, tz, cy, part) { // tx, tz：飞行方向；part：只画其中一部分
    if (k <= .01) { return; }
    var F = lens(), c = Math.cos(yaw), n = Math.sin(yaw), len = .10 + 1.5 * k, N = [900, 520, 320, 240][tier] * (part || 1), tone = ['255,150,70', '119,225,235', '205,235,255'], bag = {}; // 每条星线是一个细长的尖角：尾巴收成一点。颜色、亮度相近的合成一笔画完
    for (var j = 0; j < N; j += 1) {
      var q = field[j], X = wrap(q[0] - runX, -6, 12), Z = wrap(q[2] - runZ, 0, 5.4), z = X * n + Z * c; if (z < .16) { continue; }
      var X2 = X + tx * len * .5, Z2 = Z + tz * len * .5, z2 = X2 * n + Z2 * c; if (z2 < .12) { continue; }
      var x = W / 2 + F * (X * c - Z * n) / z, y = cy + F * q[1] / z, x2 = W / 2 + F * (X2 * c - Z2 * n) / z2, y2 = cy + F * q[1] / z2;
      if (Math.max(x, x2) < 0 || Math.min(x, x2) > W || Math.max(y, y2) < 0 || Math.min(y, y2) > H) { continue; }
      var a = k * 1.15 * smooth(.16, .5, z) * smooth(7, 2.4, z) * smooth(6, 4.6, Math.abs(X)); if (a < .02) { continue; }
      var w = clamp(1.9 / z, .8, 3.2) * (.6 + .5 * q[3]) * .5, L = Math.hypot(x2 - x, y2 - y) || 1, ox = -(y2 - y) / L * w, oy = (x2 - x) / L * w, id = (q[3] < .22 ? 0 : q[3] < .6 ? 1 : 2) + ':' + Math.ceil(Math.min(1, a) * 8), P = bag[id] || (bag[id] = new Path2D());
      P.moveTo(x, y); P.lineTo(x2 + ox, y2 + oy); P.lineTo(x2 - ox, y2 - oy); P.closePath();
    }
    g.save(); g.globalCompositeOperation = 'lighter'; Object.keys(bag).forEach(function (id) { var v = id.split(':'); g.fillStyle = 'rgba(' + tone[v[0]] + ',' + (v[1] - .5) / 8 + ')'; g.fill(bag[id]); }); g.restore();
  }

  // ---------------------------------------------------------------- 状态与主循环
  var here = 0, land = 0, landTo = 0; // land：读文章时镜头推近的程度
  var calm = 1; // 远处小船的显隐：到站后慢慢出现
  var trip = null, want = null, reading = 0, dip = 0, dipTo = 0, last = 0, frames = 0, spent = 0; // want：排队的下一站；dip：不飞行时换星球用的暗场
  var ride = null, heading = null, coming = false, away = false; // 航程页用，见下面“航程页”一节

  function clear(star, al, move, yaw, behindScene) { // 画一片星空。move：往前飞了多远（近处的层挪得多），yaw：镜头转头
    if (al < .003) { return; }
    var b = backdrop(star), k = b.done ? tier > 2 || reduceMQ.matches ? 1 : smooth(0, .9, clock - b.since) : 0, m = side(), turn = -lens() / fov * Math.tan(yaw || 0), sx = W * .010 * Math.sin(clock * .023), sy = H * .010 * Math.cos(clock * .019), h = H * PAD;
    var at = function (z) { return clamp(turn + sx * z * 2 + (move || 0) * W * .13 * z, -m, m); };
    // 日报先画星球，再按相反的图层顺序把原有星空铺到透明处。
    function base() { g.globalAlpha = al; g.fillStyle = BASE; g.fillRect(0, 0, W, H); }
    var snap = function (v) { return !gpu ? Math.round(v * D) / D : v; }, whole = function (v) { return gpu ? v : Math.round(v * D) / D; };
    function distant() { g.globalAlpha = al * k; g.drawImage(b.far, snap(at(.15) - m), snap(sy * .4 - h), b.far.width / b.D, b.far.height / b.D); }
    function points() {
      b.live.forEach(function (q) { var x = q[0] - m + at(q[2] * .8), y = q[1] - h + sy * q[2], r = q[3]; if (x > -9 && x < W + 9) { g.globalAlpha = al * k * q[4]; g.drawImage(DOTS[q[5]], x - r / 2, y - r / 2, r, r); } });
    }
    function closeStars() {
      if (tier < 2) { g.globalAlpha = al * k; if (b.near.width === b.far.width) { g.drawImage(b.near, whole(at(1) - m), whole(sy - h), b.near.width / b.D, b.near.height / b.D); } else { g.drawImage(b.near, at(1) - m, sy - h, W + 2 * m, H + 2 * h); } }
    }
    if (behindScene) {
      if (k > 0) { closeStars(); points(); distant(); }
      if (k < 1) { base(); }
    } else {
      if (k < 1) { base(); }
      if (k > 0) { distant(); points(); closeStars(); }
    }
    g.globalAlpha = 1;
  }
  function dive() { return ease(0, 1, land); } // 降落的进度，两头慢中间快
  function idle(edge, paper) {
    var star = SKY[here];
    // 不透明的低空图已经铺满画布，省去被完全挡住的星空、巨环和球面。
    if (!gpu && !star.song && !star.era && STARS[here] && land === 1 && got(lowName(star.id)) && lowReady(star.id) === 1) {
      ground(star.id, 1); return;
    }
    if (!paper) { clear(star, 1); }
    if (glide && star.song) {
      // 高屏的地平线也留在头版里，表格的位置由前面的文章决定。
      var end = edge + window.pageYOffset;
      var shift = W > 1180 ? Math.max(0, .405 * Math.max(H, W / 2) - Math.max(300, end * .56)) : 0;
      g.save();
      if (shift > 0 && edge + 24 < H) { g.translate(0, -Math.min(H - edge - 24, shift) * dive()); }
      paperStar(star);
      g.restore();
      return;
    }
    if (star.song && !glide) { var al = calm * calm; rail(star, al, false); if (behind()) { pilot(); } starScene(star, 0); rail(star, al, true); return; }
    starScene(star, dive()); fleet(star, calm * (1 - land));
  }

  function paperStar(star) {
    // 星环有可能高过地平线。按整层淡出，避免环或还在加载的远景压在下半版上。
    var opacity = 1 - smooth(.28, .98, ebb());
    if (opacity <= .003) { return; }
    if (glide.frame) { showPaperFrame(opacity); return; }
    var lastPlate = LIT[star.id];
    if (land === 1 && (!fit(star.id) || brew(star.id) || gpu.stars[star.id] && gpu.stars[star.id].fail ||
        performance.now() < scrollUntil && (!lastPlate || !lastPlate.at))) {
      ground(star.id, opacity); return;
    }
    var p = place(star.id), startDraw = performance.now();
    solid(star.id, p.x, p.y, p.s, opacity, 0, dive());
    // 连续三帧仅绘制近景就超出 60ms，这一期改为轻推镜头。滚动、切换和解码不参与判断。
    if (glide && !glide.frame && lowFrame && startDraw > scrollUntil && !window.AwayVoyage.pinned) {
      glide.slow = performance.now() - startDraw > 60 ? (glide.slow || 0) + 1 : 0;
    }
  }

  // ---------------------------------------------------------------- 电台：飞船绕星球一圈 = 这首歌放完
  /*
   * 轨道是斜着看过去的一个圆：角度 180 度在最左边，数字变小是从星球前面往右、再从背后绕回来。lap.f = 放到几分之几，由 js/radio.js 告诉这里。
   */
  var lap = { f: 0 }, ORBIT = [.537, .163, -16 * RAD];
  function onOrbit(star, a) { var p = place(star.id), x = p.s * ORBIT[0] * Math.cos(a), y = p.s * ORBIT[1] * Math.sin(a), c = Math.cos(ORBIT[2]), n = Math.sin(ORBIT[2]); return [p.x + x * c - y * n, p.y + x * n + y * c]; }
  function lapAt(star, f) { var a = Math.PI * (1 - 2 * f), q = onOrbit(star, a); return [q[0], q[1], (W >= H ? .080 * Math.min(1.25, W / 1440) : .160 * W / 1440) * (1 + .22 * Math.sin(a)), 90 - a / RAD]; } // 最后一项：船头的朝向
  function behind() { return !trip && SKY[here].song && lap.f > .5 && lap.f < .998; } // 飞到星球背后了，要先画船再画星球
  function rail(star, al, front) { // 轨道的一半，走过的部分是橙色
    if (al < .01) { return; }
    var line = function (a, b) { g.beginPath(); for (var k = 0; k <= 60; k += 1) { var q = onOrbit(star, a + (b - a) * k / 60); if (k) { g.lineTo(q[0], q[1]); } else { g.moveTo(q[0], q[1]); } } g.stroke(); }, P = Math.PI, d = P * (1 - 2 * lap.f);
    g.save(); g.lineCap = 'round'; g.strokeStyle = '#77f5e2'; g.lineWidth = 1.3; g.globalAlpha = al * (front ? .40 : .30); line(front ? 0 : -P, front ? P : 0);
    if (front ? lap.f > .001 : d < 0) { g.strokeStyle = '#ff9f55'; g.lineWidth = 2.6; g.globalAlpha = al * (front ? 1 : .72); if (front) { line(P, Math.max(0, d)); } else { line(0, d); } } g.restore();
  }

  // ---------------------------------------------------------------- 驾驶：飞船有惯性
  /*
   * 停靠、飞行、航程页各自只说“现在该在哪”（spot），船带着惯性追过去（helm）：位置和速度一直连着，
   * 所以起飞、改道、连点赶路、到站都不会跳，也不会急停。
   * 船身的倾斜不另外编排，由它自己的动作算出来：侧面看，往上爬就抬头；从后面看，转弯就压坡度。
   */
  var craft = null, goalWas = null, facing = 0; // craft：船现在的 x、y、大小 s、朝向 f、倾斜 r、推力 th，和各自的速度；facing：停靠时朝右（0）还是朝左（1）
  function spot() { // [x, y, 大小, 朝向, 额外的倾斜, 推力]
    if (trip) { return plot(trip, trip.u); }
    if (ride) { return rideSpot(); }
    var star = SKY[here], p = parkOf(star), m = Math.max(W, H) * calm; // 停着也在飘，不是钉在那里
    if (star.id === 'earth' && homeLens) {
      var v = homeLens;
      p = [mix(p[0], v.x - v.r * (W < H ? .22 : 1.07), v.k), mix(p[1], v.y + v.r * (W < H ? 1.10 : .99), v.k), mix(p[2], Math.min(.084, v.r / 3800), v.k)];
    }
    if (star.song) { p = lapAt(star, lap.f); return [p[0] + m * .0014 * wob(clock * .47), p[1] + m * .0018 * wob(clock * .61 + 9), p[2], p[3], ORBIT[2] * smooth(0, .06, lap.f) * smooth(1, .94, lap.f), lap.f > 0 && lap.f < 1 ? .55 : .16]; }
    return [p[0] + m * .0032 * wob(clock * .47), p[1] + m * .0036 * wob(clock * .61 + 9), p[2], FACE[facing], .016 * calm * wob(clock * .41 + 5), .13 + .03 * wob(clock * 1.3)];
  }
  function helm(dt, snap) {
    var q = spot(), key = trip || ride || idle, c = craft, was = goalWas; goalWas = { key: key, q: q };
    if (!c || snap) { craft = { x: q[0], y: q[1], s: q[2], f: q[3], r: q[4], th: q[5], vx: 0, vy: 0, vs: 0, vf: 0, vr: 0 }; face = q[3]; return; }
    if (dt <= 0) { return; }
    if (!trip && SKY[here].song) { while (q[3] - c.f > 180) { c.f += 360; } while (c.f - q[3] > 180) { c.f -= 360; } } // 绕完一圈回到起点，朝向差了整整 360 度，不用真的转回去
    var same = was && was.key === key && Math.abs(q[3] - was.q[3]) < 180, n = Math.ceil(dt / .008), h = dt / n, turn = trip ? 10 : ride ? 4.2 : 7, unit = Math.max(W, H * .62);
    for (var j = 1; j <= n; j += 1) { // 拆成小步算，掉帧时也稳
      ['x', 'y', 's', 'f'].forEach(function (k, i) {
        var to = same ? mix(was.q[i], q[i], j / n) : q[i], vt = !same ? c['v' + k] : i === 3 && ride && !trip ? 0 : (q[i] - was.q[i]) / dt, o = i === 3 ? turn : 11; // 目标在动时跟着它的速度走，不会一直落在后面；航程页的朝向例外，连着飞过几颗星时船头不要来回甩
        c['v' + k] += (o * o * (to - c[k]) + 2 * o * (vt - c['v' + k])) * h; c[k] += c['v' + k] * h;
      });
      var lean = q[4] + clamp(.42 * Math.cos(c.f * RAD) * c.vy / unit - .0014 * Math.sin(c.f * RAD) * c.vf, -.20, .20);
      c.vr += (30 * (lean - c.r) - 8 * c.vr) * h; c.r += c.vr * h; // 稍微欠一点阻尼：停下来会轻轻回正
    }
    c.th += (q[5] - c.th) * (1 - Math.exp(-dt * 11)); face = c.f;
  }
  function restless() { return craft && (Math.hypot(craft.vx, craft.vy) > 14 || Math.abs(craft.vf) > 3 || Math.abs(craft.vr) > .06); } // 到站后还在慢慢稳住：这时也要满帧
  /*
   * 一次航行，u 从 0 到 1：
   *   0   – .46  驶离：飞船点火转向，当前星球在船后越来越小
   *   .14 – .86  跃迁：星线拉长、视野变广；镜头从回望转到前望；隔着几颗星时，中间的星球从旁边掠过
   *   .46 – 1    到达：目标星球从远处迎面变大，飞船减速、转回侧面，停在它旁边
   * 各个动作的起止时间有意错开、互相搭着：高度先动，位置后动，船身最后稳住。
   */
  function boost(u) { return ease(.14, .42, u) * (1 - ease(.54, .86, u)); }
  function plot(t, u) { // 飞船的航线：一条连续的曲线，先往上拉，再往前走
    var d = t.dir, L = t.lane, a = t.pa, b = t.berth ? berth() : parkOf(t.to), c = course(u), k = boost(u), q = ease(0, .05, u) * (1 - ease(.04, .14, u)); // q：点火那一下船身先往后坐
    var e = d > 0 ? smooth(.62, .88, a[0] / W) : 0; // 本来就停在右边、又要往右飞：航道再靠右靠上一点，免得船头朝右、船却往左退
    var x = track([0, .40 + .06 * e, .68, 1], [a[0], L[1] + W * .085 * e, Math.max(L[4], L[1] + W * .085 * e), b[0]], u), y = track([0, .21 + .12 * e, .62, 1], [a[1], L[2] - H * .06 * e, L[5], b[1]], u), s = track([0, .36, .64, 1], [a[2], L[3] * 1.10, L[3] * .82, b[2]], u);
    var f = mix(c[0] + c[1], d > 0 ? FACE[0] : -180 - FACE[1], ease(.58, .97, u)); f = mix(t.face, d > 0 ? f : -180 - f, ease(0, .42, u));
    return [x - d * W * .006 * q + W * .007 * k * wob(clock * 1.7), y + H * .008 * q + H * .012 * k * wob(clock * 1.4 + 7), s, f, .012 * k * wob(clock * 2.3 + 2), mix(.13, 1, ease(0, .15, u)) * (1 - .28 * ease(.32, .50, u)) * (1 - .82 * ease(.58, .90, u))];
  }
  function fly(t) {
    var u = t.u, d = t.dir, A = t.from, B = t.to, cy = t.lane[0], yaw = d * course(u)[1] * RAD, a = course(u)[0] * RAD, k = boost(u), s = clamp(u / .46, 0, 1), v = clamp((u - .46) / .54, 0, 1);
    var targetSky = backdrop(B); // 刚起飞就分帧准备下一片天空
    var blend = ease(.25, .72, u);
    // 目的地星空未就绪时延后交接，避免黑场。两种过渡用同一条连续曲线。
    var ready = targetSky.done ? smooth(0, .9, clock - targetSky.since) : 0;
    blend *= Math.max(ready, ease(.52, .86, u));
    if (blend < 1) { clear(A, 1, -d * ease(0, .95, u), yaw); }
    clear(B, blend, d * (1 - ease(.05, 1, u)), yaw); // 盖满以后，底下那片就不用画了
    fov = 1 - .12 * k; g.save(); g.translate(W / 2, H / 2); g.rotate(-d * .032 * ease(.24, .48, u) * (1 - ease(.48, .84, u))); g.translate(-W / 2, -H / 2); // 转向时镜头跟着歪一点
    warp(k, yaw, d * Math.cos(a), Math.sin(a), cy);
    if (v > 0) { planet(B, reach(v), d, 1, yaw, cy, smooth(0, .12, v), 0); }
    t.via.forEach(function (star, j) { // 途经的星球：从前方来，从身后走；都赶在目标变大之前过完，不和目标叠在一起
      var q = (u - .32 + .045 * (t.via.length - 1) - j * .09) / .20; if (q <= 0 || q >= 1) { return; }
      var e = eye(W / 2, cy + H * (j % 2 ? .10 : -.10), 1, d * 7 * (1 - 2 * q), 1.6 + j % 2, yaw, cy); if (!e) { return; }
      // 中途一闪而过的行星只用已解码的停靠图，省去多套贴图上传和球面计算。
      var size = Math.min(W, H) * 1.1 * e[2], opacity = smooth(0, .2, q) * (1 - smooth(.8, 1, q));
      if (got(poster(star.id)) || got(thumb(star.id))) { poster0(star.id, e[0], e[1], size, opacity); }
      else { solid(star.id, e[0], e[1], size, opacity, -e[3] / RAD); }
    });
    fleet(A, calm * (1 - smooth(0, .10, u))); if (A.song && !glide) { var gone = 1 - smooth(0, .10, u); rail(A, gone, false); }
    if (s < 1) { planet(A, leave(s), d, -1, yaw, cy, 1 - smooth(.82, 1, s), dive(), t.off); }
    g.restore(); fov = 1;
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
  function berth() { // 船的位置。飞到今天时抬高一点，不压着页脚。竖屏在最上面时先让开标题，往下滚再挪到左边
    var k = Math.min(1.25, W / 1440), q = smooth(0, .15, window.pageYOffset / H); return W >= H ? [W * .655, H * (.805 - .105 * (ride ? smooth(0, 1, ride.up) * smooth(.5, 1.1, ahead(ride.p - Math.floor(ride.p))) : 0)), .20 * k] : [W * mix(.72, .25, q), H * mix(.40, .272, q), .125 * W / 620];
  }
  function around(star, a, b) { // 停泊位 a 和航程位 b 之间绕着星球外侧走，不从星球正面穿过：[圆心 x, 圆心 y, 起始角, 转过的角, 两头的半径, 中间再往外让多少]
    var p = place(star.id), A = Math.atan2(a[1] - p.y, a[0] - p.x), t = Math.atan2(b[1] - p.y, b[0] - p.x) - A, ra = Math.hypot(a[0] - p.x, a[1] - p.y), rb = Math.hypot(b[0] - p.x, b[1] - p.y);
    if (t > Math.PI) { t -= 2 * Math.PI; } else if (t < -Math.PI) { t += 2 * Math.PI; }
    return [p.x, p.y, A, t, ra, rb, W >= H ? Math.max(0, p.s * .36 + 1440 * a[2] * .45 - (ra + rb) / 2) * Math.min(1, Math.abs(t) / 2.2) : 10];
  }
  function passed(u) { var a = clamp(u / .64, 0, 1); return [-1.75 * Math.pow(a, 1.8), .22 * a * a]; }                          // 刚经过的星挪了多少：从静止慢慢加速离开
  function ahead(u) { var w = 1 - clamp((u - .14) / .86, 0, 1); return w * w * (7 + 5 * w * w * w); }                                 // 离下一颗还有多远：到跟前时速度正好收到 0，和 passed 接得上
  function nearest(p) { var i = clamp(Math.floor(p), 0, STARS.length - 1); return Math.min(STARS.length - 1, p - i < .2 ? i : i + 1); } // 画面里看得到的是哪颗
  function offset(p) { // here 那颗星现在挪了多少，第三项是地平线的高度
    var i = Math.floor(p), L = lookout(), q = here > i ? ahead(p - i) : 0, o = here > i ? [q * L[2], q * L[3]] : passed(p - i); return [o[0], o[1], L[1]];
  }
  function cruise() {
    var r = ride, i = clamp(Math.floor(r.p), 0, STARS.length - 1), u = r.p - i, A = STARS[i], B = STARS[i + 1] || A, L = lookout(), z = dive();
    var w = smooth(.08, .40, u), q = ahead(u), o = passed(u), lit = smooth(.14, .26, u);
    clear(A, 1, -u * .8); if (u > 0) { clear(B, smooth(.10, .55, u), .8 * (1 - u)); }
    warp(.11 + .74 * r.k, 0, mix(1, L[2], w), mix(.04, L[3], w), L[1], .30 + .70 * r.k);
    if (u > 0) { orbit(B, q * L[2], q * L[3], 0, L[1], lit, STARS[here] === B ? z : 0); fleet(B, (1 - land) * smooth(.90, 1, u)); }
    if (u < .64) { orbit(A, o[0], o[1], 0, L[1], 1 - smooth(.52, .64, u), STARS[here] === A ? z : 0); fleet(A, (1 - land) * (1 - smooth(0, .07, u))); }
    if (r.line > .01 && craft) { path(B, q, L, 1, craft.x, craft.y, 1440 * craft.s, r.line * lit * (1 - land)); }
  }
  function rideSpot() {
    var r = ride, a = parkOf(STARS[here]), b = berth(), e = ease(0, 1, r.pose), m = Math.sin(Math.PI * e), c = around(STARS[here], a, b), R = mix(c[4], c[5], e) + c[6] * m, n = Math.max(W, H);
    return [c[0] + R * Math.cos(c[2] + c[3] * e) + n * .0036 * wob(clock * .53), c[1] + R * Math.sin(c[2] + c[3] * e) - H * .016 * r.k + n * .0040 * wob(clock * .67 + 9), mix(a[2], b[2], e), r.turn, clamp(r.v, -1.6, 1.6) * .045 + .014 * wob(clock * .47 + 5), Math.min(1, .26 + .74 * r.k + .5 * m)];
  }
  function path(star, q, L, z, x, y, w, al) { // 今天的位置：从船头绕进下一颗星轨道的一道细弧线，两头淡出，有一点光沿着它往前走
    var p = place(star.id), e = eye(p.x, p.y, 1, q * L[2], q * L[3], 0, L[1]), r1 = p.s * e[2] * z * .44, x0 = x + w * .36 - e[0], y0 = y - w * .06 - e[1], r0 = Math.hypot(x0, y0), a = Math.atan2(y0, x0), n = 48, run = (clock / 4.2) % 1.5 - .2;
    if (r0 < r1 * 1.05) { return; }
    var at = function (t) { var R = mix(r0, r1, 1 - (1 - t) * (1 - t)), b = a - 2.5 * t; return [e[0] + R * Math.cos(b), e[1] + R * Math.sin(b)]; };
    g.save(); g.strokeStyle = '#77f5e2'; g.lineWidth = 1.2;
    for (var j = 0, b0 = at(0); j < n; j += 1) { var t = (j + .5) / n, b1 = at((j + 1) / n), l = (t - run) / .09; g.globalAlpha = al * Math.sin(Math.PI * t) * (.24 + .72 * Math.exp(-l * l)); g.beginPath(); g.moveTo(b0[0], b0[1]); g.lineTo(b1[0], b1[1]); g.stroke(); b0 = b1; }
    g.restore();
  }
  function rideStep(dt) {
    var r = ride, far = r.goal - r.p, u, top = Math.min(2.2, .7 + .7 * Math.max(0, Math.abs(far) - .7)); // top：眼前这一两颗慢慢掠过，离得远才加速
    for (var h = dt / 4, m = 0; m < 4; m += 1) { r.v = clamp(r.v + (19 * far - 8.7 * r.v) * h, -top, top); far -= r.v * h; } far = r.goal - r.p; r.p = Math.max(0, r.p + r.v * dt); // 一秒最多飞过两颗多一点，跳着滚也看得清路上经过谁
    if (Math.abs(far) < .0008 && Math.abs(r.v) < .01) { r.p = r.goal; r.v = 0; }
    r.k += (smooth(.10, 1.5, Math.abs(r.v)) - r.k) * Math.min(1, dt * 7); var arc = Math.abs(around(STARS[here], parkOf(STARS[here]), berth())[3]), pace = dt * 1.6 / (1 + arc * .5); r.pose += clamp((r.dock ? 0 : 1) - r.pose, -pace, pace);
    r.line += ((r.dock || !r.now ? 0 : smooth(.5, .1, Math.abs(far))) - r.line) * Math.min(1, dt * 4); r.up += (r.line - r.up) * Math.min(1, dt * 1.6);
    here = nearest(r.p); u = r.p - Math.floor(r.p); r.turn = FACE[0] + 30.51 * smooth(.10, .42, u) * (1 - smooth(.76, 1, u));
    var L = lookout(), w = smooth(.08, .40, u), v = dt * (.10 + r.v * 4.2); runX += mix(1, L[2], w) * v; runZ += mix(.04, L[3], w) * v;
    if (r.i !== Math.floor(r.p)) { r.i = Math.floor(r.p); [0, 1, 2].forEach(function (k) { if (STARS[r.i + k]) { fetchStar(STARS[r.i + k]); } }); r.near = false; }
    if (gpu && !small && !thrifty && !r.all) { r.all = true; STARS.slice().sort(function (a, b) { return Math.abs(STARS.indexOf(a) - r.p) - Math.abs(STARS.indexOf(b) - r.p); }).forEach(function (star) { keepers([star]).forEach(function (id) { if (!gpu.ready(id)) { gpu.load(id, id === 'ring' ? 1 : 0); } }); }); } // 显卡够用：一路上的星都先备好小份，飞多快都是实时画面
    if (!r.near && Math.abs(r.v) < .9) { r.near = true; var N = [STARS[r.i], STARS[r.i + 1]]; if (!r.all) { trimOrbs(keepers(N)); } N.forEach(function (star, k) { if (star) { wake(star, STARS[here] === star); } }); } // 慢下来看的时候才取实时星球的贴面，滚得快时先用静态图
    // 停下来一会儿，眼前这颗星够大才换上大份贴面
    r.rest = Math.abs(r.v) < .04 ? r.rest + dt : 0; var near = here > r.p ? ahead(u) < 1.1 : u < .2;
    if (r.rest > .5 && r.reel !== (near ? here : -1)) { r.reel = near ? here : -1; if (near) { wake(STARS[here], true); } }
    if (r.dock && Math.abs(far) < .004 && r.pose <= 0 && Math.abs(face - FACE[0]) < 1) { ride = null; facing = 0; settle(); }
  }
  function dock() { ride.dock = true; ride.goal = here; }
  function embark(kick) { ride = { p: here, goal: heading === null ? here : heading, v: 0, k: kick, pose: 0, turn: FACE[0], line: 0, up: 0, rest: 0, reel: here, i: -1, now: false, dock: false }; }
  function rideTo(goal, now) { // 网页告诉背景读到哪了（goal 同上面的 p，now = 正好读到今天）；离开航程页时传 null
    heading = goal; if (goal === null || away || !g) { return; }
    var n = nearest(goal);
    if (reduceMQ.matches || tier > 2) { ride = null; if (n !== (want ? want.to : here)) { sailTo(n); } return; } // 不飞的时候：只换成眼前那颗星
    if (trip) { if (trip.u < .44 && trip.to !== STARS[n]) { sailTo(n); } return; }
    if (want) { return; }
    if (!ride) { if (n !== here) { sailTo(n); return; } embark(.9); }
    ride.dock = false; ride.goal = goal; ride.now = !!now; dirty = true;
  }

  var tocAt = null, tocSeen = -9;
  function murk(k) { // 读文章时在标题和右侧目录下面各垫一层柔和的暗影，小字不会被亮的星球淹掉
    function pool(x, y, rx, ry, al) {
      g.save(); g.translate(x, y); g.scale(1, ry / rx); var q = g.createRadialGradient(0, 0, 0, 0, 0, rx); [[0, 1], [.35, .84], [.7, .29], [1, 0]].forEach(function (s) { q.addColorStop(s[0], 'rgba(4,7,11,' + (s[1] * al * k).toFixed(3) + ')'); }); g.fillStyle = q; g.fillRect(-rx, -rx, 2 * rx, 2 * rx); g.restore();
    }
    if (clock - tocSeen > .25 || clock < tocSeen) { tocSeen = clock; var e = document.getElementById('toc-body'), b = e && e.offsetHeight ? e.getBoundingClientRect() : null; tocAt = b && b.width && b.bottom > 0 && b.top < H ? b : null; }
    pool(W / 2, H * (W >= H ? .36 : .34), Math.min(W * .62, 560), H * .24, .62);
    if (tocAt) { pool(tocAt.left + Math.min(tocAt.width, 200) * .42, (tocAt.top + tocAt.bottom) / 2 - 14, Math.min(tocAt.width, 200) * .95 + 40, tocAt.height * .8 + 60, .72); }
  }
  /*
   * 日报：降到当天那颗星球的低空，一直往前飞。网页往下滚，镜头就慢慢抬头，地平线沉到屏幕下边，表格落在星空上。
   * sink：地平线往下沉了多少（占屏幕高的比例）；rise：刚打开网页时，星球从屏幕下面升上来，1 = 还没露面
   */
  var edition = null, glide = null, sink = 0, rise = 0;
  function hover() { return glide && !ride && SKY[here].id === glide.id && (land > 0 || !brew(glide.id)); }
  function ebb() {
    // 星球只在头版内显示。极高的窗口可能只有几像素可滚动，不把这几像素映射为整趟退场。
    return smooth(0, 1, window.pageYOffset / Math.max(1, Math.min(600, H * .62)));
  }
  function freezePaper() {
    return !!glide && !trip && land === 1 && (performance.now() < scrollUntil || glide.slow >= 3);
  }
  function showPaperFrame(al) {
    var cv = glide.frame.image, y = (horizon(false) - horizon(true)) * (H + 8);
    var push = glide.slow >= 3 ? .009 * (1 - Math.cos((clock - glide.frame.at) * .31)) : 0;
    g.globalAlpha = al;
    g.drawImage(cv, 1, 1, cv.width - 2, cv.height - 2, -4 + 1/D - W * .32 * push, y - 4 + 1/D - H * .4 * push,
      (cv.width-2)/D * (1+push), (cv.height-2)/D * (1+push));
    g.globalAlpha = 1;
  }
  // 近景的亮边避开报头两行小字；位置随屏幕高度变化。滚到底时与备用图一起沉出屏幕。
  function horizon(still) {
    var tall = W < H * .8, offset = clamp((W <= 700 ? 230 : 302) / H - (tall ? .15 : .26), .04, .18);
    return still ? offset : mix(offset, 1, sink);
  }
  function sinkTo() { return mix(ebb(), 1, rise * rise * rise); }
  function tide(dt) {
    if (!glide) { sink = 0; return; }
    if (reduceMQ.matches || tier > 2) { pauseSkim(); return; }
    if (glide.frame && (!freezePaper() || glide.frame.id !== SKY[here].id ||
        glide.frame.width !== W || glide.frame.height !== H || glide.frame.scale !== D || !gpu)) { glide.frame = null; glide.slow = 0; }
    if (rise > 0 && (got(lowName(glide.id)) || !brew(glide.id) && fit(glide.id))) { rise = Math.max(0, rise - dt / 1.35); dirty = true; }
    var to = sinkTo(), d = to - sink; sink = rise > 0 || Math.abs(d) < .0005 ? to : sink + d * Math.min(1, dt * 9); if (d) { dirty = true; }
  }
  function scrim(k) { // 正文下面垫暗：电脑在右边，手机在下面；抬头以后表格下面是星空，不用垫
    var tall = W <= 1180, f = tall ? g.createLinearGradient(0, H * .30, 0, H * .62) : g.createLinearGradient(W * .40, 0, W * .78, 0), a = k * (1 - .52 * ebb()) * (tall ? .85 : .84); if (a < .01) { return; }
    [[0, 0], [.35, .42], [.7, .86], [1, 1]].forEach(function (s) { f.addColorStop(s[0], 'rgba(11,12,19,' + (s[1] * a).toFixed(3) + ')'); }); g.fillStyle = f; g.fillRect(0, 0, W, H);
  }
  function skim(ids, id, jump) { // js/daily.js 调用；没有画布就返回 false，网页照旧放静态图
    edition = { ids: ids, id: id };
    if (!g || reduceMQ.matches || net.saveData || tier > 2) { pauseSkim(); return false; }
    var hero = document.querySelector('.np-hero');
    if (glide && glide.id === id) { glide.hero = hero; return true; }
    // 近景图与星球配方并行准备，不等显卡纹理就绪才开始升起。
    load('/img/radio/' + id + '-near.webp').then(function () { dirty = true; });
    var page = glide = { id: id, hero: hero };
    rise = 0; sink = 0; dirty = true;
    if (!trip && !want && SKY[here].id === id) { return true; }
    function fallback() { if (glide === page) { surface(); } }
    tune(ids, id, jump).then(function (ok) { if (ok === false) { fallback(); } }, fallback);
    return true;
  }
  // 暂停只收起镜头，保留当前期号。离开日报才清空，避免恢复动态时跳回旧页面。
  function pauseSkim() {
    if (glide) { tune.last = null; }
    glide = nearPhoto = null; rise = sink = 0; dirty = true;
    root.classList.remove('np-live');
  }
  function surface() { edition = null; pauseSkim(); }
  function resumeSkim() {
    if (edition && !glide && !reduceMQ.matches && tier < 3 && !net.saveData) {
      root.classList.toggle('np-live', skim(edition.ids, edition.id, true));
    }
  }

  function pilot() { // 停着也会轻轻摆，转弯时压坡度
    var c = craft, k = trip ? boost(trip.u) : ride ? .7 * ride.k : 0, w = SKY[here].song && !trip && !glide ? 0 : 1; // 绕着歌的星球飞时，姿态由轨道决定，不另外摆
    if (c) { ship(c.f + 1.8 * calm * w * wob(clock * .23 + 2), c.x + 1.1 * k * wob(clock * 17), c.y + 1.3 * k * wob(clock * 19 + 3), c.s, c.th, 1 - land, c.r, clamp(-.13 * c.vf, -26, 26) + 2.4 * w * wob(clock * .31 + 6)); }
  }
  function draw() {
    lowFrame = null;
    var cw = Math.round(W * D), ch = Math.round(H * D); if (canvas.width !== cw || canvas.height !== ch) { canvas.width = cw; canvas.height = ch; } // 改大小会清空画布，所以等到要画的这一刻才改，不会露出一帧黑的
    g.setTransform(D, 0, 0, D, 0, 0);
    var edge = glide && glide.hero ? glide.hero.getBoundingClientRect().bottom : H + 160;
    var lower = glide && (edge <= 0 || ebb() >= .98);
    var paper = glide && !lower, bottom = edge + 20;
    if (paper) {
      g.clearRect(0, 0, W, H);
      // 只画到遮罩完全透明处，略过整片表格和页脚，避免滚动中重复处理屏幕下半部。
      g.save(); g.beginPath(); g.rect(0, 0, W, Math.floor(bottom * D) / D); g.clip();
    }
    if (lower) { clear(SKY[here], 1); }
    else if (trip) { fly(trip); } else if (ride) { cruise(); } else { idle(edge, paper); }
    if (paper) {
      if (!behind()) { pilot(); }
      if (land > .01 && !ride) { scrim(dive() * (1 - smooth(.28, .98, ebb()))); }
      fadePaper(bottom);
      g.restore();
      g.save();
      g.globalCompositeOperation = 'destination-over';
      clear(SKY[here], 1, 0, 0, true);
      g.restore();
    }
    g.drawImage(veil, 0, 0, W, H);
    if (!glide && land > .01 && !ride) { murk(dive()); }
    if (!glide && !behind()) { pilot(); }
    if (cover > .004) { g.globalAlpha = cover; g.fillStyle = BASE; g.fillRect(0, 0, W, H); g.globalAlpha = 1; }
  }
  function fadePaper(bottom) {
    // 遮罩只记录透明度，按头版高度缩放，滚动时跟随文章一起移动。
    var height = bottom + window.pageYOffset, x = W > 1180 ? .16 : .46;
    if (!glide.mask || glide.center !== x) {
      var mask = glide.mask = sheet(512, 256), ctx = mask.getContext('2d');
      glide.center = x;
      ctx.scale(mask.width * 1.12, mask.height);
      var fade = ctx.createRadialGradient(x / 1.12, 0, .58, x / 1.12, 0, 1);
      for (var i = 0; i <= 16; i += 1) {
        fade.addColorStop(i / 16, 'rgba(0,0,0,' + smooth(0, 1, i / 16) + ')');
      }
      ctx.fillStyle = fade;
      ctx.fillRect(0, 0, 1, 1);
    }
    g.globalCompositeOperation = 'destination-out';
    g.drawImage(glide.mask, 0, bottom - height, W, height);
  }
  function coverNow() { // 往下读的时候把背景压暗，文字优先；航程页的背景就是内容，不压
    if (homeLens) { return Math.max(dip, homeLens.shade); }
    if (heading !== null || ride) { return dip; } if (glide) { return Math.max(dip, .48 * land * ebb()); }
    var y = window.pageYOffset / Math.max(1, H); return Math.max(clamp((.62 - .10 * land) * smooth(.08, .75, y) + .10 * land, 0, .74), dip);
  }
  function tick(now) {
    window.requestAnimationFrame(tick);
    if (document.hidden) { last = 0; return; }
    var dt = last ? (now - last) / 1000 : 0;
    // 待机时：有显卡 60 帧、没有 30 帧，读到页面深处再减半；飞行时跟着屏幕走，高刷屏最多 120 帧左右
    var flying = homeLens && now < zoomUntil || trip || ride && (ride.dock || ride.v !== 0 || ride.goal !== ride.p) || restless() || tuck !== tuckTo || brewing.length || land !== landTo || glide && Math.abs(sink - sinkTo()) > .001, deep = heading === null && window.pageYOffset > H * 1.3;
    // 文字滚动时若镜头已经就位，让出时间给滚动合成。相机移动、降落和日报照常。
    if (!gpu && tier > 0 && !flying && !glide && now < scrollUntil && last && dt < .078 &&
        Math.abs(coverNow() - cover) < .008 && !want && !loading && !ride && !reduceMQ.matches) { return; }
    var interval = gpu && !small ? (deep ? .030 : .0145) : (tier > 1 || deep ? .062 : .030);
    if (flying) {
      interval = trip ? (gpu && !tier ? .0075 : .0145) : !gpu && (tier > 0 || brewing.length) ? .030 : .0075;
    }
    if (glide && !trip && !want && !flying && ebb() >= .98 && !dirty) { interval = .1; }
    if (last && dt < interval) { return; }
    if (gpu) { steady(glide && (freezePaper() || ebb() >= .98) ? 0 : flying || !small && !deep ? dt : 0); }
    last = now; beat = now / 1000; var real = Math.min(dt, .25); dt = Math.min(dt, .1); // real：飞行按真实时间走，机器再慢也不会拖长
    if (departing && (land >= 1 || here !== 0 || (!trip && !want && !reading && !land))) { departing = null; }
    var still = !trip && (tier > 2 || reduceMQ.matches);
    if (!still) { clock += dt; }
    if (tier > 2 && !trip && !want && !reduceMQ.matches && window.performance.now() - dropped > again) { again = Math.min(again * 2, 240000); tier = 2; frames = 0; spent = 0; resize(); dirty = true; settle(); } // 停下来多半是电脑临时在忙：隔一阵再试着动，还是跑不动就再停，间隔逐次加倍
    landTo = trip || want ? 0 : hover() ? 1 : reading; tide(dt);
    if (dip !== dipTo) { dip += (dipTo - dip) * Math.min(1, dt * 12); if (Math.abs(dipTo - dip) < .004) { dip = dipTo; } }
    var c1 = coverNow() - cover; cover += c1 * Math.min(1, dt * 9); land += clamp(landTo - land, -real / 1.5, real / 2.6); fly0 = land > 0 ? fly0 + dt * (SKY[here].id === 'moon' ? .6 : glide ? .8 : 1) * (blunt.id && !blunt.at ? 0 : land) : 0; // 低空往前飞多快（度/秒）；月球慢一点，多看一会儿巨井
    if (still && Math.abs(c1) < .003 && Math.abs(landTo - land) < .004 && !dirty && !brewing.length) { return; }
    dirty = false;
    pace += ((trip || ride && ride.k > .1 ? 0 : 1) - pace) * (1 - Math.exp(-dt * (trip ? 8 : 2.2)));
    if (trip) { step(real); } else { calm = Math.min(1, calm + dt * .9); if (ride) { rideStep(dt); } }
    if (tuck !== tuckTo) { tuck = still ? tuckTo : tuck + clamp(tuckTo - tuck, -dt * 1.4, dt * 1.4); }
    helm(trip ? real : dt, still); if (brewing.length) {
      var ms = trip ? (real > .02 ? 2 : 3) : Math.max(12, real * 400);
      brewing[0].step(!gpu ? Math.min(ms, trip ? 5 : now < zoomUntil ? 4 : 10) : ms);
    }
    var t0 = window.performance.now(); draw(); measure(real, window.performance.now() - t0, flying);
  }
  var dirty = true, dropped = 0, again = 8000, scrollUntil = 0;
  // 切换时偶发的长帧不应让后续所有页面一直低清。只在停靠、负载稳定后尝试恢复，
  // 若恢复后又掉帧，下一次尝试的间隔加倍，避免两档反复切换。
  var calmFor = 0, retryAfter = 8000, promoted = 0;
  function recover(dt, cost, flying) {
    // 手机第二档待机时主动限至约 15 帧，恢复门槛也要按这一档的刷新间隔计算。
    var gap = small || !gpu || window.pageYOffset > H * 1.3 ? (tier > 1 || window.pageYOffset > H * 1.3 ? .078 : .047) : .024;
    if (tier > 2 || tier <= initialTier || !dropped || flying || trip || want || loading || reduceMQ.matches ||
        window.AwayVoyage.pinned || dt <= 0 || dt > gap || cost > 10) {
      calmFor = 0; return;
    }
    calmFor += dt;
    if (calmFor < 5 || performance.now() - dropped < retryAfter) { return; }
    compact = false; tier -= 1; calmFor = frames = spent = 0; promoted = performance.now(); dropped = promoted;
    resize(); dirty = true; wake(SKY[here], true);
  }
  var movingBefore = false, stalls = 0;
  function measure(dt, cost, flying) {
    flying = !!flying;
    // 待机、滚动限帧时积累的间隔不能算在刚起飞的第一帧上。
    if (movingBefore !== flying) {
      movingBefore = flying; frames = spent = 0; dt = 0;
    }
    recover(dt, cost, flying);
    frames += 1; spent += flying ? Math.max(cost, dt * 1000 - 9) : cost;
    if (frames < (flying ? 24 : 60) && !(frames >= 6 && spent > (flying ? 700 : 1500))) { return; } // 很慢的机器一趟飞不满 24 帧，累计耗时够了也判断
    var avg = spent / frames; frames = 0; spent = 0;
    // 切页解码可能阻塞一小段。连续两次超载才暂停自转，避免几次慢帧就停掉下一趟飞行。
    if (!gpu && tier === 2) {
      var pendingFirst = orbs[SKY[here].id + '-s'];
      if (pendingFirst && pendingFirst.busy && !pendingFirst.bmp && !land && !ride) { stalls = 0; return; }
      stalls = avg > (flying ? 58 : 45) ? stalls + 1 : 0;
      if (stalls < 2 || trip || brewing.length || performance.now() < scrollUntil || land !== landTo) { return; }
      stalls = 0;
      if (!compact && D > 1 && !window.AwayVoyage.pinned) {
        compact = true;
        if (scaleFor(W, H) < D) {
          dropped = performance.now(); calmFor = 0; resize(); dirty = true; return;
        }
      }
    } else { stalls = 0; }
    if (avg > (flying ? gpu ? [30, 40, 60][tier] : [27, 34, 58][tier] : [20, 20, 45][tier]) && tier < 3 && !window.AwayVoyage.pinned) {
      if (gpu && tier > 1) { if (!trip) { lost(); } return; } // 显卡这条路已经降到底还是慢：换后台线程和录好的低空循环，不停在原地
      tier += 1; dropped = window.performance.now(); calmFor = 0;
      if (promoted) { retryAfter = dropped - promoted < 15000 ? Math.min(120000, retryAfter * 2) : 8000; promoted = 0; }
      if (tier > 2) { pauseFilms(); trimOrbs([]); } resize(); dirty = true;
    }
  }

  // ---------------------------------------------------------------- 飞行控制
  function step(dt) {
    var t = trip, hold = t.u > .42 && !t.ready && t.wait < 6, L = laneOf(t.to), m = 1 - Math.exp(-dt * 3); // hold：目标页或星球图还没到，就在跃迁段继续飞，不让画面空着
    if (!gpu && alive && !t.to.song && t.u >= .66 && tier < 2 && t.started !== t.aim) {
      t.started = t.aim; wake(t.to, true);
    }
    t.wait += hold ? dt : 0; t.rate += ((hold ? 0 : t.rush ? 2.6 : 1) - t.rate) * (1 - Math.exp(-dt * (hold ? 14 : 6))); // 赶路和等待都是慢慢加减速，不是一下变
    t.u = Math.min(1, t.u + dt * t.rate / t.time); t.lane = t.lane.map(function (v, i) { return v + (L[i] - v) * m; }); // 半路改道时，航道平滑地移过去
    var c = course(t.u)[0] * RAD, v = dt * Math.max(1, t.rate) * (.3 + 5.4 * ease(.12, .42, t.u) * (1 - .92 * ease(.54, .90, t.u))); runX += t.dir * Math.cos(c) * v; runZ += Math.sin(c) * v;
    if (t.u >= 1) { trip = null; calm = 0; facing = t.dir > 0 ? 0 : 1; here = SKY.indexOf(t.to); dirty = true; if (t.berth) { embark(.3); ride.pose = 1; } launch(); }
  }
  function orderOf(k) { return SKY[k].era || k; } // 在航线上排第几：归档每一年的星球排在月球和火星之间，越新的越靠右
  function aim(t, to) { // 给一次航行设目标；飞到一半前改主意也走这里
    var goal = to, from = orderOf(SKY.indexOf(t.from)); to = orderOf(to); var lo = Math.min(from, to), hi = Math.max(from, to), star = SKY[goal], id = t.aim = (t.aim || 0) + 1;
    t.to = star; t.prime = undefined; t.berth = coming; t.dir = to > from ? 1 : -1; t.time = star.song && t.from.song || lo > 0 && hi < 2 ? 2.5 : Math.min(3.4, 3.0 + .07 * (hi - lo)); t.ready = false;
    t.via = STARS.slice(Math.floor(lo) + 1, Math.ceil(hi)); if (to < from) { t.via.reverse(); }
    if (t.via.length > 3) { t.via = [0, 1, 2].map(function (k) { return t.via[Math.floor((k + .5) * t.via.length / 3)]; }); } // 隔得远时只露三颗，挤在一起反而看不清
    round += 1; fetchStar(star).then(function () { if (t.aim === id) { t.ready = true; } });
    trimOrbs(keepers([t.from, star, SKY[here]]));
    if (star !== t.from) { faceUp(star, clock + t.time); }
    // 最大贴面到站后由 settle 加载，避免飞行中解码、上传挤占一帧。
    if (gpuState >= 0 || star.song || !alive) { wake(star, true); }
    if (!thrifty) { t.via.forEach(function (v) { load(poster(v.id)); }); }
  }
  function sailTo(to) {
    if (trip) {
      if (trip.to === SKY[to]) { want = null; return; }
      if (trip.u < .44 && to !== SKY.indexOf(trip.from) && (orderOf(to) > orderOf(SKY.indexOf(trip.from))) === (trip.dir > 0)) { want = null; aim(trip, to); return; } // 同方向、目标还没露面：直接改道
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
      Promise.all([fetchStar(SKY[w.to]), wait(320)]).then(function () {
        if (want !== w) { return; }
        want = null; ride = null; here = w.to; dirty = true; dipTo = 0; settle();
      });
      return;
    }
    frames = 0; spent = 0; root.classList.add('voyage-flying'); if (loading) { hush(true); }
    var o = ride && offset(ride.p), c = craft; if (!c) { helm(0, true); c = craft; } while (c.f > 90) { c.f -= 360; }
    trip = { u: 0, wait: 0, rate: 1, from: SKY[here], face: c.f, rush: false, pa: [c.x, c.y, c.s], lane: laneOf(SKY[w.to]), off: o }; ride = null; if (o) { trip.lane[0] = o[2]; }
    aim(trip, w.to);
  }
  function settle() { // 到站：只留当前星球的动态画面，再悄悄准备下一步要用的小图
    var star = SKY[here];
    resumeSkim();
    if (!reading) { pauseFilms(); }
    trimOrbs(keepers([star])); if (!reduceMQ.matches) { wake(star, true); } Object.keys(films).forEach(function (id) { if (keepers([star]).indexOf(id) < 0) { films[id].removeAttribute('src'); films[id].load(); delete films[id]; } }); // 别的星的录像不留着占内存
    if (STARS[here] && (gpuState < 0 || gpu && !(gpu.stars[star.id] && gpu.stars[star.id].N > 512))) { lowReady(star.id); }
  }

  // ---------------------------------------------------------------- 电台换台
  /*
   * 歌的星球和八颗行星用同一套画法，参数在 img/radio/planets.json，由 scripts/radio/planet.py 生成。
   * ids：歌单，按日期从早到晚；id：现在要听哪一首；jump：直接出现，不飞（刚打开网页时）。
   */
  var album = null;
  function recipes() {
    album = album || window.fetch('/img/radio/planets.json').then(function (r) { return r.json(); });
    info = info || window.fetch(DIR + 'globe.json').then(function (r) { return r.json(); }).then(function (j) { info.data = j; return j; });
    return Promise.all([album, info]);
  }
  function enrol(r, k) { // 把 planets.json 里的一颗登记成能画的星球；登记过或没有这颗，返回 false
    var q = r[0][k]; if (!q || SONGS[k]) { return false; } SONGS[k] = r[1][k] = q;
    var a = tilt(q.ax[0], q.ax[1]), L = q.sun, G = GLOBES[k] = { w: q.w, x: 0, y: 0, ax: a, sp: 2.2, amb: .7, night: q.night, rim: q.rim, s: [[L, q.col, 4.4], [[-L[0], -.30, -.12], [.20, .42, .62], .16], [[-.2, -1, .2], [.24, .42, .5], .10]] };
    if (q.ra) { var t = q.ax[0], o = q.ax[1]; G.hoop = { a: [Math.cos(o), 0, -Math.sin(o)], b: [Math.sin(o) * Math.sin(t), Math.cos(t), Math.cos(o) * Math.sin(t)], w: q.ra[1] * 20.2 }; } return true;
  }
  function tune(ids, id, jump) {
    var mine = tune.last = {};
    return recipes().then(function (r) {
      ids.forEach(function (k) { if (enrol(r, k)) { SKY.push({ id: k, song: true, head: 100, name: k, au: 0, tint: SKY[DEEP].tint }); } });
      if (tune.last !== mine || starIndex(window.location.pathname) !== DEEP) { return; } // 等素材的时候又换台了，或者已经离开
      var to = SKY.indexOf(SKY.filter(function (s) { return s.id === id; })[0]); if (to < 0) { return false; } if (to !== here || trip) { lap.f = 0; }
      if (jump && !trip && !want) {
        // 日报首屏只需要近景，不能让未显示的远景图挡住入场。
        var entry = glide && glide.id === id ? load(lowName(id)) : fetchStar(SKY[to]);
        return entry.then(function () {
          if (tune.last !== mine || trip || want) { return; }
          here = to;
          if (glide) {
            land = landTo = rise = 1; sink = sinkTo();
            load(poster(id), true); // 离开低空时用，后台加载即可。
          }
          craft = null; calm = 1; dirty = true; settle();
        });
      }
      sailTo(to);
    });
  }

  /*
   * 归档：一年一颗星球（js/columns.js 调用）。list：按年份从早到晚 [[年份, 星球编号]…]，编号是 'moon' 或 planets.json 里的；
   * id：要去哪颗，'years' = 只留星空的总览；jump：直接出现，不飞。
   */
  function era(list, id, jump) {
    var mine = era.last = {};
    return recipes().then(function (r) {
      list.concat([['', 'years']]).forEach(function (q, i, all) {
        var k = q[1], had = SKY.filter(function (s) { return s.era && s.id === k; })[0], at = 1 + .9 * (i + 1) / all.length; if (k === 'moon') { return; }
        if (had) { had.era = at; return; } if (k !== 'years') { if (SONGS[k] && !SONGS[k].era) { return; } enrol(r, k); if (!SONGS[k]) { return; } SONGS[k].era = true; }
        SKY.push({ id: k, era: at, head: 60, name: k, au: 0, tint: STARS[1].tint });
      });
      if (era.last !== mine || starIndex(window.location.pathname) !== 1) { return; }
      var to = SKY.indexOf(SKY.filter(function (s) { return s.id === id; })[0]); if (to < 0) { return; }
      if (jump && !trip && !want) { return fetchStar(SKY[to]).then(function () { if (era.last === mine && !trip && !want) { here = to; craft = null; calm = 1; dirty = true; settle(); } }); }
      sailTo(to);
    });
  }
  function disc(id) { // 停靠时星球在屏幕上的圆：[圆心 x, y, 半径]。栏目页的轨道、星图照这个摆
    if (!g) { W = root.clientWidth; H = window.innerHeight; } var q = place(id), w = GLOBES[id] || GLOBES.moon, U = q.s / w.w; return [q.x + w.x * U, q.y + w.y * U, U * 10];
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
    // Hexo 把公式样式放在正文之外的 body 末尾，站内切换也要带上。
    eachNode(doc.querySelectorAll('head link[rel="stylesheet"], body link[rel="stylesheet"][href="/css/katex-0.15.2/katex.min.css"]'), function (l) {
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

    if (window.AwayCyber) { window.AwayCyber.mark(); } lamp();
    if (window.AwayPages) { window.AwayPages.run(); }
    voyageLog(); watchHead();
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
  function lamp() { // 告诉样式现在在哪颗星：正文框上沿那道弧光跟着换颜色（css/cyberpunk.css 的 --pr）。文章页算降落的那颗
    var i = starIndex(window.location.pathname); if (i < 0) { i = isRoute(window.location.pathname) ? 0 : want ? want.to : trip ? SKY.indexOf(trip.to) : here; }
    root.setAttribute('data-star', homeOf(SKY[i]));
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
    var cut = 'inset(-130px -110px 0)'; // 只裁下边：弧光在框的上面，影子在两边
    b.animate([{ transform: 'translateY(' + dy + 'px)', height: h0 + 'px', clipPath: cut }, { transform: 'none', height: h1 + 'px', clipPath: cut }], { duration: 420, easing: 'cubic-bezier(.3,0,.15,1)' });
  }
  function wait(ms) { return new Promise(function (ok) { setTimeout(ok, ms); }); }

  /*
   * 内容和背景各走各的：
   *   内容 —— 目标页一到手，旧文字 0.13 秒淡出、换页、新文字淡入，随时能读能点；
   *   背景 —— 同时起飞，全程只在画布上，不影响内容。
   */
  function note() { clearTimeout(noteT); if (loading) { return; } try { window.history.replaceState({ voyage: 1, y: window.pageYOffset }, ''); } catch (e) { /* 忽略 */ } } // 记住读到哪里
  function dismissNav() {
    if (window.jQuery) { window.jQuery('#modalSearch').modal && window.jQuery('#modalSearch').modal('hide'); window.jQuery('#navbarSupportedContent').collapse && window.jQuery('#navbarSupportedContent').collapse('hide'); window.jQuery('#navbar').removeClass('navbar-col-show'); window.jQuery('.animated-icon').removeClass('open'); }
  }
  function go(url, opt) { // opt: {push, y}
    // 连点会使上一次换页的回调失效。先撤掉它留下的淡出状态，等待新页面时仍能读旧内容。
    if (loading) { root.classList.remove('voyage-swap', 'voyage-swap-all'); }
    if (opt.push) { note(); }
    var target = new URL(url, window.location.href), to = starIndex(target.pathname), id = visit += 1, y = opt.y || 0;
    coming = isRoute(target.pathname); away = !coming; if (coming && !y) { to = 0; } // 航程页从地球开始；后退回到半路时，等页面排好了再决定飞去哪
    loading = target.href; clearTimeout(noteT); if (window.AwayColumns) { window.AwayColumns.hush(target.pathname); }
    dismissNav();
    if ((to >= 0 || coming) && window.AwayCyber) { window.AwayCyber.mark(target.pathname); } // 顶栏高亮立刻跟上
    held = true; var free = function () { if (id === visit) { loose(); } }, late = wait(8000).then(function () { throw new Error('too slow'); }); // 八秒还取不到，就退回普通跳转，不让人对着上一页干等
    var doc = Promise.race([getPage(target.href), late]).then(function (html) {
      var d = new DOMParser().parseFromString(html, 'text/html');
      if (!d.querySelector('main') || !d.getElementById('banner')) { throw new Error('unexpected page'); }
      return Promise.all([d, addStyles(d)]);
    }).then(function (r) { return r[0]; });
    doc.then(free, free);
    if (to >= 0) { sailTo(to); } else if (ride && away) { dock(); }

    doc.then(function (d) {
      if (id !== visit) { return null; }
      var home = !!document.querySelector('.index-card') || !!d.querySelector('.index-card'), low = window.innerWidth > window.innerHeight && parseFloat(d.querySelector('header').style.height) > 90;
      var frame = !home && !low && !coming && !document.querySelector('.ra, .np, .co') && !d.querySelector('.ra, .np') && !(window.AwayColumns && window.AwayColumns.owns(target.pathname)) && heading === null && !root.classList.contains('voyage-swap-all') && frameNow(); // 两边都有正文框：只换框里的字
      root.classList.add('voyage-swap'); if (!frame) { root.classList.add('voyage-swap-all'); }
      return wait(reduceMQ.matches ? 0 : 130).then(function () {
        if (id !== visit) { return null; }
        if (frame) { frame = frameNow(); }
        swap(d, target.href, opt.push); reading = to < 0 && !coming ? 1 : 0; dirty = true;
        var at = target.hash && document.getElementById(decodeURIComponent(target.hash.slice(1)));
        if (at) { (at.closest('.ap-tuner, .ap-ticket') || at).scrollIntoView({ behavior: 'instant' }); } else { jump(y); } // 歌名在电台里、片名在票上，停在整块的顶上
        if (frame && !reduceMQ.matches && window.scrollY < 4) { morph(frame); } // 要落在页面中间时不做：框变高变矮会把滚动位置带偏
        void document.body.offsetHeight; // 先排好新内容，再恢复正常亮度
        root.classList.remove('voyage-swap', 'voyage-swap-all'); typeTitle();
        if (document.activeElement === document.body) { var m = document.querySelector('main'); m.tabIndex = -1; m.focus({ preventScroll: true }); }
        requestAnimationFrame(function () { hush(false); }); return addScripts(d).then(function () { if (id === visit) { boot(); loading = null; } });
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
  window.AwayVoyage = { focusHome: focusHome, stats: voyageStats, stars: STARS, daily: DAILY, ride: rideTo, nearest: nearest, where: function () { return ride && !trip ? ride.p : trip || want || dip > .3 ? -1 : here; }, go: function (u) { go(u, { push: true }); }, pinned: false, tune: tune, skim: skim, surface: surface, era: era, disc: disc, at: function () { return trip || want || dip > .3 ? null : SKY[here].id; }, lap: function (f) { if (f !== lap.f) { lap.f = f; dirty = true; } }, state: function () { return { here: SKY[here].id, u: trip && trip.u, tier: tier, scale: D, dpr: window.devicePixelRatio || 1, pixels: [canvas.width, canvas.height], live: gpu ? Object.keys(gpu.stars).filter(gpu.ready).concat(gpu.ready('ring') ? ['ring'] : []).concat(Object.keys(orbs).filter(function (k) { return orbs[k].shown; })) : Object.keys(orbs).filter(function (k) { return orbs[k].shown; }), gpu: gpuState, cost: gpu ? Math.round(gpu.meter.cost * 10) / 10 : 0, land: land, lowFrame: lowFrame, sizes: gpu && Object.keys(gpu.stars).map(function (k) { return k + ':' + gpu.stars[k].N; }), error: gpu && gpu.error, orbs: Object.keys(orbs).map(function (k) { var o = orbs[k]; return [k, Math.round(o.r), Math.round(o.want || 0), Math.round(o.ms || 0), o.n || 0]; }), pending: Object.keys(orbs).filter(function (k) { return !orbs[k].dead && (orbs[k].busy || !orbs[k].ready); }).length, p: ride && ride.p, busy: !!(loading || trip || want || dip || ride && (ride.dock || Math.abs(ride.goal - ride.p) > .01)) }; } };
  function start() {
    here = Math.max(0, starIndex(window.location.pathname)); coming = isRoute(window.location.pathname);
    if (starIndex(window.location.pathname) < 0 && !isRoute(window.location.pathname)) { here = document.querySelector('.post-content') ? 1 : 0; land = landTo = reading = 1; } // 直接打开文章：落在月球档案库
    voyageLog(); lamp();
    if (!g) { return; } watchHead();
    document.body.insertBefore(canvas, document.body.firstChild);
    resize();
    fetchStar(SKY[here]).then(function () {
      dirty = true; window.requestAnimationFrame(tick); window.requestAnimationFrame(function () { root.classList.add('voyage-on'); window.dispatchEvent(new Event('voyageready')); });
      var idleRun = window.requestIdleCallback || function (f) { setTimeout(f, 400); };
      idleRun(function () {
        settle(); var nav = net.saveData ? [] : Array.prototype.map.call(document.querySelectorAll('#navbar .nav-link[href^="/"]'), function (a) { return getPage(a.href).catch(function () { }); }); // 顶栏各页先取好（每页几 KB），点了马上就能换
        Promise.all([loadShip(), Promise.all(nav)]).then(function () { dirty = true; if (!thrifty) { STARS.forEach(function (s) { partsOf(s.id).forEach(function (p) { load(thumb(p), true); }); }); } });
      }, { timeout: 2500 });
    });
    window.addEventListener('resize', function () { resize(); dirty = true; });
    if (reduceMQ.addEventListener) {
      reduceMQ.addEventListener('change', function () {
        resize(); if (reduceMQ.matches) { pauseFilms(); if (glide) { pauseSkim(); } }
        else if (tier > 2) {
          // 用户主动恢复动态时立即重试，不必等静态档的退避计时结束。过载时仍按原规则降档。
          tier = 2; frames = spent = 0; again = 8000; resize();
        }
        settle(); dirty = true;
      });
    }

    if (!window.history.pushState || !window.fetch || !window.DOMParser || !/^http/.test(window.location.protocol)) { return; }
    window.history.scrollRestoration = 'manual';
    window.history.replaceState({ voyage: 1, y: window.pageYOffset }, '');
    document.addEventListener('click', function (e) {
      var a = linkFor(e); if (!a) { return; }
      e.preventDefault();
      if (cleanPath(a.pathname) === cleanPath(window.location.pathname) && !loading) { dismissNav(); window.scrollTo({ top: 0, behavior: reduceMQ.matches ? 'instant' : 'smooth' }); return; }
      go(a.href, { push: true });
    });
    // 同一个链接可能连续触发悬停、聚焦、触摸。只预取一次，失败后允许重试。
    var warmed = Object.create(null);
    function primeTexture(src) {
      if (warmed[src]) { return; }
      warmed[src] = true;
      window.fetch(src, { priority: 'low' }).then(function (r) {
        if (!r.ok) { delete warmed[src]; }
      }, function () { delete warmed[src]; });
    }
    var warm = function (e) { // 鼠标停上去就先取页面和星球图
      var a = e.target.closest && e.target.closest('a[href]'); if (!a || thrifty || a.origin !== window.location.origin || (a.target && a.target !== '_self') || /\.(?!html?$)[a-z0-9]{2,5}$/i.test(a.pathname) || cleanPath(a.pathname) === cleanPath(window.location.pathname)) { return; }
      getPage(a.href).catch(function () { });
      var i2 = isRoute(a.pathname) ? 0 : starIndex(a.pathname);
      if (i2 < 0) {
        if (STARS[here] && (gpuState < 0 || gpu && !(gpu.stars[STARS[here].id] && gpu.stars[STARS[here].id].N > 512))) { lowReady(STARS[here].id); }
        return;
      }
      fetchStar(SKY[i2]);
      if (!trip && !brewing.length && tier < 3) { backdrop(SKY[i2]); }
      if (reduceMQ.matches || tier >= 3 || !(alive || gpu)) { return; }
      keepers([SKY[i2]]).forEach(function (id) {
        var variants = id === 'ring' ? [gpu ? '-2' : '-c'] : GAS.test(id) ? gpu ? ['-1-s'] : ['-1-s', '-g-s'] : [gpu ? '-c-s' : skinOf(id) + '-s', '-g-s'];
        variants.forEach(function (x) { primeTexture(DIR + id + x + '.webp'); });
      });
    };
    document.addEventListener('mouseover', warm, { passive: true }); document.addEventListener('touchstart', warm, { passive: true }); document.addEventListener('focusin', warm);
    var path = window.location.pathname;
    window.addEventListener('popstate', function (e) {
      if (window.location.pathname === path) { return; } // 只是页内锚点
      go(window.location.href, { push: false, y: e.state && e.state.y });
    });
    // 栏目内部用 replaceState 切换路径，两种写入都不会触发 popstate。
    ['pushState', 'replaceState'].forEach(function (name) {
      var update = window.history[name];
      window.history[name] = function () {
        var result = update.apply(this, arguments);
        path = window.location.pathname;
        return result;
      };
    });
    window.addEventListener('popstate', function () { path = window.location.pathname; });
    window.addEventListener('scroll', function () { // 记住读到哪里，后退时回到原处
      scrollUntil = performance.now() + 140; clearTimeout(noteT); noteT = setTimeout(note, 250);
    }, { passive: true });
    // 飞行途中按 Esc：加速到站
    document.addEventListener('keydown', function (e) { if (trip && e.key === 'Escape') { trip.rush = true; } });
  }
  start();
}(window, document));

/*
 * 实时星球的后台线程：把星球表面的贴面（img/voyage/<名>-c.webp、-g.webp）贴到一颗真正的球上，逐像素算光照、起伏和自转。
 * 由 js/voyage.js 用 new Worker() 启动。计算部分是一小段 WebAssembly，源码在 scripts/voyage/live/（globe.c、ring.c），改完用同目录的 build.sh 重新生成本文件。
 */
(function () {
  'use strict';
  var ring = null, ex = null, slots = {}, brk = 0, free = [], oc = null, ox = null;
  function need(n) { var have = ex.memory.buffer.byteLength; if (n > have) { ex.memory.grow(Math.ceil((n - have) / 65536)); } }
  function alloc(n) { // 同样大小的地方反复用，不会越占越多
    for (var i = 0; i < free.length; i += 1) { if (free[i][1] === n) { return free.splice(i, 1)[0][0]; } }
    var p = (brk + 15) & ~15; need(p + n); brk = p + n; return p;
  }
  function sheet(w, h) { return new OffscreenCanvas(w, h); }
  function luts(kind) { // 灯光从暗到亮的颜色。kind：true 是冷光偏青的星球（天王星）；一组颜色是电台里自己带灯色的星球
    var hue = new Float32Array(ex.memory.buffer, ex.addr(3), 1028), i, k;
    var at = [0, .22, .42, .55, .70, .85, 1], col = kind && kind.length ? kind : (kind ? [[.03, .68, 1], [.06, .80, 1], [.45, .92, 1]] : [[.08, .34, 1], [.28, .68, 1], [.62, .88, 1]]).concat([[1, .92, .80], [1, .46, .12], [1, .30, .05], [1, .05, .03]]);
    for (i = 0; i <= 256; i += 1) { k = 0; while (k < 5 && i / 256 > at[k + 1]) { k += 1; } var t = Math.min(1, (i / 256 - at[k]) / (at[k + 1] - at[k])); for (var c = 0; c < 3; c += 1) { hue[i * 4 + c] = col[k][c] + (col[k + 1][c] - col[k][c]) * t; } }
  }
  function fetchBlob(url) { return fetch(url).then(function (r) { if (!r.ok) { throw new Error(url); } return r.blob(); }); }
  var hold = null, release = null; // 起飞那一下网页要换内容：贴面照样下载，解码等网页说换好了再开始，免得抢处理器。最多等半秒
  function pause(on) { if (on && !hold) { hold = new Promise(function (ok) { release = ok; }); setTimeout(release, 500); hold.then(function () { hold = null; }); } else if (!on && hold) { release(); } }
  var turn = Promise.resolve(); // 解码一张接一张，不一起上；和填贴面（line、bulk）是两条队，互不等
  function decode(b, s) { var job = turn.then(function () { return hold; }).then(function () { return s && s.dead ? null : createImageBitmap(b, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }); }); turn = job.catch(function () { }); return job; }
  var line = Promise.resolve(), bulk = Promise.resolve(), chan = new MessageChannel(), waiting = []; chan.port1.onmessage = function () { waiting.shift()(); };
  function breathe() { return new Promise(function (ok) { waiting.push(ok); chan.port2.postMessage(0); }); } // 让一下，先处理排在前面的出图请求
  function pour(s, im, N, map) { // 分条读出像素，填进球的贴面，条与条之间让出线程。map：[[图里的 y, 每块边长, 这一行放什么（3 列一组）], …]
    var H = 128, c = sheet(im.width, H), x = c.getContext('2d', { willReadFrequently: true }), size = im.width * H * 4, buf = alloc(size), w = im.width, jobs = []; x.globalCompositeOperation = 'copy';
    map.forEach(function (m) { for (var y = 0; y < m[1]; y += H) { jobs.push([m, y, Math.min(H, m[1] - y)]); } });
    function next() {
      for (var t0 = performance.now(); performance.now() - t0 < 14;) {
        var j = jobs.shift(); if (!j || s.dead) { free.push([buf, size]); im.close(); return null; }
        var m = j[0], y = j[1], h = j[2], n = m[1]; x.drawImage(im, 0, m[0] + y, w, h, 0, 0, w, h); new Uint8Array(ex.memory.buffer, buf, w * h * 4).set(x.getImageData(0, 0, w, h).data);
        for (var k = 0; k < m[2].length; k += 1) { ex.put(s.t, m[2][k][1], m[2][k][0], buf + (k * (n + n / 32) + n / 64) * 4, w * 4, y, h); }
      }
      return breathe().then(function () { return N > 512 ? line : null; }).then(next); // 大份的每填一条都让小份的先来
    }
    return Promise.resolve(next());
  }
  function load(m) {
    if (m.ring) { return loadRing(m); }
    if (slots[m.id]) { slots[m.id].dead = true; } var s = slots[m.id] = { N: m.N, t: 0, out: 0, size: 0, ra: m.ra, hue: m.glow || !!m.cyan };
    return Promise.all([fetchBlob(m.c), fetchBlob(m.g)]).then(function (q) {
      if (m.loadId && !s.dead) { postMessage({ decoding: m.id, loadId: m.loadId }); }
      var a = decode(q[0], s), b = decode(q[1], s), shut = function (im) { if (im) { im.close(); } }; b.catch(function () { });
      var big = m.N > 512, job = (big ? bulk : line).then(function () { return a; }).then(function (im) {
      if (s.dead || !im) { shut(im); b.then(shut); return; }
      var N = m.N, h = N / 2, F = [0, 1, 2], G = [3, 4, 5], row = function (what, f) { return f.map(function (k) { return [what, k]; }); };
      s.t = alloc(ex.texsize(N)); s.bytes = ex.texsize(N); ex.texinit(s.t, N);
      var P = N * 33 / 32, p = P / 2, e = N / 64, f = N / 128, both = function (w) { return row(w, F).concat(row(w, G)); }; // 每块四周有一圈边距
      return pour(s, im, N, [[e, N, row(0, F)], [P + e, N, row(0, G)]]).then(function () { return b; }).then(function (im) { return im && pour(s, im, N, [[e, N, row(2, F)], [P + e, N, row(2, G)], [2 * P + e, N, row(1, F)], [3 * P + e, N, row(1, G)], [4 * P + f, h, both(3)], [4 * P + p + f, h, both(4)], [5 * P + f, h, both(5)]]); }).then(function () { if (s.dead) { free.push([s.t, s.bytes]); return; } ex.finish(s.t, m.thr || 255); s.ready = true; postMessage({ ready: m.id, N: N }); });
      }), done = job.catch(function () { }); if (big) { bulk = done; } else { line = done; } return job; // 小份的一队、大份的一队，各自一份一份来
    });
  }
  /* 巨环：镜头不动时位置表只算一次，之后每帧只查贴面；镜头在动就每帧重算 */
  function loadRing(m) {
    return fetchBlob(m.c).then(function (b) { return decode(b); }).then(function (im) {
      var x = sheet(im.width, im.height).getContext('2d', { willReadFrequently: true }), w = im.width, h = im.height, b = alloc(w * h * 4); x.drawImage(im, 0, 0); im.close();
      new Uint8Array(ex.memory.buffer, b, w * h * 4).set(x.getImageData(0, 0, w, h).data); ring = { t: alloc(ex.rsize()) }; ex.rinit(ring.t); ex.rput(b, w * 4); free.push([b, w * h * 4]); slots[m.id] = { ready: true, ring: true }; postMessage({ ready: m.id, N: 0 });
    });
  }
  function drawRing(m) {
    var t0 = performance.now(), n = Math.min(m.size, 2048) & ~7, key = n + ':' + Array.prototype.join.call(m.par, ','), cap = 2048 * 2048; if (!ring.idx) { ring.idx = alloc(cap * 4); ring.cap = 0; }
    var want = Math.ceil(n * n * .62) + 64; if (ring.cap < want) { ring.cap = want; ring.rec = alloc(want * 16); } outBuf();
    if (ring.key !== key) { new Float32Array(ex.memory.buffer, ex.raddr(), m.par.length).set(m.par); ex.rgeo(ring.idx, ring.rec, n, ring.cap); ring.key = key; }
    var t1 = performance.now(); ex.rdraw(ring.idx, ring.rec, draw.out, n, Math.round(m.spin / 360 * 49152) % 49152 + 49152); var h = n >> 3;
    if (m.halo) { if (!ring.h) { ring.h = alloc(256 * 256 * 4); ring.tmp = alloc(256 * 256 * 12); } ex.halo(draw.out, n, ring.h, ring.tmp, h); ex.blend(draw.out, n, ring.h, h); }
    var b = paint(n, 0, n); postMessage({ id: m.id, tag: m.tag, bmp: b, ms: performance.now() - t0, geo: t1 - t0 }, [b]);
  }
  function outBuf() { if (!draw.out) { draw.out = alloc(2048 * 2048 * 4); } }
  function paint(n, y0, y1) { var h = y1 - y0; if (!oc || oc.width !== n || oc.height !== h) { oc = sheet(n, h); ox = oc.getContext('2d'); } ox.putImageData(new ImageData(new Uint8ClampedArray(ex.memory.buffer, draw.out + y0 * n * 4, n * h * 4), n, h), 0, 0); return oc.transferToImageBitmap(); }
  function drop(id) { var s = slots[id]; if (!s) { return; } s.dead = true; if (s.ready && s.t) { free.push([s.t, s.bytes]); } delete slots[id]; } // 还在填的那份由 pour 收尾时归还
  function draw(m) {
    var s = slots[m.id]; if (!s || !s.ready) { postMessage({ id: m.id, tag: m.tag, bmp: null }); return; }
    if (s.ring) { drawRing(m); return; }
    var t0 = performance.now(), n = Math.min(m.size, 2048); outBuf();
    new Float32Array(ex.memory.buffer, ex.addr(0), 64).set(m.par); if (s.ra && draw.ra !== m.id) { var B = new Float32Array(ex.memory.buffer, ex.addr(4), 1025), T = s.ra; for (var i = 0; i < 1025; i += 1) { var q = i / 1024 * (T.length - 3), k = Math.min(T.length - 4, Math.floor(q)); B[i] = T[2 + k] + (T[3 + k] - T[2 + k]) * (q - k); } draw.ra = m.id; }
    if (s.hue !== luts.now) { luts(s.hue); luts.now = s.hue; } var y0 = m.y0 || 0, y1 = m.y1 || n; ex.globe(s.t, draw.out, n, y0, y1); var b = paint(n, y0, y1); postMessage({ id: m.id, tag: m.tag, y: y0, bmp: b, ms: performance.now() - t0 }, [b]); // 几个线程各画一段，网页那边拼起来
  }
  var boot = WebAssembly.instantiate(Uint8Array.from(atob('@@WASM@@'), function (c) { return c.charCodeAt(0); })).then(function (r) { ex = r.instance.exports; brk = ex.memory.buffer.byteLength; luts(); });
  onmessage = function (e) {
    var m = e.data; boot.then(function () { if (m.op === 'load') { return load(m); } if (m.op === 'drop') { drop(m.id); } if (m.op === 'hold') { pause(m.on); } if (m.op === 'draw') { draw(m); } return null; }).catch(function (err) { postMessage({ fail: m.id || true, why: String(err) }); });
  };
}());

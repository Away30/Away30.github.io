/*
 * 留言板：别人的留言是一叠金属卡，后面的只露一条，点哪张，哪张就整张抽出来，回信在撕线下面。
 * 一张一站，按离地球的远近从月球排到冥王星，再从头来；星球是用纬线刻出来的，没有图片。
 * 写留言的凹槽在这叠卡的下面，寄出后变成一张卡升上去，排到最前面。
 * 由 js/pages.js 加载，打开留言板时调用；样式在 css/pages.css。没有脚本、样式没加载到时，看到的都是原页面。
 */
window.AwayBoard = (() => {
  'use strict';

  // 读取失败时只显示旧留言。凭据只放在 Worker。
  const WRITE = true;
  const ENDPOINT = 'https://away-board-test.1371266558.workers.dev/board';
  const LIMIT = 8;

  async function request(data, signal) {
    const controller = new AbortController(), cancel = () => controller.abort();
    const timer = setTimeout(cancel, data ? 12000 : 4000);
    signal.addEventListener('abort', cancel, { once: true });
    try {
      const response = await fetch(ENDPOINT, {
        method: data ? 'POST' : 'GET', signal: controller.signal, cache: 'no-store',
        headers: data ? { 'Content-Type': 'application/json' } : {},
        body: data ? JSON.stringify(data) : undefined, credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer'
      });
      if (response.status === 429) throw new Error('rate');
      if (response.status !== (data ? 202 : 200)) throw new Error('board');
      const result = await response.json();
      if (data && result.pending !== true) throw new Error('receipt');
      return result;
    } finally { clearTimeout(timer); signal.removeEventListener('abort', cancel); }
  }

  function approved({ messages, replies }) {
    // 只复制旧留言，收到的回信不能污染下一次换页的数据。
    const rows = OLD.map((m, i) => ({ ...m, id: 'old-' + (i + 1), re: m.re.slice() }));
    messages.forEach(({id, nick, text, date}) => rows.push({id, nick, text, date, re: []}));
    const byId = new Map(rows.map(m => [m.id, m]));
    replies.forEach(({parent, nick, text}) => {
      if (byId.has(parent)) byId.get(parent).re.push({nick, text});
    });
    return rows;
  }

  // 搬自改版前的留言（LeanCloud 停用时导出），只有昵称、日期和文字
  const OLD = [
    { nick: '福州首富', date: '2022.01.22', text: '还钱！', re: [{ nick: 'A.way', at: '@福州首富 ,', text: '笑死 😂说名字才能还啊' }] },
    { nick: '1', date: '2022.01.22', text: '骐宝我来了 😍', re: [{ nick: 'Away', at: '@1 ,', text: '嘿嘿' }] },
    { nick: 'aa', date: '2022.01.22', text: '留名留名', re: [] },
    { nick: 'Anonymous', date: '2022.03.31', text: '太酷啦！', re: [] }
  ];

  // ---------------------------------------------------------------- 刻线星球
  // 地形先算成表，转动时每帧只做投影和一次填色。
  // const o = ORB('mars', 半径, 像素比, 线数); o.draw(ctx, 转角, 光) 画在 o.size × o.size 的画布正中
  const ORB = (() => {
    const D = Math.PI / 180, cl = (v, a, b) => v < a ? a : v > b ? b : v, G = (x, w) => Math.exp(-x * x / (w * w));
    const SS = (a, b, x) => { x = cl((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };
    const nm = v => { const l = Math.hypot(...v) || 1; return v.map(q => q / l); };
    const V = (la, lo) => [Math.cos(la * D) * Math.sin(lo * D), Math.sin(la * D), Math.cos(la * D) * Math.cos(lo * D)];
    const WR = a => ((a + 180) % 360 + 360) % 360 - 180;

    // tilt 前倾，roll 侧倾，k 线粗，g 明暗过渡；d 疏密，w 起伏，cr 环形山，pit 陨石坑，ring 光环
    const KIND = {
      moon: { tilt: 12, roll: -10, k: .92, g: .8, pit: [[20, 30, 15], [-24, 14, 9], [-4, 62, 9], [46, 10, 8], [34, 66, 7], [10, 112, 14], [-30, 96, 9], [42, 132, 9], [-12, 146, 8], [24, 176, 9], [-18, 196, 14], [36, 214, 10], [10, 240, 8], [-24, 262, 12], [28, 276, 9], [24, 322, 9], [-8, 340, 7]] },
      mars: { tilt: 16, roll: 22, k: .95, g: .85, cr: [[24, 4, 12, -1], [13, 26, 6.5, -1], [1, 33, 6.5, -1], [-11, 40, 6.5, -1]], d: (la, lo) => (1 - .72 * G(la + 13 + 7 * Math.sin((lo - 58) * .05), 3.1) * SS(44, 50, lo) * SS(100, 84, lo)) * (1 + SS(70, 76, la) * .7) },
      jupiter: { tilt: 4, roll: -6, k: 1.05, g: .7, w: (la, lo) => { const a = G(lo - 24, 17), q = la + 22; return a * 8.5 * Math.sign(q || 1) * G(Math.abs(q) - 5, 9) * (Math.abs(q) < 3 ? Math.abs(q) / 3 : 1) + .7 * Math.sin(lo * .13963 + la * .7) * G(la - 4, 30); }, d: (la, lo) => { const b = .5 + .5 * Math.sin(la * .27 + 1.1) + .28 * Math.sin(la * .61); return (.34 + .66 * cl(b, 0, 1)) * (1 - .96 * G(Math.hypot((lo - 24) / 15.5, (la + 22) / 8.2), .86)); }, spot: [-22, 24, 14, 7] },
      saturn: { tilt: 19, roll: 18, k: .98, g: .75, d: la => .72 + .28 * Math.sin(la * .35), ring: [[1.28, 1.5, 2, .5], [1.55, 1.93, 4, .85], [2.02, 2.26, 3, .62]] },
      uranus: { tilt: 17, roll: 93, k: .8, g: .9, ring: [[1.62, 1.66, 1, .5], [1.86, 1.9, 1, .66], [2.0, 2.04, 1, .42]] },
      neptune: { tilt: 10, roll: -24, k: .78, g: .9, w: (la, lo) => { const a = G(lo - 18, 20), q = la + 16; return a * 7 * Math.sign(q || 1) * G(Math.abs(q) - 5, 9) * (Math.abs(q) < 3 ? Math.abs(q) / 3 : 1) + .9 * Math.sin(lo * .069813 + la * .05) * Math.cos(la * D); }, d: (la, lo) => (1 - .94 * G(Math.hypot((lo - 18) / 17, (la + 16) / 8), .82)) * (1 + .8 * G(la + 30 - 3 * Math.sin(lo * .05), 2.6) * G(lo - 16, 26) + .6 * G(la - 30, 2.4) * G(lo - 34, 26)) },
      pluto: { tilt: 8, roll: -14, k: .62, g: .95, cr: [[46, -14, 10, .5], [-46, 14, 10, .5]], d: (la, lo) => { const x = (lo - 26) / 31, y = (la - 3) / 31 + .1, h = Math.pow(x * x + y * y - .5, 3) - x * x * y * y * y * 1.9; return .62 + .8 * SS(.02, -.03, h); } }
    };
    // 照亮后的颜色 / 背光的颜色
    const COL = { moon: ['#eaf1f3', '#8b9ca5'], mars: ['#ffb692', '#c0653b'], jupiter: ['#f9d49e', '#b47f45'], saturn: ['#f6e1ae', '#ad8a50'], uranus: ['#bdf4ee', '#4f9f9a'], neptune: ['#c6d8ff', '#5a7ecd'], pluto: ['#f3e6da', '#a08b7c'] };
    const J = 144, DJ = 360 / J, tables = {};

    function table(n, N) {
      const id = n + N; if (tables[id]) return tables[id];
      const p = KIND[n], st = 180 / N, warp = new Float32Array(N * (J + 1)), dens = new Float32Array(N * (J + 1)), se = p.cr && new Float32Array(N * (J + 1)), sn = p.cr && new Float32Array(N * (J + 1));
      const cr = (p.cr || []).map(q => ({ c: V(q[0], q[1]), a: q[2] * D, s: q[3] }));
      for (let i = 0; i < N; i++) {
        const la = -90 + st * (i + .5), row = [];
        for (let j = 0; j <= J; j++) {
          const lo = WR(j * DJ), o = i * (J + 1) + j, U = V(la, lo), E = [Math.cos(lo * D), 0, -Math.sin(lo * D)], R = [-Math.sin(la * D) * Math.sin(lo * D), Math.cos(la * D), -Math.sin(la * D) * Math.cos(lo * D)];
          let w = p.w ? p.w(la, lo) : 0, e = 0, r = 0;
          for (const k of cr) {
            const dt = U[0] * k.c[0] + U[1] * k.c[1] + U[2] * k.c[2], de = Math.acos(cl(dt, -1, 1)), x = de / k.a; if (x > 2) continue;
            w += k.a / D * (k.s < 0 ? .34 * Math.exp(-x * x * 1.7) : k.s * (-.2 * Math.exp(-Math.pow(x / .8, 4)) + .16 * Math.exp(-Math.pow((x - 1.05) / .26, 2))));
            if (x > 1.9) continue;
            const t = nm(U.map((u, m) => u - k.c[m] * dt)), h = k.s < 0 ? -1.5 * x * Math.exp(-x * x * 1.6) : k.s * (1.55 * x * x * Math.exp(-Math.pow(x / .98, 6)) - 1.15 * Math.exp(-Math.pow((x - 1.12) / .24, 2)));
            e -= h * (t[0] * E[0] + t[2] * E[2]); r -= h * (t[0] * R[0] + t[1] * R[1] + t[2] * R[2]);
          }
          warp[o] = w * D; row.push(p.d ? p.d(la, lo) : 1); if (se) { se[o] = e; sn[o] = r; }
        }
        for (let j = 0; j <= J; j++) dens[i * (J + 1) + j] = (row[(j + J - 1) % J] + 2 * row[j] + row[(j + 1) % J]) / 4;
      }
      return tables[id] = { warp, dens, se, sn };
    }

    return function (n, R, k, N) {
      const p = KIND[n], st = 180 / N, T = p.tilt * D, W = p.roll * D, cT = Math.cos(T), sT = Math.sin(T), cR = Math.cos(W), sR = Math.sin(W);
      // 球面坐标 → 画面：x = U·X，y = U·Y，z = U·Z
      const X = [cR, -cT * sR, sT * sR], Y = [sR, cT * cR, -sT * cR], Z = [0, sT, cT];
      const half = R * (p.ring ? p.ring[p.ring.length - 1][1] + .05 : 1.04) + 1.5, c0 = half * k, RK = R * k, rings = {};
      const at = (la, lo) => { const u = V(la, lo); return [u[0] * X[0] + u[1] * X[1] + u[2] * X[2], u[0] * Y[0] + u[1] * Y[1] + u[2] * Y[2], u[1] * Z[1] + u[2] * Z[2]]; };

      // 一圈圈纬线。thin 给定时整颗都画成一样细（坑底用）
      function rows(spin, l, thin) {
        const tb = table(n, N), P = new Path2D(), lp = [0, 1, 2].map(i => l[0] * X[i] + l[1] * Y[i] + l[2] * Z[i]), h0 = st / 2 * D, up = [], dn = [];
        for (let i = 0; i < N; i++) {
          const la = (-90 + st * (i + .5)) * D, sl = Math.sin(la), c = Math.cos(la), tt = Math.tan(la) * Math.tan(T); if (tt <= -1) continue;
          const E = tt >= 1 ? 180 : Math.acos(-tt) / D - .05, M = Math.max(24, Math.round(E * .5 * Math.max(.6, c)) + 8), o = i * (J + 1); let m = 0;
          const flush = () => { if (m > 2) { P.moveTo(up[0], up[1]); for (let q = 1; q < m; q++) P.lineTo(up[2 * q], up[2 * q + 1]); for (let q = m - 1; q >= 0; q--) P.lineTo(dn[2 * q], dn[2 * q + 1]); P.closePath(); } m = 0; };
          for (let j = 0; j <= M; j++) {
            const lo = -E + 2 * E * j / M, s = Math.sin(lo * D), q = Math.cos(lo * D); let f = ((lo + spin) % 360 + 360) % 360 / DJ; const a = Math.min(J - 1, f | 0); f -= a;
            const w = tb.warp[o + a] * (1 - f) + tb.warp[o + a + 1] * f, ux = c * s, uz = c * q, nx = -sl * s, nz = -sl * q; let L = lp[0] * ux + lp[1] * sl + lp[2] * uz;
            if (tb.se) { const e = tb.se[o + a] * (1 - f) + tb.se[o + a + 1] * f, r = tb.sn[o + a] * (1 - f) + tb.sn[o + a + 1] * f; if (e || r) L = (L + e * (lp[0] * q - lp[2] * s) + r * (lp[0] * nx + lp[1] * c + lp[2] * nz)) / Math.sqrt(1 + e * e + r * r); }
            let d = thin || (L <= 0 ? 0 : Math.min(.84, p.k * Math.pow(L, p.g) * (tb.dens[o + a] * (1 - f) + tb.dens[o + a + 1] * f)));
            const x0 = ux * X[0] + sl * X[1] + uz * X[2], y0 = ux * Y[0] + sl * Y[1] + uz * Y[2], x1 = nx * X[0] + c * X[1] + nz * X[2], y1 = nx * Y[0] + c * Y[1] + nz * Y[2];
            const put = (b, z) => { const s1 = Math.sin(z), c1 = Math.cos(z); b[2 * m] = c0 + (x0 * c1 + x1 * s1) * RK; b[2 * m + 1] = c0 - (y0 * c1 + y1 * s1) * RK; };
            if (d < .035) { if (m) { put(up, w); put(dn, w); m++; } flush(); continue; }
            put(up, w + h0 * d); put(dn, w - h0 * d); m++;
          }
          flush();
        }
        return P;
      }
      function ring(l, fill) {
        const id = l.map(v => v.toFixed(2)).join(); if (rings[id]) return rings[id];
        const cv = document.createElement('canvas'), c = cv.getContext('2d'), RP = (r, t) => { const q = [r * Math.sin(t), 0, r * Math.cos(t)]; return [c0 + (q[0] * X[0] + q[2] * X[2]) * RK, c0 - (q[0] * Y[0] + q[2] * Y[2]) * RK, q[2] * Z[2], q]; };
        cv.width = cv.height = Math.ceil(c0 * 2); c.strokeStyle = fill; const lw = [0, 1, 2].map(i => l[0] * X[i] + l[1] * Y[i] + l[2] * Z[i]);
        for (const [a, b, m, d] of p.ring) for (let i = 0; i < m; i++) {
          const r0 = a + (b - a) * (i + .5) / m, gw = (b - a) / m; let prev = null;
          for (let t = 0; t <= 360; t += 1.5) {
            const q = RP(r0, t * D), dx = (q[0] - c0) / RK, dy = (q[1] - c0) / RK, ok = q[2] >= 0 || Math.hypot(dx, dy) > 1;
            if (prev && ok) {
              const v = q[3], h = v[0] * lw[0] + v[2] * lw[2], sh = h > 0 ? 1 : .5 + .5 * SS(.9, 1.1, Math.hypot(v[0] - lw[0] * h, lw[1] * h, v[2] - lw[2] * h)), tw = Math.hypot(q[0] - prev[0], q[1] - prev[1]), q2 = RP(r0 + gw, t * D), gap = Math.abs((q2[0] - q[0]) * (q[1] - prev[1]) - (q2[1] - q[1]) * (q[0] - prev[0])) / (tw || 1);
              c.lineWidth = Math.max(.55 * k, gap * d * sh * .92); c.beginPath(); c.moveTo(prev[0], prev[1]); c.lineTo(q[0] + (q[0] - prev[0]) * .08, q[1] + (q[1] - prev[1]) * .08); c.stroke();
            }
            prev = ok ? q : null;
          }
        }
        const cut = new Path2D(); if (n === 'saturn') { const I = p.ring[0][0] - .05, O = p.ring[p.ring.length - 1][1] + .04; for (let t = -90; t <= 90; t += 3) { const q = RP(O, t * D); t > -90 ? cut.lineTo(q[0], q[1]) : cut.moveTo(q[0], q[1]); } for (let t = 90; t >= -90; t -= 3) { const q = RP(I, t * D); cut.lineTo(q[0], q[1]); } cut.closePath(); }
        return rings[id] = { cv, cut };
      }
      function draw(c, spin, light) {
        const l = nm(light), S = c.canvas.width; c.setTransform(1, 0, 0, 1, 0, 0); c.globalCompositeOperation = 'source-over'; c.clearRect(0, 0, S, S);
        const gx = c0 + RK * l[0] * .8, gy = c0 - RK * l[1] * .8, fill = c.createRadialGradient(gx, gy, 0, gx, gy, RK * 2.1); fill.addColorStop(0, '#fff'); fill.addColorStop(.36, COL[n][0]); fill.addColorStop(1, COL[n][1]);
        const P = rows(spin, l);
        // 先在上沿压一道暗边，像刻进金属里，再填亮的
        c.globalAlpha = .5; c.fillStyle = '#000'; c.translate(0, -k * .9); c.fill(P); c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = 1; c.fillStyle = fill; c.fill(P);
        if (p.pit) {
          const rim = new Path2D(), cup = new Path2D(), floor = new Path2D(); let any = 0;
          for (const h of p.pit) {
            const e = at(h[0], h[1] - spin); if (e[2] < .3) continue; const li = e[0] * l[0] + e[1] * l[1] + e[2] * l[2]; if (li < .28) continue; any = 1;
            const a = h[2] * D, r = Math.sin(a) * RK, x = c0 + e[0] * Math.cos(a) * RK, y = c0 - e[1] * Math.cos(a) * RK, g = Math.atan2(-e[1], e[0]), t = nm([l[0] - e[0] * li, l[1] - e[1] * li, 0]), sx = t[0] * a * RK * .42, sy = -t[1] * a * RK * .42;
            rim.moveTo(x, y); rim.ellipse(x, y, r * 1.12 * e[2], r * 1.12, g, 0, 6.2832); rim.closePath(); cup.moveTo(x, y); cup.ellipse(x, y, r * e[2], r, g, 0, 6.2832); cup.closePath(); floor.moveTo(x + sx, y + sy); floor.ellipse(x + sx, y + sy, r * e[2], r, g, 0, 6.2832); floor.closePath();
          }
          if (any) { c.globalCompositeOperation = 'destination-out'; c.fill(rim); c.globalCompositeOperation = 'source-over'; c.fill(cup); c.globalCompositeOperation = 'destination-out'; c.fill(floor); c.globalCompositeOperation = 'source-over'; c.save(); c.clip(cup); c.clip(floor); c.fill(rows(spin, l, .22 + .3 * SS(.55, .9, l[2]))); c.restore(); }
        }
        if (p.spot && at(p.spot[0], p.spot[1] - spin)[2] > .22) { const [a, b, ra, rb] = p.spot; c.strokeStyle = fill; c.lineWidth = Math.max(k * .8, RK * .014); for (const f of [.95, .5]) { c.beginPath(); for (let t = 0; t <= 360; t += 12) { const q = at(a + rb * f * Math.sin(t * D), b - spin + ra * f * Math.cos(t * D)); c.lineTo(c0 + q[0] * RK, c0 - q[1] * RK); } c.closePath(); c.stroke(); } }
        if (p.ring) { const g = ring(l, fill); if (n === 'saturn') { c.globalCompositeOperation = 'destination-out'; c.fill(g.cut); c.globalCompositeOperation = 'source-over'; } c.drawImage(g.cv, 0, 0); }
      }
      return { size: half * 2, half, px: Math.ceil(c0 * 2), draw };
    };
  })();

  // ---------------------------------------------------------------- 一叠卡和凹槽
  // opt.write 要不要写留言的地方；nav 顶栏多高；still 不要动画；manual 自己喂每一帧（录屏、检查用）；today 指定日期
  function make(host, DATA, opt) {
    opt = opt || {};
    let write = opt.write !== false;
    const off = new AbortController(), any = { passive: true, signal: off.signal };
    const SEQ = [['moon', '月球', '38 万公里'], ['mars', '火星', '0.78 亿公里'], ['jupiter', '木星', '6.28 亿公里'], ['saturn', '土星', '12.8 亿公里'], ['uranus', '天王星', '27.2 亿公里'], ['neptune', '海王星', '43.5 亿公里'], ['pluto', '冥王星', '57.6 亿公里']];
    const HI = { moon: '222,236,243', mars: '255,176,134', jupiter: '255,205,150', saturn: '255,222,172', uranus: '176,240,232', neptune: '176,198,255', pluto: '244,226,208' };
    const LINES = { moon: 26, mars: 26, jupiter: 26, saturn: 18, uranus: 18, neptune: 26, pluto: 28 }, REST = { moon: -16, mars: 6, jupiter: 0, saturn: 0, uranus: 0, neptune: 4, pluto: 0 }, TURN = 130;
    const WAVE = 1.5; // 波浪有多宽：1 只动一张，1.5 连带旁边的
    const DIM = [.74, .42, .42], LIT = [.36, .46, .81];
    const can = !!document.createElement('canvas').getContext('2d'); // 没有画布就不画金属面和星球，字照样看得到
    const still = opt.still != null ? opt.still : matchMedia('(prefers-reduced-motion:reduce)').matches;

    // ---- 小工具 ----
    const el = h => { const t = document.createElement('template'); t.innerHTML = h.trim(); return t.content.firstElementChild; };
    const esc = s => String(s).replace(/[<>&"]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c]));
    const tx = s => esc(s).replace(/\p{Extended_Pictographic}/gu, '<span class="pk-em">$&</span>');
    const cl = (v, a, b) => v < a ? a : v > b ? b : v, mix = (a, b, t) => a + (b - a) * t, ss = (a, b, x) => { x = cl((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };
    // 临界阻尼：从哪儿停下就从哪儿接着走，不回弹
    const sm = (x, f) => ({ x, v: 0, t: x, w: 6.28318 * f }), calm = (q, e) => Math.abs(q.x - q.t) < e && Math.abs(q.v) < e * 9;
    const go = (q, dt) => { if (still) { q.x = q.t; q.v = 0; return; } const d = q.x - q.t, j = q.v + q.w * d, e = Math.exp(-q.w * dt); q.x = q.t + (d + j * dt) * e; q.v = (q.v - j * q.w * dt) * e; };
    const put = (n, x, y, s) => { n.style.transform = s == null ? `translate3d(${x.toFixed(3)}px,${y.toFixed(3)}px,0)` : `translate3d(${x.toFixed(2)}px,${y.toFixed(2)}px,0) scale(${s.toFixed(4)})`; };
    // 停下的那一帧对齐到整像素，字才清楚
    const px = v => Math.round(v * dpr) / dpr;
    const op = (n, v) => { const s = cl(v, 0, 1).toFixed(3); if (n._o !== s) { n._o = s; n.style.opacity = s; } };
    const see = (n, v, on, keep) => { op(n, v); n.style.visibility = v > .001 || keep ? '' : 'hidden'; n.style.pointerEvents = on ? 'auto' : 'none'; }; // 看不见的时候也点不到、按 Tab 也走不到；keep：正要出来，光标已经在里面了

    // ---- 尺寸。w 是凹槽的高 ----
    let ph = false, W = 0, S = null, dpr = 1;
    const size = () => ph
      ? { pad: 16, s: 58, F: 148, tail: 46, gap: 8, w: 168, e: 12, f1: 22, m0: .773, m0y: 9, m1y: 16, mwy: 14, nmy: 33.5, nms: .93, tms: .96, nb: 49, tb: 28, r: 50, rs: 25, ru: 30, rw: 42, rws: 22, rwu: 27 }
      : { pad: 24, s: 62, F: 152, tail: 46, gap: 8, w: 152, e: 18, f1: 26, m0: .7, m0y: 9, m1y: 18, mwy: 17, nmy: 34, nms: .95, tms: .97, nb: 54, tb: 31, r: 62, rs: 37, ru: 40, rw: 54, rws: 32, rwu: 34 };
    const ringed = n => n === 'saturn' || n === 'uranus', radius = n => n === 'saturn' ? S.rs : n === 'uranus' ? S.ru : S.r, radiusW = n => n === 'saturn' ? S.rws : n === 'uranus' ? S.rwu : S.rw;
    const spot = () => ph ? [W - 46, 58] : [W * .75, S.w * .5]; // 星球在凹槽里的位置

    // ---- 贴图：拉丝金属面、反光。只在尺寸变了以后画一次 ----
    const art = {}; let due = 0, ready = null; // due：还有几张没转好
    function noise() { let q = 7; return () => (q = q * 16807 % 2147483647) / 2147483647; }
    // 转成图片、解好码才换上去，不会闪一下空的
    function toUrl(cv, key, done) {
      due++; cv.toBlob(async b => {
        if (b && !off.signal.aborted) { const old = art[key], u = art[key] = URL.createObjectURL(b), im = new Image(); im.src = u; try { await im.decode(); } catch (e) { /* 解不开就直接用 */ } if (art[key] === u && !off.signal.aborted) done(u); if (old) URL.revokeObjectURL(old); }
        if (!--due && ready) ready();
      }, 'image/png');
    }
    function metal() {
      if (!can) return; const h = S.F + S.tail + S.gap + 60, k = Math.min(2, dpr), cv = document.createElement('canvas'), g = cv.getContext('2d'), rnd = noise(); cv.width = Math.round(W * k); cv.height = Math.round(h * k);
      const q = g.createLinearGradient(0, 0, cv.width, cv.height * 1.3); [[0, '#39434b'], [.26, '#2c353d'], [.5, '#414b54'], [.74, '#2c343b'], [1, '#20272c']].forEach(c => q.addColorStop(...c)); g.fillStyle = q; g.fillRect(0, 0, cv.width, cv.height);
      for (let y = 0; y < cv.height; y++) { const b = (rnd() - .5) * .07; let x = -rnd() * 300 * k; while (x < cv.width) { const l = (80 + rnd() * 520) * k, a = b + (rnd() - .5) * .06; g.fillStyle = a > 0 ? `rgba(255,255,255,${a.toFixed(3)})` : `rgba(0,0,0,${(-a * 1.7).toFixed(3)})`; g.fillRect(x, y, l, 1); x += l; } }
      const v = g.createLinearGradient(0, 0, 0, cv.height); v.addColorStop(0, 'rgba(255,255,255,.07)'); v.addColorStop(.35, 'rgba(255,255,255,0)'); v.addColorStop(1, 'rgba(0,0,0,.3)'); g.fillStyle = v; g.fillRect(0, 0, cv.width, cv.height);
      toUrl(cv, 'metal', u => host.style.setProperty('--metal', `url(${u})`));
    }
    function glow(n, set) {
      if (!can) return; const key = 'glow-' + n; if (art[key]) { set(art[key]); return; }
      const w = 560, h = 280, cv = document.createElement('canvas'), g = cv.getContext('2d'), rnd = noise(); cv.width = w; cv.height = h; g.translate(w / 2, h * .42); g.scale(1, .62);
      const q = g.createRadialGradient(0, 0, 0, 0, 0, w / 2); [[0, .62], [.22, .4], [.5, .15], [.8, .03], [1, 0]].forEach(c => q.addColorStop(c[0], `rgba(${HI[n]},${c[1]})`)); g.fillStyle = q; g.fillRect(-w, -h * 2, w * 2, h * 4);
      // 反光也顺着拉丝走
      g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'destination-out'; for (let y = 0; y < h; y++) { g.fillStyle = `rgba(0,0,0,${(rnd() * rnd() * .55).toFixed(3)})`; g.fillRect(0, y, w, 1); }
      toUrl(cv, key, set);
    }

    // ---- 搭骨架 ----
    // win 裁掉插在卡槽里的那半截；sky 不裁，正在升上去的那张放在这里；rack 装着它们和卡槽
    const win = el('<div class="pk-win"></div>'), pile = el('<div class="pk"></div>'), sky = el('<div class="pk-sky"></div>'), slot = el('<i class="pk-slot"><b></b></i>'), rack = el('<div class="pk-rack"></div>'), head = el('<p class="pk-hd">留言<b></b></p>'), PL = '<canvas class="pk-pl"></canvas><span class="pk-sun"><canvas></canvas></span>';
    function globe(c, R) { // 一颗星球：暗的一面、亮的一面
      if (!can) { c.h = R; return; } const k = Math.min(3, Math.max(1.5, dpr)), id = [c.n, R, k].join(); if (c.pid === id) return; c.pid = id; c.orb = ORB(c.n, R, k, ph && R > 40 ? LINES[c.n] - 4 : LINES[c.n]);
      const h = c.h = c.orb.half; for (const v of [c.$dim, c.$lit, c.$gh]) if (v) { v.width = v.height = c.orb.px; v.style.width = v.style.height = c.orb.size + 'px'; }
      for (const v of [c.$dim, c.$sun, c.$gh]) if (v) v.style.margin = `${-h}px 0 0 ${-h}px`; c.$sun.style.width = c.$sun.style.height = 2 * h + 'px'; c.dimA = c.litA = null; face(c, 1);
    }
    // 角度变了才重画；暗的那面被盖住以后就不画了
    function face(c, dim) {
      if (c.cold || !c.orb) return; const r = c.rot.x; if (c.litA !== r) { c.litA = r; c.orb.draw(c.$lit.getContext('2d'), r, LIT); }
      if (dim && c.dimA !== r) { c.dimA = r; c.orb.draw(c.$dim.getContext('2d'), r, DIM); if (c.$gh) c.orb.draw(c.$gh.getContext('2d'), r, DIM); }
    }
    const light = c => glow(c.n, u => { c.$lt.style.backgroundImage = `url(${u})`; });
    const line = q => `<span${q.wait ? ' class="pk-g"' : ''}><b>${esc(q.nick)}</b>${q.at ? `<i>${esc(q.at)}</i>` : ''}${tx(q.text)}${q.wait ? '<small>待审核</small>' : ''}</span>`;
    const rep = (d, n) => d.wait ? '<b>待审核</b>' : (d.re || []).slice(0, n).map(line).join('<br>');
    function addReply(c) {
      c.$in.insertAdjacentHTML('beforeend', '<button type="button" class="pk-ask">回一句</button><div class="pk-rf"><input placeholder="名字" aria-label="你的名字" data-limit="16"><input placeholder="回一句" aria-label="回一句" data-limit="60"><button type="button">寄</button></div>');
      c.$ask = c.$in.querySelector('.pk-ask');
      c.$rf = c.$in.querySelector('.pk-rf');
    }
    function card(d, i) {
      const n = SEQ[i % 7], c = { d, n: n[0], o: sm(0, 1.75), ask: sm(0, 2), rot: sm(REST[n[0]], .88), tin: 1, tp: null, post: null, top: 0, cold: true };
      c.root = el(`<div class="pk-c" tabindex="0" role="button" aria-expanded="false" style="--hi:${HI[n[0]]}"><div class="pk-in"><i class="pk-lt"></i>${PL}<div class="pk-tail"></div><div class="pk-tear"><i></i></div><i class="pk-spark"></i><i class="pk-glint"></i><p class="pk-a pk-msg">${tx(d.text)}</p><p class="pk-a pk-msg pk-one" aria-hidden="true">${tx(d.text)}</p><b class="pk-a pk-nm">${esc(d.nick)}</b><time class="pk-a pk-tm">${esc(d.date)}<em>${n[1]}<span> ${n[2]}</span></em></time><p class="pk-a pk-rp pk-r0" aria-hidden="true">${rep(d, 1)}</p><div class="pk-r1"><p class="pk-rp">${rep(d)}</p></div><i class="pk-dm"></i><i class="pk-hot"></i></div></div>`);
      for (const [k, q] of [['in', '.pk-in'], ['lt', '.pk-lt'], ['dim', '.pk-pl'], ['sun', '.pk-sun'], ['lit', '.pk-sun canvas'], ['dm', '.pk-dm'], ['hot', '.pk-hot'], ['msg', '.pk-msg'], ['one', '.pk-one'], ['nm', '.pk-nm'], ['tm', '.pk-tm'], ['em', '.pk-tm em'], ['km', '.pk-tm span'], ['r0', '.pk-r0'], ['r1', '.pk-r1'], ['tail', '.pk-tail'], ['tear', '.pk-tear'], ['spark', '.pk-spark'], ['glint', '.pk-glint']]) c['$' + k] = c.root.querySelector(q);
      if (write) addReply(c);
      const m = n[2].match(/^([\d.]+)(.*)$/); c.km = +m[1]; c.kd = (m[1].split('.')[1] || '').length; c.ku = m[2]; return c;
    }
    // 写留言的凹槽。on 被指着或正在写；cut 星球刻到哪儿了（写几个字刻几条线）；rd 都填好了，可以寄
    const wr = { root: el(`<form class="pk-w" novalidate><div class="pk-bed"><canvas class="pk-pl pk-gh"></canvas>${PL}<i class="pk-cut"></i><i class="pk-lip"></i></div><textarea id="pk-say" placeholder="想说的话" aria-label="想说的话" data-limit="120"></textarea><input id="pk-name" autocomplete="nickname" placeholder="你的名字（不用登录）" aria-label="你的名字" data-limit="16"><p class="pk-to"></p><button class="pk-go" type="submit">寄出</button></form>`), press: sm(1, 5), on: sm(0, 2.3), lx: sm(.75, 2.2), cut: sm(0, 2.4), rd: sm(0, 1.6), rot: sm(0, .88), hov: false, busy: false };
    for (const [k, q] of [['gh', '.pk-gh'], ['dim', '.pk-pl:not(.pk-gh)'], ['sun', '.pk-sun'], ['lit', '.pk-sun canvas'], ['cut', '.pk-cut'], ['lip', '.pk-lip'], ['ta', 'textarea'], ['who', 'input'], ['to', '.pk-to'], ['go', '.pk-go']]) wr['$' + k] = wr.root.querySelector(q);
    const station = i => { const n = SEQ[i % 7]; wr.n = n[0]; wr.root.style.setProperty('--hi', HI[n[0]]); wr.rot = sm(REST[n[0]], .88); wr.pid = ''; globe(wr, radiusW(wr.n)); wr.$to.textContent = `下一站 ${n[1]} ${n[2]}`; };
    host.classList.add('pk-host'); win.append(pile); rack.append(win, sky, slot); host.append(head, rack); if (!write) host.classList.add('pk-look');

    // ---- 量尺寸：短的一行到底；长的条上截一行，抽出来换行、字小一点，再长就把卡加高 ----
    const FS = () => ph ? [18, 16, 15] : [22, 19, 17], FW = () => ph ? [18, 16] : [20, 17, 15], room = () => W - S.pad - (ph ? 116 : 186);
    function measure(c) {
      globe(c, radius(c.n)); const m = c.$msg.style, P = S.pad, ring = ringed(c.n), edge = W - (ph ? (ring ? 74 : 92) : (ring ? 118 : 150));
      c.F = S.F; c.f1 = S.f1; m.whiteSpace = 'nowrap'; m.width = 'auto'; m.fontSize = S.f1 + 'px'; c.mw = c.$msg.offsetWidth; c.long = c.mw > room();
      if (c.long) { m.whiteSpace = 'normal'; m.width = room() + 'px'; const low = ph ? 62 : 66; let h = 0; for (const f of FS()) { c.f1 = f; m.fontSize = f + 'px'; h = c.$msg.offsetHeight; if (h <= S.F - S.m1y - low) break; } c.F = Math.max(S.F, Math.ceil(S.m1y + h + low)); }
      c.$one.style.fontSize = S.f1 * S.m0 + 'px'; c.$one.style.maxWidth = edge - P + 'px'; c.sw = c.long ? c.$one.offsetWidth : c.mw * S.m0;
      const left = edge - (P + c.sw + (ph ? 12 : 18)); c.$r0.style.maxWidth = Math.max(0, left) + 'px'; c.r0ok = left > 70; const r1 = c.$r1.firstElementChild; r1.style.maxWidth = W - P - (ph ? 74 : 110) + 'px';
      c.nw = c.$nm.offsetWidth; { const t0 = P + c.nw * S.nms + (ph ? 9 : 12), end = W - (ph ? (ring ? 70 : 96) : (ring ? 152 : 158)), wa = c.$tm.offsetWidth * S.tms, wk = c.$km.offsetWidth * S.tms, we = (c.$em.offsetWidth + (ph ? 10 : 13)) * S.tms; c.lvl = t0 + wa <= end ? 3 : t0 + wa - wk <= end ? 2 : t0 + wa - we <= end ? 1 : 0; } c.rh = (c.d.re && c.d.re.length) || c.d.wait ? r1.offsetHeight : 0; c.tail = Math.max(S.tail, c.rh ? c.rh + 24 : 0);
      c.$tail.style.top = c.$tear.style.top = c.F + 'px'; c.$spark.style.top = c.F + 'px'; c.$r1.style.top = c.F + (c.tail + S.gap - c.rh) / 2 + 'px'; if (write) { c.$ask.style.top = c.F + (c.tail + S.gap - 40) / 2 + 'px'; c.$rf.style.top = c.F + c.tail + 3 + 'px'; } c.root.style.height = c.F + c.tail + S.gap + 60 + 'px';
    }
    // 写的时候每行多宽、在哪儿换行，跟寄出后的卡片一致
    function fitTa() { const fs = FW(), f1 = FS(); for (let i = 0; i < fs.length; i++) { wr.tf = fs[i]; wr.$ta.style.fontSize = fs[i] + 'px'; wr.$ta.style.width = Math.ceil(room() * fs[i] / f1[i]) + 1 + 'px'; if (wr.$ta.scrollHeight <= wr.$ta.clientHeight + 2) break; } }
    function typed() { fitTa(); const n = [...wr.$ta.value.trim()].length, ok = n > 0 && !!wr.$who.value.trim(); if (ok && !wr.rd.t) wr.rot.t += 50; wr.rd.t = ok ? 1 : 0; wr.cut.t = ok ? 1 : Math.min(.9, n / 8); wake(); }

    // ---- 状态 ----
    const cards = [], p = sm(0, 2.7), a = sm(0, 2.3), lx = sm(.7, 2.2), Hq = sm(0, 1.8), ptr = { on: false, x: 0, y: 0 }, line0 = []; let open = -1, key = -1, press = -1, clock = 0, fly = null, up = null, hot = false; const acts = [];
    const full = c => c.F + c.tail + c.ask.x * 48;
    // 不算悬停时每张的上沿，用来判断鼠标指着谁（悬停只会让那张露得更多，指向不会来回跳）
    function rest() { let y = 0; line0.length = 0; cards.forEach((c, i) => { line0.push(y); y += i === open ? c.F + c.tail + c.ask.t * 48 + S.gap : S.s; }); line0.push(y); return y; }
    function aim() { Hq.t = rest(); cards.forEach((c, i) => { c.o.t = i === open ? 1 : 0; }); point(); wake(); }
    // 指向：鼠标 > 手指 > 键盘
    function point() {
      const n = cards.length - 1; let i = -1;
      if (ptr.on) { const y = ptr.y; i = n; while (i > 0 && y < line0[i]) i--; let q = i; const top = line0[i], bot = line0[i + 1], m = Math.min(17, (bot - top) * .28); if (i > 0 && y - top < m) q = i - .5 + (y - top) / m * .5; else if (i < n && bot - y < m) q = i + .5 - (bot - y) / m * .5; i = cl(q, 0, n); }
      else if (press >= 0) i = press; else if (key >= 0) i = key;
      if (i < 0) { a.t = 0; } else { if (a.x < .04 && a.t === 0) { p.x = i; p.v = 0; } p.t = i; a.t = 1; } if (ptr.on) lx.t = cl(ptr.x / W, .02, .98); else lx.t = .7;
      wr.on.t = wr.hov || wr.root.contains(document.activeElement) ? 1 : 0;
    }

    // ---- 每一帧 ----
    function step(ms) {
      const dt = Math.min(64, ms) / 1000; clock += ms; const n = cards.length;
      for (const q of [p, a, lx, Hq, wr.press, wr.on, wr.lx, wr.cut, wr.rd, wr.rot]) go(q, dt); if (fly) go(fly.post, dt); for (const c of cards) { go(c.o, dt); go(c.ask, dt); go(c.rot, dt); }
      for (let i = 0; i < acts.length; i++) { const r = acts[i], u = cl((clock - r.t) / r.d, 0, 1); if (r.t <= clock && r.f) r.f(u); if (u >= 1) { acts.splice(i--, 1); r.end && r.end(); } }
      // 1) 每张露出多高
      let M = 0, B = 0, y = 0; const g = [], b = [], z = [];
      for (let i = 0; i < n; i++) { const d = Math.abs(i - p.x); b[i] = d < 1 ? .5 + .5 * Math.cos(Math.PI * d) : 0; z[i] = d < WAVE ? .5 + .5 * Math.cos(Math.PI * d / WAVE) : 0; g[i] = 1 - cards[i].o.x; M += g[i]; B += g[i] * z[i]; }
      const e = a.x * S.e, kk = M / Math.max(1, M - 1), mean = B / Math.max(M, .001);
      cards.forEach((c, i) => { c.y = y; c.v = g[i] * S.s + c.o.x * (full(c) + S.gap) + e * g[i] * (z[i] - mean) * kk; c.w = Math.max(a.x * b[i], c.o.x); y += c.v; });
      const h = Hq.x; if (Math.abs(h - (win._h || 0)) > .05) { win._h = h; win.style.height = h.toFixed(1) + 'px'; }
      // 2) 画
      const busy = !!(up || fly || acts.length || !calm(p, .002) || !calm(a, .002) || !calm(lx, .001) || !calm(Hq, .05) || !calm(wr.press, .001) || !calm(wr.on, .003) || !calm(wr.lx, .001) || !calm(wr.cut, .002) || !calm(wr.rd, .003) || !calm(wr.rot, .06) || cards.some(c => !calm(c.o, .0006) || !calm(c.ask, .002) || !calm(c.rot, .06))), at = busy ? v => v : px; let rise = 0;
      cards.forEach((c, i) => {
        let yy = c.y; const w = c.w; if (up) { const u = 1 - Math.pow(1 - cl((clock - up.t - i * 60) / 820, 0, 1), 4); yy = mix(h + 6, yy, u); if (u < 1) rise = 1; } if (c.post) yy = mix(c.y0, yy, c.post.x);
        put(c.root, 0, at(yy)); op(c.$dm, (1 - c.o.x) * (.1 + a.x * (.13 - .23 * b[i]))); op(c.$hot, .3 + .7 * w);
        put(c.$lt, (w > .01 ? mix(.72, lx.x, cl(w * 1.5, 0, 1)) : .72) * W, 0); op(c.$lt, .3 + .7 * w); orbit(c, w); paint(c);
      });
      if (write) trough(); if (!rise) up = null;
      if (fly) { op(slot.firstElementChild, Math.sin(Math.PI * cl((h - mix(fly.y0, fly.y, fly.post.x)) / (fly.F + fly.tail + S.gap), 0, 1))); if (fly.post.t === 1 && fly.post.x > .9995) land(); }
      return busy;
    }
    function sun(c, x, y, s, w) { // 日出：亮面从右往左盖过来
      const off = (1 - w) * 2.1 * c.h; if (w < .004) { if (c.sunOn !== false) { c.sunOn = false; c.$sun.style.visibility = 'hidden'; } } else { if (!c.sunOn) { c.sunOn = true; c.$sun.style.visibility = ''; } put(c.$sun, x + off * s, y, s); put(c.$lit, -off, 0); }
    }
    function orbit(c, w) {
      const ring = ringed(c.n), sat = c.n === 'saturn', o = c.o.x, x0 = W - (ph ? (sat ? 28 : ring ? 44 : 46) : (ring ? 82 : 84)), y0 = ring ? (sat ? (ph ? 40 : 46) : (ph ? 48 : 56)) : S.r + (ph ? 13 : 15), x1 = W - (ph ? (sat ? 70 : 66) : 104), y1 = S.F * .5;
      let s = mix(1, ph && sat ? 1.2 : ring ? 1.12 : 1.1, o), x = mix(x0, x1, o), y = mix(y0, y1, o); if (c.post) { const k = 1 - c.post.x, q = spot(); x = mix(x, q[0], k); y = mix(y, q[1], k); s = mix(s, radiusW(c.n) / radius(c.n), k); }
      const dark = 1 - ss(.62, .82, o); face(c, dark > 0); put(c.$dim, x, y, s); op(c.$dim, dark); sun(c, x, y, s, Math.max(w, ss(0, .6, o)));
    }
    // 凹槽：下沿的光跟着鼠标，写一个字刻几条线，填好了星球亮起来
    function trough() {
      const [x, y] = spot(), k = wr.cut.x, h = wr.h; wr.$go.style.transform = `scale(${wr.press.x.toFixed(4)})`; const rd = wr.rd.x.toFixed(3); if (wr._rd !== rd) { wr._rd = rd; wr.$go.style.setProperty('--rd', rd); }
      put(wr.$lip, (wr.lx.x - .5) * W, 0); op(wr.$lip, .25 + .75 * wr.on.x); const q = [x, y, k.toFixed(4), rd, wr.rot.x.toFixed(2), wr.n, h].join(); if (wr.k === q) return; wr.k = q;
      face(wr, 1); put(wr.$gh, x, y); op(wr.$gh, .3 * (1 - ss(.8, 1, k))); put(wr.$dim, x, y); op(wr.$dim, 1 - ss(.7, .95, wr.rd.x)); wr.$dim.style.clipPath = k > .998 ? 'none' : `inset(0 0 ${((1 - k) * 100).toFixed(2)}% 0)`; sun(wr, x, y, 1, wr.rd.x);
      put(wr.$cut, x, y - h + 2 * h * k); op(wr.$cut, ss(.004, .08, wr.cut.t - k));
    }
    function paint(c) {
      const o = c.o.x, q = c.post ? 1 - c.post.x : 0, P = S.pad, two = o > .01 || q ? 1 : ss(43.5, 48, c.v), k = [o.toFixed(4), q.toFixed(4), c.ask.x.toFixed(3), c.tp, c.tin, two.toFixed(2)].join(); if (c.k === k) return; c.k = k;
      const om = ss(0, .92, o), m1 = c.long ? 1 : mix(S.m0, 1, om), my = mix(mix(S.m0y, S.m1y, om), S.mwy, q);
      if (c.long) { put(c.$msg, P, mix(S.m1y, S.mwy, q), q ? mix(1, c.tf / c.f1, q) : 1); op(c.$msg, ss(.25, .75, o)); op(c.$one, 1 - ss(0, .35, o)); put(c.$one, P, S.m0y); }
      else { put(c.$msg, P, my, mix(m1, (c.tf || 20) / c.f1, q)); op(c.$one, 0); op(c.$msg, 1); }
      const e = ss(0, .86, o); put(c.$nm, P, mix(mix(S.nmy, c.F - S.nb, e), S.w - S.nb, q), mix(mix(S.nms, 1, e), ph ? 1.143 : 1, q));
      put(c.$tm, mix(P + c.nw * S.nms + (ph ? 9 : 12), P, ss(.3, .95, o)), mix(mix(S.nmy + .6, c.F - S.tb, e), S.w - S.tb, q), mix(S.tms, 1, e)); const ev = ss(.5, 1, o); op(c.$nm, two); op(c.$tm, (c.lvl > 0 ? two : two * ev) * c.tin); op(c.$em, c.lvl > 1 ? 1 : ev); op(c.$km, c.lvl > 2 ? 1 : ev);
      put(c.$r0, P + c.sw + (ph ? 12 : 18), S.m0y + (ph ? 2.4 : 2.6)); op(c.$r0, c.r0ok ? 1 - ss(0, .3, o) : 0);
      const tp = c.tp == null ? 1 : c.tp; put(c.$tear, -(1 - tp) * W, 0); put(c.$tear.firstElementChild, (1 - tp) * W, 0); put(c.$r1, (tp - 1) * W, 0); put(c.$r1.firstElementChild, P + (1 - tp) * W, 0); op(c.$r1, ss(.25, .55, o));
      op(c.$spark, c.tp != null && tp > 0 && tp < 1 ? Math.min(1, tp * 12, (1 - tp) * 8) : 0); put(c.$spark, tp * W, 0); op(c.$glint, c.tp != null ? Math.sin(Math.PI * tp) : 0); put(c.$glint, tp * W, 0);
      if (!write) return; const aq = cl(c.ask.x, 0, 1), av = c.d.wait ? 0 : ss(.8, 1, o) * ss(.7, 1, tp) * (1 - aq); see(c.$ask, av * .86, av > .5); see(c.$rf, ss(.35, 1, aq), aq > .6, c.ask.t); put(c.$rf, 0, (1 - aq) * -10);
    }
    let raf = 0, last = 0; const loop = t => { raf = 0; const ms = last ? t - last : 16.7; last = t; if (step(ms)) raf = requestAnimationFrame(loop); else last = 0; }, wake = () => { if (!opt.manual && !raf) { raf = requestAnimationFrame(loop); } };
    const act = (delay, d, f, end) => { acts.push({ t: clock + delay, d, f, end }); wake(); };

    // ---- 动作 ----
    function toggle(i) {
      const c = cards[i]; if (!c || fly) return; if (i === open) { if (!still) { c.rot.t += 70; wake(); } return; } // 已经抽出来的：再点一下，星球转一转
      if (open >= 0) { const q = cards[open]; q.root.setAttribute('aria-expanded', 'false'); q.ask.t = 0; } open = i; c.root.setAttribute('aria-expanded', 'true');
      if (!still) { c.rot.t += TURN; c.tp = 0; act(90, 640, u => { c.tp = ss(0, 1, u); }, () => { c.tp = null; c.k = ''; }); act(80, 760, u => { c.$km.textContent = ' ' + (c.km * (1 - Math.pow(1 - u, 3))).toFixed(c.kd) + c.ku; }); }
      aim(); bring(c);
    }
    // 抽出来的那张要整张看得见；人一动滚轮或手指就停手
    let ride = null; ['wheel', 'touchstart', 'keydown'].forEach(k => addEventListener(k, () => { ride = null; }, any));
    function bring(c, wait) {
      const t = pile.getBoundingClientRect().top + line0[cards.indexOf(c)], bot = t + c.F + c.tail + c.ask.t * 48, nav = opt.nav || 0; let d = Math.max(0, bot + 26 + (opt.foot || 0) - innerHeight); if (t - d < nav + 12) d = t - nav - 12; if (Math.abs(d) < 6) return;
      const y0 = scrollY, to = y => scrollTo({ top: y, behavior: 'instant' }); if (still) { to(y0 + d); return; } const me = ride = {}; act(wait || 0, 860, u => { if (ride === me) { const x = u * 9.4; to(y0 + d * (u >= 1 ? 1 : 1 - (1 + x) * Math.exp(-x))); } });
    }
    const shake = q => { q.focus({ preventScroll: true }); if (!still) act(0, 380, u => { q.style.transform = `translateX(${(Math.sin(u * 18) * 6 * (1 - u)).toFixed(1)}px)`; }, () => { q.style.transform = ''; }); };
    // 只有服务返回已入审核队列的回执，才显示待审核明信片。失败时保留输入。
    async function deliver(group, data) {
      const fields = [...group.querySelectorAll('input,textarea,button')];
      if (off.signal.aborted || group.hasAttribute('aria-busy')) return false;
      group.setAttribute('aria-busy', 'true');
      fields.forEach(field => { field.disabled = true; });
      try {
        await opt.post(data, off.signal);
        return !off.signal.aborted;
      } catch (e) {
        if (!off.signal.aborted) window.alert(e.message === 'rate' ? '寄得太快了，请稍后再试。' : '没收到回执，请稍后再试。');
        return false;
      } finally {
        group.removeAttribute('aria-busy');
        fields.forEach(field => { field.disabled = false; });
      }
    }
    function valid(name, body, max) {
      for (const [field, limit] of [[name, 16], [body, max]]) {
        const value = field.value.trim();
        if (!value || [...value].length > limit) { shake(field); return false; }
      }
      return true;
    }
    async function reply(c) {
      if (!write || c.d.wait || !cards.includes(c)) return;
      const [x, y] = c.$rf.querySelectorAll('input'), n = x.value.trim(), t = y.value.trim(); if (!valid(x, y, 60)) return;
      if (opt.post && !(await deliver(c.$rf, {parent:c.d.id, nick:n, text:t}))) return;
      if (!cards.includes(c)) return;
      c.d.re = (c.d.re || []).concat({ nick: n, text: t, wait: true }); x.value = y.value = ''; y.blur(); c.$r0.innerHTML = rep(c.d, 1); c.$r1.firstElementChild.innerHTML = rep(c.d); const h = c.tail; measure(c); c.ask.x = cl(c.ask.x - (c.tail - h) / 48, 0, 1); c.ask.t = 0; c.k = ''; aim();
    }
    const count = () => { head.lastElementChild.textContent = cards.length; };
    // 凹槽清空，换下一站
    function blank() { wr.busy = false; wr.$ta.value = wr.$who.value = ''; wr.cut.x = wr.cut.t = wr.cut.v = 0; wr.rd.x = wr.rd.t = wr.rd.v = 0; station(sequence); fitTa(); }
    function land() { const c = fly; fly = null; c.root.classList.remove('pk-air'); c.post = null; c.k = ''; c.root.style.height = c.F + c.tail + S.gap + 60 + 'px'; op(slot.firstElementChild, 0); pile.append(c.root); }
    // 寄出：凹槽里写好的原地变成一张卡，从卡槽底下升上去，排在最前面
    async function send() {
      if (!write || wr.busy || !valid(wr.$who, wr.$ta, 120)) return; const t = wr.$ta.value.trim().replace(/\s+/g, ' '), who = wr.$who.value.trim(); if (fly) land();
      wr.busy = true;
      if (opt.post && !(await deliver(wr.root, {nick:who, text:t}))) { wr.busy = false; return; }
      if (cards.length === LIMIT) {
        cards.shift().root.remove();
        cards.forEach((item, j) => { item.root.style.zIndex = j + 1; });
        open -= 1;
        p.x = Math.max(0, p.x - 1); p.t = Math.max(0, p.t - 1);
      }
      const i = cards.length, now = opt.today || new Date(), two = v => ('0' + v).slice(-2), c = card({ nick: who, date: [now.getFullYear(), two(now.getMonth() + 1), two(now.getDate())].join('.'), text: t, re: [], wait: true }, sequence++), was = cards[open]; c.cold = false; light(c);
      c.y0 = wr.root.getBoundingClientRect().top - pile.getBoundingClientRect().top; (still ? pile : sky).append(c.root); c.root.style.zIndex = i + 1; measure(c); cards.push(c); if (was) { was.root.setAttribute('aria-expanded', 'false'); was.ask.t = 0; } open = i; c.root.setAttribute('aria-expanded', 'true'); c.o.x = c.o.t = 1; c.tf = wr.tf;
      ptr.on = false; key = press = -1; wr.hov = false; if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); count();
      if (still) { blank(); aim(); bring(c); return; }
      c.root.style.height = c.F + c.tail + S.gap + 8 + 'px'; c.post = sm(0, 1.7); fly = c; c.rot = sm(wr.rot.x, .88); c.rot.t = wr.rot.x + TURN; c.tp = 0; c.tin = 0; op(c.root, 0); c.root.classList.add('pk-air'); slot.style.setProperty('--hi', HI[c.n]);
      const G = wr.$go.getBoundingClientRect(), R = wr.root.getBoundingClientRect(); flash(c, G.left + G.width / 2 - R.left, G.top + G.height / 2 - R.top);
      // 先原地变成金属（这时别的都不动，字才不会重影），再慢慢起步、慢慢停，到位后烧出撕线
      act(0, 120, u => op(c.root, u), () => { op(c.root, 1); blank(); aim(); bring(c); }); act(120, 460, u => { if (c.post) c.post.t = ss(0, 1, u); }); // 半路改了窗口大小会提前落定
      act(120, 260, u => { c.tin = u; }); act(790, 640, u => { c.tp = ss(0, 1, u); }, () => { c.tp = null; c.k = ''; }); step(0);
    }
    function flash(c, x, y) { const n = el('<i class="pk-ring"></i>'); n.style.left = x + 'px'; n.style.top = y + 'px'; c.$in.append(n); act(0, 900, u => { const e = 1 - Math.pow(1 - u, 2.6); n.style.transform = `scale(${(.1 + e * .9).toFixed(4)})`; n.style.opacity = (Math.pow(1 - u, 1.3) * .9).toFixed(3); }, () => n.remove()); }
    // 开场：从卡槽里依次升起，再让一道光从后往前扫过去
    function enter() { if (still) return; up = { t: clock }; a.x = 0; p.x = 0; const n = cards.length - 1; act(620, 900, u => { if (ptr.on || press >= 0 || key >= 0) return; p.x = p.t = ss(0, 1, u) * n; p.v = 0; a.x = Math.sin(Math.PI * cl(u, 0, 1)) * .9; a.t = 0; a.v = 0; }); wake(); }
    // 打开页面时先把字排好；拉丝、反光、星球一样一样画，不把正在起飞的背景卡住
    function warm(then) {
      const jobs = [metal, ...cards.map(c => () => light(c)), ...cards.map(c => () => { c.cold = false; face(c, 1); })];
      const begin = () => { if (then && !off.signal.aborted) { then(); then = null; } };
      const next = () => {
        if (off.signal.aborted) return; const f = jobs.shift(); if (!f) { hot = true; if (due && then) { ready = begin; setTimeout(begin, 1200); } else begin(); return; } // 贴图最多等一会儿，等不到也照样开场
        try { f(); } catch (e) { /* 哪样画不出来就少哪样，字不能不显示 */ } if (then) setTimeout(next, 0); else next();
      }; next();
    }
    function show() { // 画好了、也滚到了，才开场，不在屏幕外白放
      if (still) { warm(); return; } win.style.opacity = 0; warm(watch);
    }
    function watch() {
      const io = new IntersectionObserver(e => { if (e.some(q => q.isIntersecting)) { io.disconnect(); enter(); step(0); win.style.opacity = ''; } }, { rootMargin: '0px 0px -12% 0px' }); io.observe(win); off.signal.addEventListener('abort', () => io.disconnect());
    }

    // ---- 事件 ----
    let pressT = 0; const idx = t => { const r = t.closest && t.closest('.pk-c'); return r ? cards.findIndex(c => c.root === r) : -1; };
    pile.addEventListener('pointermove', e => { if (e.pointerType === 'touch') return; const r = pile.getBoundingClientRect(); ptr.x = e.clientX - r.left; ptr.y = e.clientY - r.top; ptr.on = true; key = -1; point(); wake(); });
    pile.addEventListener('pointerleave', () => { ptr.on = false; point(); wake(); });
    pile.addEventListener('pointerdown', e => { const i = idx(e.target); if (e.pointerType === 'touch' && i >= 0) { clearTimeout(pressT); pressT = setTimeout(() => { press = i; point(); wake(); }, 70); } });
    function enableWriting() {
      host.classList.remove('pk-look');
      host.append(el('<p class="pk-hd">写留言</p>'), wr.root);
      // 原生 maxlength 按 UTF-16 计数，单个表情可能占两位。这里和服务端一样按码点限制，等输入法选字结束再截断。
      function limitText(e) {
        const field = e.target, limit = Number(field.dataset.limit);
        if (!limit || e.isComposing || field.value.length <= limit) return;
        const chars = [...field.value];
        if (chars.length > limit) field.value = chars.slice(0, limit).join('');
      }
      host.addEventListener('input', limitText, true);
      host.addEventListener('compositionend', limitText, true);
      wr.root.addEventListener('pointermove', e => { if (e.pointerType === 'touch') return; wr.hov = true; wr.lx.t = cl((e.clientX - wr.root.getBoundingClientRect().left) / W, .04, .96); point(); wake(); });
      wr.root.addEventListener('pointerleave', () => { wr.hov = false; point(); wake(); });
      wr.root.addEventListener('pointerdown', e => { if (e.target.closest('.pk-go')) { wr.press.t = .9; wake(); } });
      wr.root.addEventListener('mousedown', e => { if (!e.target.closest('input,textarea,button')) e.preventDefault(); }); wr.root.addEventListener('click', e => { if (!e.target.closest('input,textarea,button')) wr.$ta.focus({ preventScroll: true }); });
      wr.$ta.addEventListener('input', typed); wr.$who.addEventListener('input', typed); for (const k of ['focusin', 'focusout']) wr.root.addEventListener(k, () => { setTimeout(() => { point(); wake(); }, 0); }); wr.root.addEventListener('submit', e => { e.preventDefault(); send(); });
    }
    ['pointerup', 'pointercancel'].forEach(k => addEventListener(k, () => { clearTimeout(pressT); if (wr.press.t !== 1) { wr.press.t = 1; wake(); } if (press >= 0) { const q = press; setTimeout(() => { if (press === q) { press = -1; point(); wake(); } }, k === 'pointerup' ? 180 : 0); } }, any));
    pile.addEventListener('click', e => {
      let i = idx(e.target); if (i < 0) return; if (ptr.on && !e.target.closest('button,input') && cards[Math.round(p.t)]) i = Math.round(p.t); const c = cards[i];
      if (e.target.closest('.pk-ask')) { if (fly) return; c.ask.t = 1; c.$rf.style.visibility = ''; c.$rf.querySelector('input').focus({ preventScroll: true }); aim(); bring(c); return; } if (e.target.closest('.pk-rf')) { if (e.target.closest('button')) reply(c); return; } if (String(getSelection()) && i === open) return; toggle(i);
    });
    pile.addEventListener('keydown', e => {
      const i = idx(e.target); if (e.key === 'Escape' && open >= 0 && cards[open].ask.t) { cards[open].ask.t = 0; cards[open].root.focus({ preventScroll: true }); aim(); return; }
      if (e.key === 'Enter' && !e.isComposing && e.target.matches('.pk-rf input')) { const q = [...e.target.parentNode.querySelectorAll('input')]; if (e.target === q[0]) q[1].focus(); else reply(cards[i]); return; } if (e.target.matches('input,textarea')) return;
      if ((e.key === 'Enter' || e.key === ' ') && i >= 0 && !e.target.closest('button')) { e.preventDefault(); toggle(i); } if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { const n = cards[i + (e.key === 'ArrowDown' ? 1 : -1)]; if (n) { e.preventDefault(); n.root.focus({ preventScroll: true }); } }
    });
    pile.addEventListener('focusin', e => { if (e.target.matches('.pk-c:focus-visible')) { key = idx(e.target); ptr.on = false; point(); wake(); } }); pile.addEventListener('focusout', () => { key = -1; point(); wake(); });
    host.addEventListener('scroll', e => { const t = e.target; if (t.classList && (t.classList.contains('pk-in') || t === win)) t.scrollTop = t.scrollLeft = 0; }, true);

    function fit() {
      const w = host.clientWidth, p1 = w < 520; dpr = window.devicePixelRatio || 1; const redo = w !== W || p1 !== ph; ph = p1; W = w; S = size(); host.classList.toggle('pk-ph', ph); host.style.setProperty('--w', S.w + 'px');
      if (redo && hot) metal(); cards.forEach(c => { c.pid = ''; c.k = ''; measure(c); }); if (fly) land(); if (write) { wr.pid = ''; wr.k = ''; globe(wr, radiusW(wr.n)); fitTa(); } aim(); for (const c of cards) { c.o.x = c.o.t; c.o.v = 0; } Hq.x = Hq.t; Hq.v = 0; step(0);
    }
    let rz = 0; addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(() => { if (host.isConnected && Math.abs(host.clientWidth - W) > 1) fit(); }, 60); }, any);
    // DATA 从早到晚。只创建最近八张的 DOM 和纹理，序号不随移除旧卡归零。
    let sequence = DATA.length;
    S = size(); DATA.slice(-LIMIT).forEach((d, i) => { const c = card({ ...d }, i + Math.max(0, DATA.length - LIMIT)); c.root.style.zIndex = i + 1; pile.append(c.root); cards.push(c); }); open = cards.length - 1; if (open >= 0) cards[open].root.setAttribute('aria-expanded', 'true'); count(); if (write) { enableWriting(); station(sequence); } fit(); if (opt.manual) warm();
    // 网络响应到达后原地补上回信和新卡，不重播入场，也不打断读者正在看的旧卡。
    function update(rows) {
      if (off.signal.aborted || write || !host.isConnected) return;
      const selected = cards[open], keep = selected && (open !== cards.length - 1 || selected.root.contains(document.activeElement));
      const start = Math.max(0, rows.length - LIMIT);
      cards.splice(0, start).forEach(c => c.root.remove());
      write = true;
      cards.forEach((c, i) => {
        c.d = rows[start + i];
        c.$r0.innerHTML = rep(c.d, 1);
        c.$r1.firstElementChild.innerHTML = rep(c.d);
        addReply(c);
      });
      for (let i = start + cards.length; i < rows.length; i++) {
        const c = card(rows[i], i);
        pile.append(c.root);
        cards.push(c);
        c.cold = false;
        light(c);
      }
      open = keep && cards.includes(selected) ? cards.indexOf(selected) : cards.length - 1;
      cards.forEach((c, i) => {
        c.root.style.zIndex = i + 1;
        c.root.setAttribute('aria-expanded', String(i === open));
      });
      sequence = rows.length;
      count();
      enableWriting();
      station(sequence);
      fit();
    }
    function kill() { off.abort(); cancelAnimationFrame(raf); clearTimeout(rz); clearTimeout(pressT); Object.values(art).forEach(u => URL.revokeObjectURL(u)); host.remove(); } // 换页时收干净
    return { step, toggle, enter, show, update, kill, send, reply, fit, aim, point, wake, typed, cards, wr, pile, win, slot, ptr, p, a, state: () => ({ open, p: +p.x.toFixed(2), a: +a.x.toFixed(2), W, h: win.offsetHeight }) };
  }

  // at：原来的评论区。留言放在它上面
  function run(at, alive) {
    const host = document.createElement('section'), bar = document.getElementById('navbar'); host.className = 'ap-ui'; at.before(host);
    const life = new AbortController();
    // 旧卡先挂载。读取失败时保持只读，成功后同一叠卡再开放留言。
    const pack = make(host, OLD, { write: false, nav: bar ? bar.offsetHeight : 0, post: request });
    alive.push(() => { life.abort(); pack.kill(); });
    if (WRITE && /^https:\/\//.test(ENDPOINT)) {
      request(null, life.signal).then(approved).then(pack.update, () => {});
    }
    pack.show();
  }
  return { run, make, old: OLD };
})();
if (window.AwayPages && /^\/board\//.test(window.location.pathname)) window.AwayPages.run(); // 直接打开留言板时，js/pages.js 先跑过一遍了

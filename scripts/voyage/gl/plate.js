    // ---------------- 底片
    /*
     * 完整画一次星球很费显卡，可是星球停着时一秒只转约一度，前后两帧几乎一样，没必要每帧重画。
     * 所以分成两步：
     *   冲洗：按屏幕的满分辨率（有富余还更细一点）把整颗星画到一张贴图上，叫一张底片。一张切成很多小条，分摊到几十帧里画；
     *   放映：每一帧只把底片按星球此刻的朝向、大小和镜头转到位贴上去，几乎不费显卡。
     * 手上总有两张底片在慢慢叠化，第三张在后台冲洗，所以云在流、灯在闪、光影在变，画面不会一跳一跳。
     * 冲洗的速度按显卡的快慢自动调（spend）：慢的机器只是换底片换得慢一点，清晰度和流畅度都不变。
     */
    var sets = {}, meter = { cost: 14, left: 0, at: -1, sets: 1, seen: 0, moving: false, hot: false, q: [], fps: 60, late: 0 }, timer = gl.getExtension('EXT_disjoint_timer_query_webgl2'), warpQ = program(WARP_FS), warpR = program(RINGWARP_FS), edgeQ = program(EDGE_FS); // cost：画一百万个像素大约几毫秒
    function warm() { if (dead || !warpQ.done() || !warpR.done() || !edgeQ.done()) { return false; } if (!warpQ.check() || !warpR.check() || !edgeQ.check()) { fall(); return false; } return true; }
    function frame(now) { // 新的一帧：算一下这帧能花多少像素
      if (now === meter.at) { return; } var gap = now - meter.at; meter.previous = meter.at; meter.moving = meter.hot; meter.hot = false; meter.sets = Math.max(1, meter.seen); meter.seen = 0; meter.at = now; if (gap > 0 && gap < .2) { meter.fps += (1 / gap - meter.fps) * .05; }
      while (meter.q.length && gl.getQueryParameter(meter.q[0].q, gl.QUERY_RESULT_AVAILABLE)) { var r = meter.q.shift(), ms = gl.getQueryParameter(r.q, gl.QUERY_RESULT) / 1e6; if (!gl.getParameter(timer.GPU_DISJOINT_EXT) && ms > 0 && r.n > 1500) { var c = clamp(ms / r.n * 1e6, .3, 900); meter.cost += (c - meter.cost) * (c > meter.cost ? .35 : .12); meter.known = true; } gl.deleteQuery(r.q); }
      meter.left = spend() * 1e6;
    }
    function spend() { return (meter.moving ? 3.2 : 2.2) / meter.cost * (1 - .6 * meter.late); } // 这一帧最多画多少（百万像素）。late：0–1，帧率跟不上时先让路
    function clamp(x, a, b) { return x < a ? a : x > b ? b : x; }
    function film(w, h, plain) { // 一张空底片：颜色一张，高度一张（plain：不要高度）
      var f = { w: w, h: h, f: gl.createFramebuffer() }, sheet = function (kind, at) { var t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, 1, kind, w, h); ['MIN_FILTER', 'MAG_FILTER'].forEach(function (k) { gl.texParameteri(gl.TEXTURE_2D, gl['TEXTURE_' + k], gl.LINEAR); }); ['WRAP_S', 'WRAP_T'].forEach(function (k) { gl.texParameteri(gl.TEXTURE_2D, gl['TEXTURE_' + k], gl.CLAMP_TO_EDGE); }); gl.framebufferTexture2D(gl.FRAMEBUFFER, at, gl.TEXTURE_2D, t, 0); return t; };
      gl.bindFramebuffer(gl.FRAMEBUFFER, f.f); f.t = sheet(gl.RGBA8, gl.COLOR_ATTACHMENT0); if (!plain) { f.z = sheet(gl.R8, gl.COLOR_ATTACHMENT1); gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]); } return f;
    }
    function burn(f) { if (f) { gl.deleteTexture(f.t); if (f.z) { gl.deleteTexture(f.z); } gl.deleteFramebuffer(f.f); } }
    function blank(S, w, h) { // 从用过的里面挑一张够大的，没有才新建：飞行时大小一直在变，不反复申请显存
      w = Math.ceil(w); h = Math.ceil(h); var i, best = -1; for (i = 0; i < S.bin.length; i += 1) { var f = S.bin[i]; if (f.w >= w && f.h >= h && f.w * f.h < 12 * w * h + 4e5 && (best < 0 || f.w * f.h < S.bin[best].w * S.bin[best].h)) { best = i; } } if (best >= 0) { return S.bin.splice(best, 1)[0]; }
      if (S.bin.length > 1) { burn(S.bin.shift()); } return film(Math.ceil(w / 64) * 64, Math.ceil(h / 64) * 64);
    }
    function lose(id) { var S = sets[id]; if (!S) { return; } delete sets[id]; if (S.firstSync) { gl.deleteSync(S.firstSync); } S.bin.forEach(burn); [S.a, S.b, S.c].forEach(function (p) { if (p) { burn(p.film); } }); }
    function follow(S, o, now) { // 记下镜头和大小变得多快，下一张底片按“叠到最实的那一刻”的姿势来画
      var w = S.was, dt = w ? now - w.now : 0; S.seen = now; if (w && dt > .3) { S.v = null; } if (dt > .0005 && dt <= .3) {
        var v = S.v || (S.v = { a: 0, spin: 0, R: 0, land: 0, fly: 0, lift: 0 }), k = 1 - Math.exp(-dt * 22), f = function (key, d) { v[key] += (clamp(d / dt, -220, 220) - v[key]) * k; }; f('a', o.a - w.a); f('spin', o.spin - w.spin); f('R', Math.log(o.R / w.R)); f('land', (o.land || 0) - (w.land || 0)); f('fly', (o.fly || 0) - (w.fly || 0));
      }
      S.was = { now: now, a: o.a, spin: o.spin, R: o.R, land: o.land, fly: o.fly }; var u = S.v; S.fast = u ? Math.max(Math.abs(u.a) / 9, Math.abs(u.R) / .16, Math.abs(u.land) / .08) : 0; if (S.fast > 1) { meter.hot = true; }
    }
    function ahead(S, o, d) { // d 秒以后的姿势
      var v = S.v, q = Object.assign({}, o); if (!v) { return q; } q.a = clamp(o.a + clamp(v.a * d, -16, 16), -83, 83); q.spin = o.spin + v.spin * d; q.R = o.R * Math.exp(clamp(v.R * d, -.5, .5)); q.land = clamp((o.land || 0) + v.land * d, 0, 1); q.fly = (o.fly || 0) + v.fly * d; q.t = o.t + d; if (o.land === 0 && v.land <= 0) { q.land = 0; } return q;
    }
    function turnover(S, now) { // 叠化完了就往前翻一张
      // 更清晰的底片已完成时，尽快结束两张旧底片间的过渡。保留当前混合比例，避免闪帧。
      var clearer = S.c && S.c.done && S.b && S.b.o && S.c.o &&
        (S.c.N > S.b.N || S.c.o.R > S.b.o.R * 1.25);
      if (S.b && (S.fast > 1 || clearer) && S.D > .1) {
        var k = clamp((now - S.t0) / S.D, 0, 1);
        S.D = .1; S.t0 = now - k * S.D;
      }
      if (S.b && now - S.t0 >= S.D) { S.bin.push(S.a.film); S.a = S.b; S.b = null; }
      if (S.c && S.c.done && !S.b) {
        if (S.a) {
          S.b = S.c; S.t0 = now; S.D = S.gap;
          // 高清底片就绪后尽快淡出旧图。巨环没有姿态字段 o，沿用原本的时长。
          if (S.a.o && S.b.o && (S.b.o.R > S.a.o.R * 1.25 || S.b.N > S.a.N)) { S.D = Math.min(.16, S.D); }
        } else { S.a = S.c; }
        S.c = null;
      }
    }
    function mixOf(S, now) { return S.b ? clamp((now - S.t0) / S.D, 0, 1) : -1; }

    /* o：{ a: 镜头绕到多少度, spin, t, R, cx, cy: 半径和球心（像素，左下角为原点）, w, h: 画多大, land: 降到低空的程度 0–1, W, H: 整个画面, fly: 低空飞过了多少度, now: 真实时间（秒） }。
       画在画布左下角，返回画布；取用时从 (0, cv.height - h) 开始。底片还没好时返回 null */
    function plan(id, S, o) { // 定下一张底片：多大、什么姿势、分多久画完
      var fast = S.fast > 1, area, gap = fast ? .085 : S.a ? .85 : .30, rate, q, p, land = (o.land || 0) > 0 || S.v && S.v.land > .02; p = ahead(S, o, gap * (S.a ? 2 : 1)); p.land = land ? p.land : 0; p.sink = 0; // 地平线往下沉只是把画面往下移，底片总按没沉的时候画
      var m = land ? .035 * Math.max(o.W, o.H) : p.R * (fast ? .16 : .05), full = 1.17 * p.R, sky = land && SKY[id].ring && SKY[id].hoop ? .5 : 0, box = land ? [0, 0, o.W, o.H] : [Math.min(full, o.cx * p.R / o.R + m), Math.min(full, o.cy * p.R / o.R + m), Math.min(full, (o.w - o.cx) * p.R / o.R + m), Math.min(full, (o.h - o.cy) * p.R / o.R + m)];
      if (land) { area = (o.W + 2 * m) * (o.H * (1 + sky * .4) + 2 * m); } else { box = box.map(function (v) { return Math.max(v, 2); }); area = Math.min((box[0] + box[2]) * (box[1] + box[3]), 3.6 * p.R * p.R); }
      rate = spend() * 1e6 * meter.fps / meter.sets; q = Math.sqrt(rate * gap / area); q = fast ? clamp(q, S.a ? .45 : .3, 1) : clamp(q, land ? .75 : 1, land ? 1 : opt.fine || 1.35); if (p.R * q > 1500 && !land) { q = Math.max(.5, 1500 / p.R); } if (land && o.W * q > 3200) { q = 3200 / o.W; }
      S.gap = clamp(area * q * q / rate, gap, fast ? .30 : 2.6);
      var w = Math.ceil(land ? (o.W + 2 * m) * q : (box[0] + box[2]) * q), h = Math.ceil(land ? (o.H * (1 + sky) + 2 * m) * q : (box[1] + box[3]) * q); w = Math.min(w, big); h = Math.min(h, big);
      p.R *= q; p.cx = land ? o.cx * q : box[0] * q; p.cy = land ? o.cy * q : box[1] * q; p.W = o.W * q; p.H = o.H * q; p.C = opt.camera(p.a); p.far = p.R < 150; var u = view(id, p); if (land) { u.uP = [u.uP[0] + m * q, u.uP[1] + m * q]; } // 冰面细裂纹在第二次投影时还会做一次线性采样，停靠时保留更细的一级。
      u.uLod = id === 'uranus' && !fast && !land ? -.42 : 0;
      return { o: p, N: S.N, u: u, w: w, h: h, y: 0, n: 0, film: blank(S, w, h), rows: land ? null : p.R * 1.06, cy: p.cy, cx: p.cx, start: o.now, gap: S.gap };
    }
    function expose(id, S) { // 画几条
      var p = S.c, s = stars[id], share = meter.left / Math.max(1, meter.sets - meter.seen + 1), y0 = p.y, px = 0, x0 = p.w, x1 = 0; if (!S.a && S.fast > 1) { share = Math.max(share, Math.min(spend() * 3e6, p.w * p.h)); } if (share < 200) { return; }
      if (p.gap > .5 && S.a) { share = Math.min(share, Math.max(p.w * p.h / (p.gap * .9 * meter.fps), 3000)); } // 停着的时候不赶，匀着画
      while (p.y < p.h && px < share) { var y = p.y, n = Math.min(4, p.h - y), a = 0, b = p.w; if (p.rows) { var d = Math.abs(y + 2 - p.cy), c = d < p.rows ? Math.sqrt(p.rows * p.rows - d * d) + 6 : p.w / 2; a = Math.max(0, Math.floor(p.cx - c)); b = Math.min(p.w, Math.ceil(p.cx + c)); if (d >= p.rows) { a = 0; b = p.w; px -= (b - a) * n * .8; } } x0 = Math.min(x0, a); x1 = Math.max(x1, b); px += (b - a) * n; p.y += n; }
      if (p.y === y0) { return; } if (p.h - p.y < 8) { p.y = p.h; } var q = s.q, unit = 0, u = p.u, ask = timer && meter.q.length < 6 ? gl.createQuery() : null;
      gl.bindFramebuffer(gl.FRAMEBUFFER, p.film.f); gl.viewport(0, 0, p.w, p.h); gl.enable(gl.SCISSOR_TEST); gl.scissor(0, y0, p.w, p.y - y0); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.scissor(x0, y0, x1 - x0, p.y - y0); gl.useProgram(q.p);
      function tex(name, kind, t) { if (!q.u[name]) { return; } gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(kind, t || null); gl.uniform1i(q.u[name], unit); unit += 1; }
      tex('tC', gl.TEXTURE_CUBE_MAP, s.tex.C); tex('tG', gl.TEXTURE_CUBE_MAP, s.tex.G); tex('tU', gl.TEXTURE_CUBE_MAP, s.tex.U); tex('tF', gl.TEXTURE_CUBE_MAP, s.tex.flow); tex('tK', gl.TEXTURE_CUBE_MAP, s.tex.cloud); tex('tN', gl.TEXTURE_3D, noise); tex('tR', gl.TEXTURE_2D, s.tex.ra); tex('tH', gl.TEXTURE_2D, s.tex.hoop); put(q, u); if (SKY[id].song) { gl.uniform3fv(q.u['uGl[0]'], [].concat.apply([], SKY[id].glow)); }
      if (ask) { gl.beginQuery(timer.TIME_ELAPSED_EXT, ask); } gl.drawArrays(gl.TRIANGLES, 0, 3); if (ask) { gl.endQuery(timer.TIME_ELAPSED_EXT); meter.q.push({ q: ask, n: Math.max(px, 1) }); } gl.disable(gl.SCISSOR_TEST); meter.left -= px;
      if (p.y >= p.h) { if (SKY[id].kind === 'ROCK') { smoothEdge(S, p, id === 'uranus' && !p.o.land && p.o.R >= 170); } p.done = true; }
    }
    function smoothEdge(S, p, ice) { // 冲洗完顺一遍边缘：楼顶、环形坑的边线不起锯齿
      var f = blank(S, p.w, p.h); gl.bindFramebuffer(gl.FRAMEBUFFER, f.f); gl.viewport(0, 0, p.w, p.h); gl.useProgram(edgeQ.p); gl.uniform1f(edgeQ.u.ice, ice ? 1 : 0); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, p.film.t); gl.uniform1i(edgeQ.u.t, 0); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, p.film.z); gl.uniform1i(edgeQ.u.tz, 1); gl.drawArrays(gl.TRIANGLES, 0, 3); S.bin.push(p.film); p.film = f;
    }
    function put(q, u) { Object.keys(u).forEach(function (k) { var l = q.u[k], v = u[k]; if (!l) { return; } if (typeof v === 'number') { gl.uniform1f(l, v); } else if (v.length === 9) { gl.uniformMatrix3fv(l, false, v); } else { gl['uniform' + v.length + 'fv'](l, v); } }); }
    function develop(id, o) { // 推进一颗星的底片。返回：能不能放映了
      if (!ready(id) || !warm()) { return false; } var S = sets[id] || (sets[id] = { bin: [], a: null, b: null, c: null, t0: 0, D: .5, gap: .5, fast: 0 }), s = stars[id]; frame(o.now); if (S.turn === o.now) { return !!S.a; } S.turn = o.now; meter.seen += 1;
      // 首张近景就绪前继续用海报，避免 Canvas 读取未完成的 WebGL 帧时同步等待。
      if (S.firstSync) {
        if (gl.clientWaitSync(S.firstSync, 0, 0) === gl.TIMEOUT_EXPIRED) { return false; }
        gl.deleteSync(S.firstSync); S.firstSync = null;
      }
      if (S.a && S.seen !== meter.previous && o.now - S.seen > 1.2) { [S.a, S.b, S.c].forEach(function (p) { if (p) { S.bin.push(p.film); } }); S.a = S.b = S.c = null; while (S.bin.length > 3) { burn(S.bin.shift()); } } // 只回收隔了很久才又用到的底片。上一帧还在用时，慢帧或切回标签页也要保留。
      follow(S, o, o.now);
      // 贴面升级时保留正在显示的两张，清掉排队的旧分辨率底片，直接开始画高清画面。
      if (S.N !== s.N) {
        if (S.c) { S.bin.push(S.c.film); S.c = null; }
        S.N = s.N;
      }
      turnover(S, o.now); if (S.c && S.fast > 1 && S.c.gap > .4 && S.c.y < S.c.h * .7) { S.bin.push(S.c.film); S.c = null; } // 刚起飞：那张慢慢画的不要了，换快的
      if (!S.c) { S.c = plan(id, S, o); } if (!S.c.done) {
        expose(id, S);
        if (!S.a && S.c.done && SKY[id].song) {
          S.firstSync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
          if (S.firstSync) { gl.flush(); return false; }
        }
      }
      if (S.c && S.c.done) { turnover(S, o.now); } return !!S.a;
    }
    function globe(id, o) {
      if (!develop(id, o)) { return null; } var S = sets[id], w = Math.ceil(o.w), h = Math.ceil(o.h), q = warpQ, k = mixOf(S, o.now), u; size(w, h); o.C = opt.camera(o.a); u = view(id, o);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, w, h); gl.enable(gl.SCISSOR_TEST); gl.scissor(0, 0, w, h); gl.useProgram(q.p); put(q, { uM: u.uM, uEye: u.uEye, uA: u.uA, uB: u.uB, uC: u.uC, uP: u.uP, uO: u.uO, uMix: k, uH: u.uH });
      [S.a, S.b || S.a].forEach(function (p, i) { var v = p.u, n = {}; gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, p.film.t); gl.uniform1i(q.u['t' + i], i); gl.activeTexture(gl.TEXTURE2 + i); gl.bindTexture(gl.TEXTURE_2D, p.film.z); gl.uniform1i(q.u['z' + i], 2 + i); n['M' + i] = v.uM; n['E' + i] = v.uEye; n['A' + i] = v.uA; n['B' + i] = v.uB; n['C' + i] = v.uC; n['P' + i] = [v.uP[0], v.uP[1], v.uO]; n['S' + i] = [p.film.w, p.film.h, p.w, p.h]; put(q, n); });
      gl.drawArrays(gl.TRIANGLES, 0, 3); gl.disable(gl.SCISSOR_TEST); return cv;
    }

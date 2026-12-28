    // ---------------- 歌的星球：按配方现场长出来
    var ROOTS = 'rock,ocean,ice,lava,dune,gas'.split(','), wide = !!gl.getExtension('EXT_color_buffer_float'), seeds = {};
    function enrol(id, q) { // q：img/radio/planets.json 里的一条，q.r 是配方。能画返回 true
      if (SKY[id]) { return !!SKY[id].song; } var r = q && q.r; if (!r || !wide || ROOTS.indexOf(r.kind) < 0) { return false; }
      var gas = r.kind === 'gas', a = r.atm, ai = Math.min(r.ai || 1, 1.1), c = q.col, near = r.near || {}, S = q.sun, defs = ['SONG'];
      if (r.cloud) { defs.push('CLOUDS'); } if (r.kind === 'ocean') { defs.push('TIDE'); } if (r.kind === 'rock' && !r.city) { defs.push('PITS'); }
      SKY[id] = { song: r, kind: gas ? 'GAS' : 'ROCK', defs: defs, dusk: [1, .72, .52], ax: tilt(q.ax[0], q.ax[1]), h: gas ? [0, 0] : r.h, sun: S, sc: c, si: gas ? 1.35 : 1.75, fill: [-S[0], -.30, -.12], fc: [.010, .030, .044], amb: [.002, .003, .005], atm: .010, beta: a.map(function (v) { return v * v * .09 * ai; }), haze: a.map(function (v) { return v * v * .012 * ai; }), relief: gas ? .8 : r.kind === 'rock' ? .8 : .55, flow: gas ? .07 : .045, cloud: r.cloud ? .010 : 0, emi: 3, night: q.night || 0, glow: q.glow, tint: r.cloud || [.8, .86, .92], ring: q.ra ? [q.ra[0], q.ra[1], 0, 0] : null, ra: q.ra ? q.ra.slice(2) : null,
        land: { site: [(near.lat || .05) / RAD, (near.lon || 0) / RAD - 90, 62], at: [.06, .14], alt: q.ra ? .95 : .60, head: 0, hy: .30, hx: .30, f: q.ra ? 1.0 : 1.12, roll: -15, tall: .8, sun: unit(near.sun ? [near.sun[0], near.sun[1] + .1, near.sun[2]] : [-.88, .34, .10]) } };
      if (q.ra) { var t = q.ax[0], o = q.ax[1]; SKY[id].ringN = SKY[id].ax; SKY[id].hoop = { a: [Math.cos(o), 0, -Math.sin(o)], b: [Math.sin(o) * Math.sin(t), Math.cos(t), Math.cos(o) * Math.sin(t)], w: q.ra[1] * 20.2 }; } return true;
    }
    function stops(list) { var o = [], i; for (i = 0; i < 6; i += 1) { var s = list[Math.min(i, list.length - 1)], c = s[1]; o.push(parseInt(c.slice(1, 3), 16) / 255, parseInt(c.slice(3, 5), 16) / 255, parseInt(c.slice(5, 7), 16) / 255, s[0]); } return o; }
    function seed(kind, def) { return seeds[kind] || (seeds[kind] = program('#version 300 es\nprecision highp float;precision highp samplerCube;\n#define ' + kind + '\n' + def)); }
    function rawCube(n, f) { var t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_CUBE_MAP, t); gl.texStorage2D(gl.TEXTURE_CUBE_MAP, 1, f, n, n); gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_MAG_FILTER, gl.NEAREST); return t; }
    // 空闲回调只说明主线程有空。限制送进显卡的工作量，避免首次贴图时拖住整页合成。
    function drainTiles() {
      var fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      if (!fence) { return rest(); }
      gl.flush();
      function poll() {
        if (!dead && gl.clientWaitSync(fence, 0, 0) === gl.TIMEOUT_EXPIRED) {
          return new Promise(function (resolve) { window.setTimeout(resolve, 8); }).then(poll);
        }
      }
      return rest().then(poll).finally(function () { gl.deleteSync(fence); });
    }
    function tiles(q, N, step, outs, set, current) { // 六个面切成小条，一条一条画，中间让开主线程
      var k = 0, per = Math.ceil(N / step), f = gl.createFramebuffer(), at = [gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1, gl.COLOR_ATTACHMENT2, gl.COLOR_ATTACHMENT3].slice(0, outs.length);
      function next() {
        if (!current()) { throw new Error('cancelled'); }
        if (k >= 6 * per) { return null; }
        var face = Math.floor(k / per), y = k % per * step; k += 1;
        gl.bindFramebuffer(gl.FRAMEBUFFER, f); outs.forEach(function (t, i) { if (t) { gl.framebufferTexture2D(gl.FRAMEBUFFER, at[i], gl.TEXTURE_CUBE_MAP_POSITIVE_X + face, t, 0); } }); gl.drawBuffers(at.map(function (v, i) { return outs[i] ? v : gl.NONE; }));
        gl.viewport(0, 0, N, N); gl.enable(gl.SCISSOR_TEST); gl.scissor(0, y, N, step); gl.useProgram(q.p); set(q.u); gl.uniform2i(q.u.f, face, N); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.disable(gl.SCISSOR_TEST); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        return (k % 2 && k < 6 * per ? rest() : drainTiles()).then(next);
      }
      return Promise.resolve().then(next).finally(function () { gl.deleteFramebuffer(f); });
    }
    function until(ok) { return new Promise(function (go) { (function look() { if (dead || ok()) { go(); } else { window.setTimeout(look, 30); } }()); }); }
    function grow(id, lv) { // 和 load 一样：先小后大，大的好了再换上
      var k = SKY[id], r = k.song, s = stars[id] || (stars[id] = { id: id, tex: {}, N: 0, wait: {}, at: 0 }), N = 512 << lv; if (dead || s.N >= N || s.wait[N]) { return s.wait[N] || Promise.resolve(s); }
      var key = k.kind + k.defs.join(); s.q = progs[key] || (progs[key] = program('#version 300 es\n#define ' + k.kind + '\n' + k.defs.map(function (d) { return '#define ' + d + '\n'; }).join('') + GLOBE_FS));
      var q = seed(r.kind, GROW_FS), q2 = seed('NORM', GROW_FS), q3 = seed('WIND', WIND_FS), gas = r.kind === 'gas', T = {}, step = N > 1024 ? 64 : N > 512 ? 128 : 256, st = r.storm && r.storm[0], H, all = [q, q2, q3];
      var set = function (u) { gl.uniform1i(u.uS, r.seed); if (u['uPal[0]']) { gl.uniform4fv(u['uPal[0]'], stops(r.pal)); } if (u['uWat[0]']) { gl.uniform4fv(u['uWat[0]'], stops(r.water)); } if (u['uCrk[0]']) { gl.uniform4fv(u['uCrk[0]'], stops(r.crack)); } gl.uniform4f(u.uK, gas ? r.bands || 11 : r.sea || .53, r.glow === undefined ? r.kind === 'lava' ? 1.3 : .35 : r.glow, 0, 0); gl.uniform4f(u.uStorm, st ? st[0] : 0, st ? st[1] : 0, st ? st[2] : 1, st ? 1 : 0); gl.uniform4f(u.uLit, 0, 0, 0, r.city ? 1 : 0); gl.uniform1f(u.uCov, r.cloud ? r.ccov : 0); gl.uniform1f(u.uBump, .9 * (r.bump || 1)); gl.uniform1f(u.uGeo, r.g); gl.uniform1f(u.uMean, r.m); };
      // 切台、离页或更大一档先完成后，下一条就停。不要让旧任务占着显存继续画。
      function current() { return !dead && stars[id] === s && s.N < N; }
      s.wait[N] = until(function () { return !current() || all.every(function (p) { return p.done(); }); }).then(function () {
        if (!current() || !all.every(function (p) { return p.check(); })) { throw new Error('grow'); }
        var n = Math.min(N, 1024);
        T.C = cubeTex(N); H = rawCube(N, gl.R32F); T.U = cubeTex(n, gl.R8); T.cloud = cubeTex(n, gl.R8);
        // 同尺寸时一次输出底色、高度、灯色和云。2048 档只放大底色与高度，另外两层用 1024 档。
        return tiles(q, N, step, n === N ? [T.C, H, T.U, T.cloud] : [T.C, H], set, current);
      }).then(function () {
        if (N <= 1024) { return null; }
        return tiles(q, 1024, 128, [null, null, T.U, T.cloud], set, current);
      }).then(function () {
        if (gas) { return null; }
        T.G = cubeTex(N);
        return tiles(q2, N, 256, [T.G], function (u) { set(u); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_CUBE_MAP, H); gl.uniform1i(u.tH, 0); gl.uniform2f(u.uR, r.h[0], r.h[1]); }, current);
      }).then(function () {
        if (s.tex.flow) { return null; }
        T.flow = cubeTex(128); return tiles(q3, 128, 128, [T.flow], set, current);
      }).then(function () {
        gl.deleteTexture(H); H = null;
        Object.keys(T).forEach(function (n) { gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_CUBE_MAP, T[n]); gl.generateMipmap(gl.TEXTURE_CUBE_MAP); });
        if (k.ra && !s.tex.ra) { T.ra = strand(k.ra); }
        if (k.ra && !s.tex.hoop) { return grab('/img/radio/' + id + '-h.webp').then(function (m) { return flat(m, false, true); }).then(function (t) { T.hoop = t; }).catch(function () { }); }
        return null;
      }).then(function () {
        if (!current()) { throw new Error('cancelled'); }
        Object.keys(T).forEach(function (n) { if (s.tex[n]) { gl.deleteTexture(s.tex[n]); } s.tex[n] = T[n]; });
        s.N = N; return s;
      }).catch(function (e) {
        if (H) { gl.deleteTexture(H); }
        Object.keys(T).forEach(function (n) { gl.deleteTexture(T[n]); });
        if (current()) { s.fail = e; }
        return s;
      });
      return s.wait[N];
    }
    function strand(list) { var ra = new Uint8Array(list.map(function (v) { return Math.round(v * 255); })), t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, ra.length, 1, 0, gl.RED, gl.UNSIGNED_BYTE, ra); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); return t; }

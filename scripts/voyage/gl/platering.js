    /* 巨环也走底片这一套：几千个方块分几十帧画进同一张大画面，再过一遍光晕，得到一张底片。n：边长（像素）；o：{ a, lift, spin（度）, t, now } */
    function studio(room) { // 中间画面：停着用大的，飞行用小的，各申请一次，飞行途中不重新申请
      bufs = bufs || {}; if (bufs[room]) { return bufs[room]; } Object.keys(bufs).forEach(function (k) { if (+k !== 896 && room !== 896) { strike(bufs[k]); delete bufs[k]; } });
      var sm = Math.ceil(room / 4), wd = Math.ceil(room / 16); return bufs[room] = { n: room, ms: target(room, 4), a: target(room), s1: target(sm), s2: target(sm), w1: target(wd), w2: target(wd) };
    }
    function strike(b) { [b.ms, b.a, b.s1, b.s2, b.w1, b.w2].forEach(scrap); }
    function ringExpose(S) { // 一次画一批方块。最后一批画完，再合成
      var q = hoop, p = S.c, cam = p.cam, u = q.prog.u, room = p.b.n, B = p.b, n = Math.ceil(q.vm * (S.fast > 1 ? 2.4 : 1) * (1 - .6 * meter.late)); if (p.gap > .5 && S.a) { n = Math.min(n, Math.ceil(p.most / (p.gap * .85 * meter.fps))); } n = Math.min(n, p.most - p.y);
      if (p.y < p.most) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, B.ms.f); gl.viewport(0, 0, room, room); gl.enable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE); gl.useProgram(q.prog.p);
        if (!p.y) { gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); }
        put2(q.prog, [['tA0', q.tex.A0], ['tA1', q.tex.A1], ['tA2', q.tex.A2], ['tE0', q.tex.E0], ['tE1', q.tex.E1], ['tE2', q.tex.E2], ['tLm', q.tex.L]]);
        gl.uniform3fv(u.uE, cam.e); gl.uniform3fv(u.uR, cam.r); gl.uniform3fv(u.uU, cam.u); gl.uniform3fv(u.uF, cam.f); gl.uniform1f(u.uK, cam.k); gl.uniform1f(u.uSpin, cam.spin); gl.uniform1f(u.uT, cam.t); gl.uniform3fv(u['uL[0]'], cam.L); gl.uniform3fv(u['uLc[0]'], cam.Lc); gl.uniform3fv(u.uCore, cam.core);
        if (!p.y) { [1, 2, 3, 4].forEach(function (m) { gl.uniform1f(u.uPart, m); gl.drawArrays(gl.TRIANGLES, 0, 576 * 6); }); } // 先画底下的筒身，被挡住的方块就不用上色了
        gl.bindVertexArray(q.vao); gl.bindBuffer(gl.ARRAY_BUFFER, q.buf); gl.vertexAttribPointer(0, 3, gl.UNSIGNED_SHORT, true, 10, 10 * p.y); gl.vertexAttribPointer(1, 4, gl.UNSIGNED_BYTE, true, 10, 10 * p.y + 6); gl.uniform1f(u.uPart, 0); gl.uniform1i(u.uFrom, p.y); gl.drawArraysInstanced(gl.TRIANGLES, 0, 36, n * 24); gl.bindVertexArray(vao); gl.disable(gl.DEPTH_TEST); p.y += n; return;
      }
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, B.ms.f); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, B.a.f); gl.blitFramebuffer(0, 0, room, room, 0, 0, room, room, gl.COLOR_BUFFER_BIT, gl.NEAREST);
      var pass = function (from, to, dx, dy, hi, s) { gl.bindFramebuffer(gl.FRAMEBUFFER, to.f); gl.viewport(0, 0, to.n, to.n); gl.useProgram(q.blur.p); put2(q.blur, [['t', from.t]]); gl.uniform2f(q.blur.u.d, dx, dy); gl.uniform1f(q.blur.u.hi, hi); gl.uniform1f(q.blur.u.s, s); gl.drawArrays(gl.TRIANGLES, 0, 3); };
      pass(B.a, B.s1, 1.6, 0, 1, 4); pass(B.s1, B.s2, 0, 1, 0, 1); pass(B.s2, B.w1, 1.6, 0, 0, 4); pass(B.w1, B.w2, 0, 1, 0, 1);
      gl.bindFramebuffer(gl.FRAMEBUFFER, p.film.f); gl.viewport(0, 0, room, room); gl.useProgram(q.mix.p); put2(q.mix, [['t', B.a.t], ['b1', B.s2.t], ['b2', B.w2.t]]); gl.uniform1f(q.mix.u.n, room); gl.drawArrays(gl.TRIANGLES, 0, 3); p.done = true;
    }
    function ringDevelop(n, o) {
      var q = hoop; if (dead || !q || !q.ready || !warm()) { return false; } var S = sets.ring || (sets.ring = { bin: [], a: null, b: null, c: null, t0: 0, D: .5, gap: .5, fast: 0 }); frame(o.now); if (S.turn === o.now) { return !!S.a; } S.turn = o.now; q.vm = 260; o.R = n;
      if (S.a && S.seen !== meter.previous && o.now - S.seen > 1.2) { [S.a, S.b, S.c].forEach(function (p) { if (p) { S.bin.push(p.film); } }); S.a = S.b = S.c = null; } follow(S, o, o.now); turnover(S, o.now); var fast = S.fast > 1;
      if (S.c && fast && S.c.gap > .4) { S.bin.push(S.c.film); S.c = null; }
      if (!S.c) {
        S.gap = fast ? .07 : S.a ? .9 : .4; var room = fast ? 896 : Math.min(1792, Math.max(896, Math.ceil(n * 1.12 / 64) * 64)), p = ahead(S, o, S.gap * (S.a ? 2 : 1)); if (!S.a && fast) { room = 896; } p.lift = opt.lift(p.a);
        for (var i = S.bin.length - 1; i >= 0; i -= 1) { if (S.bin[i].w !== room && S.bin.length > 2) { burn(S.bin.splice(i, 1)[0]); } } var f = S.bin.filter(function (b) { return b.w === room; })[0]; if (f) { S.bin.splice(S.bin.indexOf(f), 1); } else { f = film(room, room, true); }
        S.c = { cam: ringView(p), b: studio(room), film: f, y: 0, most: Math.min(q.n, Math.ceil(q.most * (fast ? .28 : 1))), gap: S.gap };
      }
      ringExpose(S); if (S.c && S.c.done) { turnover(S, o.now); } return !!S.a;
    }
    function ring(n, o) {
      if (!ringDevelop(n, o)) { return null; } n = Math.ceil(n / 8) * 8; size(n, n); var S = sets.ring, q = warpR, c = ringView(o), k = mixOf(S, o.now), A = S.a, B = S.b || S.a;
      gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, n, n); gl.enable(gl.SCISSOR_TEST); gl.scissor(0, 0, n, n); gl.useProgram(q.p); put2(q, [['t0', A.film.t], ['t1', B.film.t]]);
      put(q, { uE: c.e, uR: c.r, uU: c.u, uF: c.f, uK: c.k, uN: [n, n], uMix: k, uS: [A.cam.spin - c.spin, B.cam.spin - c.spin], E0: A.cam.e, R0: A.cam.r, U0: A.cam.u, F0: A.cam.f, E1: B.cam.e, R1: B.cam.r, U1: B.cam.u, F1: B.cam.f });
      gl.drawArrays(gl.TRIANGLES, 0, 3); gl.disable(gl.SCISSOR_TEST); return cv;
    }

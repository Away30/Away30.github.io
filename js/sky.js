/*
 * 今夜星空：按日期算太阳、月亮、行星在哪儿，画一张 22:00 的星图，再列升落时间。给深空日报用（js/daily.js）。
 * 行星用 JPL 的近似轨道根数，月亮用 Meeus 的主要项，误差在十分之一度上下，升落时间差不出一两分钟。
 * 不问读者在哪儿：纬度按北纬 35 度，经度按读者的时区。
 */
(function (root) {
  'use strict';
  var RAD = Math.PI / 180, LAT = 35, R = 300;
  var KEPLER = { // a、e、i、L、近日点黄经、升交点黄经，后六个是每百年的变化
    水星: [0.38709927, 0.20563593, 7.00497902, 252.2503235, 77.45779628, 48.33076593, 3.7e-7, 1.906e-5, -0.00594749, 149472.67411175, 0.16047689, -0.12534081],
    金星: [0.72333566, 0.00677672, 3.39467605, 181.9790995, 131.60246718, 76.67984255, 3.9e-6, -4.107e-5, -0.0007889, 58517.81538729, 0.00268329, -0.27769418],
    地球: [1.00000261, 0.01671123, -1.531e-5, 100.46457166, 102.93768193, 0, 5.62e-6, -4.392e-5, -0.01294668, 35999.37244981, 0.32327364, 0],
    火星: [1.52371034, 0.0933941, 1.84969142, -4.55343205, -23.94362959, 49.55953891, 1.847e-5, 7.882e-5, -0.00813131, 19140.30268499, 0.44441088, -0.29257343],
    木星: [5.202887, 0.04838624, 1.30439695, 34.39644051, 14.72847983, 100.47390909, -0.00011607, -0.00013253, -0.00183714, 3034.74612775, 0.21252668, 0.20469106],
    土星: [9.53667594, 0.05386179, 2.48599187, 49.95424423, 92.59887831, 113.66242448, -0.0012506, -0.00050991, 0.00193609, 1222.49362201, -0.41897216, -0.28867794]
  };
  function sin(x) { return Math.sin(x * RAD); }
  function cos(x) { return Math.cos(x * RAD); }
  function mod(x) { return (x % 360 + 360) % 360; }
  function half(x) { return mod(x + 180) - 180; }

  function helio(name, T) {
    var k = KEPLER[name].slice(0, 6).map(function (v, i) { return v + KEPLER[name][i + 6] * T; }), M = half(k[3] - k[4]) * RAD, E = M;
    for (var i = 0; i < 8; i += 1) { E -= (E - k[1] * Math.sin(E) - M) / (1 - k[1] * Math.cos(E)); }
    var x = k[0] * (Math.cos(E) - k[1]), y = k[0] * Math.sqrt(1 - k[1] * k[1]) * Math.sin(E), w = k[4] - k[5], O = k[5], I = k[2];
    return [(cos(w) * cos(O) - sin(w) * sin(O) * cos(I)) * x - (sin(w) * cos(O) + cos(w) * sin(O) * cos(I)) * y, (cos(w) * sin(O) + sin(w) * cos(O) * cos(I)) * x - (sin(w) * sin(O) - cos(w) * cos(O) * cos(I)) * y, sin(w) * sin(I) * x + cos(w) * sin(I) * y];
  }
  // 返回黄经、黄纬（度）和距离；t 是毫秒时间戳
  function ecliptic(name, t) {
    var T = (t / 864e5 - 10957.5 + 69 / 86400) / 36525, e, p, x, y, z;
    if (name === '月亮') {
      var L = 218.3164477 + 481267.88123421 * T, D = 297.8501921 + 445267.1114034 * T, S = 357.5291092 + 35999.0502909 * T, M = 134.9633964 + 477198.8675055 * T, F = 93.272095 + 483202.0175233 * T;
      return [mod(L + 6.288774 * sin(M) + 1.274027 * sin(2 * D - M) + 0.658314 * sin(2 * D) + 0.213618 * sin(2 * M) - 0.185116 * sin(S) - 0.114332 * sin(2 * F) + 0.058793 * sin(2 * D - 2 * M) + 0.057066 * sin(2 * D - S - M) + 0.053322 * sin(2 * D + M) + 0.045758 * sin(2 * D - S) - 0.040923 * sin(S - M) - 0.03472 * sin(D) - 0.030383 * sin(S + M) + 0.015327 * sin(2 * D - 2 * F)),
        5.128122 * sin(F) + 0.280602 * sin(M + F) + 0.277693 * sin(M - F) + 0.173237 * sin(2 * D - F) + 0.055413 * sin(2 * D - M + F) + 0.046271 * sin(2 * D - M - F) + 0.032573 * sin(2 * D + F),
        385000.56 - 20905.355 * cos(M) - 3699.111 * cos(2 * D - M) - 2955.968 * cos(2 * D) - 569.925 * cos(2 * M) + 48.888 * cos(S) + 246.158 * cos(2 * D - 2 * M) - 152.138 * cos(2 * D - S - M) - 170.733 * cos(2 * D + M) - 204.586 * cos(2 * D - S) - 129.62 * cos(S - M) + 108.743 * cos(D) + 104.755 * cos(S + M) + 10.321 * cos(2 * D - 2 * F) + 79.661 * cos(M - 2 * F) - 34.782 * cos(4 * D - M) - 23.21 * cos(3 * M) - 21.636 * cos(4 * D - 2 * M) + 24.208 * cos(2 * D + S - M) + 30.824 * cos(2 * D + S)];
    }
    e = helio('地球', T); p = name === '太阳' ? [0, 0, 0] : helio(name, T); x = p[0] - e[0]; y = p[1] - e[1]; z = p[2] - e[2];
    return [mod(Math.atan2(y, x) / RAD + 1.3969713 * T), Math.atan2(z, Math.hypot(x, y)) / RAD, Math.hypot(x, y, z)]; // 加上岁差，换到当天的春分点
  }
  function equator(q) { var o = 23.4393, x = cos(q[1]) * cos(q[0]), y = cos(q[1]) * sin(q[0]), z = sin(q[1]); return [mod(Math.atan2(y * cos(o) - z * sin(o), x) / RAD), Math.asin(y * sin(o) + z * cos(o)) / RAD]; }
  function sidereal(t, lon) { return mod(280.46061837 + 360.98564736629 * (t / 864e5 - 10957.5) + lon); }
  // 地平高度和方位（北 0，东 90）
  function horizon(ra, dec, st) { var h = st - ra; return [Math.asin(sin(LAT) * sin(dec) + cos(LAT) * cos(dec) * cos(h)) / RAD, mod(Math.atan2(-cos(dec) * sin(h), sin(dec) * cos(LAT) - cos(dec) * sin(LAT) * cos(h)) / RAD)]; }
  function look(name, t, lon) { var q = ecliptic(name, t), e = equator(q), a = horizon(e[0], e[1], sidereal(t, lon)); if (name === '月亮') { a[0] -= 0.95 * cos(a[0]); } return a; } // 月亮近，要算上视差
  function phase(t) { return mod(ecliptic('月亮', t)[0] - ecliptic('太阳', t)[0]); } // 0 新月，90 上弦，180 满月，270 下弦
  function near(target, t) { for (var i = 0; i < 6; i += 1) { t += half(target - phase(t)) / 12.1907 * 864e5; } return t; } // 离 t 最近的那次

  // 读者的时区：zone 是这天晚上钟表用的，lon 按标准时间算，夏令时不影响经度
  function place(day) {
    var p = day.split('-').map(Number), off = function (m, d) { return -new Date(p[0], m, d, 22).getTimezoneOffset() / 60; };
    return { zone: off(p[1] - 1, p[2]), lon: Math.min(off(0, 1), off(6, 1)) * 15 };
  }

  // 这天 16:00 到第二天 9:00，每颗在天黑时段里露面的，列出升起和落下的时刻
  function night(day, at) {
    var zero = Date.parse(day + 'T00:00:00Z') - at.zone * 36e5, time = function (h) { return zero + h * 36e5; }, alt = function (n, h) { return look(n, time(h), at.lon)[0]; };
    var edge = function (n, a, b, up, line) { // 在 a 到 b 之间找穿过 line 的时刻，精确到分
      for (var h = a; h < b; h += 0.25) { var x = alt(n, h) - line, y = alt(n, h + 0.25) - line; if (up ? x < 0 && y >= 0 : x >= 0 && y < 0) { var l = h, r = h + 0.25; while (r - l > 0.004) { var m = (l + r) / 2; if ((alt(n, m) >= line) === up) { r = m; } else { l = m; } } return r; } }
      return null;
    };
    var dusk = edge('太阳', 12, 24, false, -6), dawn = edge('太阳', 24, 36, true, -6), list = [];
    ['月亮', '水星', '金星', '火星', '木星', '土星'].forEach(function (n) {
      var seen = 0; for (var h = dusk; h <= dawn; h += 0.25) { if (alt(n, h) > (n === '月亮' ? 2 : 6)) { seen += 0.25; } }
      if (seen < 0.5) { return; }
      var line = n === '月亮' ? -0.83 : -0.57, up = alt(n, dusk) > line, rise = up ? edge(n, dusk - 15, dusk, true, line) : edge(n, dusk, dawn, true, line), set = edge(n, up ? dusk : rise, (up ? dusk : rise) + 16, false, line);
      list.push({ name: n, rise: rise, set: set });
    });
    return { list: list, dusk: dusk, dawn: dawn, time: time };
  }
  function clock(h) { var m = Math.round(((h % 24) + 24) % 24 * 60) % 1440; return ('0' + Math.floor(m / 60)).slice(-2) + ':' + ('0' + m % 60).slice(-2); }

  // 满月、新月、上下弦登在当天和第二天；满月若是一年里最近的一次，把距离也写上
  function moon(day, at) {
    var zero = Date.parse(day + 'T00:00:00Z') - at.zone * 36e5, noon = zero + 72e6, lit = Math.round((1 - cos(phase(noon))) * 50), out = '月面照亮 ' + lit + '%';
    [['新月', 0], ['上弦', 90], ['满月', 180], ['下弦', 270]].forEach(function (k) {
      var t = near(k[1], noon), ago = Math.floor((zero - t) / 864e5) + 1; if (ago !== 0 && ago !== 1) { return; }
      var d = new Date(t + at.zone * 36e5), far = ecliptic('月亮', t)[2], best = k[1] === 180;
      out = (d.getUTCMonth() + 1) + ' 月 ' + d.getUTCDate() + ' 日' + k[0];
      for (var i = -13; best && i <= 13; i += 1) { if (i) { var o = near(180, t + i * 29.5306 * 864e5); if (new Date(o + at.zone * 36e5).getUTCFullYear() === d.getUTCFullYear() && ecliptic('月亮', o)[2] < far + 300) { best = false; } } }
      if (best) { out += '，' + d.getUTCFullYear() + ' 年最近的一次，' + (far / 1e4).toFixed(1) + ' 万公里'; }
    });
    return out;
  }

  // 整个天空：正中是头顶，边上一圈是地平线，上北下南，左东右西
  function spot(a) { var r = Math.tan((90 - a[0]) / 2 * RAD) * R; return [-r * sin(a[1]), -r * cos(a[1])]; }
  function n1(x) { return Math.round(x * 10) / 10; }
  function chart(D, day, at, names) {
    var t = Date.parse(day + 'T22:00:00Z') - at.zone * 36e5, st = sidereal(t, at.lon), size = {}, lines = '', put = [], marks = '';
    var sky = function (ra, dec) { var a = horizon(ra / 10, dec / 10, st); return a[0] > 1 ? spot(a).map(n1) : null; };
    for (var i = 0; i < D.stars.length; i += 3) { var s = sky(D.stars[i], D.stars[i + 1]); if (s) { var w = Math.max(1.8, 9 - D.stars[i + 2] * 0.17).toFixed(0); size[w] = (size[w] || '') + 'M' + s.join(' ') + 'h0'; } }
    D.lines.forEach(function (l) { var was = null; for (var j = 0; j < l.length; j += 2) { var q = sky(l[j], l[j + 1]); if (q) { lines += (was ? 'L' : 'M') + q.join(' '); } was = q; } });
    var box = [[-316, -14, -270, 14], [270, -14, 316, 14], [-16, -300, 16, -262], [-16, 262, 16, 300]], hit = function (b) { return box.some(function (c) { return b[0] < c[2] && b[2] > c[0] && b[1] < c[3] && b[3] > c[1]; }); };
    names.forEach(function (n) { var a = look(n, t, at.lon); if (a[0] > 0) { var p = spot(a).map(n1), r = n === '月亮' ? 15 : 8; put.push([n, p, r]); box.push([p[0] - r, p[1] - r, p[0] + r, p[1] + r]); } });
    put.forEach(function (q) { // 名字放在右、左、上、下里头一个不压到别的字的位置
      var x = q[1][0], y = q[1][1], r = q[2], f = x < 0 ? 1 : -1, tries = [[f, 0], [-f, 0], [f, -1], [f, 1], [0, -1], [0, 1]].map(function (d) { var cx = x + d[0] * (r + 40), cy = y + d[1] * (d[0] ? 24 : r + 20); return [cx - 33, cy - 16, cx + 33, cy + 16]; }), b = tries.filter(function (c) { return !hit(c); })[0] || tries[0]; box.push(b);
      var body = '<circle cx="' + x + '" cy="' + y + '" r="' + r + '"/>';
      if (q[0] === '月亮') { // 亮的一面朝着太阳
        var ph = phase(t), k = -cos(ph) * r, sun = spot(look('太阳', t, at.lon)), turn = Math.atan2(sun[1] - y, sun[0] - x) / RAD; body = '<circle class="sk-n" cx="' + x + '" cy="' + y + '" r="' + r + '"/><path transform="translate(' + x + ' ' + y + ') rotate(' + turn.toFixed(0) + ')" d="M0 ' + (-r) + 'A' + r + ' ' + r + ' 0 0 1 0 ' + r + 'A' + n1(Math.abs(k)) + ' ' + r + ' 0 0 ' + (k > 0 ? 1 : 0) + ' 0 ' + (-r) + 'z"/>';
      }
      marks += '<g class="' + (q[0] === '月亮' ? 'sk-m' : 'sk-p') + '">' + body + '<text x="' + n1((b[0] + b[2]) / 2) + '" y="' + n1(b[1] + 27) + '">' + q[0] + '</text></g>';
    });
    return '<svg class="sk" viewBox="-306 -306 612 612" role="img" aria-label="22:00 的星图"><circle class="sk-b" r="' + R + '"/><path class="sk-l" d="' + lines + '"/>' + Object.keys(size).map(function (w) { return '<path class="sk-s" stroke-width="' + w + '" d="' + size[w] + '"/>'; }).join('') + marks + [['北', 0, -272], ['南', 0, 288], ['东', -280, 9], ['西', 280, 9]].map(function (d) { return '<text class="sk-d" x="' + d[1] + '" y="' + d[2] + '">' + d[0] + '</text>'; }).join('') + '</svg>';
  }

  // D：{ stars, lines }；at 不传就按东八区
  function html(D, day, at) {
    at = at || { zone: 8, lon: 120 }; var N = night(day, at), lon = Math.round(at.lon);
    var rows = N.list.map(function (b) { return '<tr><th scope="row">' + b.name + '</th><td>' + (b.rise === null ? '' : clock(b.rise)) + '</td><td>' + (b.set === null ? '' : clock(b.set)) + '</td></tr>'; }).join('');
    return '<div class="np-sky">' + chart(D, day, at, N.list.map(function (b) { return b.name; })) + '<div><table><thead><tr><th></th><th scope="col">升起</th><th scope="col">落下</th></tr></thead><tbody>' + rows + '</tbody></table>\n<p class="np-c">' + moon(day, at) + '</p>\n<p class="np-c">22:00 星图，北纬 ' + LAT + '°，' + (lon < 0 ? '西' : '东') + '经 ' + Math.abs(lon) + '°</p></div></div>';
  }
  root.AwaySky = { html: html, night: night, moon: moon, look: look, place: place, clock: clock };
}(typeof self === 'object' ? self : globalThis));

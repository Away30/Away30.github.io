/*
 * 深空日报：网页按当天的日期自己排版，不用每天生成，也不用每天提交。
 * 数据写在页面里（scripts/radio/build.py 放进去的 .np-data）；build.py 也用这个文件排一份静态的，给没有脚本的人看。
 * 每天放哪首歌：dated 指定了就用指定的；博主这天或前一天发了新歌就放新歌；都没有就从老歌里挑最久没放的。
 * 头版文字：有 agy 写的稿子用稿子，没有就用那首歌的歌词和博主自己的感想。见闻每天换一篇，没登过的先登。
 * 只看“到那天为止”已有的内容，所以翻回往期，看到的还是当时那一期。
 */
(function (root, make) { root.AwayDaily = make(); if (typeof document === 'object' && document.querySelector('.np') && root.AwayPages) { root.AwayPages.run(); } }(typeof self === 'object' ? self : globalThis, function () {
  'use strict';
  var BORN = num('2022-01-19'), STEP = 86400 * 17 / 149597870.7; // 和 js/voyage.js 同一个算法：每秒 17 公里，一天多少天文单位
  var NEXT = [['月球', 0.0026, 'moon'], ['火星', 0.52, 'mars'], ['木星', 4.20, 'jupiter'], ['土星', 8.58, 'saturn'], ['天王星', 18.2, 'uranus'], ['海王星', 29.1, 'neptune'], ['冥王星', 38.5, 'pluto']];
  var PLAY = '<svg width="14" height="15" viewBox="0 0 20 22" aria-hidden="true"><path d="M2 1.6v18.8a1 1 0 0 0 1.5.86l15.6-9.4a1 1 0 0 0 0-1.72L3.5.74A1 1 0 0 0 2 1.6z" fill="currentColor"/></svg>';
  function num(s) { var p = s.split('-'); return Date.UTC(+p[0], p[1] - 1, +p[2]) / 864e5; }
  function str(n) { return new Date(n * 864e5).toISOString().slice(0, 10); }
  function dot(s) { return s.replace(/-/g, '.'); }
  function today() { var d = new Date(); return str(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5); }
  function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function phrases(s) { return s.split('|').map(function (p) { return '<i>' + esc(p) + '</i>'; }).join(''); } // | 是允许换行的地方
  function paras(b) { return b.map(function (p) { return '<p>' + esc(p).replace(/^(\d\d:\d\d)/, '<b class="np-t">$1</b>') + '</p>'; }).join('\n'); }
  function rank(id) { var h = 37; for (var i = 0; i < id.length; i += 1) { h = (h * 31 + id.charCodeAt(i)) % 100003; } return h; } // 老歌的先后：打散，但永远是同一个顺序

  // 从 a 天到 b 天，每天挑一个：set 指定的优先；然后是还没登过的，按 list 里的顺序；都登过了就挑最久没登的
  function rota(list, a, b, since, set) {
    var last = [], hits = [], out = [];
    for (var d = a; d <= b; d += 1) {
      var k = set ? set(d) : -1;
      if (k < 0) { for (var i = 0; i < list.length; i += 1) { if (since(list[i]) <= d && (k < 0 || (last[i] || 0) < (last[k] || 0))) { k = i; } } }
      if (k >= 0) { last[k] = d; hits[k] = (hits[k] || 0) + 1; } out.push(k);
    }
    return { out: out, hits: k >= 0 ? hits[k] : 0 };
  }
  // songs：[{ id, date }]；dated：{ 日期: 编号 }。返回那天放哪首、这是第几次放
  function song(songs, dated, first, day) {
    var a = num(first), list = songs.map(function (s) { return { id: s.id, at: num(s.date), n: rank(s.id) }; }).sort(function (x, y) { return x.n - y.n; });
    var own = function (d) { var k = -1; list.forEach(function (s, i) { if (s.at === d && s.at >= a) { k = i; } }); return k; };
    var r = rota(list, a, num(day), function (s) { return s.at; }, function (d) { var id = dated[str(d)], k = -1; if (id) { list.forEach(function (s, i) { if (s.id === id) { k = i; } }); } if (k < 0) { k = own(d); } return k < 0 ? own(d - 1) : k; });
    return { id: list[r.out[r.out.length - 1]].id, hits: r.hits };
  }
  function ready(list, day) { return (list || []).filter(function (x) { return x.from <= day; }); }

  function issue(D, day) {
    var fixed = D.issues[day], dated = {}, at = num(day); Object.keys(D.issues).forEach(function (k) { dated[k] = D.issues[k].song; });
    var p = song(D.songs, dated, D.first, day), s = D.songs.filter(function (x) { return x.id === p.id; })[0], own = ready(s.stories, day), from = function (x) { return num(x.from); };
    var t = rota(D.tales, num(D.first) - 2, at, from).out.slice(-3).reverse().filter(function (k, i, all) { return k >= 0 && all.indexOf(k) === i; }).map(function (k) { return D.tales[k]; }), al = D.almanac.length ? D.almanac[rota(D.almanac, num(D.first), at, from).out.pop()] : null;
    return { day: day, n: at - BORN, song: s, story: fixed || (own.length ? own[(p.hits - 1) % own.length] : null), named: !fixed, line: s.lyrics[(p.hits - 1) % s.lyrics.length] || [s.title], tales: t, luck: fixed && fixed.good ? fixed : al, history: (fixed && fixed.history) || D.history[day.slice(5)], next: NEXT.filter(function (x) { return x[1] > (at - BORN) * STEP; })[0] };
  }
  function planet(D, id, alt) { var s = D.songs.filter(function (x) { return x.id === id; })[0]; return '<img src="/img/radio/' + id + '.webp" alt="' + esc(alt) + '" width="900" height="900"' + (s.ring ? ' class="np-ring"' : '') + '>'; }

  // now：读者的今天。没有脚本时不传，就不放“上一期、下一期”
  function html(D, day, now) {
    var I = issue(D, day), s = I.song, au = (I.n + 0.5) * STEP, lag = au * 499.004784 / 60, p = day.split('-').map(Number), H = I.history, side = [], left = I.next ? Math.floor(I.next[1] / STEP) - I.n : 0;
    var count = I.next ? '<p class="np-n"><strong>' + left + ' 天</strong>后到' + I.next[0] + '</p>' : '', luck = I.luck ? '<span class="np-k">航行黄历</span>\n<p><b>宜</b><span>' + esc(I.luck.good) + '</span></p>\n<p><b class="np-j">忌</b><span>' + esc(I.luck.bad) + '</span></p>' : '';
    var past = H ? '<span class="np-k">' + H.year + ' 年的今天</span>\n' + (H.image ? '<img class="np-e" src="' + H.image + '" alt="' + esc(H.alt) + '" width="900" height="900">\n' : '') + '<p>' + esc(H.text) + '</p>' + (H.credit ? '\n<p class="np-c">' + esc(H.credit) + '</p>' : '') : '';
    if (H && H.image) { side.push('<div>' + past + '</div>'); if (luck || count) { side.push('<div class="np-y">' + luck + count + '</div>'); } } else {
      if (I.next) { side.push('<div class="np-y np-to"><div class="np-ph"><img src="/img/voyage/' + I.next[2] + '.webp" alt="' + I.next[0] + '" width="900" height="900"></div>' + count + '</div>'); }
      if (past) { side.push('<div class="np-y">' + past + '</div>'); } if (luck) { side.push('<div class="np-y">' + luck + '</div>'); }
    }
    var head = I.story ? '<h2>' + phrases(I.story.title) + '</h2>\n' + paras(I.story.body) : '<h2' + (I.line.length > 1 ? ' lang="en"' : '') + '>' + esc(I.line[0]) + '</h2>\n' + (I.line.length > 1 ? '<p class="np-z">' + esc(I.line[1]) + '</p>\n' : '') + (s.note ? '<p>' + esc(s.note) + '</p>\n' : '') + '<p class="np-c">写于 ' + dot(s.date) + '</p>';
    var nav = !now ? '' : (num(day) > num(D.first) ? '<a href="#' + str(num(day) - 1) + '">上一期</a>' : '') + (num(day) < num(now) ? '<a href="#' + str(num(day) + 1) + '">下一期</a>' : '');
    return '<div class="np-m">\n<p>第 ' + I.n + ' 期<br>' + p[0] + ' 年 ' + p[1] + ' 月 ' + p[2] + ' 日 星期' + '日一二三四五六'[(num(day) + 4) % 7] + '</p>\n<h1>深空日报</h1>\n<p>发自 ' + au.toFixed(2) + ' AU 外<br>信号走了 ' + Math.floor(lag / 60) + ' 小时 ' + Math.floor(lag % 60) + ' 分</p>\n</div>\n<div class="np-g">\n<div>\n<div class="np-ph">' + planet(D, s.id, s.title + ' 的星球') + '<a class="np-listen" href="/radio/#' + s.id + '">' + (s.play ? PLAY + (now && day < now ? '听这首' : '听今天这首') : '去这颗星球') + '</a></div>\n' + (I.named ? '<span class="np-k np-w">' + esc(s.title) + ' · ' + esc(s.artist) + '</span>\n' : '') + head + '\n</div>\n<div>' + side.join('\n') + '</div>\n</div>\n<div class="np-s"><h4>星球见闻</h4><span>纯属虚构</span></div>\n<div class="np-3">\n' + I.tales.map(function (t) {
      var name = D.songs.filter(function (x) { return x.id === t.song; })[0].title; return '<article>\n<div class="np-ph">' + planet(D, t.song, '').replace('<img ', '<img loading="lazy" ') + '</div>\n<span class="np-k">' + esc(name) + ' · ' + esc(t.kind) + '</span>\n<h3>' + phrases(t.title) + '</h3>\n' + paras(t.body) + '\n</article>';
    }).join('\n') + '\n</div>' + (nav ? '\n<p class="np-more">' + nav + '</p>' : '');
  }

  function run(alive) {
    var box = document.querySelector('.np'), src = document.querySelector('.np-data'), D; document.documentElement.classList.remove('ra-wait'); if (!box || !src) { return; }
    try { D = JSON.parse(src.textContent); } catch (e) { return; } // 数据读不出来就留着静态那一份
    function show() {
      var now = today(), want = window.location.hash.slice(1); if (now < D.first) { now = D.first; } if (!/^\d{4}-\d\d-\d\d$/.test(want) || want < D.first || want > now) { want = now; }
      if (box.dataset.day === want && box.dataset.live) { return; } box.innerHTML = html(D, want, now); box.dataset.day = want; box.dataset.live = 1;
    }
    function turn() { show(); window.scrollTo({ top: 0, behavior: 'instant' }); }
    function home(e) { // 翻到往期以后再点顶栏的“日报”：回到当天那一期
      var a = e.target.closest && e.target.closest('a[href]'); if (!a || a.hash || !window.location.hash || a.origin !== window.location.origin || a.pathname !== window.location.pathname || e.button || e.metaKey || e.ctrlKey || e.shiftKey) { return; }
      e.preventDefault(); window.history.pushState(window.history.state, '', a.pathname); turn();
    }
    show(); window.addEventListener('hashchange', turn); document.addEventListener('click', home, true); alive.push(function () { window.removeEventListener('hashchange', turn); document.removeEventListener('click', home, true); });
  }
  return { run: run, html: html, issue: issue, song: song, today: today };
}));

/*
 * 深空日报：网页按当天的日期自己排版，不用每天生成，也不用每天提交。
 * 数据写在页面里（scripts/radio/build.py 放进去的 .np-data）；build.py 也用这个文件排一份静态的，给没有脚本的人看。
 * 每天放哪首歌：dated 指定了就用指定的；博主这天或前一天发了新歌就放新歌；都没有就从老歌里挑最久没放的。
 * 报上只登当天的事：头版是当天那颗星球的见闻，博主以前写的感想不登，当天和前一天新写的才登。还没有见闻稿子的歌，头版放歌词。
 * 今夜星空由 js/sky.js 算。
 * 只看“到那天为止”已有的内容，所以翻回往期，看到的还是当时那一期。
 */
(function (root, make) { root.AwayDaily = make(root); if (typeof document === 'object' && document.querySelector('.np') && root.AwayPages) { root.AwayPages.run(); } }(typeof self === 'object' ? self : globalThis, function (root) {
  'use strict';
  var BORN = num('2022-01-19'), STEP = 86400 * 17 / 149597870.7; // 和 js/voyage.js 同一个算法：每秒 17 公里，一天多少天文单位
  var NEXT = [['月球', 0.0026], ['火星', 0.52], ['木星', 4.20], ['土星', 8.58], ['天王星', 18.2], ['海王星', 29.1], ['冥王星', 38.5]];
  var PLAY = '<svg width="14" height="15" viewBox="0 0 20 22" aria-hidden="true"><path d="M2 1.6v18.8a1 1 0 0 0 1.5.86l15.6-9.4a1 1 0 0 0 0-1.72L3.5.74A1 1 0 0 0 2 1.6z" fill="currentColor"/></svg>';
  function num(s) { var p = s.split('-'); return Date.UTC(+p[0], p[1] - 1, +p[2]) / 864e5; }
  function str(n) { return new Date(n * 864e5).toISOString().slice(0, 10); }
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
    var p = song(D.songs, dated, D.first, day), s = D.songs.filter(function (x) { return x.id === p.id; })[0], from = function (x) { return num(x.from); }, age = at - num(s.date);
    var told = ready(D.tales, day).filter(function (x) { return x.song === p.id; }), al = D.almanac.length ? D.almanac[rota(D.almanac, num(D.first), at, from).out.pop()] : null;
    return { day: day, n: at - BORN, no: at - num(D.first) + 1, song: s, fresh: age === 0 || age === 1, story: fixed && fixed.title ? fixed : null, line: s.lyrics[(p.hits - 1) % s.lyrics.length] || [s.title], tale: told.length ? told[(p.hits - 1) % told.length] : null, luck: fixed && fixed.good ? fixed : al, history: (fixed && fixed.history) || D.history[day.slice(5)], next: NEXT.filter(function (x) { return x[1] > (at - BORN) * STEP; })[0] };
  }
  // 下一站：照这一天已经有的歌和稿子，排出第二天的
  function ahead(D, day) {
    var old = {}, next = str(num(day) + 1), k; for (k in D) { old[k] = D[k]; } old.songs = D.songs.filter(function (s) { return s.date <= day; }); old.tales = ready(D.tales, day);
    var I = issue(old, next); return { id: I.song.id, title: (I.story || I.tale || { title: I.song.title }).title };
  }

  // now：读者的今天。没有脚本时不传，就不放“上一期、下一期”；at：读者的时区，不传按东八区
  function html(D, day, now, at) {
    var I = issue(D, day), s = I.song, p = day.split('-').map(Number), H = I.history, T = ahead(D, day), left = I.next ? Math.floor(I.next[1] / STEP) - I.n : 0, on = s.artist ? '<em>' + esc(s.artist) + '</em>' : '';
    var part = function (name, title, body) { return '<section class="np-' + name + '">\n<h3>' + title + '</h3>\n' + body + '\n</section>'; }, tale = I.story || I.tale, note = I.fresh && s.note ? '<p>' + esc(s.note) + '</p>' : '';
    var head = tale ? '<p class="np-k">' + (I.story ? '头版' : '星球见闻') + '</p>\n<h2>' + phrases(tale.title) + '</h2>\n' + paras(tale.body) : '<p class="np-k">星球电台</p>\n<h2' + (I.line.length > 1 ? ' lang="en"' : '') + '>' + esc(I.line[0]) + '</h2>' + (I.line.length > 1 ? '\n<p class="np-z">' + esc(I.line[1]) + '</p>' : '') + (note && '\n' + note);
    var past = H ? part('past', '历史上的今天', (H.image ? '<img src="' + H.image + '" alt="' + esc(H.alt) + '" width="900" height="900">\n' : '') + '<p><b>' + H.year + '</b>' + esc(H.text) + '</p>' + (H.credit ? '\n<p class="np-c">' + esc(H.credit) + '</p>' : '')) : '', luck = I.luck ? part('luck', '航行黄历', '<p><b>宜</b><span>' + esc(I.luck.good) + '</span></p>\n<p><b class="np-j">忌</b><span>' + esc(I.luck.bad) + '</span></p>') + '\n' : '';
    var pastDay = day > D.first, laterDay = day < now;
    var nav = !now ? '' : (pastDay ? '<a href="#' + str(num(day) - 1) + '">上一期</a>' : '') +
      '<label class="np-date"><input type="date" aria-label="选择期刊日期" min="' + D.first + '" max="' + now + '" value="' + day + '"></label>' +
      (laterDay ? '<a href="#' + str(num(day) + 1) + '">下一期</a><button type="button" class="np-today">回到今天</button>' : '');
    return '<div class="np-hero">\n<img class="np-bg" src="/img/radio/' + s.id + '-near.webp" alt="' + esc(s.title) + ' 的星球" width="2400" height="1200">\n<header>\n<h1>深空日报</h1>\n<p>第 ' + I.no + ' 期，' + p[0] + ' 年 ' + p[1] + ' 月 ' + p[2] + ' 日 星期' + '日一二三四五六'[(num(day) + 4) % 7] + '</p>\n<p>航行第 ' + I.n + ' 天，距地球 ' + ((I.n + 0.5) * STEP).toFixed(2) + ' AU' + (I.next ? '，' + (left <= 0 ? '今天到' : left + ' 天后到') + I.next[0] : '') + '</p>' + (nav ? '<nav class="np-pick" aria-label="选择日报">' + nav + '</nav>' : '') + '\n</header>\n<article>\n' + head + '\n</article>\n</div>\n<div class="np-low">\n' +
      part('night', '今夜星空', root.AwaySky.html(D, day, at)) + '\n<div>\n' + (H ? past + '\n' + luck + '</div>\n<div>\n' : luck) + part('song', '星球电台', '<a href="/radio/#' + s.id + '">' + (s.play ? '<i>' + PLAY + '</i>' : '') + '<span><strong>' + esc(s.title) + '</strong>' + on + '</span></a>' + (tale ? note && '\n' + note : '')) + '\n' + part('next', '下一站', '<img loading="lazy" src="/img/radio/' + T.id + '.webp" alt="" width="900" height="900">\n<p>' + phrases(T.title) + '</p>') + '\n</div>\n</div>' + (nav ? '\n<p class="np-more">' + nav + '</p>' : '');
  }

  var landed = typeof document !== 'undefined' && document.querySelector('.np'); // 刚打开网页就是日报（不是从别的栏目飞过来）
  function run(alive) {
    var box = document.querySelector('.np'), first = box && box === landed, src = document.querySelector('.np-data'), D; document.documentElement.classList.remove('ra-wait'); if (!box || !src) { return; }
    try { D = JSON.parse(src.textContent); } catch (e) { return; } // 数据读不出来就留着静态那一份
    function show() {
      var now = today(), want = window.location.hash.slice(1); if (now < D.first) { now = D.first; } if (!/^\d{4}-\d\d-\d\d$/.test(want) || want < D.first || want > now || str(num(want)) !== want) { want = now; }
      if (box.dataset.day !== want || box.dataset.live !== now) { box.innerHTML = html(D, want, now, root.AwaySky.place(want)); box.dataset.day = want; box.dataset.live = now; }
      var V = root.AwayVoyage, ids = D.songs.slice().sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; }).map(function (s) { return s.id; });
      if (V && V.skim) { document.documentElement.classList.toggle('np-live', V.skim(ids, issue(D, want).song.id, first)); } first = false; // 背景里飞到这一期的星球
    }
    function turn() {
      window.scrollTo({ top: 0, behavior: 'instant' });
      show();
    }
    function choose(e) {
      var input = e.target;
      if (!input.matches('.np-date input')) { return; }
      var day = input.value;
      if (!day || !input.validity.valid || day === box.dataset.day) { input.value = box.dataset.day; return; }
      if (day === today()) { latest(); } else { window.location.hash = day; }
    }
    function latest() {
      if (window.location.hash) { window.history.pushState(window.history.state, '', window.location.pathname + window.location.search); }
      turn();
    }
    function openToday(e) { if (e.target.closest('.np-today')) { latest(); } }
    function refreshDay() {
      if (!document.hidden && box.dataset.live !== today() && today() >= D.first) { show(); }
    }
    function home(e) { // 翻到往期以后再点顶栏的“日报”：回到当天那一期
      var a = e.target.closest && e.target.closest('a[href]'); if (!a || a.hash || !window.location.hash || a.origin !== window.location.origin || a.pathname !== window.location.pathname || e.button || e.metaKey || e.ctrlKey || e.shiftKey) { return; }
      e.preventDefault(); latest();
    }
    box.addEventListener('change', choose);
    box.addEventListener('click', openToday);
    document.addEventListener('visibilitychange', refreshDay);
    var timer = window.setInterval(refreshDay, 60000);
    alive.push(function () {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', refreshDay);
      box.removeEventListener('change', choose);
      box.removeEventListener('click', openToday);
    });
    show(); window.addEventListener('hashchange', turn); document.addEventListener('click', home, true); alive.push(function () { document.documentElement.classList.remove('np-live'); if (root.AwayVoyage && root.AwayVoyage.surface) { root.AwayVoyage.surface(); } window.removeEventListener('hashchange', turn); document.removeEventListener('click', home, true); });
  }
  return { run: run, html: html, issue: issue, song: song, today: today };
}));

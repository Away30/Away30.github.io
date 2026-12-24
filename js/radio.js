/*
 * 星球电台：把 radio/index.html 里那串歌变成一台收音机。一次显示一首，底下一排小星球用来换歌，苹果 30 秒试听在页面里直接放。
 * 星球、飞船和轨道画在背景画布上（js/voyage.js 的 tune、lap）：换歌 = 飞过去，飞船绕一圈 = 试听放完。
 * 由 js/pages.js 加载，换页后再由它调用一次。日报在 js/daily.js，这里只管“听今天这首”点过来以后接着放。
 */
(function () {
  'use strict';
  var root = document.documentElement, sound = null, wanted = null, landed = !!document.querySelector('.ra'); // wanted：从日报点过来要直接放的那首；landed：是不是直接打开的电台
  function el(tag, cls, html) { var n = document.createElement(tag); if (cls) { n.className = cls; } if (html) { n.innerHTML = html; } return n; }
  function clock(t) { t = Math.floor(t + .05); return Math.floor(t / 60) + ':' + ('0' + t % 60).slice(-2); }
  var PLAY = '<svg width="20" height="22" viewBox="0 0 20 22" aria-hidden="true"><path d="M2 1.6v18.8a1 1 0 0 0 1.5.86l15.6-9.4a1 1 0 0 0 0-1.72L3.5.74A1 1 0 0 0 2 1.6z" fill="currentColor"/></svg>', PAUSE = '<svg width="18" height="20" viewBox="0 0 18 20" aria-hidden="true"><path d="M2 1h4.6v18H2zM11.4 1H16v18h-4.6z" fill="currentColor"/></svg>';
  document.addEventListener('click', function (e) { var a = e.target.closest && e.target.closest('.np-listen'); if (a) { wanted = a.hash.slice(1); } }, true);

  function run(alive) {
    var box = document.querySelector('.ra'), first = landed, V = window.AwayVoyage; landed = false; root.classList.remove('ra-wait'); if (!box || box.classList.contains('ra-live')) { return; }
    var list = box.querySelector('.ra-list'), items = Array.prototype.slice.call(list.children), ids = items.map(function (li) { return li.dataset.id; }), on = -1, raf = 0, said = 0, beat = 0, retried = false;
    var bar = el('div', 'ra-c', '<button type="button">' + PLAY + PAUSE + '</button><div aria-live="off"><b></b><small></small></div>'), key = bar.firstChild, time = bar.querySelector('b'), hint = bar.querySelector('small'), dots = el('div', 'ra-i');
    var row = el('nav', 'ra-s', '<div></div>'), rail = row.firstChild, still = null; row.setAttribute('aria-label', '所有的歌');
    items.forEach(function (li, k) {
      var d = li.querySelector('time').getAttribute('datetime').split('-'), b = el('button', '', '<i><img src="/img/radio/' + ids[k] + '-s.webp" alt="" width="50" height="50" loading="lazy" decoding="async"></i>' + +d[1] + '.' + +d[2]);
      b.type = 'button'; b.title = li.querySelector('h2').textContent + '，' + li.querySelector('.ra-a').textContent; b.setAttribute('aria-label', d.map(Number).join('.') + ' ' + b.title); b.onclick = function () { pick(k); }; rail.appendChild(b);
    });
    var dates = items.map(function (li) { return li.querySelector('time').getAttribute('datetime'); }), now = window.AwayDaily.today(), tonight = now < box.dataset.first ? ids[ids.length - 1] : window.AwayDaily.song(ids.map(function (id, k) { return { id: id, date: dates[k] }; }), JSON.parse(box.dataset.days), box.dataset.first, now).id; // 和日报头版放同一首
    if (dates.indexOf(now) < 0) { var next = el('span', '', '<i></i>今天'); next.setAttribute('aria-hidden', 'true'); rail.appendChild(next); }
    box.classList.add('ra-live'); box.appendChild(row);
    if (!V || !document.getElementById('voyage')) { still = el('img', 'ra-p'); still.alt = ''; box.appendChild(still); } // 画布用不了：放静态星球
    if (!sound) { sound = new Audio(); sound.preload = 'none'; }

    function lap(f) { if (V) { V.lap(f); } }
    function say(k) { said = k; Array.prototype.forEach.call(items[on].querySelectorAll('.ra-w p'), function (p, i) { p.classList.toggle('ra-on', i === k); }); Array.prototype.forEach.call(dots.children, function (b, i) { b.classList.toggle('ra-on', i === k); b.setAttribute('aria-current', i === k); }); }
    function show() { // 时间、飞船的位置、念到第几句
      var T = sound.duration || 30, t = Math.min(sound.currentTime, T), n = dots.children.length, k = Math.min(n - 1, Math.floor(t / T * n)), s = clock(t) + ' / ' + clock(T);
      if (time.textContent !== s) { time.textContent = s; } lap(t / T); if (n && k !== beat) { beat = k; say(k); }
    }
    function frame() { raf = 0; if (sound.paused || on < 0) { return; } show(); raf = requestAnimationFrame(frame); }
    function state() { var p = !sound.paused && !sound.ended; bar.classList.toggle('ra-play', p); key.setAttribute('aria-label', (p ? '暂停 ' : '播放 ') + items[on].querySelector('h2').textContent); if (p && !raf) { raf = requestAnimationFrame(frame); } if (!p) { bar.classList.remove('ra-busy'); } }
    function failed() { // 试听地址偶尔会换：按曲目编号再问一次苹果，还是不行就只留链接
      var a = items[on].querySelector('.ra-l a[href*="music.apple.com"]'), id = a && /[?&]i=(\d+)/.exec(a.href), at = on, area = a && /apple\.com\/([a-z]{2})\//.exec(a.href); if (!sound.getAttribute('src')) { return; }
      var give = function () { if (at !== on) { return; } sound.removeAttribute('src'); bar.classList.remove('ra-busy', 'ra-play'); hint.textContent = '试听没有加载出来，可以听整首'; };
      if (retried || !id) { give(); return; } retried = true;
      fetch('https://itunes.apple.com/lookup?country=' + (area ? area[1] : 'us') + '&id=' + id[1]).then(function (r) { return r.json(); }).then(function (j) { if (at !== on) { return; } if (!j.results[0].previewUrl) { throw new Error('no preview'); } items[on].dataset.preview = sound.src = j.results[0].previewUrl; play(); }).catch(give);
    }
    function play() {
      var url = items[on].dataset.preview; if (!url) { return; } if (sound.getAttribute('src') !== url) { sound.src = url; } if (sound.ended) { sound.currentTime = 0; }
      hint.textContent = '试听，飞船绕一圈正好放完'; bar.classList.add('ra-busy'); var p = sound.play(); if (p) { p.catch(function (e) { if (e.name === 'NotAllowedError') { state(); } }); } state();
    }
    key.onclick = function () { if (sound.paused || sound.ended) { retried = false; play(); } else { sound.pause(); } };
    function pick(k, how) { // how：'open' 刚进来，'hash' 地址栏改的
      if (k === on) { if (!how) { key.click(); } return; } var li = items[k], n = li.querySelectorAll('.ra-w p').length, was = !sound.paused && !sound.ended, link = li.querySelector('.ra-l'); // 再点一下正在听的那颗：播放或暂停
      if (on >= 0) { items[on].classList.remove('ra-on'); var back = bar.querySelector('.ra-l'); if (back) { items[on].insertBefore(back, items[on].querySelector('.ra-n')); } rail.children[on].classList.remove('ra-on'); rail.children[on].removeAttribute('aria-current'); }
      sound.pause(); sound.removeAttribute('src'); on = k; beat = 0; retried = false; lap(0);
      dots.textContent = ''; if (n > 1) { for (var i = 0; i < n; i += 1) { (function (i) { var b = el('button'); b.type = 'button'; b.setAttribute('aria-label', '第 ' + (i + 1) + ' 句'); b.onclick = function () { say(i); }; dots.appendChild(b); }(i)); } }
      li.insertBefore(dots, li.querySelector('.ra-n')); li.insertBefore(bar, dots.nextSibling); bar.appendChild(link); li.classList.add('ra-on'); say(0);
      time.textContent = '0:00 / 0:30'; bar.classList.toggle('ra-mute', !li.dataset.preview); hint.textContent = li.dataset.preview ? '试听，飞船绕一圈正好放完' : '这首没有试听'; state();
      var b = rail.children[k]; b.classList.add('ra-on'); b.setAttribute('aria-current', 'true'); row.scrollTo({ left: b.offsetLeft - (row.clientWidth - 92) / 2, behavior: how === 'open' ? 'instant' : 'smooth' });
      if (still) { still.src = '/img/radio/' + ids[k] + '.webp'; } else { V.tune(ids, ids[k], how === 'open' && first); }
      if (how !== 'hash') { history.replaceState(history.state, '', '#' + ids[k]); }
      if (was || wanted === ids[k]) { play(); } wanted = null;
    }
    function hash() { return ids.indexOf(location.hash.slice(1)); }
    var evs = { play: state, playing: function () { bar.classList.remove('ra-busy'); state(); }, pause: state, waiting: function () { bar.classList.add('ra-busy'); }, ended: function () { show(); lap(1); state(); }, error: failed }, jump = function () { if (hash() >= 0) { pick(hash(), 'hash'); } };
    Object.keys(evs).forEach(function (n) { sound.addEventListener(n, evs[n]); }); window.addEventListener('hashchange', jump);
    alive.push(function () { on = -1; Object.keys(evs).forEach(function (n) { sound.removeEventListener(n, evs[n]); }); window.removeEventListener('hashchange', jump); sound.pause(); lap(0); });
    pick(hash() >= 0 ? hash() : Math.max(0, ids.indexOf(tonight)), 'open');
  }
  window.AwayRadio = { run: run }; if (document.querySelector('.ra') && window.AwayPages) { window.AwayPages.run(); }
}());

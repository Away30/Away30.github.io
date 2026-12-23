/* global document, window */

(function () {
  'use strict';

  function normalizePath(path) {
    var clean = (path || '/').split('?')[0].split('#')[0];
    clean = clean.replace(/index\.html$/, '').replace(/\/+$/, '');
    return clean || '/';
  }

  // 标出当前页面类型和顶栏高亮；站内跳转后由 js/voyage.js 再调用一次
  function markPage(path) {
    var body = document.body;
    var active = document.querySelectorAll('#navbar .cyber-active');
    for (var j = 0; j < active.length; j += 1) active[j].classList.remove('cyber-active');
    if (typeof path !== 'string') body.classList.remove('cyber-home', 'cyber-inner', 'cyber-post');

    if (typeof path === 'string') {
      // 只切高亮，内容还没换
    } else if (document.querySelector('.index-card')) {
      body.classList.add('cyber-home');
    } else {
      body.classList.add('cyber-inner');
    }

    if (typeof path !== 'string' && document.querySelector('.post-content')) {
      body.classList.add('cyber-post');
    }

    var currentPath = normalizePath(typeof path === 'string' ? path : window.location.pathname);
    var navLinks = document.querySelectorAll('#navbar .nav-link[href]');
    for (var i = 0; i < navLinks.length; i += 1) {
      var linkPath = normalizePath(navLinks[i].getAttribute('href'));
      if (linkPath === currentPath || (linkPath !== '/' && currentPath.indexOf(linkPath + '/') === 0)) {
        var item = navLinks[i].closest('.nav-item');
        if (item) item.classList.add('cyber-active');
      }
    }
  }

  function initCyberLayer() {
    var body = document.body;
    if (!body) return;

    markPage();

    var progress = document.createElement('div');
    progress.className = 'cyber-scroll-progress';
    progress.setAttribute('aria-hidden', 'true');
    body.appendChild(progress);

    function updateProgress() {
      var maxScroll = document.documentElement.scrollHeight - window.innerHeight;
      var ratio = maxScroll > 0 ? window.scrollY / maxScroll : 0;
      progress.style.transform = 'scaleX(' + Math.max(0, Math.min(1, ratio)) + ')';
    }

    window.addEventListener('scroll', updateProgress, { passive: true });
    window.addEventListener('resize', updateProgress);
    updateProgress();

    // 星际航行背景。原头图地址挪到 data-hero 上，省得 Fluid 再去预加载一张已经不显示的大图
    var banner = document.getElementById('banner');
    if (banner) {
      banner.setAttribute('data-hero', banner.getAttribute('style') || '');
      banner.style.backgroundImage = 'url("data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==")';
    }
    window.AwayCyber = { mark: markPage };
    var pages = document.createElement('script'); // 栏目换装（歌词集 → 深空电台）
    pages.src = '/js/pages.js';
    pages.async = false;
    body.appendChild(pages);
    var voyage = document.createElement('script');
    voyage.src = '/js/voyage.js';
    voyage.async = false;
    body.appendChild(voyage);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initCyberLayer);
  } else {
    initCyberLayer();
  }
}());

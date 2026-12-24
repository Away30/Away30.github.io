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

  // 顶栏最后一格：友链撤下，换成“航程”。原站 HTML 一个字节都不改，所以在这里换
  function addVoyage() {
    var link = document.querySelector('#navbar .nav-link[href="/links/"]');
    if (!link) return;
    link.setAttribute('href', '/voyage/');
    link.innerHTML = '<svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path fill-rule="evenodd" d="M14.7 1.3c-3.7-.5-6.8.8-8.9 3.8l-2.7.4L1.2 8.2l2.7.5 3.4 3.4.5 2.7 2.7-1.9.4-2.7c3-2.1 4.3-5.2 3.8-8.9ZM10.3 7.2a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3Z"/><path d="M3.3 10.9c-1 .5-1.5 1.7-1.7 3.5 1.8-.2 3-.7 3.5-1.7Z"/></svg> 航程 ';
    link.parentNode.id = 'nav-voyage';
  }

  function initCyberLayer() {
    var body = document.body;
    if (!body) return;

    addVoyage();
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
    var pages = document.createElement('script'); // 栏目换装（歌词集、电影票根、航程）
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

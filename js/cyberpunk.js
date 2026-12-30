/* global document, window */

(function () {
  'use strict';

  function normalizePath(path) {
    var clean = (path || '/').split('?')[0].split('#')[0];
    clean = clean.replace(/index\.html$/, '').replace(/\/+$/, '');
    return clean || '/';
  }

  // 只量居中头图，航程、隐藏标题和 GRE 沿用各自的排版。
  var titleObserver;
  function fitTitle() {
    if (titleObserver) titleObserver.disconnect();
    var title = document.querySelector('#banner .page-header.text-center > #subtitle');
    if (!title || !title.title || /^GRE单词/.test(title.title)) return;
    var head = title.parentElement;
    var probe = document.createElement('span');
    probe.className = 'subtitle-measure';
    probe.setAttribute('aria-hidden', 'true');
    probe.textContent = title.title + '\u00a0'; // Typed 追加的空格
    document.body.appendChild(probe); // 从栏目页切回来时 #banner 可能还处于隐藏状态
    var em = probe.offsetWidth / 100;
    probe.remove();
    if (!em) return;
    var lastWidth;
    function resize() {
      var width = head.clientWidth;
      if (!width || width === lastWidth) return;
      lastWidth = width;
      // 光标是独立的 .h2。字号只设上限，短标题保持原样。
      var room = width - 1.6 * parseFloat(getComputedStyle(document.documentElement).fontSize);
      head.style.setProperty('--title-limit', Math.max(16, Math.floor(room / em)) + 'px');
    }
    resize();
    if (window.ResizeObserver) {
      titleObserver = new ResizeObserver(resize);
      titleObserver.observe(head);
    }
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

    if (typeof path !== 'string') {
      fitTitle();
      // 失效的外站头像在懒加载前换为站名首字，保留原友链和站名。
      var avatar = document.querySelector('.links a[href="https://liuhd.com/"] .link-avatar img');
      if (avatar) {
        var holder = avatar.parentNode;
        holder.classList.add('link-initial');
        holder.setAttribute('aria-hidden', 'true');
        holder.textContent = Array.from(avatar.alt.trim())[0] || '';
      }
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

  // 顶栏最后几格：友链撤下，换成“电台、日报、航程”。原站 HTML 一个字节都不改，所以在这里换
  function addVoyage() {
    var link = document.querySelector('#navbar .nav-link[href="/links/"]'), last = link ? link.parentNode : document.getElementById('nav-voyage');
    if (last && !document.querySelector('#navbar .nav-link[href="/radio/"]')) {
      [['/radio/', '电台', '<circle cx="8" cy="8" r="3.6"/><path fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" d="M11.9 5.6c2 .1 3.4.6 3.5 1.4.2 1.2-3 2.6-7 3.2-4 .5-7.4 0-7.6-1.2-.1-.8 1.2-1.7 3.2-2.4"/>'], ['/daily/', '日报', '<path fill-rule="evenodd" d="M1.5 2.5h10.2v2.3h2.8v7.2a1.7 1.7 0 0 1-1.7 1.7H3.2a1.7 1.7 0 0 1-1.7-1.7V2.5Zm1.9 1.9v2.7h6.4V4.4H3.4Zm0 4.3V10h6.4V8.7H3.4Zm0 2.4v1.2h4.4v-1.2H3.4Zm8.3-4.5v5.2c0 .4.2.7.5.7s.6-.3.6-.7V6.6h-1.1Z"/>']].forEach(function (q) {
        var li = document.createElement('li');
        li.className = 'nav-item nav-own';
        li.innerHTML = '<a class="nav-link" href="' + q[0] + '"><svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">' + q[2] + '</svg> ' + q[1] + ' </a>';
        last.parentNode.insertBefore(li, last);
      });
    }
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
    // 直接打开页面时原主题已启动 Typed。只替换它正在写入的节点，保留原题和样式。
    var less = window.matchMedia('(prefers-reduced-motion: reduce)');
    function showTitle() {
      var old = document.getElementById('subtitle');
      if (!old || !old.title || /^GRE单词/.test(old.title) || (window.Typed && !less.matches)) return;
      var text = old.cloneNode(false), cursor = old.nextElementSibling;
      text.textContent = old.title;
      old.replaceWith(text);
      if (cursor && cursor.classList.contains('typed-cursor')) cursor.remove();
    }
    showTitle();
    if (less.addEventListener) less.addEventListener('change', showTitle);

    // 外部图标库不可用时，搜索和主题开关仍须能辨认。
    var menu = document.getElementById('navbarSupportedContent');
    var toggle = document.getElementById('navbar-toggler-btn');
    if (menu && toggle) {
      var search = menu.querySelector('#search-btn a');
      if (search) search.setAttribute('aria-keyshortcuts', 'Control+/ Meta+/');
      document.addEventListener('keydown', function (event) {
        if (event.defaultPrevented || event.isComposing || event.repeat) return;
        if (search && (event.ctrlKey || event.metaKey) && event.key === '/' && !event.altKey && !event.shiftKey) {
          if (event.target.isContentEditable || event.target.closest('input, textarea, select, [role="textbox"]') ||
              document.querySelector('.modal.show, .fancybox-container, #subtitle[title^="GRE单词"]') ||
              !document.getElementById('modalSearch') || !window.jQuery || !window.jQuery.fn.modal) return;
          event.preventDefault();
          if (menu.classList.contains('show')) toggle.click();
          search.click();
          return;
        }
        if (event.key !== 'Escape' || !menu.classList.contains('show') || document.querySelector('.modal.show')) return;
        event.preventDefault();
        toggle.click();
        toggle.focus({ preventScroll: true });
      });
      function fallbackIcons() {
        ['search-btn', 'color-toggle-btn'].forEach(function (id) {
          var icon = menu.querySelector('#' + id + ' i');
          if (!icon) return;
          var style = getComputedStyle(icon, '::before');
          if (style.content !== 'none' && style.content !== 'normal' &&
              (!document.fonts || document.fonts.check('16px ' + style.fontFamily))) return;
          icon.setAttribute('data-nav-fallback', '');
          icon.innerHTML = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">' +
            (id === 'search-btn' ? '<circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/>' :
              '<circle cx="12" cy="12" r="9"/><path fill="currentColor" d="M12 3a9 9 0 0 0 0 18Z"/>') + '</svg>';
        });
      }
      if (document.fonts) document.fonts.ready.then(fallbackIcons);
      else fallbackIcons();
    }

    var progress = document.createElement('div');
    progress.className = 'cyber-scroll-progress';
    progress.setAttribute('aria-hidden', 'true');
    body.appendChild(progress);

    var awayFromTop;
    function updateProgress() {
      var showTop = window.scrollY >= Math.min(440, window.innerHeight * .7);
      if (showTop !== awayFromTop) {
        awayFromTop = showTop;
        body.classList.toggle('cyber-at-top', !showTop);
      }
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

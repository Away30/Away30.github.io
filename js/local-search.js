/* global CONFIG, jQuery */
// Based on hexo-generator-search (https://github.com/wzpan/hexo-generator-search).
(function ($) {
  'use strict';
  var path = CONFIG.search_path || '/local-search.xml';
  var modal = $('#modalSearch'), input = $('#local-search-input'), result = $('#local-search-result');
  var current = null, entries = null, opened = false;

  // 栏目预读和搜索共用一份 XML。失败不缓存，搜索框已打开时不因切页取消它的请求。
  function readIndex(signal) {
    if (current) return current;
    var request = $.ajax({ url: path, dataType: 'xml' });
    var job = current = new Promise(function (resolve, reject) {
      request.done(function (xml) {
        if (xml && xml.querySelector('entry')) resolve(xml);
        else reject(new Error('empty index'));
      }).fail(function () { reject(new Error('index unavailable')); });
    });
    job.catch(function () { if (current === job) current = null; });
    if (signal) {
      var cancel = function () {
        if (opened || current !== job) return;
        current = null;
        request.abort();
      };
      signal.addEventListener('abort', cancel);
      request.always(function () { signal.removeEventListener('abort', cancel); });
    }
    return job;
  }
  if (path === '/local-search.xml') window.AwaySearch = { readIndex: readIndex };
  if (!modal.length || !input.length || !result.length) return;

  function prepare(xml) {
    // Hexo 的索引存的是 HTML。只取惰性模板里的文字，避免加载图片或把代码当页面插入。
    var tpl = document.createElement('template');
    return $('entry', xml).map(function () {
      var title = $('title', this).text().trim() || 'Untitled';
      tpl.innerHTML = $('content', this).text();
      var text = tpl.content.textContent.trim();
      return { title: title, text: text, url: $('url', this).text().trim(),
        name: title.toLowerCase(), body: text.toLowerCase() };
    }).get();
  }

  function render() {
    if (!opened || !entries) return;
    var query = input.val().trim().toLowerCase();
    result.empty();
    input.removeClass('invalid valid');
    if (!query) return;
    var words = query.split(/[\s-]+/).filter(Boolean);
    if (!words.length) words = [query];
    // 按字面搜索代码符号。高亮用原文，保留大小写。
    var mark = new RegExp(words.map(function (word) {
      return word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    }).join('|'), 'gi');
    var fragment = document.createDocumentFragment();
    entries.forEach(function (entry) {
      if (!entry.body || !words.every(function (w) {
        return entry.name.indexOf(w) >= 0 || entry.body.indexOf(w) >= 0;
      })) return;
      var a = document.createElement('a');
      a.href = entry.url;
      a.className = 'list-group-item list-group-item-action font-weight-bolder search-list-title';
      a.textContent = entry.title;
      fragment.appendChild(a);
      var start = Math.max(0, entry.body.indexOf(words[0]) - 20);
      var snippet = entry.text.slice(start, start + 100);
      var p = document.createElement('p'), from = 0;
      p.className = 'search-list-content';
      snippet.replace(mark, function (found, at) {
        p.appendChild(document.createTextNode(snippet.slice(from, at)));
        var span = document.createElement('span');
        span.className = 'search-word';
        span.textContent = found;
        p.appendChild(span);
        from = at + found.length;
        return found;
      });
      p.appendChild(document.createTextNode(snippet.slice(from) + '...'));
      fragment.appendChild(p);
    });
    input.addClass(fragment.childNodes.length ? 'valid' : 'invalid');
    result[0].appendChild(fragment);
  }

  var visit = 0;
  function begin() {
    opened = true;
    var id = ++visit;
    if (entries) { render(); return; }
    result.html('<div class="m-auto text-center"><div class="spinner-border" role="status"><span class="sr-only">Loading...</span></div><br/>Loading...</div>');
    readIndex().then(function (xml) {
      if (!opened || id !== visit) return;
      entries = prepare(xml);
      render(); // 加载时已输入的文字也要立即查
    }, function () {
      if (!opened || id !== visit) return;
      result.empty().append($('<button type="button" class="btn btn-link">重试</button>').one('click', function () {
        input.trigger('focus');
        begin();
      }));
    });
  }
  input.on('input', render);
  modal.on('show.bs.modal', begin);
  modal.on('shown.bs.modal', function () { input.trigger('focus'); });
  modal.on('hidden.bs.modal', function () {
    opened = false;
    input.val('').removeClass('invalid valid');
    result.empty();
  });
})(jQuery);

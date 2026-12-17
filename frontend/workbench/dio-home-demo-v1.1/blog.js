(function () {
  'use strict';
  function track(name, payload) {
    try { (window.dataLayer = window.dataLayer || []).push({ event: name, payload: payload || {} }); }
    catch (e) { /* noop */ }
  }

  track('blog_page_view', { from: new URLSearchParams(location.search).get('from') || 'direct' });

  // 归类筛选
  var filters = document.querySelectorAll('.bfilter');
  var posts = document.querySelectorAll('.bpost');
  var groups = document.querySelectorAll('.bgroup');
  filters.forEach(function (b) {
    b.addEventListener('click', function () {
      var f = b.getAttribute('data-filter');
      filters.forEach(function (x) { x.classList.toggle('is-on', x === b); });
      posts.forEach(function (p) {
        p.style.display = (f === 'all' || p.getAttribute('data-cat') === f) ? '' : 'none';
      });
      groups.forEach(function (g) {
        g.hidden = f !== 'all' && g.getAttribute('data-group') !== f;
      });
      track('blog_filter', { filter: f });
    });
  });

  // 展开正文
  document.querySelectorAll('.bdetail').forEach(function (d) {
    d.addEventListener('toggle', function () {
      if (d.open) track('blog_article_open', { article: d.getAttribute('data-article') || '' });
    });
  });

  // 测验 CTA 埋点
  document.querySelectorAll('a.bquiz, .bcta a.btn').forEach(function (a) {
    a.addEventListener('click', function () {
      track('blog_quiz_click', { from: new URLSearchParams(a.href.split('?')[1] || '').get('from') || 'blog' });
    });
  });

  // 资源卡与分享链接使用同一篇文章地址；打开后自动展开正文。
  var selected = new URLSearchParams(location.search).get('post') || location.hash.slice(1);
  if (selected) {
    var target = document.getElementById(selected);
    if (target && target.classList.contains('bpost')) {
      var detail = target.querySelector('.bdetail');
      if (detail) detail.open = true;
      target.classList.add('is-target');
      requestAnimationFrame(function () { target.scrollIntoView({ block: 'start' }); });
    }
  }

  var shareToast = document.getElementById('toast');
  var shareTimer = null;
  function shareSay(msg) {
    if (!shareToast) return;
    shareToast.textContent = msg;
    shareToast.classList.add('is-on');
    clearTimeout(shareTimer);
    shareTimer = setTimeout(function () { shareToast.classList.remove('is-on'); }, 2400);
  }
  document.querySelectorAll('[data-share-post]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      var post = btn.closest('.bpost');
      var url = new URL(location.pathname, location.origin);
      if (post) url.searchParams.set('post', post.id);
      url = url.toString();
      var restore = function () {
        btn.textContent = '复制本文链接';
        btn.classList.remove('is-done');
      };
      var done = function (ok) {
        if (ok) {
          btn.textContent = '已复制链接';
          btn.classList.add('is-done');
          shareSay('链接已复制：' + url);
          setTimeout(restore, 2400);
        } else {
          shareSay('复制失败，请手动复制地址栏：' + url);
        }
        track('blog_share_copy', { article: id, ok: ok });
      };
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(url).then(function () { done(true); }, function () { done(false); });
      } else {
        window.prompt('复制这篇文章的链接：', url);
        done(false);
      }
    });
  });

})();

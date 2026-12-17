(function () {
  'use strict';

  function track(name, payload) {
    try {
      (window.dataLayer = window.dataLayer || []).push({ event: name, payload: payload || {} });
      console.info('[track]', name, payload || {});
    } catch (e) { /* noop */ }
  }
  window.dioTrack = track;

  track('resources_page_view', { from: new URLSearchParams(location.search).get('from') || '' });

  // 外链埋点 + UTM + 卡片详情入口：形成 卡片→详情→外链 三级链路
  var pageFrom = new URLSearchParams(location.search).get('from') || 'resources';
  document.querySelectorAll('a[data-track="resource_out"]').forEach(function (a) {
    var id = a.getAttribute('data-id') || '';

    // 外链带上来源芯片（站内链接不加，避免污染锚点）
    if (a.getAttribute('target') === '_blank') {
      try {
        var u = new URL(a.href, location.href);
        u.searchParams.set('utm_source', 'dio');
        u.searchParams.set('utm_medium', 'resources');
        u.searchParams.set('utm_campaign', id);
        a.href = u.toString();
      } catch (e) { /* noop */ }
    }

    a.addEventListener('click', function () {
      track('resource_out', {
        id: id,
        type: a.getAttribute('data-type') || '',
        from: pageFrom
      });
    });
  });

  // 粘性分类条：滚动高亮 + 点击埋点
  var links = Array.prototype.slice.call(document.querySelectorAll('.rjump a[data-jump]'));
  var sections = links.map(function (a) { return document.getElementById(a.getAttribute('data-jump')); });
  links.forEach(function (a) {
    a.addEventListener('click', function () {
      track('resource_jump', { to: a.getAttribute('data-jump') });
    });
  });
  function updateActive() {
    var idx = -1;
    sections.forEach(function (s, i) {
      if (s && s.getBoundingClientRect().top <= 120) idx = i;
    });
    links.forEach(function (a, i) { a.classList.toggle('is-active', i === idx); });
  }
  var ticking = false;
  window.addEventListener('scroll', function () {
    if (ticking) return;
    ticking = true;
    window.requestAnimationFrame(function () { updateActive(); ticking = false; });
  }, { passive: true });
  updateActive();

})();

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

  // 站外资源的访问来源与点击记录。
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
  var jumpBar = document.querySelector('.rjump');
  var header = document.querySelector('.dio-site-head');
  function updateActive() {
    var offset = header.offsetHeight + jumpBar.offsetHeight + 16;
    var idx = -1;
    sections.forEach(function (s, i) {
      if (s && !s.hidden && s.getBoundingClientRect().top <= offset) idx = i;
    });
    links.forEach(function (a, i) { a.classList.toggle('is-active', i === idx); });
  }
  function measureJumpBar() {
    document.documentElement.style.setProperty('--resource-bar-height', jumpBar.offsetHeight + 'px');
    updateActive();
  }
  new ResizeObserver(measureJumpBar).observe(jumpBar);
  var ticking = false;
  window.addEventListener('scroll', function () {
    if (ticking) return;
    ticking = true;
    window.requestAnimationFrame(function () { updateActive(); ticking = false; });
  }, { passive: true });
  var filters = Array.from(document.querySelectorAll('[data-resource-age]'));
  var status = document.getElementById('resource-filter-status');
  function filterByAge(age) {
    var total = 0;
    filters.forEach(function (button) {
      button.setAttribute('aria-pressed', String(button.dataset.resourceAge === age));
    });
    sections.forEach(function (section, index) {
      var count = 0;
      section.querySelectorAll('.resource-card').forEach(function (card) {
        card.hidden = age !== 'all' && !card.dataset.ages.split(' ').includes(age);
        if (!card.hidden) count++;
      });
      section.hidden = count === 0;
      links[index].hidden = section.hidden;
      total += count;
    });
    status.textContent = total ? '显示 ' + total + ' 条资源' : '暂无适合这个年龄段的资源。';
    updateActive();
  }
  filters.forEach(function (button) {
    button.addEventListener('click', function () { filterByAge(button.dataset.resourceAge); });
  });
  filterByAge('all');

})();

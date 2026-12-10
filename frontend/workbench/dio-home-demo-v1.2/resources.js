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

  var backTop = document.querySelector('.resource-back-top');
  if (backTop) {
    var syncBackTop = function () { backTop.hidden = window.scrollY < 360; };
    window.addEventListener('scroll', syncBackTop, { passive: true });
    syncBackTop();
    backTop.addEventListener('click', function () {
      var behavior = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';
      window.scrollTo({ top: 0, behavior: behavior });
    });
  }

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
  var jumpDock = document.querySelector('.resource-jump-dock');
  var ageBar = document.querySelector('.resource-age-filter');
  var sceneButtons = Array.prototype.slice.call(document.querySelectorAll('[data-resource-scene]'));
  var searchInput = document.getElementById('resource-search');
  var resetBtn = document.getElementById('resource-reset-filters');
  var ageButtons = Array.prototype.slice.call(ageBar.querySelectorAll('[data-resource-age]'));

  // 为所有资源卡片补充差异化媒介角标与场景归类，提升快速扫视辨识度
  var typeBadges = {
    video: { cls: 'rmedia-video', label: '▶ 视频' },
    podcast: { cls: 'rmedia-video', label: '♪ 播客' },
    community: { cls: 'rmedia-community', label: '● 同伴社区' },
    app: { cls: 'rmedia-app', label: '◆ 效率应用' },
    book: { cls: 'rmedia-book', label: '■ 延伸阅读' }
  };
  function inferScenes(card) {
    var type = card.getAttribute('data-type') || 'blog';
    var kind = card.getAttribute('data-blog-kind') || '';
    var text = (card.textContent || '').toLowerCase();
    var scenes = [];
    if (type === 'community' || type === 'app') scenes.push('support');
    if (kind.indexOf('评估') >= 0 || kind.indexOf('筛查') >= 0 || kind.indexOf('标准') >= 0 || /评估|量表|测试|诊断|dsm/.test(text)) scenes.push('eval');
    if (kind.indexOf('概念') >= 0 || kind.indexOf('成因') >= 0 || /什么是|体征|神经科学|add|基础/.test(text)) scenes.push('intro');
    if (type === 'book' || type === 'app' || kind.indexOf('支持') >= 0 || kind.indexOf('自我观察') >= 0 || /策略|专注|管理|工作|习惯|自我护理|掌控/.test(text)) scenes.push('daily');
    if (!scenes.length) scenes.push('intro');
    return scenes.join(' ');
  }
  document.querySelectorAll('.resource-card').forEach(function (card) {
    var type = card.getAttribute('data-type') || '';
    var art = card.querySelector('.dio-card-art');
    if (art && typeBadges[type] && !art.querySelector('.rmedia-badge')) {
      var badge = document.createElement('span');
      badge.className = 'rmedia-badge ' + typeBadges[type].cls;
      badge.textContent = typeBadges[type].label;
      art.appendChild(badge);
    }
    if (!card.dataset.scenes) card.dataset.scenes = inferScenes(card);
  });
  function attachFluidNav(bar, items, currentItem) {
    var fluid = bar.querySelector('.resource-nav-fluid');
    var lastPointerX = null;
    function move(item, pointerX) {
      if (!item || !fluid) return;
      var navBox = bar.getBoundingClientRect();
      var itemBox = item.getBoundingClientRect();
      var movement = pointerX == null || lastPointerX == null ? 0 : Math.abs(pointerX - lastPointerX);
      var width = itemBox.width + Math.min(22, movement * 1.5);
      var center = pointerX == null ? itemBox.left + itemBox.width / 2 : pointerX;
      var x = Math.max(3, Math.min(bar.scrollWidth - width - 3, center - navBox.left + bar.scrollLeft - width / 2));
      fluid.style.width = width + 'px';
      fluid.style.transform = 'translateX(' + x + 'px)';
      items.forEach(function (entry) { entry.classList.toggle('is-preview', entry === item); });
      bar.classList.add('has-fluid');
      lastPointerX = pointerX;
    }
    if (window.matchMedia('(pointer: fine)').matches) {
      bar.addEventListener('pointermove', function (event) {
        var item = event.target.closest('button, a');
        if (item && items.indexOf(item) !== -1) move(item, event.clientX);
      });
      bar.addEventListener('pointerleave', function () {
        lastPointerX = null;
        move(currentItem(), null);
      });
      requestAnimationFrame(function () { move(currentItem() || items[0], null); });
    }
    return function () { move(currentItem(), null); };
  }
  var moveAgeFluid = attachFluidNav(ageBar, ageButtons, function () {
    return ageBar.querySelector('[aria-pressed="true"]');
  });
  var moveJumpFluid = attachFluidNav(jumpBar, links, function () {
    return jumpBar.querySelector('a.is-active:not([hidden]), a[aria-current]:not([hidden])') || jumpBar.querySelector('a:not([hidden])');
  });
  var header = document.querySelector('.dio-site-head');
  function updateActive() {
    var offset = header.offsetHeight + jumpDock.offsetHeight + 16;
    var idx = -1;
    sections.forEach(function (s, i) {
      if (s && !s.hidden && s.getBoundingClientRect().top <= offset) idx = i;
    });
    links.forEach(function (a, i) { a.classList.toggle('is-active', i === idx); });
    moveJumpFluid();
  }
  function measureJumpBar() {
    document.documentElement.style.setProperty('--resource-bar-height', jumpDock.offsetHeight + 'px');
    updateJumpFade();
    updateActive();
  }
  function updateJumpFade() {
    jumpDock.classList.toggle('has-more-categories', jumpBar.scrollLeft + jumpBar.clientWidth < jumpBar.scrollWidth - 2);
  }
  jumpBar.addEventListener('scroll', updateJumpFade, { passive: true });
  new ResizeObserver(measureJumpBar).observe(jumpDock);
  var ticking = false;
  window.addEventListener('scroll', function () {
    if (ticking) return;
    ticking = true;
    window.requestAnimationFrame(function () { updateActive(); ticking = false; });
  }, { passive: true });
  var filters = ageButtons;
  var status = document.getElementById('resource-filter-status');
  var urlParams = new URLSearchParams(location.search);
  var validAges = ['all', 'young', 'youth', 'adult', 'senior'];
  var validScenes = ['all', 'intro', 'eval', 'daily', 'support'];
  var rawAge = urlParams.get('age') || 'all';
  var rawScene = urlParams.get('scene') || 'all';
  var activeAge = validAges.indexOf(rawAge) >= 0 ? rawAge : 'all';
  var activeScene = validScenes.indexOf(rawScene) >= 0 ? rawScene : 'all';
  var initialQuery = urlParams.get('q') || '';
  if (searchInput && initialQuery) searchInput.value = initialQuery;
  var ageLabelsMap = { all: '全部年龄', young: '幼儿', youth: '青少年', adult: '成人', senior: '老年' };
  var sceneLabelsMap = { all: '全部场景', intro: '入门科普', eval: '评估与准备', daily: '日常策略', support: '工具与支持' };
  var blogMoreLink = document.querySelector('#source-blog .blog-preview-more a');

  function applyFilters() {
    if (window.dioBlogCatalog && window.dioBlogCatalog.renderPreviewForScene) {
      window.dioBlogCatalog.renderPreviewForScene(activeScene, activeAge);
    }
    var total = 0;
    var q = searchInput ? searchInput.value.trim().toLowerCase() : '';
    filters.forEach(function (button) {
      button.setAttribute('aria-pressed', String(button.dataset.resourceAge === activeAge));
    });
    sceneButtons.forEach(function (button) {
      button.setAttribute('aria-pressed', String(button.dataset.resourceScene === activeScene));
    });
    moveAgeFluid();
    sections.forEach(function (section, index) {
      var count = 0;
      section.querySelectorAll('.resource-card').forEach(function (card) {
        var matchAge = activeAge === 'all' || (card.dataset.ages || '').split(' ').indexOf(activeAge) >= 0;
        var matchScene = card.dataset.curatedScene === activeScene || activeScene === 'all' || (card.dataset.scenes || '').split(' ').indexOf(activeScene) >= 0;
        var matchQuery = !q || (card.textContent || '').toLowerCase().indexOf(q) >= 0;
        card.hidden = !(matchAge && matchScene && matchQuery);
        if (!card.hidden) count++;
      });
      section.hidden = count === 0;
      links[index].hidden = section.hidden;
      total += count;
    });
    if (blogMoreLink) {
      var qs = new URLSearchParams();
      if (activeScene !== 'all') qs.set('scene', activeScene);
      if (activeAge !== 'all') qs.set('age', activeAge);
      blogMoreLink.href = 'blog.html' + (qs.toString() ? '?' + qs.toString() : '') + '#blog-catalog';
    }
    var parts = [];
    if (activeAge !== 'all') parts.push('年龄：' + ageLabelsMap[activeAge]);
    if (activeScene !== 'all') parts.push('场景：' + sceneLabelsMap[activeScene]);
    if (q) parts.push('关键词：“' + searchInput.value.trim() + '”');
    if (resetBtn) resetBtn.hidden = parts.length === 0;
    status.textContent = total
      ? ('显示 ' + total + ' 条资源' + (parts.length ? ' · ' + parts.join(' · ') : ''))
      : '暂无符合当前筛选条件的资源，可尝试切换场景或清空搜索词。';
    updateActive();
    updateJumpFade();
  }
  filters.forEach(function (button) {
    button.addEventListener('click', function () {
      activeAge = button.dataset.resourceAge;
      applyFilters();
    });
  });
  sceneButtons.forEach(function (button) {
    button.addEventListener('click', function () {
      activeScene = button.dataset.resourceScene;
      applyFilters();
    });
  });
  if (searchInput) {
    searchInput.addEventListener('input', applyFilters);
  }
  if (resetBtn) {
    resetBtn.addEventListener('click', function () {
      activeAge = 'all';
      activeScene = 'all';
      if (searchInput) searchInput.value = '';
      applyFilters();
    });
  }
  applyFilters();
  if (location.hash) {
    var targetId = location.hash.slice(1);
    var targetSec = document.getElementById(targetId);
    if (targetSec && !targetSec.hidden) {
      requestAnimationFrame(function () {
        var topOffset = (header ? header.offsetHeight : 72) + (jumpDock ? jumpDock.offsetHeight : 56) + 12;
        var y = targetSec.getBoundingClientRect().top + window.scrollY - topOffset;
        window.scrollTo({ top: Math.max(0, y), behavior: 'auto' });
        updateActive();
      });
    }
  }

})();

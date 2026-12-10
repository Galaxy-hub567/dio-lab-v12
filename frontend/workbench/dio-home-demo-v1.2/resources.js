(function () {
  'use strict';

  function track(name, payload) {
    try {
      (window.dataLayer = window.dataLayer || []).push({ event: name, payload: payload || {} });
      console.info('[track]', name, payload || {});
    } catch (e) { /* noop */ }
  }
  window.dioTrack = track;

  var urlParams = new URLSearchParams(location.search);
  var pageFrom = urlParams.get('from') || 'resources';
  track('resources_page_view', { from: urlParams.get('from') || '' });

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

  var CURATED_SLUGS = {
    all: [
      'how-do-they-test-for-adhd-what-an-evaluation-looks-like',
      'find-your-adhd-type-with-our-adhd-quiz-inattentive-hyperactive-or-combined',
      'took-an-adult-adhd-quiz-10-coping-strategies-to-use-now',
      'adhd-in-teens-spot-signs-support-success-take-a-quiz',
      'your-guide-to-an-adult-adhd-diagnosis-what-to-do-after-an-adhd-quiz'
    ],
    intro: [
      'what-is-adhd-your-guide-to-symptoms-types-diagnosis',
      'find-your-adhd-type-with-our-adhd-quiz-inattentive-hyperactive-or-combined',
      'is-add-real-what-the-term-means-today',
      'what-causes-adhd-in-the-brain-dopamine-brain-networks-and-development-explained',
      'adhd-in-women-a-guide-to-hidden-symptoms'
    ],
    eval: [
      'how-do-they-test-for-adhd-what-an-evaluation-looks-like',
      'adult-adhd-self-report-scale-asrs-v1-1-scoring-and-interpretation-guide',
      'adhd-assessment-for-children-a-parents-guide-to-tools-forms-and-next-steps',
      'who-can-provide-an-official-adhd-diagnosis',
      'dsm-5-adhd-criteria-a-complete-guide-for-adults-and-parents'
    ],
    daily: [
      'took-an-adult-adhd-quiz-10-coping-strategies-to-use-now',
      'thriving-with-adhd-at-work-strategies-advice-an-adhd-quiz',
      'teen-adhd-school-success-15-classroom-solutions-quiz',
      'adhd-masking-quiz-uncover-hidden-symptoms-in-women-adults',
      'high-functioning-adhd-uncover-hidden-signs-with-our-quiz'
    ],
    support: [
      'tdah-test-what-it-means-and-how-to-use-adhd-screening-safely',
      'after-your-adhd-quiz-a-guide-to-your-next-steps',
      'tiktok-adhd-fact-fiction-your-adhd-quiz-for-real-signs',
      'adhd-in-teens-spot-signs-support-success-take-a-quiz',
      'does-my-child-have-adhd-kids-quiz-parent-guide'
    ]
  };

  var AGE_NAMES = { young: '幼儿', youth: '青少年', adult: '成人', senior: '老年' };
  var AGE_LABELS_MAP = { all: '全部年龄', young: '幼儿', youth: '青少年', adult: '成人', senior: '老年' };
  var SCENE_LABELS_MAP = { all: '全部场景', intro: '入门科普', eval: '评估与准备', daily: '日常策略', support: '工具与支持' };

  var TYPE_META = {
    video: { badgeCls: 'rmedia-video', badgeLabel: '▶ 视频', kindLabel: '视频', actLabel: '观看视频' },
    podcast: { badgeCls: 'rmedia-video', badgeLabel: '♪ 播客', kindLabel: '播客', actLabel: '收听播客' },
    community: { badgeCls: 'rmedia-community', badgeLabel: '● 同伴社区', kindLabel: '在线社区', actLabel: '访问社区' },
    app: { badgeCls: 'rmedia-app', badgeLabel: '◆ 效率应用', kindLabel: '应用工具', actLabel: '查看应用' },
    book: { badgeCls: 'rmedia-book', badgeLabel: '■ 延伸阅读', kindLabel: '书籍', actLabel: '查看书籍' }
  };

  var SECTION_SPECS = [
    { id: 'source-blog', apiType: 'blog', isBlog: true },
    { id: 'videos', apiType: 'media', isBlog: false },
    { id: 'communities', apiType: 'community', isBlog: false },
    { id: 'apps', apiType: 'app', isBlog: false },
    { id: 'books', apiType: 'book', isBlog: false }
  ];

  // 粘性分类条与流体背景条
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
  var status = document.getElementById('resource-filter-status');
  var blogMoreLink = document.querySelector('#source-blog .blog-preview-more a');
  var header = document.querySelector('.dio-site-head');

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

  function updateActive() {
    var offset = (header ? header.offsetHeight : 72) + (jumpDock ? jumpDock.offsetHeight : 56) + 16;
    var idx = -1;
    sections.forEach(function (s, i) {
      if (s && !s.hidden && s.getBoundingClientRect().top <= offset) idx = i;
    });
    links.forEach(function (a, i) { a.classList.toggle('is-active', i === idx); });
    moveJumpFluid();
  }
  function updateJumpFade() {
    jumpDock.classList.toggle('has-more-categories', jumpBar.scrollLeft + jumpBar.clientWidth < jumpBar.scrollWidth - 2);
  }
  function measureJumpBar() {
    document.documentElement.style.setProperty('--resource-bar-height', jumpDock.offsetHeight + 'px');
    updateJumpFade();
    updateActive();
  }
  jumpBar.addEventListener('scroll', updateJumpFade, { passive: true });
  if (window.ResizeObserver) new ResizeObserver(measureJumpBar).observe(jumpDock);
  var ticking = false;
  window.addEventListener('scroll', function () {
    if (ticking) return;
    ticking = true;
    window.requestAnimationFrame(function () { updateActive(); ticking = false; });
  }, { passive: true });

  // 渲染纯文本 DOM 卡片（严格防 XSS，不解析 HTML）
  function buildBlogCard(item, activeAge, activeScene) {
    var card = document.createElement('a');
    card.className = 'rcard resource-card blog-source-card';
    var qs = new URLSearchParams();
    qs.set('post', item.key);
    qs.set('page', '1');
    if (activeAge && activeAge !== 'all') qs.set('age', activeAge);
    if (activeScene && activeScene !== 'all') qs.set('scene', activeScene);
    qs.set('from', 'resources');
    card.href = 'blog-article.html?' + qs.toString();
    card.dataset.id = item.key;
    card.dataset.type = 'blog';
    card.dataset.ages = (item.ages || []).join(' ');
    card.dataset.scenes = (item.scenes || []).join(' ');

    var art = document.createElement('span');
    art.className = 'blog-art';
    art.setAttribute('aria-hidden', 'true');
    var img = document.createElement('img');
    img.src = item.coverImage;
    img.alt = '';
    img.loading = 'lazy';
    img.decoding = 'async';
    var badge = document.createElement('span');
    badge.className = 'rmedia-badge rmedia-blog';
    badge.textContent = '文章 · ' + (item.blogKind || '科普文章');
    art.append(img, badge);

    var top = document.createElement('div');
    top.className = 'blog-source-top';
    var kind = document.createElement('span');
    kind.className = 'blog-source-kind';
    kind.textContent = item.blogKind || '科普文章';
    var date = document.createElement('time');
    date.className = 'blog-source-date';
    var dateText = item.sourceDate || '';
    date.dateTime = dateText.replace(/\//g, '-');
    date.textContent = dateText;
    top.append(kind, date);

    var title = document.createElement('h3');
    title.className = 'rcard-t';
    title.textContent = item.title;
    var summary = document.createElement('p');
    summary.className = 'rcard-d';
    summary.textContent = item.summary;
    var byline = document.createElement('p');
    byline.className = 'blog-source-byline';
    byline.textContent = '作者：' + (item.author || 'D.I.O 编辑部');

    var footer = document.createElement('div');
    footer.className = 'rcard-foot';
    var tags = document.createElement('div');
    tags.className = 'resource-card-tags';
    var ageTag = document.createElement('span');
    ageTag.textContent = (item.ages || []).map(function (a) { return AGE_NAMES[a] || a; }).join(' / ');
    tags.appendChild(ageTag);
    var action = document.createElement('span');
    action.className = 'rcard-act';
    action.textContent = '阅读全文 →';
    footer.append(tags, action);

    card.append(art, top, title, summary, byline, footer);
    return card;
  }

  function buildExternalCard(item) {
    var meta = TYPE_META[item.type] || TYPE_META.video;
    var card = document.createElement('a');
    card.className = 'rcard resource-card';
    card.target = '_blank';
    card.rel = 'noopener noreferrer';
    card.dataset.track = 'resource_out';
    card.dataset.id = item.key;
    card.dataset.type = item.type;
    card.dataset.ages = (item.ages || []).join(' ');
    card.dataset.scenes = (item.scenes || []).join(' ');

    // 外链附加 UTM 来源标识
    var finalHref = item.url || '#';
    try {
      var u = new URL(finalHref, location.href);
      u.searchParams.set('utm_source', 'dio');
      u.searchParams.set('utm_medium', 'resources');
      u.searchParams.set('utm_campaign', item.key);
      finalHref = u.toString();
    } catch (e) { /* noop */ }
    card.href = finalHref;
    card.addEventListener('click', function () {
      track('resource_out', { id: item.key, type: item.type, from: pageFrom });
    });

    var art = document.createElement('span');
    art.className = 'dio-card-art';
    art.setAttribute('aria-hidden', 'true');
    var img = document.createElement('img');
    img.className = 'dio-card-art-img';
    img.src = item.coverImage;
    img.alt = '';
    img.loading = 'lazy';
    img.decoding = 'async';
    var badge = document.createElement('span');
    badge.className = 'rmedia-badge ' + meta.badgeCls;
    badge.textContent = meta.badgeLabel;
    art.append(img, badge);

    var title = document.createElement('h3');
    title.className = 'rcard-t';
    title.textContent = item.title;

    var desc = document.createElement('p');
    desc.className = 'rcard-d';
    desc.textContent = item.summary;

    var foot = document.createElement('div');
    foot.className = 'rcard-foot';
    var tags = document.createElement('div');
    tags.className = 'resource-card-tags';
    var ageSpan = document.createElement('span');
    ageSpan.textContent = (item.ages || []).map(function (a) { return AGE_NAMES[a] || a; }).join(' / ');
    var platSpan = document.createElement('span');
    platSpan.textContent = (item.platform ? item.platform + ' · ' : '') + meta.kindLabel;
    tags.append(ageSpan, platSpan);

    var act = document.createElement('span');
    act.className = 'rcard-act';
    act.append(document.createTextNode(meta.actLabel + ' '));
    var arrow = document.createElement('span');
    arrow.setAttribute('aria-hidden', 'true');
    arrow.textContent = '→';
    act.append(arrow);

    foot.append(tags, act);
    card.append(art, title, desc, foot);
    return card;
  }

  // 博客预览区保留原场景精选顺序，同时让管理员新建置顶文章（sortOrder < 100）优先展示
  function pickBlogPreview(items, sceneKey, q) {
    if (q) return items.slice(0, 6);
    var slugs = CURATED_SLUGS[sceneKey] || CURATED_SLUGS.all;
    var byKey = {};
    items.forEach(function (it) { byKey[it.key] = it; });

    var picked = [];
    var used = {};
    // 1. 管理员新建并置顶的新文章优先展示
    items.forEach(function (it) {
      if (typeof it.sortOrder === 'number' && it.sortOrder < 100 && !used[it.key] && picked.length < 5) {
        picked.push(it);
        used[it.key] = true;
      }
    });
    // 2. 按场景精选列表补齐
    slugs.forEach(function (sl) {
      if (byKey[sl] && !used[sl] && picked.length < 5) {
        picked.push(byKey[sl]);
        used[sl] = true;
      }
    });
    // 3. 若筛选后不足 5 篇，从剩余已发布文章按特定年龄优先补齐
    if (picked.length < 5) {
      items.slice().sort(function (a, b) {
        return (a.ages || []).length - (b.ages || []).length;
      }).forEach(function (it) {
        if (!used[it.key] && picked.length < 5) {
          picked.push(it);
          used[it.key] = true;
        }
      });
    }
    return picked;
  }

  // 筛选状态与防竞态请求控制（AbortController + 递增序号）
  var validAges = ['all', 'young', 'youth', 'adult', 'senior'];
  var validScenes = ['all', 'intro', 'eval', 'daily', 'support'];
  var rawAge = urlParams.get('age') || 'all';
  var rawScene = urlParams.get('scene') || 'all';
  var activeAge = validAges.indexOf(rawAge) >= 0 ? rawAge : 'all';
  var activeScene = validScenes.indexOf(rawScene) >= 0 ? rawScene : 'all';
  var initialQuery = urlParams.get('q') || '';
  if (searchInput && initialQuery) searchInput.value = initialQuery;

  var activeController = null;
  var requestSeq = 0;
  var initialHashScrolled = false;

  function fetchCategory(apiType, age, scene, q, signal) {
    var qs = new URLSearchParams({
      type: apiType,
      age: age,
      scene: scene,
      limit: '100',
      offset: '0'
    });
    if (q) qs.set('q', q);
    return fetch('/api/dio-data/catalog/items?' + qs.toString(), {
      signal: signal,
      cache: 'no-store'
    }).then(function (res) {
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return res.json();
    });
  }

  function renderErrorRetry(message) {
    status.textContent = message || '加载资源列表失败，请重试。';
    SECTION_SPECS.forEach(function (spec, idx) {
      var sec = document.getElementById(spec.id);
      if (!sec) return;
      sec.hidden = idx !== 0;
      if (links[idx]) links[idx].hidden = false;
      var grid = sec.querySelector('.rgrid');
      if (grid && idx === 0) {
        grid.replaceChildren();
        var box = document.createElement('div');
        box.className = 'resource-state-box';
        var p = document.createElement('p');
        p.textContent = '无法获取动态资源列表，可能是网络波动或服务器正在唤醒。';
        var retry = document.createElement('button');
        retry.type = 'button';
        retry.className = 'btn btn-secondary';
        retry.textContent = '重试加载';
        retry.addEventListener('click', loadAndRender);
        box.append(p, retry);
        grid.appendChild(box);
      }
    });
  }

  function loadAndRender() {
    if (activeController) activeController.abort();
    activeController = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var seq = ++requestSeq;
    var q = searchInput ? searchInput.value.trim() : '';

    ageButtons.forEach(function (button) {
      button.setAttribute('aria-pressed', String(button.dataset.resourceAge === activeAge));
    });
    sceneButtons.forEach(function (button) {
      button.setAttribute('aria-pressed', String(button.dataset.resourceScene === activeScene));
    });
    moveAgeFluid();

    if (blogMoreLink) {
      var bqs = new URLSearchParams();
      if (activeScene !== 'all') bqs.set('scene', activeScene);
      if (activeAge !== 'all') bqs.set('age', activeAge);
      blogMoreLink.href = 'blog.html' + (bqs.toString() ? '?' + bqs.toString() : '') + '#blog-catalog';
    }

    var filterParts = [];
    if (activeAge !== 'all') filterParts.push('年龄：' + AGE_LABELS_MAP[activeAge]);
    if (activeScene !== 'all') filterParts.push('场景：' + SCENE_LABELS_MAP[activeScene]);
    if (q) filterParts.push('关键词：“' + q + '”');
    if (resetBtn) resetBtn.hidden = filterParts.length === 0;
    status.textContent = '正在加载最新资源…';

    var signal = activeController ? activeController.signal : undefined;
    Promise.all(
      SECTION_SPECS.map(function (spec) {
        return fetchCategory(spec.apiType, activeAge, activeScene, q, signal);
      })
    ).then(function (results) {
      if (seq !== requestSeq) return; // 丢弃过期响应
      var totalShown = 0;

      SECTION_SPECS.forEach(function (spec, idx) {
        var sec = document.getElementById(spec.id);
        var grid = sec ? sec.querySelector('.rgrid') : null;
        if (!sec || !grid) return;

        var rawItems = (results[idx] && results[idx].items) || [];
        var itemsToShow = spec.isBlog ? pickBlogPreview(rawItems, activeScene, q) : rawItems;

        grid.replaceChildren();
        itemsToShow.forEach(function (item) {
          grid.appendChild(spec.isBlog ? buildBlogCard(item, activeAge, activeScene) : buildExternalCard(item));
        });

        sec.hidden = itemsToShow.length === 0;
        if (links[idx]) links[idx].hidden = sec.hidden;
        totalShown += itemsToShow.length;
      });

      status.textContent = totalShown
        ? ('显示 ' + totalShown + ' 条已发布资源' + (filterParts.length ? ' · ' + filterParts.join(' · ') : ''))
        : '暂无符合当前筛选条件的已发布资源，可尝试切换场景或清空搜索词。';

      updateActive();
      updateJumpFade();

      if (!initialHashScrolled && location.hash) {
        initialHashScrolled = true;
        var targetSec = document.getElementById(location.hash.slice(1));
        if (targetSec && !targetSec.hidden) {
          requestAnimationFrame(function () {
            var topOffset = (header ? header.offsetHeight : 72) + (jumpDock ? jumpDock.offsetHeight : 56) + 12;
            var y = targetSec.getBoundingClientRect().top + window.scrollY - topOffset;
            window.scrollTo({ top: Math.max(0, y), behavior: 'auto' });
            updateActive();
          });
        }
      }
    }).catch(function (err) {
      if (err && err.name === 'AbortError') return;
      if (seq !== requestSeq) return;
      renderErrorRetry('加载失败：' + (err && err.message ? err.message : '网络异常'));
    });
  }

  ageButtons.forEach(function (button) {
    button.addEventListener('click', function () {
      activeAge = button.dataset.resourceAge;
      loadAndRender();
    });
  });
  sceneButtons.forEach(function (button) {
    button.addEventListener('click', function () {
      activeScene = button.dataset.resourceScene;
      loadAndRender();
    });
  });

  var searchTimer = 0;
  if (searchInput) {
    searchInput.addEventListener('input', function () {
      clearTimeout(searchTimer);
      searchTimer = setTimeout(loadAndRender, 180);
    });
  }
  if (resetBtn) {
    resetBtn.addEventListener('click', function () {
      activeAge = 'all';
      activeScene = 'all';
      if (searchInput) searchInput.value = '';
      loadAndRender();
    });
  }

  loadAndRender();
})();

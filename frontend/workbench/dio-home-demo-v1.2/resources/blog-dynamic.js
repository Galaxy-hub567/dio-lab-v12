/* =========================================================================
   D.I.O Lab v1.2 — 动态博客目录与文章阅读器（实时对接数据库 FastAPI 接口）
   - blog.html：调用 GET /api/dio-data/catalog/items?type=blog&... 分页筛选展示
   - blog-article.html：调用 GET /api/dio-data/catalog/articles/{slug} 渲染服务端 nh3 净化正文
   ========================================================================= */
(function () {
  'use strict';

  var AGE_NAMES = { young: '幼儿', youth: '青少年', adult: '成人', senior: '老年' };
  var SCENE_NAMES = { all: '全部主题', intro: '入门科普', eval: '评估与准备', daily: '日常策略', support: '筛查与支持' };

  function createBlogCard(item, returnPage, ctx) {
    var card = document.createElement('a');
    card.className = 'rcard resource-card blog-source-card';
    var qs = new URLSearchParams();
    qs.set('post', item.key);
    if (returnPage) qs.set('page', String(returnPage));
    if (ctx && ctx.age && ctx.age !== 'all') qs.set('age', ctx.age);
    if (ctx && ctx.scene && ctx.scene !== 'all') qs.set('scene', ctx.scene);
    if (ctx && ctx.from) qs.set('from', ctx.from);
    card.href = 'blog-article.html?' + qs.toString();
    card.dataset.ages = (item.ages || []).join(' ');
    card.dataset.scenes = (item.scenes || []).join(' ');
    card.dataset.blogKind = item.blogKind || '科普文章';

    var art = document.createElement('span');
    art.className = 'blog-art';
    art.setAttribute('aria-hidden', 'true');
    var image = document.createElement('img');
    image.src = item.coverImage;
    image.alt = '';
    image.loading = 'lazy';
    image.decoding = 'async';
    var badge = document.createElement('span');
    badge.className = 'rmedia-badge rmedia-blog';
    badge.textContent = '文章 · ' + (item.blogKind || '科普文章');
    art.append(image, badge);

    var top = document.createElement('div');
    top.className = 'blog-source-top';
    var kind = document.createElement('span');
    kind.className = 'blog-source-kind';
    kind.textContent = item.blogKind || '科普文章';
    var date = document.createElement('time');
    date.className = 'blog-source-date';
    var dateStr = item.sourceDate || '';
    date.dateTime = dateStr.replace(/\//g, '-');
    date.textContent = dateStr;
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
    var tag = document.createElement('span');
    tag.textContent = (item.ages || []).map(function (age) { return AGE_NAMES[age] || age; }).join(' / ');
    tags.appendChild(tag);
    var action = document.createElement('span');
    action.className = 'rcard-act';
    action.textContent = '阅读全文 →';
    footer.append(tags, action);

    card.append(art, top, title, summary, byline, footer);
    return card;
  }

  /* ---------------- 1. 博客目录页（blog.html） ---------------- */
  function initBlogCatalog() {
    var grid = document.getElementById('blog-catalog-grid');
    if (!grid) return;

    var query = new URLSearchParams(location.search);
    var validAges = ['all', 'young', 'youth', 'adult', 'senior'];
    var validScenes = ['all', 'intro', 'eval', 'daily', 'support'];
    var activeScene = validScenes.indexOf(query.get('scene') || 'all') >= 0 ? (query.get('scene') || 'all') : 'all';
    var activeAge = validAges.indexOf(query.get('age') || 'all') >= 0 ? (query.get('age') || 'all') : 'all';
    var activeFrom = query.get('from') || '';
    var searchInput = document.getElementById('blog-search');
    var ageBar = document.querySelector('.blog-age-filter');
    var ageBtns = ageBar ? Array.prototype.slice.call(ageBar.querySelectorAll('[data-blog-age]')) : [];
    var sceneBtns = Array.prototype.slice.call(document.querySelectorAll('[data-blog-scene]'));
    var status = document.getElementById('blog-page-status');
    var pager = document.getElementById('blog-pagination');
    var perPage = 6;
    var controller = null;
    var reqSeq = 0;

    function moveBlogAgeFluid(target) {
      if (!ageBar) return;
      var fluid = ageBar.querySelector('.resource-nav-fluid');
      var active = target || ageBar.querySelector('[aria-pressed="true"]');
      if (!fluid || !active) return;
      var barBox = ageBar.getBoundingClientRect();
      var btnBox = active.getBoundingClientRect();
      if (!btnBox.width) return;
      var x = Math.max(3, Math.min(ageBar.scrollWidth - btnBox.width - 3, btnBox.left - barBox.left + ageBar.scrollLeft));
      fluid.style.width = btnBox.width + 'px';
      fluid.style.transform = 'translateX(' + x + 'px)';
      ageBtns.forEach(function (entry) { entry.classList.toggle('is-preview', entry === active); });
      ageBar.classList.add('has-fluid');
    }
    if (ageBar && window.matchMedia('(pointer: fine)').matches) {
      ageBar.addEventListener('pointermove', function (event) {
        var btn = event.target.closest('button');
        if (btn && ageBtns.indexOf(btn) !== -1) moveBlogAgeFluid(btn);
      });
      ageBar.addEventListener('pointerleave', function () { moveBlogAgeFluid(); });
      window.addEventListener('resize', function () { moveBlogAgeFluid(); });
    }

    function loadPage(targetPage) {
      if (controller) controller.abort();
      controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
      var seq = ++reqSeq;
      var page = Math.max(1, targetPage || 1);
      var q = searchInput ? searchInput.value.trim() : '';

      ageBtns.forEach(function (btn) {
        btn.setAttribute('aria-pressed', String(btn.dataset.blogAge === activeAge));
      });
      sceneBtns.forEach(function (btn) {
        btn.setAttribute('aria-pressed', String(btn.dataset.blogScene === activeScene));
      });
      if (window.matchMedia('(pointer: fine)').matches) {
        requestAnimationFrame(function () { moveBlogAgeFluid(); });
      }

      if (status) status.textContent = '正在加载最新已发布文章…';
      var qs = new URLSearchParams({
        type: 'blog',
        age: activeAge,
        scene: activeScene,
        limit: String(perPage),
        offset: String((page - 1) * perPage)
      });
      if (q) qs.set('q', q);

      fetch('/api/dio-data/catalog/items?' + qs.toString(), {
        signal: controller ? controller.signal : undefined,
        cache: 'no-store'
      })
        .then(function (res) {
          if (!res.ok) throw new Error('HTTP ' + res.status);
          return res.json();
        })
        .then(function (data) {
          if (seq !== reqSeq) return;
          var items = data.items || [];
          var total = data.total || 0;
          var totalPages = Math.max(1, Math.ceil(total / perPage));
          if (page > totalPages && total > 0) {
            loadPage(totalPages);
            return;
          }

          grid.replaceChildren();
          pager.replaceChildren();
          items.forEach(function (item) {
            grid.appendChild(createBlogCard(item, page, { age: activeAge, scene: activeScene, from: activeFrom }));
          });

          if (status) {
            if (!total) {
              status.textContent = '暂无符合当前筛选条件的已发布文章，可尝试切换主题或清空关键词。';
            } else {
              var start = (page - 1) * perPage;
              var meta = [];
              if (activeScene !== 'all') meta.push('主题：' + (SCENE_NAMES[activeScene] || activeScene));
              if (activeAge !== 'all') meta.push('年龄：' + (AGE_NAMES[activeAge] || activeAge));
              if (q) meta.push('关键词：“' + q + '”');
              status.textContent = '第 ' + (start + 1) + '–' + Math.min(start + items.length, total) + ' 篇，共 ' + total + ' 篇' + (meta.length ? ' · ' + meta.join(' · ') : '');
            }
          }

          if (!pager || totalPages <= 1) return;
          function pageLink(label, target, current) {
            var link = document.createElement('a');
            link.className = current ? 'bpager-cur' : 'bpager-x';
            var lqs = new URLSearchParams();
            if (activeScene !== 'all') lqs.set('scene', activeScene);
            if (activeAge !== 'all') lqs.set('age', activeAge);
            lqs.set('page', String(target));
            link.href = 'blog.html?' + lqs.toString() + '#blog-catalog';
            link.textContent = label;
            if (current) link.setAttribute('aria-current', 'page');
            link.addEventListener('click', function (e) {
              e.preventDefault();
              loadPage(target);
              window.scrollTo({ top: 0, behavior: 'smooth' });
            });
            return link;
          }

          if (page === 1) {
            var prev = document.createElement('span');
            prev.className = 'bpager-x';
            prev.setAttribute('aria-disabled', 'true');
            prev.textContent = '上一页';
            pager.appendChild(prev);
          } else {
            pager.appendChild(pageLink('上一页', page - 1, false));
          }
          for (var number = 1; number <= totalPages; number++) {
            pager.appendChild(pageLink(String(number), number, number === page));
          }
          if (page === totalPages) {
            var next = document.createElement('span');
            next.className = 'bpager-x';
            next.setAttribute('aria-disabled', 'true');
            next.textContent = '下一页';
            pager.appendChild(next);
          } else {
            pager.appendChild(pageLink('下一页', page + 1, false));
          }
        })
        .catch(function (err) {
          if (err && err.name === 'AbortError') return;
          if (seq !== reqSeq) return;
          grid.replaceChildren();
          pager.replaceChildren();
          if (status) status.textContent = '加载博客目录失败，请重试。';
          var retryBtn = document.createElement('button');
          retryBtn.type = 'button';
          retryBtn.className = 'btn btn-secondary';
          retryBtn.textContent = '重试加载';
          retryBtn.addEventListener('click', function () { loadPage(page); });
          grid.appendChild(retryBtn);
        });
    }

    ageBtns.forEach(function (btn) {
      btn.addEventListener('click', function () {
        activeAge = btn.dataset.blogAge;
        loadPage(1);
      });
    });
    sceneBtns.forEach(function (btn) {
      btn.addEventListener('click', function () {
        activeScene = btn.dataset.blogScene;
        loadPage(1);
      });
    });
    var searchTimer = 0;
    if (searchInput) {
      searchInput.addEventListener('input', function () {
        clearTimeout(searchTimer);
        searchTimer = setTimeout(function () { loadPage(1); }, 180);
      });
    }
    var requestedPage = parseInt(query.get('page') || '1', 10);
    loadPage(Number.isFinite(requestedPage) ? requestedPage : 1);
  }

  /* ---------------- 2. 博客文章详情页（blog-article.html） ---------------- */
  function initBlogArticle() {
    var root = document.getElementById('blog-article');
    if (!root) return;

    var query = new URLSearchParams(location.search);
    var slug = (query.get('post') || '').trim();
    var titleEl = root.querySelector('#blog-article-title');
    var deckEl = root.querySelector('#blog-article-deck');
    var metaEl = root.querySelector('#blog-article-meta');
    var content = root.querySelector('.blog-article-content');
    var toc = root.querySelector('#blog-article-toc');
    var credits = root.querySelector('#blog-article-credits');
    var references = root.querySelector('#blog-article-references');
    var back = root.querySelector('.blog-return');

    function renderNotFound() {
      root.replaceChildren();
      var h1 = document.createElement('h1');
      h1.className = 'p-h1';
      h1.textContent = '找不到这篇文章';
      var p = document.createElement('p');
      p.className = 'p-lead';
      p.textContent = '该文章可能尚未发布、已下架或链接不存在，请返回博客目录重新选择。';
      var a = document.createElement('a');
      a.className = 'guide-back';
      a.href = 'blog.html';
      a.textContent = '返回博客目录 →';
      root.append(h1, p, a);
    }

    function renderLoadError() {
      if (titleEl) titleEl.textContent = '文章加载失败';
      if (deckEl) deckEl.textContent = '网络波动或服务暂时不可用，请点击下方按钮重试。';
      if (content) {
        content.replaceChildren();
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'btn btn-secondary';
        btn.textContent = '重新加载文章';
        btn.addEventListener('click', loadArticle);
        content.appendChild(btn);
      }
    }

    function loadArticle() {
      if (!slug) {
        renderNotFound();
        return;
      }
      if (titleEl) titleEl.textContent = '正在加载文章…';
      fetch('/api/dio-data/catalog/articles/' + encodeURIComponent(slug), { cache: 'no-store' })
        .then(function (res) {
          if (res.status === 404) return null;
          if (!res.ok) throw new Error('HTTP ' + res.status);
          return res.json();
        })
        .then(function (article) {
          if (!article) {
            renderNotFound();
            return;
          }

          document.title = article.title + ' | D.I.O 博客';
          if (titleEl) titleEl.textContent = article.title;
          if (deckEl) deckEl.textContent = article.summary || '';
          var dateText = article.sourceDate || article.date || '';
          if (metaEl) {
            metaEl.textContent =
              'D.I.O 全文' +
              (dateText ? ' · 发布日期 ' + dateText : '') +
              ' · 约 ' + (article.readingMinutes || 1) + ' 分钟阅读（约 ' + (article.charCount || 0) + ' 字）';
          }

          // 正文仅渲染经服务端 nh3 白名单净化的 HTML
          if (content) {
            content.innerHTML = article.html || '';
            content.querySelectorAll('img').forEach(function (img) {
              img.style.maxWidth = '100%';
              img.style.height = 'auto';
              img.addEventListener('error', function () {
                var p = img.closest('p');
                if (p && p.children.length === 1) p.remove();
                else img.remove();
              });
            });
          }

          // 构建导读 TOC 与滚动高亮
          if (toc && content) {
            toc.replaceChildren();
            var headings = Array.prototype.slice.call(content.querySelectorAll('h2'));
            var tocLinks = headings.map(function (heading, index) {
              if (!heading.id) heading.id = 'blog-section-' + (index + 1);
              var link = document.createElement('a');
              link.href = '#' + heading.id;
              link.textContent = heading.textContent;
              toc.appendChild(link);
              return link;
            });
            if (headings.length) {
              var tocBox = root.querySelector('.blog-article-toc');
              var siteHead = document.querySelector('.dio-site-head');
              var currentActive = -1;
              function setActiveToc(idx) {
                if (idx === currentActive) return;
                currentActive = idx;
                tocLinks.forEach(function (link, k) {
                  var on = k === idx;
                  link.classList.toggle('is-active', on);
                  if (on) link.setAttribute('aria-current', 'location');
                  else link.removeAttribute('aria-current');
                });
                if (idx >= 0 && tocBox && tocBox.scrollHeight > tocBox.clientHeight) {
                  var activeLink = tocLinks[idx];
                  var boxRect = tocBox.getBoundingClientRect();
                  var linkRect = activeLink.getBoundingClientRect();
                  if (linkRect.top < boxRect.top + 8 || linkRect.bottom > boxRect.bottom - 8) {
                    activeLink.scrollIntoView({ block: 'nearest' });
                  }
                }
              }
              function updateTocSpy() {
                var headH = siteHead ? siteHead.getBoundingClientRect().height : 72;
                var threshold = headH + 40;
                var idx = 0;
                var maxScroll = document.documentElement.scrollHeight - window.innerHeight;
                if (maxScroll > 0 && window.scrollY >= maxScroll - 4) {
                  idx = headings.length - 1;
                } else {
                  headings.forEach(function (h, i) {
                    if (h.getBoundingClientRect().top <= threshold) idx = i;
                  });
                }
                setActiveToc(idx);
              }
              var spyTicking = false;
              window.addEventListener('scroll', function () {
                if (spyTicking) return;
                spyTicking = true;
                requestAnimationFrame(function () { updateTocSpy(); spyTicking = false; });
              }, { passive: true });
              tocLinks.forEach(function (link, idx) {
                link.addEventListener('click', function () { setActiveToc(idx); });
              });
              updateTocSpy();
            }
          }

          if (credits) {
            credits.textContent = '作者：' + (article.author || 'D.I.O 编辑部') + ' · 由 D.I.O Lab 动态内容库提供。';
          }
          if (references) {
            references.replaceChildren();
            (article.references || []).forEach(function (ref) {
              var item = document.createElement('li');
              var link = document.createElement('a');
              link.href = ref.url || '#';
              link.target = '_blank';
              link.rel = 'noopener noreferrer';
              link.textContent = ref.title || ref.url || '';
              item.appendChild(link);
              references.appendChild(item);
            });
          }

          var page = parseInt(query.get('page') || '1', 10);
          var retQs = new URLSearchParams();
          var qScene = query.get('scene') || '';
          var qAge = query.get('age') || '';
          var qFrom = query.get('from') || '';
          if (qScene && qScene !== 'all') retQs.set('scene', qScene);
          if (qAge && qAge !== 'all') retQs.set('age', qAge);
          if (qFrom) retQs.set('from', qFrom);
          retQs.set('page', String(Number.isFinite(page) ? Math.max(1, page) : 1));
          if (back) {
            back.href = 'blog.html?' + retQs.toString() + '#blog-catalog';
            var zoneLabels = { young: '幼儿专区', youth: '青少年专区', adult: '成人专区', senior: '老年专区' };
            var targetZone = zoneLabels[qFrom] ? qFrom : (zoneLabels[qAge] ? qAge : '');
            if (targetZone && back.parentNode && !back.parentNode.classList.contains('blog-return-actions')) {
              var wrap = document.createElement('div');
              wrap.className = 'blog-return-actions';
              var zoneLink = document.createElement('a');
              zoneLink.className = 'guide-back blog-return-zone';
              zoneLink.href = targetZone + '.html';
              zoneLink.textContent = '返回' + zoneLabels[targetZone] + ' →';
              back.parentNode.insertBefore(wrap, back);
              wrap.append(back, zoneLink);
            }
          }
        })
        .catch(function () {
          renderLoadError();
        });
    }

    loadArticle();
  }

  initBlogCatalog();
  initBlogArticle();
})();

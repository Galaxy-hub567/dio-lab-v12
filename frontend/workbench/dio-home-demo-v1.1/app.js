/* =========================================================
   D.I.O 首页演示 · 交互
   1) 主题切换（跟随系统 + 本地记忆）
   2) 导航滚动态 / 分区切换 → --zone 主色联动
   3) 右侧进度点 + 键盘 ←/→ 或 ↑/↓ 切分区
   4) "上次你去了这里" 记忆（真实站点的 undo_module_view 埋点对应）
   5) 复制链接 / 测验占位抽屉
   6) 埋点：console + 页面内 toast（演示用）
   ========================================================= */
(function () {
  'use strict';

  var root = document.documentElement;
  var body = document.body;
  var compactMotion = window.matchMedia('(max-width: 1000px), (pointer: coarse), (prefers-reduced-motion: reduce)');
  var STORE_THEME = 'dio.theme';
  var STORE_LAST = 'dio.lastModule';

  /* ---------------- 埋点（演示版：控制台 + 可扩展） ---------------- */
  var track = function (name, data) {
    var payload = Object.assign({ event: name, t: Date.now() }, data || {});
    try {
      if (window.dataLayer) window.dataLayer.push(payload);
      console.info('[track]', payload);
    } catch (e) { /* noop */ }
  };
  window.dioTrack = track;

  /* ---------------- 1. 主题：恒为浅色（不做深色切换） ---------------- */
  root.setAttribute('data-theme', 'light');
  try { localStorage.removeItem('dio.theme'); } catch (e) {}  // 清掉历史版本留下的主题键

  /* ---------------- 2. 导航滚动态 ---------------- */
  var head = document.getElementById('site-head');
  var progress = document.getElementById('progress');
  var posChip = document.getElementById('pos-chip');
  var railFill = document.getElementById('rail-fill');
  var mods = Array.prototype.slice.call(document.querySelectorAll('.mod'));
  var navLinks = Array.prototype.slice.call(document.querySelectorAll('.nav a'));
  var ageNav = document.querySelector('.nav');
  var navFluid = ageNav && ageNav.querySelector('.nav-fluid');
  var moveNavFluid = null;
  if (navFluid && window.matchMedia('(pointer: fine)').matches) {
    var navColors = [
      'var(--nav-young)',
      'var(--nav-youth)',
      'var(--nav-adult)',
      'var(--nav-senior)'
    ];
    var lastPointerX = null;
    moveNavFluid = function (link, pointerX) {
      if (!link) return;
      var navBox = ageNav.getBoundingClientRect();
      var linkBox = link.getBoundingClientRect();
      var movement = pointerX == null || lastPointerX == null ? 0 : Math.abs(pointerX - lastPointerX);
      var width = linkBox.width + Math.min(22, movement * 1.5);
      var center = pointerX == null ? linkBox.left + linkBox.width / 2 : pointerX;
      var x = Math.max(3, Math.min(navBox.width - width - 3, center - navBox.left - width / 2));
      navFluid.style.width = width + 'px';
      navFluid.style.transform = 'translateX(' + x + 'px)';
      navFluid.style.backgroundColor = navColors[navLinks.indexOf(link)];
      navLinks.forEach(function (item) { item.classList.toggle('is-preview', item === link); });
      ageNav.classList.add('has-fluid');
      lastPointerX = pointerX;
    };
    ageNav.addEventListener('pointermove', function (event) {
      var link = event.target.closest('a');
      if (link && ageNav.contains(link)) moveNavFluid(link, event.clientX);
    });
    ageNav.addEventListener('pointerleave', function () {
      lastPointerX = null;
      moveNavFluid(ageNav.querySelector('a.is-current'));
    });
    requestAnimationFrame(function () {
      moveNavFluid(ageNav.querySelector('a.is-current') || navLinks[0]);
    });
  }
  var dots = Array.prototype.slice.call(document.querySelectorAll('.p-dot'));
  /* 右侧进度轨：三页（首屏 / 环区 / 常见问题），竖线连到当前页 */
  var pages = Array.prototype.slice.call(document.querySelectorAll('.pg-dot'));
  function pageStations() {
    var ring = document.getElementById('index');
    var faq = document.getElementById('faq');
    return [
      0,
      ring ? (ring.getBoundingClientRect().top + window.scrollY) : Infinity,
      faq ? (faq.getBoundingClientRect().top + window.scrollY) : Infinity
    ];
  }
  function currentPage() {
    var st = pageStations();
    var y = window.scrollY || 0;
    var vh = window.innerHeight || 1;
    if (y < st[1] * 0.5) return 0;
    if (y < st[2] - vh * 0.5) return 1;
    return 2;
  }
  function updateRail() {
    var act = currentPage();
    pages.forEach(function (d, k) {
      d.classList.toggle('is-active', k === act);
      if (k === act) d.setAttribute('aria-current', 'true');
      else d.removeAttribute('aria-current');
    });
    if (railFill) railFill.style.height = (act / (pages.length - 1) * 100).toFixed(1) + '%';
  }

  var setZone = null;   // 环形四分区选择器（见文件末尾 6.）
  var goRing = null;
  var goFaq = null;    // 跳到环区（自写缓动，避免原生 smooth 二次弹跳）
  var goHero = null;    // 回到首屏
  var goFaq = null;     // 到常见问题
  var current = -1;
  var seen = {};
  var hesitateTimer = null;

  function pad(n) { return n < 10 ? '0' + n : '' + n; }

  function setCurrent(idx) {
    if (idx === current) return;
    var prev = current;
    current = idx;
    var mod = mods[idx];
    if (!mod) return;

    var cs = getComputedStyle(mod);
    root.style.setProperty('--zone', cs.getPropertyValue('--zone').trim());
    root.style.setProperty('--zone-tint', cs.getPropertyValue('--zone-tint').trim());
    root.style.setProperty('--zone-deep', cs.getPropertyValue('--zone-deep').trim());

    dots.forEach(function (d, i) {
      d.classList.toggle('is-active', i === idx);
      if (i === idx) d.setAttribute('aria-current', 'true');
      else d.removeAttribute('aria-current');
    });
    navLinks.forEach(function (a, i) {
      a.classList.toggle('is-current', i === idx);
    });
    if (posChip) posChip.textContent = pad(idx + 1) + ' / 03';
    updateRail();
    if (railFill) railFill.style.height = ((idx + 1) / mods.length * 100) + '%';

    // module_impression：首次进入该分区时统计
    var key = mod.dataset.module;
    if (!seen[key]) {
      seen[key] = true;
      track('module_impression', { module: key, pos: idx + 1 });

      // module_hesitate：进入后 6 秒仍未点击 → 犹豫信号
      clearTimeout(hesitateTimer);
      hesitateTimer = setTimeout(function () {
        if (mod.dataset.clicked === '1') return;
        track('module_hesitate', { module: key, pos: idx + 1, dwell_ms: 6000 });
      }, 6000);
    }
    if (prev !== -1) track('module_view_switch', { from_pos: prev + 1, to_pos: idx + 1 });
  }

  var ticking = false;
  function onScroll() {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(function () {
      var y = window.scrollY || 0;
      head.setAttribute('data-state', y > 24 ? 'scrolled' : 'top');
      if (progress) progress.classList.add('is-visible');   /* 三页导航：首屏也在 */
      updateRail();

      // 选出视口中心所在的分区
      var mid = y + window.innerHeight * 0.45;
      var best = -1;
      mods.forEach(function (m, i) {
        var top = m.offsetTop;
        var bottom = top + m.offsetHeight;
        if (mid >= top && mid <= bottom) best = i;
      });
      if (best !== -1) setCurrent(best);
      ticking = false;
    });
  }
  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', onScroll, { passive: true });

  /* ---------------- 3. 进度点 + 键盘 ---------------- */
  pages.forEach(function (d) {
    d.addEventListener('click', function () {
      var pg = Number(d.dataset.page) || 0;
      if (pg === 0 && goHero) { goHero(); return; }
      if (pg === 1 && goRing) { goRing(null); return; }
      if (pg === 2 && goFaq) { goFaq(); return; }
      var st = pageStations();
      if (st[pg] !== Infinity) window.scrollTo(0, st[pg]);
    });
  });

  dots.forEach(function (d) {
    d.addEventListener('click', function () {
      if (goRing) { goRing(Number(d.dataset.idx) || 0); return; }
      if (setZone) { setZone(Number(d.dataset.idx) || 0); return; }
      var target = document.getElementById(d.dataset.target);
      if (target) {
        target.scrollIntoView({ behavior: 'smooth', block: 'start' });
        target.focus({ preventScroll: true });
      }
    });
  });

  document.addEventListener('keydown', function (e) {
    var tag = (e.target.tagName || '').toLowerCase();
    if (tag === 'input' || tag === 'textarea' || e.target.isContentEditable) return;
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp' && e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    if (e.metaKey || e.ctrlKey || e.altKey) return;

    /* 环区：← → 切分区（即使焦点不在圆环上，只要停在环区这一屏就生效） */
    if (setZone && !(e.target.closest && e.target.closest('.dial'))) {
      var ringEl = document.getElementById('index');
      if (ringEl) {
        var rt = ringEl.getBoundingClientRect().top + window.scrollY;
        var y = window.scrollY;
        var inRing = y >= rt - window.innerHeight * 0.5 && y < rt + window.innerHeight * 0.9;
        if (inRing && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
          e.preventDefault();
          var total = document.querySelectorAll('.dial-tab').length || 4;
          var cur = Number(document.getElementById('index').dataset.idx || 0);
          var dir = e.key === 'ArrowRight' ? 1 : -1;
          var nxt = (cur + dir + total) % total;
          if (goRing) { goRing(nxt); } else { setZone(nxt); }
          return;
        }
      }
    }

    if (current === -1) return;
    var next = (e.key === 'ArrowDown' || e.key === 'ArrowRight') ? current + 1 : current - 1;
    if (next < 0 || next >= mods.length) return;
    e.preventDefault();
    mods[next].scrollIntoView({ behavior: 'smooth', block: 'start' });
  });

  /* ---------------- 4. 记住上次去的分区 ---------------- */
  var last = null;
  try { last = localStorage.getItem(STORE_LAST); } catch (e) {}
  if (last) {
    mods.forEach(function (m) {
      if (m.dataset.module === last) m.classList.add('is-remembered');
    });
  }

  document.querySelectorAll('[data-track="module_click"]').forEach(function (a) {
    a.addEventListener('click', function () {
      var mod = a.closest('.mod');
      if (!mod) return;
      mod.dataset.clicked = '1';
      var slug = mod.dataset.module;
      track('module_click', {
        module: slug,
        pos: Number(mod.dataset.pos),
        from: 'home_index',
        dest: a.getAttribute('href')
      });
      try { localStorage.setItem(STORE_LAST, slug); } catch (e) {}
      setTimeout(function () {
        mods.forEach(function (m) { if (m.dataset.module === slug) m.classList.add('is-remembered'); });
      }, 200);
    });
  });

  /* ---------------- 5a. 复制链接 ---------------- */
  var toast = document.getElementById('toast');
  var toastTimer = null;
  function showToast(msg) {
    if (!toast) return;
    toast.textContent = msg;
    toast.classList.add('is-on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toast.classList.remove('is-on'); }, 2200);
  }

  document.querySelectorAll('[data-copy-path]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      var path = btn.getAttribute('data-copy-path');
      var url = new URL(path, location.href).href;
      var done = function () {
        btn.classList.add('is-done');
        btn.lastChild.textContent = ' 已复制';
        showToast('链接已复制：' + url);
        track('module_copy_link', { path: path, module: (btn.closest('.mod') || {}).dataset?.module });
        setTimeout(function () {
          btn.classList.remove('is-done');
          btn.lastChild.textContent = ' 复制链接';
        }, 2400);
      };
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(url).then(done).catch(function () { showToast(url); });
      } else {
        showToast(url);
      }
    });
  });

  /* ---------------- 5b. 测验占位抽屉 ---------------- */
  var panel = document.getElementById('quiz');
  var quizFrom = document.getElementById('quiz-from');
  var quizLabel = {
    hero: '（来自首屏主按钮）',
    nav: '（来自顶部导航）',
    index_bottom: '（来自底部引导条）'
  };

  function openQuiz(from) {
    if (!panel) return;
    if (quizFrom) quizFrom.textContent = quizLabel[from] || '';
    panel.hidden = false;
    body.classList.add('is-locked');
    var first = panel.querySelector('.quiz-close');
    if (first) first.focus();
    track('quiz_panel_open', { from: from || 'unknown' });
  }
  function closeQuiz() {
    if (!panel) return;
    panel.hidden = true;
    body.classList.remove('is-locked');
  }

  /* ---------------- 模块三态：已上线 / 未上线 / 隐藏 ---------------- */
  var MODULE_LIVE = { young: true, youth: true, adult: true, senior: true };
  document.querySelectorAll('[data-track="quiz_cta_click"]').forEach(function (a) {
    a.addEventListener('click', function (e) {
      if (a.hasAttribute('data-open-test')) return;
      var placement = a.dataset.placement || 'unknown';
      track('quiz_cta_click', { placement: placement });
      // 真实跳转到独立自测页 quiz.html，不拦截默认导航
      if (!a.getAttribute('href') || a.getAttribute('href').charAt(0) === '#') {
        e.preventDefault();
        openQuiz(placement);
      }
    });
  });
  document.querySelectorAll('[data-goto]').forEach(function (a) {
    a.addEventListener('click', function (e) {
      // 已上线模块：交给浏览器按 href 跳转，只记埋点
      if (MODULE_LIVE[a.dataset.goto]) {
        track('module_click', { module: a.dataset.goto, pos: a.dataset.pos || '', live: true });
        return;
      }
      // 未上线模块：原地打开占位抽屉，不发请求
      e.preventDefault();
      openQuiz('module_' + a.dataset.goto);
    });
  });
  if (panel) {
    panel.addEventListener('click', function (e) {
      if (e.target === panel) closeQuiz();
    });
    var closeBtn = panel.querySelector('.quiz-close');
    if (closeBtn) closeBtn.addEventListener('click', closeQuiz);
    document.querySelectorAll('[data-close-quiz]').forEach(function (b) {
      b.addEventListener('click', function (e) { e.preventDefault(); closeQuiz(); });
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && !panel.hidden) closeQuiz();
    });
  }

  /* ---------------- 首屏可见性埋点 ---------------- */
  track('home_view', { lang: 'zh' });
  if ('IntersectionObserver' in window) {
    var heroIO = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (en.isIntersecting) {
          track('hero_impression', { ratio: Math.round(en.intersectionRatio * 100) });
          heroIO.disconnect();
        }
      });
    }, { threshold: 0.5 });
    var hero = document.getElementById('hero');
    if (hero) heroIO.observe(hero);

    // 索引区完全离开底部 → index_complete
    var index = document.getElementById('index');
    if (index) {
      var idxIO = new IntersectionObserver(function (entries) {
        entries.forEach(function (en) {
          if (!en.isIntersecting && en.boundingClientRect.top < 0) {
            track('index_complete', {});
            idxIO.disconnect();
          }
        });
      }, { threshold: 0.1 });
      idxIO.observe(index);
    }
  }

  /* ---------------- 首屏三卡：架构线接到每张卡的边框上 ---------------- */
  var archWrap = document.querySelector('.arch');
  var archSvg = document.querySelector('.arch-lines');
  function syncArchLines() {
    if (!archSvg || !archWrap) return;
    var kids = document.querySelectorAll('.arch-kids > li');
    if (kids.length !== 3) return;

    var wrapBox = archWrap.getBoundingClientRect();
    var firstTop = +(kids[0].getBoundingClientRect().top - wrapBox.top).toFixed(1);
    var H = firstTop;
    if (!(H > 8)) return;  // 布局未就绪时跳过，等 resize/load 再算
    // 横线位置：卡片上沿之上 22px；单行布局时用固定值
    var barY = Math.max(28, Math.round(firstTop * 0.34));
    var xs = [];
    for (var i = 0; i < kids.length; i++) {
      var r = kids[i].getBoundingClientRect();
      xs.push(+(r.left + r.width / 2 - wrapBox.left).toFixed(1));
    }
    var tops = [];
    for (var j = 0; j < kids.length; j++) {
      tops.push(+(kids[j].getBoundingClientRect().top - wrapBox.top).toFixed(1));
    }
    var mid = +((xs[0] + xs[2]) / 2).toFixed(1);

    var stem = archSvg.querySelector('.arch-stem');
    var node = archSvg.querySelector('.arch-node');
    var trunk1 = archSvg.querySelector('.arch-trunk-1');
    var trunk2 = archSvg.querySelector('.arch-trunk-2');
    var drops = archSvg.querySelectorAll('.arch-drop');

    if (stem) stem.setAttribute('d', 'M' + mid + ' 0 V' + barY);
    if (node) { node.setAttribute('cx', mid); node.setAttribute('cy', barY); }
    if (trunk1) trunk1.setAttribute('d', 'M' + mid + ' ' + barY + ' H' + xs[0]);
    if (trunk2) trunk2.setAttribute('d', 'M' + mid + ' ' + barY + ' H' + xs[2]);
    for (var d = 0; d < drops.length; d++) {
      // 竖线落到卡片上沿（+1 抵消 1px 边框）
      drops[d].setAttribute('d', 'M' + xs[d] + ' ' + barY + ' V' + tops[d]);
    }

    // 容器宽度把 svg 拉满，高度固定为 firstTop（即到卡片上沿的距离）
    archWrap.style.setProperty('--arch-h', H + 'px');
    archSvg.setAttribute('viewBox', '0 0 ' + wrapBox.width.toFixed(1) + ' ' + H);
    archSvg.setAttribute('preserveAspectRatio', 'none');
    // 调试钩子：便于在控制台核对
    window.__arch = { barY: barY, xs: xs, tops: tops, mid: mid, H: H, w: wrapBox.width };
  }
  syncArchLines();
  window.addEventListener('resize', syncArchLines);
  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(syncArchLines);
  }
  window.addEventListener('load', syncArchLines);

  // 低端机 / 触屏关闭 scroll-snap
  if (matchMedia('(hover: none)').matches) {
    body.classList.add('no-snap');
  }

  /* ---------------- 6. 四分区环形选择器（M04 v2） ---------------- */
  var ringIndex = document.querySelector('.ring-index');
  var dial = document.getElementById('dial');
  if (ringIndex && dial) {
    var tabs = Array.prototype.slice.call(dial.querySelectorAll('.dial-tab'));
    var panels = Array.prototype.slice.call(document.querySelectorAll('.zone-panel'));
    var hubIdx = document.getElementById('hub-idx');
    var hubName = document.getElementById('hub-name');
    var hubAge = document.getElementById('hub-age');
    var zoneSeen = {};
    var zoneNow = -1;

    setZone = function (i, opts) {
      opts = opts || {};
      if (!(i >= 0 && i < tabs.length)) return;
      if (i === zoneNow && !opts.force) return;
      var prev = zoneNow;
      zoneNow = i;
      var tab = tabs[i];

      tabs.forEach(function (t, k) {
        var on = k === i;
        t.classList.toggle('is-on', on);
        t.setAttribute('aria-selected', on ? 'true' : 'false');
        t.tabIndex = on ? 0 : -1;
      });
      panels.forEach(function (pnl, k) {
        var on = k === i;
        pnl.classList.toggle('is-on', on);
        if (on) pnl.removeAttribute('hidden');
        else pnl.setAttribute('hidden', '');
      });

      var zone = tab.dataset.zone;
      dial.dataset.zone = zone;
      ringIndex.dataset.zone = zone;
      ageNav.style.setProperty('--nav-current', 'var(--nav-' + zone + ')');
      ringIndex.dataset.idx = String(i);   /* 供全局 ← → 键读当前分区 */
      if (hubIdx) hubIdx.innerHTML = pad(i + 1) + '<span>/ ' + pad(tabs.length) + '</span>';
      if (hubName) hubName.textContent = tab.dataset.name || '';
      if (hubAge) hubAge.textContent = tab.dataset.age || '';

      // 当前分区色提到 :root：顶栏、进度点、按钮跟着换色
      var cs = getComputedStyle(panels[i] || ringIndex);
      ['--zone', '--zone-tint', '--zone-deep'].forEach(function (v) {
        root.style.setProperty(v, cs.getPropertyValue(v).trim());
      });
      if (posChip) posChip.textContent = pad(i + 1) + ' / ' + pad(tabs.length);
      dots.forEach(function (d, k) {
        d.classList.toggle('is-active', k === i);
        if (k === i) d.setAttribute('aria-current', 'true');
        else d.removeAttribute('aria-current');
      });
      navLinks.forEach(function (a, k) { a.classList.toggle('is-current', k === i); });
      if (moveNavFluid && !ageNav.matches(':hover')) moveNavFluid(navLinks[i]);
      updateRail();   /* 页点跟页面位置，不跟分区序号 */

      if (!zoneSeen[zone]) {
        zoneSeen[zone] = true;
        track('module_impression', { module: zone, pos: i + 1 });
      }
      if (prev !== -1) track('module_view_switch', { from_pos: prev + 1, to_pos: i + 1 });
      if (opts.focus) tab.focus({ preventScroll: true });
    };

    // 胶囊点击
    tabs.forEach(function (t, i) {
      t.addEventListener('click', function () { setZone(i); });
    });

    // 点环上任意扇区：按角度换算（0 = 正上方，顺时针）
    dial.addEventListener('click', function (e) {
      if (e.target.closest('.dial-tab')) return;
      var r = dial.getBoundingClientRect();
      var dx = e.clientX - (r.left + r.width / 2);
      var dy = e.clientY - (r.top + r.height / 2);
      if (Math.sqrt(dx * dx + dy * dy) < r.width * 0.3) return;   // 中心凸镜不响应
      var ang = (Math.atan2(dy, dx) * 180 / Math.PI + 450) % 360;
      setZone(Math.round(ang / 90) % tabs.length);
    });

    // 键盘：tablist 语义
    dial.addEventListener('keydown', function (e) {
      var k = e.key;
      if (k !== 'ArrowRight' && k !== 'ArrowDown' && k !== 'ArrowLeft' &&
          k !== 'ArrowUp' && k !== 'Home' && k !== 'End') return;
      e.preventDefault();
      e.stopPropagation();
      var next;
      if (k === 'Home') next = 0;
      else if (k === 'End') next = tabs.length - 1;
      else if (k === 'ArrowRight' || k === 'ArrowDown') next = (zoneNow + 1) % tabs.length;
      else next = (zoneNow - 1 + tabs.length) % tabs.length;
      setZone(next, { focus: true });
    });

    // 顶栏年龄入口保持原有圆环分区跳转。
    navLinks.forEach(function (a, i) {
      a.addEventListener('click', function (e) {
        e.preventDefault();
        if (goRing) { goRing(i); return; }
        setZone(i);
        ringIndex.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    });

    // 记忆：上次到过的分区
    panels.forEach(function (pnl) {
      if (last && pnl.dataset.zone === last) pnl.classList.add('is-remembered');
      Array.prototype.forEach.call(pnl.querySelectorAll('[data-goto]'), function (a) {
        a.addEventListener('click', function () {
          try { localStorage.setItem(STORE_LAST, pnl.dataset.zone); } catch (err) {}
        });
      });
    });

    var startIdx = 0;
    if (last) {
      tabs.forEach(function (t, i) { if (t.dataset.zone === last) startIdx = i; });
    }
    setZone(startIdx, { force: true });
  }

  /* ---------------- 7. 首屏 logo 飞行 + 液态光 + 滚动吸附 ---------------- */
  var heroSec = document.getElementById('hero');
  var heroMark = document.getElementById('hero-mark');
  var logoFly = document.getElementById('logo-fly');
  var hubEl = document.querySelector('.dial-hub');
  var liquid = document.querySelector('.dial-liquid');
  if (heroSec && heroMark && logoFly && ringIndex && hubEl) {
    var heroBase = null;
    var flyOn = false;

    function measureHero() {
      var wasHidden = heroMark.style.visibility === 'hidden';
      heroMark.style.visibility = '';
      var r = heroMark.getBoundingClientRect();
      heroBase = { left: r.left + window.scrollX, top: r.top + window.scrollY, w: r.width, h: r.height };
      if (wasHidden) heroMark.style.visibility = 'hidden';
    }
    function lerp(a, b, t) { return a + (b - a) * t; }
    function clamp01(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }
    function easeInOut(t) { return t < .5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2; }

    function updateFlight() {
      if (compactMotion.matches) {
        heroMark.style.visibility = '';
        logoFly.classList.remove('is-on');
        logoFly.style.opacity = '0';
        flyOn = false;
        root.style.setProperty('--emerge', '1');
        dial.style.setProperty('--mark-p', '.12');
        dial.style.setProperty('--hub-rot', '0');
        dial.style.setProperty('--hub-s', '1');
        var compactFaqMark = document.getElementById('faq-mark');
        if (compactFaqMark) {
          compactFaqMark.classList.remove('is-on');
          compactFaqMark.style.opacity = '0';
        }
        faqFlyOn = false;
        var compactFaqBg = document.querySelector('.faq-bg');
        if (compactFaqBg) compactFaqBg.style.setProperty('--faq-k', '1');
        return;
      }
      if (!heroBase) return;
      var y = window.scrollY;
      var ringTop = ringIndex.getBoundingClientRect().top + y;
      var heroH = heroSec.offsetHeight;
      var start = heroH * 0.06;
      var p = clamp01((y - start) / Math.max(1, ringTop - start));
      var em = p <= 0.02 ? 0 : p >= 0.99 ? 1 : easeInOut(p);
      root.style.setProperty('--emerge', em.toFixed(3));

      var hub = hubEl.getBoundingClientRect();
      var ratio = heroBase.h / heroBase.w;
      var targetW = hub.width * 0.62;
      var show = p > 0.015 && p < 0.995;

      if (show) {
        var t = easeInOut(p);
        var fromLeft = heroBase.left;
        var fromTop = heroBase.top - y;
        var toLeft = hub.left + (hub.width - targetW) / 2;
        var toTop = hub.top + (hub.height - targetW * ratio) / 2;
        var left = lerp(fromLeft, toLeft, t);
        var top = lerp(fromTop, toTop, t);
        var w = lerp(heroBase.w, targetW, t);
        var rot = -16 * t;
        var op = t < 0.9 ? 1 - 0.1 * t : Math.max(0, 1 - (t - 0.9) / 0.1);

        logoFly.style.width = w.toFixed(2) + 'px';
        logoFly.style.transform = 'translate3d(' + left.toFixed(2) + 'px,' + top.toFixed(2) + 'px,0) rotate(' + rot.toFixed(2) + 'deg)';
        logoFly.style.opacity = op.toFixed(3);
        if (!flyOn) {
          logoFly.classList.add('is-on');
          heroMark.style.visibility = 'hidden';
          flyOn = true;
        }
      } else if (flyOn) {
        logoFly.classList.remove('is-on');
        logoFly.style.opacity = '0';
        heroMark.style.visibility = '';
        flyOn = false;
      }

      // 环心小标：飞行接近落点时接管；承接 -16deg 转正 + 0.86 → 1 放大
      var settle = p > 0.8 ? Math.min(1, (p - 0.8) / 0.2) : 0;
      var markP = settle * 0.12;
      dial.style.setProperty('--mark-p', markP.toFixed(3));
      dial.style.setProperty('--hub-rot', (-16 * (1 - settle)).toFixed(2));
      dial.style.setProperty('--hub-s', (0.86 + 0.14 * settle).toFixed(3));

      /* 第二页 → 第三页：D.I.O 同样旋转 + 缩放（从环心大小长回满尺寸） */
      updateFaqMark(y, hub, ratio);
    }

    /* FAQ 幽灵层：随「FAQ 顶端进入视口 → 贴顶」的进度，从环心转正放大到水印位置 */
    var faqSecEl = document.getElementById('faq');
    var faqMarkEl = document.getElementById('faq-mark');
    var faqBgImg = document.querySelector('.faq-bg img');
    var faqBgWrap = document.querySelector('.faq-bg');
    var faqFlyOn = false;

    function updateFaqMark(y, hub, ratio) {
      if (!faqSecEl || !faqMarkEl || !faqBgImg) return;
      var vh = window.innerHeight;
      var faqTop = faqSecEl.getBoundingClientRect().top + y;
      var q = clamp01((y - (faqTop - vh)) / Math.max(1, vh));
      var e = q <= 0.02 ? 0 : q >= 0.98 ? 1 : easeInOut(q);

      var tr = faqBgImg.getBoundingClientRect();
      var show = q > 0.008 && q < 0.994;

      if (show) {
        var fromW = hub.width * 0.62;
        var fromL = hub.left + (hub.width - fromW) / 2;
        var fromT = hub.top + (hub.height - fromW * ratio) / 2;
        var w = lerp(fromW, tr.width, e);
        var left = lerp(fromL, tr.left, e);
        var top = lerp(fromT, tr.top, e);
        var rot = -16 * (1 - e);
        /* 前段慢慢显形，中段封顶（它是「正在成形的水印」，不该压过正文），末段与本体重叠 */
        var cap = root.classList.contains('dim') ? 0.34 : 0.4;
        var op = Math.min(cap, e * 2.2 * cap);
        if (e > 0.82) op = Math.max(0, cap * (1 - (e - 0.82) / 0.18));
        /* 颜色随进度收成灰阶，落到水印那一刻正好接上本体 */
        var gray = Math.min(1, e * e * 1.15);

        faqMarkEl.style.width = w.toFixed(2) + 'px';
        faqMarkEl.style.transform = 'translate3d(' + left.toFixed(2) + 'px,' + top.toFixed(2) + 'px,0) rotate(' + rot.toFixed(2) + 'deg)';
        faqMarkEl.style.opacity = op.toFixed(3);
        var isDim = root.classList.contains('dim');
        faqMarkEl.style.filter = isDim
          ? 'grayscale(' + gray.toFixed(2) + ') brightness(0) invert(1) drop-shadow(0 18px 36px rgba(0,0,0,.5))'
          : 'grayscale(' + gray.toFixed(2) + ') drop-shadow(0 18px 36px rgba(120,92,70,.14))';
        if (!faqFlyOn) { faqMarkEl.classList.add('is-on'); faqFlyOn = true; }
      } else if (faqFlyOn) {
        faqMarkEl.classList.remove('is-on');
        faqMarkEl.style.opacity = '0';
        faqFlyOn = false;
      }

      /* 水印本体：幽灵层淡出时接力淡入 */
      var k = e > 0.86 ? Math.min(1, (e - 0.86) / 0.14) : (q >= 0.994 ? 1 : 0);
      if (faqBgWrap) faqBgWrap.style.setProperty('--faq-k', k.toFixed(3));
    }

    /* 卡片上边缘要对齐标题上边缘：实测标题顶与网格顶的差值，写进 --panel-shift。
       grid 单行 + align-items:start，面板 margin-top 不改变网格顶，因此一次即收敛。 */
    var ringGridEl = document.querySelector('.ring-grid');
    var ringTitleEl = document.querySelector('.ring-title');
    var ringPanelsEl = document.querySelector('.zone-panels');
    function syncPanelShift() {
      if (!ringGridEl || !ringTitleEl || !ringPanelsEl) return;
      if (window.matchMedia('(max-width: 1000px)').matches) {
        ringPanelsEl.style.marginTop = '';
        ringIndex.style.removeProperty('--panel-shift');
        return;
      }
      ringPanelsEl.style.marginTop = '0px';
      var gridTop = ringGridEl.getBoundingClientRect().top;
      var titleTop = ringTitleEl.getBoundingClientRect().top;
      var shift = Math.round(titleTop - gridTop);
      ringPanelsEl.style.marginTop = shift + 'px';
      ringIndex.style.setProperty('--panel-shift', shift + 'px');
    }
    function syncHeadH() { root.style.setProperty('--home-head-height', head.offsetHeight + 'px'); syncPanelShift(); }
    syncPanelShift();

    var flightTick = false;
    window.addEventListener('scroll', function () {
      if (flightTick) return;
      flightTick = true;
      requestAnimationFrame(function () { flightTick = false; updateFlight(); updateRail(); });
    }, { passive: true });
    window.addEventListener('resize', function () { syncHeadH(); measureHero(); updateFlight(); });
    window.addEventListener('load', function () { syncHeadH(); measureHero(); updateFlight(); });
    if (document.fonts) document.fonts.ready.then(function () { syncHeadH(); measureHero(); updateFlight(); });
    measureHero();
    updateFlight();
    updateRail();

    /* ---- 悬停高亮跟随指针，点击才切换分区 ---- */
    var ZONE_ORDER = ['young', 'youth', 'adult', 'senior'];
    var ZONE_COLORS = ['var(--sun)', 'var(--mint)', 'var(--coral)', 'var(--sky)'];
    var previousDialX = null;
    var dialStretch = 1;
    var recoilTimer = 0;

    function zoneAtPoint(e) {
      var r = dial.getBoundingClientRect();
      var dx = e.clientX - (r.left + r.width / 2);
      var dy = e.clientY - (r.top + r.height / 2);
      if (Math.sqrt(dx * dx + dy * dy) < r.width * 0.16) return '';   // 环心不参与
      var ang = (Math.atan2(dy, dx) * 180 / Math.PI + 450) % 360;
      return ZONE_ORDER[Math.round(ang / 90) % ZONE_ORDER.length];
    }

    function setHover(z) {
      if (z) {
        if (dial.dataset.hover !== z) dial.dataset.hover = z;
      } else if (dial.dataset.hover) {
        delete dial.dataset.hover;
      }
    }

    dial.addEventListener('pointermove', function (e) {
      if (e.pointerType === 'touch') return;
      clearTimeout(recoilTimer);
      var z = zoneAtPoint(e);
      if (!z) return;
      var r = dial.getBoundingClientRect();
      var x = e.clientX - r.left;
      dial.style.setProperty('--liquid-x', x + 'px');
      dial.style.setProperty('--liquid-y', (e.clientY - r.top) + 'px');
      dialStretch = Math.max(dialStretch,
        1 + Math.min(.24, previousDialX == null ? 0 : Math.abs(x - previousDialX) / 90));
      dial.style.setProperty('--liquid-stretch', String(dialStretch));
      dial.style.setProperty('--liquid-color', ZONE_COLORS[ZONE_ORDER.indexOf(z)]);
      previousDialX = x;
      setHover(z);
    }, { passive: true });
    function releaseDialHover() {
      previousDialX = null;
      dialStretch = 1;
      var selected = ZONE_ORDER.indexOf(dial.dataset.zone);
      var r = dial.getBoundingClientRect();
      var centers = [[.5, .11], [.89, .5], [.5, .89], [.11, .5]];
      var point = centers[selected < 0 ? 0 : selected];
      dial.style.setProperty('--liquid-x', r.width * point[0] + 'px');
      dial.style.setProperty('--liquid-y', r.height * point[1] + 'px');
      dial.style.setProperty('--liquid-stretch', '1');
      dial.style.setProperty('--liquid-color', ZONE_COLORS[selected < 0 ? 0 : selected]);
      setHover(dial.dataset.zone);
      clearTimeout(recoilTimer);
      recoilTimer = setTimeout(function () { setHover(''); }, 220);
    }
    dial.addEventListener('pointerleave', releaseDialHover);
    dial.addEventListener('pointercancel', releaseDialHover);

    /* 胶囊也是环的一段：指到胶囊、或用键盘 focus 到胶囊，都点亮那一段 */
    var hoverTimer = 0;
    Array.prototype.forEach.call(dial.querySelectorAll('.dial-tab'), function (btn) {
      var z = btn.dataset.zone;
      if (!z) return;
      btn.addEventListener('pointerenter', function () { setHover(z); });
      btn.addEventListener('focus', function () { setHover(z); });
      /* 触屏没有 hover：点一下亮 1.3 秒作为反馈 */
      btn.addEventListener('click', function () {
        if (window.matchMedia && window.matchMedia('(hover: hover)').matches) return;
        setHover(z);
        clearTimeout(hoverTimer);
        hoverTimer = setTimeout(function () { setHover(''); }, 1300);
      });
    });
  }

  /* ---- 首屏：不許停在中间；过渡放慢 ---- */
  if (ringIndex) {
    var snapBusy = false;
    var SNAP_MS = 720;
    var initialScrollBehavior = root.style.scrollBehavior;
    var snapFrame = 0;
    var snapUntil = 0;   // 吸附进行中：滚轮事件全部吞掉，避免“弹一下再停”
    var lastWheel = 0;   // 最近一次滚轮时间：settle 要让位于用户
    function easeInOutQuint(t) { return t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }

    function snapTo(target, ms) {
      if (compactMotion.matches) {
        var offset = target > 0 ? head.offsetHeight + 12 : 0;
        window.scrollTo({
          top: Math.max(0, target - offset),
          behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'
        });
        return;
      }
      cancelAnimationFrame(snapFrame);
      clearTimeout(settleTimer);
      target = Math.max(0, Math.min(target, document.documentElement.scrollHeight - window.innerHeight));
      var from = window.scrollY;
      var dist = target - from;
      var dur = ms || SNAP_MS;
      if (Math.abs(dist) < 2) return;
      snapUntil = Date.now() + dur + 160;
      snapBusy = true;
      /* 全局 scroll-behavior:smooth 会把每帧 scrollTo 变成动画，先压成 auto */
      var prevBehavior = initialScrollBehavior;
      root.style.scrollBehavior = 'auto';
      var t0 = (window.performance && window.performance.now) ? window.performance.now() : Date.now();
      function step() {
        if (compactMotion.matches) {
          root.style.scrollBehavior = prevBehavior;
          snapBusy = false;
          snapUntil = 0;
          return;
        }
        var now = (window.performance && window.performance.now) ? window.performance.now() : Date.now();
        var t = Math.min(1, (now - t0) / dur);
        window.scrollTo(0, from + dist * easeInOutQuint(t));
        if (t < 1) {
          snapFrame = requestAnimationFrame(step);
        } else {
          root.style.scrollBehavior = prevBehavior;
          snapBusy = false;
        }
      }
      snapFrame = requestAnimationFrame(step);
    }

    function ringTopNow() {
      return ringIndex.getBoundingClientRect().top + window.scrollY;
    }

    /* 第三站：常见问题。它与环区同一套「一屏一站」换页。 */
    var faqEl = document.getElementById('faq');
    var faqGroup = faqEl && faqEl.querySelector('.faq-group');
    var homeFooter = document.querySelector('.foot-home');
    function sizeClosedFaq() {
      if (!faqEl || !homeFooter) return;
      var topOffset = compactMotion.matches ? head.offsetHeight + 12 : 0;
      faqEl.style.setProperty('--faq-closed-height',
        Math.max(0, window.innerHeight + topOffset - homeFooter.offsetHeight + 2) + 'px');
    }
    sizeClosedFaq();
    window.addEventListener('resize', sizeClosedFaq);
    if (faqGroup) faqGroup.addEventListener('toggle', sizeClosedFaq);
    function faqTopNow() {
      return faqEl ? (faqEl.getBoundingClientRect().top + window.scrollY) : Infinity;
    }

    goHero = function () { history.replaceState(null, '', '#hero'); snapTo(0, 680); };
    goRing = function (i) {
      if (i != null && setZone) setZone(i, { force: true });
      history.replaceState(null, '', '#m-' + (dial.dataset.zone || 'young'));
      snapTo(ringIndex.getBoundingClientRect().top + window.scrollY, 720);
    };
    goFaq = function () { history.replaceState(null, '', '#faq'); snapTo(faqTopNow(), 720); };

    // Age anchors identify a ring selection, never a scroll target inside the dial.
    function restoreHomeStation() {
      ringIndex.scrollTop = 0;
      var hash = location.hash.slice(1);
      var zones = ['young', 'youth', 'adult', 'senior'];
      var zone = hash.indexOf('m-') === 0 ? zones.indexOf(hash.slice(2)) : -1;
      if (zone >= 0 && setZone) setZone(zone, { force: true });
      cancelAnimationFrame(snapFrame);
      clearTimeout(settleTimer);
      snapBusy = false;
      snapUntil = Date.now() + 180;
      var target = zone >= 0 || hash === 'index' ? ringTopNow() : hash === 'faq' ? faqTopNow() : 0;
      if (compactMotion.matches && target > 0) target -= head.offsetHeight + 12;
      root.style.scrollBehavior = 'auto';
      window.scrollTo({ top: Math.max(0, target), behavior: 'instant' });
      root.style.scrollBehavior = initialScrollBehavior;
      onScroll();
    }
    function scheduleHomeRestore() {
      Promise.resolve(document.fonts ? document.fonts.ready : null).then(function () {
        requestAnimationFrame(function () { requestAnimationFrame(restoreHomeStation); });
      });
    }
    if (document.readyState === 'complete') scheduleHomeRestore();
    else window.addEventListener('load', scheduleHomeRestore, { once: true });
    window.addEventListener('pageshow', function (event) { if (event.persisted) scheduleHomeRestore(); });
    window.addEventListener('hashchange', scheduleHomeRestore);
    var brandHome = document.querySelector('.brand[href="#hero"]');
    if (brandHome) brandHome.addEventListener('click', function (event) { event.preventDefault(); goHero(); });

    /* 吸附站三处：y=0 首屏、y=rt 环区、y=ft 常见问题。三段各自占满一屏，站与站之间不留半屏。 */
    window.addEventListener('wheel', function (e) {
      if (compactMotion.matches) return;
      lastWheel = Date.now();
      if (snapBusy || Date.now() < snapUntil) { e.preventDefault(); return; }
      if (Math.abs(e.deltaY) < 4) { e.preventDefault(); return; }
      var rt = ringTopNow();
      var ft = faqTopNow();
      var y = window.scrollY;
      if (e.deltaY > 0) {
        /* 向下：首屏 → 环区；环区 → 常见问题 */
        if (y < rt - 4) { e.preventDefault(); goRing(null); return; }
        if (y < ft - 4) { e.preventDefault(); goFaq(); return; }
        return;
      }
      /* 向上：常见问题 → 环区；环区 → 首屏 */
      if (y <= rt + 4) { e.preventDefault(); goHero(); return; }
      if (y <= ft + 2) { e.preventDefault(); goRing(null); return; }
    }, { passive: false });

    /* 触屏/惯性：停手后若卡在站外，补最近的一站（0 / rt），两边按距离取近 */
    var settleTimer = 0;
    window.addEventListener('scroll', function () {
      if (compactMotion.matches) {
        clearTimeout(settleTimer);
        return;
      }
      if (snapBusy || Date.now() < snapUntil) return;
      clearTimeout(settleTimer);
      settleTimer = setTimeout(function () {
        if (snapBusy || Date.now() < snapUntil) return;
        if (Date.now() - lastWheel < 340) return;
        var rt = ringTopNow();
        var ft = faqTopNow();
        var y = window.scrollY;
        if (y <= 2 || Math.abs(y - rt) <= 2 || Math.abs(y - ft) <= 2) return;
        if (y < ft - 4) {
          /* 还在站与站之间：吸到最近的一站 */
          var best = 0, bestD = y;
          if (Math.abs(y - rt) < bestD) { best = rt; bestD = Math.abs(y - rt); }
          if (Math.abs(y - ft) < bestD) { best = ft; }
          snapTo(best);
        }
      }, 190);
    }, { passive: true });

  }

  /* 首屏四框：点击后沿用原有行为，滚动到圆环并选中分区 */
  Array.prototype.forEach.call(document.querySelectorAll('[data-brief]'), function (el) {
    el.addEventListener('click', function (e) {
      e.preventDefault();
      var i = Number(el.dataset.brief) || 0;
      if (goRing) { goRing(i); return; }
      if (setZone) setZone(i, { force: true });
      if (ringIndex) ringIndex.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  });

  // Tests navigate to the standalone age-specific form.
  onScroll();
})();

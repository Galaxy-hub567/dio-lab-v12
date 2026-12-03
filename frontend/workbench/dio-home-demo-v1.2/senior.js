/* =========================================================
   老年专区 /zh/senior · 交互
   1) 身份分叉（self 本人 / family 子女）+ 本机记忆 7 天
   2) 陪诊清单勾选（只在本机，不落存储）
   3) 一页纸：打印 / 复制
   4) 埋点：控制台 + dataLayer
   刻意不做：滚动动画、视差、需要拖动的手势、自动播放。
   ========================================================= */
(function () {
  'use strict';

  var body = document.body;
  var STORE_ID = 'dio.senior.identity';
  var TTL = 7 * 24 * 3600 * 1000;
  var IDS = { self: 1, family: 1 };

  /* ---------------- 埋点 ---------------- */
  function track(name, data) {
    var payload = Object.assign({
      event: name, page: '/zh/senior', module: 'senior', pos: 3, t: Date.now()
    }, data || {});
    try {
      if (window.dataLayer) window.dataLayer.push(payload);
      console.info('[track]', payload);
    } catch (e) { /* noop */ }
  }
  track('senior_page_view', { from: new URLSearchParams(location.search).get('from') || 'direct' });

  /* ---------------- toast ---------------- */
  var toast = document.getElementById('toast');
  var toastTimer = null;
  function showToast(msg) {
    if (!toast) return;
    toast.textContent = msg;
    toast.classList.add('is-on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toast.classList.remove('is-on'); }, 3200);
  }

  function copyText(text, ok) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { ok(true); }, function () { ok(false); });
    } else { ok(false); }
  }

  /* =========================================================
     1. 身份分叉
     ========================================================= */
  var jumpLock = false;
  var switchBtn = document.getElementById('switch-identity');
  var switchLabel = document.getElementById('switch-label');
  var chosenText = document.getElementById('chosen-text');
  var chosenChange = document.getElementById('chosen-change');
  var identity = '';

  var LABEL = {
    self:   { other: '我是子女', otherKey: 'family', chosen: '已选：我自己' },
    family: { other: '我自己',   otherKey: 'self',   chosen: '已选：我是子女' }
  };

  function readStored() {
    try {
      var raw = localStorage.getItem(STORE_ID);
      if (!raw) return '';
      var o = JSON.parse(raw);
      if (!o || !o.v || !o.t) return '';
      if (Date.now() - o.t > TTL) { localStorage.removeItem(STORE_ID); return ''; }
      return IDS[o.v] ? o.v : '';
    } catch (e) { return ''; }
  }
  function storeId(v) {
    try { localStorage.setItem(STORE_ID, JSON.stringify({ v: v, t: Date.now() })); } catch (e) {}
  }

  document.querySelectorAll('[data-jump]').forEach(function (a) {
    a.addEventListener('click', function (e) {
      if (jumpLock) { e.preventDefault(); return; }
      var id = (a.getAttribute('href') || '').replace('#', '');
      var el = document.getElementById(id);
      if (!el) return;
      e.preventDefault();
      jumpLock = true;
      setTimeout(function () { jumpLock = false; }, 300);
      try { sessionStorage.setItem('dio.senior.scroll', String(Math.round(window.scrollY))); } catch (err) {}
      var head = document.querySelector('.dio-site-head');
      var off = (head ? head.offsetHeight : 0) + 16;
      var y = el.getBoundingClientRect().top + window.scrollY - off;
      window.scrollTo({ top: Math.max(0, y), behavior: 'smooth' });
      track('senior_anchor_click', { target: id, identity: identity });
      if (history.replaceState) history.replaceState(null, '', '#' + id);
    });
  });

  var toTop = document.getElementById('jump-top');
  if (toTop) {
    toTop.addEventListener('click', function (e) {
      e.preventDefault();
      var keep = '';
      try { keep = sessionStorage.getItem('dio.senior.scroll') || ''; } catch (err) {}
      window.scrollTo({ top: keep ? Number(keep) : 0, behavior: 'smooth' });
      track('senior_anchor_back', { to: keep ? 'origin' : 'top' });
    });
  }

  function scrollToLine() {
    var e = document.getElementById('enter');
    if (!e) return;
    var head = document.querySelector('.dio-site-head');
    var off = (head ? head.offsetHeight : 0) + 8;
    var y = e.getBoundingClientRect().top + window.scrollY - off;
    window.scrollTo({ top: Math.max(0, y), behavior: 'smooth' });
  }

  function applyIdentity(v, via) {
    var L = LABEL[v];
    if (!L) return;
    identity = v;
    body.setAttribute('data-identity', v);
    switchLabel.textContent = '切换到' + L.other;
    switchBtn.setAttribute('aria-label', '切换到「' + L.other + '」');
    chosenText.textContent = L.chosen;
    storeId(v);
    if (via) track('identity_select', { identity: v, via: via });
    if (via !== 'memory') scrollToLine();
  }

  function resetIdentity(via) {
    body.setAttribute('data-identity', '');
    identity = '';
    try { localStorage.removeItem(STORE_ID); } catch (e) {}
    if (via) track('identity_select', { identity: 'none', via: via });
    scrollToLine();
  }

  document.querySelectorAll('.yid[data-identity]').forEach(function (btn) {
    btn.addEventListener('click', function () { applyIdentity(btn.dataset.identity, 'card'); });
  });
  if (switchBtn) {
    switchBtn.addEventListener('click', function () {
      if (!identity) { track('identity_select', { identity: 'none', via: 'chip' }); return; }
      applyIdentity(LABEL[identity].otherKey, 'chip');
    });
  }
  if (chosenChange) chosenChange.addEventListener('click', function () { resetIdentity('card'); });

  var hash = (location.hash || '').replace('#', '');
  if (hash === 'self' || hash === 'family') applyIdentity(hash, 'anchor');
  else {
    var stored = readStored();
    if (stored) applyIdentity(stored, null);
  }

  setTimeout(function () {
    if (!identity) track('identity_hesitate', { scroll_depth: Math.round(window.scrollY) });
  }, 10000);

  if ('IntersectionObserver' in window) {
    var idIO = new IntersectionObserver(function (es) {
      es.forEach(function (en) {
        if (en.isIntersecting) {
          track('identity_impression', { viewport: window.innerWidth < 641 ? 'mobile' : 'desktop' });
          idIO.disconnect();
        }
      });
    }, { threshold: 0.5 });
    var ids = document.querySelector('.yids');
    if (ids) idIO.observe(ids);
  }

  /* =========================================================
     2. 陪诊清单（内存态，不写存储）
     ========================================================= */
  var scl = document.getElementById('scl');
  var sclCount = document.getElementById('scl-count');
  if (scl) {
    var boxes = Array.prototype.slice.call(scl.querySelectorAll('input[type="checkbox"]'));
    var used = false;
    var update = function () {
      var n = boxes.filter(function (b) { return b.checked; }).length;
      if (sclCount) sclCount.textContent = '已勾选 ' + n + ' / ' + boxes.length;
      if (!used && n) { used = true; track('senior_checklist_use', { first: n }); }
    };
    boxes.forEach(function (b) {
      // 点整行也能勾（老人/子女都更省力）
      b.closest('li').addEventListener('click', function (e) {
        if (e.target !== b) { b.checked = !b.checked; update(); }
      });
      b.addEventListener('change', update);
    });
    update();
  }

  /* =========================================================
     3. 一页纸：打印 / 复制
     ========================================================= */
  var printBtn = document.getElementById('sheet-print');
  if (printBtn) {
    printBtn.addEventListener('click', function () {
      track('senior_sheet_print', {});
      try { window.print(); } catch (e) { showToast('请在浏览器菜单里选择「打印」'); }
    });
  }

  var copyBtn = document.getElementById('sheet-copy');
  if (copyBtn) {
    copyBtn.addEventListener('click', function () {
      var sheet = document.getElementById('ssheet');
      var text = sheet ? sheet.innerText.replace(/\n{3,}/g, '\n\n').trim() : '';
      copyText(text, function (ok) {
        showToast(ok ? '已复制，可以直接粘贴到备忘录' : '复制失败，请手动选中文本');
        track('senior_sheet_copy', { ok: ok });
      });
    });
  }

  /* =========================================================
     4. 三段话术复制
     ========================================================= */
  var TALKS = {
    '1': '妈，上次那个药您好像吃重了一次，我有点担心。要不咱们哪天去医院查一下，我陪您去。',
    '2': '我最近也老是忘事，想找个时间一起去查查，顺便把您的体检也做了。',
    '3': '下周三上午我请了假，咱们九点出门，十点半就能回来，不耽误吃午饭。'
  };
  document.querySelectorAll('[data-copy-talk]').forEach(function (b) {
    b.addEventListener('click', function () {
      var k = b.dataset.copyTalk;
      copyText(TALKS[k] || '', function (ok) {
        showToast(ok ? '已复制这句话' : (TALKS[k] || ''));
        track('senior_talk_copy', { idx: Number(k), ok: ok });
      });
    });
  });

  /* =========================================================
     5. 清除本机记录
     ========================================================= */
  var clearBtn = document.getElementById('clear-local');
  if (clearBtn) {
    clearBtn.addEventListener('click', function () {
      try {
        // 与首页/青少年页口径一致：清掉全部 dio.* 前缀的本机记录
        // （身份选择、游戏统计、大字开关、测试档位都在这批键里）
        Object.keys(localStorage).forEach(function (k) {
          if (k.indexOf('dio.') === 0) localStorage.removeItem(k);
        });
        sessionStorage.removeItem('dio.senior.scroll');
        resetIdentity(null);
      } catch (e) {}
      showToast('本机记录已清除');
    });
  }
})();
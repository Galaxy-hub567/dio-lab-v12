/* =========================================================
   成人专区 /zh/adult · 交互
   1) 身份分叉（worker 在职 / selfer 自我理解）+ 本机记忆 7 天
   2) 测试：沿用站内成人多动症自评量表 12 题（内存态，不留痕）
   3) 一句开场话术复制
   4) 埋点：控制台 + dataLayer
   ========================================================= */
(function () {
  'use strict';

  var body = document.body;
  var STORE_ID = 'dio.adult.identity';
  var TTL = 7 * 24 * 3600 * 1000;
  var IDS = { worker: 1, selfer: 1 };

  /* ---------------- 埋点 ---------------- */
  function track(name, data) {
    var payload = Object.assign({
      event: name, page: '/zh/adult', module: 'adult', pos: 2, t: Date.now()
    }, data || {});
    try {
      if (window.dataLayer) window.dataLayer.push(payload);
      console.info('[track]', payload);
    } catch (e) { /* noop */ }
  }
  track('adult_page_view', { from: new URLSearchParams(location.search).get('from') || 'direct' });

  /* ---------------- toast ---------------- */
  var toast = document.getElementById('toast');
  var toastTimer = null;
  function showToast(msg) {
    if (!toast) return;
    toast.textContent = msg;
    toast.classList.add('is-on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toast.classList.remove('is-on'); }, 2400);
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
    worker: { name: '想解决工作上的事', other: '我想理解自己', otherKey: 'selfer', chosen: '已选：想解决工作上的事' },
    selfer: { name: '我想理解自己', other: '我想解决工作上的事', otherKey: 'worker', chosen: '已选：我想理解自己' }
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

  /* 身份内锚点 */
  document.querySelectorAll('[data-jump]').forEach(function (a) {
    a.addEventListener('click', function (e) {
      if (jumpLock) { e.preventDefault(); return; }
      var id = (a.getAttribute('href') || '').replace('#', '');
      var el = document.getElementById(id);
      if (!el) return;
      e.preventDefault();
      jumpLock = true;
      setTimeout(function () { jumpLock = false; }, 260);
      try { sessionStorage.setItem('dio.adult.scroll', String(Math.round(window.scrollY))); } catch (err) {}
      var head = document.querySelector('.dio-site-head');
      var off = (head ? head.offsetHeight : 0) + 16;
      var y = el.getBoundingClientRect().top + window.scrollY - off;
      window.scrollTo({ top: Math.max(0, y), behavior: 'smooth' });
      track('adult_anchor_click', { target: id, identity: identity });
      if (history.replaceState) history.replaceState(null, '', '#' + id);
    });
  });

  var toTop = document.getElementById('jump-top');
  if (toTop) {
    toTop.addEventListener('click', function (e) {
      e.preventDefault();
      var keep = '';
      try { keep = sessionStorage.getItem('dio.adult.scroll') || ''; } catch (err) {}
      window.scrollTo({ top: keep ? Number(keep) : 0, behavior: 'smooth' });
      track('adult_anchor_back', { to: keep ? 'origin' : 'top' });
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
  if (hash === 'worker' || hash === 'selfer') applyIdentity(hash, 'anchor');
  else {
    var stored = readStored();
    if (stored) applyIdentity(stored, null);
  }

  setTimeout(function () {
    if (!identity) track('identity_hesitate', { scroll_depth: Math.round(window.scrollY) });
  }, 8000);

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
    var yenter = document.getElementById('enter');
    if (yenter) {
      var vIO = new IntersectionObserver(function (es) {
        es.forEach(function (en) {
          if (en.isIntersecting) { track('enter_view', {}); vIO.disconnect(); }
        });
      }, { threshold: 0.3 });
      vIO.observe(yenter);
    }
  }

  /* =========================================================
     2. 测试：站内成人多动症自评量表 12 题
     ========================================================= */
  var QUESTIONS = [
    { q: '我发现很难完成一项任务或项目' },
    { q: '我发现很难组织自己或一项任务' },
    { q: '我发现很难记住约会' },
    { q: '如果一项任务或项目需要大量思考，我经常会延迟开始' },
    { q: '我发现很难安静地坐着，经常坐立不安或动来动去' },
    { q: '我会形容自己总是「忙个不停」，并且感觉不得不做事情，仿佛被马达驱动一般' },
    { q: '我发现在集体环境中很难保持专注' },
    { q: '我感到思绪杂乱，难以集中注意力一次只做一件事' },
    { q: '我做决定很快，不经深思熟虑' },
    { q: '我常常感到烦躁易怒' },
    { q: '我情绪波动很大，有时感觉情绪高涨，有时又很低落' },
    { q: '在谈话中，我经常听不到别人对我说的话' }
  ];
  var OPTIONS = ['从不', '极少', '有时', '经常', '非常经常'];

  function band(total) {
    if (total >= 32) return 'watch';
    if (total >= 18) return 'observe';
    return 'low';
  }

  var panel = document.getElementById('yquiz');
  var card = panel ? panel.querySelector('.yquiz-card') : null;
  var qBody = document.getElementById('yq-body');
  var qLive = document.getElementById('yq-live');
  var idx = 0;
  var answers = [];
  var lastFocus = null;

  function openQuiz(source) {
    if (!panel) return;
    answers = [];
    idx = 0;
    lastFocus = document.activeElement;
    panel.hidden = false;
    body.style.overflow = 'hidden';
    render();
    track('quiz_start', { source: source || 'page', identity: identity });
    var first = card.querySelector('button');
    if (first) first.focus();
  }

  function closeQuiz(done) {
    if (!panel) return;
    panel.hidden = true;
    body.style.overflow = '';
    answers = [];
    if (!done) track('quiz_abandon', { at: idx });
    if (lastFocus && lastFocus.focus) lastFocus.focus();
  }

  function render() {
    if (idx < QUESTIONS.length) {
      var q = QUESTIONS[idx];
      var pct = Math.round((idx / QUESTIONS.length) * 100);
      qBody.innerHTML =
        '<p class="yquiz-step">问题 ' + (idx + 1) + ' / ' + QUESTIONS.length + '</p>' +
        '<div class="yquiz-bar" aria-hidden="true"><span style="width:' + pct + '%"></span></div>' +
        '<h2 class="yquiz-q" id="yq-title">' + q.q + '</h2>' +
        '<div class="yquiz-opts">' +
        OPTIONS.map(function (o, i) {
          return '<button class="yopt" type="button" data-val="' + i + '"><span>' + o +
                 '</span><kbd aria-hidden="true">' + (i + 1) + '</kbd></button>';
        }).join('') +
        '</div>' +
        '<div class="yquiz-foot">' +
        (idx > 0 ? '<button class="btn btn-ghost btn-sm" type="button" id="yq-prev">上一题</button>' : '') +
        '<span class="yquiz-hint">按 1–' + OPTIONS.length + ' 选择 · Esc 关闭</span>' +
        '</div>';
      qLive.textContent = '第 ' + (idx + 1) + ' 题，共 ' + QUESTIONS.length + ' 题';
      bindStep();
    } else {
      showResult();
    }
  }

  function bindStep() {
    qBody.querySelectorAll('.yopt').forEach(function (b) {
      b.addEventListener('click', function () { pick(Number(b.dataset.val)); });
    });
    var prev = document.getElementById('yq-prev');
    if (prev) prev.addEventListener('click', function () { if (idx > 0) { idx--; render(); } });
  }

  function pick(v) {
    answers[idx] = v;
    track('quiz_answer_click', { q: idx + 1 });
    idx++;
    render();
  }

  var BANDS = {
    watch: {
      t: '值得关注',
      d: '你的回答显示出比较多与注意力、冲动相关的困难，而且可能已经影响到日常。建议优先考虑一次专业评估，同时先从今天能做的小调整开始。',
      todo: '把最困扰你的三件事写下来，带着它们去预约一次心理门诊或精神科。',
      tone: 'watch'
    },
    observe: {
      t: '建议观察',
      d: '你的回答里有一些值得留意的信号，但也有不少地方没有出现。可以先把注意力放在具体的调整上，过几周再回来看一看。',
      todo: '挑上面四步里最容易的一步，先连续做五天，再决定要不要继续加。',
      tone: 'observe'
    },
    low: {
      t: '暂不明显',
      d: '从这份自评来看，你描述的情况不太像典型的注意力功能困难。如果仍然很困扰，也要相信自己的感受——可以找人聊聊。',
      todo: '如果困扰还在，把它写下来，带去和医生或信得过的人说说。',
      tone: 'low'
    }
  };

  function showResult() {
    var total = answers.reduce(function (a, b) { return a + (b || 0); }, 0);
    var b = BANDS[band(total)];
    var hits = [];
    answers.forEach(function (v, i) {
      if (v >= 3) hits.push(QUESTIONS[i].q);
    });
    var hitHtml = hits.length
      ? '<ul class="yres-hits">' + hits.slice(0, 6).map(function (h) { return '<li>' + h + '</li>'; }).join('') + '</ul>'
      : '';
    qBody.innerHTML =
      '<p class="yquiz-step">你做完了 ' + QUESTIONS.length + ' 题</p>' +
      '<div class="yres yres-' + b.tone + '">' +
      '<p class="yres-t">' + b.t + '</p>' +
      '<p class="yres-d">' + b.d + '</p>' +
      '</div>' +
      (hits.length ? '<p class="yres-sub">你选了「经常」或「非常经常」的条目：</p>' + hitHtml : '') +
      '<div class="yres-todo"><b>今天可以先做这一件</b>' + b.todo + '</div>' +
      '<p class="yres-note">这份自评不是诊断，也不显示分数。诊断需要由有资质的医生或心理专业人员，在完整评估后作出。</p>' +
      '<div class="yquiz-foot yres-acts">' +
      '<button class="btn btn-secondary btn-sm" type="button" id="yq-restart">重新看一遍</button>' +
      '<a class="btn btn-secondary btn-sm" href="#j-worker-3">就医流程</a>' +
      '<button class="btn btn-accent btn-sm" type="button" id="yq-close2">关闭</button>' +
      '</div>';
    qLive.textContent = '测试完成，结果：' + b.t;
    track('quiz_complete', { band: b.tone, answered: answers.length });
    track('result_band_view', { band: b.tone, page: 'adult' });
    var r = document.getElementById('yq-restart');
    if (r) r.addEventListener('click', function () { answers = []; idx = 0; render(); });
    var c = document.getElementById('yq-close2');
    if (c) c.addEventListener('click', function () { closeQuiz(true); });
  }

  document.querySelectorAll('#open-quiz, #open-quiz-w, #open-quiz-w2').forEach(function (b) {
    b.addEventListener('click', function () { openQuiz(b.id); });
  });
  if (panel) {
    panel.addEventListener('click', function (e) { if (e.target === panel) closeQuiz(false); });
    var x = panel.querySelector('.yquiz-close');
    if (x) x.addEventListener('click', function () { closeQuiz(false); });
  }
  document.addEventListener('keydown', function (e) {
    if (!panel || panel.hidden) return;
    if (e.key === 'Escape') { closeQuiz(false); return; }
    if (idx < QUESTIONS.length && /^[1-5]$/.test(e.key)) {
      var n = Number(e.key) - 1;
      if (n < OPTIONS.length) pick(n);
    }
  });

  /* =========================================================
     3. 一句开场话术复制
     ========================================================= */
  var SAY = '我最近一年在工作中一直很难开始做需要动脑的任务，会一直拖到截止前一晚，已经影响到了交付质量。我想弄清楚这是不是有原因。';
  document.querySelectorAll('[data-copy-say]').forEach(function (b) {
    b.addEventListener('click', function () {
      copyText(SAY, function (ok) {
        showToast(ok ? '开场句已复制' : SAY);
        track('adult_script_copy', { ok: ok });
      });
    });
  });

  /* =========================================================
     4. 清除本机记录
     ========================================================= */
  var clearBtn = document.getElementById('clear-local');
  if (clearBtn) {
    clearBtn.addEventListener('click', function () {
      try {
        // 与首页/青少年页口径一致：清掉全部 dio.* 前缀的本机记录
        Object.keys(localStorage).forEach(function (k) {
          if (k.indexOf('dio.') === 0) localStorage.removeItem(k);
        });
        sessionStorage.removeItem('dio.adult.scroll');
        resetIdentity(null);
      } catch (e) {}
      showToast('本机记录已清除');
    });
  }
})();
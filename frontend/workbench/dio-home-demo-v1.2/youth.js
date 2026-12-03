/* =========================================================
   青少年专区 /zh/youth · 交互
   1) 身份分叉（student / parent）+ 本机记忆 7 天
   2) 段话术复制 / 观察表 / 就医清单 / 一页纸
   3) 测试：年龄闸门 → 18 题 → 结果（内存态，不留痕）
   4) 埋点：控制台 + dataLayer
   ========================================================= */
(function () {
  'use strict';

  var root = document.documentElement;
  var body = document.body;
  var STORE_ID = 'dio.youth.identity';
  var TTL = 7 * 24 * 3600 * 1000;

  /* ---------------- 埋点 ---------------- */
  function track(name, data) {
    var payload = Object.assign({ event: name, page: '/zh/youth', module: 'youth', pos: 1, t: Date.now() }, data || {});
    try {
      if (window.dataLayer) window.dataLayer.push(payload);
      console.info('[track]', payload);
    } catch (e) { /* noop */ }
  }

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
    } else {
      ok(false);
    }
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

  function readStored() {
    try {
      var raw = localStorage.getItem(STORE_ID);
      if (!raw) return '';
      var o = JSON.parse(raw);
      if (!o || !o.v || !o.t) return '';
      if (Date.now() - o.t > TTL) { localStorage.removeItem(STORE_ID); return ''; }
      return o.v === 'student' || o.v === 'parent' ? o.v : '';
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
      // 记住当前位置，返回时用
      try { sessionStorage.setItem('dio.youth.scroll', String(Math.round(window.scrollY))); } catch (err) {}
      var head = document.querySelector('.dio-site-head');
      var off = (head ? head.offsetHeight : 0) + 16;
      var y = el.getBoundingClientRect().top + window.scrollY - off;
      window.scrollTo({ top: Math.max(0, y), behavior: 'smooth' });
      track('youth_anchor_click', { target: id, identity: identity });
      if (history.replaceState) history.replaceState(null, '', '#' + id);
    });
  });

  // 返回顶部 / 回到选择
  var toTop = document.getElementById('jump-top');
  if (toTop) {
    toTop.addEventListener('click', function (e) {
      e.preventDefault();
      var keep = '';
      try { keep = sessionStorage.getItem('dio.youth.scroll') || ''; } catch (err) {}
      window.scrollTo({ top: keep ? Number(keep) : 0, behavior: 'smooth' });
      track('youth_anchor_back', { to: keep ? 'origin' : 'top' });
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
    identity = v;
    body.setAttribute('data-identity', v);
    if (v === 'student') {
      switchLabel.textContent = '我是家长';
      switchBtn.setAttribute('aria-label', '切换到家长视角');
      chosenText.textContent = '已选：我是学生';
    } else {
      switchLabel.textContent = '我是学生';
      switchBtn.setAttribute('aria-label', '切换到学生视角');
      chosenText.textContent = '已选：我是家长';
    }
    storeId(v);
    if (via) track('identity_select', { identity: v, via: via });
    // 切换后把「已选身份」细带顶到视口顶部，正文紧接其后（不留中间空档）
    if (via !== 'memory') scrollToLine();
  }

  function resetIdentity(via) {
    body.setAttribute('data-identity', '');
    identity = '';
    try { localStorage.removeItem(STORE_ID); } catch (e) {}
    if (via) track('identity_select', { identity: 'none', via: via });
    scrollToLine();
  }

  document.querySelectorAll('[data-identity]').forEach(function (btn) {
    if (!btn.classList.contains('yid')) return;
    btn.addEventListener('click', function () { applyIdentity(btn.dataset.identity, 'card'); });
  });
  if (switchBtn) {
    switchBtn.addEventListener('click', function () {
      if (!identity) { track('identity_select', { identity: 'none', via: 'chip' }); return; }
      applyIdentity(identity === 'student' ? 'parent' : 'student', 'chip');
    });
  }
  if (chosenChange) {
    chosenChange.addEventListener('click', function () { resetIdentity('card'); });
  }

  // 深链 #student / #parent 优先于记忆
  var hash = (location.hash || '').replace('#', '');
  if (hash === 'student' || hash === 'parent') {
    applyIdentity(hash, 'anchor');
  } else {
    var stored = readStored();
    if (stored) applyIdentity(stored, null);
  }

  // 8 秒未选身份 → 犹豫信号
  var hesTimer = setTimeout(function () {
    if (!identity) track('identity_hesitate', { scroll_depth: Math.round(window.scrollY) });
  }, 8000);

  // 两张身份卡曝光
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
     2a. 建议与监护人一起看
     ========================================================= */
  var gdToggle = document.getElementById('gd-toggle');
  var gdBody = document.getElementById('gd-body');
  if (gdToggle && gdBody) {
    gdToggle.addEventListener('click', function () {
      var open = gdToggle.getAttribute('aria-expanded') === 'true';
      gdToggle.setAttribute('aria-expanded', String(!open));
      gdBody.hidden = open;
    });
  }

  /* =========================================================
     2b. 家长话术复制
     ========================================================= */
  document.querySelectorAll('[data-copy-script]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      var art = btn.closest('.yscript');
      var p = art && art.querySelector('[data-script-text]');
      if (!p) return;
      copyText(p.textContent.trim(), function (ok) {
        track('parent_talk_copy', { segment: Number(btn.dataset.copyScript), ok: ok });
        if (ok) {
          btn.classList.add('is-done');
          btn.querySelector('span').textContent = '已复制';
          setTimeout(function () {
            btn.classList.remove('is-done');
            btn.querySelector('span').textContent = '复制';
          }, 2000);
        } else {
          showToast('复制失败，请手动选中文字');
        }
      });
    });
  });

  /* =========================================================
     2c. 家庭观察记录表
     ========================================================= */
  var obList = document.getElementById('observe-list');
  var obOut = document.getElementById('observe-out');
  var obGen = document.getElementById('observe-gen');
  var obClear = document.getElementById('observe-clear');
  var startedAt = Date.now();

  function obChecked() {
    if (!obList) return [];
    return Array.prototype.slice.call(obList.querySelectorAll('input:checked')).map(function (i) {
      return i.parentNode.querySelector('span').textContent.trim();
    });
  }

  if (obGen) {
    obGen.addEventListener('click', function () {
      var items = obChecked();
      if (!items.length) {
        showToast('还没有勾选任何一条');
        if (obOut) obOut.hidden = true;
        return;
      }
      var d = new Date();
      var ds = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
      var text = '家庭观察记录（' + ds + '）\n' +
        '最近两周内实际观察到的行为：\n' +
        items.map(function (t, i) { return (i + 1) + '. ' + t; }).join('\n') +
        '\n\n以上来自日常观察，不是诊断，仅供参考。';
      if (obOut) { obOut.hidden = false; obOut.textContent = text; }
      copyText(text, function (ok) {
        track('observe_table_use', { checked: items.length, copied: ok });
        showToast(ok ? '已生成并复制' : '已生成，请手动复制');
      });
    });
  }
  if (obClear) {
    obClear.addEventListener('click', function () {
      if (obList) obList.querySelectorAll('input:checked').forEach(function (i) { i.checked = false; });
      if (obOut) { obOut.hidden = true; obOut.textContent = ''; }
    });
  }

  /* =========================================================
     2d. 就医判断清单
     ========================================================= */
  var clList = document.getElementById('cl-list');
  var clCount = document.getElementById('cl-count');
  var clResult = document.getElementById('cl-result');
  var clCrisis = document.getElementById('cl-crisis');
  var clThrottle = 0;

  function renderChecklist() {
    if (!clList) return;
    var checked = Array.prototype.slice.call(clList.querySelectorAll('input:checked'));
    var n = checked.length;
    if (clCount) clCount.textContent = String(n);
    if (!clResult) return;

    var coreDone = ['1', '2', '3'].every(function (k) {
      return clList.querySelector('input[data-cl="' + k + '"]').checked;
    });
    var crisis = checked.some(function (i) { return i.dataset.crisis === '1'; });

    clResult.classList.remove('is-observe', 'is-visit', 'is-urgent');
    var title, desc, band;

    if (n === 0) {
      title = '还没有勾选任何一条';
      desc = '勾选你观察到的情况，这里会给出参考档位。';
      band = 'none';
    } else if (crisis) {
      title = '建议尽快就诊';
      desc = '出现了需要立刻重视的情况。请由监护人陪同，尽快联系儿童精神科或心理门诊。';
      clResult.classList.add('is-urgent');
      band = 'urgent';
    } else if (coreDone && n >= 5) {
      title = '建议就诊';
      desc = '符合「建议就诊」的前置条件：多个场合、持续 6 个月以上、已经影响到功能。建议找儿童精神科或儿童心理门诊聊一次——是去把问题弄清楚，不是去确诊。';
      clResult.classList.add('is-visit');
      band = 'visit';
    } else if (n >= 1) {
      title = '建议观察';
      desc = coreDone
        ? '核心条件已经具备，但整体还不足以判断。先把观察到的情况记下来，过两个月再看有没有变化。'
        : '还缺「多个场合、持续 6 个月以上、影响功能」中的条件。先继续观察并记录，不必急着下结论。';
      clResult.classList.add('is-observe');
      band = 'observe';
    }

    clResult.querySelector('.ycl-result-t').textContent = title;
    // 第二段 p（描述）
    var ps = clResult.querySelectorAll('p');
    if (ps[1]) ps[1].textContent = desc;
    if (clCrisis) clCrisis.hidden = !crisis;

    var now = Date.now();
    if (n >= 3 && now - clThrottle > 3000) {
      clThrottle = now;
      track('parent_checklist_use', { checked: n, band: band });
    }
  }
  if (clList) {
    clList.addEventListener('change', renderChecklist);
    renderChecklist();
  }

  /* =========================================================
     2e. 给老师的一页纸
     ========================================================= */
  var sheet = document.querySelector('.ysheet');
  var sheetPrint = document.getElementById('sheet-print');
  var sheetCopy = document.getElementById('sheet-copy');
  if (sheetPrint) {
    sheetPrint.addEventListener('click', function () {
      track('teacher_sheet_print', { mode: 'print' });
      window.print();
    });
  }
  if (sheetCopy) {
    sheetCopy.addEventListener('click', function () {
      if (!sheet) return;
      var txt = sheet.innerText.replace(/\n{3,}/g, '\n\n').trim();
      copyText(txt, function (ok) {
        track('teacher_sheet_print', { mode: 'copy', ok: ok });
        showToast(ok ? '已复制，可粘贴给老师' : '复制失败，请手动选中');
      });
    });
  }

  /* =========================================================
     3. 测试
     ========================================================= */
  // 12 题：取自 adhdquiz.net 成人多动症自评量表（ASRS 风格），原文照搬，不自行改写
  // 维度：注意力不足 7（q1-4、q7、q8、q12）/ 多动冲动 5（q5、q6、q9、q10、q11）
  var QUESTIONS = [
    ['attention', '我发现很难完成一项任务或项目'],
    ['attention', '我发现很难组织自己或一项任务'],
    ['attention', '我发现很难记住约会'],
    ['attention', '如果一项任务或项目需要大量思考，我经常会延迟开始'],
    ['hyper', '我发现很难安静地坐着，经常坐立不安或动来动去'],
    ['hyper', '我会形容自己总是「忙个不停」，并且感觉不得不做事情，仿佛被马达驱动一般'],
    ['attention', '我发现在集体环境中很难保持专注'],
    ['attention', '我感到思绪杂乱，难以集中注意力一次只做一件事'],
    ['hyper', '我做决定很快，不经深思熟虑'],
    ['hyper', '我常常感到烦躁易怒'],
    ['hyper', '我情绪波动很大，有时感觉情绪高涨，有时又很低落'],
    ['attention', '在谈话中，我经常听不到别人对我说的话']
  ];
  // 选项沿用原站量表的五级（从不 / 极少 / 有时 / 经常 / 非常经常），权重 0–4
  var OPTIONS = ['从不', '极少', '有时', '经常', '非常经常'];

  var panel = document.getElementById('yquiz');
  var qBody = document.getElementById('yq-body');
  var qLive = document.getElementById('yq-live');
  var answers = [];      // 内存态
  var stage = 'age';     // age | quiz | result
  var qi = 0;
  var qStartAt = 0;
  var qItemAt = 0;
  var qLock = false;
  var qReturnFocus = null;
  var idleTimer = null;

  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function openPanel(renderFn) {
    if (!panel) return;
    qReturnFocus = document.activeElement;
    panel.hidden = false;
    body.classList.add('is-locked');
    renderFn();
    var f = panel.querySelector('button, a, input');
    if (f) f.focus();
  }

  function closePanel(silent) {
    if (!panel) return;
    panel.hidden = true;
    body.classList.remove('is-locked');
    clearTimeout(idleTimer);
    if (!silent) {
      // 明确「不保存」
      answers = [];
      stage = 'age';
      qi = 0;
    }
    if (qReturnFocus && qReturnFocus.focus) qReturnFocus.focus();
  }

  function renderAge() {
    stage = 'age';
    qBody.innerHTML =
      '<p class="yquiz-step">第 1 步 · 年龄确认</p>' +
      '<div class="yquiz-bar"><span style="width:0"></span></div>' +
      '<h2 class="yquiz-q" id="yq-title">在开始之前，先确认一下：你满 13 岁了吗？</h2>' +
      '<div class="yquiz-age">' +
        '<button class="yopt" type="button" data-age="ok" id="age-ok">已满 13 岁<span>开始 →</span></button>' +
        '<button class="yopt" type="button" data-age="no">还没满 13 岁</button>' +
      '</div>' +
      '<p class="yquiz-age-note">这份测试是给 13–17 岁同学自己做的。如果你还不到 13 岁，请和家长一起看本页的家长部分。</p>';
    var ok = document.getElementById('age-ok');
    if (ok) ok.focus();
  }

  function renderQuestion() {
    stage = 'quiz';
    var q = QUESTIONS[qi];
    var pct = Math.round((qi / QUESTIONS.length) * 100);
    var picked = answers[qi];
    qBody.innerHTML =
      '<p class="yquiz-step">第 2 步 · 问卷 &nbsp; <span class="num">' +
        String(qi + 1).padStart(2, '0') + ' / ' + QUESTIONS.length + '</span></p>' +
      '<div class="yquiz-bar"><span style="width:' + pct + '%"></span></div>' +
      '<h2 class="yquiz-q" id="yq-title">' + esc(q[1]) + '</h2>' +
      '<div class="yquiz-opts">' +
        OPTIONS.map(function (o, i) {
          return '<button class="yopt' + (picked === i ? ' is-picked' : '') + '" type="button" data-opt="' + i + '">' +
            esc(o) + '<kbd>' + (i + 1) + '</kbd></button>';
        }).join('') +
      '</div>' +
      '<div class="yquiz-foot">' +
        '<button class="yquiz-nav" type="button" data-nav="prev"' + (qi === 0 ? ' disabled' : '') + '>← 上一题</button>' +
        '<button class="yquiz-quit" type="button" data-nav="quit">先退出，不保存</button>' +
      '</div>';
    if (qLive) qLive.textContent = '第 ' + (qi + 1) + ' 题，共 ' + QUESTIONS.length + ' 题';
    // 焦点：已选则聚焦已选项，否则第一项
    var target = qBody.querySelector(picked != null ? '[data-opt="' + picked + '"]' : '[data-opt="0"]');
    if (target) target.focus();
    qItemAt = Date.now();

    clearTimeout(idleTimer);
    idleTimer = setTimeout(function () {
      if (stage === 'quiz') track('quiz_idle', { index: qi + 1 });
    }, 180000);
  }

  function answer(opt) {
    if (qLock || stage !== 'quiz') return;
    qLock = true;
    answers[qi] = opt;
    var btn = qBody.querySelector('[data-opt="' + opt + '"]');
    if (btn) btn.classList.add('is-picked');
    setTimeout(function () {
      qLock = false;
      if (qi < QUESTIONS.length - 1) {
        qi += 1;
        renderQuestion();
      } else {
        renderResult();
      }
    }, 200);
  }

  function band(total) {
    // 12 题 × 0–4 = 0–48；按原站量表口径折算档位（待临床顾问确认）
    if (total >= 32) return 'watch';
    if (total >= 18) return 'observe';
    return 'low';
  }

  var BAND = {
    watch: {
      t: '值得关注',
      d: '你在注意力上遇到的困难，比大多数同龄人多一些。这不等于你有 ADHD，也不等于你做不好任何事。'
    },
    observe: {
      t: '建议观察',
      d: '有一部分情况和你挺像。可以先把这些记下来，过一段时间再看有没有变化，不必现在下结论。'
    },
    low: {
      t: '暂不明显',
      d: '从这些题来看，你的困扰不算突出。如果这些事仍然让你难受，也一样可以找人聊聊。'
    }
  };

  function renderResult() {
    stage = 'result';
    clearTimeout(idleTimer);
    var total = answers.reduce(function (a, b) { return a + (b || 0); }, 0);
    var b = band(total);
    var meta = BAND[b];
    var mins = Math.max(1, Math.round((Date.now() - qStartAt) / 60000));
    var bucket = '<120';
    var secs = (Date.now() - qStartAt) / 1000;
    if (secs >= 600) bucket = '600+';
    else if (secs >= 300) bucket = '300-600';
    else if (secs >= 120) bucket = '120-300';

    // 命中的条目（权重 >= 2）
    var hits = [];
    answers.forEach(function (v, i) {
      if (v >= 2) hits.push(QUESTIONS[i][1].replace(/。$/, ''));
    });
    hits = hits.slice(0, 4);

    qBody.innerHTML =
      '<p class="yquiz-step">第 3 步 · 结果</p>' +
      '<h2 class="yquiz-q" id="yq-title">你做完了 ' + QUESTIONS.length + ' 题</h2>' +
      '<div class="yres-band ' + b + '">' +
        '<p class="yres-band-t"><i aria-hidden="true"></i>' + meta.t + '</p>' +
        '<p class="yres-band-d">' + meta.d + '</p>' +
      '</div>' +
      (hits.length
        ? '<p class="yres-h">你可能比较有感觉的几条</p><ul class="ychips">' +
          hits.map(function (h) { return '<li>' + esc(h) + '</li>'; }).join('') + '</ul>'
        : '') +
      '<p class="yres-h">今天可以先做三件小事</p>' +
      '<ul class="ychips">' +
        '<li>作业拆成 15 分钟一段，中间走两分钟</li>' +
        '<li>手机放在看不见的地方</li>' +
        '<li>把「我做不到」换成「我换一种做法」</li>' +
      '</ul>' +
      '<div class="yres-acts">' +
        '<button class="btn btn-secondary" type="button" id="res-copy">复制重点给家长看</button>' +
        '<button class="btn btn-secondary" type="button" id="res-who">想找人说说，可以找谁</button>' +
      '</div>' +
      '<div class="yres-copybox" id="res-copybox" hidden><textarea id="res-text" readonly></textarea></div>' +
      '<div class="yres-decl"><b>这不是诊断。</b>如果这些情况让你很困扰，值得找专业的人聊一次。' +
        '本页不会保存你的答案，关掉之后就没有记录了。</div>' +
      '<div class="yquiz-foot">' +
        '<button class="yquiz-nav" type="button" data-nav="retry">重新做一次</button>' +
        '<button class="yquiz-quit" type="button" data-nav="quit">关闭</button>' +
      '</div>';

    track('quiz_complete', { answered: answers.filter(function (v) { return v != null; }).length, duration_bucket: bucket });
    track('result_band_view', { band: b });

    var copyText_ = '我在 Dio 做了一次匿名的小测（题目来自这个网站的成人多动症自评量表），里面提到' +
      (hits.length ? '「' + hits.slice(0, 3).join('」「') + '」' : '一些注意力上的情况') +
      '这几条和我挺像。我不是想说自己有病，只是想跟你们说说这件事。可以一起看：adhdquiz.net/zh/youth';
    var ta = document.getElementById('res-text');
    if (ta) ta.value = copyText_;

    var rc = document.getElementById('res-copy');
    if (rc) rc.addEventListener('click', function () {
      copyText(copyText_, function (ok) {
        track('result_copy_parent', { ok: ok });
        var box = document.getElementById('res-copybox');
        if (box && !ok) { box.hidden = false; document.getElementById('res-text').select(); }
        showToast(ok ? '已复制，可以直接发给家长' : '请手动复制下面的文字');
      });
    });
    var rw = document.getElementById('res-who');
    if (rw) rw.addEventListener('click', function () {
      var box = document.getElementById('res-copybox');
      var ta = document.getElementById('res-text');
      if (box && ta) {
        box.hidden = false;
        ta.value = '可以找谁说说：\n' +
          '· 信任的大人（爸妈、姑姑舅舅、班主任）——当你不想一个人扛的时候\n' +
          '· 学校心理老师——不想让家里人马上知道的时候\n' +
          '· 家长——想让他们帮你去查一查的时候\n' +
          '· 专业医生或心理门诊——这些事持续很久、已经很影响学习和睡觉的时候';
        ta.select();
      }
    });

    var first = qBody.querySelector('.yres-acts .btn');
    if (first) first.focus();
  }

  /* 面板内事件委托 */
  if (panel) {
    panel.addEventListener('click', function (e) {
      if (e.target === panel) { closePanel(); return; }
      var close = e.target.closest('.yquiz-close');
      if (close) { closePanel(); return; }

      var age = e.target.closest('[data-age]');
      if (age) {
        if (age.dataset.age === 'ok') {
          qStartAt = Date.now();
          track('quiz_start', { source: 'student_cta' });
          qi = 0; answers = [];
          renderQuestion();
        } else {
          track('quiz_age_block', {});
          qBody.innerHTML =
            '<p class="yquiz-step">年龄确认</p>' +
            '<h2 class="yquiz-q" id="yq-title">这份测试先不做了</h2>' +
            '<div class="yquiz-blocked">你还没满 13 岁。这个页面是写给 13 岁以上同学和他们家长的，' +
            '你可以请家长陪你看「我是家长」那一部分——那里有怎么跟孩子聊的内容。</div>' +
            '<div class="yquiz-foot"><button class="yquiz-quit" type="button" data-nav="quit">关闭</button></div>';
        }
        return;
      }

      var opt = e.target.closest('[data-opt]');
      if (opt) { answer(Number(opt.dataset.opt)); return; }

      var nav = e.target.closest('[data-nav]');
      if (nav) {
        var k = nav.dataset.nav;
        if (k === 'prev' && qi > 0) { qi -= 1; renderQuestion(); }
        else if (k === 'quit') {
          if (stage === 'quiz') {
            track('quiz_abandon', { answered: answers.filter(function (v) { return v != null; }).length, last_index: qi + 1 });
          }
          closePanel();
        } else if (k === 'retry') {
          answers = []; qi = 0; qStartAt = Date.now();
          track('quiz_start', { source: 'result_retry' });
          renderQuestion();
        }
      }
    });

    document.addEventListener('keydown', function (e) {
      if (panel.hidden) return;
      if (e.key === 'Escape') { closePanel(); return; }
      if (stage !== 'quiz') return;
      if (e.key === 'ArrowLeft' && qi > 0) { qi -= 1; renderQuestion(); return; }
      var n = Number(e.key);
      if (n >= 1 && n <= 4) {
        e.preventDefault();
        answer(n - 1);
      }
    });
  }

  var openBtn = document.getElementById('open-quiz');
  if (openBtn) {
    openBtn.addEventListener('click', function () {
      track('student_cta_view', { pos: 'line1' });
      openPanel(renderAge);
    });
  }

  /* =========================================================
     4. 本机记录清除
     ========================================================= */
  var clearBtn = document.getElementById('clear-local');
  if (clearBtn) {
    clearBtn.addEventListener('click', function () {
      try {
        Object.keys(localStorage).forEach(function (k) {
          if (k.indexOf('dio.') === 0) localStorage.removeItem(k);
        });
      } catch (e) {}
      resetIdentity(null);
      showToast('已清除本机记录');
    });
  }

  /* =========================================================
     5. 页面级埋点
     ========================================================= */
  var params = new URLSearchParams(location.search);
  track('youth_page_view', {
    from: params.get('from') || 'direct',
    utm_source: params.get('utm_source') || '',
    ref: document.referrer ? 'external' : 'none'
  });

  // 滚动到某个区块的曝光（观察表 / 清单 / 一页纸）
  if ('IntersectionObserver' in window) {
    ['observe', 'checklist', 'teacher'].forEach(function (id) {
      var el = document.getElementById(id);
      if (!el) return;
      var io = new IntersectionObserver(function (es) {
        es.forEach(function (en) {
          if (en.isIntersecting) {
            track('youth_section_view', { section: id });
            io.disconnect();
          }
        });
      }, { threshold: 0.35 });
      io.observe(el);
    });
  }

  void startedAt;
})();
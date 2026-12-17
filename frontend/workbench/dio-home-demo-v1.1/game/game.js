/* =========================================================
   D.I.O · game/game.js
   一份逻辑，三套皮肤（skins.js）。不看分数、不评级。
   离线可玩；prefers-reduced-motion 下去动画仍可玩。
   存储只记偏好与统计（不含分数），统一前缀 dio.game.*。
   ========================================================= */
(function (w, d) {
  'use strict';

  var SKINS = w.DIO_GAME_SKINS || {};
  var GAMES = w.DIO_GAMES || {};
  var PARAMS = w.DIO_GAME_PARAMS || {};
  var DAY = 864e5;
  var P = 'dio.game.';

  function track(name, data) {
    // 不依赖宿主页是否定义 dioTrack：自己初始化 dataLayer，扁平 push（与 quiz.js 一致）
    try {
      var payload = Object.assign({ event: name }, data || {});
      (w.dataLayer = w.dataLayer || []).push(payload);
      if (typeof w.dioTrack === 'function') w.dioTrack(name, data);
    } catch (e) {}
  }
  function ls(k, v) {
    try {
      if (v === undefined) return localStorage.getItem(P + k);
      if (v === null) { localStorage.removeItem(P + k); return; }
      localStorage.setItem(P + k, typeof v === 'string' ? v : JSON.stringify(v));
    } catch (e) { return null; }
  }
  function readJSON(k) {
    var raw = ls(k);
    if (!raw) return null;
    try { return JSON.parse(raw); } catch (e) { return null; }
  }
  function $(s, root) { return (root || d).querySelector(s); }
  function $$(s, root) { return Array.prototype.slice.call((root || d).querySelectorAll(s)); }

  var skinKey = 'youth';
  var skin = SKINS.youth || {};
  var level = 2;
  var manual = null;
  var currentGame = '';
  var startAt = 0;
  var earlyFails = 0;
  var focusLapses = 0;   // focus-90: 目标出现却没点（走神）次数
  var lastFocusEl = null; // 打开面板前的焦点，关闭时归还
  var raf = null;
  var timer = null;
  var breathAnim = null;   // 呼吸圈的 Web Animations 句柄
  var stopTimer = null;    // 呼吸整局的结束定时器
  var epoch = 0;           // 代次令牌：切换/退出时 +1，使所有在途回调失效
  var pending = [];        // 托管的 setTimeout id
  var state = {};
  var stage = null;
  var honkCtx = null; // Web Audio 现场合成的结束提示音，不外链

  /* 当前游戏在难度档下的参数（找不到就退回 2 档，再退回空对象） */
  function params(id, lv) {
    var table = PARAMS[id] || {};
    return table[lv] || table[2] || table[1] || {};
  }
  /* 难度中文标签：跟随你=按自测/自适应实测值；轻一点/紧一点=手选 */
  function levelLabel() {
    if (manual && manual.mode === 'easy') return '轻一点 · 第 1 档';
    if (manual && manual.mode === 'hard') return '紧一点 · 第 3 档';
    return '跟随你 · 现在按第 ' + level + ' 档';
  }
  function syncDiffLabel() {
    $$('[data-diff-label]').forEach(function (s) { s.textContent = levelLabel(); });
  }

  /* 结束提示音：Web Audio 现场合成两声柔和正弦，必须手势后调用 */
  function playEndTone() {
    if (!skin.sfx) return;
    try {
      var AC = w.AudioContext || w.webkitAudioContext;
      if (!AC) return;
      if (!honkCtx) honkCtx = new AC();
      if (honkCtx.state === 'suspended') honkCtx.resume();
      [0, 0.14].forEach(function (offset, idx) {
        var o = honkCtx.createOscillator(), g = honkCtx.createGain();
        o.type = 'sine';
        o.frequency.value = idx ? 660 : 523.25;
        g.gain.setValueAtTime(0.0001, honkCtx.currentTime + offset);
        g.gain.exponentialRampToValueAtTime(0.12, honkCtx.currentTime + offset + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, honkCtx.currentTime + offset + 0.18);
        o.connect(g); g.connect(honkCtx.destination);
        o.start(honkCtx.currentTime + offset);
        o.stop(honkCtx.currentTime + offset + 0.2);
      });
    } catch (e) {}
  }

  /* ---------- 档位：自测结果优先，否则皮肤默认；自适应不告知 ---------- */
  function initLevel() {
    // 自测只在「接受自测档位」的专区（adult）生效：
    // quiz 是 18–59 岁成人量表，13–17 岁与 60+ 不能继承它的档位。
    var tier = null;
    if (skin.acceptsQuizTier) {
      try { tier = sessionStorage.getItem('dio.quiz.lastTier'); } catch (e) {}
      // 只认成人量表写下的档位：共用一台设备时，父母做过、孩子也做过，
      // 档位来源必须是 adult18to59 才生效（老版只写了 tier 没有来源，按旧数据兼容处理）。
      try {
        var meta = JSON.parse(sessionStorage.getItem('dio.quiz.tierMeta') || 'null');
        if (meta && meta.band && meta.band !== 'adult18to59') tier = null;
      } catch (e) {}
    }
    var fromQuiz = { '1': 1, '2': 2, '3': 3 }[tier];
    level = fromQuiz || skin.defaultLevel || 2;
    // 老年固定 1 档：不走手动档、不走自适应，也不读别的专区的历史
    if (skin.difficultyPicker === false) {
      manual = null;
      level = skin.defaultLevel || 1;
      syncDiffLabel();
      return;
    }
    manual = readJSON('manual');
    if (manual && manual.until && Date.now() > manual.until) {
      ls('manual', null);
      manual = null;
    }
    if (manual) {
      level = { 'easy': 1, 'auto': level, 'hard': 3 }[manual.mode] || level;
    } else {
      // 最近两次的失败率 → 悄悄调档（只在本专区自己的历史里算）
      var hist = readJSON('recent') || [];
      if (hist.length >= 2) {
        var last2 = hist.slice(-2);
        var fails = last2.filter(function (x) { return !x.pass; }).length;
        if (fails / 2 > 0.6) level = Math.max(1, level - 1);
        if (fails === 0) level = Math.min(3, level + 1);
      }
    }
    syncDiffLabel();
  }

  function setManual(mode) {
    // 老年等不提供难度选择的专区：调用直接忽略（防 DOM 被程序触发）
    if (skin.difficultyPicker === false) return;
    if (mode === 'auto') { ls('manual', null); manual = null; initLevel(); }
    else {
      manual = { mode: mode, until: Date.now() + 3 * DAY };
      ls('manual', manual);
      level = { easy: 1, hard: 3 }[mode] || level;
    }
    syncDiffButtons();
    syncDiffLabel();
    track('game_level_change', { zone: skinKey, mode: mode, level: level });
  }

  function syncDiffButtons() {
    var mode = manual ? manual.mode : 'auto';
    $$('.pdiff-body button').forEach(function (b) {
      b.setAttribute('aria-pressed', String(b.getAttribute('data-diff') === mode));
    });
  }

  /* 填「今天已做 N 次 · 上次 X」——老年 scoring=none 只显示次数，不显示成绩时长 */
  function syncCounters() {
    var today = String(new Date().toISOString()).slice(0, 10);
    var played = readJSON('played') || { date: today, ids: [] };
    var count = (played.date === today) ? played.ids.length : 0;
    var keepScore = skin.scoring !== 'none';
    var zones = $$('.pgrid[data-skin]');
    zones.forEach(function (grid) {
      var key = grid.getAttribute('data-skin');
      var sk = SKINS[key] || {};
      var section = grid.closest('#practice') || d;
      var cEl = section.querySelector('[data-count]');
      var lEl = section.querySelector('[data-last]');
      if (cEl) cEl.textContent = String(count);
      if (lEl) {
        if (sk.scoring === 'none') { lEl.textContent = '按你自己的节奏'; }
        else {
          var anyLast = 0;
          (sk.games || []).forEach(function (gid) {
            var s = readJSON('stats.' + key + '.' + gid);
            if (s && s.lastAt > anyLast) anyLast = s.lastAt;
          });
          lEl.textContent = anyLast ? new Date(anyLast).toLocaleDateString('zh-CN') : '—';
        }
      }
    });
  }

  /* ---------- 渲染三区卡片 ---------- */
  function renderCards() {
    $$('.pgrid[data-skin]').forEach(function (grid) {
      var key = grid.getAttribute('data-skin');
      var sk = SKINS[key] || {};
      // 大字模式：用户可在老年页切换（存 dio.game.big）
      if (ls('big') === '1') grid.setAttribute('data-big', '1');
      // 该专区不提供难度选择：整块移除，而不是只 hidden（hidden 挡不住程序触发）
      if (sk.difficultyPicker === false) {
        var wrap = grid.parentNode.querySelector('.pc-diff-wrap');
        if (wrap && wrap.parentNode) wrap.parentNode.removeChild(wrap);
      }
      var list = (sk.games || []).map(function (id) {
        var g = GAMES[id];
        if (g) g.id = id;   // 定义表用 key 索引，渲染时把 id 写回对象
        return g;
      }).filter(Boolean);
      grid.innerHTML = list.map(function (g, i) {
        return '<article class="pcard" data-game="' + g.id + '" data-skin="' + key + '">' +
          '<div class="pcard-preview" aria-hidden="true">' + previewSVG(g.preview, key) + '</div>' +
          '<h3 class="pcard-t">' + g.title + '</h3>' +
          '<p class="pcard-d">' + g.desc + '</p>' +
          '<p class="pcard-meta">' + g.meta + '</p>' +
          '<button class="btn btn-accent" type="button" data-start>开始这一局</button>' +
        '</article>';
      }).join('');
      // 字号 / 触控下限（用内联变量，不动 tokens.css）
      grid.style.setProperty('--fs-body', sk.fontSize + 'px');
    });
    // 埋点：进入
    var firstGrid = $('.pgrid[data-skin]');
    if (firstGrid) track('game_view', { zone: firstGrid.getAttribute('data-skin'), game: 'all', level: level });
  }

  function previewSVG(kind, key) {
    var c = 'var(--zone-deep)', bg = 'var(--zone-tint)';
    var inner = {
      focus: '<circle cx="80" cy="45" r="14" fill="' + c + '"/><rect x="40" y="31" width="18" height="18" rx="4" fill="' + bg + '" stroke="' + c + '"/><path d="M118 31l14 14-14 14-14-14z" fill="' + bg + '" stroke="' + c + '"/>',
      memory: '<rect x="30" y="22" width="36" height="36" rx="8" fill="' + bg + '" stroke="' + c + '"/><circle cx="106" cy="40" r="15" fill="' + c + '"/>',
      gonogo: '<circle cx="60" cy="45" r="14" fill="' + c + '"/><rect x="100" y="31" width="28" height="28" rx="4" fill="none" stroke="' + c + '" stroke-width="3"/>',
      time: '<circle cx="80" cy="45" r="26" fill="none" stroke="' + c + '" stroke-width="6"/><path d="M80 45V27M80 45l12 8" stroke="' + c + '" stroke-width="4" stroke-linecap="round"/>',
      steps: '<rect x="26" y="25" width="108" height="12" rx="6" fill="' + c + '"/><rect x="26" y="43" width="80" height="12" rx="6" fill="' + bg + '" stroke="' + c + '"/><rect x="26" y="61" width="52" height="12" rx="6" fill="' + bg + '" stroke="' + c + '"/>',
      breath: '<circle cx="80" cy="45" r="30" fill="' + bg + '" stroke="' + c + '" stroke-width="3"/><circle cx="80" cy="45" r="16" fill="' + c + '" opacity=".55"/>',
      pair: '<rect x="28" y="20" width="32" height="32" rx="6" fill="' + c + '"/><rect x="68" y="20" width="32" height="32" rx="6" fill="' + bg + '" stroke="' + c + '"/><rect x="108" y="20" width="32" height="32" rx="6" fill="' + bg + '" stroke="' + c + '"/>',
      schulte: '<rect x="24" y="16" width="30" height="30" rx="4" fill="' + bg + '" stroke="' + c + '"/><rect x="60" y="16" width="30" height="30" rx="4" fill="' + c + '"/><rect x="96" y="16" width="30" height="30" rx="4" fill="' + bg + '" stroke="' + c + '"/><rect x="24" y="52" width="30" height="30" rx="4" fill="' + c + '"/><rect x="60" y="52" width="30" height="30" rx="4" fill="' + bg + '" stroke="' + c + '"/><rect x="96" y="52" width="30" height="30" rx="4" fill="' + bg + '" stroke="' + c + '"/>',
      stroop: '<text x="80" y="58" font-size="46" font-weight="700" text-anchor="middle" fill="#ef4444">红</text><circle cx="40" cy="45" r="9" fill="#2563eb"/><circle cx="120" cy="45" r="9" fill="#16a34a"/>'
    }[kind] || '';
    return '<svg viewBox="0 0 160 90" width="100%" height="100%" role="img" aria-label="游戏预览">' + inner + '</svg>';
  }

  /* ---------- 面板 ---------- */
  function ensureStage() {
    if (stage) return stage;
    stage = d.createElement('div');
    stage.className = 'pstage';
    stage.setAttribute('role', 'dialog');
    stage.setAttribute('aria-modal', 'true');
    stage.setAttribute('tabindex', '-1');
    stage.innerHTML = '<div class="pstage-inner">' +
      '<p class="sr-only" id="pstage-live" aria-live="polite"></p>' +
      '<div class="pstage-head"><span class="pstage-label" aria-live="polite"></span>' +
      '<button class="pstage-close" type="button">退出这一局</button></div>' +
      '<nav class="pstage-nav" aria-label="切换到别的练习"></nav>' +
      '<div class="pstage-body"></div>' +
      '<p class="pnote"></p></div>';
    d.body.appendChild(stage);
    $('.pstage-close', stage).addEventListener('click', function () { close(true); });
    return stage;
  }

  function open(gameId, key) {
    var g = GAMES[gameId];
    if (!g) return;
    clearTimers();   // 切换/重开：让上一局所有在途回调失效，杜绝画面串台
    skinKey = key;
    skin = SKINS[key] || {};
    initLevel();
    currentGame = gameId;
    startAt = Date.now();
    earlyFails = 0;
    state = { pass: false };

    stage = ensureStage();
    lastFocusEl = d.activeElement;
    stage.setAttribute('data-skin', key);
    $('.pstage-label', stage).textContent = g.title + ' · 不看分数';
    // 面板内导航：本区所有练习一键切换，按 meta 里的时长快速跳到"别的长度"
    var navEl = $('.pstage-nav', stage);
    if (navEl) {
      navEl.innerHTML = '<span class="pstage-nav-t">换一个练习</span>' + (skin.games || []).map(function (gid) {
        var gg = GAMES[gid]; if (!gg) return '';
        var cur = gid === gameId;
        return '<button type="button" class="pstage-nav-b' + (cur ? ' is-cur' : '') + '" data-goto="' + gid + '"' +
          (cur ? ' aria-current="true"' : '') + '>' + gg.title + '</button>';
      }).join('');
      $$('.pstage-nav-b', navEl).forEach(function (b) {
        b.addEventListener('click', function () {
          var to = b.getAttribute('data-goto');
          if (to === currentGame) return;
          track('game_abandon', { zone: skinKey, game: currentGame, progress: Math.min(99, Math.round((Date.now() - startAt) / 1000)), reason: 'switch' });
          open(to, skinKey);
        });
      });
    }
    $('.pnote', stage).textContent = skin.duo ? '可以一个人慢慢玩，也可以叫家里人一起轮流点；不记分、不留存。' : '不记分、不留存。做完关掉就行。';
    $('.pstage-close', stage).style.minHeight = (skin.minTap || 44) + 'px';
    stage.hidden = false;
    try { d.body.classList.add('game-open'); } catch (e) {}
    try { stage.focus(); } catch (e) {}
    var liveEl = $('#pstage-live', stage);
    if (liveEl) liveEl.textContent = '游戏开始：' + g.title;

    track('game_start', { zone: key, game: gameId, level: level });
    (g.pair ? startPair : g.split ? startSplit : g.breath ? startBreath :
      g.schulte ? startSchulte : g.stroop ? startStroop :
      g.freeStop ? startFree : g.memory ? startMemory : g.noGoTask ? startGoNoGo : startFocus)(g);
  }

  function close(abandon) {
    try { d.body.classList.remove('game-open'); } catch (e) {}
    clearTimers();
    if (stage) {
      stage.hidden = true;
      var lv = $('#pstage-live', stage);
      if (lv) lv.textContent = '';
    }
    if (lastFocusEl && typeof lastFocusEl.focus === 'function') {
      try { lastFocusEl.focus(); } catch (e) {}
      lastFocusEl = null;
    }
    if (abandon && startAt) {
      track('game_abandon', {
        zone: skinKey, game: currentGame,
        progress: Math.min(99, Math.round((Date.now() - startAt) / 1000))
      });
    }
    // 次日回访
    var last = ls('lastDay');
    var today = String(new Date().toISOString()).slice(0, 10);
    if (last && last !== today) track('game_next_day_return', { zone: skinKey });
    ls('lastDay', today);
    startAt = 0;
  }

  /* 托管延时：记录代次与 timer id。切局/退出时 clearTimers 会让所有在途回调作废，
     这样 Go/No-Go 的 tick 链绝不会在舒尔特方格开起来后再写回旧画面。 */
  function later(fn, ms) {
    var e = epoch;
    var id = setTimeout(function () {
      var idx = pending.indexOf(id); if (idx >= 0) pending.splice(idx, 1);
      if (e !== epoch) return;   // 已经退出或切换到别的局：丢弃
      fn();
    }, ms);
    pending.push(id);
    return id;
  }
  function clearTimers() {
    epoch += 1;                         // 代次 +1，在途 later 回调全部失效
    pending.forEach(function (id) { clearTimeout(id); });
    pending = [];
    if (raf) { cancelAnimationFrame(raf); raf = null; }
    if (timer) { clearInterval(timer); timer = null; }
    if (breathAnim) { try { breathAnim.cancel(); } catch (e) {} breathAnim = null; }
    if (stopTimer) { clearTimeout(stopTimer); stopTimer = null; }
  }

  function finish(pass) {
    clearTimers();
    state.pass = !!pass;
    var sec = Math.round((Date.now() - startAt) / 1000);
    var keepScore = skin.scoring !== 'none'; // 老年 scoring=none：连本地都不记
    var best = null, deltaLine = '';
    if (keepScore) {
      // 双键：游戏 × 专区。存但不显绝对分数，只给相对话术。
      var k = 'stats.' + skinKey + '.' + currentGame;
      var s = readJSON(k) || { plays: 0, fails: 0, lastAt: 0, bestSec: 0 };
      // stroop 这类"答对越多越好"的游戏，成绩方向相反，不进 bestSec（见 skins.js scoreDir）
      var higher = GAMES[currentGame] && GAMES[currentGame].scoreDir === 'higher';
      best = s.bestSec || 0;
      if (!higher && pass && (!best || sec < best)) { s.bestSec = sec; }
      s.plays += 1;
      if (!pass) s.fails += 1;
      s.lastAt = Date.now();
      ls(k, s);
      if (best && pass && sec < best) {
        deltaLine = '比上次快了 ' + (best - sec) + ' 秒。';
      } else if (best && pass) {
        deltaLine = '和上次差不多，差 ' + (sec - best) + ' 秒。';
      } else if (!best && pass) {
        deltaLine = '第一次完成，记住了这个成绩。';
      }
      var hist = readJSON('recent') || [];
      hist.push({ pass: !!pass, at: Date.now() });
      ls('recent', hist.slice(-6));
      // 今日已玩（按游戏去重）
      var today = String(new Date().toISOString()).slice(0, 10);
      var played = readJSON('played') || { date: today, ids: [] };
      if (played.date !== today) played = { date: today, ids: [] };
      if (played.ids.indexOf(currentGame) < 0) played.ids.push(currentGame);
      ls('played', played);
      syncCounters();
    }
    if (earlyFails >= 2) track('game_fail_first_30s', { zone: skinKey, game: currentGame, level: level });
    track('game_complete', { zone: skinKey, game: currentGame, level: level, duration: sec });

    playEndTone();
    var copy = skin.copy || {};
    // P2-2：每个游戏都有专属结束话，不再只有两个游戏说人话
    var END_LINE = {
      'focus-90': '盯住一个符号 90 秒，本身就是练习。',
      'memory-3min': '记住符号靠办法，不靠记性；回想你刚才用了什么办法。',
      'gonogo': '忍住的那些，比点下去的更难。',
      'time-sense-90': '估时间不准很正常，多估几次就有感觉了。',
      'step-split': '把大任务拆小，是随时能用的办法。',
      'breath-1min': '慢下来这一分钟，算你今天的。',
      'memory-pair': '翻牌找配对，看的是顺序，不是记性好坏。',
      'schulte': '一格一格找，注意力就是这么练出来的。',
      'stroop': '读字和说颜色打架时，慢一点反而准。'
    };
    var endLine = END_LINE[currentGame] || (pass ? '这一局完成了。' : '这一局到这儿。');
    if (currentGame === 'focus-90') {
      var lp = focusLapses || 0;
      endLine = pass
        ? '这一局完成了。' + (lp ? '有 ' + lp + ' 次目标出现没点到——那正是要练的地方。' : '这次目标都点到了。')
        : '这一局到这儿。' + (lp ? '走神 ' + lp + ' 次也正常，慢一点再来。' : '错过的也别追。');
      track('game_focus_lapsed', { zone: skinKey, game: currentGame, lapses: lp });
    }
    $('.pstage-body', stage).innerHTML =
      '<p class="pstage-end">' + endLine + '</p>' +
      (deltaLine ? '<p class="pstage-end p-delta">' + deltaLine + '</p>' : '') +
      '<p class="pstage-end" style="font-size:var(--fs-body);color:var(--text-secondary)">' + (copy.end || '今天到这儿，喝口水') + '</p>' +
      '<div class="pstage-actions">' +
        '<button class="btn btn-accent" type="button" data-again>再玩一局</button>' +
        '<button class="btn btn-secondary" type="button" data-done>回到页面</button>' +
      '</div>';
    $('.pstage-body [data-again]', stage).addEventListener('click', function () { open(currentGame, skinKey); });
    $('.pstage-body [data-done]', stage).addEventListener('click', function () { close(false); });
  }

  function bumpFail() {
    if (Date.now() - startAt <= 30000) earlyFails += 1;
  }

  /* ---------- 各游戏的最简可玩实现 ---------- */
  function symSet(g) { return [g.target].concat(g.distractors || []); }

  /* ---------- 专注练习：一次只出一个符号，是目标才点，不是就等它自己走 ----------
     设计要点（针对"和 Go/No-Go 没区别"的反馈）：
     - 第 1 个差异：Go/No-Go 的点/忍各占一半、且节奏快；这里目标率恒定 50%，
       但间隔更长，焦点是"持续盯住、别走神"，不是"手速"。
     - 第 2 个差异：这里错误惩罚轻、不逼速度；Go/No-Go 要求手一直压着不动。
     - 第 3 个差异：Go/No-Go 有明确的"忍住"指令与占比提示；这里目标符号恒定不变，
       靠的是持续注意（sustained attention），不是抑制。
     - 达到目标点击次数即结束，不必干等满 90 秒。 */
  function startFocus(g) {
    var p = params(g.id, level);
    var size = p.symSize || 80;
    var pace = p.pace || 1200;
    var rate = typeof p.targetRate === 'number' ? p.targetRate : .5;
    var goalHits = p.goalHits || 12;   // 点够这么多次就结束，不必干等 90 秒
    var hits = 0, shown = 0, miss = 0, lapses = 0, live = 0;
    focusLapses = 0;
    var pool = symSet(g);

    function hud() {
      var el = $('#pf-hud', stage);
      if (el) {
        el.innerHTML = '已点对 <b>' + hits + '</b> / ' + goalHits +
          (miss ? ' · 看错 <b>' + miss + '</b>' : '') +
          (lapses ? ' · 走神 <b>' + lapses + '</b>' : '');
        var lv = $('#pstage-live', stage);
        if (lv) lv.textContent = '已点对 ' + hits + '，走神 ' + lapses;
      }
    }

    function tick() {
      var isTarget = Math.random() < rate;
      var sym = isTarget ? g.target : pool[1 + Math.floor(Math.random() * (pool.length - 1))];
      shown += 1;
      $('.pstage-body', stage).innerHTML =
        '<p class="ysec-kicker">只有出现 <b style="font-size:1.25em">' + g.target + '</b> 才点它；别的符号等它自己走。</p>' +
        '<p class="pf-hud" id="pf-hud"></p>' +
        '<div class="pstream pf-one"><button class="psym" type="button" data-sym="' + sym + '"' +
          ' style="width:' + size + 'px;height:' + size + 'px;font-size:' + Math.round(size * .52) + 'px;' +
          'min-height:' + Math.max(skin.minTap || 44, size) + 'px">' + sym + '</button></div>';
      hud();
      var btn = $('.psym', stage);
      var settled = false;
      btn.addEventListener('click', function () {
        if (settled) return;
        settled = true;
        if (btn.getAttribute('data-sym') === g.target) {
          hits += 1; btn.classList.add('correct'); hud();
          if (hits >= goalHits) { focusLapses = lapses; later(function () { finish(true); }, 260); return; }
        } else {
          miss += 1; btn.classList.add('wrong'); hud();
          if (miss > 0) bumpFail();
        }
        later(tick, 260);
      });
      live = later(function () {
        if (settled) return;
        settled = true;
        // 目标出现却没点 = 走神；这不是"错误"，只记在埋点里，不打断节奏
        if (btn.getAttribute('data-sym') === g.target) { lapses += 1; focusLapses = lapses; hud(); }
        tick();
      }, pace);
    }

    timer = setInterval(function () {
      if (Date.now() - startAt >= g.duration * 1000) { focusLapses = lapses; finish(hits > 0); }
    }, 500);
    tick();
  }

  function startMemory(g) {
    var p = params(g.id, level);
    var shown = g.target;
    $('.pstage-body', stage).innerHTML =
      '<p class="ysec-kicker">记住这个符号</p>' +
      '<div class="pdial" style="width:150px;height:150px"><span class="pdial-val" style="font-size:56px">' + shown + '</span></div>';
    later(function () {
      var pool = symSet(g);
      var n = p.pool || 4;
      var cells = [g.target];
      for (var i = 1; cells.length < n; i++) cells.push(pool[i % pool.length]);
      cells.sort(function () { return Math.random() - .5; });
      $('.pstage-body', stage).innerHTML = '<p class="ysec-kicker">刚才那个符号是哪一个？</p><div class="pstream">' +
        cells.map(function (s) { return '<button class="psym" type="button" data-sym="' + s + '" style="min-height:' + (skin.minTap || 44) + 'px">' + s + '</button>'; }).join('') + '</div>';
      $$('.psym', stage).forEach(function (b) {
        b.addEventListener('click', function () {
          var ok = b.getAttribute('data-sym') === shown;
          b.classList.add(ok ? 'correct' : 'wrong');
          if (!ok) bumpFail();
          later(function () { ok ? finish(true) : startMemory(g); }, ok ? 300 : 600);
        });
      });
    }, p.showMs || 1400);
    timer = setInterval(function () { if (Date.now() - startAt >= g.duration * 1000) finish(false); }, 500);
  }

  /* ---------- Go / No-Go：手要一直压着不动，方块绝不能点 ----------
     与专注练习的差别写在卡片上（skins.js 的 desc / meta），实现上也不共用：
     - 这里每屏给固定的反应窗（interval），窗内不点 = 漏掉一个圆点；
     - 方块出现时点了 = 抑制失败，比漏掉更能暴露问题；
     - 间隔更短、方块占比更高，逼手压住。 */
  function startGoNoGo(g) {
    var p = params(g.id, level);
    var hits = 0, misses = 0, falseAlarms = 0, trials = 0;
    function hud() {
      var el = $('#gg-hud', stage);
      if (el) el.innerHTML = '忍住 <b>' + (falseAlarms === 0 ? '✓' : '×' + falseAlarms) +
        '</b> · 点对 <b>' + hits + '</b>' + (misses ? ' · 漏掉 <b>' + misses + '</b>' : '');
    }
    function tick() {
      var isNoGo = Math.random() < (p.noGoRate || .38);
      var s = isNoGo ? g.noGo : g.target;
      trials += 1;
      $('.pstage-body', stage).innerHTML =
        '<p class="ysec-kicker">' + (isNoGo
          ? '这是方块 → <b>手别动</b>'
          : '这是圆点 → <b>快点</b>') + '</p>' +
        '<p class="pf-hud" id="gg-hud"></p>' +
        '<div class="pstream pf-one"><button class="psym" type="button" data-sym="' + s + '"' +
          ' style="min-height:' + (skin.minTap || 44) + 'px">' + s + '</button></div>';
      hud();
      var btn = $('.psym', stage);
      var settled = false;
      var gap = p.interval || 1400;
      btn.addEventListener('click', function () {
        if (settled) return;
        settled = true;
        if (isNoGo) { falseAlarms += 1; bumpFail(); btn.classList.add('wrong'); }
        else { hits += 1; btn.classList.add('correct'); }
        hud();
        later(tick, 320);
      });
      later(function () {
        if (settled) return;
        settled = true;
        if (!isNoGo) { misses += 1; btn.classList.add('missed'); hud(); }
        tick();
      }, gap);
    }
    timer = setInterval(function () {
      if (Date.now() - startAt >= g.duration * 1000) finish(falseAlarms < 3);
    }, 500);
    tick();
  }

  /* ---------- 时间感知：屏幕上不许有任何计时、进度、动画 ----------
     原实现给了倒计时数字 + 一圈进度环，等于把答案写在卷子上：用户照着数字点就行，
     测的是"读数字"不是"时间感"。改成：
     - 15 秒一局（不是 90 秒）：短到能在一次呼吸里数完，长到不容易靠心跳估准；
     - 全屏只有一个点，无数字、无环、无进度、无动画；
     - 结果只给三句人话，不给误差秒数以外的评价；
     - 同一次里连做 3 下，取后两次平均，避免第一次当练习。 */
  function startFree(g) {
    var p = params(g.id, level);
    var target = p.target || 15;
    var rounds = 3, done = 0, errs = [];
    function round() {
      var t0 = Date.now();
      $('.pstage-body', stage).innerHTML =
        '<p class="ysec-kicker">屏幕上什么都不显示。觉得 ' + target + ' 秒到了，就点下面。</p>' +
        '<div class="pf-dot" aria-hidden="true"></div>' +
        '<div class="pstage-actions"><button class="btn btn-accent" type="button" id="pd-stop"' +
          ' style="min-height:' + Math.max(skin.minTap || 44, 48) + 'px">到了</button></div>' +
        '<p class="pnote" id="pf-round">第 ' + (done + 1) + ' / ' + rounds + ' 次</p>';
      $('#pd-stop', stage).addEventListener('click', function () {
        var sec = (Date.now() - t0) / 1000;
        errs.push(sec - target);
        done += 1;
        if (done < rounds) { later(round, 500); return; }
        var tail = errs.slice(1);
        var avg = tail.reduce(function (a, b) { return a + b; }, 0) / tail.length;
        var abs = Math.abs(avg);
        var verdict = abs <= 2 ? '你估得很准：误差不到 2 秒。'
          : avg > 0 ? '你估长了约 ' + Math.abs(Math.round(avg)) + ' 秒——注意力一散，时间就变得很长。'
            : '你估短了约 ' + Math.abs(Math.round(avg)) + ' 秒——事情一急，时间就溜得快。';
        $('.pstage-body', stage).innerHTML =
          '<p class="pstage-end">' + verdict + '</p>' +
          '<p class="pstage-end" style="font-size:var(--fs-body);color:var(--text-secondary)">' +
            '三次分别在 ' + errs.map(function (e) { return (e >= 0 ? '+' : '') + e.toFixed(1) + 's'; }).join(' / ') + '</p>' +
          '<div class="pstage-actions">' +
            '<button class="btn btn-accent" type="button" data-again>再来一次</button>' +
            '<button class="btn btn-secondary" type="button" data-done>回到页面</button>' +
          '</div>';
        $('.pstage-body [data-again]', stage).addEventListener('click', function () { open(currentGame, skinKey); });
        $('.pstage-body [data-done]', stage).addEventListener('click', function () { close(false); });
        track('game_complete', { zone: skinKey, game: currentGame, level: level, duration: target * rounds });
      });
    }
    round();
  }

  function startSplit(g) {
    var p = params(g.id, level);
    var steps = p.steps || 3;
    var inputs = '';
    for (var i = 0; i < steps; i++) {
      inputs += '<input class="psplit-input" id="ps-' + i + '" placeholder="第 ' + (i + 1) + ' 步' + (i === 0 ? '（最小、马上能做）' : '') + '" />';
    }
    $('.pstage-body', stage).innerHTML =
      '<p class="ysec-kicker">想一件一直没动手的事，然后拆成 ' + steps + ' 小步。</p>' +
      inputs +
      '<div class="pstage-actions"><button class="btn btn-accent" type="button" id="ps-done" style="min-height:' + (skin.minTap || 44) + 'px">拆好了</button></div>';
    $('#ps-done', stage).addEventListener('click', function () {
      var filled = 0;
      for (var j = 0; j < steps; j++) if ((($(('#ps-' + j), stage) || {}).value || '').trim()) filled++;
      finish(filled >= Math.min(2, steps));
    });
  }

  /* ---------- 呼吸：圆圈要连续地胀、连续地缩，不能一段一段跳 ----------
     原实现只在"阶段切换"时给 .pdial 加/去一个 class，配合 220ms 的 CSS transition，
     于是每一段都是"瞬间变一下、然后静止等好几秒"，看着很突兀，也不像呼吸。
     现在改成：整个一轮用 Web Animations 连续驱动 scale，吸气段 0.72→1、屏息段停在 1、
     呼气段 1→0.72、歇段停在 0.72，缓动在呼吸段用 ease-in-out，像真的呼吸。 */
  function startBreath(g) {
    var p = params(g.id, level);
    var beats = p.beats || [4, 2, 6, 0];      // 吸/停/呼/歇 各占几秒
    var beatMs = p.beatMs || 1000;
    var names = ['吸气', '停一下', '呼气', '歇一下'];
    var cycleBeats = beats.reduce(function (a, b) { return a + b; }, 0) || 12;
    var cycleMs = cycleBeats * beatMs;
    var minCycles = 3;
    var totalMs = Math.max(g.duration * 1000, minCycles * cycleMs);
    var rounds = Math.ceil(totalMs / cycleMs);
    var SMALL = 0.72, BIG = 1;

    $('.pstage-body', stage).innerHTML =
      '<div class="pdial pf-breather" id="pd-breath"><span class="pdial-val" id="pd-word">准备</span></div>' +
      '<p class="ysec-kicker">跟着圆圈一起：' +
        (beats[0] ? '吸 ' + beats[0] + ' 秒' : '') +
        (beats[1] ? ' → 停 ' + beats[1] + ' 秒' : '') +
        (beats[2] ? ' → 呼 ' + beats[2] + ' 秒' : '') + '</p>' +
      '<p class="pnote" id="pd-breath-count">一共 ' + rounds + ' 轮，第 1 轮</p>';

    var dial = $('#pd-breath', stage);
    var wordEl = $('#pd-word', stage);
    var countEl = $('#pd-breath-count', stage);

    // 一轮的总关键帧：scale 连续变化，停顿时用同值两帧
    var t = 0, frames = [];
    function push(scale, atMs) { frames.push({ transform: 'scale(' + scale + ')', offset: Math.min(1, atMs / cycleMs) }); }
    push(SMALL, 0);
    t += beats[0] * beatMs; push(BIG, t);            // 吸：小 → 大
    t += beats[1] * beatMs; push(BIG, t);            // 停：停在大
    t += beats[2] * beatMs; push(SMALL, t);          // 呼：大 → 小
    t += beats[3] * beatMs; push(SMALL, t);          // 歇：停在小
    if (t < cycleMs) push(SMALL, cycleMs);

    // 尊重"减少动效"：不停掉呼吸球（那是玩法本体），改成降低帧率感——用 linear 缓动 + 更长的过渡
    var reduced = false;
    try { reduced = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); } catch (e) {}
    var anim = null;
    if (dial && dial.animate && !reduced) {
      anim = dial.animate(frames, {
        duration: cycleMs,
        iterations: rounds,
        easing: 'ease-in-out',
        fill: 'forwards'
      });
    } else if (dial) {
      // 老浏览器 / 减少动效：退回到"每段一次平滑过渡"，仍是连续的，不再 220ms 跳一下
      var totalCycle = (beats[0] + beats[1] + beats[2] + beats[3]) * beatMs;
      dial.style.transition = 'transform ' + Math.round(totalCycle / 2) + 'ms ease-in-out';
      dial.style.transform = 'scale(' + SMALL + ')';
      if (!reduced) {
        var flip = false;
        timer = setInterval(function () {
          flip = !flip;
          dial.style.transform = 'scale(' + (flip ? SMALL : BIG) + ')';
        }, Math.round(totalCycle / 2));
      }
    }

    // 文字按真实时间走，与动画共用同一个起点
    var elapsed = 0, phase = -1;
    function say(text) { if (wordEl) wordEl.textContent = text; }
    say(names[0]);
    timer = setInterval(function () {
      elapsed += 100;
      if (elapsed > totalMs + 200) { finish(true); return; }
      var inCycle = elapsed % cycleMs;
      var acc = 0, idx = 0;
      for (var k = 0; k < beats.length; k++) {
        acc += beats[k] * beatMs;
        if (inCycle < acc) { idx = k; break; }
      }
      var guard = 0;
      while (beats[idx] === 0 && guard++ < beats.length) { idx = (idx + 1) % beats.length; }
      if (idx !== phase) { phase = idx; say(names[idx]); }
      var r = Math.min(rounds, Math.floor(elapsed / cycleMs) + 1);
      if (countEl) countEl.textContent = '一共 ' + rounds + ' 轮，第 ' + r + ' 轮';
    }, 100);

    // 计时器归零时动画也要停，避免"文字结束了圈还在动"
    breathAnim = anim;
    stopTimer = later(function () { finish(true); }, totalMs);
  }

  function startPair(g) {
    var p = params(g.id, level);
    var nPairs = p.pairs || 4;
    var syms = ['★', '●', '▲', '■', '◆'].slice(0, nPairs);
    var deck = syms.concat(syms).sort(function () { return Math.random() - .5; });
    var first = null, matched = 0, turn = 0;
    var duo = !!skin.duo;
    if (duo) track('game_duo_start', { zone: skinKey, game: g.id });
    $('.pstage-body', stage).innerHTML =
      '<p class="ysec-kicker">翻开两张，找一样的一对。' + (duo ? '两人轮流，轮到谁翻由下面提示。' : '') + '</p>' +
      (duo ? '<div class="pair-score"><span>你：<b id="pair-score-0">0</b> 对</span><span>家里人：<b id="pair-score-1">0</b> 对</span><p class="pair-turn" id="pair-turn">轮到你</p></div>' : '') +
      '<div class="pair-grid">' +
      deck.map(function (s, i) { return '<button class="pair-cell" type="button" data-i="' + i + '" data-s="' + s + '" style="min-height:' + (skin.minTap || 44) + 'px">?</button>'; }).join('') + '</div>';
    var cells = $$('.pair-cell', stage);
    // 老年专属：翻开之前先亮出全部图案 2 秒（5180 FAQ 对老人的承诺）
    if (skinKey === 'senior') {
      cells.forEach(function (c) { c.textContent = c.getAttribute('data-s'); c.classList.add('peek'); });
      later(function () { cells.forEach(function (c) { if (!c.classList.contains('matched')) c.textContent = '?'; c.classList.remove('peek'); }); }, 2000);
    }
    function nextTurn() {
      if (!duo) return;
      turn = (turn + 1) % 2;
      var el = $('#pair-turn', stage);
      if (el) el.textContent = turn ? '轮到家里人' : '轮到你';
    }
    cells.forEach(function (cell) {
      cell.addEventListener('click', function () {
        if (cell.classList.contains('matched') || cell.textContent !== '?' || cell.classList.contains('peek')) return;
        cell.textContent = cell.getAttribute('data-s');
        if (!first) { first = cell; return; }
        if (first.getAttribute('data-s') === cell.getAttribute('data-s')) {
          first.classList.add('matched'); cell.classList.add('matched');
          first = null; matched += 1;
          if (duo) { var sc = $('#pair-score-' + turn, stage); if (sc) sc.textContent = String(Number(sc.textContent) + 1); }
          if (matched === syms.length) finish(true);
        } else {
          var a = first, b = cell; first = null;
          bumpFail();
          later(function () { a.textContent = '?'; b.textContent = '?'; nextTurn(); }, 700);
        }
      });
    });
    timer = setInterval(function () { if (Date.now() - startAt >= g.duration * 1000) finish(false); }, 500);
  }

  /* ---------- 舒尔特方格（对齐 5180 的 schulte：按 1..N 顺序点完，成绩按秒） ---------- */
  function startSchulte(g) {
    var p = params(g.id, level);
    var n = p.grid || 4;
    var total = n * n;
    // 生成 1..total 的乱序
    var nums = [];
    for (var i = 1; i <= total; i++) nums.push(i);
    nums.sort(function () { return Math.random() - .5; });
    var next = 1, t0 = 0, errors = 0;
    function paint() {
      var html = '<p class="ysec-kicker">按顺序点数字，从 1 开始。</p>' +
        '<div class="schulte-stats"><span>下一个 <b id="sc-next">' + next + '</b></span>' +
        '<span>用时 <b id="sc-time">0.0</b> 秒</span>' +
        '<span>失误 <b id="sc-err">' + errors + '</b></span></div>' +
        '<div class="schulte-grid" style="grid-template-columns:repeat(' + n + ',minmax(0,1fr))">' +
        nums.map(function (v) {
          return '<button class="schulte-cell" type="button" data-v="' + v + '" style="min-height:' + Math.max(skin.minTap || 44, 40) + 'px">' + v + '</button>';
        }).join('') + '</div>';
      $('.pstage-body', stage).innerHTML = html;
      $$('.schulte-cell', stage).forEach(function (b) {
        b.addEventListener('click', function () {
          if (b.dataset.done === '1') return;
          var v = Number(b.getAttribute('data-v'));
          if (!t0) startAt = t0 = Date.now();
          if (v === next) {
            b.classList.add('correct');
            b.dataset.done = '1';
            next += 1;
            var ne = $('#sc-next', stage); if (ne) ne.textContent = String(next);
            if (next > total) { finish(true); return; }
          } else {
            b.classList.add('wrong');
            later(function () { b.classList.remove('wrong'); }, 320);
            errors += 1;
            bumpFail();
            var ee = $('#sc-err', stage); if (ee) ee.textContent = String(errors);
          }
        });
      });
    }
    paint();
    // 计时器：每 100ms 刷一次「用时」，不评价，只让人看得见自己在动
    timer = setInterval(function () {
      if (!t0) return;
      var te = $('#sc-time', stage);
      if (te) te.textContent = ((Date.now() - t0) / 1000).toFixed(1);
    }, 100);
  }

  /* ---------- 颜色干扰（对齐 5180 的 stroop：字义 vs 字色，成绩按答对题数） ---------- */
  var STROOP_COLORS = [
    { name: '红', hex: '#ef4444' },
    { name: '绿', hex: '#16a34a' },
    { name: '蓝', hex: '#2563eb' },
    { name: '黄', hex: '#eab308' }
  ];
  function startStroop(g) {
    var p = params(g.id, level);
    var palette = STROOP_COLORS.slice(0, p.colors || 4);
    var left = p.sec || 60;
    var ok = 0, bad = 0, item = null;
    var body = $('.pstage-body', stage);
    body.innerHTML =
      '<div class="schulte-stats"><span>剩余 <b id="st-left">' + left + '</b> 秒</span>' +
      '<span>答对 <b id="st-ok">0</b></span><span>答错 <b id="st-bad">0</b></span></div>' +
      '<div class="stroop-word" id="st-word" aria-live="off">准备</div>' +
      '<p class="ysec-kicker">点「字的颜色」，不是字写的是什么。</p>' +
      '<div class="stroop-picks" style="grid-template-columns:repeat(' + palette.length + ',minmax(0,1fr))">' +
      palette.map(function (c) {
        return '<button class="stroop-pick" type="button" data-c="' + c.name + '" style="min-height:' + Math.max(skin.minTap || 44, 52) + 'px">' +
          '<span class="dot" style="background:' + c.hex + '"></span>' + c.name + '色</button>';
      }).join('') + '</div>';
    var wordEl = $('#st-word', stage);
    function nextItem() {
      var word = palette[Math.floor(Math.random() * palette.length)];
      var ink = word;
      if (Math.random() < 0.7) {
        var others = palette.filter(function (c) { return c !== word; });
        ink = others[Math.floor(Math.random() * others.length)];
      }
      item = { word: word.name, ink: ink };
      wordEl.textContent = word.name;
      wordEl.style.color = ink.hex;
    }
    nextItem();
    $$('.stroop-pick', stage).forEach(function (b) {
      b.addEventListener('click', function () {
        if (left <= 0) return;
        var good = b.getAttribute('data-c') === item.ink.name;
        b.classList.add(good ? 'correct' : 'wrong');
        later(function () { b.classList.remove('correct', 'wrong'); }, 180);
        if (good) { ok += 1; } else { bad += 1; bumpFail(); }
        var e1 = $('#st-ok', stage); if (e1) e1.textContent = String(ok);
        var e2 = $('#st-bad', stage); if (e2) e2.textContent = String(bad);
        nextItem();
      });
    });
    timer = setInterval(function () {
      left -= 1;
      var le = $('#st-left', stage); if (le) le.textContent = String(Math.max(0, left));
      if (left <= 0) finish(ok > bad);
    }, 1000);
  }

  /* ---------- 绑定 ---------- */
  function bind() {
    d.addEventListener('click', function (e) {
      var startBtn = e.target.closest('[data-start]');
      if (startBtn) {
        var card = startBtn.closest('.pcard');
        if (!card) return;
        open(card.getAttribute('data-game'), card.getAttribute('data-skin'));
        return;
      }
      var diff = e.target.closest('.pdiff-body button');
      if (diff) { setManual(diff.getAttribute('data-diff')); return; }
      var big = e.target.closest('[data-big-toggle]');
      if (big) {
        var on = ls('big') === '1' ? '0' : '1';
        ls('big', on);
        $$('.pgrid[data-skin]').forEach(function (g) {
          if (on === '1') g.setAttribute('data-big', '1'); else g.removeAttribute('data-big');
        });
        big.setAttribute('aria-pressed', on === '1' ? 'true' : 'false');
      }
    });
    d.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && stage && !stage.hidden) close(true);
    });
    // 清除本机记录时一起清游戏数据（专区页的 #clear-local 也会分派一次）
    d.addEventListener('dio:clear-local', function () {
      ['level', 'manual', 'recent', 'lastDay', 'played'].concat(
        ['youth', 'adult', 'senior'].reduce(function (a, z) {
          return a.concat((SKINS[z] || {}).games || []).map(function (g) { return 'stats.' + z + '.' + g; });
        }, [])
      ).forEach(function (k) { ls(k, null); });
    });
  }

  function boot() {
    if (!document.querySelector('.pgrid[data-skin]')) return;
    initLevel();
    renderCards();
    syncDiffButtons();
    syncDiffLabel();
    syncCounters();
    bind();
  }
  if (d.readyState === 'loading') d.addEventListener('DOMContentLoaded', boot);
  else boot();
})(window, document);

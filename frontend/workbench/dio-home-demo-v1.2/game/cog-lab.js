/* D.I.O Lab v1.3 — Cogmed × Lumosity 动态数据库驱动认知训练引擎 */
(function () {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const INSP_LABEL = { cogmed: 'Cogmed 范式', lumosity: 'Lumosity 范式', custom: '自定义导入', dio_core: 'D.I.O 核心' };
  const DOMAIN_LABEL = {
    working_memory: '工作记忆',
    attention: '选择性注意',
    flexibility: '认知灵活度',
    processing_speed: '加工速度',
    inhibition: '冲动抑制',
    emotion: '情绪节律',
  };

  let allGames = [];
  let srcFilter = 'all';
  let activeCode = new URLSearchParams(location.search).get('game') || '';
  let activeAge = new URLSearchParams(location.search).get('age') || 'adult';
  let cleanupFn = null;

  if ($('age-select')) $('age-select').value = ['young', 'youth', 'adult', 'senior'].includes(activeAge) ? activeAge : 'adult';

  function esc(s) {
    return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  function clearRunner() {
    if (typeof cleanupFn === 'function') {
      try { cleanupFn(); } catch {}
      cleanupFn = null;
    }
  }

  function cfgFor(game) {
    const map = game.ageConfig || {};
    return map[activeAge] || map.adult || Object.values(map)[0] || {};
  }

  async function submitGameMetrics(game, metrics) {
    if (!window.DIO_COLLECTION) return { saved: false, note: '未加载采集模块，仅本地展示成绩。' };
    try {
      const saved = await window.DIO_COLLECTION.submit('game', {
        age: activeAge,
        game: game.code,
        completed: true,
        metricsVersion: 2,
        metrics,
        submissionId: crypto.randomUUID(),
      });
      return {
        saved,
        note: saved ? '✅ 成绩已匿名写入后端数据库，可在 /collect 科研大盘查看！' : '本次成绩仅在本地显示（未开启匿名保存同意）。',
      };
    } catch (err) {
      return { saved: false, note: '⚠️ 上报后端失败：' + (err?.message || err) };
    }
  }

  async function showSummary(arena, game, cards, rawMetrics) {
    clearRunner();
    arena.innerHTML = `
      <h3 style="margin:0">🎉 本轮训练完成！</h3>
      <div class="result-grid">
        ${cards.map(([k, v]) => `<div class="metric-box"><small>${esc(k)}</small><strong>${esc(v)}</strong></div>`).join('')}
      </div>
      <div class="status-note" id="submit-note">正在计算并同步成绩…</div>
      <div class="btn-row">
        <button type="button" class="big-btn primary" id="replay-btn">再来一轮</button>
      </div>
    `;
    $('replay-btn').addEventListener('click', () => startGame(game));
    const res = await submitGameMetrics(game, rawMetrics);
    const noteEl = $('submit-note');
    if (noteEl) noteEl.textContent = res.note;
  }

  /* ==================== 1. Cogmed 空间矩阵回溯 (grid_span) ==================== */
  function runGridSpan(arena, game, cfg) {
    const gridSize = Number(cfg.gridSize || 4);
    const totalTrials = Number(cfg.trials || 8);
    const flashMs = Number(cfg.flashMs || 600);
    const reverse = Boolean(cfg.reverse);
    const maxCap = Number(cfg.maxSpanCap || gridSize * gridSize - 1);
    let span = Number(cfg.startSpan || 3);
    let trial = 0, correctTrials = 0, maxSpan = 0, streakOk = 0, streakBad = 0;
    let seq = [], userIdx = 0, phase = 'show', tStart = 0, rtList = [], timers = [];

    cleanupFn = () => timers.forEach(clearTimeout);

    function nextTrial() {
      if (trial >= totalTrials) {
        const avgMs = rtList.length ? Math.round(rtList.reduce((a, b) => a + b, 0) / rtList.length) : 0;
        showSummary(arena, game, [
          ['最高空间广度', maxSpan + ' 格'],
          ['正确率', Math.round((correctTrials / totalTrials) * 100) + '%'],
          ['完成轮次', `${correctTrials}/${totalTrials}`],
          ['均响应耗时', avgMs + ' ms'],
        ], { maxSpan, correctTrials, trialsCompleted: totalTrials, avgResponseMs: avgMs });
        return;
      }
      trial++;
      const pool = Array.from({ length: gridSize * gridSize }, (_, i) => i);
      seq = [];
      for (let i = 0; i < span; i++) {
        const pick = Math.floor(Math.random() * pool.length);
        seq.push(pool.splice(pick, 1)[0]);
      }
      userIdx = 0;
      phase = 'show';
      renderBoard(`第 ${trial}/${totalTrials} 轮 · 记忆 ${span} 格（${reverse ? '请倒序点击！' : '请正序点击'}）`);
      const cells = arena.querySelectorAll('.grid-cell');
      seq.forEach((cellIdx, i) => {
        timers.push(setTimeout(() => cells[cellIdx]?.classList.add('lit'), 350 + i * (flashMs + 180)));
        timers.push(setTimeout(() => cells[cellIdx]?.classList.remove('lit'), 350 + i * (flashMs + 180) + flashMs));
      });
      timers.push(setTimeout(() => {
        phase = 'input';
        tStart = performance.now();
        const st = arena.querySelector('#g-status');
        if (st) st.textContent = reverse ? `请按「相反顺序」点出刚才亮起的 ${span} 个格子！` : `请按刚才的顺序点出 ${span} 个格子！`;
      }, 450 + seq.length * (flashMs + 180)));
    }

    function renderBoard(msg) {
      arena.innerHTML = `
        <div class="hud"><span>轮次 <strong>${trial}/${totalTrials}</strong></span><span>当前广度 <strong>${span} 格</strong></span><span>最高 <strong>${maxSpan}</strong></span><span>方向 <strong>${reverse ? '倒序' : '正序'}</strong></span></div>
        <div id="g-status" style="font-weight:600;font-size:14px">${esc(msg)}</div>
        <div class="grid-board" style="grid-template-columns:repeat(${gridSize},1fr)">
          ${Array.from({ length: gridSize * gridSize }, (_, i) => `<button type="button" class="grid-cell" data-i="${i}" aria-label="格子 ${i + 1}"></button>`).join('')}
        </div>
      `;
      const expected = reverse ? [...seq].reverse() : seq;
      arena.querySelectorAll('.grid-cell').forEach((btn) => {
        btn.addEventListener('click', () => {
          if (phase !== 'input') return;
          const idx = Number(btn.dataset.i);
          if (idx === expected[userIdx]) {
            btn.classList.add('ok');
            userIdx++;
            if (userIdx >= expected.length) {
              phase = 'wait';
              rtList.push(Math.round(performance.now() - tStart));
              correctTrials++;
              maxSpan = Math.max(maxSpan, span);
              streakOk++; streakBad = 0;
              if (streakOk >= 2 && span < maxCap) { span++; streakOk = 0; }
              timers.push(setTimeout(nextTrial, 650));
            }
          } else {
            btn.classList.add('bad');
            phase = 'wait';
            streakBad++; streakOk = 0;
            if (streakBad >= 2 && span > 2) { span--; streakBad = 0; }
            timers.push(setTimeout(nextTrial, 750));
          }
        });
      });
    }
    nextTrial();
  }

  /* ==================== 2. Cogmed 逆序数字序列 (digit_span) ==================== */
  function runDigitSpan(arena, game, cfg) {
    const totalTrials = Number(cfg.trials || 8);
    const stepMs = Number(cfg.stepMs || 750);
    const reverse = Boolean(cfg.reverse !== false);
    const maxCap = Number(cfg.maxSpanCap || 9);
    let span = Number(cfg.startSpan || 3);
    let trial = 0, correctTrials = 0, maxSpan = 0, streakOk = 0, streakBad = 0;
    let seq = [], typed = '', phase = 'show', tStart = 0, rtList = [], timers = [];

    function onKey(e) {
      if (phase !== 'input') return;
      if (/^[0-9]$/.test(e.key)) pushDigit(e.key);
      else if (e.key === 'Backspace') { typed = typed.slice(0, -1); updateTyped(); }
      else if (e.key === 'Enter' && typed.length === seq.length) checkAnswer();
    }
    window.addEventListener('keydown', onKey);
    cleanupFn = () => { timers.forEach(clearTimeout); window.removeEventListener('keydown', onKey); };

    function updateTyped() {
      const el = arena.querySelector('#digit-box');
      if (el) el.textContent = typed || '…';
    }
    function pushDigit(d) {
      if (phase !== 'input' || typed.length >= seq.length) return;
      typed += d;
      updateTyped();
      if (typed.length === seq.length) checkAnswer();
    }
    function checkAnswer() {
      phase = 'wait';
      const target = (reverse ? [...seq].reverse() : seq).join('');
      const ok = typed === target;
      const st = arena.querySelector('#d-status');
      if (ok) {
        rtList.push(Math.round(performance.now() - tStart));
        correctTrials++;
        maxSpan = Math.max(maxSpan, span);
        streakOk++; streakBad = 0;
        if (streakOk >= 2 && span < maxCap) { span++; streakOk = 0; }
        if (st) st.textContent = '✅ 回答正确！';
      } else {
        streakBad++; streakOk = 0;
        if (streakBad >= 2 && span > 2) { span--; streakBad = 0; }
        if (st) st.textContent = `❌ 正确答案：${target}`;
      }
      timers.push(setTimeout(nextTrial, 850));
    }

    function nextTrial() {
      if (trial >= totalTrials) {
        const avgMs = rtList.length ? Math.round(rtList.reduce((a, b) => a + b, 0) / rtList.length) : 0;
        showSummary(arena, game, [
          ['最高数字广度', maxSpan + ' 位'],
          ['正确率', Math.round((correctTrials / totalTrials) * 100) + '%'],
          ['方向', reverse ? '倒序' : '正序'],
          ['均作答耗时', avgMs + ' ms'],
        ], { maxSpan, correctTrials, trialsCompleted: totalTrials, avgResponseMs: avgMs });
        return;
      }
      trial++;
      seq = Array.from({ length: span }, () => String(Math.floor(Math.random() * 9) + 1));
      typed = '';
      phase = 'show';
      arena.innerHTML = `
        <div class="hud"><span>轮次 <strong>${trial}/${totalTrials}</strong></span><span>当前长度 <strong>${span} 位</strong></span><span>最高 <strong>${maxSpan}</strong></span><span>要求 <strong>${reverse ? '倒序输入' : '正序输入'}</strong></span></div>
        <div id="d-status" style="font-weight:600;font-size:14px">请记住依次闪现的数字…</div>
        <div class="digit-display" id="digit-box">准备</div>
        <div class="keypad">
          ${[1,2,3,4,5,6,7,8,9].map((n) => `<button type="button" data-d="${n}">${n}</button>`).join('')}
          <button type="button" data-act="back">⌫</button>
          <button type="button" data-d="0">0</button>
          <button type="button" data-act="clear">清空</button>
        </div>
      `;
      arena.querySelectorAll('[data-d]').forEach((b) => b.addEventListener('click', () => pushDigit(b.dataset.d)));
      arena.querySelector('[data-act="back"]').addEventListener('click', () => { if (phase === 'input') { typed = typed.slice(0, -1); updateTyped(); } });
      arena.querySelector('[data-act="clear"]').addEventListener('click', () => { if (phase === 'input') { typed = ''; updateTyped(); } });

      const box = arena.querySelector('#digit-box');
      seq.forEach((d, i) => {
        timers.push(setTimeout(() => { if (box) box.textContent = d; }, 350 + i * (stepMs + 160)));
        timers.push(setTimeout(() => { if (box) box.textContent = '·'; }, 350 + i * (stepMs + 160) + stepMs));
      });
      timers.push(setTimeout(() => {
        phase = 'input';
        tStart = performance.now();
        if (box) box.textContent = '…';
        const st = arena.querySelector('#d-status');
        if (st) st.textContent = reverse ? `请「倒序」输入刚才的 ${span} 位数字！` : `请「正序」输入刚才的 ${span} 位数字！`;
      }, 450 + seq.length * (stepMs + 160)));
    }
    nextTrial();
  }

  /* ==================== 3. Lumosity 候鸟定向追踪 (flanker) ==================== */
  function runFlanker(arena, game, cfg) {
    const totalTrials = Number(cfg.trials || 24);
    const incongRatio = Number(cfg.incongruentRatio || 0.5);
    const timeoutMs = Number(cfg.timeoutMs || 2200);
    let trial = 0, correct = 0, incorrect = 0;
    let congRts = [], incongRts = [], curDir = 'left', curIncong = false, tStart = 0, timer = null, locked = false;

    function onKey(e) {
      if (e.key === 'ArrowLeft') answer('left');
      else if (e.key === 'ArrowRight') answer('right');
    }
    window.addEventListener('keydown', onKey);
    cleanupFn = () => { clearTimeout(timer); window.removeEventListener('keydown', onKey); };

    function answer(choice) {
      if (locked) return;
      locked = true;
      clearTimeout(timer);
      const rt = Math.round(performance.now() - tStart);
      if (choice === curDir) {
        correct++;
        (curIncong ? incongRts : congRts).push(rt);
      } else {
        incorrect++;
      }
      timer = setTimeout(nextTrial, 240);
    }

    function nextTrial() {
      if (trial >= totalTrials) {
        const avg = (arr) => arr.length ? Math.round(arr.reduce((a, b) => a + b, 0) / arr.length) : null;
        const cRt = avg(congRts), iRt = avg(incongRts);
        const eff = cRt != null && iRt != null ? iRt - cRt : null;
        showSummary(arena, game, [
          ['正确率', Math.round((correct / Math.max(1, correct + incorrect)) * 100) + '%'],
          ['答对 / 答错', `${correct} / ${incorrect}`],
          ['一致均反应', cRt != null ? cRt + ' ms' : '—'],
          ['冲突干扰代价', eff != null ? (eff >= 0 ? '+' : '') + eff + ' ms' : '—'],
        ], { correct, incorrect, congruentRtMs: cRt, incongruentRtMs: iRt });
        return;
      }
      trial++;
      locked = false;
      curDir = Math.random() < 0.5 ? 'left' : 'right';
      curIncong = Math.random() < incongRatio;
      const centerGlyph = curDir === 'left' ? '←' : '→';
      const flankGlyph = curIncong ? (curDir === 'left' ? '→' : '←') : centerGlyph;
      arena.innerHTML = `
        <div class="hud"><span>进度 <strong>${trial}/${totalTrials}</strong></span><span>答对 <strong>${correct}</strong></span><span>失误 <strong>${incorrect}</strong></span></div>
        <div style="font-size:13.5px;color:var(--muted)">忽略四周干扰，仅判断<strong>正中间</strong>箭头方向（可用键盘 ← / →）</div>
        <div class="flanker-row">${flankGlyph} ${flankGlyph} <span class="center-arrow">${centerGlyph}</span> ${flankGlyph} ${flankGlyph}</div>
        <div class="btn-row">
          <button type="button" class="big-btn" id="fl-left">← 向左</button>
          <button type="button" class="big-btn" id="fl-right">向右 →</button>
        </div>
      `;
      $('fl-left').addEventListener('click', () => answer('left'));
      $('fl-right').addEventListener('click', () => answer('right'));
      tStart = performance.now();
      timer = setTimeout(() => { incorrect++; nextTrial(); }, timeoutMs);
    }
    nextTrial();
  }

  /* ==================== 4. Lumosity 极速符号匹配 (speed_match) ==================== */
  function runSpeedMatch(arena, game, cfg) {
    const nBack = Number(cfg.nBack || 1);
    const limitSec = Number(cfg.limitSeconds || 45);
    const symPool = ['●', '▲', '■', '◆', '★', '✚'].slice(0, Number(cfg.symbolCount || 5));
    let timeLeft = limitSec, history = [], hits = 0, correctRejections = 0, falseAlarms = 0, misses = 0, rts = [], tStart = 0;
    let tick = null, finished = false;

    function pushSymbol() {
      const wantMatch = history.length >= nBack && Math.random() < 0.45;
      const sym = wantMatch ? history[history.length - nBack] : symPool[Math.floor(Math.random() * symPool.length)];
      history.push(sym);
      tStart = performance.now();
      renderCard();
    }

    function judge(saySame) {
      if (finished || history.length <= nBack) return;
      const actualSame = history[history.length - 1] === history[history.length - 1 - nBack];
      rts.push(Math.round(performance.now() - tStart));
      if (saySame && actualSame) hits++;
      else if (!saySame && !actualSame) correctRejections++;
      else if (saySame && !actualSame) falseAlarms++;
      else misses++;
      pushSymbol();
    }

    function onKey(e) {
      if (e.key === 'ArrowLeft') judge(false);
      else if (e.key === 'ArrowRight') judge(true);
    }
    window.addEventListener('keydown', onKey);
    cleanupFn = () => { clearInterval(tick); window.removeEventListener('keydown', onKey); };

    function renderCard() {
      const sym = history[history.length - 1];
      const priming = history.length <= nBack;
      const correct = hits + correctRejections;
      const incorrect = falseAlarms + misses;
      arena.innerHTML = `
        <div class="hud"><span>剩余 <strong id="sm-time">${timeLeft}s</strong></span><span>规则 <strong>${nBack}-Back</strong></span><span>答对 <strong>${correct}</strong></span><span>失误 <strong>${incorrect}</strong></span></div>
        <div style="font-size:13.5px;color:var(--muted)">${priming ? `记住这张起始卡片（${history.length}/${nBack}），点击下方继续…` : `当前符号与「前 ${nBack} 张」是否相同？（← 不同 / → 相同）`}</div>
        <div class="match-card">${sym}</div>
        <div class="btn-row">
          ${priming ? `<button type="button" class="big-btn primary" id="sm-next">记住下一张 →</button>` : `<button type="button" class="big-btn" id="sm-no">← 不同</button><button type="button" class="big-btn primary" id="sm-yes">相同 →</button>`}
        </div>
      `;
      if (priming) $('sm-next').addEventListener('click', pushSymbol);
      else {
        $('sm-no').addEventListener('click', () => judge(false));
        $('sm-yes').addEventListener('click', () => judge(true));
      }
    }

    tick = setInterval(() => {
      timeLeft--;
      const el = $('sm-time');
      if (el) el.textContent = timeLeft + 's';
      if (timeLeft <= 0) {
        finished = true;
        clearInterval(tick);
        const correct = hits + correctRejections;
        const incorrect = falseAlarms + misses;
        const avgRt = rts.length ? Math.round(rts.reduce((a, b) => a + b, 0) / rts.length) : null;
        const score = Math.max(0, correct * 100 - incorrect * 35);
        showSummary(arena, game, [
          ['总得分', score + ' 分'],
          ['正确率', Math.round((correct / Math.max(1, correct + incorrect)) * 100) + '%'],
          ['答对 / 失误', `${correct} / ${incorrect}`],
          ['均反应时', avgRt != null ? avgRt + ' ms' : '—'],
        ], { hits, correctRejections, falseAlarms, misses, correct, incorrect, avgReactionMs: avgRt, score });
      }
    }, 1000);

    pushSymbol();
  }

  /* ==================== 5. Lumosity 双轨规则切换 (rule_switch) ==================== */
  function runRuleSwitch(arena, game, cfg) {
    const totalTrials = Number(cfg.trials || 24);
    const switchProb = Number(cfg.switchProbability || 0.45);
    let trial = 0, correct = 0, incorrect = 0, prevRule = null, curRule = 'dir', curDir = 'left', curColor = 'teal';
    let repRts = [], swRts = [], tStart = 0, locked = false;

    function onKey(e) {
      if (e.key === 'ArrowLeft') answer('left');
      else if (e.key === 'ArrowRight') answer('right');
    }
    window.addEventListener('keydown', onKey);
    cleanupFn = () => window.removeEventListener('keydown', onKey);

    function answer(side) {
      if (locked) return;
      locked = true;
      const rt = Math.round(performance.now() - tStart);
      const expected = curRule === 'dir' ? curDir : (curColor === 'teal' ? 'left' : 'right');
      const isSwitch = prevRule !== null && prevRule !== curRule;
      if (side === expected) {
        correct++;
        if (prevRule !== null) (isSwitch ? swRts : repRts).push(rt);
      } else {
        incorrect++;
      }
      prevRule = curRule;
      setTimeout(nextTrial, 220);
    }

    function nextTrial() {
      if (trial >= totalTrials) {
        const avg = (arr) => arr.length ? Math.round(arr.reduce((a, b) => a + b, 0) / arr.length) : null;
        const rRt = avg(repRts), sRt = avg(swRts);
        const cost = rRt != null && sRt != null ? sRt - rRt : null;
        showSummary(arena, game, [
          ['正确率', Math.round((correct / Math.max(1, correct + incorrect)) * 100) + '%'],
          ['答对 / 失误', `${correct} / ${incorrect}`],
          ['重复轮均反应', rRt != null ? rRt + ' ms' : '—'],
          ['规则切换代价', cost != null ? (cost >= 0 ? '+' : '') + cost + ' ms' : '—'],
        ], { correct, incorrect, repeatRtMs: rRt, switchRtMs: sRt });
        return;
      }
      trial++;
      locked = false;
      curRule = prevRule === null ? 'dir' : (Math.random() < switchProb ? (prevRule === 'dir' ? 'col' : 'dir') : prevRule);
      curDir = Math.random() < 0.5 ? 'left' : 'right';
      curColor = Math.random() < 0.5 ? 'teal' : 'coral';
      const bg = curColor === 'teal' ? '#0f766e' : '#ea580c';
      arena.innerHTML = `
        <div class="hud"><span>进度 <strong>${trial}/${totalTrials}</strong></span><span>答对 <strong>${correct}</strong></span><span>失误 <strong>${incorrect}</strong></span></div>
        <span class="rule-cue ${curRule}">${curRule === 'dir' ? '当前规则：看【箭头方向】（← 左 / → 右）' : '当前规则：看【卡片颜色】（青色=左 / 珊瑚色=右）'}</span>
        <div class="match-card" style="background:${bg};color:#fff;border-color:${bg}">${curDir === 'left' ? '←' : '→'}</div>
        <div class="btn-row">
          <button type="button" class="big-btn" id="rs-left">← 选左（青色 / 左箭头）</button>
          <button type="button" class="big-btn" id="rs-right">选右（珊瑚色 / 右箭头） →</button>
        </div>
      `;
      $('rs-left').addEventListener('click', () => answer('left'));
      $('rs-right').addEventListener('click', () => answer('right'));
      tStart = performance.now();
    }
    nextTrial();
  }

  /* ==================== 渲染与启动 ==================== */
  function startGame(game) {
    clearRunner();
    const arena = $('play-arena');
    if (!arena) return;
    const cfg = cfgFor(game);
    if (game.engineType === 'grid_span') return runGridSpan(arena, game, cfg);
    if (game.engineType === 'digit_span') return runDigitSpan(arena, game, cfg);
    if (game.engineType === 'flanker') return runFlanker(arena, game, cfg);
    if (game.engineType === 'speed_match') return runSpeedMatch(arena, game, cfg);
    if (game.engineType === 'rule_switch') return runRuleSwitch(arena, game, cfg);
    if (game.engineType === 'legacy_builtin') {
      location.href = `focus.html?age=${encodeURIComponent(activeAge)}#${encodeURIComponent(game.code)}`;
      return;
    }
    // custom_metrics simulator fallback for user-imported bespoke games
    arena.innerHTML = `
      <p style="margin:0;max-width:460px;font-size:14px">该游戏使用 <code>custom_metrics</code> 自定义指标引擎导入，可直接模拟提交测试成绩以验证后端归档：</p>
      <button type="button" class="big-btn primary" id="custom-sim-btn">提交一轮自定义测试成绩</button>
    `;
    $('custom-sim-btn').addEventListener('click', () => showSummary(arena, game, [['自定义得分', '92 分'], ['正确率', '92%']], { score: 92, accuracy: 92 }));
  }

  function renderStage() {
    clearRunner();
    const game = allGames.find((g) => g.code === activeCode) || allGames.find((g) => g.engineType !== 'legacy_builtin') || allGames[0];
    if (!game) {
      $('stage-content').innerHTML = '<p style="color:var(--muted)">暂无符合条件的已发布游戏。</p>';
      return;
    }
    activeCode = game.code;
    const cfg = cfgFor(game);
    const cfgStr = Object.entries(cfg).map(([k, v]) => `${k}=${JSON.stringify(v)}`).join(' · ');
    $('stage-content').innerHTML = `
      <div class="stage-head">
        <div>
          <span class="badge badge-${esc(game.inspiration)}">${esc(INSP_LABEL[game.inspiration] || game.inspiration)}</span>
          <span class="badge badge-dio_core" style="margin-left:6px">${esc(DOMAIN_LABEL[game.domain] || game.domain)}</span>
          <h2>${esc(game.emoji)} ${esc(game.name)}</h2>
          <p>${esc(game.tagline)}</p>
        </div>
        <span style="font-size:12px;color:var(--muted)">引擎：<code>${esc(game.engineType)}</code></span>
      </div>
      <div class="rationale"><strong>认知训练机制：</strong>${esc(game.scientificRationale || '非诊断性认知练习。')}<br/><strong>当前年龄段难度参数：</strong><code>${esc(cfgStr || '默认配置')}</code></div>
      <p style="font-size:13.5px;margin:8px 0"><strong>玩法说明：</strong>${esc(game.howToPlay)}</p>
      <div class="arena" id="play-arena">
        <div style="font-size:48px">${esc(game.emoji)}</div>
        <div style="max-width:460px;font-size:14px;color:var(--muted)">准备好后点击开始。完成后成绩将按你的隐私同意设置自动上报后端数据库。</div>
        <button type="button" class="big-btn primary" id="start-game-btn">${game.engineType === 'legacy_builtin' ? '前往经典 5 款小游戏页开玩 →' : '开始本轮认知训练'}</button>
      </div>
    `;
    $('start-game-btn').addEventListener('click', () => startGame(game));
  }

  function renderList() {
    const visible = allGames.filter((g) => {
      if (srcFilter === 'all') return g.engineType !== 'legacy_builtin';
      return g.inspiration === srcFilter;
    });
    const listEl = $('game-list');
    if (!visible.length) {
      listEl.innerHTML = '<p style="color:var(--muted);font-size:13px">该分类暂无游戏，可去后台「游戏库与导入」一键导入扩展包！</p>';
      return;
    }
    if (!visible.some((g) => g.code === activeCode)) activeCode = visible[0].code;
    listEl.innerHTML = visible.map((g) => `
      <button type="button" class="game-item ${g.code === activeCode ? 'active' : ''}" data-code="${esc(g.code)}">
        <div class="game-item-top">
          <span>${esc(g.emoji)} ${esc(g.name)}</span>
          <span class="badge badge-${esc(g.inspiration)}">${esc(INSP_LABEL[g.inspiration] || g.inspiration)}</span>
        </div>
        <small>${esc(g.tagline)}</small>
      </button>
    `).join('');
    listEl.querySelectorAll('.game-item').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeCode = btn.dataset.code;
        renderList();
        renderStage();
      });
    });
  }

  async function loadGames() {
    try {
      const r = await fetch(`/api/dio-data/games?age=${encodeURIComponent(activeAge)}`, { cache: 'no-store' });
      const data = await r.json();
      allGames = data.items || [];
      renderList();
      renderStage();
    } catch (err) {
      $('game-list').textContent = '加载游戏库失败：' + err.message;
    }
  }

  $('source-filters').querySelectorAll('.chip').forEach((btn) => {
    btn.addEventListener('click', () => {
      srcFilter = btn.dataset.src;
      $('source-filters').querySelectorAll('.chip').forEach((b) => b.classList.toggle('active', b === btn));
      renderList();
      renderStage();
    });
  });

  $('age-select').addEventListener('change', (e) => {
    activeAge = e.target.value;
    loadGames();
  });

  loadGames();
})();

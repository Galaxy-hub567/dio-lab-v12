/* =========================================================================
   D.I.O Lab v1.2 — 匿名科研数据与治理工作台（全功能交互控制引擎）
   ========================================================================= */
(function () {
  'use strict';

  const SITE_VERSION = 'v1.2';
  const SESSION_TOKEN_KEY = 'dio.admin.token.v1.2';
  const SESSION_USER_KEY = 'dio.admin.user.v1.2';

  const $ = (id) => document.getElementById(id);

  const AGE_LABELS = {
    preschool: { label: '学龄前 3–5 岁', color: '#E3B341', pill: 'pill-sun' },
    school: { label: '学龄儿童 6–12 岁', color: '#D68910', pill: 'pill-sun' },
    youth: { label: '青少年 13–17 岁', color: '#136A5A', pill: 'pill-mint' },
    adult: { label: '成人 18–59 岁', color: '#E07A6B', pill: 'pill-coral' },
    senior: { label: '老年 60 岁及以上', color: '#1A5C79', pill: 'pill-sky' },
    unshared: { label: '未上传（仅状态）', color: '#9A9087', pill: 'pill-stone' },
    unknown: { label: '未注明年龄', color: '#9A9087', pill: 'pill-stone' },
  };
  const GAME_NAMES = {
    schulte: '舒尔特方格',
    gonogo: '红绿灯反应',
    memory: '记忆翻牌',
    stroop: '颜色干扰',
    breath: '呼吸气泡',
  };
  const TOPIC_LABELS = {
    resource: '推荐资源',
    correction: '内容纠错',
    privacy: '隐私问题',
    other: '其他',
  };
  const FB_STATUS = {
    pending: { label: '待处理', pill: 'pill-coral' },
    reviewed: { label: '已阅跟进', pill: 'pill-sun' },
    resolved: { label: '已解决', pill: 'pill-mint' },
  };
  const AUDIT_ACTION_LABELS = {
    login: { label: '管理员登录', pill: 'pill-mint' },
    login_failed: { label: '登录密码错误', pill: 'pill-coral' },
    login_locked: { label: '防爆破触发锁定', pill: 'pill-coral' },
    logout: { label: '退出注销', pill: 'pill-stone' },
    export_csv: { label: '导出 CSV', pill: 'pill-sky' },
    export_json: { label: '导出 JSON', pill: 'pill-sky' },
    update_feedback: { label: '反馈工单更新', pill: 'pill-sun' },
    delete_record: { label: '删除单条记录', pill: 'pill-coral' },
    batch_delete: { label: '批量删除记录', pill: 'pill-coral' },
    retention_cleanup: { label: '180 天留存清理', pill: 'pill-coral' },
    change_password: { label: '修改管理员密码', pill: 'pill-sun' },
  };
  const FREQ_PILLS = ['pill-stone', 'pill-sky', 'pill-mint', 'pill-sun', 'pill-coral', 'pill-stone'];

  const state = {
    token: '',
    username: 'admin',
    records: [],
    total: 0,
    analytics: null,
    auditLogs: [],
    search: '',
    ageFilter: 'all',
    gameFilter: 'all',
    fbTopicFilter: 'all',
    fbStatusFilter: 'all',
    validOnly: false,
    batchMode: false,
    selectedKeys: new Set(),
    cleanupPreview: null,
  };

  /* ---------------- 通用辅助函数 ---------------- */
  function el(tag, className, text) {
    const n = document.createElement(tag);
    if (className) n.className = className;
    if (text != null) n.textContent = text;
    return n;
  }

  function toast(msg, isErr = false) {
    const stack = $('toast-stack');
    const item = el('div', 'toast' + (isErr ? ' is-err' : ''), msg);
    stack.append(item);
    setTimeout(() => item.remove(), 3400);
  }

  function fmtTime(iso) {
    try {
      return new Date(iso).toLocaleString('zh-CN', { hour12: false });
    } catch {
      return iso || '';
    }
  }

  function fmtSec(ms) {
    return (ms / 1000).toLocaleString('zh-CN', { maximumFractionDigits: 2 }) + ' 秒';
  }

  function recKey(r) {
    return `${r.type}:${r.id}:${r.subject}`;
  }

  function statusOnly(r) {
    return r.type === 'test' && r.payload?.uploadStatus === 'not_uploaded';
  }

  function getAgeKey(r) {
    if (statusOnly(r)) return 'unshared';
    if (r.age === 'young') {
      if (r.type === 'game' || r.payload?.range === 'school') return 'school';
      return r.payload?.range === 'preschool' ? 'preschool' : 'unknown';
    }
    return ['youth', 'adult', 'senior'].includes(r.age) ? r.age : 'unknown';
  }

  function toggleTheme() {
    const dim = document.documentElement.classList.toggle('dim');
    try {
      localStorage.setItem('dio.dim', dim ? '1' : '0');
    } catch {}
    toast(dim ? '已切换至暗色护眼模式' : '已切换至 D.I.O 浅色模式');
  }

  async function api(path, opts = {}) {
    const headers = Object.assign({}, opts.headers || {});
    if (state.token) headers.Authorization = 'Bearer ' + state.token;
    if (opts.body !== undefined && !headers['Content-Type']) headers['Content-Type'] = 'application/json';
    const res = await fetch('/api/dio-data/' + path, {
      method: opts.method || 'GET',
      headers,
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
      cache: 'no-store',
    });
    if (res.status === 401 && path !== 'admin/login') {
      clearSession();
      throw new Error('会话已过期，请重新登录');
    }
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || data.detail || '操作失败，请稍后重试');
    return data;
  }

  /* ---------------- 公开健康探针（登录页展示） ---------------- */
  async function probeHealth() {
    const box = $('auth-db-status');
    try {
      const res = await fetch('/api/dio-data/health', { cache: 'no-store' });
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error();
      box.replaceChildren(
        el('span', 'probe-dot'),
        el(
          'span',
          '',
          `${data.database.dialect} · 正常在线 · ${data.database.tableCount} 张表 · 延迟 ${data.database.latencyMs} ms`,
        ),
      );
    } catch {
      box.replaceChildren(el('span', 'probe-dot err'), el('span', '', '无法连接后端 API，请检查服务状态'));
    }
  }

  /* ---------------- 登录、会话恢复与退出 ---------------- */
  function saveSession(token, username) {
    state.token = token;
    state.username = username || 'admin';
    try {
      sessionStorage.setItem(SESSION_TOKEN_KEY, token);
      sessionStorage.setItem(SESSION_USER_KEY, state.username);
    } catch {}
  }

  function clearSession() {
    state.token = '';
    try {
      sessionStorage.removeItem(SESSION_TOKEN_KEY);
      sessionStorage.removeItem(SESSION_USER_KEY);
    } catch {}
    $('app-shell').hidden = true;
    $('auth-screen').hidden = false;
  }

  async function enterWorkbench() {
    $('admin-name').textContent = state.username;
    $('admin-avatar').textContent = state.username.slice(0, 1).toUpperCase();
    $('auth-screen').hidden = true;
    $('app-shell').hidden = false;
    await loadAllData();
    renderCurrentView();
  }

  async function loadAllData() {
    const [listRes, analyticsRes, auditRes] = await Promise.all([
      api('admin?appVersion=' + encodeURIComponent(SITE_VERSION)),
      api('admin/analytics?appVersion=' + encodeURIComponent(SITE_VERSION)),
      api('admin/audit-logs?limit=50'),
    ]);
    state.records = listRes.items || [];
    state.total = listRes.total || 0;
    state.analytics = analyticsRes;
    state.auditLogs = auditRes.items || [];
    updateSidebarBadges();
  }

  function updateSidebarBadges() {
    const kpi = state.analytics?.kpi;
    if (!kpi) return;
    const map = {
      test: kpi.totalTests,
      game: kpi.totalGames,
      feedback: kpi.totalFeedbacks,
      users: kpi.totalSubjects,
    };
    Object.entries(map).forEach(([k, val]) => {
      const node = document.querySelector(`[data-badge="${k}"]`);
      if (!node) return;
      node.textContent = String(val);
      if (k === 'feedback') node.classList.toggle('has-alert', kpi.pendingFeedbacks > 0);
    });
    const db = state.analytics.databaseInspector;
    $('sidebar-db-text').textContent = `${db.dialect} · ${db.latencyMs} ms`;
  }

  /* ---------------- 路由视图切换 ---------------- */
  function activeView() {
    const h = location.hash.slice(1);
    return ['overview', 'test', 'game', 'feedback', 'users', 'system'].includes(h) ? h : 'overview';
  }

  const VIEW_META = {
    overview: ['数据总览', '全站四年龄分区科研统计、14 天采集趋势与认知小游戏汇总'],
    test: ['测试答卷档案', '查看分年龄 12 题研究答卷与「未上传」完成状态记录'],
    game: ['专注小游戏记录', '舒尔特方格、红绿灯反应、记忆翻牌、颜色干扰与呼吸气泡表现'],
    feedback: ['站内反馈工单', '匿名用户纠错、资源推荐与隐私建议处理工作流'],
    users: ['匿名主体档案', '按 HMAC-SHA256 匿名编号纵览同一浏览器的全周期轨迹'],
    system: ['数据库与治理中心', '实时 7 表结构探针、CSV/JSON 科研导出、180 天留存清理与操作审计'],
  };

  function renderCurrentView() {
    const view = activeView();
    const [title, sub] = VIEW_META[view];
    $('view-title').textContent = title;
    $('view-subtitle').textContent = sub;

    document.querySelectorAll('#side-nav .nav-item').forEach((a) => {
      a.classList.toggle('is-active', a.dataset.view === view);
    });

    $('global-search-wrap').hidden = view === 'overview' || view === 'system';
    $('view-overview').hidden = view !== 'overview';
    $('view-records').hidden = !['test', 'game', 'feedback', 'users'].includes(view);
    $('view-system').hidden = view !== 'system';

    if (view === 'overview') renderOverview();
    else if (view === 'system') renderSystemView();
    else renderRecordsView(view);
  }

  /* ---------------- 视图 1：数据总览大屏 ---------------- */
  function renderOverview() {
    const root = $('view-overview');
    root.replaceChildren();
    const an = state.analytics;
    if (!an) return;
    const { kpi, dailyTrend, ageDistribution, gamePerformance } = an;

    // 1. 4 张 KPI 卡片
    const kpiGrid = el('div', 'kpi-grid');
    const cards = [
      {
        label: '匿名受试主体',
        val: kpi.totalSubjects,
        foot: 'HMAC-SHA256 脱敏编号 · 零 PII',
        tone: 'pill-mint',
        view: 'users',
        svg: '<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/>',
      },
      {
        label: '测试答卷总数',
        val: kpi.totalTests,
        foot: `同意研究 ${kpi.uploadedTests} 份 · 同意率 ${kpi.consentRatePct}%`,
        tone: 'pill-sky',
        view: 'test',
        svg: '<path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/>',
      },
      {
        label: '专注小游戏完成局数',
        val: kpi.totalGames,
        foot: '含服务端自动计算的正确率与反应时',
        tone: 'pill-sun',
        view: 'game',
        svg: '<rect x="2" y="6" width="20" height="12" rx="4"/><line x1="6" y1="12" x2="10" y2="12"/><line x1="8" y1="10" x2="8" y2="14"/>',
      },
      {
        label: '站内反馈工单',
        val: kpi.totalFeedbacks,
        foot: kpi.pendingFeedbacks > 0 ? `有 ${kpi.pendingFeedbacks} 条待处理工单` : '所有反馈工单已处理完毕',
        tone: kpi.pendingFeedbacks > 0 ? 'pill-coral' : 'pill-mint',
        view: 'feedback',
        svg: '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',
      },
    ];
    cards.forEach((c) => {
      const card = el('article', 'kpi-card');
      card.addEventListener('click', () => {
        location.hash = '#' + c.view;
      });
      const top = el('div', 'kpi-top');
      top.append(el('span', 'kpi-label', c.label));
      const ico = el('span', 'kpi-ico ' + c.tone);
      ico.innerHTML = `<svg viewBox="0 0 24 24">${c.svg}</svg>`;
      top.append(ico);
      card.append(top, el('div', 'kpi-value', String(c.val)), el('div', 'kpi-foot', c.foot));
      kpiGrid.append(card);
    });
    root.append(kpiGrid);

    // 2. 中部双栏图表（14 天堆叠趋势图 + 四年龄分区分布）
    const mid = el('div', 'panel-grid-2');

    // 左：14 天趋势 SVG 柱状图
    const trendPanel = el('section', 'panel');
    const trendHead = el('div', 'panel-head');
    const thLeft = el('div');
    thLeft.append(el('h2', '', '近 14 天匿名采集趋势'), el('p', '', '悬停柱条查看当日答卷、小游戏与反馈明细'));
    const legend = el('div', 'chart-legend');
    [
      ['答卷', '#136A5A'],
      ['小游戏', '#3A94B8'],
      ['反馈', '#F08B7E'],
    ].forEach(([name, col]) => {
      const li = el('span', 'legend-item');
      const d = el('i', 'legend-dot');
      d.style.background = col;
      li.append(d, document.createTextNode(name));
      legend.append(li);
    });
    trendHead.append(thLeft, legend);
    trendPanel.append(trendHead, buildTrendChart(dailyTrend));
    mid.append(trendPanel);

    // 右：四年龄分布
    const agePanel = el('section', 'panel');
    const ageHead = el('div', 'panel-head');
    const ahLeft = el('div');
    ahLeft.append(el('h2', '', '全站年龄段样本分布'), el('p', '', '统计答卷与专注小游戏按年龄分区归属'));
    ageHead.append(ahLeft);
    agePanel.append(ageHead);

    const ageBars = el('div', 'age-bars');
    const totalAge = Object.values(ageDistribution).reduce((a, b) => a + b, 0) || 1;
    ['preschool', 'school', 'youth', 'adult', 'senior', 'unshared'].forEach((k) => {
      const cnt = ageDistribution[k] || 0;
      const pct = Math.round((cnt / totalAge) * 100);
      const info = AGE_LABELS[k];
      const row = el('div', 'age-bar-row');
      const head = el('div', 'age-bar-head');
      head.append(el('span', '', info.label), el('strong', 'num', `${cnt} 条 (${pct}%)`));
      const track = el('div', 'age-bar-track');
      const fill = el('div', 'age-bar-fill');
      fill.style.width = `${cnt ? Math.max(pct, 4) : 0}%`;
      fill.style.background = info.color;
      track.append(fill);
      row.append(head, track);
      ageBars.append(row);
    });
    agePanel.append(ageBars);
    mid.append(agePanel);
    root.append(mid);

    // 3. 底部：五款专注小游戏核心指标卡片
    const gamePanel = el('section', 'panel');
    const gHead = el('div', 'panel-head');
    const ghLeft = el('div');
    ghLeft.append(el('h2', '', '五款专注小游戏表现汇总'), el('p', '', '点击任意模块可快速跳转至对应游戏明细列表'));
    gHead.append(ghLeft);
    gamePanel.append(gHead);

    const gGrid = el('div', 'games-grid-5');
    gamePerformance.forEach((gp) => {
      const card = el('div', 'game-stat-card');
      card.addEventListener('click', () => {
        state.gameFilter = gp.game;
        location.hash = '#game';
      });
      card.append(
        el('span', 'pill pill-mint', gp.skill),
        el('strong', '', gp.name),
        el('div', 'g-count', `${gp.count} 局`),
        el('small', '', gp.summary),
      );
      gGrid.append(card);
    });
    gamePanel.append(gGrid);
    root.append(gamePanel);

    // 4. 内容知识库实时索引 + 工具包与站内交互遥测洞察
    const catalog = state.analytics?.contentCatalog;
    const tele = state.analytics?.telemetryInsights;
    if (catalog || tele) {
      const bot = el('div', 'panel-grid-2');
      bot.style.marginTop = '18px';

      if (catalog) {
        const catPanel = el('section', 'panel');
        const ch = el('div', 'panel-head');
        const chL = el('div');
        chL.append(
          el('h2', '', '科普知识库与全站同步资产（实时索引）'),
          el('p', '', '已自动解析 39 篇中文长文正文与 20 项外部资源，支持毫秒级服务端全文检索'),
        );
        ch.append(chL, el('span', 'pill pill-mint', 'v1.2.2 同步完成'));
        catPanel.append(ch);

        const cGrid = el('dl', 'metrics-grid');
        cGrid.style.marginBottom = '14px';
        [
          ['科普长文', `${catalog.articles || 0} 篇`],
          ['全文总字数', `${((catalog.totalArticleChars || 0) / 10000).toFixed(1)} 万字`],
          ['精选外部资源', `${catalog.resources || 0} 项`],
          ['布朗噪音音轨', `${catalog.soundscapes || 0} 轨 (计时器内置 ${catalog.visualTimerEmbeddedTracks || 0})`],
          ['水彩卡片插画', `${catalog.watercolorCards || 0} 张 WebP`],
          ['文章内嵌配图', `${catalog.blogIllustrations || 0} 张`],
        ].forEach(([k, v]) => {
          const box = el('div', 'metric-box');
          box.append(el('dt', '', k), el('dd', '', v));
          cGrid.append(box);
        });
        catPanel.append(cGrid);

        // 服务端全文检索试验框
        const sForm = el('form', 'inline-form');
        const sInput = el('input');
        sInput.type = 'search';
        sInput.placeholder = '实时测试服务端全文检索（如：多巴胺 / ASRS / 课堂）…';
        sInput.style.flex = '1';
        const sBtn = el('button', 'btn btn-outline btn-sm', '检索知识库');
        sBtn.type = 'submit';
        const sOut = el('div', 'cleanup-preview');
        sOut.hidden = true;
        sForm.append(sInput, sBtn);
        sForm.addEventListener('submit', async (e) => {
          e.preventDefault();
          const q = sInput.value.trim();
          sBtn.disabled = true;
          try {
            const res = await fetch(`/api/dio-data/catalog/search?q=${encodeURIComponent(q)}&limit=5`, { cache: 'no-store' });
            const data = await res.json();
            sOut.replaceChildren();
            sOut.hidden = false;
            const headLine = el('div', '', `命中 ${data.total || 0} 条匹配项（展示前 ${(data.items || []).length} 条）：`);
            headLine.style.fontWeight = '600';
            headLine.style.marginBottom = '6px';
            sOut.append(headLine);
            (data.items || []).forEach((it) => {
              const row = el('div');
              row.style.marginTop = '4px';
              const a = el('a', '', `[${it.itemType === 'blog' ? '长文' : '资源'}] ${it.title}`);
              a.href = it.url;
              a.target = '_blank';
              a.rel = 'noopener noreferrer';
              a.style.fontWeight = '600';
              const meta = el('small', '', it.readingMinutes ? ` · 约 ${it.readingMinutes} 分钟 · ${it.snippet || ''}` : ` · ${it.snippet || ''}`);
              meta.style.display = 'block';
              meta.style.opacity = '0.85';
              row.append(a, meta);
              sOut.append(row);
            });
          } catch (err) {
            toast('知识库检索失败：' + err.message, true);
          } finally {
            sBtn.disabled = false;
          }
        });
        catPanel.append(sForm, sOut);
        bot.append(catPanel);
      }

      if (tele) {
        const tPanel = el('section', 'panel');
        const th = el('div', 'panel-head');
        const thL = el('div');
        thL.append(
          el('h2', '', '工具包与站内交互遥测（interaction_events）'),
          el('p', '', '追踪视觉计时器、布朗噪音、场景筛选与长文阅读（严格遵循 180 天留存与隐私擦除）'),
        );
        th.append(thL, el('span', 'pill pill-sky', `${tele.totalEvents || 0} 条事件`));
        tPanel.append(th);

        const tGrid = el('dl', 'metrics-grid');
        tGrid.style.marginBottom = '14px';
        [
          ['累计匿名交互', `${tele.totalEvents || 0} 条`],
          ['计时器完成轮次', `${tele.toolkitCompletions || 0} 轮`],
          ['工具包累计专注', `${tele.toolkitFocusMinutes || 0} 分钟`],
          ['评估场景交互', `${tele.byScene?.eval || 0} 次`],
          ['日常策略交互', `${tele.byScene?.daily || 0} 次`],
          ['工具支持交互', `${tele.byScene?.support || 0} 次`],
        ].forEach(([k, v]) => {
          const box = el('div', 'metric-box');
          box.append(el('dt', '', k), el('dd', '', v));
          tGrid.append(box);
        });
        tPanel.append(tGrid);

        const topWrap = el('div', 'col-pills');
        const topList = tele.topTargets || [];
        if (topList.length) {
          topWrap.append(el('span', 'col-pill', '热门交互对象：'));
          topList.forEach((t) => {
            topWrap.append(el('span', 'col-pill', `${t.targetId} (${t.count})`));
          });
        } else {
          topWrap.append(el('span', 'col-pill', '暂无交互事件，可通过 POST /api/dio-data/telemetry 接入'));
        }
        tPanel.append(topWrap);
        bot.append(tPanel);
      }

      root.append(bot);
    }
  }

  function buildTrendChart(days) {
    const wrap = el('div', 'svg-chart-wrap');
    const tip = el('div', 'chart-tooltip');
    tip.hidden = true;

    const W = 640;
    const H = 210;
    const padL = 28;
    const padR = 10;
    const padT = 14;
    const padB = 28;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;
    const maxVal = Math.max(3, ...days.map((d) => d.total));
    const stepX = plotW / days.length;
    const barW = Math.max(12, Math.min(26, stepX * 0.54));

    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    svg.setAttribute('class', 'trend-svg');

    // 水平虚线网格
    for (let i = 0; i <= 3; i++) {
      const val = Math.round((maxVal * i) / 3);
      const y = padT + plotH - (plotH * i) / 3;
      const line = document.createElementNS(ns, 'line');
      line.setAttribute('x1', String(padL));
      line.setAttribute('x2', String(W - padR));
      line.setAttribute('y1', String(y));
      line.setAttribute('y2', String(y));
      line.setAttribute('stroke', 'var(--border)');
      line.setAttribute('stroke-dasharray', i === 0 ? '0' : '4 4');
      svg.append(line);

      const txt = document.createElementNS(ns, 'text');
      txt.setAttribute('x', String(padL - 6));
      txt.setAttribute('y', String(y + 4));
      txt.setAttribute('text-anchor', 'end');
      txt.setAttribute('font-size', '10');
      txt.setAttribute('fill', 'var(--ink-muted)');
      txt.textContent = String(val);
      svg.append(txt);
    }

    days.forEach((d, idx) => {
      const cx = padL + stepX * idx + stepX / 2;
      const x = cx - barW / 2;
      let curY = padT + plotH;

      const stacks = [
        [d.tests, '#136A5A'],
        [d.games, '#3A94B8'],
        [d.feedbacks, '#F08B7E'],
      ];
      stacks.forEach(([v, color]) => {
        if (!v) return;
        const h = Math.max(4, (v / maxVal) * plotH);
        curY -= h;
        const rect = document.createElementNS(ns, 'rect');
        rect.setAttribute('x', String(x));
        rect.setAttribute('y', String(curY));
        rect.setAttribute('width', String(barW));
        rect.setAttribute('height', String(h));
        rect.setAttribute('rx', '3');
        rect.setAttribute('fill', color);
        svg.append(rect);
      });

      // 透明悬停感应区
      const hit = document.createElementNS(ns, 'rect');
      hit.setAttribute('x', String(padL + stepX * idx));
      hit.setAttribute('y', String(padT));
      hit.setAttribute('width', String(stepX));
      hit.setAttribute('height', String(plotH));
      hit.setAttribute('fill', 'transparent');
      hit.style.cursor = 'pointer';
      hit.addEventListener('mouseenter', () => {
        tip.textContent = `${d.date}：共 ${d.total} 条（答卷 ${d.tests} · 游戏 ${d.games} · 反馈 ${d.feedbacks}）`;
        tip.style.left = `${(cx / W) * 100}%`;
        tip.style.top = `${Math.max(18, ((curY - 6) / H) * 100)}%`;
        tip.hidden = false;
      });
      hit.addEventListener('mouseleave', () => {
        tip.hidden = true;
      });
      svg.append(hit);

      if (idx % 2 === 0 || idx === days.length - 1) {
        const lbl = document.createElementNS(ns, 'text');
        lbl.setAttribute('x', String(cx));
        lbl.setAttribute('y', String(H - 8));
        lbl.setAttribute('text-anchor', 'middle');
        lbl.setAttribute('font-size', '10');
        lbl.setAttribute('fill', 'var(--ink-muted)');
        lbl.textContent = d.label;
        svg.append(lbl);
      }
    });

    wrap.append(svg, tip);
    return wrap;
  }

  /* ---------------- 视图 2~5：记录浏览器（答卷 / 游戏 / 反馈 / 主体） ---------------- */
  function filterRecordsForView(view) {
    const kw = state.search.trim().toLowerCase();
    return state.records.filter((r) => {
      if (view !== 'users' && r.type !== view) return false;
      if (state.validOnly) {
        if (r.type === 'test' && statusOnly(r)) return false;
        if (r.type === 'game' && (!r.payload?.completed || !r.payload?.metrics)) return false;
        if (r.type === 'feedback' && !r.payload?.message?.trim()) return false;
      }
      if (view === 'test' && state.ageFilter !== 'all' && getAgeKey(r) !== state.ageFilter) return false;
      if (view === 'game') {
        if (state.gameFilter !== 'all' && r.payload?.game !== state.gameFilter) return false;
        if (state.ageFilter !== 'all' && getAgeKey(r) !== state.ageFilter) return false;
      }
      if (view === 'feedback') {
        if (state.fbTopicFilter !== 'all' && r.payload?.topic !== state.fbTopicFilter) return false;
        if (state.fbStatusFilter !== 'all' && (r.payload?.status || 'pending') !== state.fbStatusFilter) return false;
      }
      if (kw) {
        const hay = `${r.subject} ${r.age || ''} ${JSON.stringify(r.payload)}`.toLowerCase();
        if (!hay.includes(kw)) return false;
      }
      return true;
    });
  }

  function renderRecordsView(view) {
    const root = $('view-records');
    root.replaceChildren();
    const list = filterRecordsForView(view);

    // 1. 筛选栏
    const bar = el('div', 'filter-bar');
    const chips = el('div', 'chip-group');

    if (view === 'test') {
      [
        ['all', '全部分区'],
        ['preschool', '学龄前'],
        ['school', '学龄儿童'],
        ['youth', '青少年'],
        ['adult', '成人'],
        ['senior', '老年'],
        ['unshared', '未上传'],
      ].forEach(([val, lbl]) => {
        const b = el('button', 'chip' + (state.ageFilter === val ? ' is-active' : ''), lbl);
        b.type = 'button';
        b.addEventListener('click', () => {
          state.ageFilter = val;
          renderRecordsView(view);
        });
        chips.append(b);
      });
    } else if (view === 'game') {
      [['all', '全部游戏'], ...Object.entries(GAME_NAMES)].forEach(([val, lbl]) => {
        const b = el('button', 'chip' + (state.gameFilter === val ? ' is-active' : ''), lbl);
        b.type = 'button';
        b.addEventListener('click', () => {
          state.gameFilter = val;
          renderRecordsView(view);
        });
        chips.append(b);
      });
    } else if (view === 'feedback') {
      [
        ['all', '全部状态'],
        ['pending', '待处理'],
        ['reviewed', '已阅跟进'],
        ['resolved', '已解决'],
      ].forEach(([val, lbl]) => {
        const b = el('button', 'chip' + (state.fbStatusFilter === val ? ' is-active' : ''), lbl);
        b.type = 'button';
        b.addEventListener('click', () => {
          state.fbStatusFilter = val;
          renderRecordsView(view);
        });
        chips.append(b);
      });
    } else {
      const uniq = new Set(list.map((r) => r.subject)).size;
      chips.append(el('span', 'pill pill-mint', `共匹配 ${uniq} 个匿名主体 · ${list.length} 条全周期记录`));
    }

    const actions = el('div', 'filter-actions');
    const validLbl = el('label', 'check-inline');
    const validCb = el('input');
    validCb.type = 'checkbox';
    validCb.checked = state.validOnly;
    validCb.addEventListener('change', () => {
      state.validOnly = validCb.checked;
      renderRecordsView(view);
    });
    validLbl.append(validCb, document.createTextNode('仅看有效'));

    const expandBtn = el('button', 'btn btn-outline btn-xs', '全部展开');
    expandBtn.type = 'button';
    expandBtn.addEventListener('click', () => {
      const folders = root.querySelectorAll('details.folder-card');
      const shouldOpen = [...folders].some((d) => !d.open);
      folders.forEach((d) => {
        d.open = shouldOpen;
      });
      expandBtn.textContent = shouldOpen ? '全部折叠' : '全部展开';
    });

    const batchBtn = el('button', 'btn btn-outline btn-xs', state.batchMode ? '退出批量' : '批量管理');
    batchBtn.type = 'button';
    batchBtn.setAttribute('aria-pressed', String(state.batchMode));
    batchBtn.addEventListener('click', () => {
      state.batchMode = !state.batchMode;
      if (!state.batchMode) state.selectedKeys.clear();
      renderRecordsView(view);
    });

    actions.append(validLbl, expandBtn, batchBtn);
    bar.append(chips, actions);
    root.append(bar);

    // 2. 批量操作栏
    if (state.batchMode) {
      const bBar = el('div', 'batch-bar');
      bBar.append(el('span', '', `批量管理模式 · 已勾选 ${state.selectedKeys.size} 条记录`));
      const bActs = el('div', 'filter-actions');
      const selAll = el('button', 'btn btn-outline btn-xs', '全选当前列表');
      selAll.type = 'button';
      selAll.addEventListener('click', () => {
        list.forEach((r) => state.selectedKeys.add(recKey(r)));
        renderRecordsView(view);
      });
      const delSel = el('button', 'btn btn-danger-outline btn-xs', `批量删除 (${state.selectedKeys.size})`);
      delSel.type = 'button';
      delSel.disabled = state.selectedKeys.size === 0;
      delSel.addEventListener('click', () => runBatchDelete(list));
      bActs.append(selAll, delSel);
      bBar.append(bActs);
      root.append(bBar);
    }

    // 3. 空状态
    if (!list.length) {
      const empty = el('div', 'empty-state');
      empty.append(el('p', '', '当前筛选条件下暂无匹配记录。可尝试清空搜索框或切换筛选标签。'));
      root.append(empty);
      return;
    }

    // 4. 分组渲染文件夹卡片
    const stack = el('div', 'records-stack');
    const groups = new Map();
    list.forEach((r) => {
      let gk;
      if (view === 'users') gk = r.subject;
      else if (view === 'feedback') gk = r.payload?.topic || 'other';
      else gk = getAgeKey(r);
      if (!groups.has(gk)) groups.set(gk, []);
      groups.get(gk).push(r);
    });

    let idx = 0;
    for (const [gk, items] of groups.entries()) {
      const det = el('details', 'folder-card');
      det.open = idx < 3 || Boolean(state.search.trim());
      idx++;
      const sum = el('summary');
      const chev = el('span', 'folder-chevron');
      chev.innerHTML = '<svg viewBox="0 0 24 24"><polyline points="9 18 15 12 9 6"/></svg>';

      let folderTitle = gk;
      let folderPillClass = 'pill-mint';
      if (view === 'users') {
        folderTitle = `匿名主体 #${gk.slice(0, 12)}`;
        folderPillClass = 'pill-sky';
      } else if (view === 'feedback') {
        folderTitle = TOPIC_LABELS[gk] || '其他';
        folderPillClass = 'pill-sun';
      } else {
        folderTitle = AGE_LABELS[gk]?.label || gk;
        folderPillClass = AGE_LABELS[gk]?.pill || 'pill-stone';
      }

      sum.append(
        chev,
        el('span', view === 'users' ? 'mono' : '', folderTitle),
        el('span', `pill ${folderPillClass}`, `${items.length} 条`),
      );
      const body = el('div', 'folder-body');
      items.forEach((rec) => body.append(buildRecordCard(rec, view === 'users')));
      det.append(sum, body);
      stack.append(det);
    }

    root.append(stack);
  }

  function buildRecordCard(rec, showTypeBadge) {
    const card = el('article', 'rec-item');
    const top = el('div', 'rec-top');
    const meta = el('div', 'rec-meta');

    if (state.batchMode) {
      const cb = el('input', 'rec-checkbox');
      cb.type = 'checkbox';
      cb.checked = state.selectedKeys.has(recKey(rec));
      cb.addEventListener('change', () => {
        if (cb.checked) state.selectedKeys.add(recKey(rec));
        else state.selectedKeys.delete(recKey(rec));
        renderRecordsView(activeView());
      });
      meta.append(cb);
    }

    if (showTypeBadge) {
      const tMap = { test: ['测试答卷', 'pill-mint'], game: ['小游戏', 'pill-sky'], feedback: ['反馈', 'pill-coral'] };
      const [tl, tp] = tMap[rec.type];
      meta.append(el('span', `pill ${tp}`, tl));
    }

    meta.append(el('span', 'pill pill-stone mono', `主体 ${rec.subject.slice(0, 12)}`));

    if (rec.type === 'test') {
      if (statusOnly(rec)) {
        meta.append(el('span', 'pill pill-stone', '未上传答案（仅存状态）'));
      } else {
        const roleTxt = rec.payload.role === 'self' ? '本人自填' : rec.payload.role === 'parent' ? '家长代填' : '家人观察';
        meta.append(
          el('span', 'pill pill-mint', `${rec.payload.answers.length} 题 · 同意研究`),
          el('span', 'pill pill-sky', roleTxt),
        );
      }
    } else if (rec.type === 'game') {
      meta.append(
        el('span', 'pill pill-sky', GAME_NAMES[rec.payload.game] || rec.payload.game),
        el('span', `pill ${AGE_LABELS[getAgeKey(rec)]?.pill || 'pill-stone'}`, AGE_LABELS[getAgeKey(rec)]?.label || ''),
      );
    } else {
      const st = FB_STATUS[rec.payload.status || 'pending'] || FB_STATUS.pending;
      meta.append(
        el('span', 'pill pill-sun', TOPIC_LABELS[rec.payload.topic] || '其他'),
        el('span', `pill ${st.pill}`, st.label),
      );
    }

    const actions = el('div', 'rec-actions');
    actions.append(el('time', 'rec-time', fmtTime(rec.createdAt)));

    if (rec.type === 'test' && !statusOnly(rec)) {
      const detailBtn = el('button', 'btn btn-outline btn-xs', '查看 12 题详情');
      detailBtn.type = 'button';
      detailBtn.addEventListener('click', () => openTestDrawer(rec));
      actions.append(detailBtn);
    }

    const delBtn = el('button', 'btn btn-danger-outline btn-xs', '删除');
    delBtn.type = 'button';
    delBtn.addEventListener('click', () => deleteSingleRecord(rec));
    actions.append(delBtn);

    top.append(meta, actions);
    card.append(top);

    // 内容正文区域
    if (rec.type === 'game') {
      const info = formatGameFields(rec.payload);
      const grid = el('dl', 'metrics-grid');
      [['难度', info.difficulty], ...info.fields].forEach(([k, v]) => {
        const box = el('div', 'metric-box');
        box.append(el('dt', '', k), el('dd', '', String(v)));
        grid.append(box);
      });
      card.append(grid);

      const rts = rec.payload.metrics?.reactionTimesMs;
      if (Array.isArray(rts) && rts.length) {
        const spark = el('div', 'rt-sparkline');
        spark.title = `各次正确反应耗时（毫秒）：${rts.join('、')}`;
        const maxRt = Math.max(...rts, 500);
        rts.forEach((ms) => {
          const b = el('span', 'rt-bar');
          b.style.height = `${Math.max(18, Math.round((ms / maxRt) * 100))}%`;
          b.title = `${ms} ms`;
          spark.append(b);
        });
        card.append(spark);
      }
    } else if (rec.type === 'feedback') {
      card.append(el('p', 'fb-message', rec.payload.message));
      const triage = el('div', 'fb-triage');
      const sel = el('select');
      [
        ['pending', '待处理'],
        ['reviewed', '已阅跟进'],
        ['resolved', '已解决'],
      ].forEach(([val, lbl]) => {
        const o = el('option', '', lbl);
        o.value = val;
        if ((rec.payload.status || 'pending') === val) o.selected = true;
        sel.append(o);
      });
      const noteInput = el('input');
      noteInput.type = 'text';
      noteInput.placeholder = '输入管理员处理备注（写入数据库与审计日志）…';
      noteInput.value = rec.payload.adminNote || '';

      const saveBtn = el('button', 'btn btn-outline btn-xs', '保存工单状态');
      saveBtn.type = 'button';
      saveBtn.addEventListener('click', async () => {
        saveBtn.disabled = true;
        try {
          await api(`admin/feedback/${rec.id}`, {
            method: 'PATCH',
            body: { status: sel.value, adminNote: noteInput.value },
          });
          await loadAllData();
          renderCurrentView();
          toast(`反馈 #${rec.id} 工单状态已更新`);
        } catch (err) {
          toast(err.message, true);
        } finally {
          saveBtn.disabled = false;
        }
      });

      triage.append(sel, noteInput, saveBtn);
      card.append(triage);
    }

    return card;
  }

  function formatGameFields(payload) {
    const { game, difficulty: d, metrics: m } = payload;
    switch (game) {
      case 'schulte':
        return {
          difficulty: `${d.gridSize} × ${d.gridSize} 方格`,
          fields: [
            ['总用时', fmtSec(m.elapsedMs)],
            ['失误次数', `${m.errors} 次`],
          ],
        };
      case 'gonogo':
        return {
          difficulty: `${d.trials} 轮 · ${d.stimulusMs} ms`,
          fields: [
            ['正确率', `${m.accuracy}%`],
            ['平均反应', m.averageReactionMs == null ? '—' : `${m.averageReactionMs} ms`],
            ['正确按下', m.hits],
            ['漏按', m.misses],
            ['误按', m.falseAlarms],
            ['正确抑制', m.correctRejections],
          ],
        };
      case 'memory':
        return {
          difficulty: `${d.pairs} 对` + (d.previewMs ? ` · 预览 ${fmtSec(d.previewMs)}` : ''),
          fields: [
            ['翻牌步数', `${m.moves} 步`],
            ['总用时', fmtSec(m.elapsedMs)],
          ],
        };
      case 'stroop':
        return {
          difficulty: `${d.colors} 色 · ${d.limitSeconds} 秒`,
          fields: [
            ['答对', `${m.correct} 题`],
            ['答错', `${m.incorrect} 题`],
            ['正确率', `${m.accuracy}%`],
          ],
        };
      case 'breath':
      default:
        return {
          difficulty: `${(d.phases || []).filter(Boolean).join('–')} 秒 · ${d.rounds} 轮`,
          fields: [
            ['完成轮数', `${m.rounds} 轮`],
            ['累计练习', `${m.practiceSeconds} 秒`],
          ],
        };
    }
  }

  /* ---------------- 滑出式答卷详情抽屉 ---------------- */
  function openTestDrawer(rec) {
    const data = window.DIO_TEST_DATA;
    const { payload } = rec;
    const ageInfo = AGE_LABELS[getAgeKey(rec)] || AGE_LABELS.unknown;
    $('drawer-kicker').textContent = ageInfo.label;
    $('drawer-title').textContent = `自测答卷 #${rec.id}（主体 ${rec.subject.slice(0, 12)}）`;

    const body = $('drawer-body');
    body.replaceChildren();

    const metaRow = el('div', 'rec-meta');
    metaRow.append(
      el('span', 'pill pill-mint', `题库版本 ${payload.version || '20261129-1'}`),
      el('span', 'pill pill-sky', payload.role === 'self' ? '本人自填' : payload.role === 'parent' ? '家长代填' : '家人观察'),
      el('span', 'pill pill-stone', fmtTime(rec.createdAt)),
    );
    const copyBtn = el('button', 'btn btn-outline btn-xs', '复制 JSON');
    copyBtn.type = 'button';
    copyBtn.addEventListener('click', () => {
      navigator.clipboard?.writeText(JSON.stringify(rec, null, 2)).then(() => toast('已复制单条答卷 JSON'));
    });
    metaRow.append(copyBtn);
    body.append(metaRow);

    const questions =
      data && payload.version === data.version && Object.hasOwn(data.groups, rec.age)
        ? data.questions(rec.age, payload.range, payload.role)
        : [];

    const ol = el('ol', 'qa-list');
    (payload.answers || []).forEach((choice, idx) => {
      const li = el('li', 'qa-item');
      const qText = questions[idx]?.text || `第 ${idx + 1} 题`;
      const optLabel = data?.options?.[choice] ?? `选项 ${choice}`;
      li.append(
        el('p', 'qa-q', `${idx + 1}. ${qText}`),
        el('div', '', ''),
      );
      li.lastChild.append(el('span', `pill ${FREQ_PILLS[choice] || 'pill-stone'}`, optLabel));
      ol.append(li);
    });
    body.append(ol);

    $('drawer-backdrop').hidden = false;
    $('detail-drawer').hidden = false;
  }

  function closeDrawer() {
    $('drawer-backdrop').hidden = true;
    $('detail-drawer').hidden = true;
  }

  /* ---------------- 删除与批量删除 ---------------- */
  async function deleteSingleRecord(rec) {
    if (!window.confirm(`确定永久删除这条记录 (#${rec.id})？该操作将写入审计日志且无法恢复。`)) return;
    try {
      await api('admin/record', {
        method: 'DELETE',
        body: { id: rec.id, subject: rec.subject, type: rec.type, appVersion: SITE_VERSION },
      });
      await loadAllData();
      renderCurrentView();
      toast(`记录 #${rec.id} 已永久删除`);
    } catch (err) {
      toast(err.message, true);
    }
  }

  async function runBatchDelete(visibleList) {
    const targets = visibleList.filter((r) => state.selectedKeys.has(recKey(r)));
    if (!targets.length) return;
    if (!window.confirm(`确定事务级批量永久删除已选中的 ${targets.length} 条记录？`)) return;
    try {
      const res = await api('admin/records/batch-delete', {
        method: 'POST',
        body: {
          records: targets.map((r) => ({ id: r.id, subject: r.subject, type: r.type, appVersion: SITE_VERSION })),
        },
      });
      state.selectedKeys.clear();
      state.batchMode = false;
      await loadAllData();
      renderCurrentView();
      toast(`已批量删除 ${res.deletedCount} 条记录`);
    } catch (err) {
      toast(err.message, true);
    }
  }

  /* ---------------- 导出 CSV / JSON ---------------- */
  async function triggerExport(format, scope = 'all') {
    try {
      const res = await fetch(
        `/api/dio-data/admin/export?appVersion=${encodeURIComponent(SITE_VERSION)}&format=${format}&scope=${scope}`,
        { headers: { Authorization: 'Bearer ' + state.token }, cache: 'no-store' },
      );
      if (!res.ok) throw new Error('导出失败，请稍后重试');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `dio_${SITE_VERSION}_${scope}.${format}`;
      document.body.append(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      toast(`已开始下载 ${format.toUpperCase()} 匿名科研数据集`);
      loadAllData().then(() => {
        if (activeView() === 'system') renderSystemView();
      });
    } catch (err) {
      toast(err.message, true);
    }
  }

  /* ---------------- 视图 6：数据库 Schema 探针、安全态势、导出与治理 ---------------- */
  function renderSystemView() {
    const root = $('view-system');
    root.replaceChildren();
    const db = state.analytics?.databaseInspector;
    const shield = state.analytics?.securityShield;
    if (!db) return;

    // 0. 实时主动安全防护态势（WAF · 反爬虫 · 滑动限流 · 登录防爆破）
    if (shield) {
      const secPanel = el('section', 'panel');
      secPanel.style.marginBottom = '18px';
      const sech = el('div', 'panel-head');
      const sechL = el('div');
      sechL.append(
        el('h2', '', '实时主动安全防护态势（Application WAF & 反爬虫）'),
        el('p', '', `载荷上限 ${Math.round((shield.maxBodyBytes || 65536) / 1024)} KB · 当前临时封禁 IP ${shield.activeBannedIps} 个 · 爆破锁定 ${shield.activeLoginLocks} 个`),
      );
      sech.append(sechL, el('span', 'pill pill-mint', '7 层防护全开'));
      secPanel.append(sech);

      const c = shield.counters || {};
      const statGrid = el('dl', 'metrics-grid');
      statGrid.style.marginBottom = '14px';
      [
        ['漏洞扫描拦截', `${c.blockedScanners || 0} 次`],
        ['恶意爬虫拦截', `${c.blockedBots || 0} 次`],
        ['限流防刷触发', `${c.rateLimited || 0} 次`],
        ['爆破锁定触发', `${c.loginLockouts || 0} 次`],
        ['超大载荷拦截', `${c.oversizedPayloads || 0} 次`],
        ['非法跨站拦截', `${c.csrfOriginBlocked || 0} 次`],
      ].forEach(([k, v]) => {
        const box = el('div', 'metric-box');
        box.append(el('dt', '', k), el('dd', '', v));
        statGrid.append(box);
      });
      secPanel.append(statGrid);

      const layerGrid = el('div', 'shield-layers');
      (shield.layers || []).forEach((ly) => {
        const item = el('div', 'shield-layer-item');
        const top = el('div', 'shield-layer-top');
        top.append(el('strong', '', ly.name), el('span', 'pill pill-mint', '已启用'));
        item.append(top, el('small', '', ly.detail));
        layerGrid.append(item);
      });
      secPanel.append(layerGrid);
      root.append(secPanel);
    }

    // 1. 8 张关系型数据表实时 Schema 探针
    const schemaPanel = el('section', 'panel');
    const sh = el('div', 'panel-head');
    const shL = el('div');
    shL.append(
      el('h2', '', `实时关系型数据库 Schema 探针（${(db.tables || []).length} 张核心表）`),
      el('p', '', `当前引擎：${db.dialect} · 实时查询延迟 ${db.latencyMs} ms · 数据留存策略 ${db.retentionDays} 天`),
    );
    sh.append(shL, el('span', 'pill pill-mint', `${db.dialect} · 在线`));
    schemaPanel.append(sh);

    const wrap = el('div', 'schema-table-wrap');
    const tbl = el('table', 'schema-table');
    tbl.innerHTML = '<thead><tr><th>数据表名</th><th>业务职责</th><th>当前行数</th><th>列数与字段结构</th><th>主外键与安全约束</th></tr></thead>';
    const tbody = el('tbody');
    db.tables.forEach((t) => {
      const tr = el('tr');
      const tdName = el('td', 'mono');
      tdName.append(el('strong', '', t.table));
      const tdTitle = el('td', '', t.title);
      const tdRows = el('td', 'num');
      tdRows.append(el('span', 'pill pill-sky', `${t.rows} 行`));
      const tdCols = el('td');
      tdCols.append(el('span', 'num', `${t.columns} 列`));
      const colBox = el('div', 'col-pills');
      (t.columnNames || []).forEach((cn) => colBox.append(el('span', 'col-pill', cn)));
      tdCols.append(colBox);
      const tdKeys = el('td', '', t.keysNote);
      tr.append(tdName, tdTitle, tdRows, tdCols, tdKeys);
      tbody.append(tr);
    });
    tbl.append(tbody);
    wrap.append(tbl);
    schemaPanel.append(wrap);
    root.append(schemaPanel);

    // 2. 双栏治理卡片（数据导出 + 180 天留存清理与改密）
    const govGrid = el('div', 'gov-grid');

    // 左：科研数据导出
    const expPanel = el('section', 'panel');
    expPanel.append(
      el('h2', '', '匿名科研数据集一键导出'),
      el('p', '', '导出的 CSV 自动写入 UTF-8 BOM 头，保证 Excel 打开中文零乱码；所有操作均写入审计日志。'),
    );
    const expForm = el('div', 'inline-form');
    const scopeSel = el('select');
    [
      ['all', '导出范围：全量记录（答卷 + 游戏 + 反馈）'],
      ['test', '仅导出：测试答卷'],
      ['game', '仅导出：专注小游戏成绩'],
      ['feedback', '仅导出：站内反馈工单'],
      ['telemetry', '仅导出：工具包与站内交互遥测'],
    ].forEach(([v, l]) => {
      const o = el('option', '', l);
      o.value = v;
      scopeSel.append(o);
    });
    const csvBtn = el('button', 'btn btn-primary btn-sm', '导出 CSV (Excel)');
    csvBtn.type = 'button';
    csvBtn.addEventListener('click', () => triggerExport('csv', scopeSel.value));
    const jsonBtn = el('button', 'btn btn-outline btn-sm', '导出 JSON');
    jsonBtn.type = 'button';
    jsonBtn.addEventListener('click', () => triggerExport('json', scopeSel.value));
    expForm.append(scopeSel, csvBtn, jsonBtn);
    expPanel.append(expForm);

    // 密码轮换区
    const pwHead = el('h2', '', '管理员密码安全轮换');
    pwHead.style.marginTop = '24px';
    expPanel.append(pwHead, el('p', '', '采用 PBKDF2-HMAC-SHA256 加密更新密码，并自动吊销其他设备的历史登录令牌。'));
    const pwForm = el('form', 'inline-form');
    const oldPw = el('input');
    oldPw.type = 'password';
    oldPw.placeholder = '当前密码';
    oldPw.required = true;
    const newPw = el('input');
    newPw.type = 'password';
    newPw.placeholder = '新密码（至少 8 位）';
    newPw.required = true;
    newPw.minLength = 8;
    const pwBtn = el('button', 'btn btn-outline btn-sm', '更新密码');
    pwBtn.type = 'submit';
    pwForm.append(oldPw, newPw, pwBtn);
    pwForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      pwBtn.disabled = true;
      try {
        await api('admin/change-password', {
          method: 'POST',
          body: { currentPassword: oldPw.value, newPassword: newPw.value },
        });
        oldPw.value = '';
        newPw.value = '';
        await loadAllData();
        renderSystemView();
        toast('管理员密码已安全轮换');
      } catch (err) {
        toast(err.message, true);
      } finally {
        pwBtn.disabled = false;
      }
    });
    expPanel.append(pwForm);
    govGrid.append(expPanel);

    // 右：180 天留存策略治理（Dry-Run 预演 + 执行）
    const retPanel = el('section', 'panel');
    retPanel.append(
      el('h2', '', '180 天数据留存策略治理（Dry-Run 安全预演）'),
      el('p', '', '借鉴 Stanford CS146S 写入安全刹车原则：先用 Dry-Run 预演扫描超期记录行数，确认后再执行物理清理。'),
    );
    const retForm = el('div', 'inline-form');
    const daysInput = el('input');
    daysInput.type = 'number';
    daysInput.min = '1';
    daysInput.max = '3650';
    daysInput.value = String(db.retentionDays || 180);
    daysInput.style.width = '100px';
    const dryBtn = el('button', 'btn btn-outline btn-sm', '安全预演扫描 (Dry-Run)');
    dryBtn.type = 'button';
    const execBtn = el('button', 'btn btn-danger-outline btn-sm', '执行物理清理');
    execBtn.type = 'button';

    dryBtn.addEventListener('click', async () => {
      try {
        state.cleanupPreview = await api(
          `admin/retention-cleanup?retention_days=${Number(daysInput.value) || 180}&dry_run=true`,
          { method: 'POST' },
        );
        renderSystemView();
        toast('Dry-Run 预演扫描完成（未删除任何数据）');
      } catch (err) {
        toast(err.message, true);
      }
    });

    execBtn.addEventListener('click', async () => {
      const d = Number(daysInput.value) || 180;
      if (!window.confirm(`确认物理清理超过 ${d} 天的所有历史答卷、小游戏与反馈记录？`)) return;
      try {
        state.cleanupPreview = await api(`admin/retention-cleanup?retention_days=${d}&dry_run=false`, {
          method: 'POST',
        });
        await loadAllData();
        renderSystemView();
        toast('超期记录物理清理已执行并写入审计日志');
      } catch (err) {
        toast(err.message, true);
      }
    });

    retForm.append(el('span', '', '保留天数：'), daysInput, dryBtn, execBtn);
    retPanel.append(retForm);

    if (state.cleanupPreview) {
      const p = state.cleanupPreview;
      const box = el('div', 'cleanup-preview');
      box.textContent =
        `${p.dryRun ? '[预演结果 · 未删库]' : '[已执行清理]'} 阈值 ${p.retention_days} 天：` +
        `超期答卷 ${p.expired_tests} 条 · 超期游戏 ${p.expired_games} 条 · 超期反馈 ${p.expired_feedbacks} 条 · 超期交互事件 ${p.expired_events || 0} 条 · 过期会话 ${p.expired_admin_sessions} 条。`;
      retPanel.append(box);
    }
    govGrid.append(retPanel);
    root.append(govGrid);

    // 3. 管理员不可变审计日志
    const auditPanel = el('section', 'panel');
    const ah = el('div', 'panel-head');
    const ahL = el('div');
    ahL.append(el('h2', '', '管理员操作不可变审计日志（audit_logs）'), el('p', '', '自动追踪每次登录、数据导出、工单修改、记录删除与密码轮换'));
    ah.append(ahL, el('span', 'pill pill-stone', `最近 ${state.auditLogs.length} 条`));
    auditPanel.append(ah);

    const aList = el('div', 'audit-list');
    if (!state.auditLogs.length) {
      aList.append(el('p', 'empty-state', '暂无审计记录'));
    } else {
      state.auditLogs.forEach((log) => {
        const row = el('div', 'audit-row');
        const left = el('div', 'audit-left');
        const info = AUDIT_ACTION_LABELS[log.action] || { label: log.action, pill: 'pill-stone' };
        left.append(
          el('span', `pill ${info.pill}`, info.label),
          el('strong', '', log.adminUsername),
          el('span', '', log.targetSummary),
        );
        const right = el('span', 'rec-time mono', `${log.ipHint || ''} · ${fmtTime(log.createdAt)}`);
        row.append(left, right);
        aList.append(row);
      });
    }
    auditPanel.append(aList);
    root.append(auditPanel);
  }

  /* ---------------- 事件绑定与初始化 ---------------- */
  $('toggle-pass').addEventListener('click', () => {
    const inp = $('login-pass');
    inp.type = inp.type === 'password' ? 'text' : 'password';
  });

  $('login-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const errBox = $('login-error');
    const btn = $('login-submit');
    errBox.hidden = true;
    btn.disabled = true;
    try {
      const res = await api('admin/login', {
        method: 'POST',
        body: { username: $('login-user').value.trim(), password: $('login-pass').value },
      });
      saveSession(res.token, res.username || $('login-user').value.trim());
      $('login-form').reset();
      await enterWorkbench();
      toast('登录成功，欢迎进入 D.I.O Lab 科研数据工作台');
    } catch (err) {
      errBox.textContent = err.message;
      errBox.hidden = false;
    } finally {
      btn.disabled = false;
    }
  });

  $('logout-btn').addEventListener('click', async () => {
    try {
      await api('admin/logout', { method: 'POST' });
    } catch {}
    clearSession();
    toast('已安全退出并吊销登录令牌');
  });

  $('refresh-btn').addEventListener('click', async () => {
    const btn = $('refresh-btn');
    btn.disabled = true;
    try {
      await loadAllData();
      renderCurrentView();
      toast('数据库最新记录已同步');
    } catch (err) {
      toast(err.message, true);
    } finally {
      btn.disabled = false;
    }
  });

  $('quick-export-csv').addEventListener('click', () => {
    const v = activeView();
    const scope = ['test', 'game', 'feedback'].includes(v) ? v : 'all';
    triggerExport('csv', scope);
  });

  $('theme-toggle').addEventListener('click', toggleTheme);
  $('auth-theme-toggle').addEventListener('click', toggleTheme);

  $('global-search').addEventListener('input', (e) => {
    state.search = e.target.value;
    const v = activeView();
    if (['test', 'game', 'feedback', 'users'].includes(v)) renderRecordsView(v);
  });

  $('drawer-close').addEventListener('click', closeDrawer);
  $('drawer-backdrop').addEventListener('click', closeDrawer);

  // 移动端侧边栏抽屉
  const closeMobileNav = () => {
    $('sidebar').classList.remove('is-open');
    $('sidebar-backdrop').hidden = true;
  };
  $('sidebar-open').addEventListener('click', () => {
    $('sidebar').classList.add('is-open');
    $('sidebar-backdrop').hidden = false;
  });
  $('sidebar-close').addEventListener('click', closeMobileNav);
  $('sidebar-backdrop').addEventListener('click', closeMobileNav);
  $('side-nav').addEventListener('click', (e) => {
    if (e.target.closest('a')) closeMobileNav();
  });

  window.addEventListener('hashchange', () => {
    state.batchMode = false;
    state.selectedKeys.clear();
    if (state.token) renderCurrentView();
  });

  // 键盘快捷键：/ 聚焦搜索，Esc 关闭抽屉
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeDrawer();
    if (e.key === '/' && !['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) {
      const s = $('global-search');
      if (s && !$('global-search-wrap').hidden && !$('app-shell').hidden) {
        e.preventDefault();
        s.focus();
      }
    }
  });

  // 页面启动：探测健康状态 + 自动恢复会话
  probeHealth();
  try {
    const savedToken = sessionStorage.getItem(SESSION_TOKEN_KEY);
    const savedUser = sessionStorage.getItem(SESSION_USER_KEY) || 'admin';
    if (savedToken) {
      state.token = savedToken;
      state.username = savedUser;
      enterWorkbench().catch(() => clearSession());
    }
  } catch {}
})();

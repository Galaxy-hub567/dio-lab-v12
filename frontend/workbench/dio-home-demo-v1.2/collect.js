/* =========================================================================
   D.I.O Lab v1.2 — 匿名科研数据与治理工作台（全功能交互控制引擎）
   ========================================================================= */
(function () {
  'use strict';

  const DEFAULT_VERSION = 'v1.2';
  const SESSION_TOKEN_KEY = 'dio.admin.token.v1.2';
  const SESSION_USER_KEY = 'dio.admin.user.v1.2';
  let currentAppVersion = DEFAULT_VERSION;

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
    grid_span: '空间矩阵回溯 (Cogmed)',
    digit_span: '逆序数字序列 (Cogmed)',
    flanker: '候鸟定向追踪 (Lumosity)',
    speed_match: '极速符号匹配 (Lumosity)',
    rule_switch: '双轨规则切换 (Lumosity)',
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
    export_sav: { label: '导出 SPSS (.sav)', pill: 'pill-mint' },
    export_codebook: { label: '导出科研字典', pill: 'pill-sky' },
    update_feedback: { label: '反馈工单更新', pill: 'pill-sun' },
    delete_record: { label: '删除单条记录', pill: 'pill-coral' },
    batch_delete: { label: '批量删除记录', pill: 'pill-coral' },
    retention_cleanup: { label: '180 天留存清理', pill: 'pill-coral' },
    change_password: { label: '修改管理员密码', pill: 'pill-sun' },
    catalog_create: { label: '新建资源草稿', pill: 'pill-sky' },
    catalog_update: { label: '编辑资源内容', pill: 'pill-sun' },
    catalog_publish: { label: '发布资源上线', pill: 'pill-mint' },
    catalog_unpublish: { label: '下架资源归档', pill: 'pill-stone' },
    game_create: { label: '新建认知游戏', pill: 'pill-sky' },
    game_update: { label: '编辑游戏配置', pill: 'pill-sun' },
    game_publish: { label: '发布游戏上线', pill: 'pill-mint' },
    game_unpublish: { label: '下架游戏归档', pill: 'pill-stone' },
    game_import: { label: '导入游戏包', pill: 'pill-mint' },
  };
  const CATALOG_TYPE_LABELS = {
    blog: { label: '博客文章', pill: 'pill-mint' },
    video: { label: '视频', pill: 'pill-sky' },
    podcast: { label: '播客', pill: 'pill-sky' },
    community: { label: '社区', pill: 'pill-sun' },
    app: { label: '外部应用', pill: 'pill-coral' },
    book: { label: '书籍', pill: 'pill-stone' },
  };
  const CATALOG_STATUS_LABELS = {
    published: { label: '已发布', pill: 'pill-mint' },
    draft: { label: '草稿', pill: 'pill-sun' },
    archived: { label: '已下架', pill: 'pill-stone' },
  };
  const CATALOG_AGE_OPTS = [
    ['young', '幼儿 (3-12)'],
    ['youth', '青少年 (13-17)'],
    ['adult', '成人 (18-59)'],
    ['senior', '老年 (60+)'],
  ];
  const CATALOG_SCENE_OPTS = [
    ['intro', '入门科普'],
    ['eval', '评估与准备'],
    ['daily', '日常策略'],
    ['support', '工具与支持'],
  ];
  const COVER_PRESETS = [
    ['', '自动按分类使用默认水彩封面'],
    ['/workbench/dio-home-demo-v1.2/assets/card-art/items/podcast-ihave.webp', '播客水彩 · 默认播客'],
    ['/workbench/dio-home-demo-v1.2/assets/card-art/items/podcast-grow.webp', '播客水彩 · 共同成长'],
    ['/workbench/dio-home-demo-v1.2/assets/card-art/items/video-what.webp', '视频水彩 · 入门视频'],
    ['/workbench/dio-home-demo-v1.2/assets/card-art/items/video-neuro.webp', '视频水彩 · 神经科学'],
    ['/workbench/dio-home-demo-v1.2/assets/card-art/items/reddit-adhd.webp', '社区水彩 · 同伴社区'],
    ['/workbench/dio-home-demo-v1.2/assets/card-art/items/forest.webp', '应用水彩 · 专注工具'],
    ['/workbench/dio-home-demo-v1.2/assets/card-art/items/book-adhd20.webp', '书籍水彩 · 延伸阅读'],
    ['/workbench/dio-home-demo-v1.2/assets/card-art/items/blog-intro.webp', '博客水彩 · 入门科普'],
    ['/workbench/dio-home-demo-v1.2/assets/card-art/items/blog-eval.webp', '博客水彩 · 评估指南'],
    ['/workbench/dio-home-demo-v1.2/assets/card-art/items/blog-daily.webp', '博客水彩 · 日常策略'],
  ];
  const FREQ_PILLS = ['pill-stone', 'pill-sky', 'pill-mint', 'pill-sun', 'pill-coral', 'pill-stone'];

  const state = {
    token: '',
    username: 'admin',
    records: [],
    total: 0,
    analytics: null,
    psychometrics: null,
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
    catalogItems: [],
    catalogTotal: 0,
    catalogStatusCounts: { draft: 0, published: 0, archived: 0 },
    catalogTypeFilter: 'all',
    catalogStatusFilter: 'all',
    catalogQuery: '',
    catalogLoading: false,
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

  async function loadCatalogList() {
    state.catalogLoading = true;
    try {
      const qs = new URLSearchParams({
        type: state.catalogTypeFilter,
        status: state.catalogStatusFilter,
        q: state.catalogQuery.trim(),
        limit: '100',
        offset: '0',
      });
      const res = await api('admin/catalog/items?' + qs.toString());
      state.catalogItems = res.items || [];
      state.catalogTotal = res.total || 0;
      state.catalogStatusCounts = res.statusCounts || { draft: 0, published: 0, archived: 0 };
      updateSidebarBadges();
    } finally {
      state.catalogLoading = false;
    }
  }

  async function loadAllData() {
    const [listRes, analyticsRes, psychoRes, auditRes, catRes, gameDefRes] = await Promise.all([
      api('admin?appVersion=' + encodeURIComponent(currentAppVersion)),
      api('admin/analytics?appVersion=' + encodeURIComponent(currentAppVersion)),
      api('admin/psychometrics?appVersion=' + encodeURIComponent(currentAppVersion)).catch(() => null),
      api('admin/audit-logs?limit=50'),
      api('admin/catalog/items?limit=100&offset=0'),
      api('admin/games?status=all').catch(() => ({ items: [], statusCounts: { published: 0, draft: 0, archived: 0 } })),
    ]);
    state.records = listRes.items || [];
    state.total = listRes.total || 0;
    state.analytics = analyticsRes;
    state.psychometrics = psychoRes;
    state.auditLogs = auditRes.items || [];
    state.catalogItems = catRes.items || [];
    state.catalogTotal = catRes.total || 0;
    state.catalogStatusCounts = catRes.statusCounts || { draft: 0, published: 0, archived: 0 };
    state.gameDefs = gameDefRes.items || [];
    state.gameStatusCounts = gameDefRes.statusCounts || { published: 0, draft: 0, archived: 0 };
    updateSidebarBadges();
  }

  function updateSidebarBadges() {
    const kpi = state.analytics?.kpi;
    if (!kpi) return;
    const catTotal =
      (state.catalogStatusCounts.published || 0) +
      (state.catalogStatusCounts.draft || 0) +
      (state.catalogStatusCounts.archived || 0);
    const map = {
      catalog: catTotal,
      games: (state.gameDefs || []).length,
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
    return ['overview', 'catalog', 'games', 'test', 'game', 'feedback', 'users', 'system'].includes(h) ? h : 'overview';
  }

  const VIEW_META = {
    overview: ['数据总览', '全站四年龄分区科研统计、14 天采集趋势与认知小游戏汇总'],
    catalog: ['动态资源中心管理', '在线新建、编辑、发布与下架博客文章、视频播客、社区、外部应用与书籍（实时生效）'],
    games: ['认知训练游戏库与动态导入', '参考 Cogmed × Lumosity 范式，支持一键导入扩展游戏包或上传自定义 JSON 游戏定义'],
    test: ['测试答卷档案', '查看分年龄 12 题研究答卷与「未上传」完成状态记录'],
    game: ['专注小游戏记录', '舒尔特方格、红绿灯反应、记忆翻牌、颜色干扰、呼吸气泡及 Cogmed/Lumosity 扩展训练表现'],
    feedback: ['站内反馈工单', '匿名用户纠错、资源推荐与隐私建议处理工作流'],
    users: ['匿名主体档案', '按 HMAC-SHA256 匿名编号纵览同一浏览器的全周期轨迹'],
    system: ['数据库与治理中心', '实时 10 表结构探针、CSV/JSON 科研导出、180 天留存清理与操作审计'],
  };

  function renderCurrentView() {
    const view = activeView();
    const [title, sub] = VIEW_META[view];
    $('view-title').textContent = title;
    $('view-subtitle').textContent = sub;

    document.querySelectorAll('#side-nav .nav-item').forEach((a) => {
      a.classList.toggle('is-active', a.dataset.view === view);
    });

    $('global-search-wrap').hidden = view === 'overview' || view === 'system' || view === 'catalog' || view === 'games';
    $('view-overview').hidden = view !== 'overview';
    $('view-catalog').hidden = view !== 'catalog';
    $('view-games').hidden = view !== 'games';
    $('view-records').hidden = !['test', 'game', 'feedback', 'users'].includes(view);
    $('view-system').hidden = view !== 'system';

    if (view === 'overview') renderOverview();
    else if (view === 'catalog') renderCatalogView();
    else if (view === 'games') renderGamesView();
    else if (view === 'system') renderSystemView();
    else renderRecordsView(view);
  }

  /* ---------------- 视图 1.5：Cogmed × Lumosity 游戏库与动态导入 ---------------- */
  const SAMPLE_IMPORT_JSON = JSON.stringify({
    overwrite: true,
    autoPublish: true,
    games: [
      {
        code: 'custom_nback_focus',
        name: '自定义 · 专注 N-Back 挑战',
        emoji: '🔥',
        domain: 'working_memory',
        inspiration: 'custom',
        engineType: 'speed_match',
        tagline: '通过后端 JSON 一键导入的自定义 N-Back 训练任务',
        howToPlay: '判断当前符号与前 2 张是否一致，训练持续注意与工作记忆更新。',
        scientificRationale: '基于 Lumosity Speed Match / Cogmed 工作记忆更新范式参数化配置。',
        targetAges: ['youth', 'adult'],
        ageConfig: {
          youth: { nBack: 2, limitSeconds: 45, symbolCount: 5 },
          adult: { nBack: 2, limitSeconds: 60, symbolCount: 6 },
        },
        scoringSchema: { primaryMetric: 'score', direction: 'higher_better', unit: '分' },
        sortOrder: 40,
      },
    ],
  }, null, 2);

  function renderGamesView() {
    const root = $('view-games');
    root.replaceChildren();
    const defs = state.gameDefs || [];
    const sc = state.gameStatusCounts || { published: 0, draft: 0, archived: 0 };

    const topCard = el('div', 'panel-card');
    topCard.innerHTML = `
      <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:12px;margin-bottom:14px">
        <div>
          <h2 style="margin:0 0 4px;font-size:17px">Cogmed × Lumosity 动态游戏库（共 ${defs.length} 款）</h2>
          <p style="margin:0;font-size:13px;color:var(--muted)">已上线 ${sc.published} · 草稿 ${sc.draft} · 已下架 ${sc.archived} —— 任何导入并发布的游戏会立即在「认知训练实验室」可玩并写入数据库！</p>
        </div>
        <div style="display:flex;flex-wrap:wrap;gap:8px">
          <a href="game/cog-lab.html" target="_blank" class="btn btn-primary btn-sm">打开认知训练实验室试玩 →</a>
          <button type="button" id="btn-export-games" class="btn btn-outline btn-sm">导出游戏包 JSON</button>
        </div>
      </div>
      <div style="display:flex;flex-wrap:wrap;gap:8px;padding-top:12px;border-top:1px solid var(--border)">
        <button type="button" class="btn btn-outline btn-sm" data-pack="cogmed_advanced">+ 一键导入 Cogmed 进阶包（5×5 逆序星阵 / 极速倒背）</button>
        <button type="button" class="btn btn-outline btn-sm" data-pack="lumosity_advanced">+ 一键导入 Lumosity 进阶包（2-Back 闪电战 / 高冲突领航）</button>
        <button type="button" class="btn btn-outline btn-sm" data-pack="all_presets">+ 一键导入全部进阶扩展包</button>
      </div>
    `;
    root.appendChild(topCard);

    topCard.querySelector('#btn-export-games').addEventListener('click', async () => {
      try {
        const res = await fetch('/api/dio-data/admin/games/export', { headers: { Authorization: 'Bearer ' + state.token }, cache: 'no-store' });
        if (!res.ok) throw new Error('导出失败');
        const blob = await res.blob();
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'dio_games_pack_v1.json';
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(url);
        toast('已导出全部游戏定义 JSON 包');
      } catch (err) {
        toast(err.message, true);
      }
    });

    topCard.querySelectorAll('[data-pack]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        btn.disabled = true;
        try {
          const res = await api('admin/games/import', {
            method: 'POST',
            body: { presetPack: btn.dataset.pack, overwrite: false, autoPublish: true },
          });
          await loadAllData();
          renderGamesView();
          toast(`扩展包导入完成：新增 ${res.createdCount} 款，跳过已存在 ${res.skippedCount} 款！`);
        } catch (err) {
          toast(err.message, true);
        } finally {
          btn.disabled = false;
        }
      });
    });

    // 自定义 JSON 导入卡片
    const importCard = el('div', 'panel-card');
    importCard.style.marginTop = '16px';
    importCard.innerHTML = `
      <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px;margin-bottom:10px">
        <div>
          <h3 style="margin:0 0 2px;font-size:15px">自定义 JSON 游戏导入器</h3>
          <p style="margin:0;font-size:12.5px;color:var(--muted)">支持选择本地 <code>.json</code> 游戏包或直接编辑下方 JSON，绑定 <code>grid_span / digit_span / flanker / speed_match / rule_switch / custom_metrics</code> 任意引擎模板。</p>
        </div>
        <label class="btn btn-outline btn-sm" style="cursor:pointer">
          选择 .json 文件
          <input type="file" id="game-json-file" accept="application/json,.json" hidden />
        </label>
      </div>
      <textarea id="game-import-json" rows="9" style="width:100%;font-family:ui-monospace,Consolas,monospace;font-size:12px;padding:10px;border-radius:10px;border:1px solid var(--border);background:var(--bg);color:var(--ink)"></textarea>
      <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px;margin-top:10px">
        <span style="font-size:12px;color:var(--muted)">导入采用幂等事务，并写入审计日志（<code>game_import</code>）。</span>
        <button type="button" id="btn-run-json-import" class="btn btn-primary btn-sm">校验并导入到后端游戏库</button>
      </div>
    `;
    root.appendChild(importCard);
    const ta = importCard.querySelector('#game-import-json');
    ta.value = SAMPLE_IMPORT_JSON;

    importCard.querySelector('#game-json-file').addEventListener('change', async (e) => {
      const f = e.target.files?.[0];
      if (!f) return;
      ta.value = await f.text();
      toast(`已载入文件 ${f.name}，点击「校验并导入」即可入库`);
    });

    importCard.querySelector('#btn-run-json-import').addEventListener('click', async () => {
      try {
        const parsed = JSON.parse(ta.value);
        const body = Array.isArray(parsed) ? { games: parsed, overwrite: true, autoPublish: true } : parsed;
        const res = await api('admin/games/import', { method: 'POST', body });
        await loadAllData();
        renderGamesView();
        toast(`JSON 导入成功：新增 ${res.createdCount} · 更新 ${res.updatedCount} · 跳过 ${res.skippedCount}`);
      } catch (err) {
        toast('导入失败：' + (err?.message || err), true);
      }
    });

    // 已注册游戏清单表格
    const listCard = el('div', 'panel-card');
    listCard.style.marginTop = '16px';
    const inspTag = { cogmed: 'pill-sky', lumosity: 'pill-sun', custom: 'pill-coral', dio_core: 'pill-mint' };
    listCard.innerHTML = `
      <h3 style="margin:0 0 12px;font-size:15px">数据库已注册游戏清单（<code>game_definitions</code>）</h3>
      <div style="overflow-x:auto">
        <table style="width:100%;border-collapse:collapse;font-size:13px">
          <thead>
            <tr style="text-align:left;border-bottom:1px solid var(--border);color:var(--muted)">
              <th style="padding:8px">游戏</th>
              <th style="padding:8px">编码 / 引擎</th>
              <th style="padding:8px">来源范式</th>
              <th style="padding:8px">状态</th>
              <th style="padding:8px;text-align:right">操作</th>
            </tr>
          </thead>
          <tbody id="games-tbody"></tbody>
        </table>
      </div>
    `;
    root.appendChild(listCard);
    const tbody = listCard.querySelector('#games-tbody');
    defs.forEach((g) => {
      const tr = document.createElement('tr');
      tr.style.borderBottom = '1px solid var(--border)';
      const stMeta = CATALOG_STATUS_LABELS[g.status] || { label: g.status, pill: 'pill-stone' };
      tr.innerHTML = `
        <td style="padding:10px 8px"><strong>${g.emoji || '🧠'} ${g.name}</strong><div style="font-size:12px;color:var(--muted)">${g.tagline || ''}</div></td>
        <td style="padding:10px 8px"><code>${g.code}</code><div style="font-size:11.5px;color:var(--muted)">${g.engineType}</div></td>
        <td style="padding:10px 8px"><span class="pill ${inspTag[g.inspiration] || 'pill-stone'}">${g.inspiration}</span></td>
        <td style="padding:10px 8px"><span class="pill ${stMeta.pill}">${stMeta.label}</span></td>
        <td style="padding:10px 8px;text-align:right;white-space:nowrap">
          <a href="game/cog-lab.html?game=${encodeURIComponent(g.code)}" target="_blank" class="btn btn-outline btn-sm" style="margin-right:6px">试玩</a>
          <button type="button" class="btn btn-outline btn-sm" data-toggle="${g.id}" data-status="${g.status}">${g.status === 'published' ? '下架' : '发布'}</button>
        </td>
      `;
      tr.querySelector('[data-toggle]').addEventListener('click', async () => {
        const ep = g.status === 'published' ? `admin/games/${g.id}/unpublish` : `admin/games/${g.id}/publish`;
        try {
          await api(ep, { method: 'POST' });
          await loadAllData();
          renderGamesView();
          toast(g.status === 'published' ? `已下架 ${g.name}` : `已发布上线 ${g.name}`);
        } catch (err) {
          toast(err.message, true);
        }
      });
      tbody.appendChild(tr);
    });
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

    // 1.5 心理测量信效度与多层次效度分层（v1.4.0 SPSS 科研质控卡片）
    const psy = state.psychometrics;
    if (psy && psy.validityFunnel) {
      const psyPanel = el('section', 'panel');
      psyPanel.style.marginBottom = '18px';
      const ph = el('div', 'panel-head');
      const phL = el('div');
      phL.append(
        el('h2', '', '心理测量信效度与多层次效度分层（SPSS 科研质控 · v1.4）'),
        el('p', '', psy.methodologyNote || '自动将 5=不确定 标为 SPSS 离散用户缺失值，核心 10 题与情绪 2 题分离计分'),
      );
      const phBtns = el('div', 'cms-row-actions');
      [
        ['sav', 'test_wide', '答卷宽表 .sav'],
        ['sav', 'game_wide', '游戏宽表 .sav'],
        ['sav', 'subject_panel', '主体面板 .sav'],
        ['codebook', 'test_wide', '数据字典 + .sps'],
      ].forEach(([fmt, sc, label]) => {
        const b = el('button', fmt === 'sav' && sc === 'test_wide' ? 'btn btn-primary btn-xs' : 'btn btn-outline btn-xs', label);
        b.type = 'button';
        b.addEventListener('click', () => triggerExport(fmt, sc, 'all'));
        phBtns.append(b);
      });
      ph.append(phL, phBtns);
      psyPanel.append(ph);

      const tf = psy.validityFunnel.tests || {};
      const gf = psy.validityFunnel.games || {};
      const rel = psy.scaleReliability || {};
      const alphaTxt = rel.coreCronbachAlpha != null ? String(rel.coreCronbachAlpha) : `样本不足 (N=${rel.listwiseCoreN || 0})`;
      const sbTxt = rel.splitHalfSpearmanBrown != null ? String(rel.splitHalfSpearmanBrown) : `样本不足 (N=${rel.listwiseCoreN || 0})`;

      const pGrid = el('dl', 'metrics-grid');
      pGrid.style.marginBottom = '12px';
      [
        ['答卷 Tier 1 核心样本', `${tf.tier1 || 0} 份 (${tf.tier1Pct || 0}%)`],
        ['答卷 Tier 2 敏感性复核', `${tf.tier2 || 0} 份 (${tf.tier2Pct || 0}%)`],
        ['答卷 Tier 3 质控排除', `${tf.tier3 || 0} 份 (${tf.tier3Pct || 0}%)`],
        ['核心 10 题 Cronbach\'s α', alphaTxt],
        ['折半信度 Spearman-Brown', sbTxt],
        ['游戏 Tier 1+2 有效局', `${(gf.tier1 || 0) + (gf.tier2 || 0)} / ${gf.total || 0} 局`],
      ].forEach(([k, v]) => {
        const box = el('div', 'metric-box');
        box.append(el('dt', '', k), el('dd', '', v));
        pGrid.append(box);
      });
      psyPanel.append(pGrid);

      const subRow = el('div', 'col-pills');
      (rel.subscales || []).forEach((s) => {
        const metricName = s.recommendedMetric === 'spearman_brown' ? 'SB' : 'α';
        const vStr = s.recommendedValue != null ? `${metricName}=${s.recommendedValue}` : `N=${s.validN}`;
        const mStr = s.mean != null ? `均分 ${s.mean}` : '无有效分';
        subRow.append(el('span', 'col-pill', `${s.title}(${s.itemCount}题)：${mStr} · ${vStr}`));
      });
      psyPanel.append(subRow);
      root.append(psyPanel);
    }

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

    if (rec.validity && rec.validity.tier) {
      const vPill = rec.validity.tier === 1 ? 'pill-mint' : rec.validity.tier === 2 ? 'pill-sun' : 'pill-coral';
      const vShort = rec.validity.tier === 1 ? 'Tier 1 核心' : rec.validity.tier === 2 ? 'Tier 2 复核' : 'Tier 3 排除';
      const flagTxt = (rec.validity.flags || []).length ? ` · ${rec.validity.flags.join(',')}` : '';
      const badge = el('span', `pill ${vPill}`, vShort + flagTxt);
      badge.title = rec.validity.tierLabel || vShort;
      meta.append(badge);
    }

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
        return {
          difficulty: `${(d.phases || []).filter(Boolean).join('–')} 秒 · ${d.rounds} 轮`,
          fields: [
            ['完成轮数', `${m.rounds} 轮`],
            ['累计练习', `${m.practiceSeconds} 秒`],
          ],
        };
      case 'grid_span':
      case 'digit_span':
        return {
          difficulty: `起始广度 ${d.startSpan || 3} · ${d.trials || 8} 轮${d.reverse ? ' · 逆序' : ''}`,
          fields: [
            ['最高广度', `${m.maxSpan ?? '—'}`],
            ['正确率', `${m.accuracy ?? '—'}%`],
            ['平均反应', m.avgResponseMs != null ? `${m.avgResponseMs} ms` : '—'],
          ],
        };
      case 'flanker':
        return {
          difficulty: `${d.trials || 24} 轮 · 限时 ${d.stimulusMs || 1500} ms`,
          fields: [
            ['正确率', `${m.accuracy ?? '—'}%`],
            ['侧翼冲突代价', m.flankerEffectMs != null ? `${m.flankerEffectMs} ms` : '—'],
            ['一致/冲突 RT', `${m.congruentRtMs ?? '—'} / ${m.incongruentRtMs ?? '—'} ms`],
          ],
        };
      case 'speed_match':
        return {
          difficulty: `${d.nBack || 1}-Back · ${d.limitSeconds || 45} 秒`,
          fields: [
            ['得分', `${m.score ?? '—'}`],
            ['正确率', `${m.accuracy ?? '—'}%`],
            ['平均反应', m.avgReactionMs != null ? `${m.avgReactionMs} ms` : '—'],
          ],
        };
      case 'rule_switch':
        return {
          difficulty: `${d.trials || 24} 轮 · 双轨规则切换`,
          fields: [
            ['正确率', `${m.accuracy ?? '—'}%`],
            ['切换代价', m.switchCostMs != null ? `${m.switchCostMs} ms` : '—'],
            ['重复/切换 RT', `${m.repeatRtMs ?? '—'} / ${m.switchRtMs ?? '—'} ms`],
          ],
        };
      default:
        return {
          difficulty: JSON.stringify(d || {}).slice(0, 60),
          fields: Object.entries(m || {})
            .filter(([, v]) => typeof v !== 'object')
            .slice(0, 4)
            .map(([k, v]) => [k, String(v)]),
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
        body: { id: rec.id, subject: rec.subject, type: rec.type, appVersion: rec.appVersion || currentAppVersion },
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
          records: targets.map((r) => ({ id: r.id, subject: r.subject, type: r.type, appVersion: r.appVersion || currentAppVersion })),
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

  /* ---------------- 导出 SPSS (.sav) / CSV / JSON / Codebook ---------------- */
  async function triggerExport(format, scope = 'all', validityTier = 'all') {
    try {
      const qs = new URLSearchParams({
        appVersion: currentAppVersion,
        format,
        scope,
        validityTier,
      });
      const res = await fetch(`/api/dio-data/admin/export?${qs.toString()}`, {
        headers: { Authorization: 'Bearer ' + state.token },
        cache: 'no-store',
      });
      if (!res.ok) throw new Error('导出失败，请稍后重试');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      const ext = format === 'codebook' ? 'json' : format;
      a.href = url;
      a.download = `dio_${currentAppVersion}_${scope}_${validityTier}.${ext}`;
      document.body.append(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      const sha = res.headers.get('X-Dataset-SHA256');
      toast(
        format === 'sav'
          ? `已下载原生 SPSS (.sav) 数据集${sha ? ' · SHA256 ' + sha.slice(0, 10) : ''}`
          : `已开始下载 ${format.toUpperCase()} 匿名科研数据集`,
      );
      loadAllData().then(() => {
        if (activeView() === 'system') renderSystemView();
      });
    } catch (err) {
      toast(err.message, true);
    }
  }

  /* ---------------- 视图 5.5：动态资源中心 CMS（新建 / 编辑 / 发布 / 下架） ---------------- */
  async function handleCatalogStatusAction(item, action) {
    const isPub = action === 'publish';
    const label = isPub ? (item.status === 'archived' ? '重新发布' : '发布') : '下架';
    try {
      await api(`admin/catalog/items/${item.id}/${action}`, { method: 'POST' });
      await Promise.all([loadCatalogList(), loadAllData()]);
      renderCatalogView();
      toast(`已${label}「${item.title}」，刷新公开页面即可看到最新生效结果`);
    } catch (err) {
      toast(err.message, true);
    }
  }

  async function openCatalogEditorById(itemId) {
    try {
      const res = await api(`admin/catalog/items/${itemId}`);
      openCatalogEditorDrawer(res.item);
    } catch (err) {
      toast('加载编辑详情失败：' + err.message, true);
    }
  }

  function openCatalogEditorDrawer(existingItem) {
    const isEdit = Boolean(existingItem && existingItem.id);
    const cur = existingItem || {
      key: '',
      type: state.catalogTypeFilter !== 'all' && state.catalogTypeFilter !== 'media' && state.catalogTypeFilter !== 'resource'
        ? state.catalogTypeFilter
        : 'podcast',
      status: 'draft',
      title: '',
      summary: '',
      externalUrl: '',
      platform: '',
      coverImage: '',
      ages: ['adult'],
      scenes: ['daily'],
      blogKind: '成人日常支持',
      author: 'D.I.O 编辑部',
      sourceDate: new Date().toISOString().slice(0, 10).replace(/-/g, '/'),
      bodyHtml: '',
      references: [],
      sortOrder: 10,
    };

    $('drawer-kicker').textContent = isEdit
      ? `${(CATALOG_STATUS_LABELS[cur.status] || CATALOG_STATUS_LABELS.draft).label} · ID #${cur.id}`
      : '新建资源草稿';
    $('drawer-title').textContent = isEdit ? `编辑：${cur.title}` : '新建动态资源 / 博客文章';

    const body = $('drawer-body');
    body.replaceChildren();

    const errBanner = el('p', 'form-error');
    errBanner.hidden = true;
    errBanner.setAttribute('role', 'alert');

    const form = el('form', 'cms-form');
    form.noValidate = true;

    const makeField = (labelText, inputEl, hintText) => {
      const f = el('div', 'cms-field');
      const lbl = el('label', '', labelText);
      f.append(lbl, inputEl);
      if (hintText) f.append(el('span', 'hint', hintText));
      return f;
    };

    // Row 1: key & type
    const row1 = el('div', 'cms-form-row-2');
    const keyInput = el('input');
    keyInput.type = 'text';
    keyInput.value = cur.key || '';
    keyInput.placeholder = '如 podcast-demo-01 或文章 slug';
    keyInput.required = true;
    if (isEdit) {
      keyInput.readOnly = true;
      keyInput.style.opacity = '0.72';
    }

    const typeSel = el('select');
    [
      ['podcast', '播客（视频播客栏目）'],
      ['video', '视频（视频播客栏目）'],
      ['community', '社区（站外社区推荐）'],
      ['app', '外部应用（效率工具推荐）'],
      ['book', '书籍（延伸阅读）'],
      ['blog', '博客文章（站内全文）'],
    ].forEach(([v, l]) => {
      const o = el('option', '', l);
      o.value = v;
      if (v === cur.type) o.selected = true;
      typeSel.append(o);
    });
    row1.append(
      makeField('唯一标识 key *', keyInput, isEdit ? '稳定标识，编辑时锁定不变（兼容旧链接与遥测）' : '2~160 位小写字母/数字/连字符'),
      makeField('资源类别 type *', typeSel, '决定展示栏目与必填字段'),
    );

    // Title & Summary
    const titleInput = el('input');
    titleInput.type = 'text';
    titleInput.value = cur.title || '';
    titleInput.placeholder = '输入纯文本标题（发布时必填）';
    titleInput.required = true;

    const summaryInput = el('textarea');
    summaryInput.rows = 3;
    summaryInput.value = cur.summary || '';
    summaryInput.placeholder = '输入简明纯文本简介（发布时必填）';

    // Ages & Scenes checkboxes
    const buildCheckGroup = (opts, selectedList) => {
      const set = new Set(selectedList || []);
      const wrap = el('div', 'cms-check-group');
      const boxes = [];
      opts.forEach(([val, lbl]) => {
        const chip = el('label', 'cms-check-chip');
        const cb = el('input');
        cb.type = 'checkbox';
        cb.value = val;
        cb.checked = set.has(val);
        boxes.push(cb);
        chip.append(cb, document.createTextNode(lbl));
        wrap.append(chip);
      });
      return { wrap, getValues: () => boxes.filter((b) => b.checked).map((b) => b.value) };
    };
    const agesCtrl = buildCheckGroup(CATALOG_AGE_OPTS, cur.ages);
    const scenesCtrl = buildCheckGroup(CATALOG_SCENE_OPTS, cur.scenes);

    // Cover & Sort order
    const rowCover = el('div', 'cms-form-row-2');
    const coverWrap = el('div', 'cms-field');
    const coverPresetSel = el('select');
    COVER_PRESETS.forEach(([v, l]) => {
      const o = el('option', '', l);
      o.value = v;
      coverPresetSel.append(o);
    });
    const coverInput = el('input');
    coverInput.type = 'text';
    coverInput.value = cur.coverImage || '';
    coverInput.placeholder = '留空则自动使用默认水彩封面';
    coverPresetSel.addEventListener('change', () => {
      coverInput.value = coverPresetSel.value;
    });
    coverWrap.append(
      el('label', '', '封面路径 coverImage'),
      coverPresetSel,
      coverInput,
      el('span', 'hint', '支持本地资产路径 assets/...；清空将恢复默认封面'),
    );

    const sortInput = el('input');
    sortInput.type = 'number';
    sortInput.value = String(cur.sortOrder ?? 10);
    rowCover.append(coverWrap, makeField('栏目内排序 sortOrder', sortInput, '数值越小越靠前（新内容默认 10 置顶）'));

    // External Resource fields container
    const extBox = el('div', 'cms-form');
    const extRow = el('div', 'cms-form-row-2');
    const extUrlInput = el('input');
    extUrlInput.type = 'url';
    extUrlInput.value = cur.externalUrl || '';
    extUrlInput.placeholder = 'https://...（发布时必填）';

    const platformInput = el('input');
    platformInput.type = 'text';
    platformInput.value = cur.platform || '';
    platformInput.placeholder = '如 Spotify / YouTube / Reddit / App Store';
    extRow.append(
      makeField('外部目标链接 externalUrl *', extUrlInput, '必须是有效的 http:// 或 https:// 网址'),
      makeField('平台标签 platform', platformInput, '展示在卡片底部标签栏'),
    );
    extBox.append(extRow);

    // Blog Article fields container
    const blogBox = el('div', 'cms-form');
    const blogMetaRow = el('div', 'cms-form-row-2');
    const blogKindInput = el('input');
    blogKindInput.type = 'text';
    blogKindInput.value = cur.blogKind || '';
    blogKindInput.placeholder = '如 评估与诊断 / 成人日常支持 / 概念与术语';

    const authorInput = el('input');
    authorInput.type = 'text';
    authorInput.value = cur.author || '';
    authorInput.placeholder = '如 Tessa Lin / D.I.O 编辑部';
    blogMetaRow.append(makeField('博客分类 blogKind', blogKindInput), makeField('署名作者 author', authorInput));

    const sourceDateInput = el('input');
    sourceDateInput.type = 'text';
    sourceDateInput.value = cur.sourceDate || '';
    sourceDateInput.placeholder = '如 2026/12/10（独立于本站发布时间）';

    const bodyHtmlInput = el('textarea');
    bodyHtmlInput.rows = 10;
    bodyHtmlInput.value = cur.bodyHtml || '';
    bodyHtmlInput.placeholder = '<h2>小节标题</h2>\n<p>正文段落内容…</p>';

    // Structured references editor
    const refSection = el('div', 'cms-field');
    refSection.append(el('label', '', '参考文献 references（结构化标题与链接）'));
    const refRowsWrap = el('div');
    const refRowCtrls = [];
    const addRefRow = (refObj) => {
      const r = el('div', 'cms-ref-row');
      const tIn = el('input');
      tIn.type = 'text';
      tIn.placeholder = '资料名称（如 NIMH · ADHD 概览）';
      tIn.value = refObj?.title || '';
      const uIn = el('input');
      uIn.type = 'url';
      uIn.placeholder = 'https://...';
      uIn.value = refObj?.url || '';
      const rmBtn = el('button', 'btn btn-danger-outline btn-xs', '删');
      rmBtn.type = 'button';
      const entry = { row: r, tIn, uIn };
      refRowCtrls.push(entry);
      rmBtn.addEventListener('click', () => {
        const idx = refRowCtrls.indexOf(entry);
        if (idx >= 0) refRowCtrls.splice(idx, 1);
        r.remove();
      });
      r.append(tIn, uIn, rmBtn);
      refRowsWrap.append(r);
    };
    (cur.references || []).forEach(addRefRow);
    const addRefBtn = el('button', 'btn btn-outline btn-xs', '+ 添加一条参考文献');
    addRefBtn.type = 'button';
    addRefBtn.style.justifySelf = 'start';
    addRefBtn.style.marginTop = '6px';
    addRefBtn.addEventListener('click', () => addRefRow({ title: '', url: '' }));
    refSection.append(refRowsWrap, addRefBtn);

    blogBox.append(
      blogMetaRow,
      makeField('原站发布日期 sourceDate', sourceDateInput, '与数据库 published_at 分开记录'),
      makeField('博客正文 HTML *', bodyHtmlInput, '服务端保存时自动使用 nh3 白名单净化（保留段落/标题/列表/表格/本地图片，剥离脚本）'),
      refSection,
    );

    const syncTypeVisibility = () => {
      const isBlog = typeSel.value === 'blog';
      blogBox.hidden = !isBlog;
      extBox.hidden = isBlog;
    };
    typeSel.addEventListener('change', syncTypeVisibility);
    syncTypeVisibility();

    // Action buttons
    const actionsBar = el('div', 'cms-drawer-actions');
    const saveBtn = el('button', 'btn btn-outline btn-sm', isEdit ? '保存修改' : '保存为草稿');
    saveBtn.type = 'button';
    const savePubBtn = el('button', 'btn btn-primary btn-sm', cur.status === 'published' ? '保存并更新线上' : '保存并发布上线');
    savePubBtn.type = 'button';
    const cancelBtn = el('button', 'btn btn-outline btn-sm', '取消');
    cancelBtn.type = 'button';
    cancelBtn.addEventListener('click', closeDrawer);
    actionsBar.append(savePubBtn, saveBtn, cancelBtn);

    const collectPayload = () => {
      const isBlog = typeSel.value === 'blog';
      const refs = [];
      refRowCtrls.forEach(({ tIn, uIn }) => {
        const t = tIn.value.trim();
        const u = uIn.value.trim();
        if (t || u) refs.push({ title: t, url: u });
      });
      const base = {
        type: typeSel.value,
        title: titleInput.value.trim(),
        summary: summaryInput.value.trim(),
        ages: agesCtrl.getValues(),
        scenes: scenesCtrl.getValues(),
        coverImage: coverInput.value.trim() ? coverInput.value.trim() : null,
        sortOrder: Number.isFinite(Number(sortInput.value)) ? parseInt(sortInput.value, 10) : 10,
      };
      if (isBlog) {
        base.externalUrl = null;
        base.platform = 'D.I.O 专栏';
        base.blogKind = blogKindInput.value.trim() || null;
        base.author = authorInput.value.trim() || null;
        base.sourceDate = sourceDateInput.value.trim() || null;
        base.bodyHtml = bodyHtmlInput.value;
        base.references = refs;
      } else {
        base.externalUrl = extUrlInput.value.trim() || null;
        base.platform = platformInput.value.trim() || null;
        base.blogKind = null;
        base.author = null;
        base.sourceDate = null;
        base.bodyHtml = null;
        base.references = [];
      }
      if (!isEdit) base.key = keyInput.value.trim();
      return base;
    };

    const submitEditor = async (publishAfter) => {
      errBanner.hidden = true;
      saveBtn.disabled = true;
      savePubBtn.disabled = true;
      try {
        const payload = collectPayload();
        let savedItem;
        if (isEdit) {
          const res = await api(`admin/catalog/items/${cur.id}`, { method: 'PATCH', body: payload });
          savedItem = res.item;
        } else {
          const res = await api('admin/catalog/items', { method: 'POST', body: payload });
          savedItem = res.item;
        }
        if (publishAfter) {
          const pubRes = await api(`admin/catalog/items/${savedItem.id}/publish`, { method: 'POST' });
          savedItem = pubRes.item;
        }
        await Promise.all([loadCatalogList(), loadAllData()]);
        renderCatalogView();
        closeDrawer();
        toast(
          publishAfter
            ? `已保存并发布「${savedItem.title}」，刷新资源中心即可查看`
            : `已保存「${savedItem.title}」（状态：${(CATALOG_STATUS_LABELS[savedItem.status] || {}).label || savedItem.status}）`,
        );
      } catch (err) {
        errBanner.textContent = err.message;
        errBanner.hidden = false;
        body.scrollTo({ top: 0, behavior: 'smooth' });
        toast(err.message, true);
      } finally {
        saveBtn.disabled = false;
        savePubBtn.disabled = false;
      }
    };

    saveBtn.addEventListener('click', () => submitEditor(false));
    savePubBtn.addEventListener('click', () => submitEditor(true));

    form.append(
      errBanner,
      row1,
      makeField('标题 title *', titleInput),
      makeField('短简介 summary *', summaryInput),
      makeField('适用年龄段 ages *', agesCtrl.wrap),
      makeField('阅读/使用场景 scenes *', scenesCtrl.wrap),
      extBox,
      blogBox,
      rowCover,
      actionsBar,
    );
    body.append(form);

    $('drawer-backdrop').hidden = false;
    $('detail-drawer').hidden = false;
  }

  function renderCatalogView() {
    const root = $('view-catalog');
    root.replaceChildren();

    const sc = state.catalogStatusCounts || { draft: 0, published: 0, archived: 0 };
    const totalAll = (sc.published || 0) + (sc.draft || 0) + (sc.archived || 0);

    const panel = el('section', 'panel');
    const head = el('div', 'panel-head');
    const hLeft = el('div');
    hLeft.append(
      el('h2', '', '动态资源中心与博客内容库（catalog_items）'),
      el('p', '', '新建草稿不会立即公开；发布或编辑已发布内容后，刷新公开资源中心或博客页面立即生效'),
    );
    const hRight = el('div', 'cms-row-actions');
    const openSite = el('a', 'btn btn-outline btn-sm', '打开访客资源中心 ↗');
    openSite.href = 'resources.html';
    openSite.target = '_blank';
    openSite.rel = 'noopener noreferrer';
    const newBtn = el('button', 'btn btn-primary btn-sm', '+ 新建资源 / 博客');
    newBtn.type = 'button';
    newBtn.addEventListener('click', () => openCatalogEditorDrawer(null));
    hRight.append(openSite, newBtn);
    head.append(hLeft, hRight);
    panel.append(head);

    // Toolbar: Status tabs + Type filter + Search
    const toolbar = el('div', 'cms-toolbar');
    const statusTabs = el('div', 'cms-status-tabs');
    [
      ['all', `全部 (${totalAll})`],
      ['published', `已发布 (${sc.published || 0})`],
      ['draft', `草稿 (${sc.draft || 0})`],
      ['archived', `已下架 (${sc.archived || 0})`],
    ].forEach(([st, lbl]) => {
      const b = el('button', 'cms-tab-btn' + (state.catalogStatusFilter === st ? ' is-active' : ''), lbl);
      b.type = 'button';
      b.addEventListener('click', async () => {
        state.catalogStatusFilter = st;
        await loadCatalogList();
        renderCatalogView();
      });
      statusTabs.append(b);
    });

    const filters = el('div', 'cms-filters');
    const typeSel = el('select');
    [
      ['all', '全部类别'],
      ['blog', '博客文章 (blog)'],
      ['media', '视频播客 (video+podcast)'],
      ['video', '仅视频 (video)'],
      ['podcast', '仅播客 (podcast)'],
      ['community', '社区推荐 (community)'],
      ['app', '外部应用 (app)'],
      ['book', '书籍阅读 (book)'],
    ].forEach(([v, l]) => {
      const o = el('option', '', l);
      o.value = v;
      if (v === state.catalogTypeFilter) o.selected = true;
      typeSel.append(o);
    });
    typeSel.addEventListener('change', async () => {
      state.catalogTypeFilter = typeSel.value;
      await loadCatalogList();
      renderCatalogView();
    });

    const qInput = el('input');
    qInput.type = 'search';
    qInput.value = state.catalogQuery;
    qInput.placeholder = '按标题、key、平台或正文搜索…';
    const qBtn = el('button', 'btn btn-outline btn-sm', '筛选');
    qBtn.type = 'button';
    const runSearch = async () => {
      state.catalogQuery = qInput.value;
      await loadCatalogList();
      renderCatalogView();
    };
    qBtn.addEventListener('click', runSearch);
    qInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        runSearch();
      }
    });
    filters.append(typeSel, qInput, qBtn);
    toolbar.append(statusTabs, filters);
    panel.append(toolbar);

    // Table list
    if (!state.catalogItems.length) {
      panel.append(el('p', 'empty-state', '当前筛选条件下暂无资源条目，可点击右上角「+ 新建资源 / 博客」创建。'));
    } else {
      const wrap = el('div', 'schema-table-wrap');
      const tbl = el('table', 'schema-table');
      tbl.innerHTML = '<thead><tr><th>封面与标题</th><th>类别 / 平台</th><th>状态</th><th>年龄与场景</th><th>排序</th><th>操作</th></tr></thead>';
      const tbody = el('tbody');
      state.catalogItems.forEach((item) => {
        const tr = el('tr');

        const tdTitle = el('td');
        const box = el('div', 'cms-title-cell');
        const img = el('img', 'cms-thumb');
        img.src = item.resolvedCoverImage;
        img.alt = '';
        img.loading = 'lazy';
        const meta = el('div', 'cms-title-meta');
        meta.append(
          el('strong', '', item.title),
          el('small', 'mono', `key: ${item.key}${item.sourceDate ? ' · 原日期 ' + item.sourceDate : ''}`),
          el('small', '', (item.summary || '').slice(0, 72) + ((item.summary || '').length > 72 ? '…' : '')),
        );
        box.append(img, meta);
        tdTitle.append(box);

        const tdType = el('td');
        const tInfo = CATALOG_TYPE_LABELS[item.type] || { label: item.type, pill: 'pill-stone' };
        tdType.append(el('span', `pill ${tInfo.pill}`, tInfo.label));
        const subLbl = item.type === 'blog' ? item.blogKind : item.platform;
        if (subLbl) {
          const d = el('div', '', subLbl);
          d.style.fontSize = '12px';
          d.style.color = 'var(--ink-muted)';
          d.style.marginTop = '4px';
          tdType.append(d);
        }

        const tdStatus = el('td');
        const stInfo = CATALOG_STATUS_LABELS[item.status] || CATALOG_STATUS_LABELS.draft;
        tdStatus.append(el('span', `pill ${stInfo.pill}`, stInfo.label));
        const ut = el('div', 'mono', fmtTime(item.updatedAt));
        ut.style.fontSize = '11px';
        ut.style.color = 'var(--ink-muted)';
        ut.style.marginTop = '4px';
        tdStatus.append(ut);

        const tdTags = el('td');
        const pills = el('div', 'col-pills');
        (item.ages || []).forEach((a) => pills.append(el('span', 'col-pill', a)));
        (item.scenes || []).forEach((s) => pills.append(el('span', 'col-pill', '#' + s)));
        tdTags.append(pills);

        const tdSort = el('td', 'num mono', String(item.sortOrder));

        const tdAct = el('td');
        const acts = el('div', 'cms-row-actions');
        const editBtn = el('button', 'btn btn-outline btn-xs', '编辑');
        editBtn.type = 'button';
        editBtn.addEventListener('click', () => openCatalogEditorById(item.id));
        acts.append(editBtn);

        if (item.status === 'published') {
          const unpubBtn = el('button', 'btn btn-danger-outline btn-xs', '下架');
          unpubBtn.type = 'button';
          unpubBtn.addEventListener('click', () => handleCatalogStatusAction(item, 'unpublish'));
          acts.append(unpubBtn);

          if (item.url) {
            const viewA = el('a', 'btn btn-outline btn-xs', '查看 ↗');
            viewA.href = item.url;
            viewA.target = '_blank';
            viewA.rel = 'noopener noreferrer';
            acts.append(viewA);
          }
        } else {
          const pubBtn = el('button', 'btn btn-primary btn-xs', item.status === 'archived' ? '重新发布' : '发布');
          pubBtn.type = 'button';
          pubBtn.addEventListener('click', () => handleCatalogStatusAction(item, 'publish'));
          acts.append(pubBtn);
        }
        tdAct.append(acts);

        tr.append(tdTitle, tdType, tdStatus, tdTags, tdSort, tdAct);
        tbody.append(tr);
      });
      tbl.append(tbody);
      wrap.append(tbl);
      panel.append(wrap);
    }

    root.append(panel);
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

    // 左：科研数据导出（原生 SPSS .sav + 多层次效度过滤 + CSV/JSON/Codebook）
    const expPanel = el('section', 'panel');
    expPanel.append(
      el('h2', '', '科研级数据集一键导出（SPSS .sav · CSV · Codebook）'),
      el('p', '', '原生 SPSS .sav 自动写入中文变量标签、值标签、测量尺度、多层次效度 Tier 1/2/3 与 5=不确定 离散用户缺失值；每次导出写入审计日志与 SHA-256 摘要。'),
    );
    const expForm = el('div', 'inline-form');
    const scopeSel = el('select');
    [
      ['test_wide', '科研宽表：12 题自测答卷（含 4 维分 + 效度分层）'],
      ['game_wide', '科研宽表：认知训练游戏（含 RT + SDT d\'/c + 效度分层）'],
      ['subject_panel', '科研宽表：主体级跨模态面板（T0 / 末次 / Delta + 游戏汇总）'],
      ['all', '扁平长表：全量记录（答卷 + 游戏 + 反馈）'],
      ['test', '扁平长表：仅测试答卷'],
      ['game', '扁平长表：仅专注小游戏成绩'],
      ['feedback', '扁平长表：仅站内反馈工单'],
      ['telemetry', '扁平长表：仅工具包与站内交互遥测'],
    ].forEach(([v, l]) => {
      const o = el('option', '', l);
      o.value = v;
      scopeSel.append(o);
    });
    const tierSel = el('select');
    [
      ['all', '效度筛选：保留全部（含 Tier 1/2/3 标记列）'],
      ['tier1_and_2', '效度筛选：仅导出 Tier 1 + Tier 2（敏感性分析集）'],
      ['tier1_high', '效度筛选：仅导出 Tier 1 高信效度核心样本'],
    ].forEach(([v, l]) => {
      const o = el('option', '', l);
      o.value = v;
      tierSel.append(o);
    });
    const savBtn = el('button', 'btn btn-primary btn-sm', '导出原生 SPSS (.sav)');
    savBtn.type = 'button';
    savBtn.addEventListener('click', () => triggerExport('sav', scopeSel.value, tierSel.value));
    const csvBtn = el('button', 'btn btn-outline btn-sm', '导出 CSV (Excel)');
    csvBtn.type = 'button';
    csvBtn.addEventListener('click', () => triggerExport('csv', scopeSel.value, tierSel.value));
    const cbBtn = el('button', 'btn btn-outline btn-sm', '导出数据字典 (.sps)');
    cbBtn.type = 'button';
    cbBtn.addEventListener('click', () => triggerExport('codebook', scopeSel.value, tierSel.value));
    const jsonBtn = el('button', 'btn btn-outline btn-sm', '导出 JSON');
    jsonBtn.type = 'button';
    jsonBtn.addEventListener('click', () => triggerExport('json', scopeSel.value, tierSel.value));
    expForm.append(scopeSel, tierSel, savBtn, csvBtn, cbBtn, jsonBtn);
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

  const savTopBtn = $('quick-export-sav');
  if (savTopBtn) {
    savTopBtn.addEventListener('click', () => {
      const v = activeView();
      const scope = v === 'game' ? 'game_wide' : v === 'users' ? 'subject_panel' : 'test_wide';
      triggerExport('sav', scope, 'all');
    });
  }

  $('quick-export-csv').addEventListener('click', () => {
    const v = activeView();
    const scope = ['test', 'game', 'feedback'].includes(v) ? v : 'all';
    triggerExport('csv', scope, 'all');
  });

  const verSel = $('version-select');
  if (verSel) {
    verSel.addEventListener('change', async () => {
      currentAppVersion = verSel.value || DEFAULT_VERSION;
      state.selectedKeys.clear();
      if (!state.token) return;
      try {
        await loadAllData();
        renderCurrentView();
        toast(`已切换至 ${currentAppVersion === 'all' ? '全部版本' : currentAppVersion} 数据视图`);
      } catch (err) {
        toast(err.message, true);
      }
    });
  }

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

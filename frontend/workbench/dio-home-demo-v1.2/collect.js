(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const SITE_VERSION = 'v1.2';
  const types = { test: '测试答卷', game: '小游戏', feedback: '站内反馈' };
  const ages = { young: '学龄儿童', youth: '青少年', adult: '成人', senior: '老年' };
  const ageFolders = {
    preschool: '学龄前 3–5 岁', school: '学龄儿童 6–12 岁',
    youth: '青少年 13–17 岁', adult: '成人 18–59 岁', senior: '老年 60 岁及以上',
    unknown: '年龄未注明', unshared: '未上传'
  };
  const topics = { resource: '推荐资源', correction: '内容纠错', privacy: '隐私问题', other: '其他' };
  const games = {
    schulte: '舒尔特方格', gonogo: '红绿灯反应', memory: '记忆翻牌', stroop: '颜色干扰', breath: '呼吸气泡'
  };
  let token = '';
  let records = [];
  let total = 0;
  let loadVersion = 0;
  const filteredTypes = new Set();

  function element(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }

  function grouped(entries, keyFor) {
    const groups = new Map();
    for (const entry of entries) {
      const key = keyFor(entry);
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(entry);
    }
    return groups;
  }

  function folder(className, title, count, titleClass = '') {
    const details = element('details', className);
    const summary = element('summary', 'disclosure');
    summary.append(element('span', titleClass, title), element('span', 'folder-count', count + ' 条'));
    details.append(summary);
    return details;
  }

  function statusOnly(record) {
    return record.type === 'test' && record.payload.uploadStatus === 'not_uploaded';
  }

  function ageKey(record) {
    if (statusOnly(record)) return 'unshared';
    if (record.age === 'young') {
      if (record.type === 'game' || record.payload.range === 'school') return 'school';
      return record.payload.range === 'preschool' ? 'preschool' : 'unknown';
    }
    return ['youth', 'adult', 'senior'].includes(record.age) ? record.age : 'unknown';
  }

  function topicKey(record) {
    return Object.hasOwn(topics, record.payload.topic) ? record.payload.topic : 'other';
  }

  function category(record, byUser) {
    if (record.type === 'test') {
      if (statusOnly(record)) return byUser ? '未上传' : '';
      const role = record.payload.role;
      const filling = role === 'self' ? '自填' : ['parent', 'observer'].includes(role) ? '他填' : '填写方式未注明';
      return byUser ? ageFolders[ageKey(record)] + ' · ' + filling : filling;
    }
    if (record.type === 'game') return games[record.payload.game] || '其他游戏';
    return byUser ? topics[topicKey(record)] : '';
  }

  const seconds = (ms) => (ms / 1000).toLocaleString('zh-CN', { maximumFractionDigits: 3 }) + ' 秒';

  function gameDetails(payload) {
    const { game, difficulty, metrics } = payload;
    switch (game) {
      case 'schulte':
        return {
          difficulty: difficulty.gridSize + ' × ' + difficulty.gridSize,
          score: seconds(metrics.elapsedMs),
          fields: [['用时', seconds(metrics.elapsedMs)], ['失误', metrics.errors + ' 次']]
        };
      case 'gonogo':
        return {
          difficulty: difficulty.trials + ' 轮 / 亮灯 ' + difficulty.stimulusMs + ' 毫秒',
          score: metrics.accuracy + '% 正确',
          fields: [
            ['正确率', metrics.accuracy + '%'], ['平均反应', metrics.averageReactionMs == null ? '—' : metrics.averageReactionMs + ' 毫秒'],
            ['正确按下', metrics.hits], ['漏按', metrics.misses],
            ['误按', metrics.falseAlarms], ['正确抑制', metrics.correctRejections]
          ]
        };
      case 'memory':
        return {
          difficulty: difficulty.pairs + ' 对' + (difficulty.previewMs ? ' / 预览 ' + seconds(difficulty.previewMs) : ''),
          score: metrics.moves + ' 步 / ' + seconds(metrics.elapsedMs),
          fields: [['步数', metrics.moves], ['用时', seconds(metrics.elapsedMs)]]
        };
      case 'stroop':
        return {
          difficulty: difficulty.colors + ' 色 / 限时 ' + difficulty.limitSeconds + ' 秒',
          score: '答对 ' + metrics.correct + ' 题',
          fields: [['答对', metrics.correct], ['答错', metrics.incorrect], ['正确率', metrics.accuracy + '%']]
        };
      case 'breath':
        return {
          difficulty: difficulty.phases.filter(Boolean).join('–') + ' 秒节奏 / ' + difficulty.rounds + ' 轮',
          score: '完成 ' + metrics.rounds + ' 轮',
          fields: [['完成轮数', metrics.rounds], ['完成的练习时长', metrics.practiceSeconds + ' 秒']]
        };
    }
  }

  function appendFields(list, fields) {
    for (const [key, value] of fields) {
      const cell = element('div');
      cell.append(element('dt', '', key), element('dd', '', value));
      list.append(cell);
    }
  }

  function formatAnswer(record, body) {
    const data = window.DIO_TEST_DATA;
    const { payload } = record;
    const questions = payload.version === data.version ? data.questions(record.age, payload.range, payload.role) : [];
    const answers = element('ol', 'answers');
    for (const [index, choice] of payload.answers.entries()) {
      const li = element('li', '', questions[index]?.text || '第 ' + (index + 1) + ' 题');
      li.append(element('span', '', data.options[choice]));
      answers.append(li);
    }
    body.append(answers);
  }

  function recordEntry(record) {
    const timestamp = new Date(record.createdAt);
    const time = element('time', 'entry-time', timestamp.toLocaleString('zh-CN', { hour12: false }));
    time.dateTime = timestamp.toISOString();
    if (statusOnly(record)) {
      const status = element('div', 'record-row status-entry');
      status.append(element('span', 'entry-label', '未上传'), time, deleteControl(record));
      return status;
    }
    const details = element('details', 'entry');
    const summary = element('summary', 'disclosure');
    const body = element('div', 'entry-body');
    let label;
    if (record.type === 'test') {
      label = record.payload.answers.length + ' 题 · ' + (record.payload.purpose === 'research' ? '同意用于研究' : '早期记录');
      formatAnswer(record, body);
    } else if (record.type === 'game') {
      const game = gameDetails(record.payload);
      label = [ages[record.age], game.difficulty, game.score].filter(Boolean).join(' · ');
      const metrics = element('dl', 'metrics');
      appendFields(metrics, [['难度', game.difficulty], ...game.fields]);
      body.append(metrics);
      if (record.payload.metrics.reactionTimesMs?.length) {
        body.append(element('p', '', '各次正确反应（毫秒）：' + record.payload.metrics.reactionTimesMs.join('、')));
      }
    } else {
      label = record.payload.message.slice(0, 24) + (record.payload.message.length > 24 ? '…' : '');
      body.append(element('p', '', record.payload.message));
    }
    summary.append(element('span', 'entry-label', label), time);
    details.append(summary, body);
    const row = element('div', 'record-row');
    row.append(details, deleteControl(record));
    return row;
  }

  function deleteControl(record) {
    const button = element('button', 'delete-record', '删除');
    const typeLabel = record.type === 'test' ? '测试记录' : types[record.type] + '记录';
    button.type = 'button';
    button.setAttribute('aria-label', '删除这条' + typeLabel);
    button.addEventListener('click', async () => {
      if (!window.confirm('确定永久删除这条' + typeLabel + '？删除后无法恢复。')) return;
      button.disabled = true;
      try {
        const response = await fetch('/api/dio-data/admin/record', {
          method: 'DELETE', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: record.id, subject: record.subject, type: record.type, appVersion: SITE_VERSION })
        });
        const body = await response.json();
        if (!response.ok) throw new Error(body.error || '删除失败');
        loadVersion++;
        const remaining = records.filter((item) => item.type !== record.type || item.id !== record.id || item.subject !== record.subject);
        total -= records.length - remaining.length;
        records = remaining;
        render();
        message(typeLabel + '已删除');
      } catch (error) {
        message(error.message, true);
      } finally {
        button.disabled = false;
      }
    });
    return button;
  }

  function activeType() {
    const key = location.hash.slice(1);
    return key === 'users' || Object.hasOwn(types, key) ? key : 'test';
  }

  const tabLinks = new Map();
  for (const [key, name] of Object.entries(types)) {
    const link = element('a');
    const count = element('span', 'overview-count', '0');
    link.href = '#' + key;
    link.append(element('span', 'overview-label', name), count);
    $('overview').append(link);
    tabLinks.set(key, { link, count });
  }

  function visibleRecords(type) {
    const filter = filteredTypes.has(type);
    return records.filter((record) => {
      if (type !== 'users' && record.type !== type) return false;
      if (!filter) return true;
      if (record.type === 'test') return !statusOnly(record);
      if (record.type === 'game') return record.payload.completed === true && Boolean(record.payload.metrics);
      return Boolean(record.payload.message?.trim());
    });
  }

  function updateSummary(type, filtered = visibleRecords(type)) {
    const userCount = new Set(filtered.map((record) => record.subject)).size;
    $('category-title').textContent = type === 'users' ? '按用户查看' : types[type];
    $('summary').textContent = '显示 ' + userCount + ' 个用户、' + filtered.length + ' 条记录'
      + (records.length < total ? '。统计范围为全站最近 ' + records.length + ' 条记录。' : '');
  }

  function makeFolder(opened, path, className, title, count, titleClass) {
    const node = folder(className, title, count, titleClass);
    node.dataset.folderKey = JSON.stringify(path);
    node.open = opened.has(node.dataset.folderKey);
    return node;
  }

  function appendCategories(container, entries, opened, path, byUser) {
    for (const [title, group] of grouped(entries, (record) => category(record, byUser))) {
      if (!title) {
        const rows = element('div', 'standalone-records');
        rows.append(...group.map(recordEntry));
        container.append(rows);
        continue;
      }
      const subfolder = makeFolder(opened, [...path, title], 'subfolder', title, group.length);
      subfolder.append(...group.map(recordEntry));
      container.append(subfolder);
    }
  }

  function appendSubjects(container, entries, opened, path, byUser = false) {
    for (const [id, group] of grouped(entries, (record) => record.subject)) {
      const subjectPath = [...path, id];
      const subject = makeFolder(opened, subjectPath, 'subject', '用户 ' + id.slice(0, 12), group.length, 'subject-id');
      const folders = element('div', 'folders');
      if (byUser) {
        const byType = grouped(group, (record) => record.type);
        for (const [type, title] of Object.entries(types)) {
          const typeEntries = byType.get(type);
          if (!typeEntries) continue;
          const typePath = [...subjectPath, type];
          const typeFolder = makeFolder(opened, typePath, 'type-folder', title, typeEntries.length);
          const nested = element('div', 'folders');
          appendCategories(nested, typeEntries, opened, typePath, true);
          typeFolder.append(nested);
          folders.append(typeFolder);
        }
      } else {
        appendCategories(folders, group, opened, subjectPath, false);
      }
      subject.append(folders);
      container.append(subject);
    }
  }

  function appendDirectories(container, entries, opened, type) {
    const byTopic = type === 'feedback';
    const groups = grouped(entries, byTopic ? topicKey : ageKey);
    const labels = byTopic ? topics : ageFolders;
    for (const [key, title] of Object.entries(labels)) {
      if (!groups.has(key) && (key === 'unknown' || key === 'unshared' || (type === 'game' && key === 'preschool'))) continue;
      const group = groups.get(key) || [];
      const path = [type, key];
      const directory = makeFolder(opened, path, 'directory', title, group.length);
      const users = element('div', 'directory-users');
      if (group.length) appendSubjects(users, group, opened, path);
      else users.append(element('p', 'empty', '暂无记录'));
      directory.append(users);
      container.append(directory);
    }
  }

  function setEditing(enabled) {
    $('items').classList.toggle('editing', enabled);
    $('edit').setAttribute('aria-pressed', String(enabled));
    $('edit').textContent = enabled ? '完成' : '编辑';
  }

  function render() {
    const type = activeType();
    const filtered = visibleRecords(type);
    const list = $('items');
    const opened = new Set(Array.from(list.querySelectorAll('details[open][data-folder-key]'), (node) => node.dataset.folderKey));
    list.replaceChildren();
    updateSummary(type, filtered);
    const filter = $('valid-only');
    filter.checked = filteredTypes.has(type);
    filter.parentElement.title = {
      test: '隐藏未上传的答卷记录',
      game: '仅显示已完成且有成绩的游戏记录',
      feedback: '仅显示有内容的反馈',
      users: '隐藏未上传的答卷和无有效内容的记录'
    }[type];
    if (type === 'users') $('user-view').setAttribute('aria-current', 'page');
    else $('user-view').removeAttribute('aria-current');
    for (const [key, { link, count }] of tabLinks) {
      count.textContent = visibleRecords(key).length;
      if (key === type) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    }
    if (type === 'users') {
      appendSubjects(list, filtered, opened, [type], true);
      if (!filtered.length) list.append(element('p', 'empty', '暂无符合条件的记录'));
    } else appendDirectories(list, filtered, opened, type);
  }

  function message(text, error = false) {
    $('status').textContent = text;
    $('status').classList.toggle('error', error);
  }

  async function load() {
    const version = ++loadVersion;
    const response = await fetch('/api/dio-data/admin?appVersion=' + encodeURIComponent(SITE_VERSION), { headers: { Authorization: 'Bearer ' + token }, cache: 'no-store' });
    const body = await response.json();
    if (!response.ok) throw new Error(body.error || '读取失败');
    if (version !== loadVersion) return;
    records = body.items;
    total = body.total;
    render();
  }

  $('login').addEventListener('submit', async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const button = form.querySelector('button');
    const formData = new FormData(form);
    button.disabled = true;
    message('正在验证管理员账号…');
    try {
      const response = await fetch('/api/dio-data/admin/login', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(Object.fromEntries(formData))
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || '登录失败');
      token = body.token;
      await load();
      form.reset();
      form.hidden = true;
      $('data').hidden = false;
      message('');
    } catch (error) {
      token = '';
      message(error.message, true);
    } finally {
      button.disabled = false;
    }
  });

  $('valid-only').addEventListener('change', (event) => {
    const type = activeType();
    if (event.currentTarget.checked) filteredTypes.add(type);
    else filteredTypes.delete(type);
    render();
  });
  $('edit').addEventListener('click', () => setEditing($('edit').getAttribute('aria-pressed') !== 'true'));
  window.addEventListener('hashchange', () => { setEditing(false); render(); });
  $('refresh').addEventListener('click', async (event) => {
    const button = event.currentTarget;
    button.disabled = true;
    try { await load(); message('记录已更新'); }
    catch (error) { message(error.message, true); }
    finally { button.disabled = false; }
  });
})();

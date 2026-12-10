(function () {
  'use strict';
  var data = window.DIO_TEST_DATA;
  var $ = function (id) { return document.getElementById(id); };
  var params = new URLSearchParams(location.search);
  var embedded = params.get('embedded') === '1' && window.parent !== window && Object.prototype.hasOwnProperty.call(data.groups, params.get('age'));
  var age = '', range = params.get('range') === 'school' ? 'school' : 'preschool', role = '', items = [], answers = [], index = 0, editing = false, guidance = null;
  var sizeButton = $('test-senior-size');
  var LARGE_TEXT_KEY = 'dio.senior.largeText';
  function getStoredLargeText() {
    try { return localStorage.getItem(LARGE_TEXT_KEY) === '1'; } catch (e) { return false; }
  }
  function setLargeText(enabled, persist) {
    document.documentElement.classList.toggle('dio-large-text', enabled);
    sizeButton.setAttribute('aria-pressed', String(enabled));
    sizeButton.textContent = enabled ? '大字已开' : '大字模式';
    sizeButton.title = enabled ? '点击切回标准字号' : '点击开启大字模式';
    if (persist) {
      try { localStorage.setItem(LARGE_TEXT_KEY, enabled ? '1' : '0'); } catch (e) {}
    }
  }
  sizeButton.addEventListener('click', function () {
    setLargeText(sizeButton.getAttribute('aria-pressed') !== 'true', true);
  });
  var submissionId = '', shareState = 'pending', historyRequest = 0;
  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function show(stage) {
    ['setup', 'questions', 'result'].forEach(function (name) { $('test-' + name).hidden = stage !== name; });
    $('test-history').hidden = stage === 'questions';
    $('test-local-data').hidden = stage === 'questions';
    if (stage === 'questions') $('test-local-data').open = false;
    $('test-status').textContent = '';
    window.scrollTo({ top: 0, behavior: 'instant' });
    if (embedded) window.parent.postMessage({ type: 'dio-test-stage', stage: stage }, location.origin);
  }
  function contextFor(ageKey, ageRange, roleKey) {
    if (!Object.hasOwn(data.groups, ageKey)) return '年龄分区未知';
    var group = data.groups[ageKey];
    var roleEntry = group.roles.find(function (entry) { return entry[0] === roleKey; });
    var ageLabel = ageKey === 'young' ? (ageRange === 'school' ? '学龄儿童 6–12 岁' : '学龄前 3–5 岁') : group.label + ' ' + group.ages;
    return roleEntry ? ageLabel + ' · ' + roleEntry[1] : ageLabel;
  }
  function context() { return contextFor(age, range, role); }
  function chooseAge(value) {
    if (!Object.prototype.hasOwnProperty.call(data.groups, value)) return;
    age = value;
    setLargeText(age === 'senior' ? getStoredLargeText() : false, false);
    sizeButton.hidden = embedded || age !== 'senior';
    var group = data.groups[age];
    role = group.roles[0][0];
    document.querySelectorAll('[data-age]').forEach(function (button) { button.setAttribute('aria-pressed', String(button.dataset.age === age)); });
    document.body.classList.remove('child-page', 'abody', 'sbody');
    if (age === 'young') document.body.classList.add('child-page');
    if (age === 'adult') document.body.classList.add('abody');
    if (age === 'senior') document.body.classList.add('sbody');
    $('test-config').hidden = false;
    $('test-child-ranges').hidden = age !== 'young';
    $('test-description').textContent = group.description;
    $('test-roles').innerHTML = group.roles.map(function (entry, i) { return '<button type="button" data-role="' + entry[0] + '" aria-pressed="' + (i === 0) + '">' + entry[1] + '</button>'; }).join('');
    $('test-roles').querySelectorAll('button').forEach(function (button) { button.addEventListener('click', function () {
      role = button.dataset.role;
      $('test-roles').querySelectorAll('button').forEach(function (other) { other.setAttribute('aria-pressed', String(other === button)); });
    }); });
    document.querySelectorAll('[data-range]').forEach(function (button) { button.setAttribute('aria-pressed', String(button.dataset.range === range)); });
  }
  $('test-ages').innerHTML = Object.keys(data.groups).map(function (key) { var group = data.groups[key]; return '<button type="button" data-age="' + key + '" aria-pressed="false">' + group.label + '<small>' + group.ages + '</small></button>'; }).join('');
  document.querySelectorAll('[data-age]').forEach(function (button) { button.addEventListener('click', function () { chooseAge(button.dataset.age); }); });
  document.querySelectorAll('[data-range]').forEach(function (button) { button.addEventListener('click', function () { range = button.dataset.range; document.querySelectorAll('[data-range]').forEach(function (other) { other.setAttribute('aria-pressed', String(other === button)); }); }); });
  function render() {
    var question = items[index];
    $('test-context').textContent = context();
    $('test-step').textContent = (index + 1) + ' / ' + items.length;
    var left = items.length - index;
    var etaEl = $('test-eta');
    if (etaEl) etaEl.textContent = left <= 1 ? '最后一题' : '约剩 ' + Math.max(1, Math.ceil(left * 10 / 60)) + ' 分钟';
    $('test-progress').value = index + 1;
    $('test-progress').max = items.length;
    var fillEl = $('test-progress-fill');
    if (fillEl) fillEl.style.width = (((index + 1) / items.length) * 100).toFixed(1) + '%';
    $('question-topic').textContent = (question.supplemental ? '补充体验 · ' : '日常表现 · ') + question.topic;
    $('question-title').textContent = question.text;
    $('question-hint').textContent = question.supplemental ? '情绪体验可能有多种原因。这两项单独整理，不作为 ADHD 核心表现计分。' : age === 'young' ? '请结合孩子的年龄、同龄情境和实际影响回答。' : age === 'senior' ? '请区分长期存在的情况和近期变化；新出现或加重的变化值得单独记录。' : role === 'self' ? '按自己的典型体验选择；不清楚可以选“不确定”。' : '只按实际观察回答；无法了解的内心体验可选“不确定”。';
    $('test-options').innerHTML = '<legend class="test-sr">选择出现频率</legend>' + data.options.map(function (option, value) { return '<label><input type="radio" name="frequency" value="' + value + '"' + (answers[index] === value ? ' checked' : '') + ' /><span>' + option + '</span></label>'; }).join('');
    $('test-options').querySelectorAll('input').forEach(function (input) { input.addEventListener('change', function () { answers[index] = Number(input.value); $('test-error').textContent = ''; }); });
    $('test-error').textContent = '';
    $('test-prev').disabled = index === 0;
    $('test-next').textContent = editing ? '保存修改' : index === items.length - 1 ? '查看结果与建议' : '下一题';
    $('question-title').focus({ preventScroll: embedded });
  }
  $('test-start').addEventListener('click', function () {
    if (!age) return;
    resetAnswers();
    items = data.questions(age, range, role); answers = []; index = 0; editing = false;
    show('questions'); render();
  });
  $('test-prev').addEventListener('click', function () { if (index > 0) { index--; render(); } });
  $('test-next').addEventListener('click', function () {
    if (typeof answers[index] !== 'number') { $('test-error').textContent = '请选择一个选项；不清楚时可以选“不确定 / 未观察到”。'; return; }
    if (editing || index === items.length - 1) { editing = false; result(); }
    else { index++; render(); }
  });
  $('test-change').addEventListener('click', function () { resetAnswers(); show('setup'); $('setup-title').setAttribute('tabindex', '-1'); $('setup-title').focus(); });
  function resetAnswers() {
    answers = []; items = []; guidance = null; editing = false;
    submissionId = ''; shareState = 'pending';
    $('test-options').replaceChildren();
    $('test-review-list').replaceChildren();
    ['result-overview', 'result-focus', 'result-feelings-evidence', 'result-feelings-action', 'result-feelings-observe', 'result-plan', 'result-note'].forEach(function (id) { $(id).replaceChildren(); });
    $('test-upload').disabled = false;
    $('test-discard').disabled = false;
    $('test-again').disabled = false;
  }
  function resultSummary() {
    var supplemental = items.filter(function (question) { return question.supplemental; }).length;
    return {
      completion: '已完成 ' + items.length + ' 题 · ' + guidance.unknown + ' 题不确定',
      composition: '包含 ' + (items.length - supplemental) + ' 项日常表现与 ' + supplemental + ' 项情绪补充体验'
    };
  }
  function result() {
    show('result');
    guidance = window.DIO_TEST_RESULTS.build({ age: age, range: range, role: role, items: items, answers: answers });
    $('result-context').textContent = context();
    $('result-title').textContent = guidance.title;
    $('result-overview').textContent = guidance.overview;
    var summary = resultSummary();
    $('result-counts').textContent = summary.completion;
    $('result-composition').textContent = summary.composition;
    $('result-limits').hidden = !guidance.unknown;
    $('result-limits').textContent = guidance.limited ? '有一半或更多项目尚不确定，无法据此作完整解读。下面只针对已知情况提出可选方法，不把不确定项当作没有困难。' : '尚有 ' + guidance.unknown + ' 项不确定，相关情况没有被当作“从不”。建议只覆盖本次能明确回答的部分。';
    $('result-perspective').textContent = guidance.note;
    $('result-focus-section').hidden = !guidance.cards.length;
    $('result-focus').innerHTML = guidance.cards.map(function (card, i) { return '<article class="result-card"><p class="test-kicker">可选方向 0' + (i + 1) + '</p><h3>' + esc(card.title) + '</h3><p>' + esc(card.meaning) + '</p><p class="result-evidence">推荐依据：' + esc(card.evidence) + '</p><div class="result-trial"><strong>可以怎么试</strong><p>' + esc(card.experiment) + '</p></div><p class="result-observe"><strong>回看什么：</strong>' + esc(card.observe) + '</p></article>'; }).join('');
    $('result-feelings').hidden = !guidance.feelings;
    if (guidance.feelings) {
      $('result-feelings-title').textContent = guidance.feelings.title;
      $('result-feelings-evidence').textContent = guidance.feelings.evidence;
      $('result-feelings-action').textContent = guidance.feelings.today + guidance.feelings.experiment;
      $('result-feelings-observe').textContent = '回看什么：' + guidance.feelings.observe;
    }
    $('result-plan').innerHTML = guidance.plan.map(function (step, i) { return '<li><strong>' + ['先做一件小事', '再观察具体变化', '据此决定下一步'][i] + '</strong><p>' + esc(step) + '</p></li>'; }).join('');
    $('result-note').textContent = guidance.help;
    $('result-sources').innerHTML = age === 'senior'
      ? '日常支持参考：<a href="https://www.nia.nih.gov/health/memory-loss-and-forgetfulness/memory-problems-forgetfulness-and-aging" target="_blank" rel="noopener noreferrer">NIA：记忆变化与日常提醒</a>。'
      : age === 'young' || age === 'youth'
        ? '日常支持参考：<a href="https://www.cdc.gov/adhd/treatment/behavior-therapy.html" target="_blank" rel="noopener noreferrer">CDC：家庭行为支持</a>、<a href="https://www.cdc.gov/adhd/treatment/classroom.html" target="_blank" rel="noopener noreferrer">CDC：课堂与组织支持</a>。'
        : '日常支持参考：<a href="https://www.nimh.nih.gov/health/publications/attention-deficit-hyperactivity-disorder-what-you-need-to-know" target="_blank" rel="noopener noreferrer">NIMH：ADHD 与日常应对</a>。';
    document.querySelectorAll('#test-result details').forEach(function (detail) { detail.open = false; });
    $('test-review').hidden = false;
    $('test-review-title').textContent = '查看与修改原始回答';
    $('test-upload-status').textContent = '';
    $('test-upload').textContent = '同意匿名上传';
    $('test-upload').hidden = false;
    $('test-discard').hidden = false;
    $('test-discard').textContent = '不上传答卷';
    $('test-share-guardian').hidden = age !== 'young' && age !== 'youth' && role === 'self';
    $('test-review-list').innerHTML = items.map(function (question, i) { return '<div class="test-answer"><div><p>' + (i + 1) + '. ' + esc(question.text) + '</p><small>' + (question.supplemental ? '补充体验 · ' : '') + esc(data.options[answers[i]]) + '</small></div><button type="button" data-edit="' + i + '" aria-label="修改第 ' + (i + 1) + ' 题">修改</button></div>'; }).join('');
    $('test-review-list').querySelectorAll('[data-edit]').forEach(function (button) { button.addEventListener('click', function () { index = Number(button.dataset.edit); editing = true; show('questions'); render(); }); });
    $('result-title').focus({ preventScroll: embedded });
  }
  $('test-again').addEventListener('click', function () { resetAnswers(); show('setup'); });
  $('test-discard').addEventListener('click', async function () {
    if (shareState !== 'pending' && shareState !== 'status-retry') return;
    shareState = 'saving-status';
    answers = [];
    $('test-options').replaceChildren();
    $('test-review-list').replaceChildren();
    $('test-review').hidden = true;
    $('test-upload').hidden = true;
    var button = $('test-discard');
    button.disabled = true;
    $('test-upload-status').textContent = '答卷已清除，正在保存「未上传」状态…';
    var requestId = submissionId;
    try {
      if (!submissionId) requestId = submissionId = crypto.randomUUID();
      await window.DIO_COLLECTION.saveTestStatus(requestId);
      if (submissionId !== requestId) return;
      shareState = 'discarded';
      button.hidden = true;
      $('test-upload-status').textContent = '答卷已清除。可在「我的答卷」查看本次完成时间和「未上传」状态。';
      if ($('test-history').open) loadHistory();
    } catch (error) {
      if (submissionId !== requestId) return;
      shareState = 'status-retry';
      button.textContent = '重试保存状态';
      $('test-upload-status').textContent = '答卷已清除，暂未确认服务器收到完成状态。可以重试。';
    } finally {
      if (submissionId === requestId) button.disabled = false;
    }
  });
  $('test-upload').addEventListener('click', async function () {
    if (shareState !== 'pending' && shareState !== 'retry') return;
    shareState = 'uploading';
    $('test-upload').disabled = true;
    $('test-again').disabled = true;
    $('test-discard').hidden = true;
    $('test-review-title').textContent = '查看原始回答';
    $('test-review-list').querySelectorAll('[data-edit]').forEach(function (button) { button.remove(); });
    $('test-upload-status').textContent = '正在上传答卷…';
    var requestId = submissionId;
    try {
      if (!submissionId) requestId = submissionId = crypto.randomUUID();
      await window.DIO_COLLECTION.uploadTest({
        submissionId: requestId, version: data.version, age: age, range: range, role: role, answers: answers.slice()
      });
      if (submissionId !== requestId) return;
      shareState = 'uploaded';
      $('test-upload').hidden = true;
      $('test-upload-status').textContent = '答卷已上传用于研究，可在下方「我的答卷」回看。';
      if ($('test-history').open) loadHistory();
    } catch (error) {
      if (submissionId !== requestId) return;
      shareState = 'retry';
      $('test-upload').textContent = '重试上传';
      $('test-upload-status').textContent = '暂未确认服务器收到答卷。可以重试，或打开「我的答卷」查看。';
    } finally {
      if (submissionId === requestId) {
        $('test-upload').disabled = false;
        $('test-again').disabled = false;
      }
    }
  });
  async function loadHistory() {
    var request = ++historyRequest;
    var list = $('test-history-list');
    var status = $('test-history-status');
    list.replaceChildren();
    status.textContent = '正在读取答卷…';
    try {
      var records = await window.DIO_COLLECTION.testHistory();
      if (request !== historyRequest) return;
      status.textContent = records.length ? '共 ' + records.length + ' 条测试记录' : '当前浏览器暂无测试记录。';
      list.replaceChildren(...records.map(historyEntry));
    } catch (error) {
      if (request === historyRequest) status.textContent = '暂时无法读取答卷。请收起后重新打开。';
    }
  }
  function historyEntry(record) {
    var payload = record.payload;
    var date = new Date(record.createdAt).toLocaleString('zh-CN');
    if (payload.uploadStatus === 'not_uploaded') {
      var statusRow = document.createElement('div');
      statusRow.className = 'test-history-entry test-history-status-only';
      statusRow.textContent = date + ' · 未上传';
      return statusRow;
    }
    var details = document.createElement('details');
    details.className = 'test-history-entry';
    var title = document.createElement('summary');
    title.textContent = date + ' · ' + contextFor(record.age, payload.range, payload.role);
    details.append(title);
    details.addEventListener('toggle', function renderEntry() {
      if (!details.open) return;
      details.removeEventListener('toggle', renderEntry);
      var questions = payload.version === data.version && Object.hasOwn(data.groups, record.age)
        ? data.questions(record.age, payload.range, payload.role) : [];
      var rows = document.createElement('ol');
      payload.answers.forEach(function (answer, i) {
        var row = document.createElement('li');
        row.className = 'test-answer';
        row.textContent = questions[i] ? questions[i].text : '第 ' + (i + 1) + ' 题';
        var choice = document.createElement('small');
        choice.textContent = data.options[answer];
        row.append(choice);
        rows.append(row);
      });
      details.append(rows);
    });
    return details;
  }
  $('test-history').addEventListener('toggle', function () {
    if ($('test-history').open) loadHistory();
    else { historyRequest++; $('test-history-list').replaceChildren(); $('test-history-status').textContent = ''; }
  });
  $('test-clear-local').addEventListener('click', function () {
    if (!window.confirm('清除本机记录后，当前浏览器将无法找回旧答卷。服务器上已保存的记录不会被删除。确定清除吗？')) return;
    var status = $('test-clear-status');
    try {
      window.DIO_COLLECTION.forgetLocalHistory();
      resetAnswers();
      historyRequest++;
      $('test-history-list').replaceChildren();
      $('test-history-status').textContent = '';
      $('test-history').open = false;
      show('setup');
      status.textContent = '已清除本地测试及浏览记录。';
    } catch (error) {
      status.textContent = '暂时无法清除，请在浏览器设置中清除本站数据。';
    }
  });
  $('test-copy').addEventListener('click', function () {
    if (!guidance) return;
    var text = 'D.I.O 结果与建议\n' + context() + '\n站内参考问卷，不是诊断结果。\n\n' + guidance.title + '\n' + guidance.overview + '\n' + guidance.note + '\n' + resultSummary().completion + '\n' + resultSummary().composition + '\n不确定项不按“从不”处理。\n\n' + guidance.cards.map(function (card) { return card.title + '\n' + card.meaning + '\n推荐依据：' + card.evidence + '\n可以怎么试：' + card.experiment + '\n回看什么：' + card.observe; }).join('\n\n') + (guidance.feelings ? '\n\n' + guidance.feelings.title + '\n' + guidance.feelings.evidence + '\n' + guidance.feelings.today + '\n' + guidance.feelings.experiment + '\n回看什么：' + guidance.feelings.observe : '') + '\n\n接下来可以这样做\n' + guidance.plan.map(function (step, i) { return (i + 1) + '. ' + step; }).join('\n') + '\n\n进一步帮助\n' + guidance.help;
    if (answers.length) text += '\n\n原始回答\n' + items.map(function (question, i) { return (i + 1) + '. ' + question.text + (question.supplemental ? '（补充体验）' : '') + '\n' + data.options[answers[i]]; }).join('\n');
    if (!navigator.clipboard) { $('test-status').textContent = '当前浏览器无法自动复制，可选中页面摘要手动复制。'; return; }
    navigator.clipboard.writeText(text).then(function () { $('test-status').textContent = '已复制结果摘要。'; }, function () { $('test-status').textContent = '未能复制，请选中结果手动复制。'; });
  });
  if (Object.prototype.hasOwnProperty.call(data.groups, params.get('age'))) chooseAge(params.get('age'));
  if (embedded) {
    document.body.classList.add('test-embedded');
    document.querySelector('#test-setup > .test-kicker').hidden = true;
    $('setup-title').textContent = age === 'young' ? (range === 'school' ? '学龄儿童 6–12 岁' : '学龄前 3–5 岁') : data.groups[age].label + ' · ' + data.groups[age].ages;
    $('test-ages').hidden = true;
    $('test-child-ranges').hidden = true;
    $('test-change').textContent = '重新选择填写身份';
    function postHeight() {
      window.parent.postMessage({ type: 'dio-test-layout', height: Math.ceil($('main').getBoundingClientRect().bottom + window.scrollY + 16) }, location.origin);
    }
    new ResizeObserver(postHeight).observe($('main'));
    window.addEventListener('message', function (event) {
      if (event.origin !== location.origin || event.source !== window.parent || !event.data || event.data.type !== 'dio-test-theme') return;
      document.documentElement.classList.toggle('dim', event.data.dim === true);
      setLargeText(age === 'senior' && event.data.large === true, false);
    });
    postHeight();
  }
  window.addEventListener('pagehide', function (event) {
    if (!event.persisted) return;
    resetAnswers();
    historyRequest++;
    $('test-history').open = false;
    $('test-history-list').replaceChildren();
    $('test-history-status').textContent = '';
    show('setup');
  });
})();

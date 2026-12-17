(function () {
  'use strict';
  var SITE_VERSION = 'v1.1';
  var ID_KEY = 'dio.collect.id.' + SITE_VERSION;
  var CONSENT_KEY = 'dio.collect.consent.' + SITE_VERSION;
  // Preserve existing browser history under the older, unscoped v1.1 storage keys.
  try {
    if (!localStorage.getItem(ID_KEY) && localStorage.getItem('dio.collect.id')) localStorage.setItem(ID_KEY, localStorage.getItem('dio.collect.id'));
    if (!localStorage.getItem(CONSENT_KEY) && localStorage.getItem('dio.collect.consent.v1')) localStorage.setItem(CONSENT_KEY, localStorage.getItem('dio.collect.consent.v1'));
  } catch (error) {}
  var style = document.createElement('style');
  style.textContent = '.dio-consent{position:fixed;inset:0;z-index:99999;display:grid;place-items:center;padding:20px;background:#1a1918b8}.dio-consent section{width:min(560px,100%);padding:28px;border-radius:24px;background:#fff;color:#252321;box-shadow:0 24px 80px #0005}.dio-consent h2{margin:0 0 14px;font-size:22px}.dio-consent p{line-height:1.8;color:#655d56}.dio-consent section div{display:flex;justify-content:flex-end;gap:10px;flex-wrap:wrap;margin-top:22px}.dio-consent button{border:0;border-radius:999px;padding:13px 18px;background:#f1f2ee;color:#252321;font:inherit;cursor:pointer}.dio-consent button[data-choice=yes]{background:#245b47;color:#fff}';
  document.head.appendChild(style);
  function id() {
    var value = localStorage.getItem(ID_KEY);
    if (!value) { value = crypto.randomUUID(); localStorage.setItem(ID_KEY, value); }
    return value;
  }
  function decide() {
    return new Promise(function (resolve) {
      var overlay = document.createElement('div');
      overlay.className = 'dio-consent';
      overlay.innerHTML = '<section role="dialog" aria-modal="true" aria-labelledby="dio-consent-title"><h2 id="dio-consent-title">是否同意匿名保存游戏与反馈？</h2><p>同意后，本站会保存已完成且有有效数据的游戏记录，包括难度与成绩，以及你主动提交的反馈。记录按浏览器编号归在一起，保存 180 天。未成年人的游戏记录请由家长或监护人决定是否同意。你可以在隐私策略页撤回同意并删除记录。</p><div><button type="button" data-choice="no">不同意</button><button type="button" data-choice="yes">同意匿名保存</button></div></section>';
      document.body.appendChild(overlay);
      overlay.querySelectorAll('[data-choice]').forEach(function (button) { button.addEventListener('click', function () {
        var yes = button.dataset.choice === 'yes';
        try { localStorage.setItem(CONSENT_KEY, yes ? 'yes' : 'no'); } catch (error) { yes = false; }
        overlay.remove(); resolve(yes);
      }); });
    });
  }
  async function ensureConsent() {
    try {
      var saved = localStorage.getItem(CONSENT_KEY);
      if (saved === 'yes') return true;
      if (saved === 'no') return false;
      return await decide();
    } catch (error) { return false; }
  }
  async function request(path, method, body) {
    var response = await fetch('/api/dio-data/' + path, {
      method: method, credentials: 'omit', cache: 'no-store',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });
    if (!response.ok) {
      var error = await response.json().catch(function () { return {}; });
      throw new Error(error.error || '连接服务器失败，请稍后再试。');
    }
    return response.json();
  }
  async function submit(type, payload) {
    if (type === 'test' || !await ensureConsent()) return false;
    await request('submit', 'POST', Object.assign({}, payload, { type: type, appVersion: SITE_VERSION, anonymousId: id() }));
    return true;
  }
  async function uploadTest(answers) {
    return request('submit', 'POST', Object.assign({}, answers, {
      type: 'test', appVersion: SITE_VERSION, anonymousId: id(), researchConsent: true
    }));
  }
  async function saveTestStatus(submissionId) {
    return request('submit', 'POST', {
      type: 'test', appVersion: SITE_VERSION, anonymousId: id(), submissionId: submissionId, researchConsent: false
    });
  }
  async function testHistory() {
    var value = localStorage.getItem(ID_KEY);
    if (!value) return [];
    var records = await request('own/tests', 'POST', { anonymousId: value, appVersion: SITE_VERSION });
    return records.items;
  }
  async function erase() {
    var value = localStorage.getItem(ID_KEY);
    localStorage.setItem(CONSENT_KEY, 'no');
    if (value) await request('own', 'DELETE', { anonymousId: value, appVersion: SITE_VERSION });
    localStorage.removeItem(ID_KEY);
  }
  window.DIO_COLLECTION = {
    chooseAgain: decide, submit: submit, uploadTest: uploadTest, saveTestStatus: saveTestStatus, testHistory: testHistory, erase: erase
  };
})();

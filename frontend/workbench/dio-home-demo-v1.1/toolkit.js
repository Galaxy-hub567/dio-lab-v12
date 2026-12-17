/* D.I.O · toolkit.js —— [T] 工具包主页轻量脚本
   不依赖 app.js；不写任何作答数据；FAQ 展开只打埋点。 */
(function () {
  'use strict';

  // 轻量埋点：新页不引 app.js，这里只做本地可观测（console + dataLayer），不落盘。
  window.dioTrack = window.dioTrack || function (name, payload) {
    try { (window.dataLayer = window.dataLayer || []).push({ event: name, payload: payload || {} }); } catch (e) {}
    if (window.location.hostname === '127.0.0.1' || window.location.hostname === 'localhost') {
      console.log('[dioTrack]', name, payload || {});
    }
  };

  // toast（子页可复用）
  window.dioToast = function (msg) {
    var el = document.getElementById('toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('is-on');
    clearTimeout(el._t);
    el._t = setTimeout(function () { el.classList.remove('is-on'); }, 2600);
  };

  window.dioTrack('toolkit_page_view', { from: new URLSearchParams(location.search).get('from') || '' });

  // FAQ 展开埋点
  document.querySelectorAll('.faq details').forEach(function (d, i) {
    d.addEventListener('toggle', function () {
      if (d.open) window.dioTrack('toolkit_faq_open', { index: i + 1 });
    });
  });

  // 清楚本地偏好（工具包自身只可能存预设选择）
  var clear = document.getElementById('clear-local');
  if (clear) clear.addEventListener('click', function () {
    try {
      Object.keys(localStorage).filter(function (k) { return k.indexOf('dio.tool.') === 0; })
        .forEach(function (k) { localStorage.removeItem(k); });
    } catch (e) {}
    window.dioToast('本机工具偏好已清除');
  });
})();

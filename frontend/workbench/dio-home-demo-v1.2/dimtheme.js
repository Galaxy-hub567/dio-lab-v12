/* dimtheme.js v1 · 调暗底色切换按钮
   自己初始化 dataLayer，不依赖宿主页私有 dioTrack。 */
(function (w, d) {
  'use strict';
  if (w.__DIO_DIM_INIT__) return;
  w.__DIO_DIM_INIT__ = true;

  var KEY = 'dio.dim';
  var BTN_ID = 'dim-toggle';
  var icons = {
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M4.9 4.9l1.4 1.4m11.4 11.4 1.4 1.4m0-14.2-1.4 1.4M6.3 17.7l-1.4 1.4"/>',
    moon: '<path d="M20.9 13.1A9 9 0 0 1 11 3.2a9 9 0 1 0 9.9 9.9Z"/>'
  };

  function track(name, payload) {
    try { (w.dataLayer = w.dataLayer || []).push(Object.assign({ event: name }, payload || {})); } catch (e) {}
  }
  function stored() {
    try { return w.localStorage.getItem(KEY) === '1'; } catch (e) { return false; }
  }
  function persist(on) {
    try { on ? w.localStorage.setItem(KEY, '1') : w.localStorage.removeItem(KEY); } catch (e) {}
  }
  /* ---- 暗色下换用去白边的 logo：白色笔触在深底上会发光，看着像糊 ---- */
  var MARKS_READY = false;
  function markPairs() {
    var imgs = d.querySelectorAll('img');
    for (var i = 0; i < imgs.length; i++) {
      var im = imgs[i];
      if (im.hasAttribute('data-src-light')) continue;
      var src = im.getAttribute('src') || '';
      if (src.indexOf('dio-wordmark') < 0) continue;
      im.setAttribute('data-src-light', src);
      im.setAttribute('data-src-dim', src
        .replace('dio-wordmark@2x.png', 'dio-wordmark-dim@2x.png')
        .replace('dio-wordmark.png', 'dio-wordmark-dim.png'));
      var ss = im.getAttribute('srcset');
      if (ss) {
        im.setAttribute('data-srcset-light', ss);
        im.setAttribute('data-srcset-dim', ss
          .replace(/dio-wordmark@2x\.png/g, 'dio-wordmark-dim@2x.png')
          .replace(/dio-wordmark\.png/g, 'dio-wordmark-dim.png'));
      }
    }
    MARKS_READY = true;
  }
  function applyMarks(on) {
    if (!MARKS_READY) markPairs();
    var imgs = d.querySelectorAll('img[data-src-light]');
    for (var i = 0; i < imgs.length; i++) {
      var im = imgs[i];
      var src = im.getAttribute(on ? 'data-src-dim' : 'data-src-light');
      if (src && im.getAttribute('src') !== src) im.setAttribute('src', src);
      var sset = im.getAttribute(on ? 'data-srcset-dim' : 'data-srcset-light');
      if (sset) im.setAttribute('srcset', sset);
    }
  }
  function preloadMarks() {
    if (!MARKS_READY) markPairs();
    var seen = {};
    var imgs = d.querySelectorAll('img[data-src-dim]');
    for (var i = 0; i < imgs.length; i++) {
      var u = imgs[i].getAttribute('data-src-dim');
      if (!u || seen[u]) continue;
      seen[u] = 1;
      var pre = new Image();
      pre.src = u;
    }
  }

  function apply(on) {
    d.documentElement.classList.toggle('dim', !!on);
    if (d.body && d.body.classList.contains('dio-game-page')) {
      d.documentElement.classList.toggle('dark', !!on);
    }
    applyMarks(!!on);
    var btn = d.getElementById(BTN_ID);
    if (btn) {
      var action = on ? '切换至亮色' : '切换至暗色';
      btn.setAttribute('aria-label', action);
      btn.setAttribute('title', action);
      var ico = btn.querySelector('.dim-toggle-ico');
      if (ico) {
        ico.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' +
          (on ? icons.moon : icons.sun) + '</svg>';
      }
    }
  }

  // 无闪烁：脚本一加载就按存储状态上色（head 内联脚本已先做一次）
  apply(stored());

  function boot() {
    var btn = d.getElementById(BTN_ID);
    if (!btn) return;
    btn.addEventListener('click', function () {
      var on = !d.documentElement.classList.contains('dim');
      apply(on);
      persist(on);
      track('theme_dim_toggle', { on: on });
    });
    apply(d.documentElement.classList.contains('dim'));
  }

  function bootAll() {
    boot();
    markPairs();
    preloadMarks();
    applyMarks(d.documentElement.classList.contains('dim'));
    /* 外部（内联脚本、宿主页、调试）改 html.dim 时也同步换图 */
    try {
      new MutationObserver(function () {
        applyMarks(d.documentElement.classList.contains('dim'));
      }).observe(d.documentElement, { attributes: true, attributeFilter: ['class'] });
    } catch (e) {}
  }
  if (d.readyState === 'loading') d.addEventListener('DOMContentLoaded', bootAll);
  else bootAll();

  d.addEventListener('dio:clear-local', function () { apply(false); persist(false); });
})(window, document);

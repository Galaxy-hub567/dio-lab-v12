/* D.I.O · 三专区章节目录悬浮窗（共用）
   按本页章节（.ysec[id]）生成目录，短标题取章节 kicker，按身份过滤；
   默认展开；「回到开头」直接滚到顶部。游戏面板打开时 CSS 自动隐藏。 */
(function () {
  'use strict';
  var d = document;
  if (!d.body || !d.body.classList.contains('ybody')) return;

  var nav = d.createElement('div');
  nav.className = 'fnav';
  nav.innerHTML =
    '<button class="fnav-toggle" type="button" aria-expanded="true" aria-controls="fnav-panel">' +
      '<span class="fnav-ico" aria-hidden="true">☰</span><span>章节目录</span>' +
    '</button>' +
    '<div class="fnav-panel" id="fnav-panel">' +
      '<p class="fnav-h">这一页讲什么</p>' +
      '<nav class="fnav-links" aria-label="章节目录"></nav>' +
      '<div class="fnav-sep"></div>' +
      '<button class="fnav-top" type="button">↑ 回到开头</button>' +
    '</div>';
  d.body.appendChild(nav);

  var toggle = nav.querySelector('.fnav-toggle');
  var panel = nav.querySelector('.fnav-panel');
  var linksBox = nav.querySelector('.fnav-links');
  var topBtn = nav.querySelector('.fnav-top');

  function identity() { return d.body.getAttribute('data-identity') || ''; }
  function track(name, p) {
    (window.dataLayer = window.dataLayer || []).push(Object.assign({ event: name }, p || {}));
  }
  function shortTitle(sec) {
    var k = sec.querySelector('.ysec-kicker');
    if (k && k.textContent.trim()) return k.textContent.trim();
    var lbl = sec.getAttribute('aria-labelledby');
    var h = lbl ? d.getElementById(lbl) : sec.querySelector('h2,h3');
    var t = (h ? h.textContent : sec.id).replace(/\s+/g, ' ').trim();
    return t.length > 14 ? t.slice(0, 14) + '…' : t;
  }
  // 章节所属身份线：practice 等无 yline 的块对所有人可见
  function ownerOf(sec) {
    var line = sec.closest('.yline');
    if (!line) return '';
    if (line.classList.contains('yline-student')) return 'student';
    if (line.classList.contains('yline-parent')) return 'parent';
    if (line.classList.contains('yline-worker')) return 'worker';
    if (line.classList.contains('yline-selfer')) return 'selfer';
    if (line.classList.contains('yline-self')) return 'self';
    if (line.classList.contains('yline-family')) return 'family';
    return '';
  }

  var allLinks = [];
  function buildLinks() {
    var id = identity();
    linksBox.innerHTML = '';
    allLinks = [];
    var secs = Array.prototype.slice.call(d.querySelectorAll('.ysec[id]'));
    var n = 0;
    secs.forEach(function (sec) {
      var owner = ownerOf(sec);
      if (owner && owner !== id) return;               // 按身份过滤
      if (sec.id === 'enter') return;                  // 开头不进目录（用“回到开头”）
      n += 1;
      var a = d.createElement('a');
      a.className = 'fnav-link';
      a.href = '#' + sec.id;
      a.setAttribute('data-sec', sec.id);
      a.innerHTML = '<span class="fnav-n">' + String(n).padStart(2, '0') + '</span>' +
                    '<span class="fnav-t">' + shortTitle(sec) + '</span>';
      a.addEventListener('click', function () {
        track('floatnav_jump', { sec: sec.id });
        close();
      });
      linksBox.appendChild(a);
      allLinks.push(a);
    });
  }

  function open() {
    buildLinks();
    panel.hidden = false;
    toggle.setAttribute('aria-expanded', 'true');
    highlight();
    track('floatnav_open', { identity: identity() });
  }
  function close() {
    panel.hidden = true;
    toggle.setAttribute('aria-expanded', 'false');
  }
  toggle.addEventListener('click', function () {
    if (panel.hidden) open(); else close();
  });
  topBtn.addEventListener('click', function () {
    track('floatnav_top', {});
    try {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (e) {
      window.scrollTo(0, 0);
    }
    if (history && history.replaceState) history.replaceState(null, '', location.pathname + location.search);
  });
  d.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && !panel.hidden) { close(); toggle.focus(); }
  });

  function highlight() {
    if (panel.hidden) return;
    var best = null, bestDist = Infinity;
    allLinks.forEach(function (a) {
      var t = d.getElementById(a.getAttribute('data-sec'));
      if (!t) return;
      var dist = Math.abs(t.getBoundingClientRect().top - 92);
      if (dist < bestDist) { bestDist = dist; best = a; }
    });
    allLinks.forEach(function (a) { a.classList.remove('is-here'); a.removeAttribute('aria-current'); });
    if (best && bestDist < 320) { best.classList.add('is-here'); best.setAttribute('aria-current', 'true'); }
  }
  var ticking = false;
  window.addEventListener('scroll', function () {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(function () { highlight(); ticking = false; });
  }, { passive: true });

  var observer = new MutationObserver(function () {
    if (!panel.hidden) { buildLinks(); highlight(); }
  });
  observer.observe(d.body, { attributes: true, attributeFilter: ['data-identity'] });

  // 默认展开
  buildLinks();
  panel.hidden = false;
  toggle.setAttribute('aria-expanded', 'true');
  highlight();
  track('floatnav_view', { identity: identity() });
})();

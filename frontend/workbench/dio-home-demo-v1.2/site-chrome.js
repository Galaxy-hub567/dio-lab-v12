(function () {
  'use strict';

  var head = document.querySelector('.dio-site-head');
  if (!head) return;
  var base = head.dataset.base || '';
  var page = location.pathname.split('/').pop();
  var age = /^(young|youth|adult|senior)\.html$/.exec(page);
  var resourceHref = age ? 'resources.html?age=' + age[1] + '&from=' + age[1] : 'resources.html';
  var actions = head.querySelector('.dio-head-actions');
  var menu = document.createElement('details');
  menu.className = 'site-menu';
  var summary = document.createElement('summary');
  summary.innerHTML = '站点 <svg viewBox="0 0 12 12" aria-hidden="true"><path d="M2 4l4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  var links = document.createElement('nav');
  links.className = 'site-menu-list';
  links.setAttribute('aria-label', '站内导航');
  [
    ['首页', 'index.html'], ['专区', 'index.html#index'], ['测试', 'quiz.html'],
    ['资源中心', resourceHref], ['工具包', 'toolkit.html']
  ].forEach(function (entry) {
    var link = document.createElement('a');
    link.textContent = entry[0];
    link.href = base + entry[1];
    var destination = new URL(link.href);
    if (!destination.hash && (destination.pathname === location.pathname ||
        (entry[1] === 'index.html' && destination.pathname === location.pathname + 'index.html'))) {
      link.setAttribute('aria-current', 'page');
    }
    links.appendChild(link);
  });
  menu.append(summary, links);
  actions.prepend(menu);
  document.addEventListener('click', function (event) {
    if (!menu.contains(event.target) || event.target.closest('.site-menu-list a')) menu.open = false;
  });
  document.addEventListener('keydown', function (event) {
    if (event.key === 'Escape' && menu.open) {
      menu.open = false;
      summary.focus();
    }
  });

  document.querySelectorAll('.resource-scene-filter').forEach(function (bar) {
    var line = document.createElement('span');
    line.className = 'scene-underline is-instant';
    line.setAttribute('aria-hidden', 'true');
    bar.appendChild(line);
    bar.classList.add('has-elastic-line');

    var lastBtn = null;
    var lastPos = null;
    var phaseTimer = 0;
    var reducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)');
    function syncLine(animate) {
      var active = bar.querySelector('button[aria-pressed="true"]') || bar.querySelector('button');
      if (!active) {
        line.style.opacity = '0';
        return;
      }
      var barBox = bar.getBoundingClientRect();
      var btnBox = active.getBoundingClientRect();
      if (!btnBox.width) return;
      var x = btnBox.left - barBox.left + bar.scrollLeft;
      var y = btnBox.bottom - barBox.top + bar.scrollTop - 2;
      var w = btnBox.width;
      clearTimeout(phaseTimer);
      line.style.top = y + 'px';
      line.style.opacity = '1';

      var sameRow = lastPos && Math.abs(y - lastPos.y) < 4;
      var moved = lastBtn && lastBtn !== active && sameRow && Math.abs(x - lastPos.x) > 1;
      if (animate && moved && !(reducedMotion && reducedMotion.matches)) {
        var curBox = line.getBoundingClientRect();
        var curX = curBox.width ? (curBox.left - barBox.left + bar.scrollLeft) : lastPos.x;
        var curW = curBox.width || lastPos.w;
        var curR = curX + curW;
        var targetR = x + w;
        var trailRatio = 0.38;
        var stretchX;
        var stretchW;
        if (x > curX) {
          // Moving right: leading edge reaches target, trailing edge already follows partway.
          stretchX = curX + (x - curX) * trailRatio;
          stretchW = Math.max(w, targetR - stretchX);
        } else {
          // Moving left: leading edge reaches target, trailing edge already follows partway.
          stretchX = x;
          var followR = curR + (targetR - curR) * trailRatio;
          stretchW = Math.max(w, followR - stretchX);
        }
        line.classList.remove('is-instant');
        line.classList.add('is-stretching');
        line.style.width = stretchW + 'px';
        line.style.transform = 'translateX(' + stretchX + 'px)';
        phaseTimer = setTimeout(function () {
          line.classList.remove('is-stretching');
          line.style.width = w + 'px';
          line.style.transform = 'translateX(' + x + 'px)';
        }, 125);
      } else {
        line.classList.remove('is-stretching');
        line.classList.toggle('is-instant', !animate || !sameRow);
        line.style.width = w + 'px';
        line.style.transform = 'translateX(' + x + 'px)';
      }
      lastBtn = active;
      lastPos = { x: x, y: y, w: w };
    }

    var observer = new MutationObserver(function () {
      syncLine(true);
    });
    bar.querySelectorAll('button').forEach(function (btn) {
      observer.observe(btn, { attributes: true, attributeFilter: ['aria-pressed'] });
    });
    if (window.ResizeObserver) {
      new ResizeObserver(function () { syncLine(false); }).observe(bar);
    }
    window.addEventListener('resize', function () { syncLine(false); });
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(function () { syncLine(false); });
    }
    requestAnimationFrame(function () { syncLine(false); });
  });

  var size = head.querySelector('[data-senior-size]');
  if (!size) return;
  var key = 'dio.senior.largeText';
  var root = document.documentElement;
  function applySize(large) {
    root.classList.toggle('dio-large-text', large);
    size.setAttribute('aria-pressed', String(large));
    size.textContent = large ? '大字已开' : '大字模式';
    size.title = large ? '点击切回标准字号' : '点击开启大字模式';
  }
  var stored = false;
  try { stored = localStorage.getItem(key) === '1'; } catch (error) {}
  applySize(stored);
  size.addEventListener('click', function () {
    var large = !root.classList.contains('dio-large-text');
    applySize(large);
    try { localStorage.setItem(key, large ? '1' : '0'); } catch (error) {}
  });
})();

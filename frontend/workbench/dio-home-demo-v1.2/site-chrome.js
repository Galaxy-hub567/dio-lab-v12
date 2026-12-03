(function () {
  'use strict';

  var head = document.querySelector('.dio-site-head');
  if (!head) return;
  var base = head.dataset.base || '';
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
    ['资源中心', 'resources.html'], ['工具包', 'toolkit.html']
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

  var size = head.querySelector('[data-senior-size]');
  if (!size) return;
  var key = 'dio.senior.largeText';
  var root = document.documentElement;
  function applySize(large) {
    root.classList.toggle('dio-large-text', large);
    size.setAttribute('aria-pressed', String(large));
    size.textContent = large ? '标准字号' : '大字模式';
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

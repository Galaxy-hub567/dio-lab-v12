(function () {
  'use strict';

  function track(name, payload) {
    try {
      (window.dataLayer = window.dataLayer || []).push({ event: name, payload: payload || {} });
    } catch (e) { /* noop */ }
  }

  var params = new URLSearchParams(location.search);
  var id = params.get('id') || '';
  var from = params.get('from') || 'resources';
  var R = window.DIO_RESOURCES || {};
  var item = R[id];

  var $ = function (x) { return document.getElementById(x); };

  if (!item) {
    $('d-plaque').textContent = '没有找到这条资源';
    $('d-name').textContent = '资源不存在或已下线';
    $('d-value').textContent = '返回资源中心看看其他条目。';
    $('d-go').style.display = 'none';
    track('resource_detail_view', { id: id, found: false });
    return;
  }

  if (item.type === 'guide' && item.internal) {
    location.replace(new URL(item.url, new URL('../', location.href)));
    return;
  }

  document.title = item.name + ' | D.I.O';
  $('crumb-current').textContent = item.name.length > 24 ? item.name.slice(0, 24) + '…' : item.name;
  $('d-plaque').textContent = item.plaque;
  $('d-name').textContent = item.name;
  $('d-value').textContent = item.valueLine;

  var go = $('d-go');
  if (item.url) {
    // UTM：外链带上来源芯片，点出时再记一次 resource_out（三级链路 id 贯通）
    var u;
    try {
      u = new URL(item.url, location.href);
      u.searchParams.set('utm_source', 'dio');
      u.searchParams.set('utm_medium', 'resource_detail');
      u.searchParams.set('utm_campaign', id);
    } catch (e) { u = item.url; }
    go.href = item.internal ? new URL(item.url, new URL('../', location.href)).href : u.toString();
    if (item.internal) {
      go.removeAttribute('target'); go.removeAttribute('rel');
      go.firstChild.textContent = '打开站内页面 ';
      $('d-note').textContent = '这是本站的中文导读或工具页。内容用于理解与沟通准备，不能替代专业评估。';
    }
    go.addEventListener('click', function () {
      track('resource_out', { id: id, type: item.type, from: 'detail', chain: 'card>detail>out' });
    });
  } else {
    go.style.display = 'none';
    $('d-note').textContent = '这条资源正在核实，暂时不提供链接。欢迎投稿你用过的替代资源。';
  }

  track('resource_detail_view', { id: id, found: true, from: from });
})();

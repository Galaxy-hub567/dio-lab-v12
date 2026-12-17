/* D.I.O · legal.js — 法律页面埋点与经同意后的匿名反馈提交 */
(function () {
  var page = document.body.getAttribute('data-legal') || 'legal';
  (window.dataLayer = window.dataLayer || []).push({ event: 'legal_page_view', page: page });

  var form = document.getElementById('contact-form');
  if (form) {
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var fd = new FormData(form);
      var r = document.getElementById('contact-receipt');
      window.DIO_COLLECTION.submit('feedback', { topic: fd.get('topic') || 'other', message: fd.get('message') || '' }).then(function (saved) {
        if (r) { r.hidden = false; r.textContent = saved ? '感谢反馈，内容已匿名保存。' : '本次反馈未保存。你可以在隐私策略页更改游戏与反馈设置。'; }
        if (saved) form.reset();
      }).catch(function () { if (r) { r.hidden = false; r.textContent = '暂时无法保存，请稍后再试。'; } });
    });
  }
})();

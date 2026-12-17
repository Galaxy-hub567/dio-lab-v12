(function () {
  'use strict';
  var articles = ['presentations', 'strategies', 'after-test', 'teen-support', 'adult-path'];
  var post = new URLSearchParams(location.search).get('post') || location.hash.slice(1);
  location.replace(articles.includes(post) ? 'resources/guides/' + post + '.html' : 'resources.html#source-blog');
})();

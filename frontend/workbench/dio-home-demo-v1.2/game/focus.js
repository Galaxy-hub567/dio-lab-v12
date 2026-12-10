import './focus-source/vendor.js?v=20261130C';

const { React, Root, Games, Meta, Settings, Best } = window.DIO_FOCUS_SOURCE;
const h = React.createElement;
const params = new URLSearchParams(location.search);
const pageAge = params.get('age');
const ageMap = { young: 'child', youth: 'teen', adult: 'adult', senior: 'senior' };
const ageLabels = { young: '学龄儿童 6–12 岁', youth: '青少年 13–17 岁', adult: '成人 18–59 岁', senior: '老年 60 岁及以上' };
const gameTags = {
  schulte: '视觉搜索 · 1–2 分钟',
  gonogo: '冲动抑制 · 1–2 分钟',
  memory: '工作记忆 · 2 分钟',
  stroop: '抗干扰力 · 1 分钟',
  breath: '情绪节律 · 1–2 分钟'
};
const sourceAge = ageMap[pageAge];
const embedded = parent !== window;
const permitted = Boolean(sourceAge) && !(pageAge === 'young' && params.get('range') !== 'school');
document.documentElement.dataset.age = pageAge || '';

function notify(type, values = {}) {
  if (embedded) parent.postMessage({ type, ...values }, location.origin);
}
let active = true;
const listeners = new Set();
window.addEventListener('message', event => {
  if (event.origin !== location.origin || event.source !== parent || !event.data) return;
  if (event.data.type === 'dio-games-theme') document.documentElement.classList.toggle('dark', event.data.dim === true);
  if (event.data.type === 'dio-games-active') {
    active = event.data.active === true;
    listeners.forEach(listener => listener(active));
  }
});
const savedHash = location.hash.slice(1);
function parameters(game) {
  const setting = Settings[sourceAge];
  if (game === 'schulte') return `${setting.schulte} × ${setting.schulte} 方格`;
  if (game === 'gonogo') return `亮灯 ${setting.gonogoMs} 毫秒 · ${setting.gonogoTrials} 轮`;
  if (game === 'memory') return `${setting.pairs} 对卡片` + (sourceAge === 'child' || sourceAge === 'senior' ? ' · 开始前展示 2.5 秒' : '');
  if (game === 'stroop') return `${setting.stroopColors} 种颜色 · ${setting.stroopSec} 秒`;
  return setting.breathName;
}
function App() {
  const [game, setGame] = React.useState(Object.hasOwn(Games, savedHash) ? savedHash : 'schulte');
  const [big, setBig] = React.useState(sourceAge === 'child');
  React.useEffect(() => { document.documentElement.classList.toggle('dio-large-text', big); }, [big]);
  const [visible, setVisible] = React.useState(active);
  const [, setRevision] = React.useState(0);
  React.useEffect(() => { listeners.add(setVisible); setVisible(active); return () => listeners.delete(setVisible); }, []);
  const meta = Meta.find(item => item.id === game);
  function choose(id) {
    if (id === game) return;
    setGame(id);
    history.replaceState(null, '', '#' + id);
    notify('dio-games-stage');
  }
  function complete(finishedGame, metrics) {
    setRevision(value => value + 1);
    if (!metrics || !window.DIO_COLLECTION || !Object.hasOwn(Games, finishedGame)) return;
    if (finishedGame === 'stroop' && metrics.correct + metrics.incorrect === 0) return;
    if (finishedGame === 'gonogo' && metrics.hits + metrics.falseAlarms === 0) return;
    window.DIO_COLLECTION.submit('game', {
      age: pageAge, game: finishedGame, completed: true, metricsVersion: 1,
      metrics, submissionId: crypto.randomUUID()
    }).catch(() => {});
  }
  return h('div', { className: 'focus-wrap' },
    h('div', { className: 'focus-meta' }, h('p', null, ageLabels[pageAge] + ' · 本区固定年龄难度'),
      h('button', { type: 'button', className: 'focus-big', 'aria-pressed': big, onClick: () => setBig(value => !value) }, '大字模式')),
    h('nav', { className: 'focus-games', 'aria-label': '选择小游戏' }, Meta.map(item =>
      h('button', { type: 'button', key: item.id, className: 'focus-choice', 'aria-pressed': game === item.id, onClick: () => choose(item.id) },
        h('span', { className: 'focus-emoji', 'aria-hidden': true }, item.emoji), h('span', null, item.name),
        h('span', { className: 'focus-tag' }, gameTags[item.id] || ''),
        h('small', null, parameters(item.id)), h('small', null, '本年龄最佳：' + Best(item.id, sourceAge))))),
    h('section', { className: 'focus-play' + (big ? ' is-big' : ''), 'aria-labelledby': 'focus-game-title' },
      h('div', { className: 'focus-play-head' }, h('h2', { id: 'focus-game-title' }, meta.name), h('span', { className: 'focus-tag' }, gameTags[game] || '')), h('p', { className: 'focus-params' }, parameters(game)),
      h('p', { className: 'focus-how' }, meta.how),
      visible ? h(Games[game], { key: game + sourceAge, age: sourceAge, big, onDone: complete }) : h('p', { className: 'focus-inactive' }, '离开游戏栏目后，本轮已停止。返回栏目即可重新开始。')),
    h('p', { className: 'focus-note' }, '每款游戏使用当前年龄段的难度。最佳成绩保存在本机。同意收集后，游戏完成且产生有效成绩时会保存本轮的难度与结果。成绩仅用于了解游戏表现。')
  );
}
Root.createRoot(document.getElementById('root')).render(permitted ? h(App) : h('p', { className: 'focus-inactive' }, pageAge === 'young' ? '学龄前 3–5 岁暂不开放小游戏，请在幼儿专区选择学龄儿童 6–12 岁。' : '请从对应的年龄专区进入小游戏。'));
let lastHeight = 0;
function postHeight() {
  const height = Math.ceil(document.getElementById('root').getBoundingClientRect().bottom + window.scrollY + 8);
  if (height !== lastHeight) { lastHeight = height; notify('dio-games-layout', { height }); }
}
new ResizeObserver(postHeight).observe(document.getElementById('root'));
window.addEventListener('resize', postHeight);

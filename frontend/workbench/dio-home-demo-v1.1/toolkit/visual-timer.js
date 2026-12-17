/* D.I.O · 视觉计时器（[T] 子页）
   规则：5 预设 / 视觉环形 / 柔和提示音 / 专注+休息循环 / 存本地 / 免注册。
   计时基于 Date.now() 时间戳：切后台再回来不走偏。 */
(function () {
  'use strict';

  var CIRC = 2 * Math.PI * 112; // 703.7
  var KEY = 'dio.tool.timer.preset';
  var fill = document.getElementById('dial-fill');
  var timeEl = document.getElementById('dial-time');
  var phaseEl = document.getElementById('dial-phase');
  var startBtn = document.getElementById('start');
  var pauseBtn = document.getElementById('pause');
  var resetBtn = document.getElementById('reset');
  var cycleBox = document.getElementById('cycle');
  var presets = Array.prototype.slice.call(document.querySelectorAll('.preset'));
  if (fill) fill.style.strokeDasharray = CIRC;

  var minutes = 25;
  var phase = 'focus';           // focus | rest
  var running = false;
  var endTime = 0;
  var remainMs = minutes * 60000;
  var ticker = null;
  var audioCtx = null;

  try {
    var saved = parseInt(localStorage.getItem(KEY), 10);
    if ([5, 10, 15, 25, 45].indexOf(saved) >= 0) minutes = saved;
  } catch (e) {}

  function track(name, payload) {
    if (window.dioTrack) window.dioTrack(name, payload || {});
  }
  function fmt(ms) {
    var s = Math.max(0, Math.ceil(ms / 1000));
    return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0');
  }
  function render() {
    timeEl.textContent = fmt(remainMs);
    phaseEl.textContent = phase === 'focus' ? '专注' : '休息';
    var total = (phase === 'focus' ? minutes : 5) * 60000;
    var ratio = total ? Math.max(0, Math.min(1, remainMs / total)) : 0;
    fill.style.strokeDashoffset = String(CIRC * (1 - ratio));
  }
  function selectPreset(m) {
    if (running) return;
    minutes = m;
    phase = 'focus';
    remainMs = minutes * 60000;
    presets.forEach(function (b) {
      var on = parseInt(b.dataset.min, 10) === m;
      b.classList.toggle('is-on', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    try { localStorage.setItem(KEY, String(m)); } catch (e) {}
    render();
  }
  presets.forEach(function (b) {
    b.addEventListener('click', function () { selectPreset(parseInt(b.dataset.min, 10)); });
  });
  // 初始化按钮状态
  selectPreset(minutes);

  function chime() {
    // 柔和提示音：两个正弦短音，首次用户交互后才创建 AudioContext。
    try {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      if (!audioCtx) audioCtx = new AC();
      if (audioCtx.state === 'suspended') audioCtx.resume();
      [0, 0.18].forEach(function (offset) {
        var osc = audioCtx.createOscillator();
        var gain = audioCtx.createGain();
        osc.type = 'sine';
        osc.frequency.value = 660;
        gain.gain.setValueAtTime(0.0001, audioCtx.currentTime + offset);
        gain.gain.exponentialRampToValueAtTime(0.15, audioCtx.currentTime + offset + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + offset + 0.35);
        osc.connect(gain); gain.connect(audioCtx.destination);
        osc.start(audioCtx.currentTime + offset);
        osc.stop(audioCtx.currentTime + offset + 0.4);
      });
    } catch (e) {}
  }

  function onComplete() {
    var prev = phase;
    chime();
    track('tool_complete', { tool: 'timer', preset: minutes, phase: prev });
    if (cycleBox.checked && prev === 'focus') {
      phase = 'rest';
      remainMs = 5 * 60000;
      endTime = Date.now() + remainMs;
      render();
      if (window.dioToast) window.dioToast('专注结束，休息 5 分钟');
    } else {
      stop();
      render();
      if (window.dioToast) window.dioToast('计时结束');
    }
  }

  function loop() {
    if (!running) return;
    remainMs = endTime - Date.now();
    if (remainMs <= 0) { remainMs = 0; render(); onComplete(); return; }
    render();
  }
  function start() {
    if (running) return;
    running = true;
    endTime = Date.now() + remainMs;
    startBtn.disabled = true; pauseBtn.disabled = false;
    ticker = setInterval(loop, 250);
    track('tool_start', { tool: 'timer', preset: minutes, phase: phase });
  }
  function pause() {
    if (!running) return;
    remainMs = Math.max(0, endTime - Date.now());
    running = false;
    clearInterval(ticker);
    startBtn.disabled = false; pauseBtn.disabled = true;
    startBtn.textContent = '继续';
  }
  function stop() {
    running = false;
    clearInterval(ticker);
    startBtn.disabled = false; pauseBtn.disabled = true;
    startBtn.textContent = '开始';
  }
  function reset() {
    stop();
    phase = 'focus'; remainMs = minutes * 60000;
    startBtn.textContent = '开始';
    render();
  }
  startBtn.addEventListener('click', start);
  pauseBtn.addEventListener('click', pause);
  resetBtn.addEventListener('click', reset);
  document.addEventListener('visibilitychange', function () { if (!document.hidden && running) loop(); });

  track('tool_page_view', { tool: 'timer' });
})();

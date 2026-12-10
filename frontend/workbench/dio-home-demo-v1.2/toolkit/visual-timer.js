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
  var completeBanner = document.getElementById('timer-complete-banner');
  var completeText = document.getElementById('timer-complete-text');
  var restartRoundBtn = document.getElementById('timer-restart-round');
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
    if (completeBanner) completeBanner.hidden = true;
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
      if (completeBanner && completeText) {
        completeText.textContent = '专注时段已完成，已自动切入 5 分钟休息。';
        completeBanner.hidden = false;
      }
      if (window.dioToast) window.dioToast('专注结束，休息 5 分钟');
    } else {
      stop();
      render();
      if (completeBanner && completeText) {
        completeText.textContent = prev === 'rest' ? '休息结束，状态不错的话可以再开一轮专注。' : '计时已完成，可以喘口气或再开一轮。';
        completeBanner.hidden = false;
      }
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
    if (completeBanner) completeBanner.hidden = true;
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
    if (completeBanner) completeBanner.hidden = true;
    phase = 'focus'; remainMs = minutes * 60000;
    startBtn.textContent = '开始';
    render();
  }
  if (restartRoundBtn) {
    restartRoundBtn.addEventListener('click', function () {
      reset();
      start();
    });
  }
  startBtn.addEventListener('click', start);
  pauseBtn.addEventListener('click', pause);
  resetBtn.addEventListener('click', reset);
  document.addEventListener('visibilitychange', function () { if (!document.hidden && running) loop(); });

  // 轻量嵌入式布朗噪音控制条
  var AMBIENT = [
    { name: '平静水流', file: 'Calm-Waters-Brown' },
    { name: '恒定状态', file: 'Constant-State-Brown' },
    { name: '深海洋流', file: 'Deep-Sea-Current' },
    { name: '梦境低鸣', file: 'Dreamscape-Drone-Brown' },
    { name: '感官锚', file: 'Sensory-Anchor-Brown' }
  ];
  var ambientAudio = document.getElementById('timer-ambient-audio');
  var ambientToggle = document.getElementById('timer-ambient-toggle');
  var ambientStatus = document.getElementById('timer-ambient-status');
  var ambientVol = document.getElementById('timer-ambient-vol');
  var ambientVolVal = document.getElementById('timer-ambient-vol-val');
  var ambientPills = Array.prototype.slice.call(document.querySelectorAll('.ambient-pill'));
  var ambientIdx = 0;
  var ambientFallback = false;

  function syncAmbientUI() {
    var playing = ambientAudio && !ambientAudio.paused;
    if (ambientToggle) {
      ambientToggle.textContent = playing ? '❚❚ 暂停环境音' : '▶ 播放环境音';
      ambientToggle.setAttribute('aria-pressed', playing ? 'true' : 'false');
    }
    if (ambientStatus) {
      ambientStatus.textContent = playing ? ('播放中 · ' + AMBIENT[ambientIdx].name) : '未开启';
      ambientStatus.classList.toggle('is-playing', playing);
    }
    ambientPills.forEach(function (pill, i) {
      pill.setAttribute('aria-pressed', String(i === ambientIdx));
    });
  }
  function loadAmbient(autoplay) {
    if (!ambientAudio) return;
    ambientFallback = false;
    var item = AMBIENT[ambientIdx];
    ambientAudio.src = '../assets/noise/' + item.file + '.mp3';
    ambientAudio.load();
    if (autoplay) {
      var pr = ambientAudio.play();
      if (pr && pr.catch) pr.catch(function () { syncAmbientUI(); });
    }
    syncAmbientUI();
  }
  if (ambientAudio) {
    ambientAudio.volume = (ambientVol ? parseInt(ambientVol.value, 10) : 40) / 100;
    ambientAudio.addEventListener('error', function () {
      if (ambientFallback) return;
      ambientFallback = true;
      var f = AMBIENT[ambientIdx].file;
      ambientAudio.src = 'https://image.raads-r.net/brown-noise-edited/' + f + '/' + f + '.mp3';
      ambientAudio.load();
    });
    ambientAudio.addEventListener('play', syncAmbientUI);
    ambientAudio.addEventListener('pause', syncAmbientUI);
    ambientPills.forEach(function (pill) {
      pill.addEventListener('click', function () {
        var nextIdx = parseInt(pill.dataset.ambient, 10) || 0;
        var wasPlaying = !ambientAudio.paused;
        ambientIdx = nextIdx;
        loadAmbient(wasPlaying);
      });
    });
    if (ambientToggle) {
      ambientToggle.addEventListener('click', function () {
        if (!ambientAudio.getAttribute('src')) loadAmbient(false);
        if (ambientAudio.paused) {
          var pr = ambientAudio.play();
          if (pr && pr.catch) pr.catch(function () { syncAmbientUI(); });
        } else {
          ambientAudio.pause();
        }
      });
    }
    if (ambientVol) {
      ambientVol.addEventListener('input', function () {
        ambientAudio.volume = parseInt(ambientVol.value, 10) / 100;
        if (ambientVolVal) ambientVolVal.textContent = ambientVol.value + '%';
      });
    }
    syncAmbientUI();
  }

  track('tool_page_view', { tool: 'timer' });
})();

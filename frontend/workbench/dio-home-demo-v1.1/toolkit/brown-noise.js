/* D.I.O · 布朗噪音播放器（严格对齐原站 adhdquiz.net 音频源）
   原站不是浏览器合成，而是 9 个真实 mp3（image.raads-r.net/brown-noise-edited/...）。
   本页把这 9 个原站音频下载到本地 assets/noise/ 播放，加载失败再回退原站 URL。
   无自动播放；iOS 首次手势后 play()；音量/预设/播放暂停；不上传任何数据。 */
(function () {
  'use strict';

  var KEY = 'dio.tool.noise.preset';
  var LOCAL = '../assets/noise/';
  var ORIGIN = 'https://image.raads-r.net/brown-noise-edited/';

  // 9 个预设：name 用原站中文标题，desc 用原站中文描述，file 用原站 mp3 目录名，swell 仅驱动波形动画
  var PRESETS = [
    { name: '平静水流', file: 'Calm-Waters-Brown', swell: 0.10,
      desc: '布朗噪音与舒缓音乐和水流声的结合，非常适合轻度专注或感官调节。' },
    { name: '恒定状态 Brown', file: 'Constant-State-Brown', swell: 0.00,
      desc: '为了维持恒定状态而构建，这种布朗噪音充当可靠的感官基线，以保持平静。' },
    { name: '深海洋流', file: 'Deep-Sea-Current', swell: 0.06,
      desc: '模拟深海洋流，这种缓慢脉冲的布朗噪音提供了可预测的感官锚点。' },
    { name: '梦境无人机 Brown', file: 'Dreamscape-Drone-Brown', swell: 0.14,
      desc: '沉重且深度共鸣，这种布朗噪音营造了一种恒定状态，有助于降低感官刺激。' },
    { name: '原始隆隆声', file: 'Primal-Rumble', swell: 0.05,
      desc: '在这个原始的隆隆声中找到稳定性，这是一种深沉的嗡嗡声，可以稳定思维并阻挡刺耳的声音。' },
    { name: '奔腾瀑布 Brown', file: 'Rushing-Cascade-Brown', swell: 0.22,
      desc: '让这强大的瀑布声波及你，清除干扰噪音，以实现深度专注。' },
    { name: '感官锚 Brown', file: 'Sensory-Anchor-Brown', swell: 0.08,
      desc: '一种接地且深沉的布朗噪音。创造一个稳定的感官锚，以阻挡刺耳的声音并帮助专注。' },
    { name: '声音缓冲 Brown', file: 'Sound-Buffer-Brown', swell: 0.04,
      desc: '一种深沉的低频缓冲，对抗尖锐、突如其来的噪音。有助于保持平静并帮助集中注意力。' },
    { name: '虚空共振', file: 'Void-Resonance', swell: 0.03,
      desc: '感受这种布朗噪音的广阔、坚定不移的嗡嗡声，非常适合减少感官输入并找到平静。' }
  ];

  function srcFor(p) {
    return LOCAL + p.file + '.mp3';
  }
  function originFor(p) {
    return ORIGIN + p.file + '/' + p.file + '.mp3';
  }

  var playBtn = document.getElementById('play');
  var stateEl = document.getElementById('noise-state');
  var nameEl = document.getElementById('noise-preset-name');
  var descEl = document.getElementById('noise-desc');
  var vol = document.getElementById('volume');
  var volVal = document.getElementById('volume-val');
  var wave = document.getElementById('wave');
  var audio = document.getElementById('noise-audio');
  var btns = Array.prototype.slice.call(document.querySelectorAll('.noise-preset'));

  var idx = 0, usingFallback = false;
  try {
    var saved = parseInt(localStorage.getItem(KEY), 10);
    if (saved >= 0 && saved < PRESETS.length) idx = saved;
  } catch (e) {}

  function track(name, payload) {
    (window.dataLayer = window.dataLayer || []).push(Object.assign({ event: name }, payload || {}));
  }

  function setWave(swell) {
    if (!wave) return;
    var amp = 8 + swell * 90;
    wave.setAttribute('d', 'M0 60 Q150 ' + (60 - amp) + ' 300 60 T600 60');
  }

  function loadCurrent(autoplay) {
    if (!audio) return;
    usingFallback = false;
    audio.src = srcFor(PRESETS[idx]);
    audio.load();
    if (autoplay) {
      var pr = audio.play();
      if (pr && pr.catch) pr.catch(function () { stateEl.textContent = '点播放继续'; });
    }
  }

  function selectPreset(i) {
    idx = i;
    var p = PRESETS[i];
    nameEl.textContent = p.name;
    if (descEl) descEl.textContent = p.desc;
    setWave(p.swell);
    btns.forEach(function (b) {
      b.setAttribute('aria-pressed', parseInt(b.dataset.preset, 10) === i ? 'true' : 'false');
    });
    try { localStorage.setItem(KEY, String(i)); } catch (e) {}
    var wasPlaying = audio && !audio.paused;
    loadCurrent(wasPlaying);
    if (wasPlaying) stateEl.textContent = '播放中';
    track('tool_preset', { tool: 'noise', preset: i, name: p.name });
  }
  btns.forEach(function (b) {
    b.addEventListener('click', function () { selectPreset(parseInt(b.dataset.preset, 10)); });
  });

  function toggle() {
    if (!audio) return;
    if (audio.paused) {
      if (!audio.src) loadCurrent(false);
      var pr = audio.play();
      if (pr && pr.catch) pr.catch(function () {
        if (window.dioToast) window.dioToast('点一下播放就能出声');
      });
      playBtn.textContent = '❚❚';
      playBtn.setAttribute('aria-label', '暂停');
      stateEl.textContent = '播放中';
      track('tool_start', { tool: 'noise', preset: idx, name: PRESETS[idx].name });
    } else {
      audio.pause();
      playBtn.textContent = '▶';
      playBtn.setAttribute('aria-label', '播放');
      stateEl.textContent = '已暂停';
      track('tool_complete', { tool: 'noise', preset: idx });
    }
  }
  playBtn.addEventListener('click', toggle);

  vol.addEventListener('input', function () {
    volVal.textContent = vol.value + '%';
    if (audio) audio.volume = parseInt(vol.value, 10) / 100;
  });

  // 本地文件缺失时回退原站音频源（严格同曲，只是换域名）
  if (audio) {
    audio.addEventListener('error', function () {
      if (!usingFallback) {
        usingFallback = true;
        var wasPlaying = !audio.paused;
        audio.src = originFor(PRESETS[idx]);
        audio.load();
        if (wasPlaying) audio.play().catch(function () {});
      }
    });
    audio.addEventListener('ended', function () {
      playBtn.textContent = '▶';
      playBtn.setAttribute('aria-label', '播放');
      stateEl.textContent = '已结束';
    });
  }

  // 初始化（不自动播放）：设置音量与选定预设，但先不 load，等用户手势
  if (audio) audio.volume = parseInt(vol.value, 10) / 100;
  selectPresetSilent(idx);
  function selectPresetSilent(i) {
    var p = PRESETS[i];
    nameEl.textContent = p.name;
    if (descEl) descEl.textContent = p.desc;
    setWave(p.swell);
    btns.forEach(function (b) {
      b.setAttribute('aria-pressed', parseInt(b.dataset.preset, 10) === i ? 'true' : 'false');
    });
  }
  stateEl.textContent = '未播放';
  track('tool_page_view', { tool: 'noise' });
})();

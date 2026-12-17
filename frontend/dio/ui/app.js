/* ============================================================
   D.I.O 视觉系统 · 页面交互
   仅做规范页需要的最小交互：章节高亮、复制色值、对比度计算、
   状态演示。不引入任何依赖。所有动效尊重 prefers-reduced-motion。
   ============================================================ */

(function () {
  "use strict";

  var reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* ---------- 轻提示 ---------- */

  var toast = document.getElementById("toast");
  var toastText = document.getElementById("toast-text");
  var toastTimer = null;

  function showToast(message) {
    if (!toast || !toastText) return;
    toastText.textContent = message;
    toast.classList.add("show");
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(function () {
      toast.classList.remove("show");
    }, 1900);
  }

  /* ---------- 点击复制色值 ---------- */

  function legacyCopy(text) {
    var area = document.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.top = "-1000px";
    area.style.opacity = "0";
    document.body.appendChild(area);
    area.select();
    var ok = false;
    try {
      ok = document.execCommand("copy");
    } catch (error) {
      ok = false;
    }
    document.body.removeChild(area);
    return ok ? Promise.resolve() : Promise.reject(new Error("copy-failed"));
  }

  function copyText(text) {
    if (navigator.clipboard && window.isSecureContext) {
      return navigator.clipboard.writeText(text).catch(function () {
        return legacyCopy(text);
      });
    }
    return legacyCopy(text);
  }

  Array.prototype.forEach.call(document.querySelectorAll("[data-copy]"), function (node) {
    node.addEventListener("click", function () {
      var value = node.getAttribute("data-copy");
      copyText(value).then(
        function () {
          showToast("已复制 " + value);
        },
        function () {
          showToast("复制失败，请手动选择色值");
        }
      );
    });
  });

  /* ---------- 章节高亮 ---------- */

  var navLinks = Array.prototype.slice.call(document.querySelectorAll(".nav a"));
  var sections = navLinks
    .map(function (link) {
      var id = link.getAttribute("href").slice(1);
      return document.getElementById(id);
    })
    .filter(Boolean);

  function setCurrent(id) {
    navLinks.forEach(function (link) {
      var isCurrent = link.getAttribute("href") === "#" + id;
      if (isCurrent) {
        link.setAttribute("aria-current", "true");
      } else {
        link.removeAttribute("aria-current");
      }
    });
  }

  if ("IntersectionObserver" in window && sections.length) {
    var visible = new Map();
    var observer = new IntersectionObserver(
      function (entries) {
        entries.forEach(function (entry) {
          visible.set(entry.target.id, entry.isIntersecting ? entry.intersectionRatio : 0);
        });
        var best = null;
        var bestRatio = 0;
        visible.forEach(function (ratio, id) {
          if (ratio > bestRatio) {
            bestRatio = ratio;
            best = id;
          }
        });
        if (best) setCurrent(best);
      },
      { rootMargin: "-96px 0px -55% 0px", threshold: [0.05, 0.25, 0.5] }
    );
    sections.forEach(function (section) {
      observer.observe(section);
    });
  }

  /* ---------- 对比度计算 ---------- */

  var fgInput = document.getElementById("fg-color");
  var bgInput = document.getElementById("bg-color");
  var preview = document.getElementById("contrast-preview");
  var ratioOut = document.getElementById("contrast-ratio");
  var badgeAA = document.getElementById("badge-aa");
  var badgeAAA = document.getElementById("badge-aaa");
  var badgeUI = document.getElementById("badge-ui");

  function hexToRgb(hex) {
    var value = hex.replace("#", "");
    if (value.length === 3) {
      value = value[0] + value[0] + value[1] + value[1] + value[2] + value[2];
    }
    return [
      parseInt(value.slice(0, 2), 16) / 255,
      parseInt(value.slice(2, 4), 16) / 255,
      parseInt(value.slice(4, 6), 16) / 255
    ];
  }

  function channel(value) {
    return value <= 0.03928 ? value / 12.92 : Math.pow((value + 0.055) / 1.055, 2.4);
  }

  function luminance(hex) {
    var rgb = hexToRgb(hex).map(channel);
    return 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];
  }

  function contrast(a, b) {
    var la = luminance(a);
    var lb = luminance(b);
    var hi = Math.max(la, lb);
    var lo = Math.min(la, lb);
    return (hi + 0.05) / (lo + 0.05);
  }

  function setBadge(node, pass, label) {
    if (!node) return;
    node.className = "badge " + (pass ? "badge-pass" : "badge-fail");
    node.textContent = label + (pass ? " 通过" : " 不通过");
  }

  function updateContrast() {
    if (!fgInput || !bgInput) return;
    var fg = fgInput.value;
    var bg = bgInput.value;
    var ratio = contrast(fg, bg);

    if (preview) {
      preview.style.color = fg;
      preview.style.background = bg;
    }
    if (ratioOut) ratioOut.textContent = ratio.toFixed(2) + " : 1";

    setBadge(badgeAA, ratio >= 4.5, "AA 正文");
    setBadge(badgeAAA, ratio >= 7, "AAA 正文");
    setBadge(badgeUI, ratio >= 3, "非文本");
  }

  if (fgInput && bgInput) {
    fgInput.addEventListener("input", updateContrast);
    bgInput.addEventListener("input", updateContrast);
    updateContrast();
  }

  /* ---------- 按钮状态演示：默认 → 加载 → 成功 ---------- */

  var demoButton = document.getElementById("btn-demo");
  if (demoButton) {
    var demoTimer = null;
    var original = demoButton.innerHTML;

    demoButton.addEventListener("click", function () {
      if (demoButton.getAttribute("aria-busy") === "true") return;
      demoButton.setAttribute("aria-busy", "true");
      demoButton.setAttribute("aria-disabled", "true");
      demoButton.innerHTML = '<span class="spinner" aria-hidden="true"></span><span>正在处理</span>';
      showToast("已发送，等待回应");

      demoTimer = window.setTimeout(function () {
        demoButton.innerHTML = "<span>操作已完成</span>";
        demoButton.removeAttribute("aria-busy");
        demoButton.removeAttribute("aria-disabled");

        demoTimer = window.setTimeout(function () {
          demoButton.innerHTML = original;
        }, 1600);
      }, 1100);
    });

    window.addEventListener("pagehide", function () {
      window.clearTimeout(demoTimer);
    });
  }

  /* ---------- 轻提示演示 ---------- */

  var toastDemo = document.getElementById("toast-demo");
  if (toastDemo) {
    toastDemo.addEventListener("click", function () {
      showToast("已记下：明天 9 点提醒复查");
    });
  }

  /* ---------- 动效轨道重播 ---------- */

  var replay = document.getElementById("motion-replay");
  if (replay) {
    replay.addEventListener("click", function () {
      ["ball-fast", "ball-base", "ball-slow"].forEach(function (id) {
        var ball = document.getElementById(id);
        if (!ball) return;
        ball.className = "ball";
        void ball.offsetWidth;
      });
      if (reduceMotion) {
        showToast("系统已开启减少动效，动画降为瞬时");
        return;
      }
      document.getElementById("ball-fast").className = "ball run-fast";
      document.getElementById("ball-base").className = "ball run-base";
      document.getElementById("ball-slow").className = "ball run-slow";
    });
  }
})();

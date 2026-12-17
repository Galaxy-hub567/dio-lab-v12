/* =========================================================
   D.I.O · game/skins.js
   三套皮肤配置 + 游戏定义表。这一张表就是需求。
   一份逻辑（game.js）、三套配置，不写第三份游戏代码。
   ========================================================= */
(function (w) {
  'use strict';

  // 三区配置
  var SKINS = {
    youth: {
      defaultLevel: 2,
      difficultyPicker: true,
      games: ['focus-90', 'memory-3min', 'schulte'],  // Go/No-Go 与专注练习重复，已移除；保留 focus-90
      fontSize: 16,
      minTap: 44,
      sfx: true,
      scoring: 'hidden',       // 只记埋点，不显示分数
      duo: false,
      // 自测是 18–59 岁成人量表，13–17 岁不能继承它的档位
      acceptsQuizTier: false,
      copy: { end: '再做一轮就放学了' }
    },
    adult: {
      defaultLevel: 2,          // 做过自测则按结果档位 1–3 覆盖（见 game.js）
      difficultyPicker: true,
      games: ['focus-90', 'time-sense-90', 'step-split', 'stroop'],
      fontSize: 16,
      minTap: 44,
      sfx: true,
      scoring: 'hidden',
      duo: false,
      acceptsQuizTier: true,
      copy: { end: '开会前 90 秒热身' }
    },
    senior: {
      defaultLevel: 1,
      difficultyPicker: false,  // 隐藏，固定 easy
      games: ['focus-90', 'breath-1min', 'memory-pair', 'schulte'],
      fontSize: 22,
      minTap: 52,
      sfx: false,               // 无倒计时音，仅结束一声（这里连结束音也关，最稳）
      scoring: 'none',          // 不记分，改"和子女一起玩"双人模式
      duo: true,
      acceptsQuizTier: false,   // 老年不做量表，不继承任何档位
      copy: { end: '今天到这儿，喝口水' }
    }
  };

  // 游戏定义：共用同一个符号流引擎，靠 target / rule / 时长区分
  var GAMES = {
    'focus-90': {
      title: '90 秒专注练习',
      desc: '菱形是目标。每次只出现一个符号：是菱形就点，不是就等它自己消失——别点。',
      meta: '90 秒 · 持续注意',
      target: '◆',
      distractors: ['●', '▲', '■', '★'],
      duration: 90,
      oneAtATime: true,        // 一次只出一个：把"点对"（持续注意）与"忍住"（抑制）彻底分开
      pace: 1200,              // 每屏停留毫秒，按档位由 PARAMS 覆盖
      preview: 'focus'
    },
    'memory-3min': {
      title: '工作记忆 3 分钟',
      desc: '记住刚才出现过的符号，再把它从新的一组里找出来。',
      meta: '3 分钟 · 工作记忆',
      target: '◆',
      distractors: ['●', '▲', '■', '★'],
      duration: 180,
      memory: true,
      preview: 'memory'
    },
    gonogo: {
      title: 'Go / No-Go 练习',
      desc: '圆点出现就快点，方块出现必须忍住。目标是"忍住"：方块比圆点少，手要一直压着不动。',
      meta: '90 秒 · 反应抑制',
      target: '●',
      noGo: '■',
      distractors: ['▲', '★'],
      duration: 90,
      noGoTask: true,          // 调度标记：必须与专注练习分开实现（g.gonogo 不在 GAMES 定义里）
      preview: 'gonogo'
    },
    'time-sense-90': {
      title: '时间感知 · 15 秒',
      desc: '屏幕上什么都不显示。默数 15 秒，觉得到了就点一下——不看表，也不给你进度。',
      meta: '15 秒一局 · 时间感',
      duration: 15,
      freeStop: true,
      preview: 'time'
    },
    'step-split': {
      title: '三步拆解器',
      desc: '把一个笼统的任务，拆成能动手的三小步。',
      meta: '3 分钟 · 执行功能',
      duration: 180,
      split: true,
      preview: 'steps'
    },
    'breath-1min': {
      title: '呼吸 3 分钟',
      desc: '跟着圈圈慢慢来：吸气、停一下、呼气。',
      meta: '3 分钟起 · 慢速',
      duration: 180,          // 下限；实际至少走完 3 个完整呼吸循环（见 game.js startBreath）
      breath: true,
      preview: 'breath'
    },
    'memory-pair': {
      title: '记忆配对',
      desc: '翻开两张，找到一样的那一对。',
      meta: '3 分钟 · 记忆 · 可两人一起',
      duration: 180,
      pair: true,
      duo: true,
      preview: 'pair'
    },
    /* 以下两个对齐 5180 的 schulte / stroop，此前 DIO 整块缺失 */
    schulte: {
      title: '舒尔特方格',
      desc: '按 1、2、3… 的顺序尽快点完全部数字，练视觉搜索和持续专注。',
      meta: '一格一局 · 注意力广度',
      target: '',
      duration: 0,            // 不计时长的回合制：点完最后一格即结束
      schulte: true,
      preview: 'schulte'
    },
    stroop: {
      title: '颜色干扰',
      desc: '只看字的颜色，不看字写的是什么。',
      meta: '60 秒 · 抗干扰',
      duration: 60,
      stroop: true,
      scoreDir: 'higher',     // 答对题数越多越好，与秒数方向相反，不进 bestSec
      preview: 'stroop'
    }
  };

  /* 难度参数表（5180 式：每游戏 × 每档一组真实数字）
     level 只是查表的键，玩法参数全部来自这里，不再是一句空话。
     1=轻 / 2=跟随 / 3=紧。老年固定 1 档。 */
  var PARAMS = {
    'focus-90': {
      1: { symSize: 96, pace: 1700, targetRate: 0.5, goalHits: 10 },
      2: { symSize: 80, pace: 1300, targetRate: 0.5, goalHits: 12 },
      3: { symSize: 66, pace: 950,  targetRate: 0.42, goalHits: 15 }
    },
    'memory-3min': {
      1: { pool: 3, showMs: 2000 },
      2: { pool: 4, showMs: 1400 },
      3: { pool: 5, showMs: 1000 }
    },
    gonogo: {
      1: { interval: 1900, noGoRate: 0.30, minGap: 2400 },   // 慢：给足时间看清再决定
      2: { interval: 1400, noGoRate: 0.38, minGap: 1800 },
      3: { interval: 1000, noGoRate: 0.45, minGap: 1300 }    // 快：手必须一直压着
    },
    'time-sense-90': {
      1: { target: 15 }, 2: { target: 15 }, 3: { target: 15 }
    },
    'step-split': {
      1: { steps: 3 }, 2: { steps: 4 }, 3: { steps: 5 }
    },
    'breath-1min': {
      // 对齐 5180 的「舒缓呼吸」：吸 4 拍 / 停 2 拍 / 呼 6 拍 / 歇 0 拍，一拍 1 秒。
      // 一轮 = 12 秒，3 分钟 ≈ 15 轮。老年固定 1 档（4-2-6），这是给慢下来的人用的。
      1: { beats: [4, 2, 6, 0], beatMs: 1000 },
      2: { beats: [4, 4, 4, 0], beatMs: 1000 },
      3: { beats: [4, 2, 6, 0], beatMs: 1000 }
    },
    'memory-pair': {
      1: { pairs: 3 }, 2: { pairs: 4 }, 3: { pairs: 5 }
    },
    schulte: {
      // 方格边长 n×n 与 5180 的 AGE_SETTINGS.schulte 同源：孩子 3 / 青少年成人 5 / 老年 4
      1: { grid: 3 }, 2: { grid: 4 }, 3: { grid: 5 }
    },
    stroop: {
      // 可选颜色数与限时，对齐 AGE_SETTINGS.stroopColors / stroopSec
      1: { colors: 3, sec: 60 }, 2: { colors: 4, sec: 60 }, 3: { colors: 4, sec: 45 }
    }
  };

  w.DIO_GAME_SKINS = SKINS;
  w.DIO_GAMES = GAMES;
  w.DIO_GAME_PARAMS = PARAMS;
})(window);

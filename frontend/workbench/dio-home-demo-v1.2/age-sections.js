(function () {
  'use strict';

  var body = document.body;
  var child = body.classList.contains('child-page');
  var senior = body.classList.contains('sbody');
  var adult = body.classList.contains('abody');
  var name = child ? '幼儿' : senior ? '老年' : adult ? '成人' : '青少年';
  var age = child ? '3–12 岁 · 家长观察' : senior ? '60 岁及以上' : adult ? '18–59 岁' : '13–17 岁';
  var traits = adult ? ['#j-worker-1', '#j-selfer-1', '#j-selfer-2']
    : senior ? ['#j-self-1', '#j-self-2'] : ['#j-student-1'];
  var support = adult ? ['#j-worker-2', '#j-worker-3', '#j-worker-4', '#j-selfer-4']
    : senior ? ['#j-self-3', '#j-self-4', '#j-family-1', '#j-family-2', '#j-family-3']
      : ['#j-parent-1-section', '#observe', '#checklist', '#teacher'];
  var labels = ['了解表现', '初步测试', '专注力小游戏', '更多帮助'];
  var titles = ['先从日常场景认识表现', child ? '幼儿日常表现测试' : senior ? '老年日常观察测试' : adult ? '成人日常体验测试' : '青少年日常体验测试', '选一项轻松的专注体验', '按眼前需要找到支持'];
  var lead = child
    ? '每个孩子都有自己的节奏。先按年龄选择观察场景，再记录持续出现、影响日常的具体情况。'
    : senior
      ? '把近期变化和长期习惯分开记录；记忆、注意力或生活能力的变化，值得结合健康情况一起了解。'
      : adult
        ? '从工作、学习与生活中的具体场景出发，辨认反复遇到的困难，也留意已经有效的办法。'
        : '学习、家庭和同伴关系里的体验都值得被认真听见。可以从一两个具体例子开始整理。';

  var guides = child
    ? [
        { id: 'child-topic-scenes', title: '游戏与生活照护', note: '等待、听指令、活动转换' },
        { id: 'child-topic-school', title: '学习与家庭日常', note: '作业、物品整理、同伴相处' },
        { id: 'child-topic-observe', title: '观察时先记什么', note: '频率、持续时间与生活影响' }
      ]
    : senior
      ? [
          { id: 'j-self-1', title: '最近常遇到的变化', note: '注意力、记忆与日常安排' },
          { id: 'j-self-2', title: '哪些变化需要进一步了解', note: '与年龄、健康和生活影响一起看' }
        ]
      : adult
        ? [
            { id: 'j-worker-1', title: '工作情境中的常见卡点', note: '任务启动、时间感与收尾' },
            { id: 'j-selfer-1', title: '成年后才更容易看见的困难', note: '回看成长经历与当前生活变化' },
            { id: 'j-selfer-2', title: '理解 ADHD，减少误解', note: '把道德评价换成具体体验' }
          ]
        : [
            { id: 'j-student-1', title: '学习与日常里的体验', note: '注意力、任务开始与物品整理' }
          ];
  var currentChildRange = 'preschool';
  var childHelpItems = {
    preschool: {
      caregiver: [
        { id: 'child-help-record', title: '整理家庭观察', note: '记录场景、频率与生活影响' },
        { id: 'child-help-school', title: '和老师交换观察', note: '看看家庭与园所有哪些相同或不同' },
        { href: 'blog-article.html?post=3-5-year-olds-adhd-symptoms-vs-typical-kid-behavior-quiz&age=young&from=young', title: '3–5 岁：区分表现与典型发展', note: '专栏文章 · 结合发展阶段观察' },
        { href: 'blog-article.html?post=adhd-assessment-for-children-a-parents-guide-to-tools-forms-and-next-steps&age=young&from=young', title: '儿童评估：家长工具与准备', note: '专栏文章 · 了解评估表格与后续步骤' },
        { href: 'resources.html?age=young&from=young#source-blog', title: '幼儿专题资源与指南', note: '资源中心 · 已按幼儿年龄自动筛选' }
      ],
      educator: [
        { id: 'child-help-school', title: '与家庭沟通', note: '交换具体场景，不替代医学评估' },
        { href: 'blog-article.html?post=3-5-year-olds-adhd-symptoms-vs-typical-kid-behavior-quiz&age=young&from=young', title: '3–5 岁：区分表现与典型发展', note: '专栏文章 · 幼教与照护观察参考' },
        { href: 'resources.html?age=young&scene=intro&from=young#source-blog', title: '幼儿入门科普与资源', note: '资源中心 · 幼儿基础与视频' }
      ]
    },
    school: {
      caregiver: [
        { id: 'child-help-record', title: '整理家庭观察', note: '记录场景、频率与生活影响' },
        { id: 'child-help-school', title: '和老师交换观察', note: '看看家庭与学校有哪些相同或不同' },
        { href: 'blog-article.html?post=does-my-child-have-adhd-kids-quiz-parent-guide&age=young&from=young', title: '学龄儿童：问卷与家长指南', note: '专栏文章 · 梳理家庭与学校观察' },
        { href: 'blog-article.html?post=adhd-vs-dyslexia-quiz-recognizing-overlapping-symptoms&age=young&from=young', title: 'ADHD 与阅读障碍：学习表现鉴别', note: '专栏文章 · 留意读写与专注重叠' },
        { href: 'resources.html?age=young&scene=eval&from=young#source-blog', title: '幼儿评估与学习支持资源', note: '资源中心 · 评估指南与家长阅读' }
      ],
      educator: [
        { id: 'child-help-school', title: '与家庭沟通', note: '交换具体场景，不替代医学评估' },
        { href: 'blog-article.html?post=adhd-vs-dyslexia-quiz-recognizing-overlapping-symptoms&age=young&from=young', title: 'ADHD 与阅读障碍：课堂鉴别参考', note: '专栏文章 · 识别可能重叠的学习困难' },
        { href: 'blog.html?age=young&from=young', title: '幼儿与家长专题文章目录', note: '博客目录 · 查看全部适用文章' }
      ]
    }
  };
  var helpProfiles = child
    ? [
        { id: 'caregiver', label: '家长 / 照护者', intro: '先记录孩子在熟悉日常里的具体表现，再把家庭和学校观察放在一起看。描述行为与影响，不用标签代替事实。', tips: ['选一两个反复出现的场景，记下发生频率、持续时间与当时在做什么。', '也记录哪些提醒、环境或兴趣能帮助孩子顺利完成事情。'], visible: ['child-help-record', 'child-help-school'], items: childHelpItems.preschool.caregiver },
        { id: 'educator', label: '老师 / 学校支持者', intro: '从课堂里能观察到的事情开始描述，并与家庭交换具体信息。学校观察可以帮助了解情境，但不用于判断医学原因。', tips: ['记录任务说明、课堂活动、切换环节和同伴互动中的具体表现。', '讨论一项容易尝试的课堂支持，再和家庭确认它是否有帮助。'], visible: ['child-help-school'], items: childHelpItems.preschool.educator }
      ]
    : senior
      ? [
          { id: 'self', label: '我想了解自己', intro: '可以从近期变化和长期习惯分别记起，再决定要不要找家人陪同沟通。无需自己判断这些变化属于哪一种情况。', tips: ['写下最近反复发生的两三件事，以及它们对生活安排的影响。', '若变化明显、持续或影响日常安全，把记录带给医疗人员讨论。'], visible: ['j-self-3', 'j-self-4', 'j-family-2', 'j-family-3'], items: [{ id: 'j-self-3', title: '尝试日常支持', note: '固定放置、纸笔提醒与清晰步骤' }, { id: 'j-self-4', title: '与家人讨论下一步', note: '把担心和具体变化说清楚' }, { id: 'j-family-2', title: '准备就诊信息', note: '药物、既往情况与观察记录' }, { id: 'j-family-3', title: '整理就诊说明', note: '描述时间线、场景和影响' }, { href: 'blog-article.html?post=adhd-quiz-for-women-over-50-late-diagnosed-symptoms&age=senior&from=senior', title: '较晚出现的注意力线索', note: '专栏文章 · 结合过往经历认识变化' }, { href: 'blog-article.html?post=adhd-or-depression-quiz-identify-overlapping-symptoms-accurately&age=senior&from=senior', title: '专注变化与情绪重叠鉴别', note: '专栏文章 · 了解为何需要完整评估' }, { href: 'resources.html?age=senior&from=senior#videos', title: '老年适读视频与正念支持', note: '资源中心 · 已按老年专区筛选' }] },
          { id: 'family', label: '家属 / 陪伴者', intro: '以尊重本人意愿为前提，先从具体变化和陪伴需求谈起。家属的观察能补充生活情境，但不能替本人或专业人员下结论。', tips: ['询问本人希望你怎样参与；可以陪同、帮忙记录或准备资料。', '沟通时描述看见的变化，避免用责备或诊断标签开场。'], visible: ['j-self-3', 'j-self-4', 'j-family-1', 'j-family-2', 'j-family-3'], items: [{ id: 'j-family-1', title: '怎样开启对话', note: '从具体事情与陪伴开始' }, { id: 'j-family-2', title: '准备就诊信息', note: '药物、病史与生活观察' }, { id: 'j-family-3', title: '整理一页沟通说明', note: '方便本人和医生讨论' }, { id: 'j-self-3', title: '日常里可以怎样帮忙', note: '提醒与安排以本人觉得合适为准' }, { href: 'blog-article.html?post=how-do-they-test-for-adhd-what-an-evaluation-looks-like&age=senior&from=senior', title: '正式评估通常是什么样', note: '专栏文章 · 陪诊前先了解常见步骤' }, { href: 'resources.html?age=senior&scene=eval&from=senior#source-blog', title: '老年评估与陪诊延伸资源', note: '资源中心 · 查看相关文章与书单' }, { href: 'blog.html?age=senior&from=senior', title: '老年与陪伴者专题文章', note: '博客目录 · 浏览适用文章' }] }
        ]
      : adult
        ? [
            { id: 'self', label: '我想了解自己', intro: '先找一个最近反复遇到的困难，试试把步骤和提醒放到眼前；如果问题持续影响生活，再整理材料与专业人员讨论。', tips: ['把“我总做不好”改写成一个具体场景：何时发生、卡在哪一步、带来什么影响。', '一次只改一个外部条件，观察它是否真的让事情更容易。'], visible: ['j-worker-2', 'j-worker-3', 'j-worker-4', 'j-selfer-4'], items: [{ id: 'j-worker-2', title: '拆分任务与安排时间', note: '把步骤、时间和提醒做得可见' }, { id: 'j-worker-3', title: '了解专业评估', note: '结合成长经历与生活影响讨论' }, { id: 'j-worker-4', title: '准备就诊表达', note: '用场景、时间线和后果说明' }, { id: 'j-selfer-4', title: '找到对自己有效的方法', note: '从实际经验与支持条件出发' }, { href: 'blog-article.html?post=adult-adhd-self-report-scale-asrs-v1-1-scoring-and-interpretation-guide&age=adult&from=adult', title: '成人自报量表 ASRS v1.1 指南', note: '专栏文章 · 理解自评结构与讨论方式' }, { href: 'blog-article.html?post=thriving-with-adhd-at-work-strategies-advice-an-adhd-quiz&age=adult&from=adult', title: '职场与时间管理策略', note: '专栏文章 · 可试用的工作流调整' }, { href: 'blog-article.html?post=your-guide-to-an-adult-adhd-diagnosis-what-to-do-after-an-adhd-quiz&age=adult&from=adult', title: '成人测试后下一步指南', note: '专栏文章 · 评估预约与行动整理' }, { href: 'resources.html?age=adult&scene=daily&from=adult#apps', title: '成人效率应用与推荐书单', note: '资源中心 · 播客、应用与书籍' }, { href: 'toolkit.html?from=adult', title: '打开站内专注工具包', note: '工具包 · 视觉计时器与布朗噪音' }] },
            { id: 'family', label: '家人 / 伴侣', intro: '支持可以从倾听和询问开始。由本人决定是否进一步了解；如对方愿意，你可以帮忙记录例子或陪同沟通。', tips: ['先问“最近哪件事最费劲、你希望我怎么帮？”', '尽量谈具体情境和影响，不替对方判断原因。'], visible: ['j-worker-3', 'j-worker-4'], items: [{ id: 'j-worker-3', title: '了解何时考虑评估', note: '整理持续时间与生活影响' }, { id: 'j-worker-4', title: '准备支持性沟通', note: '用具体例子表达关心' }, { href: 'blog-article.html?post=adhd-and-empathy-understanding-your-brains-connection&age=adult&from=adult', title: 'ADHD 与共情力：理解大脑连接', note: '专栏文章 · 从关系与情绪角度理解' }, { href: 'blog-article.html?post=high-functioning-adhd-uncover-hidden-signs-with-our-quiz&age=adult&from=adult', title: '高功能 ADHD：看不见的负担', note: '专栏文章 · 理解外在正常下的内在耗竭' }, { href: 'resources.html?age=adult&scene=support&from=adult#communities', title: '成人支持社区与伴侣参考', note: '资源中心 · 同伴交流与支持资源' }] },
            { id: 'workplace', label: '工作支持者', intro: '从工作本身的卡点讨论支持方式，不推测或要求披露诊断。具体安排应由当事人参与决定。', tips: ['把任务目标、优先顺序和完成步骤写清楚，重要信息尽量留有文字记录。', '讨论减少干扰、拆分阶段或定期短沟通是否有帮助，并一起回看效果。'], visible: ['j-worker-2'], items: [{ id: 'j-worker-2', title: '任务结构与时间支持', note: '明确下一步、提醒与收尾安排' }, { href: 'blog-article.html?post=thriving-with-adhd-at-work-strategies-advice-an-adhd-quiz&age=adult&from=adult', title: '在工作中支持 ADHD 的策略', note: '专栏文章 · 环境、节奏与协作调整' }, { href: 'resources.html?age=adult&scene=daily&from=adult#books', title: '成人日常策略与推荐书单', note: '资源中心 · 职场阅读与实用方法' }] }
          ]
        : [
            { id: 'student', label: '青少年本人', intro: '你可以先选最困扰的一两件事，找一位愿意听你说的成年人聊聊。你不需要先判断原因，也不必一次讲完所有事情。', tips: ['试着描述“什么时候最难、已经影响到什么、哪种帮助会轻松一点”。', '如果学习或生活中的困难持续影响你，可以和家长、老师或医疗人员一起商量下一步。'], visible: [], items: [{ id: 'j-student-1', title: '回看自己的具体体验', note: '从学习、家庭和同伴情境里挑一件开始说' }, { href: 'blog-article.html?post=adhd-in-teens-spot-signs-support-success-take-a-quiz&age=youth&from=youth', title: '青少年 ADHD：识别迹象与支持', note: '专栏文章 · 学校与日常里的应对切入点' }, { href: 'blog-article.html?post=tiktok-adhd-fact-fiction-your-adhd-quiz-for-real-signs&age=youth&from=youth', title: '社媒上的多动症：事实与误区', note: '专栏文章 · 更审慎地核对线上信息' }, { href: 'resources.html?age=youth&from=youth#apps', title: '青少年适用专注应用与工具', note: '资源中心 · 已按青少年筛选' }, { href: 'toolkit.html?from=youth', title: '打开站内专注工具包', note: '工具包 · 视觉计时器与布朗噪音' }] },
            { id: 'caregiver', label: '家长 / 照护者', intro: '把孩子的感受、家庭观察和学校反馈分开整理，再一起看哪些困难反复出现、影响到日常。', tips: ['先听孩子自己的描述，避免把一次表现直接变成结论。', '观察记录只用于沟通；是否评估由家庭与专业人员结合情况讨论。'], visible: ['j-parent-1-section', 'observe', 'checklist', 'teacher'], items: [{ id: 'j-parent-1-section', title: '先和孩子好好开口', note: '倾听感受，再一起商量' }, { id: 'observe', title: '记录家庭观察', note: '把行为放回具体场景' }, { id: 'checklist', title: '考虑是否寻求评估', note: '结合持续时间和生活影响' }, { id: 'teacher', title: '准备家校沟通', note: '由家庭填写的沟通模板' }, { href: 'blog-article.html?post=teen-adhd-school-success-15-classroom-solutions-quiz&age=youth&from=youth', title: '青少年课堂 15 项支持思路', note: '专栏文章 · 可与老师讨论的课堂调整' }, { href: 'blog-article.html?post=how-do-they-test-for-adhd-what-an-evaluation-looks-like&age=youth&from=youth', title: '正式评估通常是什么样', note: '专栏文章 · 了解访谈与量表流程' }, { href: 'resources.html?age=youth&scene=eval&from=youth#source-blog', title: '青少年评估与家长资源', note: '资源中心 · 指南、视频与阅读' }] },
            { id: 'educator', label: '老师 / 学校支持者', intro: '聚焦课堂里看得到的行为和支持需求，并与家庭协作。教师提供的是情境信息，不是医学诊断。', tips: ['记录行为出现的课程、任务和转换环节，避免只写“注意力差”。', '和家庭讨论一项具体、可回看的支持安排，并尊重学生的感受。'], visible: ['teacher'], items: [{ id: 'teacher', title: '家校沟通模板', note: '由家庭整理后与学校讨论' }, { href: 'blog-article.html?post=teen-adhd-school-success-15-classroom-solutions-quiz&age=youth&from=youth', title: '青少年课堂 15 项支持思路', note: '专栏文章 · 课堂任务与环境支持' }, { href: 'blog.html?age=youth&scene=daily&from=youth', title: '青少年日常与课堂支持文章', note: '博客目录 · 浏览更多校园相关文章' }] }
          ];

  body.classList.add('age-page');
  var shell = document.createElement('section');
  shell.className = 'age-shell';
  var compactLabels = ['表现', '测试', '小游戏', '帮助'];
  var tabButtons = labels.map(function (label, i) {
    return '<button type="button" id="age-tab-' + i + '" role="tab" aria-controls="age-panel-' + i + '" aria-selected="' + (i === 0) + '" tabindex="' + (i === 0 ? '0' : '-1') + '">' + '<span class="age-tab-full">' + label + '</span><span class="age-tab-short" aria-hidden="true">' + compactLabels[i] + '</span></button>';
  }).join('');
  shell.innerHTML = '<header class="age-card-head"><div class="age-card-row"><strong>' + name + '与 ADHD</strong>' +
    '<nav class="age-card-tabs" role="tablist" aria-label="' + name + '栏目">' + tabButtons + '</nav></div>' +
    (child ? '<div class="age-child-choice" role="group" aria-label="选择孩子年龄"><span>孩子的年龄</span><button type="button" aria-pressed="true" data-child-range="preschool">学龄前 3–5 岁</button><button type="button" aria-pressed="false" data-child-range="school">学龄儿童 6–12 岁</button></div>' : '') + '</header>' +
    '<div class="age-card-intro"><div><p class="age-kicker">' + age + '</p><h1>先了解表现，再选择下一步。</h1><p>' + lead + '</p></div><button type="button" class="age-primary" data-select-screen>开始测试 <span aria-hidden="true">→</span></button></div>' +
    '<div class="age-panel-stack">' + labels.map(function (_, i) { return '<section class="age-content-card" id="age-panel-' + i + '" role="tabpanel" aria-labelledby="age-tab-' + i + '"' + (i ? ' hidden' : '') + '><p class="age-panel-number">0' + (i + 1) + ' / ' + ['了解', '测试', '体验', '支持'][i] + '</p><h2 class="age-panel-title">' + titles[i] + '</h2><div class="age-panel-body"></div></section>'; }).join('') +
    '</div><p class="age-card-note">本页内容用于教育和沟通准备。页面中的测试、观察清单和小游戏都不能单独判断 ADHD；如困扰持续影响生活，可与具备资质的专业人员讨论。</p>';

  var main = document.querySelector('main');
  main.insertBefore(shell, main.firstChild);
  var backToTop = document.createElement('button');
  backToTop.type = 'button';
  backToTop.className = 'age-back-top';
  backToTop.setAttribute('aria-label', '回到页面顶端');
  backToTop.innerHTML = '<span aria-hidden="true">↑</span><span>回到顶端</span>';
  backToTop.hidden = true;
  document.body.appendChild(backToTop);
  function syncBackToTop() {
    var scrollTop = Math.max(window.scrollY || 0, document.documentElement.scrollTop || 0, document.body.scrollTop || 0);
    backToTop.hidden = scrollTop < 160;
  }
  window.addEventListener('scroll', syncBackToTop, { passive: true });
  document.addEventListener('scroll', syncBackToTop, { passive: true, capture: true });
  backToTop.addEventListener('click', function () {
    var reducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    window.scrollTo({ top: 0, behavior: reducedMotion ? 'auto' : 'smooth' });
  });
  syncBackToTop();
  var siteHeader = document.querySelector('.dio-site-head');
  var cardBar = shell.querySelector('.age-card-head');
  function syncStickyHeights() {
    shell.style.setProperty('--age-site-head', (siteHeader ? siteHeader.getBoundingClientRect().height : 0) + 'px');
    shell.style.setProperty('--age-card-bar', cardBar.getBoundingClientRect().height + 'px');
  }
  syncStickyHeights();
  window.addEventListener('resize', syncStickyHeights);
  if (window.ResizeObserver) {
    var sizeObserver = new ResizeObserver(syncStickyHeights);
    if (siteHeader) sizeObserver.observe(siteHeader);
    sizeObserver.observe(cardBar);
  }

  var panels = [].slice.call(shell.querySelectorAll('.age-content-card'));
  var tabs = [].slice.call(shell.querySelectorAll('[role="tab"]'));
  var containers = panels.map(function (panel) { return panel.querySelector('.age-panel-body'); });
  function move(selector, index) {
    var element = document.querySelector(selector);
    if (element && !shell.contains(element)) containers[index].appendChild(element);
  }
  // Move current reading sections out of the retired page layout.
  if (!child) {
    traits.forEach(function (selector) { move(selector, 0); });
    support.forEach(function (selector) { move(selector, 3); });
    [].slice.call(main.children).forEach(function (element) { if (element !== shell) element.remove(); });
  } else {
    containers[0].innerHTML = '<p class="age-section-lead">以下是家长观察时可参考的日常例子，不是诊断标准。留意这些情况是否反复出现、与同龄发展相比是否明显、以及是否影响生活；偶尔出现不代表 ADHD。</p>' +
      '<div class="age-child-scenes" data-range="preschool"><section id="child-topic-scenes"><p class="age-topic-kicker">01 / 日常观察</p><h3>学龄前：游戏、照护与活动转换</h3><ul><li>玩喜欢的游戏时也常很快转去别的活动，或还没听完简单指令就开始做下一件事。</li><li>用餐、听故事或参加集体活动时，常离开座位、动个不停，或很难等轮流。</li><li>容易抢话、伸手拿别人的东西，活动转换时需要较多提醒才跟得上。</li></ul><p>学龄前孩子本来就会活动、探索和需要成人提醒。请看一段时间里的整体情境，而不是单独看其中一条。</p></section><section id="child-topic-school"><p class="age-topic-kicker">02 / 日常观察</p><h3>学龄儿童：课堂、作业与同伴相处</h3><ul><li>听课或完成作业时容易被声音、窗外动静带走，漏听步骤或忘记刚交代的事情。</li><li>知道要做什么，却迟迟没开始；开始后容易跳步、遗漏细节，或需要多次提醒才能收尾。</li><li>常找不到文具、作业本或水杯；估时间困难，作业和日常准备容易拖到最后。</li><li>小组活动或游戏中容易插话、抢先行动、难等轮次，或因为反复被提醒而和同伴闹不愉快。</li></ul><p>可把家庭与学校观察分开记，了解困难发生在哪些场景、多久一次，以及学习、关系或家庭日常受到什么影响。</p></section><section id="child-topic-observe"><p class="age-topic-kicker">03 / 观察方法</p><h3>把“注意力差”换成具体例子</h3><p>记下当时的任务、环境、行为、频率和后果；同时写下哪些情境更顺利、什么提醒有帮助。观察记录用于和家长、老师或专业人员沟通，不用于自行判断。</p></section></div>';
    containers[3].innerHTML = '<section id="child-help-record"><h3>整理家庭观察</h3><p>写下什么时候发生、发生了几次、持续多久、对孩子或家庭造成什么影响。也记下哪些环境或提醒能让事情顺利一些。</p></section><section id="child-help-school"><h3>与学校交换具体信息</h3><p>若困难也出现在幼儿园或学校，可和老师讨论相似与不同的情境；重点是共同理解需要什么支持，不要求老师作医学判断。</p></section><p class="age-contact-note">需要反馈或联系，请使用页脚联系方式。</p>';
    [].slice.call(main.children).forEach(function (element) { if (element !== shell) element.hidden = true; });
  }

  function enhanceUnderstandingSections(container) {
    var secs = [].slice.call(container.querySelectorAll('.ysec, .age-child-scenes > section'));
    secs.forEach(function (sec, idx) {
      if (sec.querySelector('.age-detail-fold')) return;
      var wrap = sec.querySelector('.ywrap') || sec;
      var heading = wrap.querySelector('h2, h3');
      if (!heading) return;
      var lead = wrap.querySelector('.ysec-lead');
      var firstPara = !lead && wrap.querySelector('p:not(.ysec-kicker):not(.age-topic-kicker)');
      var summarySource = lead || firstPara;
      var tldrText = summarySource ? summarySource.textContent.trim() : heading.textContent.trim();
      if (summarySource && summarySource === lead) lead.remove();

      var detailNodes = [];
      var node = heading.nextSibling;
      while (node) {
        var next = node.nextSibling;
        detailNodes.push(node);
        node = next;
      }
      if (!detailNodes.length) return;

      var tldr = document.createElement('p');
      tldr.className = 'age-tldr';
      tldr.innerHTML = '<strong>核心结论：</strong><span></span>';
      tldr.querySelector('span').textContent = tldrText;

      var fold = document.createElement('details');
      fold.className = 'age-detail-fold';
      if (idx === 0) fold.open = true;
      var sum = document.createElement('summary');
      sum.innerHTML = '<span>展开详细说明与日常举例</span><span class="age-fold-chev" aria-hidden="true">▾</span>';
      var bodyWrap = document.createElement('div');
      bodyWrap.className = 'age-fold-body';
      detailNodes.forEach(function (childNode) { bodyWrap.appendChild(childNode); });
      fold.append(sum, bodyWrap);
      wrap.append(tldr, fold);
    });
  }
  enhanceUnderstandingSections(containers[0]);

  if (child) {

    shell.querySelectorAll('[data-child-range]').forEach(function (button) {
      button.addEventListener('click', function () {
        shell.querySelectorAll('[data-child-range]').forEach(function (candidate) {
          candidate.setAttribute('aria-pressed', String(candidate === button));
        });
        var schoolAge = button.dataset.childRange === 'school';
        document.getElementById('child-screen-description').textContent = schoolAge
          ? '当前选择：学龄儿童 6–12 岁。由家长按课堂、作业和日常生活中的实际观察填写。'
          : '当前选择：学龄前 3–5 岁。由家长结合孩子的发展阶段，按游戏、照护和集体活动中的实际观察填写。';
        var testSource = 'quiz.html?age=young&range=' + (schoolAge ? 'school' : 'preschool') + '&embedded=1&from=age_section';
        if (testFrame.getAttribute('src') !== testSource) testFrame.src = testSource;
        syncChildGames(schoolAge);
        containers[0].querySelector('.age-child-scenes').dataset.range = schoolAge ? 'school' : 'preschool';
        shell.querySelector('.age-kicker').textContent = (schoolAge ? '学龄儿童 6–12 岁' : '学龄前 3–5 岁') + ' · 家长观察';
        var schoolTopic = shell.querySelector('.age-index-understanding [href="#child-topic-school"]');
        var observeTopic = shell.querySelector('.age-index-understanding [href="#child-topic-observe"]');
        schoolTopic.hidden = !schoolAge;
        observeTopic.hidden = false;
        shell.querySelector('.age-index-understanding [href="#child-topic-scenes"]').hidden = schoolAge;
        shell.querySelectorAll('.age-index-understanding .age-topic-link:not([hidden]) .age-topic-index').forEach(function (number, index) {
          number.textContent = String(index + 1).padStart(2, '0');
        });
        currentChildRange = schoolAge ? 'school' : 'preschool';
        var visibleSec = containers[0].querySelector(schoolAge ? '#child-topic-school' : '#child-topic-scenes');
        var visibleFold = visibleSec && visibleSec.querySelector('.age-detail-fold');
        if (visibleFold) visibleFold.open = true;
        if (typeof syncUnderstandingRecommendation === 'function') syncUnderstandingRecommendation();
        var activeHelpBtn = helpChooser && helpChooser.querySelector('[aria-pressed="true"]');
        if (activeHelpBtn) selectHelpRole(activeHelpBtn.dataset.helpRole);
      });
    });
  }

  var testAge = child ? 'young' : senior ? 'senior' : adult ? 'adult' : 'youth';
  var ageResourceLinks = {
    young: {
      preschool: { href: 'blog-article.html?post=3-5-year-olds-adhd-symptoms-vs-typical-kid-behavior-quiz&age=young&from=young', title: '推荐阅读：3–5 岁表现与典型发展区分', note: '专栏文章 · 按当前所选「学龄前 3–5 岁」匹配' },
      school: { href: 'blog-article.html?post=does-my-child-have-adhd-kids-quiz-parent-guide&age=young&from=young', title: '推荐阅读：学龄儿童问卷与家长指南', note: '专栏文章 · 按当前所选「学龄儿童 6–12 岁」匹配' }
    },
    youth: { href: 'blog-article.html?post=adhd-in-teens-spot-signs-support-success-take-a-quiz&age=youth&from=youth', title: '推荐阅读：青少年 ADHD 识别与支持指南', note: '专栏文章 · 浏览更多青少年专题文章与资源' },
    adult: { href: 'blog-article.html?post=adult-adhd-self-report-scale-asrs-v1-1-scoring-and-interpretation-guide&age=adult&from=adult', title: '推荐阅读：成人 ADHD 自评量表与日常策略', note: '专栏文章 · 浏览更多成人专题文章与资源' },
    senior: { href: 'blog-article.html?post=adhd-quiz-for-women-over-50-late-diagnosed-symptoms&age=senior&from=senior', title: '推荐阅读：较晚出现的注意力线索与应对', note: '专栏文章 · 浏览更多老年适读文章与资源' }
  };
  var understandingRecWrap = document.createElement('nav');
  understandingRecWrap.className = 'age-topic-index-list age-understanding-resources';
  understandingRecWrap.setAttribute('aria-label', name + '延伸文章与资源');
  function syncUnderstandingRecommendation() {
    var articleEntry = child ? ageResourceLinks.young[currentChildRange] : ageResourceLinks[testAge];
    var items = [
      articleEntry,
      { href: 'resources.html?age=' + testAge + '&from=' + testAge + '#source-blog', title: '进入' + name + '专属资源与文章列表', note: '资源中心 · 已自动筛选「' + name + '」相关内容' }
    ];
    understandingRecWrap.innerHTML = '<p class="age-section-lead">延伸阅读与资源：</p>' + items.map(topicLink).join('');
  }
  syncUnderstandingRecommendation();
  containers[0].appendChild(understandingRecWrap);
  var testAnchor = adult ? ' id="j-selfer-3"' : testAge === 'youth' ? ' id="j-student-2"' : '';
  containers[1].innerHTML = (child ? '<p id="child-screen-description"></p>' : '') +
    '<iframe class="age-test-frame"' + testAnchor + ' title="' + name + '测试表单与结果" src="quiz.html?age=' + testAge + '&embedded=1&from=age_section" loading="lazy" height="680"></iframe>';
  var testFrame = containers[1].querySelector('iframe');
  containers[2].innerHTML = '<p class="age-games-description" id="practice">舒尔特方格、红绿灯反应、记忆翻牌、颜色干扰和呼吸气泡，使用本年龄段对应的固定难度。</p>' +
    (child ? '<p class="age-games-preschool">学龄前 3–5 岁暂不开放小游戏。请在页首选择“学龄儿童 6–12 岁”，由家长陪同了解玩法后体验。</p>' : '') +
    '<iframe class="age-games-frame" title="' + name + '五款专注小游戏"' + (child ? ' hidden' : ' src="game/focus.html?age=' + testAge + '"') + ' loading="lazy" height="900"></iframe>';
  var gameFrame = containers[2].querySelector('iframe');
  function syncGamesState() {
    if (!gameFrame.getAttribute('src')) return;
    gameFrame.contentWindow.postMessage({ type: 'dio-games-theme', dim: document.documentElement.classList.contains('dim') }, location.origin);
    gameFrame.contentWindow.postMessage({ type: 'dio-games-active', active: !panels[2].hidden && document.visibilityState !== 'hidden' }, location.origin);
  }
  function syncChildGames(schoolAge) {
    gameFrame.hidden = !schoolAge;
    containers[2].querySelector('.age-games-preschool').hidden = schoolAge;
    if (schoolAge) {
      var source = 'game/focus.html?age=young&range=school';
      if (gameFrame.getAttribute('src') !== source) gameFrame.src = source;
    } else if (gameFrame.hasAttribute('src')) gameFrame.removeAttribute('src');
    syncGamesState();
  }
  gameFrame.addEventListener('load', syncGamesState);
  document.addEventListener('visibilitychange', syncGamesState);
  new MutationObserver(syncGamesState).observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
  window.addEventListener('message', function (event) {
    if (event.origin !== location.origin || event.source !== gameFrame.contentWindow || !event.data) return;
    if (event.data.type === 'dio-games-layout' && Number.isFinite(event.data.height)) gameFrame.height = String(Math.min(20000, Math.max(200, Math.ceil(event.data.height))));
    if (event.data.type === 'dio-games-stage' && !panels[2].hidden) {
      var offset = (siteHeader ? siteHeader.getBoundingClientRect().height : 0) + cardBar.getBoundingClientRect().height + 24;
      window.scrollTo({ top: Math.max(0, gameFrame.getBoundingClientRect().top + window.scrollY - offset), behavior: 'instant' });
    }
  });
  window.addEventListener('message', function (event) {
    if (event.origin !== location.origin || event.source !== testFrame.contentWindow || !event.data) return;
    if (event.data.type === 'dio-test-layout' && Number.isFinite(event.data.height)) {
      testFrame.height = String(Math.min(30000, Math.max(200, Math.ceil(event.data.height))));
    }
    if (event.data.type === 'dio-test-stage' && ['setup', 'questions', 'result'].indexOf(event.data.stage) >= 0 && !panels[1].hidden) {
      var offset = (siteHeader ? siteHeader.getBoundingClientRect().height : 0) + cardBar.getBoundingClientRect().height + 24;
      window.scrollTo({ top: Math.max(0, testFrame.getBoundingClientRect().top + window.scrollY - offset), behavior: 'instant' });
    }
  });
  function syncTestTheme() {
    testFrame.contentWindow.postMessage({
      type: 'dio-test-theme',
      dim: document.documentElement.classList.contains('dim'),
      large: senior && document.documentElement.classList.contains('dio-large-text')
    }, location.origin);
  }
  testFrame.addEventListener('load', syncTestTheme);
  new MutationObserver(syncTestTheme).observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
  document.addEventListener('click', function (event) {
    var button = event.target.closest('#open-quiz, #open-quiz-w, #open-quiz-w2');
    if (button) { event.preventDefault(); event.stopImmediatePropagation(); select(1, true); }
  }, true);

  function topicLink(topic, index) {
    var href = topic.href || '#' + topic.id;
    return '<a class="age-topic-link" href="' + href + '"><span class="age-topic-index">' + String(index + 1).padStart(2, '0') + '</span><span><strong>' + topic.title + '</strong><small>' + topic.note + '</small></span><span class="age-topic-arrow" aria-hidden="true">→</span></a>';
  }
  function addTopicIndex(panelIndex, topics, intro, className) {
    var nav = document.createElement('nav');
    nav.className = 'age-topic-index-list ' + className;
    nav.setAttribute('aria-label', panelIndex === 0 ? '表现主题索引' : '支持主题索引');
    nav.innerHTML = '<p class="age-section-lead">' + intro + '</p>' + topics.map(topicLink).join('');
    containers[panelIndex].insertBefore(nav, containers[panelIndex].firstChild);
  }
  addTopicIndex(0, guides, child
    ? '选择年龄段后，下面只显示对应的观察场景。关注持续性和生活影响，避免用单次行为下结论。'
    : senior
      ? '先区分“偶尔忘记”和“持续影响日常”的具体变化；出现明显或近期加重的变化时，优先咨询医疗人员。'
      : adult
        ? '从具体情境开始：表现是否反复出现、持续多久、在哪些场景发生，以及它实际影响了什么。'
        : '先看学习、家庭和同伴情境中的具体经历；偶尔分心不等于 ADHD，重要的是持续性和实际影响。', 'age-index-understanding');
  var helpChooser = document.createElement('div');
  helpChooser.className = 'age-help-chooser';
  helpChooser.setAttribute('role', 'group');
  helpChooser.setAttribute('aria-label', '选择你的身份');
  helpChooser.innerHTML = '<p class="age-help-prompt">先选择与你最接近的身份</p>' + helpProfiles.map(function (profile) {
    return '<button type="button" class="age-help-option" data-help-role="' + profile.id + '" aria-pressed="false">' + profile.label + '</button>';
  }).join('');
  var helpGuidance = document.createElement('section');
  helpGuidance.className = 'age-help-guidance';
  helpGuidance.id = 'age-help-next-step';
  helpGuidance.hidden = true;
  var helpIndex = document.createElement('nav');
  helpIndex.className = 'age-topic-index-list age-index-support';
  helpIndex.setAttribute('aria-label', '针对当前身份的帮助索引');
  helpIndex.hidden = true;
  containers[3].insertBefore(helpIndex, containers[3].firstChild);
  containers[3].insertBefore(helpGuidance, helpIndex);
  containers[3].insertBefore(helpChooser, helpGuidance);

  function selectHelpRole(roleId) {
    var profile = helpProfiles.filter(function (item) { return item.id === roleId; })[0];
    if (!profile) return;
    var items = (child && childHelpItems[currentChildRange] && childHelpItems[currentChildRange][roleId])
      ? childHelpItems[currentChildRange][roleId]
      : profile.items;
    helpChooser.querySelectorAll('[data-help-role]').forEach(function (button) {
      button.setAttribute('aria-pressed', String(button.dataset.helpRole === roleId));
    });
    helpGuidance.hidden = false;
    helpGuidance.innerHTML = '<p class="age-help-eyebrow">给你的一步建议</p><h3>' + profile.label + '</h3><p>' + profile.intro + '</p><ul>' + profile.tips.map(function (tip) { return '<li>' + tip + '</li>'; }).join('') + '</ul>';
    helpIndex.hidden = false;
    helpIndex.innerHTML = '<p class="age-section-lead">按你现在最需要的内容继续：</p>' + items.map(topicLink).join('');
    containers[3].querySelectorAll('.ysec, [id^="child-help-"]').forEach(function (section) {
      section.hidden = profile.visible.indexOf(section.id) < 0;
    });
  }
  helpChooser.querySelectorAll('[data-help-role]').forEach(function (button) {
    button.addEventListener('click', function () { selectHelpRole(button.dataset.helpRole); });
  });
  containers[3].querySelectorAll('.ysec, [id^="child-help-"]').forEach(function (section) { section.hidden = true; });
  if (child) shell.querySelector('[data-child-range="preschool"]').click();

  function select(index, focus) {
    panels.forEach(function (panel, i) { panel.hidden = i !== index; });
    syncGamesState();
    tabs.forEach(function (tab, i) {
      tab.setAttribute('aria-selected', String(i === index));
      tab.tabIndex = i === index ? 0 : -1;
    });
    if (focus) {
      tabs[index].focus({ preventScroll: true });
      tabs[index].scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }
  }
  tabs.forEach(function (tab, index) {
    tab.addEventListener('click', function () { select(index); });
    tab.addEventListener('keydown', function (event) {
      var next = event.key === 'Home' ? 0 : event.key === 'End' ? 3 :
        event.key === 'ArrowDown' || event.key === 'ArrowRight' ? (index + 1) % 4 :
          event.key === 'ArrowUp' || event.key === 'ArrowLeft' ? (index + 3) % 4 : -1;
      if (next >= 0) { event.preventDefault(); select(next, true); }
    });
  });
  shell.querySelector('[data-select-screen]').addEventListener('click', function () { select(1, true); });

  function revealTopic(hash) {
    var target = document.getElementById(hash.slice(1));
    if (!target) return null;
    var index = panels.findIndex(function (panel) { return panel.contains(target); });
    if (index === -1) return null;
    var fold = target.querySelector('.age-detail-fold') || target.closest('.age-detail-fold');
    if (fold) fold.open = true;
    if (index === 3) {
      var section = target.closest('.ysec, [id^="child-help-"]');
      if (section && section.hidden) {
        var profile = helpProfiles.find(function (item) { return item.visible.includes(section.id); });
        if (profile) selectHelpRole(profile.id);
      }
    }
    select(index);
    return target;
  }
  document.addEventListener('click', function (event) {
    var link = event.target.closest('a[href^="#"]');
    if (link) revealTopic(link.hash);
  }, true);
  window.addEventListener('hashchange', function () { revealTopic(location.hash); });
  var initialTopic = revealTopic(location.hash);
  if (initialTopic) requestAnimationFrame(function () { initialTopic.scrollIntoView({ block: 'start' }); });
})();

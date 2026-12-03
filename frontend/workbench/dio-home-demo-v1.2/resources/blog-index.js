(function () {
  'use strict';

  var allAges = ['young', 'youth', 'adult', 'senior'];
  var articles = [
    { title: '他们如何检测 ADHD？评估过程通常是什么样', date: '2026/10/19', author: 'Tessa Lin', slug: 'how-do-they-test-for-adhd-what-an-evaluation-looks-like', kind: '评估与诊断', ages: allAges, summary: '梳理正式评估常见的访谈、量表、成长经历与多场景信息，说明在线筛查适合放在什么位置。' },
    { title: '成人 ADHD 自报量表 ASRS v1.1 评分与解释指南', date: '2026/09/18', author: 'Tessa Lin', slug: 'adult-adhd-self-report-scale-asrs-v1-1-scoring-and-interpretation-guide', kind: '成人自我观察', ages: ['adult', 'senior'], summary: '介绍成人自评量表的结构和阅读思路，帮助把分数转成可供讨论的日常例子。' },
    { title: 'ADD 真的存在吗？这个术语今天意味着什么', date: '2026/08/21', author: 'Tessa Lin', slug: 'is-add-real-what-the-term-means-today', kind: '概念与术语', ages: allAges, summary: '解释 ADD 旧称与当代 ADHD 术语之间的关系，以及注意力不集中表现可能呈现的样子。' },
    { title: '儿童 ADHD 评估：家长工具、表格与后续步骤', date: '2026/07/30', author: 'Julian Navarro', slug: 'adhd-assessment-for-children-a-parents-guide-to-tools-forms-and-next-steps', kind: '儿童与家长', ages: ['young', 'youth'], summary: '围绕儿童评估准备，整理家长可留意的观察、学校信息和后续沟通方向。' },
    { title: 'ADHD 测试意味着什么？如何安全使用筛查工具', date: '2026/07/15', author: 'Julian Navarro', slug: 'tdah-test-what-it-means-and-how-to-use-adhd-screening-safely', kind: '筛查与评估', ages: allAges, summary: '区分自我筛查和专业评估，说明如何理解结果、记录体验并决定下一步。' },
    { title: 'DSM-IV 与 DSM-5：ADD、ADHD 标准的变化', date: '2026/07/03', author: 'Julian Navarro', slug: 'dsm-iv-add-adhd-and-dsm-5-adhd-criteria-explained', kind: '标准与评估', ages: allAges, summary: '从术语和评估框架的变化入手，介绍不同版本标准的背景与使用边界。' },
    { title: 'ADHD 是心理障碍吗？关于分类的清晰指南', date: '2026/06/25', author: 'Julian Navarro', slug: 'is-adhd-a-psychological-disorder-a-clear-guide-to-the-classification', kind: '概念与术语', ages: allAges, summary: '介绍 ADHD 在分类体系中的位置，并区分医学分类与对个人的价值判断。' },
    { title: 'ADHD 在大脑中由什么引起：多巴胺、大脑网络与发育', date: '2026/06/17', author: 'Tessa Lin', slug: 'what-causes-adhd-in-the-brain-dopamine-brain-networks-and-development-explained', kind: '大脑与成因', ages: allAges, summary: '概览研究中关于神经递质、大脑网络和发育因素的讨论，不把复杂成因简化为单一解释。' },
    { title: 'ADHD 的成因和关键风险因素解析', date: '2026/06/11', author: 'Julian Navarro', slug: 'causes-of-adhd-and-key-risk-factors-explained', kind: '大脑与成因', ages: allAges, summary: '整理遗传、发育与环境因素如何共同影响风险，并说明风险因素不等于个人诊断。' },
    { title: 'ADHD 成因解析：风险因素、大脑发育与常见误解', date: '2026/06/08', author: 'Julian Navarro', slug: 'adhd-causes-explained-by-risk-factors-brain-development-and-myths', kind: '大脑与成因', ages: allAges, summary: '围绕常见成因疑问梳理大脑发育和风险因素，帮助辨别过度简化的说法。' },
    { title: '谁可以提供正式的 ADHD 诊断？', date: '2026/06/01', author: 'Julian Navarro', slug: 'who-can-provide-an-official-adhd-diagnosis', kind: '评估与诊断', ages: allAges, summary: '概述可能参与 ADHD 评估的专业人员，以及预约前可以了解的评估流程。' },
    { title: 'DSM-5 关于注意力缺陷多动障碍的诊断标准', date: '2026/03/21', author: 'Tessa Lin', slug: 'dsm-5-criteria-for-attention-deficit-disorder-adhd', kind: '标准与评估', ages: allAges, summary: '介绍 DSM-5 标准的主要组成，并提醒标准需要结合发展史和生活影响理解。' },
    { title: 'DSM-5 ADHD 诊断标准：成人和家长完整指南', date: '2026/03/10', author: 'Tessa Lin', slug: 'dsm-5-adhd-criteria-a-complete-guide-for-adults-and-parents', kind: '标准与评估', ages: allAges, summary: '面向成人与照护者概览 ADHD 诊断标准及不同生活阶段评估时会考虑的信息。' },
    { title: 'ADHD DSM-5 标准：症状、表现形式和诊断详解', date: '2026/02/20', author: 'Tessa Lin', slug: 'adhd-dsm-5-criteria-symptoms-presentations-and-diagnosis-explained', kind: '标准与评估', ages: allAges, summary: '汇总常见症状表现和不同类型，并说明评估还需考虑持续时间、场景与功能影响。' },
    { title: 'ADD 与 ADHD：区别何在？哪个术语更合适', date: '2026/02/04', author: 'Julian Navarro', slug: 'add-vs-adhd-what-is-the-difference-and-which-term-is-correct', kind: '概念与术语', ages: allAges, summary: '对照 ADD 旧称和 ADHD 当前用语，帮助把日常描述与正式评估语言对应起来。' },
    { title: 'ADHD 与共情力：理解大脑连接', date: '2026/01/26', author: 'Julian Navarro', slug: 'adhd-and-empathy-understanding-your-brains-connection', kind: '日常体验', ages: allAges, summary: '从情绪理解和人际互动角度讨论 ADHD 相关体验，避免用单一标签概括个体差异。' },
    { title: 'ADHD 与阅读障碍：识别可能重叠的学习表现', date: '2025/12/25', author: 'Julian Navarro', slug: 'adhd-vs-dyslexia-quiz-recognizing-overlapping-symptoms', kind: '学习与鉴别', ages: ['young', 'youth', 'adult'], summary: '介绍注意力和阅读学习困难可能同时出现的情形，以及观察学习场景的价值。' },
    { title: '50 岁以上女性 ADHD 自测：识别较晚出现的线索', date: '2025/12/15', author: 'Julian Navarro', slug: 'adhd-quiz-for-women-over-50-late-diagnosed-symptoms', kind: '老年与女性', ages: ['adult', 'senior'], summary: '聚焦较晚被识别的女性 ADHD 体验，鼓励结合人生经历与现实影响寻求专业讨论。' },
    { title: 'ADHD 或抑郁：如何留意可能重叠的表现', date: '2025/12/05', author: 'Julian Navarro', slug: 'adhd-or-depression-quiz-identify-overlapping-symptoms-accurately', kind: '共存与鉴别', ages: ['adult', 'senior'], summary: '比较注意力、动力和情绪变化可能出现的重叠，提醒通过完整评估寻找原因。' },
    { title: '青少年 ADHD：课堂成功的 15 项支持思路', date: '2025/11/27', author: 'Julian Navarro', slug: 'teen-adhd-school-success-15-classroom-solutions-quiz', kind: '青少年支持', ages: ['youth'], summary: '围绕课堂任务、环境和沟通整理可讨论的支持方法，帮助青少年表达具体需要。' },
    { title: '成人 ADHD 自测与应对指南：症状、评估和日常策略', date: '2025/11/20', author: 'Julian Navarro', slug: 'adult-adhd-quiz-guide-symptoms-diagnosis-and-thriving-daily', kind: '成人自我观察', ages: ['adult', 'senior'], summary: '从成人日常表现、评估路径和可尝试的生活支持角度提供整体梳理。' },
    { title: 'TikTok 多动症：事实、误区与真实迹象', date: '2025/11/13', author: 'Julian Navarro', slug: 'tiktok-adhd-fact-fiction-your-adhd-quiz-for-real-signs', kind: '信息辨别', ages: ['youth', 'adult'], summary: '讨论社交媒体上的 ADHD 内容如何影响自我判断，并提供更审慎的核对方向。' },
    { title: '成人 ADHD 诊断指南：完成测试后该怎么做', date: '2025/11/11', author: 'Julian Navarro', slug: 'your-guide-to-an-adult-adhd-diagnosis-what-to-do-after-an-adhd-quiz', kind: '评估与后续', ages: ['adult', 'senior'], summary: '把筛查后的观察、评估预约准备和支持选择整理成成人可执行的后续步骤。' },
    { title: '3–5 岁儿童：多动症表现与典型儿童行为及评估', date: '2025/10/30', author: 'Julian Navarro', slug: '3-5-year-olds-adhd-symptoms-vs-typical-kid-behavior-quiz', kind: '幼儿与家长', ages: ['young'], summary: '对照幼儿期常见发展行为与持续性困难，强调结合多个场景观察并避免仓促下结论。' },
    { title: '在工作中实现 ADHD 蓬勃发展：策略与建议', date: '2025/10/27', author: 'Julian Navarro', slug: 'thriving-with-adhd-at-work-strategies-advice-an-adhd-quiz', kind: '成人日常支持', ages: ['adult', 'senior'], summary: '聚焦工作中的时间、组织和任务启动挑战，整理可以尝试的环境与流程调整。' },
    { title: 'ADHD 与躁郁症筛查：测试前了解症状和区别', date: '2025/10/11', author: 'Julian Navarro', slug: 'adhd-vs-bipolar-quiz-symptoms-clarity-before-your-test', kind: '共存与鉴别', ages: ['adult', 'senior'], summary: '讨论两类状况在注意力、冲动与情绪变化上的表面重叠，以及专业鉴别的必要性。' },
    { title: '什么是多动症？症状、类型和诊断指南', date: '2025/10/08', author: 'Julian Navarro', slug: 'what-is-adhd-your-guide-to-symptoms-types-diagnosis', kind: '概念与术语', ages: allAges, summary: '用基础框架介绍 ADHD 的常见表现、不同类型和正式评估所关注的内容。' },
    { title: 'ADHD 伪装：识别女性与成人身上的隐藏迹象', date: '2025/09/29', author: 'Julian Navarro', slug: 'adhd-masking-quiz-uncover-hidden-symptoms-in-women-adults', kind: '成人自我观察', ages: ['adult', 'senior'], summary: '介绍补偿、掩饰和高强度努力如何让日常困难不容易被他人看见。' },
    { title: '高功能 ADHD：发现不易被看见的迹象', date: '2025/09/15', author: 'Julian Navarro', slug: 'high-functioning-adhd-uncover-hidden-signs-with-our-quiz', kind: '成人自我观察', ages: ['adult', 'senior'], summary: '讨论外在表现较能应付时，内部的组织、精力和情绪负担仍可能存在。' },
    { title: '多动症或自闭症：理解重叠与关键差异', date: '2025/09/07', author: 'Julian Navarro', slug: 'adhd-or-autism-quiz-understanding-overlap-key-differences', kind: '共存与鉴别', ages: allAges, summary: '比较两类状况可能重叠的外在表现，说明需要结合发展史和个人情境评估。' },
    { title: '认识 ADHD 的三种表现：注意力不集中、多动冲动与混合型', date: '2025/09/02', author: 'Julian Navarro', slug: 'find-your-adhd-type-with-our-adhd-quiz-inattentive-hyperactive-or-combined', kind: '表现类型', ages: allAges, summary: '概览三类常见表现方向，帮助观察哪些体验反复出现以及它们影响了什么。' },
    { title: '完成成人 ADHD 测试后：10 个可以尝试的应对策略', date: '2025/08/26', author: 'Julian Navarro', slug: 'took-an-adult-adhd-quiz-10-coping-strategies-to-use-now', kind: '成人日常支持', ages: ['adult', 'senior'], summary: '提供从缩小任务、外部提醒到调整环境的行动点，建议从最贴近困扰的一项开始。' },
    { title: '完成 ADHD 问卷后：下一步指南', date: '2025/08/17', author: 'Julian Navarro', slug: 'after-your-adhd-quiz-a-guide-to-your-next-steps', kind: '评估与后续', ages: allAges, summary: '说明如何复盘问卷、补充生活例子，并判断是否需要进一步沟通或专业评估。' },
    { title: '青少年 ADHD：识别迹象、支持成功与参加测验', date: '2025/08/10', author: 'Julian Navarro', slug: 'adhd-in-teens-spot-signs-support-success-take-a-quiz', kind: '青少年支持', ages: ['youth'], summary: '围绕青少年生活中的表现和学校支持，提供观察、表达和求助的切入点。' },
    { title: 'ADHD 与焦虑：理解症状重叠', date: '2025/08/04', author: 'Julian Navarro', slug: 'adhd-anxiety-quiz-understanding-the-overlap', kind: '共存与鉴别', ages: allAges, summary: '介绍注意力困难和焦虑可能同时出现的情况，提醒考虑压力、睡眠与其他背景。' },
    { title: '我的孩子有多动症吗？儿童问卷及家长指南', date: '2025/07/27', author: 'Julian Navarro', slug: 'does-my-child-have-adhd-kids-quiz-parent-guide', kind: '儿童与家长', ages: ['young', 'youth'], summary: '帮助家长整理家庭与学校中的观察，为和教师或专业人员讨论做准备。' },
    { title: 'ADHD 症状与类型：免费进行在线测评', date: '2025/07/21', author: 'Julian Navarro', slug: 'adhd-symptoms-types-take-our-quiz', kind: '表现类型', ages: allAges, summary: '梳理 ADHD 相关症状和表现类型，并提醒在线测评只适合辅助自我观察。' },
    { title: '成人 ADHD 测试：了解症状和后续步骤', date: '2025/07/13', author: 'Julian Navarro', slug: 'adult-adhd-quiz-uncover-symptoms-next-steps', kind: '成人自我观察', ages: ['adult', 'senior'], summary: '介绍成人可能遇到的注意力和执行功能困难，以及筛查后可考虑的行动。' },
    { title: '女性 ADHD：不易察觉的表现指南', date: '2025/07/06', author: 'Julian Navarro', slug: 'adhd-in-women-a-guide-to-hidden-symptoms', kind: '成人自我观察', ages: ['adult', 'senior'], summary: '关注女性 ADHD 可能不典型或被掩饰的体验，以及整理经历时可留意的线索。' }
  ];

  var ageNames = { young: '幼儿', youth: '青少年', adult: '成人', senior: '老年' };
  var palettes = [
    ['#E8F2EE', '#75B9A5', '#24604F'], ['#E9EEF7', '#7FA1D2', '#314F80'],
    ['#F6EDE0', '#D5A25D', '#775018'], ['#F4E8E8', '#D98E8B', '#874744'],
    ['#EEE9F5', '#A28DC8', '#59477E'], ['#E8F0F3', '#78AAB9', '#315F6B']
  ];
  var artGroup = {
    '评估与诊断': 'clipboard', '筛查与评估': 'search', '评估与后续': 'route', '标准与评估': 'checklist',
    '成人自我观察': 'profile', '老年与女性': 'profile', '概念与术语': 'dialogue',
    '儿童与家长': 'blocks', '幼儿与家长': 'blocks', '大脑与成因': 'network', '日常体验': 'dialogue',
    '学习与鉴别': 'book', '共存与鉴别': 'venn', '青少年支持': 'school', '信息辨别': 'phone',
    '成人日常支持': 'calendar', '表现类型': 'branches'
  };
  var icons = {
    clipboard: '<rect x="130" y="40" width="100" height="124" rx="14" fill="#fff"/><rect x="157" y="31" width="46" height="22" rx="8" fill="ACCENT"/><path d="M151 79h58M151 101h43M151 123h35"/><path d="m184 145 10 10 20-24"/>',
    search: '<circle cx="174" cy="92" r="43" fill="#fff"/><path d="m205 124 35 35"/><path d="M174 70v43M153 92h42"/>',
    route: '<path d="M127 140h34c18 0 25-11 25-25V84c0-13 8-22 22-22h34"/><path d="m224 49 18 13-18 13"/><circle cx="128" cy="140" r="10" fill="#fff"/><circle cx="242" cy="62" r="10" fill="ACCENT"/>',
    checklist: '<rect x="132" y="40" width="96" height="122" rx="14" fill="#fff"/><path d="m151 77 8 8 14-16M185 78h26M151 111l8 8 14-16M185 112h26M151 144l8 8 14-16"/>',
    profile: '<path d="M176 58c-24 0-39 18-39 42 0 21 11 34 25 41v18h54v-18c15-8 25-22 25-42 0-24-17-41-42-41z" fill="#fff"/><path d="M164 91c8-9 20-13 33-10M164 111c12 7 28 7 40-1"/><circle cx="223" cy="54" r="10" fill="ACCENT"/>',
    dialogue: '<path d="M126 64h112a12 12 0 0 1 12 12v47a12 12 0 0 1-12 12h-42l-23 20v-20h-47a12 12 0 0 1-12-12V76a12 12 0 0 1 12-12z" fill="#fff"/><path d="M145 91h75M145 111h53"/>',
    blocks: '<rect x="125" y="104" width="48" height="45" rx="8" fill="#fff"/><rect x="178" y="80" width="50" height="69" rx="8" fill="ACCENT" opacity=".55"/><circle cx="151" cy="73" r="17" fill="#fff"/><path d="M151 66v14M144 73h14M201 102h20M201 120h20"/>',
    network: '<path d="m139 94 34-31 35 28-20 43-45-4z"/><circle cx="139" cy="94" r="12" fill="#fff"/><circle cx="173" cy="63" r="12" fill="#fff"/><circle cx="208" cy="91" r="12" fill="#fff"/><circle cx="188" cy="134" r="12" fill="#fff"/><circle cx="143" cy="130" r="12" fill="#fff"/>',
    book: '<path d="M122 62c26-10 47-6 60 8 13-14 34-18 60-8v85c-26-10-47-6-60 8-13-14-34-18-60-8z" fill="#fff"/><path d="M182 70v85M138 86c12-4 24-4 34 0M138 106c12-4 24-4 34 0M193 86c12-4 24-4 35 0M193 106c12-4 24-4 35 0"/>',
    venn: '<circle cx="161" cy="96" r="41" fill="#fff" fill-opacity=".9"/><circle cx="199" cy="96" r="41" fill="ACCENT" fill-opacity=".45"/><path d="M180 68c-9 9-14 18-14 28s5 20 14 29"/>',
    school: '<path d="m121 86 60-35 61 35-61 35z" fill="#fff"/><path d="M145 101v31c21 15 50 15 72 0v-31M242 86v41"/><circle cx="242" cy="138" r="8" fill="ACCENT"/>',
    phone: '<rect x="147" y="36" width="66" height="128" rx="15" fill="#fff"/><rect x="157" y="53" width="46" height="73" rx="6" fill="ACCENT" opacity=".45"/><circle cx="180" cy="144" r="5" fill="ACCENT"/><path d="M166 73h28M166 87h28M166 101h18"/>',
    calendar: '<rect x="127" y="52" width="108" height="105" rx="14" fill="#fff"/><path d="M127 81h108M153 43v21M208 43v21M151 101h18M190 101h18M151 124h18M190 124h18"/><circle cx="214" cy="137" r="19" fill="ACCENT"/>',
    branches: '<circle cx="181" cy="57" r="15" fill="#fff"/><circle cx="135" cy="138" r="15" fill="#fff"/><circle cx="181" cy="138" r="15" fill="ACCENT"/><circle cx="227" cy="138" r="15" fill="#fff"/><path d="M181 72v27M181 99l-46 24M181 99v24M181 99l46 24"/>'
  };

  function makeArt(item, index) {
    var palette = palettes[index % palettes.length];
    var symbol = icons[artGroup[item.kind]] || icons.clipboard;
    var svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 360 202');
    svg.setAttribute('aria-hidden', 'true');
    svg.innerHTML = '<rect width="360" height="202" rx="16" fill="' + palette[0] + '"/><circle cx="' + (42 + (index % 4) * 16) + '" cy="48" r="34" fill="' + palette[1] + '" opacity=".18"/><circle cx="318" cy="164" r="54" fill="' + palette[1] + '" opacity=".14"/><path d="M0 171 Q100 132 188 171 T360 162 V202 H0Z" fill="#fff" opacity=".34"/><g fill="none" stroke="' + palette[2] + '" stroke-width="4" stroke-linecap="round" stroke-linejoin="round">' + symbol.replace(/ACCENT/g, palette[1]) + '</g><text x="24" y="184" fill="' + palette[2] + '" font-size="12" font-family="Arial,sans-serif" font-weight="700" letter-spacing="2">D.I.O  ·  ' + String(index + 1).padStart(2, '0') + '</text>';
    var art = document.createElement('span');
    art.className = 'blog-art';
    art.setAttribute('aria-hidden', 'true');
    art.appendChild(svg);
    return art;
  }

  function createCard(item, index, returnPage) {
    var card = document.createElement('a');
    card.className = 'rcard resource-card blog-source-card';
    card.href = 'blog-article.html?post=' + encodeURIComponent(item.slug) + '&page=' + returnPage;
    card.dataset.ages = item.ages.join(' ');
    card.dataset.blogKind = item.kind;
    card.appendChild(makeArt(item, index));

    var top = document.createElement('div');
    top.className = 'blog-source-top';
    var kind = document.createElement('span');
    kind.className = 'blog-source-kind';
    kind.textContent = item.kind;
    var date = document.createElement('time');
    date.className = 'blog-source-date';
    date.dateTime = item.date.replace(/\//g, '-');
    date.textContent = item.date;
    top.append(kind, date);

    var title = document.createElement('h3');
    title.className = 'rcard-t';
    title.textContent = item.title;
    var summary = document.createElement('p');
    summary.className = 'rcard-d';
    summary.textContent = item.summary;
    var byline = document.createElement('p');
    byline.className = 'blog-source-byline';
    byline.textContent = '原站作者：' + item.author;

    var footer = document.createElement('div');
    footer.className = 'rcard-foot';
    var tags = document.createElement('div');
    tags.className = 'resource-card-tags';
    [item.ages.map(function (age) { return ageNames[age]; }).join(' / ')].forEach(function (label) {
      var tag = document.createElement('span');
      tag.textContent = label;
      tags.appendChild(tag);
    });
    var action = document.createElement('span');
    action.className = 'rcard-act';
    action.textContent = '阅读全文 →';
    footer.append(tags, action);
    card.append(top, title, summary, byline, footer);
    return card;
  }

  function renderPreview() {
    var grid = document.querySelector('#source-blog .rgrid');
    if (!grid) return;
    articles.slice(0, 5).forEach(function (item, index) {
      grid.appendChild(createCard(item, index, 1));
    });
  }

  function renderCatalog() {
    var grid = document.getElementById('blog-catalog-grid');
    if (!grid) return;
    var perPage = 6;
    var totalPages = Math.ceil(articles.length / perPage);
    var requestedPage = parseInt(new URLSearchParams(location.search).get('page') || '1', 10);
    var page = Math.min(totalPages, Math.max(1, Number.isFinite(requestedPage) ? requestedPage : 1));
    var start = (page - 1) * perPage;
    articles.slice(start, start + perPage).forEach(function (item, offset) {
      grid.appendChild(createCard(item, start + offset, page));
    });
    var status = document.getElementById('blog-page-status');
    if (status) status.textContent = '第 ' + (start + 1) + '–' + Math.min(start + perPage, articles.length) + ' 篇，共 ' + articles.length + ' 篇';

    var pager = document.getElementById('blog-pagination');
    if (!pager) return;
    function pageLink(label, target, current) {
      var link = document.createElement('a');
      link.className = current ? 'bpager-cur' : 'bpager-x';
      link.href = 'blog.html?page=' + target + '#blog-catalog';
      link.textContent = label;
      if (current) link.setAttribute('aria-current', 'page');
      return link;
    }
    if (page === 1) {
      var prev = document.createElement('span');
      prev.className = 'bpager-x'; prev.setAttribute('aria-disabled', 'true'); prev.textContent = '上一页'; pager.appendChild(prev);
    } else pager.appendChild(pageLink('上一页', page - 1, false));
    for (var number = 1; number <= totalPages; number++) pager.appendChild(pageLink(String(number), number, number === page));
    if (page === totalPages) {
      var next = document.createElement('span');
      next.className = 'bpager-x'; next.setAttribute('aria-disabled', 'true'); next.textContent = '下一页'; pager.appendChild(next);
    } else pager.appendChild(pageLink('下一页', page + 1, false));
  }

  function renderArticle() {
    var root = document.getElementById('blog-article');
    if (!root) return;
    var query = new URLSearchParams(location.search);
    var slug = query.get('post') || '';
    var article = articles.find(function (item) { return item.slug === slug; });
    var posts = window.dioBlogPosts;
    var post = article && posts && posts[article.slug];
    if (!post) {
      root.innerHTML = '<h1 class="p-h1">找不到这篇文章</h1><p class="p-lead">请从博客目录重新选择。</p><a class="guide-back" href="blog.html">返回博客目录 →</a>';
      return;
    }

    document.title = article.title + ' | D.I.O 博客';
    root.querySelector('#blog-article-title').textContent = article.title;
    root.querySelector('#blog-article-deck').textContent = article.summary;
    root.querySelector('#blog-article-meta').textContent = 'D.I.O 编辑 · 原站发布日期 ' + article.date;
    var content = root.querySelector('.blog-article-content');
    var toc = root.querySelector('#blog-article-toc');

    post.sections.forEach(function (section, index) {
      var heading = document.createElement('h2');
      heading.id = 'blog-section-' + (index + 1);
      heading.textContent = section[0];
      content.appendChild(heading);

      if (Array.isArray(section[1])) {
        var list = document.createElement('ul');
        section[1].forEach(function (text) {
          var item = document.createElement('li');
          item.textContent = text;
          list.appendChild(item);
        });
        content.appendChild(list);
      } else {
        var paragraph = document.createElement('p');
        paragraph.textContent = section[1];
        content.appendChild(paragraph);
      }

      var link = document.createElement('a');
      link.href = '#' + heading.id;
      link.textContent = heading.textContent;
      toc.appendChild(link);
    });

    var credits = root.querySelector('#blog-article-credits');
    credits.textContent = '主题来自 ADHDQuiz.net 博客，原站作者为 ' + article.author + '。本站正文由 D.I.O 编写。';
    var references = root.querySelector('#blog-article-references');
    post.references.forEach(function (reference) {
      var item = document.createElement('li');
      var link = document.createElement('a');
      link.href = reference[1];
      link.textContent = reference[0];
      item.appendChild(link);
      references.appendChild(item);
    });

    var page = parseInt(query.get('page') || '1', 10);
    var back = root.querySelector('.blog-return');
    back.href = 'blog.html?page=' + (Number.isFinite(page) ? Math.max(1, page) : 1) + '#blog-catalog';
  }

  renderPreview();
  renderCatalog();
  renderArticle();
})();

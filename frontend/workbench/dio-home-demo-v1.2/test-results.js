/* Descriptive support matching, not a clinical score or diagnostic classifier.
   Frequency values: 0–4 are observed answers; 5 means unknown and is excluded.
   Advice themes: CDC parent/classroom support, NIMH daily organization, NIA memory aids.
   Concrete examples and a one-week review are optional site activity suggestions. */
(function () {
  'use strict';
  var domains = [
    { id: 'start', title: '让开始和收尾更容易', ids: ['q1', 'q4'], meaning: '遇到开始慢或难收尾的情况，可以先减小任务的第一步，并把“做到哪里就算完成”写清楚。' },
    { id: 'organize', title: '把步骤和提醒放到眼前', ids: ['q2', 'q3'], meaning: '步骤或安排容易遗漏时，可借助清单和固定提醒，减少同时记住很多事情的负担。' },
    { id: 'attention', title: '减少干扰，让信息更清楚', ids: ['q7', 'q8', 'q12'], meaning: '在活动或交谈中容易漏掉信息时，可以先减少同时出现的干扰，再确认眼前这一件事。' },
    { id: 'pace', title: '给活动与停顿留出位置', ids: ['q5', 'q6', 'q9'], meaning: '坐不住、停不下来或行动太快时，可以尝试事先安排活动间歇，并为等待和轮流设置清楚的提示。' }
  ];
  // [An action today, an optional experiment, something observable to review]
  var actions = {
    preschool: {
      start: ['下次收玩具时，只说“先把这几块积木放进盒子”，陪孩子完成这一小步。', '把同一个生活环节拆成小步骤；做完一步再给下一步，及时指出孩子已经做到的事情。', '这一步是否更容易开始，成人需要重复提醒几次？'],
      organize: ['给一种常用玩具设固定位置，用照片或图画标记盒子。', '用两三张图片表示一个熟悉活动的顺序，和孩子一起看图完成。', '看图后能否跟上下一步，哪一处仍需要帮助？'],
      attention: ['下一次一起看书时，先收起旁边暂时不用的玩具，只留这一项活动。', '面对面说一句简单指令，留出回应时间；如果没跟上，换个简短说法再试。', '在更安静、信息更少的情境中，参与是否更顺利？'],
      pace: ['在需要安静参与的活动前，安排孩子喜欢且安全的活动，再提示即将做什么。', '用简单的轮流游戏练习“现在轮到谁”；等待安排要符合年龄，不以长时间不动为目标。', '有提前提示和轮流线索时，转换活动是否更顺利？'],
      feelings: ['孩子烦躁时先陪伴安定下来，用短句确认感受，之后再讨论刚才的事情。', '记录情绪变化前的活动、等待、疲劳或环境变化，试着提前提示一次活动转换。', '哪些场景更容易难受，什么陪伴或提示有帮助？']
    },
    school: {
      start: ['和孩子一起把一项作业拆成“拿出本子、读第一题、完成第一题”，先只看第一步。', '约定一小段符合孩子状态的任务和休息安排，结束时一起确认已完成的部分。', '是否更容易开始，完成一小段需要多少提醒？'],
      organize: ['和孩子一起做一张出门物品清单，放在收书包的位置。', '固定整理书包的时间和用品位置；需要学校协作时，和老师商量一项共同提示。', '遗漏物品或步骤是否减少，清单是否容易使用？'],
      attention: ['写作业前只留下当前需要的材料，和孩子一起关掉无关提示。', '把长指令拆短，并请孩子用自己的话说出下一步；课堂安排先与老师沟通。', '在哪些任务更能跟上，哪些信息仍容易漏掉？'],
      pace: ['和孩子商量一项可接受的活动间歇，不把休息当作惩罚或奖励的交换条件。', '为发言和轮流设置看得见的提示，做到了就给具体、及时的反馈。', '有间歇和提示时，参与活动与同伴互动是否更顺利？'],
      feelings: ['选平静的时候听孩子讲一件最难受的事，先听感受，再一起想需要什么帮助。', '观察烦躁是否集中在某类作业、同伴冲突或疲劳时，和孩子讨论可调整的一件事。', '难受的场景和恢复方式有没有变化，是否仍影响上学或相处？']
    },
    youth: {
      start: ['选一项拖着没做的作业，把第一步改成“打开资料并写下题目”，先完成这一步。', '一次只安排一小段任务和一次休息；结束前写下下次从哪里继续。', '是否更容易动手，是否知道下次从哪里接上？'],
      organize: ['把明天必须带的物品和最近一个截止时间，写在同一张清单上。', '只选一个固定位置记录任务；每天在合适的时间检查一次，不同时维护多份清单。', '遗漏是否减少，记录本身是否增加了负担？'],
      attention: ['做下一项任务前，关掉无关通知，只保留要用的页面和材料。', '发现自己走神时标记当前做到哪里，再回到这一小步；漏听说明可以请求重复或文字说明。', '少了哪些干扰后更顺手，哪些情境仍很费劲？'],
      pace: ['需要久坐前，先安排一次合适的活动间歇；有想插话的内容时先写个关键词。', '与老师或家人商量可行的活动、发言和等待提示，选择自己觉得不尴尬的方式。', '停顿和活动安排是否让上课或交流更容易参与？'],
      feelings: ['找一位信任的成年人，说出最近最困扰的一件事和你希望得到的帮助。', '简单记下情绪变化前发生了什么，也留意睡眠、压力和人际处境，避免只用“我不够努力”解释。', '难受是否持续、加重或影响学习、睡眠和相处？']
    },
    adult: {
      start: ['选一项正在拖延的事，写出一个可以马上开始的小动作，例如打开文档并列一个标题。', '把“完成整个项目”改成一个清楚的小交付；结束前留下一句继续提示。', '启动是否更容易，是否更少停在不知道下一步做什么的地方？'],
      organize: ['把最近一个约定放进常用日历，并在需要准备的时候设置提醒。', '把一项任务的步骤列在一个地方，常用物品固定放置；一次只改一个习惯。', '是否更少漏掉安排，提醒能否在需要行动时被看到？'],
      attention: ['开始一项任务前，关掉无关通知，把暂时冒出的其他事情记到旁边。', '重要沟通后确认下一步和截止时间，必要时请对方提供文字说明。', '哪些干扰减少后更顺手，沟通遗漏是否有所变化？'],
      pace: ['为下一段久坐工作预留活动间歇；重要决定先记下来，给自己一次核对机会。', '与合作的人约定发言、确认和休息方式，选择不妨碍工作也适合自己的节奏。', '是否更容易留出停顿，活动后能否更顺利返回任务？'],
      feelings: ['先记下一次烦躁或情绪起伏前的事情，以及当时的睡眠和压力状况。', '在平静时和信任的人讨论需要的支持；情绪问题持续困扰时，可以单独与专业人员讨论。', '情绪变化是否持续影响生活，是否需要更多支持？']
    },
    senior: {
      start: ['选一件熟悉的日常事情，只摆出这一件事需要的材料，从一个小步骤开始。', '给日常活动保留清楚、熟悉的顺序，不同时增加很多新安排。', '困难是长期习惯还是近期变化，熟悉的小步骤是否仍能顺利完成？'],
      organize: ['把下一个约定写在看得清楚的日历或纸上，放在自己容易看到的位置。', '固定常用物品的位置；需要陪伴者协助时，一起商量提醒方式，不代替本人作决定。', '有没有新出现的遗漏，是否影响日常安排与独立生活？'],
      attention: ['重要交谈时先减少电视或其他背景声，一次讨论一件事情。', '需要时请对方放慢说明，留下书面要点，并确认是否看清、听清了信息。', '安静且信息清楚时是否仍容易漏听，这与过去相比有什么变化？'],
      pace: ['在安全、舒适的范围内为日常活动留出休息和活动的机会。', '用自己习惯的节奏安排事情，交流时互相留出说完和回应的时间。', '坐立不安或行动变化是否新出现，是否与近期健康变化同时发生？'],
      feelings: ['记录最近一次情绪变化前后的具体事情，和信任的人谈谈当时的感受。', '把近期的情绪、睡眠与健康变化放在一起整理；若持续困扰，可带给医疗人员讨论。', '和过去相比是否有明显变化，日常生活是否受到影响？']
    }
  };
  function observed(value) { return Number.isInteger(value) && value >= 0 && value <= 4; }
  function build(input) {
    var age = input.age, role = input.role;
    var ageKey = age === 'young' ? (input.range === 'school' ? 'school' : 'preschool') : age === 'youth' && role === 'parent' ? 'school' : age;
    var actionSet = actions[ageKey];
    if (!actionSet || !Array.isArray(input.items) || !Array.isArray(input.answers)) throw new Error('Invalid questionnaire context');
    var lookup = {};
    input.items.forEach(function (item, i) { lookup[item.id] = { item: item, value: input.answers[i] }; });
    var known = input.items.filter(function (item) { return observed(lookup[item.id].value); }).length;
    var unknown = input.items.length - known;
    var limited = unknown >= input.items.length / 2;
    function stats(domain) {
      var entries = domain.ids.map(function (id) { return lookup[id]; }).filter(function (entry) { return entry && observed(entry.value); });
      var frequent = entries.filter(function (entry) { return entry.value >= 3; });
      var occasional = entries.filter(function (entry) { return entry.value === 2; });
      return { domain: domain, known: entries.length, frequent: frequent.length, occasional: occasional.length, evidence: (frequent.length ? frequent : occasional).map(function (entry) { return entry.item.topic; }) };
    }
    var patterns = domains.map(stats);
    // This ordering only chooses a short list of support ideas; no risk scale.
    var candidates = patterns.filter(function (pattern) { return pattern.frequent > 0 || pattern.occasional > 0; }).sort(function (a, b) {
      return b.frequent - a.frequent || b.occasional - a.occasional || domains.indexOf(a.domain) - domains.indexOf(b.domain);
    }).slice(0, 2);
    var observer = role !== 'self';
    function actionCard(pattern) {
      var action = actionSet[pattern.domain.id];
      var basis = pattern.frequent ? '相关回答中有 ' + pattern.frequent + ' 项选择“经常 / 非常经常”' : '相关回答中有 ' + pattern.occasional + ' 项选择“有时”';
      var together = observer && (age === 'adult' || age === 'senior') ? '先询问本人是否愿意，再一起尝试：' : '';
      return { id: pattern.domain.id, title: pattern.domain.title, evidence: basis + '，涉及' + pattern.evidence.join('、') + '。', meaning: pattern.domain.meaning, today: together + action[0], experiment: together + action[1], observe: action[2] };
    }
    var cards = candidates.map(actionCard);
    var mood = stats({ ids: ['q10', 'q11'] });
    var feelings = null;
    if (mood.frequent || mood.occasional) {
      var feel = actionSet.feelings;
      feelings = { title: '情绪感受也值得单独照顾', evidence: '烦躁或情绪变化的回答中出现了“有时”或更高频率；这些感受不能据此归因于 ADHD。', today: (observer && age !== 'young' && age !== 'youth' ? '先问本人愿不愿意谈谈这些感受。' : '') + feel[0], experiment: feel[1], observe: feel[2] };
    }
    var title, overview;
    if (!known) {
      title = '先补充情境，再决定需要什么帮助。';
      overview = '这次回答都选择了“不确定 / 未观察到”，目前不足以判断哪些日常困难更突出。可以先选一个熟悉场景，记录实际发生的事情，不必为了完成问卷去猜答案。';
    } else if (!cards.length && feelings) {
      title = '先照顾这次提到的情绪感受。';
      overview = '在已有明确回答的任务、注意力和活动项目里，没有选择“有时”或更高频率；但情绪体验中提到了困扰，可以从下面的倾听和记录建议开始。不能用情绪回答推断 ADHD。';
    } else if (!cards.length) {
      title = '保留有效的方法，留意真正困扰的场景。';
      overview = '在有明确回答的项目中，这些情况主要选择了“从不 / 极少”。无需为了问卷结果增加一套训练；如果现实中仍有困难，可以从一个具体场景重新整理，问卷没有覆盖所有可能的问题。';
    } else {
      title = limited ? '先从已知的困难里，挑一个小改变。' : '可以先从这 ' + cards.length + ' 个方向尝试。';
      overview = '根据已回答项目，下面的支持思路与' + candidates.map(function (p) { return p.evidence.join('、'); }).join('，以及') + '有关。它们是可选择的起点，哪件事最影响生活仍需要' + (age === 'young' ? '结合孩子的状态判断' : observer ? '和本人一起确认' : '由你判断') + '；先选一项，不必同时做完。';
    }
    var note = observer
      ? age === 'young' ? '这是家长观察视角。先帮助孩子理解和完成事情，也可与老师交换具体例子；不要只用“听不听话”评价变化。' : age === 'youth' ? '这是家长观察视角。先听孩子如何描述这些经历，再商量支持方式；观察结果不代替孩子本人的感受。' : '这是他人观察视角。先征得本人同意，询问最需要的帮助，再一起选择可行的方法；不要替对方推测感受或决定下一步。'
      : age === 'youth' ? '如果需要和家长或老师讨论，可以从“我在……时很难……，希望你帮我……”这句话开始。' : '从最影响你的一件事开始，选择自己愿意尝试、负担较小的方法。';
    var plan;
    if (!known) plan = ['选一个熟悉场景，例如一次作业、家务或交谈，记录当时发生了什么。', '有观察机会后再填写；无法了解的事情继续保留“不确定”，不要补猜。', observer ? '与本人或其他熟悉情况的人交换具体例子，不合并成诊断结论。' : '补充发生时间、场景和生活影响，再决定是否需要进一步讨论。'];
    else if (cards.length || feelings) {
      var first = cards[0] || feelings;
      plan = [first.today, '接下来可选一周作为尝试记录期，每次只记“场景、用了什么办法、是否更顺利”。这不是疗程，也不要求等一周后才能求助。', '回看：有帮助就保留；没有帮助就调整一个条件，或和专业人员讨论。不要把一次尝试的效果当成能力或诊断的证明。'];
    } else plan = ['保留已经顺手的安排和提醒，不必强行增加训练。', '如果现实中仍有困扰，记下一件问卷没有充分描述的具体事情。', '即使本次频率较少，只要困扰持续影响生活，也可以寻求专业意见。'];
    var help = age === 'senior'
      ? '如果注意力、记忆或日常能力的变化近期新出现、逐渐加重或影响生活，应向医疗人员说明变化时间、健康情况和用药信息。不要等尝试记录结束后再就医，也不要仅用 ADHD 解释。'
      : age === 'young'
        ? '如果困难持续、在家庭和学校等情境中出现，并影响学习、关系或日常生活，可以带家庭与学校的具体观察咨询儿童相关专业人员。3–5 岁尤其要结合发展阶段；有困扰时无需等到满足某个题数才求助。'
        : '如果困难持续影响学习、工作、关系或日常生活，或情绪困扰持续、加重，可以与具备资质的专业人员讨论。准备两三件具体事情、持续时间、发生场景和实际影响；问卷不能区分 ADHD、睡眠、压力或其他原因。';
    return { title: title, overview: overview, note: note, known: known, unknown: unknown, limited: limited, cards: cards, feelings: feelings, plan: plan, help: help };
  }
  window.DIO_TEST_RESULTS = { build: build };
})();

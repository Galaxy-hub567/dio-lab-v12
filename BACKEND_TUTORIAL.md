# 零基础看懂 D.I.O v1.2 后端与数据库（一步一步拆解讲义）

这份讲义专门为你（负责后端和数据库）准备。不管你是自己看代码、和队友对接，还是向老师汇报展示，按这 5 步就能讲得明明白白。

---

## 第一步：先搞懂「前端、后端、数据库」三者怎么配合？

你可以把整个网站想象成一家餐厅：
1. **前端（`frontend/`，知幻写的 HTML/CSS/JS）= 餐厅大堂与点餐平板**
   - 用户在浏览器里点答卷、玩舒尔特方格、在联系页写反馈，或者管理员在 `collect.html` 输入账号密码登录。
   - 前端自己不能长期集中保存大家的数据，所以它的 `dio-collection.js` 和 `collect.js` 会用 `fetch('/api/dio-data/...')` 给后端发快递包裹（JSON 数据）。
2. **后端（`backend/app/main.py` + `services.py`，你负责的 FastAPI）= 厨房与收银台**
   - 负责检查包裹合不合法（比如答卷是不是 0~5 之间的数字、管理员密码对不对）、帮小游戏算正确率和平均反应时间、把浏览器 ID 加密脱敏，然后指挥数据库存取。
3. **数据库（`backend/data/dio_v12.db` + `models.py`，你负责的 SQLite / PostgreSQL）= 分类档案柜**
   - 把数据按规范分门别类存进 **6 张表** 里，保证断电不丢、查询飞快，而且自动清理超过 180 天的旧档案。

---

## 第二步：看懂你设计的 6 张数据库表（`backend/app/models.py`）

为什么不能把所有东西乱塞进一个文本文件，而要设计 6 张关系表？因为**分表 + 主外键关联**才是正规关系型数据库设计：

| 表名 | 存什么？ | 你的关键设计亮点（答辩必讲） |
| --- | --- | --- |
| `anonymous_subjects` | 匿名浏览器主体表 | 浏览器会生成一个随机 UUID（`anonymousId`），后端用 `HMAC-SHA256` 加密钥盐算出 64 位哈希 `subject_hash` 当主键——**数据库里绝不存原始 UUID**，既能把同一个人的答卷和游戏归到一起，又保护隐私。 |
| `test_submissions` | 分年龄自测答卷表 | 兼容两种情况：① 用户点「同意匿名上传」，存年龄段（`young/youth/adult/senior`）、幼儿细分（`preschool/school`）、填写身份（`self/parent/observer`）与 12 题数组；② 用户点「不上传答卷」，只存 `upload_status="not_uploaded"`，不存任何题目答案！同时给 `submission_id` 加了**唯一索引（Unique）**，断网点“重试”绝不会存重。 |
| `game_records` | 五款专注小游戏成绩表 | 存游戏名（`schulte/gonogo/memory/stroop/breath`）、年龄段、难度快照 JSON 与后端算好的成绩指标 JSON。 |
| `feedback_messages` | 站内联系与纠错反馈表 | 存分类（推荐资源/内容纠错/隐私问题/其他）和留言正文，不收集姓名和邮箱（零 PII）。 |
| `admin_users` | 管理员账号表 | 存 `collect.html` 的管理员用户名，密码经过 **PBKDF2-HMAC-SHA256（20 万次迭代 + 随机盐）** 加密，绝不存明文密码。 |
| `admin_sessions` | 管理员登录会话表 | 管理员登录成功后签发 12 小时有效的 `Bearer Token`，数据库同样只存 Token 的 SHA-256 哈希。 |

---

## 第三步：为什么小游戏的分数要在后端算？（`backend/app/services.py`）

打开 `frontend/workbench/dio-home-demo-v1.2/collect.js` 第 77~115 行你会发现：
前端玩完游戏上传的只是**原始动作数据**（比如红绿灯按对几次 `hits`、每次反应的毫秒列表 `reactionTimesMs`；呼吸气泡做了几轮 `rounds`），但管理员后台 `collect.html` 展示时需要：
- 对应年龄段的**难度参数**（`difficulty`：比如成人是 `24 轮 / 亮灯 800 毫秒`，儿童舒尔特是 `3 × 3`）；
- 计算出来的**正确率**（`accuracy`）、**平均反应毫秒**（`averageReactionMs`）、**呼吸总练习秒数**（`practiceSeconds`）。

我们在 `backend/app/services.py` 的 `build_game_difficulty_and_metrics()` 函数里把这 5 款游戏的公式全部算好再落库，所以管理员打开 `collect.html` 时每一项指标都清清楚楚！

---

## 第四步：看懂全部 6+1 个核心接口（`backend/app/main.py`）

每一个接口都对应前端的一个真实按钮：

1. **`POST /api/dio-data/submit`**：前台统一收件口。根据 `type` 字段自动分流到 `test_submissions`、`game_records` 或 `feedback_messages` 三张表。
2. **`POST /api/dio-data/own/tests`**：自测页展开「我的答卷」时调用，按哈希后的 `subject_hash` 把这个人测过的记录查出来返回。
3. **`DELETE /api/dio-data/own`**：隐私政策页点击「撤回同意并删除本版本记录」时调用，从三张业务表 + 主体表里**彻底物理删除**该浏览器的所有数据。
4. **`POST /api/dio-data/admin/login`**：`collect.html` 点击「登录」时调用，校验密码哈希后返回 `{ "token": "..." }`。
5. **`GET /api/dio-data/admin?appVersion=v1.2`**：登录成功后自动调用。先运行 `purge_expired_records()` **自动清理超过 180 天的旧数据**，再把三张表记录合并按时间倒序返回给管理台分文件夹展示。
6. **`DELETE /api/dio-data/admin/record`**：在 `collect.html` 点右上角「编辑 → 删除」时调用，精准删除指定的一条记录。
7. **`GET /api/dio-data/health`**：健康检查接口，一眼查看当前库里有多少用户、答卷、游戏和反馈。

---

## 第五步：结合老师要求的 Stanford CS146S 工程亮点

老师让你们看 CS146S（现代软件开发），你的工程里专门融入了课程最看重的三件事：
1. **自动化验证闭环（`backend/tests/test_dio_v12_api.py`）**：用 `pytest` 写了 5 大组端到端测试（含幂等重试、五款游戏指标验算、隐私擦除、180 天超期清理、管理员越权拦截），一行 `pytest -v` 3 秒全绿。
2. **Agent 协作契约（`AGENTS.md`）**：明确约定了接口规范与隐私安全红线。
3. **MCP 工具服务（`backend/mcp_server.py`）**：按 CS146S Week 2 规范实现了 `DioLabV12AdminMCP`，支持用 AI 工具查看统计和反馈，且清理工具默认带 `dry_run=True` 安全刹车。

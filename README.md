<div align="center">

# D.I.O Lab v1.2 · 后端引擎与匿名科研数据平台

**面向全生命周期（幼儿 · 青少年 · 成人 · 老年）ADHD 科普与认知评估平台的 FastAPI 后端、PostgreSQL 关系型数据库与交互式科研治理工作台**

[![Backend CI](https://github.com/Galaxy-hub567/dio-lab-v12/actions/workflows/ci.yml/badge.svg)](https://github.com/Galaxy-hub567/dio-lab-v12/actions/workflows/ci.yml)
![Python 3.12](https://img.shields.io/badge/Python-3.12-3776AB?logo=python&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-0.115+-136A5A?logo=fastapi&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-Neon%20Cloud-4169E1?logo=postgresql&logoColor=white)
![SQLite WAL](https://img.shields.io/badge/SQLite-WAL%20Mode-003B57?logo=sqlite&logoColor=white)
![OpenAPI 3.1](https://img.shields.io/badge/OpenAPI-3.1%20%7C%20Scalar-F08B7E)

[正式网站首页](https://dio-lab-v12.onrender.com/) · [科研数据管理后台 `/collect`](https://dio-lab-v12.onrender.com/collect) · [品牌化 Swagger `/docs`](https://dio-lab-v12.onrender.com/docs) · [Scalar 现代 API 文档 `/reference`](https://dio-lab-v12.onrender.com/reference)

</div>

---

## 一、线上公网入口一览（Render + Neon Cloud PostgreSQL）

| 入口名称 | 公网 HTTPS 地址 | 核心看点 |
| --- | --- | --- |
| **匿名科研数据工作台（`/collect`）** | https://dio-lab-v12.onrender.com/collect | **全新旗舰工作台**：KPI 总览大屏、14 天趋势与年龄分布纯 SVG 交互图表、**动态资源中心 CMS（在线新建/编辑/发布/下架博客与站外资源）**、滑出式 12 题答卷抽屉、反馈工单流、9 表实时 Schema 探针、Excel CSV/JSON 导出、Dry-Run 180 天清理、操作审计日志与明暗模式（测试账号：`admin` / `dio2026admin`） |
| **品牌化 Swagger 调试台（`/docs`）** | https://dio-lab-v12.onrender.com/docs | D.I.O Lab 视觉定制版 OpenAPI 3.1 调试中心，按 5 大业务域分组，内置全部请求示例与持久化 `Authorize` 令牌支持 |
| **Scalar 现代三栏文档（`/reference`）** | https://dio-lab-v12.onrender.com/reference | 现代化开发者 API 参考文档，自动生成 `curl` / `Python httpx` / `JavaScript` 调用代码 |
| **D.I.O Lab v1.2 网站前台** | https://dio-lab-v12.onrender.com/ | 含四年龄分区（TL;DR 折叠导读）、**数据库实时驱动的动态资源中心与博客**、32 张水彩插画卡片、12 题参考问卷、五款专注小游戏与内置布朗噪音的视觉计时器 |
| **数据库实时健康探针** | https://dio-lab-v12.onrender.com/api/dio-data/health | 实时返回 PostgreSQL 连接延迟（ms）、9 张表统计计数、已发布动态目录计数与 180 天留存策略配置 |

> **免费实例唤醒提示**：线上 Web 实例托管在 Render Free 计划（数据库采用永久免费的 Neon Serverless PostgreSQL），若连续 15 分钟无访问会自动休眠，首次访问约需 30 秒唤醒，唤醒后全站秒开且数据永久保存。

---

## 二、核心工程亮点

- **9 张规范化关系型数据表 + 线上无损迁移**：涵盖匿名主体、分年龄答卷、五款专注小游戏、反馈工单、工具包与站内交互遥测（`interaction_events`）、**动态资源中心与博客内容库（`catalog_items`）**、管理员账号、安全会话与不可变审计日志；应用启动时自动探测存量 PostgreSQL / SQLite 列结构并安全增量迁移（详见 [`docs/DATABASE_DESIGN.md`](./docs/DATABASE_DESIGN.md)）。
- **数据库驱动动态资源中心 CMS + `nh3` 安全净化（[`catalog.py`](./backend/app/catalog.py) & [`import_catalog_from_static.py`](./scripts/import_catalog_from_static.py)）**：
  - 资源中心的 5 大栏目（博客文章、视频播客、社区推荐、外部应用、书籍）及博客目录/文章阅读页全面改造为实时读取 FastAPI + PostgreSQL 接口，管理员可在 `/collect#catalog` 在线新建草稿、编辑、发布与下架并立即生效，日常内容更新无需改代码重部署；
  - 博客正文统一通过 `nh3` 白名单净化防 XSS，启用 `GZipMiddleware`、长效静态缓存头与精准音频回退源 CSP 放行。
- **7 层企业级主动安全与反爬虫防护（[`middleware_security.py`](./backend/app/middleware_security.py)）**：
  - **应用层 WAF 与反爬虫**：自动拦截 `/.env`、`/.git`、`/wp-login.php`、`../` 路径穿越（触发 10 分钟 IP 封禁）与 `sqlmap`/`nikto`/`Scrapy`/`GPTBot`/`CCBot`/裸脚本抓取，配合 `/robots.txt` 与 `X-Robots-Tag: noindex`；
  - **多级滑动窗口限流 & 防爆破锁定**：登录 5 次失败自动锁定 15 分钟并写入 `audit_logs`，常量时间校验防账号枚举，按路由分级限流防刷库与 DDoS；
  - **OWASP 安全头与注入消毒**：全站启用 `CSP` / `HSTS` / `X-Frame-Options: SAMEORIGIN` / `nosniff` / `Permissions-Policy`、64KB 载荷炸弹拦截、跨站 `Origin` 校验与 **Excel CSV 公式注入自动转义**；
  - **实时安全态势看板**：在 `/collect` 的「数据库与治理」页面直观展示 6 大防线状态与实时拦截计数。
- **Privacy by Design（隐私优先安全架构）**：
  - 浏览器随机编号经 `HMAC-SHA256` 加盐单向哈希为 `subject_hash` 入库，数据库**零明文 UUID、零个人身份信息（PII）**；
  - 管理员密码采用 **PBKDF2-HMAC-SHA256（20 万轮迭代 + 随机盐）**，支持在线安全轮换密码与会话吊销；
  - 严格落实用户自助物理擦除（`DELETE /api/dio-data/own`）与 180 天超期自动物理清理。
- **服务端权威指标计算与科研导出**：
  - 针对舒尔特方格、红绿灯反应、记忆翻牌、颜色干扰与呼吸气泡，由后端按 4 档年龄难度自动计算正确率（`accuracy`）、平均反应时（`averageReactionMs`）与累计练习秒数（`practiceSeconds`）；
  - 一键导出 **UTF-8 BOM CSV**（Windows Excel 双击打开中文零乱码）与结构化 JSON 科研数据集。
- **Stanford CS146S 现代软件工程实践**：
  - 全链路 `pytest` 自动化测试 + **GitHub Actions CI** 自动门禁；
  - [`AGENTS.md`](./AGENTS.md) 工程契约 + [`backend/mcp_server.py`](./backend/mcp_server.py) `FastMCP` 智能体工具服务（带 `dry_run=True` 写入安全刹车）。

---

## 三、关系型数据库 ER 架构（9 张核心表）

```mermaid
erDiagram
    ANONYMOUS_SUBJECTS ||--o{ TEST_SUBMISSIONS : "subject_hash"
    ANONYMOUS_SUBJECTS ||--o{ GAME_RECORDS : "subject_hash"
    ANONYMOUS_SUBJECTS ||--o{ FEEDBACK_MESSAGES : "subject_hash"
    ANONYMOUS_SUBJECTS ||--o{ INTERACTION_EVENTS : "subject_hash"
    ADMIN_USERS ||--o{ ADMIN_SESSIONS : "admin_id"

    ANONYMOUS_SUBJECTS {
        varchar subject_hash PK "HMAC-SHA256(pepper, anonymousId)"
        varchar app_version
        datetime first_seen_at
        datetime last_seen_at
    }
    TEST_SUBMISSIONS {
        int id PK
        varchar submission_id UK "幂等防重唯一键"
        varchar subject_hash FK
        boolean research_consent
        varchar upload_status "uploaded | not_uploaded"
        varchar age_group "young | youth | adult | senior"
        varchar child_range "preschool | school"
        varchar respondent_role "self | parent | observer"
        text answers_json
        datetime created_at
    }
    GAME_RECORDS {
        int id PK
        varchar submission_id UK "幂等防重唯一键"
        varchar subject_hash FK
        varchar age_group
        varchar game_code "schulte | gonogo | memory | stroop | breath"
        text difficulty_json
        text metrics_json
        datetime created_at
    }
    FEEDBACK_MESSAGES {
        int id PK
        varchar subject_hash FK
        varchar topic "resource | correction | privacy | other"
        text message
        varchar status "pending | reviewed | resolved"
        text admin_note
        datetime created_at
    }
    INTERACTION_EVENTS {
        int id PK
        varchar subject_hash FK
        varchar event_name "tool_complete | tool_preset | resource_out | blog_read"
        varchar page_code "visual-timer | brown-noise | resources | blog-article"
        varchar scene "intro | eval | daily | support"
        varchar target_id
        int duration_sec
        datetime created_at
    }
    ADMIN_USERS {
        int id PK
        varchar username UK
        varchar password_salt
        varchar password_hash "PBKDF2-HMAC-SHA256"
    }
    ADMIN_SESSIONS {
        varchar token_hash PK "Bearer Token SHA-256"
        int admin_id FK
        datetime expires_at
    }
    AUDIT_LOGS {
        int id PK
        varchar admin_username
        varchar action
        varchar target_summary
        varchar ip_hint
        datetime created_at
    }
    CATALOG_ITEMS {
        int id PK
        varchar key UK "稳定唯一标识（slug / data-id）"
        varchar type "blog | video | podcast | community | app | book"
        varchar status "draft | published | archived"
        varchar title
        varchar external_url
        varchar platform
        int sort_order
        datetime published_at
    }
```

---

## 四、全部 25 个 REST API 接口矩阵

| 业务域 | 方法与路径 | 功能说明 | 鉴权 |
| --- | --- | --- | --- |
| **系统观测** | `GET /api/dio-data/health` | 返回数据库方言、实时延迟（ms）、9 表统计与已发布资源计数 | 公开 |
| **客户端采集** | `POST /api/dio-data/submit` | 统一提交匿名答卷、五款游戏成绩（自动计算派生指标）与反馈 | 公开 |
| **交互遥测** | `POST /api/dio-data/telemetry` | 批量上报视觉计时器、布朗噪音、资源筛选与长文阅读匿名事件 | 公开 |
| **动态资源公开** | `GET /api/dio-data/catalog/items` · `.../search` · `.../articles/{slug}` · `.../summary` | 实时查询数据库已发布资源列表（支持 `type=media`）、全文检索、单篇净化详情与资产统计 | 公开 |
| **动态资源管理** | `GET/POST /api/dio-data/admin/catalog/items` · `GET/PATCH .../{id}` · `POST .../{id}/publish` · `.../unpublish` | 管理员新建草稿（409 防重）、局部编辑（显式 `null` 清空）、发布上线与下架归档（同事务审计） | Bearer |
| **用户隐私权** | `POST /api/dio-data/own/tests` | 自测页「我的答卷」按匿名 ID 查询历史记录 | `anonymousId` |
| **用户隐私权** | `DELETE /api/dio-data/own` | 隐私政策页一键物理擦除该浏览器全部云端记录（含答卷/游戏/反馈/遥测） | `anonymousId` |
| **管理员认证** | `POST /api/dio-data/admin/login` | 校验 PBKDF2 密码哈希并签发 12 小时 Bearer Token | 账号密码 |
| **管理员认证** | `POST /api/dio-data/admin/logout` | 主动退出并吊销当前 Bearer 令牌 | Bearer |
| **管理员认证** | `POST /api/dio-data/admin/change-password` | 校验旧密码安全轮换新密码并吊销其他设备会话 | Bearer |
| **数据管理** | `GET /api/dio-data/admin` | 拉取全站匿名归档记录（支持 `search` 检索与自动 180 天清理） | Bearer |
| **分析洞察** | `GET /api/dio-data/admin/analytics` | 返回 KPI、14 天趋势、年龄分布、游戏均值、知识库与工具包遥测及 8 表 Schema 探针 | Bearer |
| **工单治理** | `PATCH /api/dio-data/admin/feedback/{id}` | 更新反馈工单状态（待处理 / 已阅 / 已解决）与内部备注 | Bearer |
| **记录删除** | `DELETE /api/dio-data/admin/record` | 精确删除单条指定记录并记录审计日志 | Bearer |
| **批量治理** | `POST /api/dio-data/admin/records/batch-delete` | 事务级批量删除多条选中记录 | Bearer |
| **科研导出** | `GET /api/dio-data/admin/export` | 一键导出 Excel UTF-8 BOM CSV 或结构化 JSON（支持 `all/test/game/feedback/telemetry`） | Bearer |
| **留存与审计** | `POST /api/dio-data/admin/retention-cleanup` · `GET .../audit-logs` · `GET .../security-status` | 180 天留存 `dry_run` 预演/清理、不可变审计日志与 7 层 WAF 实时安全态势 | Bearer |

---

## 五、深度文档导航与本地快速启动

- 📐 **[系统架构与安全设计说明书 (`docs/ARCHITECTURE.md`)](./docs/ARCHITECTURE.md)**
- 🗄️ **[关系型数据库设计文档 (`docs/DATABASE_DESIGN.md`)](./docs/DATABASE_DESIGN.md)**
- 📘 **[零基础后端与数据库拆解讲义 (`BACKEND_TUTORIAL.md`)](./BACKEND_TUTORIAL.md)**
- ☁️ **[Neon PostgreSQL + Render 免费部署指南 (`DEPLOY_CLOUD_GUIDE.md`)](./DEPLOY_CLOUD_GUIDE.md)**

### 方式 A：Python 本地直接运行（SQLite WAL 开箱即用）

```bash
git clone https://github.com/Galaxy-hub567/dio-lab-v12.git
cd dio-lab-v12/backend
pip install -r requirements.txt

# 运行全套自动化测试
pytest -v

# 启动本地全栈服务（自动建表 + 托管前端 + 接口文档）
uvicorn app.main:app --reload --port 8000
```

### 方式 B：Docker Compose 一键拉起 PostgreSQL 16 + FastAPI 全栈环境

```bash
docker compose up --build
# 浏览器打开 http://127.0.0.1:8000/collect 与 http://127.0.0.1:8000/docs
```

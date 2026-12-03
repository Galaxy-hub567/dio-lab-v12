# D.I.O Lab v1.2 — 后端服务与关系型数据库全栈工程

面向幼儿家庭、青少年、成人及老年的中文 ADHD 科普、分年龄参考问卷与专注力训练支持平台（**D.I.O Lab v1.2**）后端与云端关系型数据库实现。

---

## 一、线上公网访问入口（24h 在线）

| 入口名称 | 公网访问地址 | 说明 |
| --- | --- | --- |
| **D.I.O Lab v1.2 网站首页** | https://dio-lab-v12.onrender.com/ | 含幼儿/青少年/成人/老年四分区、参考问卷、五款小游戏、工具包与 39 篇科普文章 |
| **匿名数据管理后台（`collect.html`）** | https://dio-lab-v12.onrender.com/collect | 管理员登录后按年龄分区或匿名浏览器编号查看答卷、游戏指标与站内反馈（测试账号：`admin` / `dio2026admin`） |
| **Swagger OpenAPI 接口文档** | https://dio-lab-v12.onrender.com/docs | FastAPI 自动生成的交互式 REST 接口契约文档 |
| **数据库与服务健康检查** | https://dio-lab-v12.onrender.com/api/dio-data/health | 实时返回云端 PostgreSQL 各核心业务表统计计数 |

> **提示**：线上计算节点采用 Render Free 实例（配 Neon Serverless PostgreSQL 永久存储），若连续 15 分钟无访问会自动休眠，首次唤醒约需 30 秒，唤醒后全站秒开。

---

## 二、技术栈与架构设计

- **后端框架**：Python 3.12 + [FastAPI](https://fastapi.tiangolo.com/) + [Pydantic v2](https://docs.pydantic.dev/)
- **ORM 与数据库**：[SQLModel](https://sqlmodel.tiangolo.com/)（SQLAlchemy 2.0 内核）
  - **生产环境**：**Neon Serverless PostgreSQL**（`psycopg3` 驱动，开启 `pool_pre_ping` 连接池自动保活重连）
  - **本地开发**：开箱即用 **SQLite**（自动启用 `WAL` 读写并发模式与 `PRAGMA foreign_keys=ON` 外键约束）
- **隐私与加密安全**：
  - 客户端浏览器随机编号（`anonymousId`）经服务端 `HMAC-SHA256` 加盐单向哈希为 64 位 `subject_hash` 入库，**数据库绝不存储原始客户端 UUID 或任何个人身份信息（PII）**。
  - 管理员密码采用 `PBKDF2-HMAC-SHA256`（200,000 轮迭代 + 16 字节随机盐）存储，常量时间比对防时序攻击；会话令牌仅存 `SHA-256` 摘要。
- **Stanford CS146S 现代软件工程实践**：
  - **Agent 工程契约**：根目录 [`AGENTS.md`](./AGENTS.md) 明确定义前后端契约与隐私安全边界。
  - **自动化验证闭环**：[`backend/tests/test_dio_v12_api.py`](./backend/tests/test_dio_v12_api.py) 覆盖答卷幂等上传、五款游戏指标验算、隐私擦除、180 天超期自动清理与管理员鉴权。
  - **MCP 智能体工具服务**：[`backend/mcp_server.py`](./backend/mcp_server.py) 基于 `FastMCP` 提供统计查询、反馈收件箱与默认开启 `dry_run=True` 安全刹车的超期清理工具。

---

## 三、关系型数据库 ER 结构（6 张核心表）

```mermaid
erDiagram
    ANONYMOUS_SUBJECTS ||--o{ TEST_SUBMISSIONS : "subject_hash"
    ANONYMOUS_SUBJECTS ||--o{ GAME_RECORDS : "subject_hash"
    ANONYMOUS_SUBJECTS ||--o{ FEEDBACK_MESSAGES : "subject_hash"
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
        boolean research_consent "True=研究答卷 / False=仅存未上传状态"
        varchar upload_status "uploaded | not_uploaded"
        varchar age_group "young | youth | adult | senior"
        varchar child_range "preschool | school"
        varchar respondent_role "self | parent | observer"
        text answers_json "12 题回答数组 JSON"
        datetime created_at "180 天保留策略索引"
    }
    GAME_RECORDS {
        int id PK
        varchar submission_id UK "幂等防重唯一键"
        varchar subject_hash FK
        varchar age_group
        varchar game_code "schulte | gonogo | memory | stroop | breath"
        text difficulty_json "年龄段权威难度快照"
        text metrics_json "含正确率/平均反应时/练习秒数"
        datetime created_at
    }
    FEEDBACK_MESSAGES {
        int id PK
        varchar subject_hash FK
        varchar topic "resource | correction | privacy | other"
        text message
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
```

---

## 四、REST API 接口一览（`/api/dio-data/*`）

| 方法与路径 | 功能说明 | 鉴权要求 |
| --- | --- | --- |
| `GET /api/dio-data/health` | 服务与数据库健康检查及表行数统计 | 公开 |
| `POST /api/dio-data/submit` | 统一提交匿名测试答卷、五款专注小游戏成绩与站内反馈（支持 `submissionId` 幂等重试与服务端指标计算） | 公开（按同意状态校验） |
| `POST /api/dio-data/own/tests` | 自测页「我的答卷」按浏览器匿名编号回看本人历史记录 | 持有对应 `anonymousId` |
| `DELETE /api/dio-data/own` | 隐私策略页「撤回同意并删除记录」一键物理删除该浏览器的全部云端记录 | 持有对应 `anonymousId` |
| `POST /api/dio-data/admin/login` | `collect.html` 管理员账号密码登录，签发 12 小时有效 `Bearer Token` | 账号密码校验 |
| `GET /api/dio-data/admin` | 拉取指定版本全站匿名归档数据，并自动触发 **180 天超期记录物理清理** | `Bearer Token` |
| `DELETE /api/dio-data/admin/record` | 管理员在 `collect.html` 编辑模式下删除指定单条记录 | `Bearer Token` |

---

## 五、目录结构与本地开发启动

```text
dio-lab-v12/
├── backend/                     # FastAPI 后端与数据库核心源码
│   ├── app/
│   │   ├── database.py          # SQLite WAL / PostgreSQL 双模数据库引擎
│   │   ├── models.py            # 6 张 SQLModel 关系表与请求校验契约
│   │   ├── security.py          # HMAC-SHA256 匿名脱敏与 PBKDF2 密码加密
│   │   ├── services.py          # 游戏派生指标计算、180 天清理与序列化
│   │   └── main.py              # REST API 路由与前端静态资源挂载
│   ├── tests/
│   │   └── test_dio_v12_api.py  # pytest 全链路自动化测试套件
│   ├── mcp_server.py            # CS146S 风格 FastMCP 数据管理服务
│   ├── .env.example             # 环境变量模板
│   └── requirements.txt         # Python 依赖清单
├── frontend/                    # D.I.O Lab v1.2 前端联调静态资源
├── scripts/                     # 演示数据灌入与静态同步辅助脚本
├── render.yaml                  # Render 云平台自动部署蓝图
├── Dockerfile                   # 容器化部署镜像定义
└── start.ps1                    # Windows 本地一键启动脚本
```

### 本地克隆与运行

```bash
git clone https://github.com/Galaxy-hub567/dio-lab-v12.git
cd dio-lab-v12/backend
pip install -r requirements.txt

# 1. 运行自动化测试验证
pytest -v

# 2. 启动本地全栈服务（默认自动创建 SQLite 数据库 backend/data/dio_v12.db）
uvicorn app.main:app --reload --port 8000
# 浏览器访问 http://127.0.0.1:8000/ 与 http://127.0.0.1:8000/collect
```

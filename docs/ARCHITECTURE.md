# 系统架构与安全设计说明书（Architecture & Security）

本文档说明 **D.I.O Lab v1.2** 后端服务与云端关系型数据库的整体分层架构、隐私保护边界、高敏审计机制以及持续集成交付流程。

---

## 1. 全栈分层架构图

```mermaid
flowchart TB
    subgraph Client["客户端（浏览器零安装访问）"]
        Web["D.I.O Lab v1.2 前台页面<br/>四年龄专区 / 自测 / 五款小游戏 / 反馈"]
        Console["/collect 科研数据与治理工作台<br/>KPI 趋势大屏 / 12 题抽屉 / 工单 / 导出 / 探针"]
        Docs["/docs 定制 Swagger & /reference Scalar"]
    end

    subgraph App["FastAPI 应用层 (Render Cloud / Docker)"]
        Router["main.py · REST API 路由与 Bearer 鉴权"]
        Service["services.py · 指标计算 / 聚合分析 / CSV-JSON 导出 / 180天治理"]
        Security["security.py · HMAC-SHA256 匿名脱敏 & PBKDF2 密码哈希"]
        MCP["mcp_server.py · Stanford CS146S FastMCP 管理服务"]
    end

    subgraph Data["持久化数据层 (SQLModel + SQLAlchemy 2.0)"]
        PG["生产环境：Neon Serverless PostgreSQL<br/>(psycopg3 + pool_pre_ping)"]
        SQLite["本地开发：SQLite WAL 模式<br/>(PRAGMA foreign_keys=ON)"]
    end

    Web -->|"/api/dio-data/submit, own/*"| Router
    Console -->|"/api/dio-data/admin/*"| Router
    Docs -->|"/openapi.json"| Router
    Router --> Security
    Router --> Service
    Service --> PG
    Service -.本地开发切换.-> SQLite
    MCP --> Service
```

---

## 2. 核心隐私与安全设计（Threat Model & Mitigations）

心理健康与认知筛查类平台对用户隐私极其敏感，系统从底层数据库起即贯彻 **Privacy by Design**：

| 潜在风险面 | 架构级防护方案 | 对应代码实现 |
| --- | --- | --- |
| **原始客户端标识泄露** | 客户端 UUID 在进入 ORM 前强制经服务端密钥盐执行 `HMAC-SHA256`，数据库仅保存不可逆的 64 位 `subject_hash`。 | [`security.py`](../backend/app/security.py) |
| **管理员弱口令 / 撞库 / 明文泄露** | 采用 `PBKDF2-HMAC-SHA256`（200,000 次迭代 + 16 字节随机盐）与常量时间比较 `hmac.compare_digest`；改密时自动吊销其他设备旧会话。 | [`security.py`](../backend/app/security.py) & [`main.py`](../backend/app/main.py) |
| **会话令牌被窃取** | 登录生成的 32 字节随机令牌在 `admin_sessions` 表中仅存 `SHA-256` 哈希，默认 12 小时失效，支持随时主动 `logout` 吊销。 | [`models.py`](../backend/app/models.py) |
| **断网重试产生重复脏数据** | `test_submissions` 与 `game_records` 均对 `submission_id` 建立唯一约束（`UNIQUE`），重试请求严格幂等。 | [`main.py`](../backend/app/main.py) |
| **数据长期滞留违背隐私承诺** | 内置 `purge_expired_records()` 180 天物理清理引擎（支持 `dry_run=True` 预演），并提供用户自助 `DELETE /api/dio-data/own` 彻底擦除权。 | [`services.py`](../backend/app/services.py) |
| **管理后台误操作无法追溯** | 新增不可变 `audit_logs` 审计表，自动记录登录、导出、工单修改、单条/批量删除、清理与改密的操作人、摘要、IP 线索与 UTC 时间。 | [`models.py`](../backend/app/models.py) |

---

## 3. Stanford CS146S 现代软件工程落地清单

1. **规范驱动（Spec & Contract First）**：仓库根目录维护 [`AGENTS.md`](../AGENTS.md)，约束接口错误格式（顶层 `"error"` 中文字段）与隐私红线。
2. **自动化验证闭环（Verification Loop）**：[`.github/workflows/ci.yml`](../.github/workflows/ci.yml) 在每次 `git push` 时自动在干净 Linux 容器中跑通 `compileall` 与 `pytest -v` 全部断言。
3. **Agent-Ready 运维接口（FastMCP）**：[`backend/mcp_server.py`](../backend/mcp_server.py) 提供强类型 `Literal` 入参、裁剪输出与默认 `dry_run=True` 写入刹车的 4 个 MCP 工具。

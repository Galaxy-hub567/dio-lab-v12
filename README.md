# D.I.O Lab v1.2 全栈工程（FastAPI 后端 + 关系型数据库 + 前端联调环境）

本工程专为 **D.I.O 网页 · v1.2**（含四年龄专区、`quiz.html`、`contact.html`、`privacy.html` 及 `collect.html` 管理员数据后台）打造，**前端零改动即可 100% 对接跑通**。

---

## 一、一键启动命令

在 PowerShell 中打开项目根目录 `D:\AntigravityProjects\dio-v1.2-fullstack`：

```powershell
# 启动全栈服务（自动建表、初始化默认管理员并托管前端页面）
.\start.ps1
```

启动后直接打开浏览器访问：
- **D.I.O v1.2 网站首页**：http://127.0.0.1:8000/workbench/dio-home-demo-v1.2/index.html
- **匿名数据管理后台（`collect.html`）**：http://127.0.0.1:8000/workbench/dio-home-demo-v1.2/collect.html
  - 默认管理员账号：`admin`
  - 默认管理员密码：`dio2026admin`（可通过 `backend/.env` 修改）
- **后端自动生成的 Swagger 接口文档**：http://127.0.0.1:8000/docs

---

## 二、目录结构（清晰分层，新手易读）

```text
dio-v1.2-fullstack/
├── backend/                     # 你负责的核心后端与数据库代码
│   ├── app/
│   │   ├── database.py          # 数据库连接引擎（默认 SQLite WAL，支持切换 PostgreSQL）
│   │   ├── models.py            # 6 张关系型数据表 + 请求参数校验 Schema
│   │   ├── security.py          # 匿名 ID 单向 HMAC-SHA256 与管理员密码 PBKDF2 加密
│   │   ├── services.py          # 小游戏指标计算、180 天自动清理、JSON 序列化
│   │   └── main.py              # 全部 /api/dio-data/* 接口路由与前端静态托管
│   ├── tests/
│   │   └── test_dio_v12_api.py  # 全链路 pytest 自动化测试
│   ├── mcp_server.py            # CS146S Week 2 规范 FastMCP 管理工具（含 dry_run）
│   ├── .env.example             # 环境变量配置模板
│   └── requirements.txt         # Python 依赖清单
├── frontend/                    # D.I.O v1.2 完整静态前端联调副本
│   └── workbench/dio-home-demo-v1.2/
├── scripts/
│   ├── sync_v12_frontend.py     # 同步前端静态资源的辅助脚本
│   └── seed_demo_records.py     # 一键向本地数据库灌入演示样本数据
├── AGENTS.md                    # Stanford CS146S AI 协作开发规范
└── start.ps1                    # Windows PowerShell 一键启动脚本
```

---

## 三、数据库 6 张表一览

1. `anonymous_subjects`：匿名浏览器主体表（仅存 `HMAC-SHA256` 哈希，**绝不保存客户端原始 UUID**）
2. `test_submissions`：分年龄自测记录表（同时支持存「同意用于研究」的完整答卷，以及「不上传答卷」的状态记录；`submission_id` 唯一索引防断网重复提交）
3. `game_records`：五款专注力小游戏记录表（服务端自动补全难度快照，并计算 `accuracy`、`averageReactionMs`、`practiceSeconds`）
4. `feedback_messages`：站内联系与纠错反馈表（零个人身份信息 PII）
5. `admin_users`：管理员账号表（`PBKDF2-HMAC-SHA256` 20 万轮加盐哈希）
6. `admin_sessions`：管理员登录令牌表（`Bearer Token` 的 SHA-256 哈希，12 小时自动过期）

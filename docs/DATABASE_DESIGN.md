# 关系型数据库设计文档（Database Schema & Governance）

本文档详细记录 **D.I.O Lab v1.2** 的 **9 张规范化关系型数据表**、主外键与索引策略、线上无损列迁移机制，以及后台科研分析与动态资源中心所依赖的核心数据结构。

---

## 1. 实体关系图（ER Diagram · 9 Tables）

```mermaid
erDiagram
    ANONYMOUS_SUBJECTS ||--o{ TEST_SUBMISSIONS : "subject_hash"
    ANONYMOUS_SUBJECTS ||--o{ GAME_RECORDS : "subject_hash"
    ANONYMOUS_SUBJECTS ||--o{ FEEDBACK_MESSAGES : "subject_hash"
    ANONYMOUS_SUBJECTS ||--o{ INTERACTION_EVENTS : "subject_hash"
    ADMIN_USERS ||--o{ ADMIN_SESSIONS : "admin_id"

    ANONYMOUS_SUBJECTS {
        varchar subject_hash PK "64位 HMAC-SHA256 匿名主体主键"
        varchar app_version "索引：数据版本号 (v1.2)"
        datetime first_seen_at
        datetime last_seen_at "索引：最近活跃时间"
    }
    TEST_SUBMISSIONS {
        int id PK
        varchar submission_id UK "幂等唯一索引（防重试重复）"
        varchar subject_hash FK "关联匿名主体"
        varchar app_version
        boolean research_consent "True=研究答卷 / False=仅状态"
        varchar upload_status "uploaded | not_uploaded"
        varchar purpose "research | status_only"
        varchar age_group "young | youth | adult | senior"
        varchar child_range "preschool | school"
        varchar respondent_role "self | parent | observer"
        varchar questionnaire_version "题库版本 20261129-1"
        text answers_json "12 题回答 JSON（未上传时 NULL）"
        int question_count
        datetime created_at "索引：180天留存清理依据"
    }
    GAME_RECORDS {
        int id PK
        varchar submission_id UK "幂等唯一索引"
        varchar subject_hash FK
        varchar app_version
        varchar age_group
        varchar game_code "schulte | gonogo | memory | stroop | breath"
        boolean completed
        text difficulty_json "服务端补全的年龄段权威难度"
        text metrics_json "服务端算出的正确率/反应时/练习秒数"
        datetime created_at "索引：180天留存清理依据"
    }
    FEEDBACK_MESSAGES {
        int id PK
        varchar subject_hash FK
        varchar app_version
        varchar topic "resource | correction | privacy | other"
        text message
        varchar status "工单状态：pending | reviewed | resolved"
        text admin_note "管理员内部备注"
        datetime created_at "索引：180天留存清理依据"
    }
    INTERACTION_EVENTS {
        int id PK
        varchar subject_hash FK
        varchar app_version
        varchar event_name "索引：tool_complete | tool_preset | resource_out | blog_read"
        varchar page_code "索引：visual-timer | brown-noise | resources | blog-article"
        varchar age_group "索引：young | youth | adult | senior"
        varchar scene "索引：intro | eval | daily | support"
        varchar target_id "索引：音轨/资源ID/文章slug"
        int duration_sec "持续秒数"
        text meta_json "脱敏扩展属性 JSON"
        datetime created_at "索引：180天留存清理依据"
    }
    ADMIN_USERS {
        int id PK
        varchar username UK
        varchar password_salt
        varchar password_hash "PBKDF2-HMAC-SHA256 (200k)"
        datetime created_at
    }
    ADMIN_SESSIONS {
        varchar token_hash PK "Bearer Token SHA-256"
        int admin_id FK
        datetime expires_at "索引：12小时自动过期"
        datetime created_at
    }
    AUDIT_LOGS {
        int id PK
        varchar admin_username "索引：操作管理员"
        varchar action "索引：操作动作枚举"
        varchar target_summary "操作目标与影响摘要"
        varchar ip_hint "来源 IP 线索"
        datetime created_at "索引：审计时间戳"
    }
    CATALOG_ITEMS {
        int id PK
        varchar key UK "稳定唯一标识（slug / data-id）"
        varchar type "复合索引：blog|video|podcast|community|app|book"
        varchar status "复合索引：draft|published|archived"
        varchar title "纯文本标题"
        varchar summary "纯文本短简介"
        varchar external_url "站外 HTTP(S) 链接"
        varchar platform "平台标签"
        varchar cover_image "本地水彩封面路径"
        text body_html "nh3 白名单净化后的博客正文"
        text references_json "结构化参考文献 JSON"
        int sort_order "复合索引：栏目内排序"
        datetime published_at "本站首次发布时间"
    }
```

---

## 2. 索引与查询性能设计

1. **按主体回看与擦除（`POST /own/tests`、`DELETE /own`）**：四张业务表均在 `subject_hash` 和 `app_version` 上建立索引，单用户历史查询与物理擦除复杂度为 $O(\log N)$。
2. **180 天留存清理（`purge_expired_records`）**：在 `test_submissions.created_at`、`game_records.created_at`、`feedback_messages.created_at`、`interaction_events.created_at` 与 `admin_sessions.expires_at` 上均建立时间索引，避免大表全表扫描。
3. **幂等防重（`submission_id`）**：前端弱网环境下点击“重试上传”会复用同一 `submissionId`，数据库级 `UNIQUE` 约束确保即使并发请求也绝不产生重复行。

---

## 3. 线上无损迁移策略（Zero-Downtime Schema Evolution）

针对已部署在 **Neon PostgreSQL** 的存量数据库，[`database.py`](../backend/app/database.py) 中的 `run_schema_migrations()` 在应用启动时会自动使用 `sqlalchemy.inspect()` 检查现有列结构：
- 新增整张表（如 `audit_logs`）：由 `SQLModel.metadata.create_all()` 幂等创建；
- 存量表新增字段（如 `feedback_messages` 新增 `status` 与 `admin_note`）：自动检测缺失列并安全执行 `ALTER TABLE ... ADD COLUMN`，既兼容本地 SQLite，又确保线上 Neon PostgreSQL 零数据丢失平滑升级。

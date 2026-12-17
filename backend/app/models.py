"""
D.I.O Lab v1.2 关系型数据库模型与接口请求/响应 Schema 定义
包含 9 张规范化核心关系表：
1. anonymous_subjects  —— 匿名浏览器主体表（仅存 HMAC-SHA256 哈希）
2. test_submissions    —— 分年龄自测答卷与未上传状态表（含幂等唯一键）
3. game_records        —— 五款专注力小游戏完成成绩表（含难度与计算指标）
4. feedback_messages   —— 站内联系与纠错反馈工单表（含处理状态与内部备注）
5. interaction_events  —— 匿名工具包与站内内容交互行为表（视觉计时器/布朗噪音/资源检索/阅读，零 PII）
6. catalog_items       —— 动态资源中心与科普博客内容表（草稿/已发布/已下架状态机，独立于科研留存清理）
7. admin_users         —— 管理员账号表（PBKDF2-HMAC-SHA256 加盐密码哈希）
8. admin_sessions      —— 管理员登录会话表（12 小时过期，仅存令牌哈希）
9. audit_logs          —— 管理员高敏操作不可变审计日志表
"""
from datetime import datetime, timezone
from enum import Enum
from typing import Any, Dict, List, Optional
from pydantic import BaseModel, Field as PydanticField, field_validator
from sqlalchemy import Column, Index, Text
from sqlmodel import Field, SQLModel


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


class AgeGroup(str, Enum):
    young = "young"      # 幼儿/儿童 3–12 岁
    youth = "youth"      # 青少年 13–17 岁
    adult = "adult"      # 成人 18–59 岁
    senior = "senior"    # 老年 60 岁及以上


class ChildRange(str, Enum):
    preschool = "preschool"  # 学龄前 3–5 岁
    school = "school"        # 学龄儿童 6–12 岁


class GameCode(str, Enum):
    schulte = "schulte"  # 舒尔特方格
    gonogo = "gonogo"    # 红绿灯反应
    memory = "memory"    # 记忆翻牌
    stroop = "stroop"    # 颜色干扰
    breath = "breath"    # 呼吸气泡


class FeedbackTopic(str, Enum):
    resource = "resource"      # 推荐资源
    correction = "correction"  # 内容纠错
    privacy = "privacy"        # 隐私问题
    other = "other"            # 其他


class FeedbackStatus(str, Enum):
    pending = "pending"      # 待处理
    reviewed = "reviewed"    # 已阅跟进
    resolved = "resolved"    # 已解决


class RecordType(str, Enum):
    test = "test"
    game = "game"
    feedback = "feedback"


class CatalogItemType(str, Enum):
    blog = "blog"
    video = "video"
    podcast = "podcast"
    community = "community"
    app = "app"
    book = "book"


class CatalogItemStatus(str, Enum):
    draft = "draft"
    published = "published"
    archived = "archived"


class CatalogScene(str, Enum):
    intro = "intro"
    eval = "eval"
    daily = "daily"
    support = "support"


# =====================================================================
# 数据库表定义（7 张表）
# =====================================================================

class AnonymousSubject(SQLModel, table=True):
    """匿名浏览器主体表：把同一浏览器的答卷、小游戏、反馈按哈希编号归档在一起"""
    __tablename__ = "anonymous_subjects"

    subject_hash: str = Field(primary_key=True, max_length=64, description="匿名浏览器 ID 的 HMAC-SHA256")
    app_version: str = Field(default="v1.2", index=True, max_length=16)
    first_seen_at: datetime = Field(default_factory=utc_now)
    last_seen_at: datetime = Field(default_factory=utc_now, index=True)


class TestSubmission(SQLModel, table=True):
    """分年龄自测记录表：支持存完整研究答卷（researchConsent=True）或仅存未上传状态（researchConsent=False）"""
    __tablename__ = "test_submissions"
    __test__ = False

    id: Optional[int] = Field(default=None, primary_key=True)
    submission_id: str = Field(unique=True, index=True, max_length=64, description="前端生成的幂等提交 ID")
    subject_hash: str = Field(foreign_key="anonymous_subjects.subject_hash", index=True, max_length=64)
    app_version: str = Field(default="v1.2", index=True, max_length=16)
    research_consent: bool = Field(default=False, index=True)
    upload_status: str = Field(default="not_uploaded", max_length=24, description="uploaded | not_uploaded")
    purpose: str = Field(default="status_only", max_length=24, description="research | status_only")
    age_group: Optional[str] = Field(default=None, index=True, max_length=16)
    child_range: Optional[str] = Field(default=None, max_length=16)
    respondent_role: Optional[str] = Field(default=None, max_length=24)
    questionnaire_version: Optional[str] = Field(default=None, max_length=32)
    answers_json: Optional[str] = Field(default=None, description="回答数组 JSON，未上传时为 NULL")
    question_count: int = Field(default=0, ge=0)
    created_at: datetime = Field(default_factory=utc_now, index=True)


class GameRecord(SQLModel, table=True):
    """专注力小游戏记录表：存储难度快照与后端校验计算后的成绩指标"""
    __tablename__ = "game_records"

    id: Optional[int] = Field(default=None, primary_key=True)
    submission_id: str = Field(unique=True, index=True, max_length=64)
    subject_hash: str = Field(foreign_key="anonymous_subjects.subject_hash", index=True, max_length=64)
    app_version: str = Field(default="v1.2", index=True, max_length=16)
    age_group: str = Field(index=True, max_length=16)
    game_code: str = Field(index=True, max_length=24)
    completed: bool = Field(default=True)
    difficulty_json: str = Field(default="{}", description="该年龄段对应的游戏难度参数 JSON")
    metrics_json: str = Field(default="{}", description="包含正确率/平均反应时间/练习秒数的完整指标 JSON")
    created_at: datetime = Field(default_factory=utc_now, index=True)


class FeedbackMessage(SQLModel, table=True):
    """站内联系与反馈留言工单表（严格零个人身份信息 PII）"""
    __tablename__ = "feedback_messages"

    id: Optional[int] = Field(default=None, primary_key=True)
    subject_hash: str = Field(foreign_key="anonymous_subjects.subject_hash", index=True, max_length=64)
    app_version: str = Field(default="v1.2", index=True, max_length=16)
    topic: str = Field(default="other", index=True, max_length=24)
    message: str = Field(max_length=4000)
    status: str = Field(default="pending", max_length=24, description="pending | reviewed | resolved")
    admin_note: Optional[str] = Field(default=None, max_length=1000, description="管理员处理备注")
    created_at: datetime = Field(default_factory=utc_now, index=True)


class InteractionEvent(SQLModel, table=True):
    """匿名工具包与站内交互行为表（支持 180 天自动清理与用户自助物理擦除）"""
    __tablename__ = "interaction_events"

    id: Optional[int] = Field(default=None, primary_key=True)
    subject_hash: str = Field(foreign_key="anonymous_subjects.subject_hash", index=True, max_length=64)
    app_version: str = Field(default="v1.2", index=True, max_length=16)
    event_name: str = Field(index=True, max_length=48, description="事件名：tool_start / tool_complete / tool_preset / resource_out / blog_read 等")
    page_code: str = Field(default="index", index=True, max_length=32, description="来源页面：visual-timer / brown-noise / resources / blog / adult 等")
    age_group: Optional[str] = Field(default=None, index=True, max_length=16)
    scene: Optional[str] = Field(default=None, index=True, max_length=24, description="场景：intro | eval | daily | support")
    target_id: Optional[str] = Field(default=None, index=True, max_length=128, description="操作对象标识（音轨名 / 预设分钟 / 资源 ID / 文章 slug）")
    duration_sec: Optional[int] = Field(default=None, ge=0, le=86400, description="专注/收听/阅读持续秒数")
    meta_json: str = Field(default="{}", description="脱敏扩展属性 JSON（严格零 PII）")
    created_at: datetime = Field(default_factory=utc_now, index=True)


class CatalogItem(SQLModel, table=True):
    """动态资源中心与博客内容表（独立于匿名科研数据的擦除与 180 天留存清理）"""
    __tablename__ = "catalog_items"
    __table_args__ = (
        Index("ix_catalog_status_type_sort", "status", "type", "sort_order"),
    )

    id: Optional[int] = Field(default=None, primary_key=True)
    key: str = Field(unique=True, index=True, max_length=160, description="稳定唯一内容标识：博客沿用原 slug，站外资源沿用 data-id")
    type: str = Field(index=True, max_length=24, description="blog | video | podcast | community | app | book")
    status: str = Field(default="draft", index=True, max_length=24, description="draft | published | archived")
    title: str = Field(max_length=240, description="纯文本标题")
    summary: str = Field(default="", max_length=1000, description="纯文本短简介")
    external_url: Optional[str] = Field(default=None, max_length=1000, description="站外资源 HTTP(S) 链接")
    platform: Optional[str] = Field(default=None, max_length=80, description="平台标签，如 YouTube / Spotify / Reddit / App Store")
    cover_image: Optional[str] = Field(default=None, max_length=320, description="封面图片本地路径")
    ages_json: str = Field(default="[]", description="适用年龄段 JSON 数组（young/youth/adult/senior）")
    scenes_json: str = Field(default="[]", description="阅读/使用场景 JSON 数组（intro/eval/daily/support）")
    blog_kind: Optional[str] = Field(default=None, max_length=64, description="博客原分类，如 评估与诊断 / 概念与术语")
    author: Optional[str] = Field(default=None, max_length=80, description="博客署名作者")
    source_date: Optional[str] = Field(default=None, max_length=32, description="博客原站发布日期（与本站 published_at 分开）")
    body_html: Optional[str] = Field(default=None, sa_column=Column(Text, nullable=True), description="服务端白名单净化后的博客正文 HTML")
    references_json: str = Field(default="[]", sa_column=Column(Text, nullable=False, server_default="[]"), description="结构化参考文献 JSON 数组")
    sort_order: int = Field(default=10, index=True, description="栏目内固定排序（数值越小越靠前）")
    created_at: datetime = Field(default_factory=utc_now)
    updated_at: datetime = Field(default_factory=utc_now, index=True)
    published_at: Optional[datetime] = Field(default=None, index=True)


class GameDefinition(SQLModel, table=True):
    """认知训练游戏定义表（支持内置 D.I.O 5 款 + Cogmed × Lumosity 5 款 + 管理员 JSON 动态导入自定义游戏）"""
    __tablename__ = "game_definitions"
    __table_args__ = (
        Index("ix_game_def_status_sort", "status", "sort_order"),
    )

    id: Optional[int] = Field(default=None, primary_key=True)
    code: str = Field(unique=True, index=True, max_length=40, description="唯一游戏编码 slug，如 grid_span / flanker")
    name: str = Field(max_length=120, description="游戏中文标题")
    emoji: str = Field(default="🧠", max_length=16, description="游戏图标 Emoji")
    domain: str = Field(default="working_memory", index=True, max_length=32, description="认知域：working_memory | attention | flexibility | processing_speed | inhibition | emotion")
    inspiration: str = Field(default="custom", index=True, max_length=32, description="参考来源：dio_core | cogmed | lumosity | custom")
    engine_type: str = Field(default="grid_span", max_length=32, description="运行引擎模板：legacy_builtin | grid_span | digit_span | flanker | speed_match | rule_switch | custom_metrics")
    tagline: str = Field(default="", max_length=300, description="一句话能力定位")
    how_to_play: str = Field(default="", sa_column=Column(Text, nullable=False, server_default=""), description="玩法说明")
    scientific_rationale: str = Field(default="", sa_column=Column(Text, nullable=False, server_default=""), description="认知训练机制与参考范式说明（非诊断声明）")
    target_ages_json: str = Field(default='["young","youth","adult","senior"]', description="适用年龄段 JSON 数组")
    age_config_json: str = Field(default="{}", sa_column=Column(Text, nullable=False, server_default="{}"), description="分年龄自适应难度参数 JSON")
    scoring_schema_json: str = Field(default="{}", sa_column=Column(Text, nullable=False, server_default="{}"), description="指标定义与方向 JSON")
    status: str = Field(default="published", index=True, max_length=24, description="draft | published | archived")
    sort_order: int = Field(default=50, index=True)
    is_builtin: bool = Field(default=False)
    created_at: datetime = Field(default_factory=utc_now)
    updated_at: datetime = Field(default_factory=utc_now, index=True)
    published_at: Optional[datetime] = Field(default=None, index=True)


class AdminUser(SQLModel, table=True):
    """collect.html 管理员账号表"""
    __tablename__ = "admin_users"

    id: Optional[int] = Field(default=None, primary_key=True)
    username: str = Field(unique=True, index=True, max_length=64)
    password_salt: str = Field(max_length=64)
    password_hash: str = Field(max_length=128)
    created_at: datetime = Field(default_factory=utc_now)


class AdminSession(SQLModel, table=True):
    """管理员登录令牌表（默认有效期 12 小时）"""
    __tablename__ = "admin_sessions"

    token_hash: str = Field(primary_key=True, max_length=64)
    admin_id: int = Field(foreign_key="admin_users.id", index=True)
    expires_at: datetime = Field(index=True)
    created_at: datetime = Field(default_factory=utc_now)


class AuditLog(SQLModel, table=True):
    """管理员高敏操作审计日志表（记录登录、导出、删除、工单更新、清理与改密）"""
    __tablename__ = "audit_logs"

    id: Optional[int] = Field(default=None, primary_key=True)
    admin_username: str = Field(index=True, max_length=64)
    action: str = Field(index=True, max_length=40)
    target_summary: str = Field(max_length=400)
    ip_hint: Optional[str] = Field(default=None, max_length=64)
    created_at: datetime = Field(default_factory=utc_now, index=True)


# =====================================================================
# 接口请求契约（带 OpenAPI 规范示例，完全兼容 dio-collection.js / collect.js）
# =====================================================================

class OwnDataRequest(BaseModel):
    anonymousId: str = PydanticField(min_length=4, max_length=128, description="浏览器本地生成的匿名 UUID")
    appVersion: str = PydanticField(default="v1.2", max_length=16, description="前端版本号，如 v1.2")

    model_config = {
        "json_schema_extra": {
            "example": {"anonymousId": "550e8400-e29b-41d4-a716-446655440000", "appVersion": "v1.2"}
        }
    }


class AdminLoginRequest(BaseModel):
    username: str = PydanticField(min_length=1, max_length=64, description="管理员账号")
    password: str = PydanticField(min_length=1, max_length=128, description="管理员密码")

    model_config = {
        "json_schema_extra": {
            "example": {"username": "admin", "password": "dio2026admin"}
        }
    }


class AdminPasswordChangeRequest(BaseModel):
    currentPassword: str = PydanticField(min_length=1, max_length=128, description="当前密码")
    newPassword: str = PydanticField(min_length=8, max_length=128, description="新密码（至少 8 位）")

    model_config = {
        "json_schema_extra": {
            "example": {"currentPassword": "dio2026admin", "newPassword": "NewSecurePass2026!"}
        }
    }


class AdminDeleteRecordRequest(BaseModel):
    id: int = PydanticField(description="待删除记录在对应子表中的主键 ID")
    subject: str = PydanticField(min_length=8, max_length=64, description="该记录归属的匿名主体 subject_hash")
    type: RecordType = PydanticField(description="记录类型：test | game | feedback")
    appVersion: str = PydanticField(default="v1.2", max_length=16)

    model_config = {
        "json_schema_extra": {
            "example": {
                "id": 1,
                "subject": "09ada438e2d40000000000000000000000000000000000000000000000000000",
                "type": "feedback",
                "appVersion": "v1.2",
            }
        }
    }


class AdminBatchDeleteRequest(BaseModel):
    records: List[AdminDeleteRecordRequest] = PydanticField(min_length=1, max_length=200, description="批量删除目标列表")


class AdminFeedbackUpdateRequest(BaseModel):
    status: FeedbackStatus = PydanticField(description="工单状态：pending | reviewed | resolved")
    adminNote: Optional[str] = PydanticField(default=None, max_length=1000, description="可选内部处理备注")

    model_config = {
        "json_schema_extra": {
            "example": {"status": "resolved", "adminNote": "已在成人专区就医指南中补充三甲专病门诊预约提示。"}
        }
    }


class SubmitRecordRequest(BaseModel):
    """
    统一接收 POST /api/dio-data/submit 的三类负载：
    - type = "test"（含 researchConsent=True 上传答卷 与 researchConsent=False 仅存未上传状态）
    - type = "game"（五款专注小游戏成绩）
    - type = "feedback"（联系页匿名反馈）
    """
    type: RecordType = PydanticField(description="提交类型：test | game | feedback")
    appVersion: str = PydanticField(default="v1.2", max_length=16, description="前端版本号")
    anonymousId: str = PydanticField(min_length=4, max_length=128, description="浏览器本地匿名 UUID")

    # 通用/幂等字段
    submissionId: Optional[str] = PydanticField(default=None, max_length=64, description="前端幂等提交 UUID（防断网重试重复入库）")
    age: Optional[AgeGroup] = PydanticField(default=None, description="年龄段：young | youth | adult | senior")

    # type == "test" 专用字段
    researchConsent: Optional[bool] = PydanticField(default=None, description="True=同意匿名上传用于研究；False=不上传答卷仅记录状态")
    version: Optional[str] = PydanticField(default=None, max_length=32, description="问卷题库版本，如 20261129-1")
    range: Optional[ChildRange] = PydanticField(default=None, description="幼儿细分段：preschool(3-5岁) | school(6-12岁)")
    role: Optional[str] = PydanticField(default=None, max_length=24, description="填写身份：self | parent | observer")
    answers: Optional[List[int]] = PydanticField(default=None, description="12 道题作答选项数组（每项 0~5）")

    # type == "game" 专用字段（兼容原有 5 款 + Cogmed/Lumosity 扩展游戏 + 任意动态导入游戏 code）
    game: Optional[str] = PydanticField(default=None, max_length=40, pattern=r"^[a-z][a-z0-9_-]{1,39}$", description="游戏编码：schulte/gonogo/memory/stroop/breath/grid_span/digit_span/flanker/speed_match/rule_switch 或自定义导入游戏 code")
    completed: Optional[bool] = PydanticField(default=True, description="是否完整完成本轮练习")
    metricsVersion: Optional[int] = PydanticField(default=1)
    metrics: Optional[Dict[str, Any]] = PydanticField(default=None, description="游戏原始成绩指标对象")

    # type == "feedback" 专用字段
    topic: Optional[str] = PydanticField(default="other", max_length=24, description="反馈分类：resource | correction | privacy | other")
    message: Optional[str] = PydanticField(default="", max_length=4000, description="反馈正文内容")

    @field_validator("age", "range", "game", "role", "submissionId", mode="before")
    @classmethod
    def _empty_str_to_none(cls, v: Any) -> Any:
        if isinstance(v, str) and not v.strip():
            return None
        return v


class AdminGameCreateRequest(BaseModel):
    code: str = PydanticField(min_length=2, max_length=40, pattern=r"^[a-z][a-z0-9_-]{1,39}$", description="唯一游戏编码，如 dual_grid_span")
    name: str = PydanticField(min_length=1, max_length=120, description="游戏名称")
    emoji: str = PydanticField(default="🧠", max_length=16)
    domain: str = PydanticField(default="working_memory", max_length=32, description="working_memory | attention | flexibility | processing_speed | inhibition | emotion")
    inspiration: str = PydanticField(default="custom", max_length=32, description="cogmed | lumosity | dio_core | custom")
    engineType: str = PydanticField(default="grid_span", max_length=32, description="grid_span | digit_span | flanker | speed_match | rule_switch | custom_metrics | legacy_builtin")
    tagline: str = PydanticField(default="", max_length=300)
    howToPlay: str = PydanticField(default="", max_length=2000)
    scientificRationale: str = PydanticField(default="", max_length=2000)
    targetAges: List[str] = PydanticField(default_factory=lambda: ["young", "youth", "adult", "senior"])
    ageConfig: Dict[str, Any] = PydanticField(default_factory=dict)
    scoringSchema: Dict[str, Any] = PydanticField(default_factory=dict)
    status: CatalogItemStatus = PydanticField(default=CatalogItemStatus.published)
    sortOrder: int = PydanticField(default=60, ge=0, le=9999)


class AdminGameUpdateRequest(BaseModel):
    name: Optional[str] = PydanticField(default=None, min_length=1, max_length=120)
    emoji: Optional[str] = PydanticField(default=None, max_length=16)
    domain: Optional[str] = PydanticField(default=None, max_length=32)
    inspiration: Optional[str] = PydanticField(default=None, max_length=32)
    engineType: Optional[str] = PydanticField(default=None, max_length=32)
    tagline: Optional[str] = PydanticField(default=None, max_length=300)
    howToPlay: Optional[str] = PydanticField(default=None, max_length=2000)
    scientificRationale: Optional[str] = PydanticField(default=None, max_length=2000)
    targetAges: Optional[List[str]] = PydanticField(default=None)
    ageConfig: Optional[Dict[str, Any]] = PydanticField(default=None)
    scoringSchema: Optional[Dict[str, Any]] = PydanticField(default=None)
    sortOrder: Optional[int] = PydanticField(default=None, ge=0, le=9999)


class AdminGameImportRequest(BaseModel):
    presetPack: Optional[str] = PydanticField(default=None, max_length=40, description="可选内置扩展包：cogmed_advanced | lumosity_advanced | all_presets")
    games: Optional[List[AdminGameCreateRequest]] = PydanticField(default=None, max_length=50, description="自定义 JSON 游戏定义数组")
    overwrite: bool = PydanticField(default=False, description="若 code 已存在是否覆盖更新（默认跳过保持幂等）")
    autoPublish: bool = PydanticField(default=True, description="导入后是否直接发布上线")


class TelemetryEventItem(BaseModel):
    """单条匿名行为与工具包事件（如视觉计时器完成、布朗噪音切换、资源场景筛选、长文阅读）"""
    eventName: str = PydanticField(min_length=2, max_length=48, pattern=r"^[a-z0-9_.-]+$", description="事件名称，如 tool_complete / tool_preset / resource_out / blog_read")
    pageCode: str = PydanticField(default="index", min_length=1, max_length=32, pattern=r"^[a-z0-9_.-]+$", description="来源页面标识")
    age: Optional[AgeGroup] = PydanticField(default=None, description="可选年龄段")
    scene: Optional[str] = PydanticField(default=None, max_length=24, description="可选阅读场景：intro | eval | daily | support")
    targetId: Optional[str] = PydanticField(default=None, max_length=128, description="操作对象（如 Calm-Waters-Brown / 25m / video-what / 文章 slug）")
    durationSec: Optional[int] = PydanticField(default=None, ge=0, le=86400, description="可选持续秒数")
    meta: Optional[Dict[str, Any]] = PydanticField(default=None, description="可选脱敏扩展属性（最大 2KB，零 PII）")

    @field_validator("age", "scene", mode="before")
    @classmethod
    def _empty_telemetry_opt_to_none(cls, v: Any) -> Any:
        if isinstance(v, str) and not v.strip():
            return None
        return v


class TelemetryBatchRequest(BaseModel):
    """批量或单条上报匿名交互与工具包事件（支持 1~20 条/次，遵循隐私撤回与 180 天清理）"""
    anonymousId: str = PydanticField(min_length=4, max_length=128, description="浏览器本地匿名 UUID")
    appVersion: str = PydanticField(default="v1.2", max_length=16, description="前端版本号")
    events: List[TelemetryEventItem] = PydanticField(min_length=1, max_length=20, description="匿名交互事件列表")

    model_config = {
        "json_schema_extra": {
            "example": {
                "anonymousId": "550e8400-e29b-41d4-a716-446655440000",
                "appVersion": "v1.2",
                "events": [
                    {
                        "eventName": "tool_complete",
                        "pageCode": "visual-timer",
                        "age": "adult",
                        "targetId": "25m",
                        "durationSec": 1500,
                        "meta": {"ambientTrack": "Calm-Waters-Brown", "restCycle": True},
                    }
                ],
            }
        }
    }


class CatalogReferenceItem(BaseModel):
    title: str = PydanticField(min_length=1, max_length=240, description="参考文献名称")
    url: str = PydanticField(min_length=4, max_length=1000, description="参考文献 HTTP(S) 链接")


class AdminCatalogCreateRequest(BaseModel):
    """管理员创建动态资源/博客草稿请求契约"""
    key: str = PydanticField(min_length=2, max_length=160, description="唯一稳定标识（小写字母/数字/连字符/下划线）")
    type: CatalogItemType = PydanticField(description="媒介类型：blog | video | podcast | community | app | book")
    title: str = PydanticField(min_length=1, max_length=240, description="纯文本标题")
    summary: str = PydanticField(default="", max_length=1000, description="纯文本简介（发布时必填）")
    externalUrl: Optional[str] = PydanticField(default=None, max_length=1000, description="站外 HTTP(S) 目标链接")
    platform: Optional[str] = PydanticField(default=None, max_length=80, description="平台标签，如 Spotify / YouTube / Reddit")
    coverImage: Optional[str] = PydanticField(default=None, max_length=320, description="封面本地资产路径（留空则使用默认水彩封面）")
    ages: List[AgeGroup] = PydanticField(default_factory=list, description="适用年龄段列表")
    scenes: List[CatalogScene] = PydanticField(default_factory=list, description="适用场景列表")
    blogKind: Optional[str] = PydanticField(default=None, max_length=64, description="博客分类")
    author: Optional[str] = PydanticField(default=None, max_length=80, description="博客署名")
    sourceDate: Optional[str] = PydanticField(default=None, max_length=32, description="博客原站发布日期，如 2026/12/10")
    bodyHtml: Optional[str] = PydanticField(default=None, max_length=220000, description="博客正文 HTML（服务端自动执行 nh3 白名单净化）")
    references: List[CatalogReferenceItem] = PydanticField(default_factory=list, description="博客结构化参考文献")
    sortOrder: Optional[int] = PydanticField(default=None, ge=-100000, le=1000000, description="栏目内排序（不传则置顶默认 10）")

    model_config = {
        "json_schema_extra": {
            "example": {
                "key": "podcast-focus-demo",
                "type": "podcast",
                "title": "ADHD 专注力实战播客",
                "summary": "每期 15 分钟拆解一个成人专注力日常策略。",
                "externalUrl": "https://open.spotify.com/show/example",
                "platform": "Spotify",
                "ages": ["adult"],
                "scenes": ["daily"],
            }
        }
    }


class AdminCatalogUpdateRequest(BaseModel):
    """管理员部分更新动态资源/博客请求契约（未传字段保持原值，显式传 null 清空可空字段）"""
    type: Optional[CatalogItemType] = PydanticField(default=None)
    title: Optional[str] = PydanticField(default=None, max_length=240)
    summary: Optional[str] = PydanticField(default=None, max_length=1000)
    externalUrl: Optional[str] = PydanticField(default=None, max_length=1000)
    platform: Optional[str] = PydanticField(default=None, max_length=80)
    coverImage: Optional[str] = PydanticField(default=None, max_length=320)
    ages: Optional[List[AgeGroup]] = PydanticField(default=None)
    scenes: Optional[List[CatalogScene]] = PydanticField(default=None)
    blogKind: Optional[str] = PydanticField(default=None, max_length=64)
    author: Optional[str] = PydanticField(default=None, max_length=80)
    sourceDate: Optional[str] = PydanticField(default=None, max_length=32)
    bodyHtml: Optional[str] = PydanticField(default=None, max_length=220000)
    references: Optional[List[CatalogReferenceItem]] = PydanticField(default=None)
    sortOrder: Optional[int] = PydanticField(default=None, ge=-100000, le=1000000)

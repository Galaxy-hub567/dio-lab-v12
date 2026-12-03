"""
D.I.O Lab v1.2 关系型数据库模型与接口请求/响应 Schema 定义
包含 7 张规范化核心关系表：
1. anonymous_subjects  —— 匿名浏览器主体表（仅存 HMAC-SHA256 哈希）
2. test_submissions    —— 分年龄自测答卷与未上传状态表（含幂等唯一键）
3. game_records        —— 五款专注力小游戏完成成绩表（含难度与计算指标）
4. feedback_messages   —— 站内联系与纠错反馈工单表（含处理状态与内部备注）
5. admin_users         —— 管理员账号表（PBKDF2-HMAC-SHA256 加盐密码哈希）
6. admin_sessions      —— 管理员登录会话表（12 小时过期，仅存令牌哈希）
7. audit_logs          —— 管理员高敏操作不可变审计日志表
"""
from datetime import datetime, timezone
from enum import Enum
from typing import Any, Dict, List, Optional
from pydantic import BaseModel, Field as PydanticField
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

    # type == "game" 专用字段
    game: Optional[GameCode] = PydanticField(default=None, description="小游戏编码：schulte | gonogo | memory | stroop | breath")
    completed: Optional[bool] = PydanticField(default=True, description="是否完整完成本轮练习")
    metricsVersion: Optional[int] = PydanticField(default=1)
    metrics: Optional[Dict[str, Any]] = PydanticField(default=None, description="游戏原始成绩指标对象")

    # type == "feedback" 专用字段
    topic: Optional[str] = PydanticField(default="other", max_length=24, description="反馈分类：resource | correction | privacy | other")
    message: Optional[str] = PydanticField(default="", max_length=4000, description="反馈正文内容")

"""
D.I.O Lab v1.2 关系型数据库模型与接口请求/响应 Schema 定义
包含 6 张核心关系表：
1. anonymous_subjects  —— 匿名浏览器主体表（仅存单向哈希）
2. test_submissions    —— 分年龄自测答卷与未上传状态表
3. game_records        —— 五款专注力小游戏完成成绩表
4. feedback_messages   —— 站内联系与纠错反馈表
5. admin_users         —— 管理员账号表（加盐密码哈希）
6. admin_sessions      —— 管理员登录会话表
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


class RecordType(str, Enum):
    test = "test"
    game = "game"
    feedback = "feedback"


# =====================================================================
# 数据库表定义（table=True）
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
    """站内联系与反馈留言表（严格零个人身份信息 PII）"""
    __tablename__ = "feedback_messages"

    id: Optional[int] = Field(default=None, primary_key=True)
    subject_hash: str = Field(foreign_key="anonymous_subjects.subject_hash", index=True, max_length=64)
    app_version: str = Field(default="v1.2", index=True, max_length=16)
    topic: str = Field(default="other", index=True, max_length=24)
    message: str = Field(max_length=4000)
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


# =====================================================================
# 接口请求契约（匹配 dio-collection.js 与 collect.js）
# =====================================================================

class OwnDataRequest(BaseModel):
    anonymousId: str = PydanticField(min_length=4, max_length=128)
    appVersion: str = PydanticField(default="v1.2", max_length=16)


class AdminLoginRequest(BaseModel):
    username: str = PydanticField(min_length=1, max_length=64)
    password: str = PydanticField(min_length=1, max_length=128)


class AdminDeleteRecordRequest(BaseModel):
    id: int
    subject: str = PydanticField(min_length=8, max_length=64)
    type: RecordType
    appVersion: str = PydanticField(default="v1.2", max_length=16)


class SubmitRecordRequest(BaseModel):
    """
    统一接收 POST /api/dio-data/submit 的三类负载：
    - type = "test"（含 researchConsent=True 上传答卷 与 researchConsent=False 仅存未上传状态）
    - type = "game"（五款专注小游戏成绩）
    - type = "feedback"（联系页匿名反馈）
    """
    type: RecordType
    appVersion: str = PydanticField(default="v1.2", max_length=16)
    anonymousId: str = PydanticField(min_length=4, max_length=128)

    # 通用/幂等字段
    submissionId: Optional[str] = PydanticField(default=None, max_length=64)
    age: Optional[AgeGroup] = None

    # type == "test" 专用字段
    researchConsent: Optional[bool] = None
    version: Optional[str] = PydanticField(default=None, max_length=32)
    range: Optional[ChildRange] = None
    role: Optional[str] = PydanticField(default=None, max_length=24)
    answers: Optional[List[int]] = None

    # type == "game" 专用字段
    game: Optional[GameCode] = None
    completed: Optional[bool] = True
    metricsVersion: Optional[int] = 1
    metrics: Optional[Dict[str, Any]] = None

    # type == "feedback" 专用字段
    topic: Optional[str] = PydanticField(default="other", max_length=24)
    message: Optional[str] = PydanticField(default="", max_length=4000)

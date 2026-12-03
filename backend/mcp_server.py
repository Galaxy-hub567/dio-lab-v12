"""
D.I.O Lab v1.2 数据管理 MCP Server（落地 Stanford CS146S Week 2 Agent 工程规范）
支持团队或开发者在 AI 客户端中通过自然语言安全查看匿名统计、阅读站内反馈、预演清理超期记录。
"""
from typing import Any, Dict, Literal
from fastmcp import FastMCP
from sqlmodel import Session, func, select

import app.database as db
from app.models import AnonymousSubject, FeedbackMessage, GameRecord, TestSubmission
from app.services import ensure_default_admin, purge_expired_records

mcp = FastMCP(
    name="DioLabV12AdminMCP",
    instructions=(
        "用于查询和管理 D.I.O Lab v1.2 匿名研究数据库。"
        "执行任何清理操作前，请先使用 dry_run=True 调用 cleanup_expired_records 预览受影响行数。"
    ),
)


def _ready() -> None:
    db.init_db()
    with Session(db.engine) as s:
        ensure_default_admin(s)


@mcp.tool(annotations={"readOnlyHint": True})
def get_collection_overview(app_version: str = "v1.2") -> Dict[str, Any]:
    """查询指定版本（默认 v1.2）的匿名用户数、有效研究答卷数、未上传状态数、小游戏局数与站内反馈数。"""
    _ready()
    with Session(db.engine) as s:
        subjects = s.exec(
            select(func.count()).select_from(AnonymousSubject).where(AnonymousSubject.app_version == app_version)
        ).one()
        uploaded_tests = s.exec(
            select(func.count())
            .select_from(TestSubmission)
            .where(TestSubmission.app_version == app_version, TestSubmission.research_consent == True)  # noqa: E712
        ).one()
        status_only_tests = s.exec(
            select(func.count())
            .select_from(TestSubmission)
            .where(TestSubmission.app_version == app_version, TestSubmission.research_consent == False)  # noqa: E712
        ).one()
        games = s.exec(
            select(func.count()).select_from(GameRecord).where(GameRecord.app_version == app_version)
        ).one()
        feedbacks = s.exec(
            select(func.count()).select_from(FeedbackMessage).where(FeedbackMessage.app_version == app_version)
        ).one()
        return {
            "app_version": app_version,
            "anonymous_subjects": subjects,
            "uploaded_research_tests": uploaded_tests,
            "status_only_tests": status_only_tests,
            "completed_games": games,
            "feedback_messages": feedbacks,
        }


@mcp.tool(annotations={"readOnlyHint": True})
def list_feedback_inbox(
    topic: Literal["all", "resource", "correction", "privacy", "other"] = "all",
    limit: int = 20,
) -> Dict[str, Any]:
    """按主题分类查询站内用户提交的匿名反馈留言（截断至前 300 字以节省上下文）。"""
    _ready()
    capped = max(1, min(limit, 50))
    with Session(db.engine) as s:
        stmt = select(FeedbackMessage)
        if topic != "all":
            stmt = stmt.where(FeedbackMessage.topic == topic)
        rows = s.exec(stmt.order_by(FeedbackMessage.created_at.desc()).limit(capped)).all()
        return {
            "count": len(rows),
            "items": [
                {
                    "id": r.id,
                    "topic": r.topic,
                    "subject_prefix": r.subject_hash[:12],
                    "created_at": r.created_at.isoformat(),
                    "message": r.message[:300],
                }
                for r in rows
            ],
        }


@mcp.tool
def cleanup_expired_records(retention_days: int = 180, dry_run: bool = True) -> Dict[str, Any]:
    """
    清理超过保留期（默认 180 天）的历史记录与过期管理员会话。
    默认 dry_run=True 只返回预览统计而不删库；确认后再传 dry_run=False 执行物理删除。
    """
    _ready()
    with Session(db.engine) as s:
        result = purge_expired_records(s, retention_days=retention_days, dry_run=dry_run)
        return {"ok": True, "dry_run": dry_run, **result}


if __name__ == "__main__":
    mcp.run()

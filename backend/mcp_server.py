"""
D.I.O Lab v1.2 数据管理 MCP Server（落地 Stanford CS146S Week 2 Agent 工程规范）
提供 5 个强类型、裁剪输出、自带 dry_run 安全刹车的 MCP 工具：
1. get_collection_overview   —— 多维科研统计与科普资产概览
2. list_feedback_inbox       —— 按分类/工单状态查看站内反馈
3. list_audit_trail          —— 查看管理员高敏操作审计日志
4. search_dio_knowledge_base —— 全文检索 39 篇中文 ADHD 长文与 20 项精选资源
5. cleanup_expired_records   —— 180 天留存清理（默认 dry_run=True 安全预演）
"""
from typing import Any, Dict, Literal
from fastmcp import FastMCP
from sqlmodel import Session, func, select

import app.database as db
from app.catalog import get_catalog_summary, search_catalog
from app.models import AnonymousSubject, AuditLog, FeedbackMessage, GameRecord, InteractionEvent, TestSubmission
from app.services import ensure_default_admin, purge_expired_records

mcp = FastMCP(
    name="DioLabV12AdminMCP",
    instructions=(
        "用于查询与治理 D.I.O Lab v1.2 匿名研究数据库。"
        "执行任何清理操作前，必须先使用 dry_run=True 调用 cleanup_expired_records 预览受影响行数。"
    ),
)


def _ready() -> None:
    db.init_db()
    with Session(db.engine) as s:
        ensure_default_admin(s)


@mcp.tool(annotations={"readOnlyHint": True})
def get_collection_overview(app_version: str = "v1.2") -> Dict[str, Any]:
    """查询指定版本（默认 v1.2）的匿名主体数、有效研究答卷数、未上传状态数、小游戏局数及待处理反馈数。"""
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
        pending_fb = s.exec(
            select(func.count())
            .select_from(FeedbackMessage)
            .where(FeedbackMessage.app_version == app_version, FeedbackMessage.status == "pending")
        ).one()
        events = s.exec(
            select(func.count()).select_from(InteractionEvent).where(InteractionEvent.app_version == app_version)
        ).one()
        catalog_counts = get_catalog_summary(s)["counts"]
        return {
            "app_version": app_version,
            "anonymous_subjects": subjects,
            "uploaded_research_tests": uploaded_tests,
            "status_only_tests": status_only_tests,
            "completed_games": games,
            "feedback_messages": feedbacks,
            "pending_feedbacks": pending_fb,
            "interaction_events": events,
            "knowledge_base": {
                "articles": catalog_counts["articles"],
                "total_article_chars": catalog_counts["totalArticleChars"],
                "resources": catalog_counts["resources"],
                "soundscapes": catalog_counts["soundscapes"],
            },
        }


@mcp.tool(annotations={"readOnlyHint": True})
def list_feedback_inbox(
    topic: Literal["all", "resource", "correction", "privacy", "other"] = "all",
    status: Literal["all", "pending", "reviewed", "resolved"] = "all",
    limit: int = 20,
) -> Dict[str, Any]:
    """按主题与处理状态查询站内用户提交的匿名反馈留言（截断至前 300 字以节省上下文）。"""
    _ready()
    capped = max(1, min(limit, 50))
    with Session(db.engine) as s:
        stmt = select(FeedbackMessage)
        if topic != "all":
            stmt = stmt.where(FeedbackMessage.topic == topic)
        if status != "all":
            stmt = stmt.where(FeedbackMessage.status == status)
        rows = s.exec(stmt.order_by(FeedbackMessage.created_at.desc()).limit(capped)).all()
        return {
            "count": len(rows),
            "items": [
                {
                    "id": r.id,
                    "topic": r.topic,
                    "status": r.status,
                    "admin_note": r.admin_note or "",
                    "subject_prefix": r.subject_hash[:12],
                    "created_at": r.created_at.isoformat(),
                    "message": r.message[:300],
                }
                for r in rows
            ],
        }


@mcp.tool(annotations={"readOnlyHint": True})
def list_audit_trail(limit: int = 20) -> Dict[str, Any]:
    """查看最近的管理员高敏操作不可变审计日志（登录、导出、删除、工单变更与改密）。"""
    _ready()
    capped = max(1, min(limit, 50))
    with Session(db.engine) as s:
        rows = s.exec(select(AuditLog).order_by(AuditLog.created_at.desc()).limit(capped)).all()
        return {
            "count": len(rows),
            "items": [
                {
                    "id": r.id,
                    "admin": r.admin_username,
                    "action": r.action,
                    "target": r.target_summary,
                    "created_at": r.created_at.isoformat(),
                }
                for r in rows
            ],
        }


@mcp.tool(annotations={"readOnlyHint": True})
def search_dio_knowledge_base(
    query: str = "",
    age: Literal["all", "young", "youth", "adult", "senior"] = "all",
    scene: Literal["all", "intro", "eval", "daily", "support"] = "all",
    limit: int = 8,
) -> Dict[str, Any]:
    """全文检索 D.I.O Lab 数据库中已发布的中文 ADHD 科普长文与精选站外资源（自动裁剪输出片段）。"""
    _ready()
    capped = max(1, min(limit, 20))
    with Session(db.engine) as s:
        return search_catalog(session=s, q=query, age=age, scene=scene, item_type="all", limit=capped)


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

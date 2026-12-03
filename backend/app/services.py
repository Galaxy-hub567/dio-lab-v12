"""
核心业务逻辑层：
1. 五款专注小游戏的分年龄难度快照与成绩指标计算（严格对齐 collect.js 的展示结构）
2. 默认管理员账号初始化
3. 180 天超期记录自动物理清理（兑现隐私策略承诺）
4. 数据库行对象 -> 前端 JSON 格式序列化
"""
import json
import os
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, Tuple
from sqlmodel import Session, delete, select

from .models import (
    AdminSession,
    AdminUser,
    AnonymousSubject,
    FeedbackMessage,
    GameRecord,
    TestSubmission,
    utc_now,
)
from .security import hash_anonymous_id, hash_password

# 与前端 game/focus-source/vendor.js 完全一致的四档年龄难度配置
GAME_AGE_CONFIG: Dict[str, Dict[str, Any]] = {
    "young": {
        "schulte": 3,
        "gonogoMs": 1300,
        "gonogoTrials": 16,
        "pairs": 6,
        "previewMs": 2500,
        "stroopColors": 3,
        "stroopSec": 40,
        "breathPhases": [3, 1, 3, 0],
        "breathRounds": 3,
    },
    "youth": {
        "schulte": 5,
        "gonogoMs": 850,
        "gonogoTrials": 24,
        "pairs": 8,
        "previewMs": 0,
        "stroopColors": 4,
        "stroopSec": 45,
        "breathPhases": [4, 4, 4, 4],
        "breathRounds": 5,
    },
    "adult": {
        "schulte": 5,
        "gonogoMs": 800,
        "gonogoTrials": 24,
        "pairs": 10,
        "previewMs": 0,
        "stroopColors": 4,
        "stroopSec": 45,
        "breathPhases": [4, 4, 4, 4],
        "breathRounds": 5,
    },
    "senior": {
        "schulte": 4,
        "gonogoMs": 1500,
        "gonogoTrials": 16,
        "pairs": 6,
        "previewMs": 2500,
        "stroopColors": 4,
        "stroopSec": 60,
        "breathPhases": [4, 2, 6, 0],
        "breathRounds": 5,
    },
}


def build_game_difficulty_and_metrics(
    age_group: str,
    game_code: str,
    raw_metrics: Dict[str, Any],
) -> Tuple[Dict[str, Any], Dict[str, Any]]:
    """
    根据年龄段补全权威难度配置，并计算 collect.html 所需的正确率、平均反应时间、练习秒数。
    """
    cfg = GAME_AGE_CONFIG.get(age_group, GAME_AGE_CONFIG["adult"])

    if game_code == "schulte":
        difficulty = {"gridSize": cfg["schulte"]}
        elapsed = max(0, int(raw_metrics.get("elapsedMs", 0)))
        errors = max(0, int(raw_metrics.get("errors", 0)))
        metrics = {"elapsedMs": elapsed, "errors": errors}
        return difficulty, metrics

    if game_code == "gonogo":
        trials = cfg["gonogoTrials"]
        difficulty = {"trials": trials, "stimulusMs": cfg["gonogoMs"]}
        hits = max(0, int(raw_metrics.get("hits", 0)))
        misses = max(0, int(raw_metrics.get("misses", 0)))
        false_alarms = max(0, int(raw_metrics.get("falseAlarms", 0)))
        correct_rejections = max(0, int(raw_metrics.get("correctRejections", 0)))
        rts_raw = raw_metrics.get("reactionTimesMs") or []
        rts = [max(0, int(x)) for x in rts_raw if isinstance(x, (int, float))][:trials]

        denom = hits + misses + false_alarms + correct_rejections
        total_trials = denom if denom > 0 else trials
        accuracy = round(((hits + correct_rejections) / total_trials) * 100)
        avg_rt = round(sum(rts) / len(rts)) if rts else None

        metrics = {
            "hits": hits,
            "misses": misses,
            "falseAlarms": false_alarms,
            "correctRejections": correct_rejections,
            "reactionTimesMs": rts,
            "accuracy": accuracy,
            "averageReactionMs": avg_rt,
        }
        return difficulty, metrics

    if game_code == "memory":
        difficulty = {"pairs": cfg["pairs"], "previewMs": cfg["previewMs"]}
        elapsed = max(0, int(raw_metrics.get("elapsedMs", 0)))
        moves = max(0, int(raw_metrics.get("moves", 0)))
        metrics = {"elapsedMs": elapsed, "moves": moves}
        return difficulty, metrics

    if game_code == "stroop":
        difficulty = {"colors": cfg["stroopColors"], "limitSeconds": cfg["stroopSec"]}
        correct = max(0, int(raw_metrics.get("correct", 0)))
        incorrect = max(0, int(raw_metrics.get("incorrect", 0)))
        total_ans = correct + incorrect
        if total_ans <= 0:
            raise ValueError("颜色干扰游戏未产生有效作答")
        accuracy = round((correct / total_ans) * 100)
        metrics = {"correct": correct, "incorrect": incorrect, "accuracy": accuracy}
        return difficulty, metrics

    if game_code == "breath":
        phases = cfg["breathPhases"]
        difficulty = {"phases": phases, "rounds": cfg["breathRounds"]}
        rounds = max(1, int(raw_metrics.get("rounds", cfg["breathRounds"])))
        seconds_per_round = sum(x for x in phases if x > 0)
        metrics = {"rounds": rounds, "practiceSeconds": rounds * seconds_per_round}
        return difficulty, metrics

    raise ValueError(f"不支持的小游戏类型：{game_code}")


def upsert_subject(session: Session, subject_hash: str, app_version: str) -> AnonymousSubject:
    """确保匿名浏览器主体在父表中存在，并刷新最后活跃时间"""
    subj = session.get(AnonymousSubject, subject_hash)
    now = utc_now()
    if subj:
        subj.last_seen_at = now
        subj.app_version = app_version
        session.add(subj)
    else:
        subj = AnonymousSubject(
            subject_hash=subject_hash,
            app_version=app_version,
            first_seen_at=now,
            last_seen_at=now,
        )
        session.add(subj)
        session.flush()
    return subj


def ensure_default_admin(session: Session) -> None:
    """首次启动时，若管理员表为空，则自动写入环境变量配置的初始管理员账号"""
    existing = session.exec(select(AdminUser).limit(1)).first()
    if existing:
        return
    username = os.getenv("DIO_ADMIN_USER", "admin").strip()
    password = os.getenv("DIO_ADMIN_PASS", "dio2026admin")
    salt, pw_hash = hash_password(password)
    session.add(AdminUser(username=username, password_salt=salt, password_hash=pw_hash))
    session.commit()


def ensure_demo_seed_if_enabled(session: Session) -> None:
    """
    当环境变量 DIO_SEED_DEMO=true 且数据库为空时，自动写入几条覆盖四年龄段与五款游戏的初始演示数据，
    方便云端首次部署后老师点开 collect.html 即可直观看到完整分类目录。
    """
    if os.getenv("DIO_SEED_DEMO", "false").lower() not in ("1", "true", "yes"):
        return
    has_any = session.exec(select(AnonymousSubject).limit(1)).first()
    if has_any:
        return

    s1 = hash_anonymous_id("cloud-demo-adult-001")
    s2 = hash_anonymous_id("cloud-demo-young-002")
    s3 = hash_anonymous_id("cloud-demo-senior-003")
    for sh in (s1, s2, s3):
        upsert_subject(session, sh, "v1.2")

    session.add_all(
        [
            TestSubmission(
                submission_id="cloud-seed-test-adult",
                subject_hash=s1,
                app_version="v1.2",
                research_consent=True,
                upload_status="uploaded",
                purpose="research",
                age_group="adult",
                respondent_role="self",
                questionnaire_version="20261129-1",
                answers_json=json.dumps([3, 2, 3, 2, 1, 3, 2, 2, 3, 1, 2, 2]),
                question_count=12,
            ),
            TestSubmission(
                submission_id="cloud-seed-test-young",
                subject_hash=s2,
                app_version="v1.2",
                research_consent=True,
                upload_status="uploaded",
                purpose="research",
                age_group="young",
                child_range="school",
                respondent_role="parent",
                questionnaire_version="20261129-1",
                answers_json=json.dumps([2, 3, 2, 1, 2, 3, 2, 1, 2, 2, 1, 2]),
                question_count=12,
            ),
            TestSubmission(
                submission_id="cloud-seed-test-senior",
                subject_hash=s3,
                app_version="v1.2",
                research_consent=True,
                upload_status="uploaded",
                purpose="research",
                age_group="senior",
                respondent_role="observer",
                questionnaire_version="20261129-1",
                answers_json=json.dumps([2, 2, 1, 2, 3, 1, 2, 2, 1, 2, 1, 1]),
                question_count=12,
            ),
        ]
    )

    for sub_id, sh, age, game, raw_m in [
        ("cloud-seed-game-gonogo", s1, "adult", "gonogo", {"hits": 17, "misses": 1, "falseAlarms": 1, "correctRejections": 5, "reactionTimesMs": [368, 402, 385, 419, 390]}),
        ("cloud-seed-game-schulte", s2, "young", "schulte", {"elapsedMs": 14260, "errors": 1}),
        ("cloud-seed-game-breath", s3, "senior", "breath", {"rounds": 5}),
    ]:
        diff, enriched = build_game_difficulty_and_metrics(age, game, raw_m)
        session.add(
            GameRecord(
                submission_id=sub_id,
                subject_hash=sh,
                app_version="v1.2",
                age_group=age,
                game_code=game,
                completed=True,
                difficulty_json=json.dumps(diff, ensure_ascii=False),
                metrics_json=json.dumps(enriched, ensure_ascii=False),
            )
        )

    session.add(
        FeedbackMessage(
            subject_hash=s1,
            app_version="v1.2",
            topic="resource",
            message="云端 PostgreSQL 与 FastAPI 全栈部署演示记录：各项功能运行正常。",
        )
    )
    session.commit()


def purge_expired_records(session: Session, retention_days: int | None = None, dry_run: bool = False) -> Dict[str, int]:
    """
    执行 collect.html 与隐私政策规定的「180 天保留期」：自动清理超期数据及过期登录会话。
    支持 dry_run=True 仅统计不删除（供 MCP 工具安全预演使用）。
    """
    days = retention_days if retention_days is not None else int(os.getenv("DIO_RETENTION_DAYS", "180"))
    cutoff = utc_now() - timedelta(days=days)
    now = utc_now()

    expired_tests = session.exec(select(TestSubmission).where(TestSubmission.created_at < cutoff)).all()
    expired_games = session.exec(select(GameRecord).where(GameRecord.created_at < cutoff)).all()
    expired_feedbacks = session.exec(select(FeedbackMessage).where(FeedbackMessage.created_at < cutoff)).all()
    expired_sessions = session.exec(select(AdminSession).where(AdminSession.expires_at < now)).all()

    summary = {
        "retention_days": days,
        "expired_tests": len(expired_tests),
        "expired_games": len(expired_games),
        "expired_feedbacks": len(expired_feedbacks),
        "expired_admin_sessions": len(expired_sessions),
    }
    if dry_run:
        return summary

    if expired_tests:
        session.exec(delete(TestSubmission).where(TestSubmission.created_at < cutoff))
    if expired_games:
        session.exec(delete(GameRecord).where(GameRecord.created_at < cutoff))
    if expired_feedbacks:
        session.exec(delete(FeedbackMessage).where(FeedbackMessage.created_at < cutoff))
    if expired_sessions:
        session.exec(delete(AdminSession).where(AdminSession.expires_at < now))

    if any(v > 0 for k, v in summary.items() if k != "retention_days"):
        session.commit()
    return summary


def _iso_utc(dt: datetime) -> str:
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc).isoformat().replace("+00:00", "Z")


def serialize_test_record(row: TestSubmission) -> Dict[str, Any]:
    """将 test_submissions 表记录转换为 quiz.js 与 collect.js 所需的统一结构"""
    if not row.research_consent or row.upload_status == "not_uploaded":
        payload: Dict[str, Any] = {"uploadStatus": "not_uploaded"}
    else:
        answers = json.loads(row.answers_json or "[]")
        payload = {
            "version": row.questionnaire_version or "20261129-1",
            "range": row.child_range,
            "role": row.respondent_role or "self",
            "answers": answers,
            "purpose": row.purpose or "research",
        }
    return {
        "id": row.id,
        "subject": row.subject_hash,
        "type": "test",
        "age": row.age_group,
        "createdAt": _iso_utc(row.created_at),
        "payload": payload,
    }


def serialize_game_record(row: GameRecord) -> Dict[str, Any]:
    """将 game_records 表记录转换为 collect.js 所需的统一结构"""
    return {
        "id": row.id,
        "subject": row.subject_hash,
        "type": "game",
        "age": row.age_group,
        "createdAt": _iso_utc(row.created_at),
        "payload": {
            "game": row.game_code,
            "completed": row.completed,
            "difficulty": json.loads(row.difficulty_json or "{}"),
            "metrics": json.loads(row.metrics_json or "{}"),
        },
    }


def serialize_feedback_record(row: FeedbackMessage) -> Dict[str, Any]:
    """将 feedback_messages 表记录转换为 collect.js 所需的统一结构"""
    return {
        "id": row.id,
        "subject": row.subject_hash,
        "type": "feedback",
        "age": None,
        "createdAt": _iso_utc(row.created_at),
        "payload": {
            "topic": row.topic,
            "message": row.message,
        },
    }

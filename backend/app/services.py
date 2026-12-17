"""
核心业务逻辑层：
1. 五款专注小游戏的分年龄难度快照与成绩指标计算（严格对齐 collect.js 的展示结构）
2. 默认管理员账号初始化与云端首次启动演示数据写入
3. 180 天超期记录自动物理清理（兑现隐私策略承诺）
4. 高敏操作审计日志写入（audit_logs）
5. 科研级多维聚合分析（KPI、14 天趋势、四年龄分布、五款游戏均分、7 表结构探针）
6. UTF-8 BOM CSV（Excel 零乱码）与结构化 JSON 匿名科研数据集导出
"""
import csv
import io
import json
import os
from collections import defaultdict
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional, Tuple
from sqlalchemy import inspect as sa_inspect
from sqlmodel import Session, delete, func, select

from .catalog import get_catalog_summary
from .database import get_db_dialect_name, measure_db_latency_ms
from .middleware_security import security_tracker
from .models import (
    AdminSession,
    AdminUser,
    AnonymousSubject,
    AuditLog,
    CatalogItem,
    FeedbackMessage,
    GameDefinition,
    GameRecord,
    InteractionEvent,
    TestSubmission,
    utc_now,
)
from .psychometrics import evaluate_game_record, evaluate_test_record
from .security import hash_anonymous_id, hash_password, sanitize_csv_cell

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

TABLE_META = [
    ("anonymous_subjects", "匿名浏览器主体表", "PK: subject_hash (HMAC-SHA256)", AnonymousSubject),
    ("test_submissions", "分年龄自测答卷表", "UK: submission_id · FK: subject_hash", TestSubmission),
    ("game_records", "五款专注小游戏成绩表", "UK: submission_id · FK: subject_hash", GameRecord),
    ("feedback_messages", "站内反馈与工单表", "FK: subject_hash · 状态机 pending/reviewed/resolved", FeedbackMessage),
    ("interaction_events", "匿名工具包与交互遥测表", "FK: subject_hash · 计时器/噪音/资源/阅读 180 天清理", InteractionEvent),
    ("catalog_items", "动态资源中心与博客内容表", "UK: key · 复合索引 (status, type, sort_order) · 独立于科研清理", CatalogItem),
    ("game_definitions", "认知训练游戏定义与动态导入表", "UK: code · 支持 Cogmed/Lumosity 与自定义 JSON 游戏导入", GameDefinition),
    ("admin_users", "管理员账号表", "UK: username · PBKDF2-HMAC-SHA256 200k 轮", AdminUser),
    ("admin_sessions", "管理员安全会话表", "PK: token_hash (SHA-256) · 12h 自动过期", AdminSession),
    ("audit_logs", "高敏操作审计日志表", "不可变审计轨迹（登录/内容发布编辑/导出/删除/清理/改密）", AuditLog),
]


def build_game_difficulty_and_metrics(
    age_group: str,
    game_code: str,
    raw_metrics: Dict[str, Any],
) -> Tuple[Dict[str, Any], Dict[str, Any]]:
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


def record_audit_log(
    session: Session,
    admin_username: str,
    action: str,
    target_summary: str,
    ip_hint: Optional[str] = None,
    commit: bool = True,
) -> AuditLog:
    entry = AuditLog(
        admin_username=admin_username,
        action=action,
        target_summary=target_summary[:400],
        ip_hint=(ip_hint or "")[:64] or None,
    )
    session.add(entry)
    if commit:
        session.commit()
        session.refresh(entry)
    else:
        session.flush()
    return entry


def ensure_default_admin(session: Session) -> None:
    existing = session.exec(select(AdminUser).limit(1)).first()
    if existing:
        return
    username = os.getenv("DIO_ADMIN_USER", "admin").strip()
    password = os.getenv("DIO_ADMIN_PASS", "dio2026admin")
    salt, pw_hash = hash_password(password)
    session.add(AdminUser(username=username, password_salt=salt, password_hash=pw_hash))
    session.commit()


def ensure_demo_seed_if_enabled(session: Session) -> None:
    if os.getenv("DIO_SEED_DEMO", "false").lower() not in ("1", "true", "yes"):
        return
    has_any = session.exec(select(AnonymousSubject).limit(1)).first()
    if has_any:
        return

    now = utc_now()
    s1 = hash_anonymous_id("cloud-demo-adult-001")
    s2 = hash_anonymous_id("cloud-demo-young-002")
    s3 = hash_anonymous_id("cloud-demo-senior-003")
    s4 = hash_anonymous_id("cloud-demo-youth-004")
    for sh in (s1, s2, s3, s4):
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
                created_at=now - timedelta(days=3),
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
                created_at=now - timedelta(days=2),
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
                created_at=now - timedelta(days=1),
            ),
            TestSubmission(
                submission_id="cloud-seed-test-youth-status",
                subject_hash=s4,
                app_version="v1.2",
                research_consent=False,
                upload_status="not_uploaded",
                purpose="status_only",
                created_at=now - timedelta(hours=6),
            ),
        ]
    )

    game_samples = [
        ("cloud-seed-game-gonogo", s1, "adult", "gonogo", {"hits": 17, "misses": 1, "falseAlarms": 1, "correctRejections": 5, "reactionTimesMs": [368, 402, 385, 419, 390]}, now - timedelta(days=3)),
        ("cloud-seed-game-stroop", s1, "adult", "stroop", {"correct": 26, "incorrect": 2}, now - timedelta(days=2)),
        ("cloud-seed-game-schulte", s2, "young", "schulte", {"elapsedMs": 14260, "errors": 1}, now - timedelta(days=2)),
        ("cloud-seed-game-memory", s4, "youth", "memory", {"elapsedMs": 32400, "moves": 13}, now - timedelta(days=1)),
        ("cloud-seed-game-breath", s3, "senior", "breath", {"rounds": 5}, now - timedelta(hours=8)),
    ]
    for sub_id, sh, age, game, raw_m, ts in game_samples:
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
                created_at=ts,
            )
        )

    session.add_all(
        [
            FeedbackMessage(
                subject_hash=s1,
                app_version="v1.2",
                topic="resource",
                message="云端 PostgreSQL 与 FastAPI 全栈部署演示记录：各项功能运行正常，建议补充三甲专病门诊预约指南。",
                status="resolved",
                admin_note="已归档确认，将在下个内容批次同步至成人专区。",
                created_at=now - timedelta(days=1),
            ),
            FeedbackMessage(
                subject_hash=s2,
                app_version="v1.2",
                topic="correction",
                message="幼儿 6–12 岁舒尔特方格大字模式非常清晰，家长陪练很顺手。",
                status="pending",
                created_at=now - timedelta(hours=3),
            ),
        ]
    )
    session.add_all(
        [
            InteractionEvent(
                subject_hash=s1,
                app_version="v1.2",
                event_name="tool_complete",
                page_code="visual-timer",
                age_group="adult",
                scene="daily",
                target_id="25m",
                duration_sec=1500,
                meta_json=json.dumps({"ambientTrack": "Calm-Waters-Brown", "restCycle": True}, ensure_ascii=False),
                created_at=now - timedelta(days=1),
            ),
            InteractionEvent(
                subject_hash=s1,
                app_version="v1.2",
                event_name="tool_preset",
                page_code="brown-noise",
                age_group="adult",
                scene="daily",
                target_id="Dreamscape-Drone-Brown",
                duration_sec=600,
                meta_json=json.dumps({"label": "梦境低鸣 Brown"}, ensure_ascii=False),
                created_at=now - timedelta(hours=18),
            ),
            InteractionEvent(
                subject_hash=s2,
                app_version="v1.2",
                event_name="blog_read",
                page_code="blog-article",
                age_group="young",
                scene="eval",
                target_id="adhd-assessment-for-children-a-parents-guide-to-tools-forms-and-next-steps",
                duration_sec=420,
                meta_json="{}",
                created_at=now - timedelta(hours=10),
            ),
            InteractionEvent(
                subject_hash=s4,
                app_version="v1.2",
                event_name="resource_out",
                page_code="resources",
                age_group="youth",
                scene="support",
                target_id="forest",
                meta_json="{}",
                created_at=now - timedelta(hours=5),
            ),
        ]
    )
    session.commit()


def purge_expired_records(session: Session, retention_days: int | None = None, dry_run: bool = False) -> Dict[str, int]:
    days = retention_days if retention_days is not None else int(os.getenv("DIO_RETENTION_DAYS", "180"))
    cutoff = utc_now() - timedelta(days=days)
    now = utc_now()

    expired_tests = session.exec(select(TestSubmission).where(TestSubmission.created_at < cutoff)).all()
    expired_games = session.exec(select(GameRecord).where(GameRecord.created_at < cutoff)).all()
    expired_feedbacks = session.exec(select(FeedbackMessage).where(FeedbackMessage.created_at < cutoff)).all()
    expired_events = session.exec(select(InteractionEvent).where(InteractionEvent.created_at < cutoff)).all()
    expired_sessions = session.exec(select(AdminSession).where(AdminSession.expires_at < now)).all()

    summary = {
        "retention_days": days,
        "expired_tests": len(expired_tests),
        "expired_games": len(expired_games),
        "expired_feedbacks": len(expired_feedbacks),
        "expired_events": len(expired_events),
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
    if expired_events:
        session.exec(delete(InteractionEvent).where(InteractionEvent.created_at < cutoff))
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
    ev = evaluate_test_record(row)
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
        "appVersion": row.app_version,
        "type": "test",
        "age": row.age_group,
        "createdAt": _iso_utc(row.created_at),
        "validity": {
            "tier": ev["tier"],
            "tierCode": ev["tierCode"],
            "tierLabel": ev["tierLabel"],
            "flags": ev["flags"],
            "coreMean": ev["coreMean"],
            "coreSumProrated": ev["coreSumProrated"],
            "nUnknown12": ev["nUnknown12"],
        },
        "payload": payload,
    }


def serialize_game_record(row: GameRecord) -> Dict[str, Any]:
    ev = evaluate_game_record(row)
    return {
        "id": row.id,
        "subject": row.subject_hash,
        "appVersion": row.app_version,
        "type": "game",
        "age": row.age_group,
        "createdAt": _iso_utc(row.created_at),
        "validity": {
            "tier": ev["tier"],
            "tierCode": ev["tierCode"],
            "tierLabel": ev["tierLabel"],
            "flags": ev["flags"],
            "rtMeanMs": ev["rtMeanMs"],
            "sdtDPrime": ev["sdtDPrime"],
            "sdtCriterionC": ev["sdtCriterionC"],
        },
        "payload": {
            "game": row.game_code,
            "completed": row.completed,
            "difficulty": json.loads(row.difficulty_json or "{}"),
            "metrics": json.loads(row.metrics_json or "{}"),
        },
    }


def serialize_feedback_record(row: FeedbackMessage) -> Dict[str, Any]:
    return {
        "id": row.id,
        "subject": row.subject_hash,
        "appVersion": row.app_version,
        "type": "feedback",
        "age": None,
        "createdAt": _iso_utc(row.created_at),
        "payload": {
            "topic": row.topic,
            "message": row.message,
            "status": row.status or "pending",
            "adminNote": row.admin_note or "",
        },
    }


def serialize_telemetry_event(row: InteractionEvent) -> Dict[str, Any]:
    return {
        "id": row.id,
        "subject": row.subject_hash,
        "type": "telemetry",
        "age": row.age_group,
        "createdAt": _iso_utc(row.created_at),
        "payload": {
            "eventName": row.event_name,
            "pageCode": row.page_code,
            "scene": row.scene,
            "targetId": row.target_id,
            "durationSec": row.duration_sec,
            "meta": json.loads(row.meta_json or "{}"),
        },
    }


def _version_filter(stmt, model_cls, app_version: str):
    if app_version and app_version.lower() != "all":
        return stmt.where(model_cls.app_version == app_version)
    return stmt


def get_version_breakdown(session: Session) -> Dict[str, Dict[str, int]]:
    """Aggregate record counts grouped by app_version (v1.2 / v1.1 / etc.)."""
    out: Dict[str, Dict[str, int]] = {}

    def _bump(ver: str, key: str, cnt: int) -> None:
        v = (ver or "v1.2").strip() or "v1.2"
        if v not in out:
            out[v] = {"tests": 0, "games": 0, "feedbacks": 0, "events": 0, "total": 0}
        out[v][key] += cnt
        out[v]["total"] += cnt

    for model_cls, key in (
        (TestSubmission, "tests"),
        (GameRecord, "games"),
        (FeedbackMessage, "feedbacks"),
        (InteractionEvent, "events"),
    ):
        rows = session.exec(select(model_cls.app_version, func.count()).group_by(model_cls.app_version)).all()
        for ver, cnt in rows:
            _bump(str(ver), key, int(cnt))
    return out


def build_analytics_dashboard(session: Session, app_version: str = "v1.2") -> Dict[str, Any]:
    latency_ms = measure_db_latency_ms(session)
    retention_days = int(os.getenv("DIO_RETENTION_DAYS", "180"))

    tests = session.exec(_version_filter(select(TestSubmission), TestSubmission, app_version)).all()
    games = session.exec(_version_filter(select(GameRecord), GameRecord, app_version)).all()
    feedbacks = session.exec(_version_filter(select(FeedbackMessage), FeedbackMessage, app_version)).all()
    events = session.exec(_version_filter(select(InteractionEvent), InteractionEvent, app_version)).all()
    active_sessions = session.exec(
        select(func.count()).select_from(AdminSession).where(AdminSession.expires_at > utc_now())
    ).one()

    unique_subjects = (
        {r.subject_hash for r in tests}
        | {r.subject_hash for r in games}
        | {r.subject_hash for r in feedbacks}
        | {r.subject_hash for r in events}
    )
    uploaded_tests = [t for t in tests if t.research_consent and t.upload_status != "not_uploaded"]
    consent_rate = round((len(uploaded_tests) / len(tests)) * 100, 1) if tests else 0.0
    pending_fb = sum(1 for f in feedbacks if (f.status or "pending") == "pending")

    today_utc = utc_now().date()
    day_buckets: Dict[str, Dict[str, int]] = {}
    day_keys: List[str] = []
    for offset in range(13, -1, -1):
        d_str = (today_utc - timedelta(days=offset)).isoformat()
        day_keys.append(d_str)
        day_buckets[d_str] = {"tests": 0, "games": 0, "feedbacks": 0}

    def _day_key(dt: datetime) -> str:
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt.astimezone(timezone.utc).date().isoformat()

    for t in tests:
        dk = _day_key(t.created_at)
        if dk in day_buckets:
            day_buckets[dk]["tests"] += 1
    for g in games:
        dk = _day_key(g.created_at)
        if dk in day_buckets:
            day_buckets[dk]["games"] += 1
    for f in feedbacks:
        dk = _day_key(f.created_at)
        if dk in day_buckets:
            day_buckets[dk]["feedbacks"] += 1

    daily_trend = [
        {
            "date": dk,
            "label": dk[5:],
            **day_buckets[dk],
            "total": day_buckets[dk]["tests"] + day_buckets[dk]["games"] + day_buckets[dk]["feedbacks"],
        }
        for dk in day_keys
    ]

    age_dist = {"preschool": 0, "school": 0, "youth": 0, "adult": 0, "senior": 0, "unshared": 0}
    for t in tests:
        if not t.research_consent or t.upload_status == "not_uploaded":
            age_dist["unshared"] += 1
        elif t.age_group == "young":
            age_dist["school" if t.child_range == "school" else "preschool"] += 1
        elif t.age_group in age_dist:
            age_dist[t.age_group] += 1
    for g in games:
        if g.age_group == "young":
            age_dist["school"] += 1
        elif g.age_group in age_dist:
            age_dist[g.age_group] += 1

    game_groups: Dict[str, List[Dict[str, Any]]] = defaultdict(list)
    for g in games:
        game_groups[g.game_code].append(json.loads(g.metrics_json or "{}"))

    game_perf = []
    game_labels = {
        "schulte": ("舒尔特方格", "视觉搜索"),
        "gonogo": ("红绿灯反应", "冲动抑制"),
        "memory": ("记忆翻牌", "工作记忆"),
        "stroop": ("颜色干扰", "抗干扰力"),
        "breath": ("呼吸气泡", "情绪节律"),
    }
    domain_cn = {
        "working_memory": "工作记忆",
        "attention": "选择性注意",
        "flexibility": "认知灵活",
        "processing_speed": "加工速度",
        "inhibition": "冲动抑制",
        "emotion": "情绪节律",
    }
    db_game_defs = {
        gd.code: gd
        for gd in session.exec(select(GameDefinition).order_by(GameDefinition.sort_order.asc())).all()
    }
    ordered_codes = list(game_labels.keys())
    for c in db_game_defs:
        if c not in ordered_codes and (c in game_groups or db_game_defs[c].inspiration in ("cogmed", "lumosity", "custom")):
            ordered_codes.append(c)
    for c in game_groups:
        if c not in ordered_codes:
            ordered_codes.append(c)

    for code in ordered_codes:
        if code in game_labels:
            cn_name, skill = game_labels[code]
        elif code in db_game_defs:
            cn_name = db_game_defs[code].name
            skill = domain_cn.get(db_game_defs[code].domain, db_game_defs[code].domain)
        else:
            cn_name, skill = code, "自定义训练"
        items = game_groups.get(code, [])
        count = len(items)
        summary_metric = "暂无练习"
        avg_primary = None
        if count:
            if code == "schulte":
                avg_sec = round(sum(m.get("elapsedMs", 0) for m in items) / count / 1000, 1)
                avg_err = round(sum(m.get("errors", 0) for m in items) / count, 1)
                summary_metric = f"均用时 {avg_sec} 秒 · 均失误 {avg_err} 次"
                avg_primary = avg_sec
            elif code == "gonogo":
                avg_acc = round(sum(m.get("accuracy", 0) for m in items) / count, 1)
                rts = [m["averageReactionMs"] for m in items if m.get("averageReactionMs") is not None]
                avg_rt = round(sum(rts) / len(rts)) if rts else None
                summary_metric = f"均正确率 {avg_acc}%" + (f" · 均反应 {avg_rt} ms" if avg_rt else "")
                avg_primary = avg_acc
            elif code == "memory":
                avg_moves = round(sum(m.get("moves", 0) for m in items) / count, 1)
                avg_sec = round(sum(m.get("elapsedMs", 0) for m in items) / count / 1000, 1)
                summary_metric = f"均步数 {avg_moves} 步 · 均用时 {avg_sec} 秒"
                avg_primary = avg_moves
            elif code == "stroop":
                avg_acc = round(sum(m.get("accuracy", 0) for m in items) / count, 1)
                avg_ok = round(sum(m.get("correct", 0) for m in items) / count, 1)
                summary_metric = f"均答对 {avg_ok} 题 · 均正确率 {avg_acc}%"
                avg_primary = avg_acc
            elif code == "breath":
                total_sec = sum(m.get("practiceSeconds", 0) for m in items)
                avg_rounds = round(sum(m.get("rounds", 0) for m in items) / count, 1)
                summary_metric = f"累计练习 {total_sec} 秒 · 均 {avg_rounds} 轮"
                avg_primary = total_sec
            elif any("maxSpan" in m for m in items):
                avg_span = round(sum(m.get("maxSpan", 0) for m in items) / count, 1)
                avg_acc = round(sum(m.get("accuracy", 0) for m in items) / count, 1)
                summary_metric = f"均最高广度 {avg_span} · 均正确率 {avg_acc}%"
                avg_primary = avg_span
            elif any("score" in m for m in items):
                avg_score = round(sum(m.get("score", 0) for m in items) / count, 1)
                avg_acc = round(sum(m.get("accuracy", 0) for m in items) / count, 1)
                summary_metric = f"均得分 {avg_score} · 均正确率 {avg_acc}%"
                avg_primary = avg_score
            elif any("accuracy" in m for m in items):
                avg_acc = round(sum(m.get("accuracy", 0) for m in items) / count, 1)
                summary_metric = f"均正确率 {avg_acc}% · 共 {count} 次"
                avg_primary = avg_acc
            else:
                summary_metric = f"累计完成 {count} 轮训练"
                avg_primary = count
        game_perf.append(
            {
                "game": code,
                "name": cn_name,
                "skill": skill,
                "inspiration": db_game_defs[code].inspiration if code in db_game_defs else "dio_core",
                "count": count,
                "summary": summary_metric,
                "avgPrimary": avg_primary,
            }
        )

    fb_by_topic = {"resource": 0, "correction": 0, "privacy": 0, "other": 0}
    fb_by_status = {"pending": 0, "reviewed": 0, "resolved": 0}
    for f in feedbacks:
        fb_by_topic[f.topic if f.topic in fb_by_topic else "other"] += 1
        st = f.status if f.status in fb_by_status else "pending"
        fb_by_status[st] += 1

    # 汇总工具包与站内交互遥测洞察
    ev_by_name: Dict[str, int] = defaultdict(int)
    ev_by_scene: Dict[str, int] = {"intro": 0, "eval": 0, "daily": 0, "support": 0}
    ev_targets: Dict[str, int] = defaultdict(int)
    toolkit_focus_sec = 0
    toolkit_completions = 0
    for ev in events:
        ev_by_name[ev.event_name] += 1
        if ev.scene in ev_by_scene:
            ev_by_scene[ev.scene] += 1
        if ev.target_id:
            ev_targets[ev.target_id] += 1
        if ev.page_code in ("visual-timer", "brown-noise") and ev.duration_sec:
            toolkit_focus_sec += ev.duration_sec
        if ev.event_name == "tool_complete":
            toolkit_completions += 1

    top_targets = [
        {"targetId": k, "count": v}
        for k, v in sorted(ev_targets.items(), key=lambda x: (-x[1], x[0]))[:8]
    ]
    catalog_summary = get_catalog_summary(session)

    bind = session.get_bind()
    insp = sa_inspect(bind)
    tables_info = []
    for tbl_name, cn_title, key_notes, model_cls in TABLE_META:
        row_count = session.exec(select(func.count()).select_from(model_cls)).one()
        cols = insp.get_columns(tbl_name) if insp.has_table(tbl_name) else []
        tables_info.append(
            {
                "table": tbl_name,
                "title": cn_title,
                "rows": row_count,
                "columns": len(cols),
                "columnNames": [c["name"] for c in cols],
                "keysNote": key_notes,
            }
        )

    return {
        "appVersion": app_version,
        "generatedAt": _iso_utc(utc_now()),
        "kpi": {
            "totalSubjects": len(unique_subjects),
            "totalRecords": len(tests) + len(games) + len(feedbacks),
            "totalTests": len(tests),
            "uploadedTests": len(uploaded_tests),
            "consentRatePct": consent_rate,
            "totalGames": len(games),
            "totalFeedbacks": len(feedbacks),
            "pendingFeedbacks": pending_fb,
            "totalEvents": len(events),
            "activeAdminSessions": active_sessions,
            "retentionDays": retention_days,
        },
        "dailyTrend": daily_trend,
        "ageDistribution": age_dist,
        "gamePerformance": game_perf,
        "feedbackByTopic": fb_by_topic,
        "feedbackByStatus": fb_by_status,
        "contentCatalog": catalog_summary["counts"],
        "versionBreakdown": get_version_breakdown(session),
        "telemetryInsights": {
            "totalEvents": len(events),
            "toolkitCompletions": toolkit_completions,
            "toolkitFocusMinutes": round(toolkit_focus_sec / 60.0, 1),
            "byEventName": dict(ev_by_name),
            "byScene": ev_by_scene,
            "topTargets": top_targets,
        },
        "databaseInspector": {
            "dialect": get_db_dialect_name(bind),
            "latencyMs": latency_ms,
            "retentionDays": retention_days,
            "tables": tables_info,
        },
        "securityShield": security_tracker.snapshot(),
    }


def export_records_csv(session: Session, app_version: str = "v1.2", scope: str = "all") -> str:
    buf = io.StringIO()
    buf.write("\ufeff")
    writer = csv.writer(buf)
    writer.writerow(
        [
            "record_type",
            "id",
            "app_version",
            "subject_hash",
            "created_at_utc",
            "age_group",
            "subtype_or_topic",
            "status_or_consent",
            "validity_tier",
            "validity_tier_label",
            "validity_flags",
            "summary_detail",
            "raw_payload_json",
        ]
    )

    if scope in ("all", "test"):
        for r in session.exec(
            _version_filter(select(TestSubmission), TestSubmission, app_version).order_by(TestSubmission.created_at.desc())
        ).all():
            ser = serialize_test_record(r)
            val = ser["validity"]
            subtype = f"{r.child_range or ''}/{r.respondent_role or ''}".strip("/")
            detail = f"{r.question_count} 题 ({r.questionnaire_version or ''})" if r.research_consent else "未上传答案（仅存完成状态）"
            writer.writerow(
                [
                    "test",
                    r.id,
                    sanitize_csv_cell(r.app_version),
                    r.subject_hash,
                    ser["createdAt"],
                    sanitize_csv_cell(r.age_group or ""),
                    sanitize_csv_cell(subtype),
                    sanitize_csv_cell(r.upload_status),
                    val["tier"],
                    sanitize_csv_cell(val["tierLabel"]),
                    sanitize_csv_cell(";".join(val["flags"])),
                    sanitize_csv_cell(detail),
                    sanitize_csv_cell(json.dumps(ser["payload"], ensure_ascii=False)),
                ]
            )

    if scope in ("all", "game"):
        for r in session.exec(
            _version_filter(select(GameRecord), GameRecord, app_version).order_by(GameRecord.created_at.desc())
        ).all():
            ser = serialize_game_record(r)
            val = ser["validity"]
            m = ser["payload"]["metrics"]
            writer.writerow(
                [
                    "game",
                    r.id,
                    sanitize_csv_cell(r.app_version),
                    r.subject_hash,
                    ser["createdAt"],
                    sanitize_csv_cell(r.age_group),
                    sanitize_csv_cell(r.game_code),
                    "completed" if r.completed else "incomplete",
                    val["tier"],
                    sanitize_csv_cell(val["tierLabel"]),
                    sanitize_csv_cell(";".join(val["flags"])),
                    sanitize_csv_cell(json.dumps(m, ensure_ascii=False)),
                    sanitize_csv_cell(json.dumps(ser["payload"], ensure_ascii=False)),
                ]
            )

    if scope in ("all", "feedback"):
        for r in session.exec(
            _version_filter(select(FeedbackMessage), FeedbackMessage, app_version).order_by(FeedbackMessage.created_at.desc())
        ).all():
            ser = serialize_feedback_record(r)
            writer.writerow(
                [
                    "feedback",
                    r.id,
                    sanitize_csv_cell(r.app_version),
                    r.subject_hash,
                    ser["createdAt"],
                    "",
                    sanitize_csv_cell(r.topic),
                    sanitize_csv_cell(r.status or "pending"),
                    "",
                    "",
                    "",
                    sanitize_csv_cell(r.message),
                    sanitize_csv_cell(json.dumps(ser["payload"], ensure_ascii=False)),
                ]
            )

    if scope == "telemetry":
        for r in session.exec(
            _version_filter(select(InteractionEvent), InteractionEvent, app_version).order_by(InteractionEvent.created_at.desc())
        ).all():
            ser = serialize_telemetry_event(r)
            writer.writerow(
                [
                    "telemetry",
                    r.id,
                    sanitize_csv_cell(r.app_version),
                    r.subject_hash,
                    ser["createdAt"],
                    sanitize_csv_cell(r.age_group or ""),
                    sanitize_csv_cell(f"{r.page_code}/{r.event_name}"),
                    sanitize_csv_cell(r.scene or ""),
                    "",
                    "",
                    "",
                    sanitize_csv_cell(f"{r.target_id or ''} ({r.duration_sec or 0}s)"),
                    sanitize_csv_cell(json.dumps(ser["payload"], ensure_ascii=False)),
                ]
            )

    return buf.getvalue()

import os
from datetime import timedelta
from pathlib import Path
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import event
from sqlmodel import SQLModel, Session, create_engine, select

os.environ["DIO_ADMIN_USER"] = "admin"
os.environ["DIO_ADMIN_PASS"] = "test-pass-2026"
os.environ["DIO_SUBJECT_PEPPER"] = "pytest-pepper-secret"

import app.database as db_module  # noqa: E402
from app.database import normalize_database_url  # noqa: E402
from app.main import app, get_session  # noqa: E402
from app.models import AnonymousSubject, TestSubmission, utc_now  # noqa: E402
from app.services import ensure_default_admin, ensure_demo_seed_if_enabled  # noqa: E402
import mcp_server  # noqa: E402


@pytest.fixture()
def client(tmp_path: Path):
    db_file = tmp_path / "dio_v12_test.db"
    test_engine = create_engine(f"sqlite:///{db_file.as_posix()}", connect_args={"check_same_thread": False})

    @event.listens_for(test_engine, "connect")
    def _fk(dbapi_conn, _rec):
        cur = dbapi_conn.cursor()
        cur.execute("PRAGMA foreign_keys=ON;")
        cur.close()

    SQLModel.metadata.create_all(test_engine)
    with Session(test_engine) as s:
        ensure_default_admin(s)

    old_engine = db_module.engine
    db_module.engine = test_engine

    def _override_session():
        with Session(test_engine) as s:
            yield s

    app.dependency_overrides[get_session] = _override_session
    with TestClient(app) as c:
        yield c

    app.dependency_overrides.clear()
    db_module.engine = old_engine
    test_engine.dispose()


def _call_mcp(tool_obj, **kwargs):
    fn = getattr(tool_obj, "fn", tool_obj)
    return fn(**kwargs)


def test_quiz_upload_status_only_and_own_history(client: TestClient):
    raw_anon_id = "browser-uuid-raw-secret-12345"

    # 1. 提交同意用于研究的完整答卷（且测幂等重试）
    payload_full = {
        "type": "test",
        "appVersion": "v1.2",
        "anonymousId": raw_anon_id,
        "researchConsent": True,
        "submissionId": "sub-young-001",
        "version": "20261129-1",
        "age": "young",
        "range": "school",
        "role": "parent",
        "answers": [2, 3, 1, 2, 0, 3, 2, 1, 2, 2, 1, 4],
    }
    r1 = client.post("/api/dio-data/submit", json=payload_full)
    assert r1.status_code == 201
    r1_retry = client.post("/api/dio-data/submit", json=payload_full)
    assert r1_retry.status_code == 201
    assert r1_retry.json()["id"] == r1.json()["id"]

    # 2. 提交「不上传答卷」（仅保存完成时间与未上传状态）
    r2 = client.post(
        "/api/dio-data/submit",
        json={
            "type": "test",
            "appVersion": "v1.2",
            "anonymousId": raw_anon_id,
            "submissionId": "sub-status-002",
            "researchConsent": False,
        },
    )
    assert r2.status_code == 201

    # 3. 验证数据库中绝不存客户端原始 UUID
    with Session(db_module.engine) as s:
        subj = s.exec(select(AnonymousSubject)).one()
        assert raw_anon_id not in subj.subject_hash
        assert len(subj.subject_hash) == 64

    # 4. 查询「我的答卷」接口
    own = client.post("/api/dio-data/own/tests", json={"anonymousId": raw_anon_id, "appVersion": "v1.2"}).json()
    assert len(own["items"]) == 2
    statuses = [x["payload"].get("uploadStatus") for x in own["items"]]
    assert "not_uploaded" in statuses
    uploaded_item = next(x for x in own["items"] if x["payload"].get("purpose") == "research")
    assert uploaded_item["age"] == "young"
    assert uploaded_item["payload"]["range"] == "school"
    assert len(uploaded_item["payload"]["answers"]) == 12


def test_all_five_games_server_metrics_calculation(client: TestClient):
    anon = "player-anon-001"
    cases = [
        ("young", "schulte", {"elapsedMs": 12500, "errors": 2}),
        ("adult", "gonogo", {"hits": 18, "misses": 0, "falseAlarms": 2, "correctRejections": 4, "reactionTimesMs": [350, 410]}),
        ("senior", "memory", {"elapsedMs": 45000, "moves": 14}),
        ("youth", "stroop", {"correct": 27, "incorrect": 3}),
        ("senior", "breath", {"rounds": 5}),
    ]
    for idx, (age, game, metrics) in enumerate(cases):
        res = client.post(
            "/api/dio-data/submit",
            json={
                "type": "game",
                "appVersion": "v1.2",
                "anonymousId": anon,
                "submissionId": f"game-sub-{idx}",
                "age": age,
                "game": game,
                "completed": True,
                "metrics": metrics,
            },
        )
        assert res.status_code == 201

    token = client.post("/api/dio-data/admin/login", json={"username": "admin", "password": "test-pass-2026"}).json()["token"]
    adm = client.get("/api/dio-data/admin?appVersion=v1.2", headers={"Authorization": f"Bearer {token}"}).json()
    assert adm["total"] == 5

    by_game = {item["payload"]["game"]: item["payload"] for item in adm["items"]}
    assert by_game["schulte"]["difficulty"]["gridSize"] == 3
    assert by_game["gonogo"]["metrics"]["accuracy"] == round((22 / 24) * 100)
    assert by_game["gonogo"]["metrics"]["averageReactionMs"] == 380
    assert by_game["memory"]["difficulty"]["previewMs"] == 2500
    assert by_game["stroop"]["metrics"]["accuracy"] == 90
    # 老年舒缓呼吸 [4, 2, 6, 0] 每轮 12 秒 * 5 轮 = 60 秒
    assert by_game["breath"]["metrics"]["practiceSeconds"] == 60


def test_feedback_and_privacy_erase_own_records(client: TestClient):
    anon = "erase-me-user"
    client.post(
        "/api/dio-data/submit",
        json={"type": "feedback", "appVersion": "v1.2", "anonymousId": anon, "topic": "correction", "message": "错别字反馈"},
    )
    client.post(
        "/api/dio-data/submit",
        json={"type": "test", "appVersion": "v1.2", "anonymousId": anon, "submissionId": "er-1", "researchConsent": False},
    )
    assert len(client.post("/api/dio-data/own/tests", json={"anonymousId": anon, "appVersion": "v1.2"}).json()["items"]) == 1

    # 隐私政策页一键删除
    erased = client.request("DELETE", "/api/dio-data/own", json={"anonymousId": anon, "appVersion": "v1.2"})
    assert erased.status_code == 200
    assert client.post("/api/dio-data/own/tests", json={"anonymousId": anon, "appVersion": "v1.2"}).json()["items"] == []
    assert client.get("/api/dio-data/health").json()["counts"]["subjects"] == 0


def test_admin_auth_single_delete_and_180_day_retention(client: TestClient):
    # 未登录访问返回 401 且包含 error 中文字段
    unauth = client.get("/api/dio-data/admin?appVersion=v1.2")
    assert unauth.status_code == 401
    assert unauth.json()["error"] == "需要管理员登录"

    bad_login = client.post("/api/dio-data/admin/login", json={"username": "admin", "password": "wrong"})
    assert bad_login.status_code == 401
    assert "错误" in bad_login.json()["error"]

    token = client.post("/api/dio-data/admin/login", json={"username": "admin", "password": "test-pass-2026"}).json()["token"]
    headers = {"Authorization": f"Bearer {token}"}

    # 写入两条记录，并把其中一条改为 185 天前以测试 180 天自动清理
    assert (
        client.post(
            "/api/dio-data/submit",
            json={"type": "test", "appVersion": "v1.2", "anonymousId": "user-retention-01", "submissionId": "old-row", "researchConsent": False},
        ).status_code
        == 201
    )
    assert (
        client.post(
            "/api/dio-data/submit",
            json={"type": "feedback", "appVersion": "v1.2", "anonymousId": "user-retention-01", "topic": "other", "message": "保留期内的新反馈"},
        ).status_code
        == 201
    )
    with Session(db_module.engine) as s:
        old_t = s.exec(select(TestSubmission).where(TestSubmission.submission_id == "old-row")).one()
        old_t.created_at = utc_now() - timedelta(days=185)
        s.add(old_t)
        s.commit()

    listed = client.get("/api/dio-data/admin?appVersion=v1.2", headers=headers).json()
    assert listed["total"] == 1
    remaining = listed["items"][0]
    assert remaining["type"] == "feedback"

    # 测试管理员单条删除
    del_res = client.request(
        "DELETE",
        "/api/dio-data/admin/record",
        headers=headers,
        json={"id": remaining["id"], "subject": remaining["subject"], "type": "feedback", "appVersion": "v1.2"},
    )
    assert del_res.status_code == 200
    assert client.get("/api/dio-data/admin?appVersion=v1.2", headers=headers).json()["total"] == 0


def test_mcp_tools_with_dry_run_safety_brake(client: TestClient):
    client.post(
        "/api/dio-data/submit",
        json={"type": "feedback", "appVersion": "v1.2", "anonymousId": "mcp-user", "topic": "privacy", "message": "咨询匿名保留期"},
    )
    overview = _call_mcp(mcp_server.get_collection_overview, app_version="v1.2")
    assert overview["feedback_messages"] == 1

    inbox = _call_mcp(mcp_server.list_feedback_inbox, topic="privacy")
    assert inbox["count"] == 1

    preview = _call_mcp(mcp_server.cleanup_expired_records, retention_days=180, dry_run=True)
    assert preview["dry_run"] is True


def test_cloud_postgres_url_normalization_and_demo_seed(client: TestClient, monkeypatch: pytest.MonkeyPatch):
    assert normalize_database_url("postgres://u:p@ep-cool.aws.neon.tech/neondb?sslmode=require") == (
        "postgresql+psycopg://u:p@ep-cool.aws.neon.tech/neondb?sslmode=require"
    )
    assert normalize_database_url("postgresql://u:p@db.supabase.co:5432/postgres") == (
        "postgresql+psycopg://u:p@db.supabase.co:5432/postgres"
    )

    monkeypatch.setenv("DIO_SEED_DEMO", "true")
    with Session(db_module.engine) as s:
        ensure_demo_seed_if_enabled(s)
        # 二次调用验证幂等不重复写入
        ensure_demo_seed_if_enabled(s)

    health = client.get("/api/dio-data/health").json()["counts"]
    assert health["subjects"] == 3
    assert health["tests"] == 3
    assert health["games"] == 3
    assert health["feedbacks"] == 1

import os
from datetime import timedelta
from pathlib import Path
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import event, inspect, text
from sqlmodel import SQLModel, Session, create_engine, select

os.environ["DIO_ADMIN_USER"] = "admin"
os.environ["DIO_ADMIN_PASS"] = "test-pass-2026"
os.environ["DIO_SUBJECT_PEPPER"] = "pytest-pepper-secret"

import app.database as db_module  # noqa: E402
from app.catalog import import_static_catalog_into_db  # noqa: E402
from app.database import init_db, normalize_database_url  # noqa: E402
from app.main import app, get_session  # noqa: E402
from app.middleware_security import security_tracker  # noqa: E402
from app.models import AnonymousSubject, TestSubmission, utc_now  # noqa: E402
from app.services import ensure_default_admin, ensure_demo_seed_if_enabled  # noqa: E402
import mcp_server  # noqa: E402


@pytest.fixture()
def client(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    monkeypatch.setenv("DIO_ADMIN_USER", "admin")
    monkeypatch.setenv("DIO_ADMIN_PASS", "test-pass-2026")
    monkeypatch.setenv("DIO_SUBJECT_PEPPER", "pytest-pepper-secret")
    security_tracker.reset()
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
    assert health["subjects"] == 4
    assert health["tests"] == 4
    assert health["games"] == 5
    assert health["feedbacks"] == 2


def test_analytics_feedback_triage_export_batch_delete_audit_and_docs(client: TestClient, monkeypatch: pytest.MonkeyPatch):
    monkeypatch.setenv("DIO_SEED_DEMO", "true")
    with Session(db_module.engine) as s:
        ensure_demo_seed_if_enabled(s)
        import_static_catalog_into_db(s, dry_run=False)

    # 1. 验证定制化 /docs 与 /reference 文档接口
    docs_res = client.get("/docs")
    assert docs_res.status_code == 200
    assert "D.I.O Lab API 中心" in docs_res.text

    ref_res = client.get("/reference")
    assert ref_res.status_code == 200
    assert "Scalar" in ref_res.text

    # 2. 登录并校验多维分析聚合 + 9 张表实时 Schema 探针 + 知识库资产与交互遥测
    token = client.post("/api/dio-data/admin/login", json={"username": "admin", "password": "test-pass-2026"}).json()["token"]
    headers = {"Authorization": f"Bearer {token}"}

    analytics = client.get("/api/dio-data/admin/analytics?appVersion=v1.2", headers=headers)
    assert analytics.status_code == 200
    an = analytics.json()
    assert an["kpi"]["totalSubjects"] == 4
    assert an["kpi"]["totalTests"] == 4
    assert an["kpi"]["totalGames"] == 5
    assert an["kpi"]["totalFeedbacks"] == 2
    assert an["kpi"]["totalEvents"] == 4
    assert len(an["dailyTrend"]) == 14
    assert len(an["gamePerformance"]) >= 10
    assert len(an["databaseInspector"]["tables"]) == 10
    assert an["contentCatalog"]["articles"] == 39
    assert an["telemetryInsights"]["toolkitCompletions"] == 1
    assert an["telemetryInsights"]["toolkitFocusMinutes"] == 35.0

    # 3. 反馈工单状态流转（pending -> resolved + 备注）
    records = client.get("/api/dio-data/admin?appVersion=v1.2", headers=headers).json()["items"]
    fb_item = next(x for x in records if x["type"] == "feedback" and x["payload"]["status"] == "pending")
    upd = client.patch(
        f"/api/dio-data/admin/feedback/{fb_item['id']}",
        headers=headers,
        json={"status": "resolved", "adminNote": "已核实并归档"},
    )
    assert upd.status_code == 200
    assert upd.json()["item"]["payload"]["status"] == "resolved"
    assert upd.json()["item"]["payload"]["adminNote"] == "已核实并归档"

    # 4. UTF-8 BOM CSV 与 JSON 导出
    csv_res = client.get("/api/dio-data/admin/export?appVersion=v1.2&format=csv&scope=all", headers=headers)
    assert csv_res.status_code == 200
    assert csv_res.text.startswith("\ufeff")
    assert "record_type,id,app_version" in csv_res.text

    json_res = client.get("/api/dio-data/admin/export?appVersion=v1.2&format=json&scope=game", headers=headers)
    assert json_res.status_code == 200
    assert json_res.json()["counts"]["games"] == 5

    tele_csv = client.get("/api/dio-data/admin/export?appVersion=v1.2&format=csv&scope=telemetry", headers=headers)
    assert tele_csv.status_code == 200
    assert tele_csv.text.startswith("\ufeff")
    assert "visual-timer/tool_complete" in tele_csv.text

    # 5. 批量删除与 180 天 Dry-Run 预演
    game_items = [x for x in records if x["type"] == "game"][:2]
    bdel = client.post(
        "/api/dio-data/admin/records/batch-delete",
        headers=headers,
        json={
            "records": [
                {"id": x["id"], "subject": x["subject"], "type": "game", "appVersion": "v1.2"}
                for x in game_items
            ]
        },
    )
    assert bdel.status_code == 200
    assert bdel.json()["deletedCount"] == 2

    dry = client.post("/api/dio-data/admin/retention-cleanup?retention_days=180&dry_run=true", headers=headers)
    assert dry.status_code == 200
    assert dry.json()["dryRun"] is True

    # 6. 审计日志验证
    audits = client.get("/api/dio-data/admin/audit-logs?limit=20", headers=headers).json()["items"]
    actions = {a["action"] for a in audits}
    assert {"login", "update_feedback", "export_csv", "export_json", "batch_delete"}.issubset(actions)

    # 7. 密码轮换与主动注销吊销令牌
    chpw = client.post(
        "/api/dio-data/admin/change-password",
        headers=headers,
        json={"currentPassword": "test-pass-2026", "newPassword": "RotatedPass2026!"},
    )
    assert chpw.status_code == 200
    assert client.post("/api/dio-data/admin/login", json={"username": "admin", "password": "test-pass-2026"}).status_code == 401
    assert client.post("/api/dio-data/admin/login", json={"username": "admin", "password": "RotatedPass2026!"}).status_code == 200

    out = client.post("/api/dio-data/admin/logout", headers=headers)
    assert out.status_code == 200
    assert client.get("/api/dio-data/admin?appVersion=v1.2", headers=headers).status_code == 401


def test_idempotent_schema_migration_on_legacy_feedback_table(tmp_path: Path):
    """验证对线上存量旧表（缺少 status / admin_note 列）执行 init_db 时无损自动迁移"""
    legacy_db = tmp_path / "legacy_neon_sim.db"
    eng = create_engine(f"sqlite:///{legacy_db.as_posix()}", connect_args={"check_same_thread": False})
    with eng.begin() as conn:
        conn.execute(
            text(
                "CREATE TABLE feedback_messages ("
                "id INTEGER PRIMARY KEY, subject_hash VARCHAR(64), app_version VARCHAR(16), "
                "topic VARCHAR(24), message TEXT, created_at DATETIME)"
            )
        )
        conn.execute(
            text(
                "INSERT INTO feedback_messages (id, subject_hash, app_version, topic, message, created_at) "
                "VALUES (1, 'abc123456789', 'v1.2', 'resource', '存量旧数据', '2026-12-03 00:00:00')"
            )
        )

    init_db(eng)
    cols = {c["name"] for c in inspect(eng).get_columns("feedback_messages")}
    assert "status" in cols
    assert "admin_note" in cols
    assert inspect(eng).has_table("audit_logs")
    with eng.connect() as conn:
        row = conn.execute(text("SELECT status, message FROM feedback_messages WHERE id = 1")).first()
        assert row == ("pending", "存量旧数据")
    eng.dispose()


def test_catalog_summary_fulltext_search_article_detail_and_mcp(client: TestClient):
    """验证数据库导入后 39 篇长文（13 万+ 字）、20 项外部资源、9 轨音景与 32 张水彩卡片的服务端检索与 MCP 查询"""
    with Session(db_module.engine) as s:
        rep = import_static_catalog_into_db(s, dry_run=False)
        assert rep["ok"] is True
        assert rep["added"] == 59

    summary = client.get("/api/dio-data/catalog/summary")
    assert summary.status_code == 200
    sc = summary.json()["counts"]
    assert sc["articles"] == 39
    assert sc["totalArticleChars"] >= 100000
    assert sc["resources"] == 20
    assert sc["soundscapes"] == 9
    assert sc["visualTimerEmbeddedTracks"] == 5
    assert sc["watercolorCards"] >= 32
    assert sc["blogIllustrations"] >= 100

    # 全文检索：命中文章正文与外部 Discord 社区
    sr = client.get("/api/dio-data/catalog/search?q=多巴胺&limit=10")
    assert sr.status_code == 200
    sdata = sr.json()
    assert sdata["total"] >= 2
    types_hit = {it["itemType"] for it in sdata["items"]}
    assert {"blog", "resource"}.issubset(types_hit)

    # 组合过滤：按年龄段与场景筛选
    sr_young = client.get("/api/dio-data/catalog/search?age=young&scene=eval&type=blog")
    assert sr_young.status_code == 200
    assert sr_young.json()["total"] >= 1
    assert all("young" in it["ages"] and "eval" in it["scenes"] for it in sr_young.json()["items"])

    # 单篇长文结构化详情 + 404 防护
    slug = "adult-adhd-self-report-scale-asrs-v1-1-scoring-and-interpretation-guide"
    art = client.get(f"/api/dio-data/catalog/articles/{slug}")
    assert art.status_code == 200
    ad = art.json()
    assert ad["charCount"] > 1500
    assert ad["readingMinutes"] >= 4
    assert len(ad["headings"]) >= 3
    assert len(ad["references"]) >= 1
    assert len(ad["relatedArticles"]) >= 1

    assert client.get("/api/dio-data/catalog/articles/not-a-real-slug").status_code == 404

    # 验证新增第 5 个 MCP 工具 search_dio_knowledge_base
    from mcp_server import search_dio_knowledge_base
    mcp_res = search_dio_knowledge_base(query="ASRS", age="adult", limit=5)
    assert mcp_res["total"] >= 1


def test_telemetry_ingestion_privacy_erasure_and_retention(client: TestClient):
    """验证交互遥测批量写入、隐私一键物理擦除与 180 天超期自动清理"""
    from datetime import timedelta
    from app.models import AnonymousSubject, InteractionEvent, utc_now
    from app.services import purge_expired_records

    anon_id = "tele-browser-uuid-9901"
    r = client.post(
        "/api/dio-data/telemetry",
        json={
            "anonymousId": anon_id,
            "appVersion": "v1.2",
            "events": [
                {
                    "eventName": "tool_complete",
                    "pageCode": "visual-timer",
                    "age": "adult",
                    "scene": "daily",
                    "targetId": "25m",
                    "durationSec": 1500,
                    "meta": {"ambientTrack": "Calm-Waters-Brown"},
                },
                {
                    "eventName": "tool_preset",
                    "pageCode": "brown-noise",
                    "age": "adult",
                    "scene": "daily",
                    "targetId": "Dreamscape-Drone-Brown",
                    "durationSec": 300,
                },
            ],
        },
    )
    assert r.status_code == 201
    assert r.json()["ingested"] == 2

    health = client.get("/api/dio-data/health").json()
    assert health["database"]["tableCount"] == 10
    assert health["counts"]["interactionEvents"] == 2

    # 撤回同意并物理擦除：interaction_events 与 anonymous_subjects 必须彻底清空
    erase = client.request("DELETE", "/api/dio-data/own", json={"anonymousId": anon_id, "appVersion": "v1.2"})
    assert erase.status_code == 200
    with Session(db_module.engine) as s:
        assert s.exec(select(InteractionEvent)).all() == []
        assert s.exec(select(AnonymousSubject)).all() == []

    # 测试 180 天超期交互事件清理（Dry-Run 与真实删除）
    client.post(
        "/api/dio-data/telemetry",
        json={
            "anonymousId": "tele-old-user-01",
            "appVersion": "v1.2",
            "events": [{"eventName": "blog_read", "pageCode": "blog-article", "targetId": "demo-slug", "durationSec": 120}],
        },
    )
    with Session(db_module.engine) as s:
        ev = s.exec(select(InteractionEvent)).first()
        ev.created_at = utc_now() - timedelta(days=190)
        s.add(ev)
        s.commit()

        dry = purge_expired_records(s, retention_days=180, dry_run=True)
        assert dry["expired_events"] == 1
        real = purge_expired_records(s, retention_days=180, dry_run=False)
        assert real["expired_events"] == 1
        assert s.exec(select(InteractionEvent)).all() == []


def test_synced_dec7_frontend_watercolor_assets_and_gzip(client: TestClient):
    """验证同步后的 12/7 前端页面、水彩卡片 WebP、动态博客封面与 GZip 大文件压缩"""
    for path in (
        "/workbench/dio-home-demo-v1.2/index.html",
        "/workbench/dio-home-demo-v1.2/resources.html",
        "/workbench/dio-home-demo-v1.2/blog.html",
        "/workbench/dio-home-demo-v1.2/toolkit/visual-timer.html",
        "/workbench/dio-home-demo-v1.2/toolkit/brown-noise.html",
        "/workbench/dio-home-demo-v1.2/collect.html",
    ):
        res = client.get(path)
        assert res.status_code == 200

    # 验证新增水彩插画与动态博客封面 WebP 返回 200 且带有长效浏览器缓存头
    for img in (
        "/workbench/dio-home-demo-v1.2/assets/card-art/items/adult.webp",
        "/workbench/dio-home-demo-v1.2/assets/card-art/items/visual-timer.webp",
        "/workbench/dio-home-demo-v1.2/assets/card-art/items/blog-intro.webp",
    ):
        r_img = client.get(img)
        assert r_img.status_code == 200
        assert "max-age=86400" in r_img.headers.get("Cache-Control", "")

    # 验证 478KB 的 blog-posts.js 启用 GZip 压缩传输
    r_js = client.get(
        "/workbench/dio-home-demo-v1.2/resources/blog-posts.js?v=20261207C",
        headers={"Accept-Encoding": "gzip"},
    )
    assert r_js.status_code == 200
    assert r_js.headers.get("content-encoding") == "gzip"
    assert "max-age=86400" in r_js.headers.get("Cache-Control", "")

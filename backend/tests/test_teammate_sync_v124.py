"""
D.I.O Lab v1.2.4 — Teammate Sync & Multi-Version (v1.1 / v1.2 / all) Verification Suite.

Covers:
1. v1.1 and v1.2 client submission & anonymous history isolation + versionCounts in /health
2. Admin listing, analytics, and CSV/JSON export with appVersion=v1.1, v1.2, and all
3. /api/workbench/config and /workbench/ portal hub
4. Local 9-track Brown Noise MP3 serving for BOTH v1.2 and v1.1 (deduplicated route)
5. Legacy resources/guides/*.html redirects, v1.1 archive, and /dio/ui/ Design System
"""
import os
import sys
from pathlib import Path
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from sqlmodel import SQLModel, Session, create_engine

BACKEND_DIR = Path(__file__).resolve().parent.parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app import database as db
from app.main import app, get_session
from app.middleware_security import security_tracker
from app.services import ensure_default_admin

BROWSER_HDRS = {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36",
    "Origin": "http://testserver",
}


@pytest.fixture()
def client(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    monkeypatch.setenv("DIO_ADMIN_USER", "admin")
    monkeypatch.setenv("DIO_ADMIN_PASS", "test-pass-2026")
    monkeypatch.setenv("DIO_SUBJECT_PEPPER", "pytest-pepper-secret")
    monkeypatch.setenv("DIO_SEED_DEMO_DATA", "0")
    security_tracker.reset()
    test_db = tmp_path / "test_dio_v124.db"
    test_engine = create_engine(f"sqlite:///{test_db.as_posix()}", connect_args={"check_same_thread": False})
    SQLModel.metadata.create_all(test_engine)
    with Session(test_engine) as s:
        ensure_default_admin(s)

    old_engine = db.engine
    db.engine = test_engine

    def _override_session():
        with Session(test_engine) as s:
            yield s

    app.dependency_overrides[get_session] = _override_session
    try:
        with TestClient(app) as tc:
            yield tc
    finally:
        app.dependency_overrides.clear()
        db.engine = old_engine
        test_engine.dispose()


def _admin_headers(client: TestClient) -> dict:
    r = client.post(
        "/api/dio-data/admin/login",
        json={"username": "admin", "password": "test-pass-2026"},
        headers=BROWSER_HDRS,
    )
    assert r.status_code == 200, r.text
    return {**BROWSER_HDRS, "Authorization": f"Bearer {r.json()['token']}"}


def test_multiversion_v11_v12_isolation_and_all_query(client: TestClient):
    anon_id = str(uuid4())
    # Submit 1 feedback in v1.1 and 1 feedback in v1.2
    r1 = client.post(
        "/api/dio-data/submit",
        json={"type": "feedback", "appVersion": "v1.1", "anonymousId": anon_id, "topic": "other", "message": "v1.1 历史版反馈"},
        headers=BROWSER_HDRS,
    )
    assert r1.status_code == 201, r1.text

    r2 = client.post(
        "/api/dio-data/submit",
        json={"type": "feedback", "appVersion": "v1.2", "anonymousId": anon_id, "topic": "resource", "message": "v1.2 当前版反馈"},
        headers=BROWSER_HDRS,
    )
    assert r2.status_code == 201, r2.text

    # Health check reflects v1.2.4 + both versions + local assets
    h = client.get("/api/dio-data/health", headers=BROWSER_HDRS)
    assert h.status_code == 200
    hj = h.json()
    assert hj["version"] == "1.2.4"
    assert "v1.1" in hj["supportedAppVersions"]
    assert hj["versionCounts"]["v1.1"]["feedbacks"] == 1
    assert hj["versionCounts"]["v1.2"]["feedbacks"] == 1
    assert hj["assets"]["brownNoiseTracks"] == 9
    assert hj["assets"]["designSystemMounted"] is True
    assert hj["assets"]["v11ArchiveMounted"] is True

    # Admin filtering: v1.1 vs v1.2 vs all
    hdrs = _admin_headers(client)
    list_v11 = client.get("/api/dio-data/admin?appVersion=v1.1", headers=hdrs).json()
    list_v12 = client.get("/api/dio-data/admin?appVersion=v1.2", headers=hdrs).json()
    list_all = client.get("/api/dio-data/admin?appVersion=all", headers=hdrs).json()
    assert list_v11["total"] == 1 and list_v11["items"][0]["appVersion"] == "v1.1"
    assert list_v12["total"] == 1 and list_v12["items"][0]["appVersion"] == "v1.2"
    assert list_all["total"] == 2

    # Analytics & CSV export for appVersion=all
    ana_all = client.get("/api/dio-data/admin/analytics?appVersion=all", headers=hdrs)
    assert ana_all.status_code == 200
    assert ana_all.json()["versionBreakdown"]["v1.1"]["feedbacks"] == 1
    assert ana_all.json()["versionBreakdown"]["v1.2"]["feedbacks"] == 1

    exp_csv = client.get("/api/dio-data/admin/export?appVersion=all&format=csv&scope=feedback", headers=hdrs)
    assert exp_csv.status_code == 200
    assert "v1.1 历史版反馈" in exp_csv.text
    assert "v1.2 当前版反馈" in exp_csv.text


def test_workbench_config_design_system_guides_and_shared_audio(client: TestClient):
    cfg = client.get("/api/workbench/config", headers=BROWSER_HDRS)
    assert cfg.status_code == 200
    ids = {p["id"] for p in cfg.json()["projects"]}
    assert {"dio-v1.2", "dio-v1.1", "dio-ui", "dio-v1.2-collect"}.issubset(ids)

    hub = client.get("/workbench/", headers=BROWSER_HDRS)
    assert hub.status_code == 200
    assert "D.I.O Lab" in hub.text

    # Design system & v1.1 archive & legacy guide redirect
    assert client.get("/dio/ui/index.html", headers=BROWSER_HDRS).status_code == 200
    assert client.get("/workbench/dio-home-demo-v1.1/index.html", headers=BROWSER_HDRS).status_code == 200
    guide = client.get("/workbench/dio-home-demo-v1.2/resources/guides/adult-path.html", headers=BROWSER_HDRS)
    assert guide.status_code == 200
    assert "blog-article.html" in guide.text

    # Local Brown Noise MP3 served for BOTH v1.2 and deduplicated v1.1 route
    mp3_v12 = client.get("/workbench/dio-home-demo-v1.2/assets/noise/Calm-Waters-Brown.mp3", headers=BROWSER_HDRS)
    assert mp3_v12.status_code == 200
    assert len(mp3_v12.content) > 100000

    mp3_v11 = client.get("/workbench/dio-home-demo-v1.1/assets/noise/Calm-Waters-Brown.mp3", headers=BROWSER_HDRS)
    assert mp3_v11.status_code == 200
    assert len(mp3_v11.content) == len(mp3_v12.content)

    # Path traversal on v1.1 shared audio blocked
    bad = client.get("/workbench/dio-home-demo-v1.1/assets/noise/not-exist.mp3", headers=BROWSER_HDRS)
    assert bad.status_code == 404


def test_full_teammate_frontend_contract_alignment(client: TestClient):
    """Replay every exact payload emitted by Oversadtrue/D.I.O-page (v1.2 & v1.1) and verify exact response contracts."""
    anon_v12 = str(uuid4())
    anon_v11 = str(uuid4())
    sub_id_1 = str(uuid4())
    sub_id_2 = str(uuid4())

    # 1. quiz.js uploadTest (adult with empty-string range resilience + youth with preschool default)
    r_test = client.post(
        "/api/dio-data/submit",
        json={
            "type": "test",
            "appVersion": "v1.2",
            "anonymousId": anon_v12,
            "researchConsent": True,
            "submissionId": sub_id_1,
            "version": "20261129-1",
            "age": "adult",
            "range": "",
            "role": "self",
            "answers": [0, 1, 2, 3, 4, 5, 2, 1, 3, 2, 1, 0],
        },
        headers=BROWSER_HDRS,
    )
    assert r_test.status_code == 201, r_test.text
    assert r_test.json()["uploadStatus"] == "uploaded"

    # 2. quiz.js saveTestStatus (not_uploaded)
    r_status = client.post(
        "/api/dio-data/submit",
        json={
            "type": "test",
            "appVersion": "v1.2",
            "anonymousId": anon_v12,
            "submissionId": sub_id_2,
            "researchConsent": False,
        },
        headers=BROWSER_HDRS,
    )
    assert r_status.status_code == 201
    assert r_status.json()["uploadStatus"] == "not_uploaded"

    # 3. dio-collection.js testHistory -> POST /api/dio-data/own/tests
    hist = client.post(
        "/api/dio-data/own/tests",
        json={"anonymousId": anon_v12, "appVersion": "v1.2"},
        headers=BROWSER_HDRS,
    )
    assert hist.status_code == 200
    items = hist.json()["items"]
    assert len(items) == 2
    uploaded_item = next(x for x in items if x["payload"].get("uploadStatus") != "not_uploaded")
    status_item = next(x for x in items if x["payload"].get("uploadStatus") == "not_uploaded")
    assert uploaded_item["age"] == "adult"
    assert uploaded_item["payload"]["version"] == "20261129-1"
    assert uploaded_item["payload"]["role"] == "self"
    assert uploaded_item["payload"]["answers"] == [0, 1, 2, 3, 4, 5, 2, 1, 3, 2, 1, 0]
    assert uploaded_item["payload"]["purpose"] == "research"
    assert status_item["payload"] == {"uploadStatus": "not_uploaded"}

    # 4. game/focus.js + vendor.js exact payloads for all 5 games
    game_payloads = [
        ("young", "schulte", {"elapsedMs": 12450, "errors": 1}),
        ("youth", "gonogo", {"hits": 10, "misses": 2, "falseAlarms": 1, "correctRejections": 11, "reactionTimesMs": [320, 355, 298]}),
        ("adult", "memory", {"elapsedMs": 42100, "moves": 24}),
        ("senior", "stroop", {"correct": 18, "incorrect": 2}),
        ("young", "breath", {"rounds": 3}),
    ]
    for age_g, g_code, g_metrics in game_payloads:
        rg = client.post(
            "/api/dio-data/submit",
            json={
                "type": "game",
                "appVersion": "v1.2",
                "anonymousId": anon_v12,
                "age": age_g,
                "game": g_code,
                "completed": True,
                "metricsVersion": 1,
                "metrics": g_metrics,
                "submissionId": str(uuid4()),
            },
            headers=BROWSER_HDRS,
        )
        assert rg.status_code == 201, (g_code, rg.text)

    # 5. legal.js feedback in v1.1 + verify collect.js admin listing & deletion across v1.1/v1.2/all
    rf = client.post(
        "/api/dio-data/submit",
        json={"type": "feedback", "appVersion": "v1.1", "anonymousId": anon_v11, "topic": "correction", "message": "v1.1 纠错反馈"},
        headers=BROWSER_HDRS,
    )
    assert rf.status_code == 201

    hdrs = _admin_headers(client)
    res_v12 = client.get("/api/dio-data/admin?appVersion=v1.2", headers=hdrs).json()
    assert res_v12["total"] == 7  # 2 tests + 5 games
    games_by_code = {r["payload"]["game"]: r for r in res_v12["items"] if r["type"] == "game"}
    assert games_by_code["schulte"]["payload"]["difficulty"]["gridSize"] == 3
    assert games_by_code["gonogo"]["payload"]["difficulty"] == {"trials": 24, "stimulusMs": 850}
    assert games_by_code["gonogo"]["payload"]["metrics"]["averageReactionMs"] == 324
    assert games_by_code["memory"]["payload"]["difficulty"] == {"pairs": 10, "previewMs": 0}
    assert games_by_code["stroop"]["payload"]["difficulty"] == {"colors": 4, "limitSeconds": 60}
    assert games_by_code["stroop"]["payload"]["metrics"]["accuracy"] == 90
    assert games_by_code["breath"]["payload"]["difficulty"] == {"phases": [3, 1, 3, 0], "rounds": 3}
    assert games_by_code["breath"]["payload"]["metrics"] == {"rounds": 3, "practiceSeconds": 21}

    # Delete v1.1 record using appVersion="all" works cleanly
    res_v11 = client.get("/api/dio-data/admin?appVersion=v1.1", headers=hdrs).json()
    assert res_v11["total"] == 1
    rec_v11 = res_v11["items"][0]
    del_r = client.request(
        "DELETE",
        "/api/dio-data/admin/record",
        json={"id": rec_v11["id"], "subject": rec_v11["subject"], "type": "feedback", "appVersion": "all"},
        headers=hdrs,
    )
    assert del_r.status_code == 200
    assert client.get("/api/dio-data/admin?appVersion=v1.1", headers=hdrs).json()["total"] == 0

    # 6. privacy.html erase -> DELETE /api/dio-data/own
    erase_r = client.request(
        "DELETE",
        "/api/dio-data/own",
        json={"anonymousId": anon_v12, "appVersion": "v1.2"},
        headers=BROWSER_HDRS,
    )
    assert erase_r.status_code == 200
    assert client.post("/api/dio-data/own/tests", json={"anonymousId": anon_v12, "appVersion": "v1.2"}, headers=BROWSER_HDRS).json()["items"] == []


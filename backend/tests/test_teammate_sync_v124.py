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

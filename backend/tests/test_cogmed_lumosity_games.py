"""
D.I.O Lab v1.3 — Cogmed × Lumosity Dynamic Game Registry, Scoring & Import/Export Test Suite.
"""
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
from app.game_registry import ensure_games_bootstrapped_if_empty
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
    test_db = tmp_path / "test_dio_v13_games.db"
    test_engine = create_engine(f"sqlite:///{test_db.as_posix()}", connect_args={"check_same_thread": False})
    SQLModel.metadata.create_all(test_engine)
    with Session(test_engine) as s:
        ensure_default_admin(s)
        ensure_games_bootstrapped_if_empty(s)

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


def test_builtin_cogmed_and_lumosity_games_bootstrap_and_scoring(client: TestClient):
    # 1. Public list has 10 built-in games (5 dio_core + 2 cogmed + 3 lumosity)
    r = client.get("/api/dio-data/games", headers=BROWSER_HDRS)
    assert r.status_code == 200
    body = r.json()
    assert body["total"] == 10
    codes = {g["code"] for g in body["items"]}
    assert {"grid_span", "digit_span", "flanker", "speed_match", "rule_switch"}.issubset(codes)

    cog = client.get("/api/dio-data/games?inspiration=cogmed", headers=BROWSER_HDRS).json()
    lum = client.get("/api/dio-data/games?inspiration=lumosity", headers=BROWSER_HDRS).json()
    assert {g["code"] for g in cog["items"]} == {"grid_span", "digit_span"}
    assert {g["code"] for g in lum["items"]} == {"flanker", "speed_match", "rule_switch"}

    # 2. Submit scores for all 5 new Cogmed & Lumosity games and verify server-derived metrics
    anon = str(uuid4())
    submissions = [
        ("grid_span", {"maxSpan": 6, "correctTrials": 7, "trialsCompleted": 8, "avgResponseMs": 1820}),
        ("digit_span", {"maxSpan": 7, "correctTrials": 6, "trialsCompleted": 8, "avgResponseMs": 2150}),
        ("flanker", {"correct": 22, "incorrect": 2, "congruentRtMs": 410, "incongruentRtMs": 495}),
        ("speed_match", {"hits": 14, "correctRejections": 16, "falseAlarms": 2, "misses": 1, "avgReactionMs": 530}),
        ("rule_switch", {"correct": 21, "incorrect": 3, "repeatRtMs": 480, "switchRtMs": 615}),
    ]
    for gcode, m in submissions:
        res = client.post(
            "/api/dio-data/submit",
            json={"type": "game", "appVersion": "v1.2", "anonymousId": anon, "age": "adult", "game": gcode, "completed": True, "metrics": m, "submissionId": str(uuid4())},
            headers=BROWSER_HDRS,
        )
        assert res.status_code == 201, (gcode, res.text)

    hdrs = _admin_headers(client)
    records = client.get("/api/dio-data/admin?appVersion=v1.2", headers=hdrs).json()["items"]
    by_code = {r["payload"]["game"]: r["payload"] for r in records if r["type"] == "game"}
    assert by_code["grid_span"]["metrics"]["maxSpan"] == 6
    assert by_code["grid_span"]["metrics"]["accuracy"] == 88
    assert by_code["digit_span"]["metrics"]["mode"] == "backward"
    assert by_code["flanker"]["metrics"]["flankerEffectMs"] == 85
    assert by_code["speed_match"]["metrics"]["score"] == 30 * 100 - 3 * 35
    assert by_code["rule_switch"]["metrics"]["switchCostMs"] == 135

    # Analytics dynamically includes all new games
    ana = client.get("/api/dio-data/admin/analytics?appVersion=v1.2", headers=hdrs).json()
    perf_codes = {g["game"] for g in ana["gamePerformance"]}
    assert {"grid_span", "digit_span", "flanker", "speed_match", "rule_switch"}.issubset(perf_codes)


def test_admin_import_preset_packs_custom_json_publish_export_and_play(client: TestClient):
    hdrs = _admin_headers(client)

    # 1. Import Cogmed & Lumosity preset packs (4 new games), then verify idempotent skip
    imp1 = client.post(
        "/api/dio-data/admin/games/import",
        json={"presetPack": "all_presets", "overwrite": False, "autoPublish": True},
        headers=hdrs,
    )
    assert imp1.status_code == 200, imp1.text
    j1 = imp1.json()
    assert j1["createdCount"] == 4
    assert "cogmed_reverse_matrix" in j1["created"]
    assert "lumosity_speed_2back" in j1["created"]

    imp2 = client.post(
        "/api/dio-data/admin/games/import",
        json={"presetPack": "all_presets", "overwrite": False, "autoPublish": True},
        headers=hdrs,
    )
    assert imp2.json()["createdCount"] == 0 and imp2.json()["skippedCount"] == 4

    # 2. Import custom JSON game pack (both parameterized speed_match and custom_metrics)
    custom_imp = client.post(
        "/api/dio-data/admin/games/import",
        json={
            "overwrite": True,
            "autoPublish": True,
            "games": [
                {
                    "code": "custom_star_radar",
                    "name": "自定义星群搜索",
                    "emoji": "⭐",
                    "domain": "attention",
                    "inspiration": "custom",
                    "engineType": "custom_metrics",
                    "tagline": "自定义导入测试游戏",
                    "howToPlay": "快速找出唯一不同目标",
                    "targetAges": ["adult"],
                    "ageConfig": {"adult": {"gridItems": 16}},
                    "scoringSchema": {"primaryMetric": "score", "direction": "higher_better"},
                    "sortOrder": 88,
                }
            ],
        },
        headers=hdrs,
    )
    assert custom_imp.status_code == 200, custom_imp.text
    assert custom_imp.json()["created"] == ["custom_star_radar"]

    # 3. Submit a real score for the newly imported custom game!
    sub_custom = client.post(
        "/api/dio-data/submit",
        json={
            "type": "game",
            "appVersion": "v1.2",
            "anonymousId": str(uuid4()),
            "age": "adult",
            "game": "custom_star_radar",
            "completed": True,
            "metrics": {"score": 96, "accuracy": 95, "note": "自定义指标通过"},
            "submissionId": str(uuid4()),
        },
        headers=BROWSER_HDRS,
    )
    assert sub_custom.status_code == 201, sub_custom.text

    # 4. Unpublish & re-publish lifecycle + export JSON pack
    admin_list = client.get("/api/dio-data/admin/games", headers=hdrs).json()["items"]
    target = next(g for g in admin_list if g["code"] == "custom_star_radar")
    assert client.post(f"/api/dio-data/admin/games/{target['id']}/unpublish", headers=hdrs).status_code == 200
    assert client.get("/api/dio-data/games/custom_star_radar", headers=BROWSER_HDRS).status_code == 404
    assert client.post(f"/api/dio-data/admin/games/{target['id']}/publish", headers=hdrs).status_code == 200
    assert client.get("/api/dio-data/games/custom_star_radar", headers=BROWSER_HDRS).status_code == 200

    exp = client.get("/api/dio-data/admin/games/export", headers=hdrs)
    assert exp.status_code == 200
    exp_json = exp.json()
    assert exp_json["format"] == "dio-game-pack-v1"
    assert exp_json["count"] == 15  # 10 builtin + 4 presets + 1 custom

    # 5. Playable frontend lab page & script serve 200
    assert client.get("/workbench/dio-home-demo-v1.2/game/cog-lab.html", headers=BROWSER_HDRS).status_code == 200
    assert client.get("/workbench/dio-home-demo-v1.2/game/cog-lab.js", headers=BROWSER_HDRS).status_code == 200

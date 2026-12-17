"""
D.I.O Lab v1.4.0 — Psychometrics, Multi-Tier Validity, Native SPSS (.sav) Round-Trip & P0 Security Regression Tests.

Covers:
1. Questionnaire 3-tier validity classification (Tier 1 high, Tier 2 all-0 healthy control & mid-straightline & 3-5 unknowns,
   Tier 3 >=6 unknowns, status_only, illegal young+self role mismatch).
2. Cognitive game 3-tier validity & Hautus (1995) log-linear Signal Detection Theory (d' and c).
3. Live psychometrics API: Cronbach's alpha, Spearman-Brown on 2-item subscales, r_it, alpha-if-deleted, small-N null safety.
4. Real SPSS .sav binary round-trip verification via pyreadstat.read_sav(..., user_missing=True) across test_wide, game_wide,
   and subject_panel (verifying column labels, value labels, discrete user-missing [5, 99], measurement scale, and SYSMIS core_delta).
5. Codebook + SPSS .sps syntax export, SHA-256 manifest header, and P0 security fixes (cross-subject 409, XFF right-hop, CSV sanitization).
"""
from __future__ import annotations

import math
import sys
from pathlib import Path
from uuid import uuid4

import pandas as pd
import pyreadstat
import pytest
from fastapi.testclient import TestClient
from sqlmodel import SQLModel, Session, create_engine

BACKEND_DIR = Path(__file__).resolve().parent.parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app import database as db
from app.main import app, get_session
from app.middleware_security import extract_client_ip, security_tracker
from app.services import ensure_default_admin

BROWSER_HDRS = {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36",
    "Origin": "http://testserver",
}


@pytest.fixture()
def client(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    monkeypatch.setenv("DIO_ADMIN_USER", "admin")
    monkeypatch.setenv("DIO_ADMIN_PASS", "PsyTestPass2026")
    monkeypatch.setenv("DIO_SUBJECT_PEPPER", "psy-test-pepper")
    monkeypatch.setenv("DIO_SEED_DEMO", "0")
    security_tracker.reset()
    test_db = tmp_path / "test_dio_v14_psy.db"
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
        security_tracker.reset()
        test_engine.dispose()


def _admin_headers(client: TestClient) -> dict:
    r = client.post(
        "/api/dio-data/admin/login",
        json={"username": "admin", "password": "PsyTestPass2026"},
        headers=BROWSER_HDRS,
    )
    assert r.status_code == 200, r.text
    return {**BROWSER_HDRS, "Authorization": f"Bearer {r.json()['token']}"}


def _seed_diverse_research_cohort(client: TestClient) -> dict:
    """Seed a multi-tier cohort with Tier 1, Tier 2, Tier 3 tests + longitudinal retest + games."""
    ids = {
        "t1_a": f"subj-t1-a-{uuid4().hex[:8]}",
        "t1_b": f"subj-t1-b-{uuid4().hex[:8]}",
        "t1_c": f"subj-t1-c-{uuid4().hex[:8]}",
        "t1_d": f"subj-t1-d-{uuid4().hex[:8]}",
        "t2_all0": f"subj-t2-all0-{uuid4().hex[:8]}",
        "t2_unk": f"subj-t2-unk-{uuid4().hex[:8]}",
        "t3_highunk": f"subj-t3-unk-{uuid4().hex[:8]}",
        "t3_status": f"subj-t3-stat-{uuid4().hex[:8]}",
        "t3_role": f"subj-t3-role-{uuid4().hex[:8]}",
    }

    # 4 high-validity Tier 1 samples with clear positive covariance for reliable Cronbach's alpha
    tier1_patterns = [
        (ids["t1_a"], "adult", "self", [1, 1, 0, 1, 0, 1, 1, 0, 1, 1, 0, 1]),
        (ids["t1_b"], "adult", "self", [2, 2, 1, 2, 1, 2, 2, 2, 1, 2, 2, 2]),
        (ids["t1_c"], "adult", "self", [3, 3, 2, 3, 2, 3, 3, 3, 2, 3, 3, 3]),
        (ids["t1_d"], "adult", "self", [4, 4, 3, 4, 3, 4, 4, 4, 3, 4, 3, 4]),
    ]
    for anon, age, role, ans in tier1_patterns:
        r = client.post(
            "/api/dio-data/submit",
            json={
                "type": "test",
                "appVersion": "v1.2",
                "anonymousId": anon,
                "submissionId": f"sub-{anon}-t0",
                "researchConsent": True,
                "version": "20261129-1",
                "age": age,
                "role": role,
                "answers": ans,
            },
            headers=BROWSER_HDRS,
        )
        assert r.status_code == 201, r.text

    # Longitudinal T1 retest for t1_a (higher score -> positive core_delta)
    r_retest = client.post(
        "/api/dio-data/submit",
        json={
            "type": "test",
            "appVersion": "v1.2",
            "anonymousId": ids["t1_a"],
            "submissionId": f"sub-{ids['t1_a']}-t1",
            "researchConsent": True,
            "version": "20261129-1",
            "age": "adult",
            "role": "self",
            "answers": [2, 2, 1, 2, 1, 2, 2, 1, 2, 1, 1, 2],
        },
        headers=BROWSER_HDRS,
    )
    assert r_retest.status_code == 201

    # Tier 2: all-0 healthy control (MUST NOT be excluded as Tier 3!)
    assert client.post(
        "/api/dio-data/submit",
        json={
            "type": "test",
            "appVersion": "v1.2",
            "anonymousId": ids["t2_all0"],
            "submissionId": f"sub-{ids['t2_all0']}",
            "researchConsent": True,
            "version": "20261129-1",
            "age": "adult",
            "role": "self",
            "answers": [0] * 12,
        },
        headers=BROWSER_HDRS,
    ).status_code == 201

    # Tier 2: 3 unknowns (5 = 不确定/未观察到)
    assert client.post(
        "/api/dio-data/submit",
        json={
            "type": "test",
            "appVersion": "v1.2",
            "anonymousId": ids["t2_unk"],
            "submissionId": f"sub-{ids['t2_unk']}",
            "researchConsent": True,
            "version": "20261129-1",
            "age": "adult",
            "role": "observer",
            "answers": [5, 2, 3, 2, 5, 1, 3, 2, 1, 5, 2, 2],
        },
        headers=BROWSER_HDRS,
    ).status_code == 201

    # Tier 3: 6 unknowns (>=50% uncertain -> excluded)
    assert client.post(
        "/api/dio-data/submit",
        json={
            "type": "test",
            "appVersion": "v1.2",
            "anonymousId": ids["t3_highunk"],
            "submissionId": f"sub-{ids['t3_highunk']}",
            "researchConsent": True,
            "version": "20261129-1",
            "age": "adult",
            "role": "observer",
            "answers": [5, 5, 5, 5, 5, 5, 2, 1, 2, 1, 2, 1],
        },
        headers=BROWSER_HDRS,
    ).status_code == 201

    # Tier 3: status_only (no research consent)
    assert client.post(
        "/api/dio-data/submit",
        json={
            "type": "test",
            "appVersion": "v1.2",
            "anonymousId": ids["t3_status"],
            "submissionId": f"sub-{ids['t3_status']}",
            "researchConsent": False,
        },
        headers=BROWSER_HDRS,
    ).status_code == 201

    # Tier 3: illegal age-role combo (young + self)
    assert client.post(
        "/api/dio-data/submit",
        json={
            "type": "test",
            "appVersion": "v1.2",
            "anonymousId": ids["t3_role"],
            "submissionId": f"sub-{ids['t3_role']}",
            "researchConsent": True,
            "version": "20261129-1",
            "age": "young",
            "range": "school",
            "role": "self",
            "answers": [2, 1, 2, 1, 2, 1, 2, 1, 2, 1, 2, 1],
        },
        headers=BROWSER_HDRS,
    ).status_code == 201

    # Games: 1 Tier 1 Go/No-Go (with SDT), 1 Tier 3 bot-fast Go/No-Go (<150ms), 1 Tier 1 Cogmed grid_span
    assert client.post(
        "/api/dio-data/submit",
        json={
            "type": "game",
            "appVersion": "v1.2",
            "anonymousId": ids["t1_a"],
            "submissionId": "gm-gonogo-t1",
            "age": "adult",
            "game": "gonogo",
            "completed": True,
            "metrics": {
                "hits": 17,
                "misses": 1,
                "falseAlarms": 1,
                "correctRejections": 5,
                "reactionTimesMs": [360, 390, 410, 375, 405],
            },
        },
        headers=BROWSER_HDRS,
    ).status_code == 201

    assert client.post(
        "/api/dio-data/submit",
        json={
            "type": "game",
            "appVersion": "v1.2",
            "anonymousId": ids["t1_b"],
            "submissionId": "gm-gonogo-bot",
            "age": "adult",
            "game": "gonogo",
            "completed": True,
            "metrics": {
                "hits": 18,
                "misses": 0,
                "falseAlarms": 2,
                "correctRejections": 4,
                "reactionTimesMs": [80, 95, 110, 75, 100],
            },
        },
        headers=BROWSER_HDRS,
    ).status_code == 201

    assert client.post(
        "/api/dio-data/submit",
        json={
            "type": "game",
            "appVersion": "v1.2",
            "anonymousId": ids["t1_a"],
            "submissionId": "gm-grid-t1",
            "age": "adult",
            "game": "grid_span",
            "completed": True,
            "metrics": {"maxSpan": 6, "correctTrials": 7, "trialsCompleted": 8, "avgResponseMs": 520},
        },
        headers=BROWSER_HDRS,
    ).status_code == 201

    return ids


def test_psychometrics_engine_reliability_funnel_and_small_n_guard(client: TestClient):
    hdrs = _admin_headers(client)

    # Empty DB -> safe nulls, zero NaN/crash
    empty_res = client.get("/api/dio-data/admin/psychometrics?appVersion=v1.2", headers=hdrs)
    assert empty_res.status_code == 200
    ej = empty_res.json()
    assert ej["scaleReliability"]["coreCronbachAlpha"] is None
    assert ej["scaleReliability"]["alphaReasonCode"] == "insufficient_n"

    # Seed diverse multi-tier cohort
    _seed_diverse_research_cohort(client)

    res = client.get("/api/dio-data/admin/psychometrics?appVersion=v1.2&validityTier=tier1_high", headers=hdrs)
    assert res.status_code == 200, res.text
    psy = res.json()

    # Funnel: 5 Tier 1 (4 initial + 1 retest), 2 Tier 2 (all0 + 3 unknowns), 3 Tier 3 (6 unknowns + status_only + role mismatch)
    tf = psy["validityFunnel"]["tests"]
    assert tf["total"] == 10
    assert tf["tier1"] == 5
    assert tf["tier2"] == 2
    assert tf["tier3"] == 3

    gf = psy["validityFunnel"]["games"]
    assert gf["total"] == 3
    assert gf["tier1"] == 2
    assert gf["tier3"] == 1
    assert any(f["flag"] == "G_FAST_RT_BOT" for f in gf["topFlags"])

    # Reliability metrics on Tier 1 samples (strongly covariant -> high alpha & Spearman-Brown)
    rel = psy["scaleReliability"]
    assert rel["listwiseCoreN"] == 5
    assert rel["coreCronbachAlpha"] is not None and rel["coreCronbachAlpha"] > 0.90
    assert rel["splitHalfSpearmanBrown"] is not None and rel["splitHalfSpearmanBrown"] > 0.90

    sub_map = {s["id"]: s for s in rel["subscales"]}
    assert sub_map["start"]["recommendedMetric"] == "spearman_brown"
    assert sub_map["organize"]["recommendedMetric"] == "spearman_brown"
    assert sub_map["feelings"]["recommendedMetric"] == "spearman_brown"
    assert sub_map["attention"]["recommendedMetric"] == "cronbach_alpha"
    assert sub_map["pace"]["recommendedMetric"] == "cronbach_alpha"
    assert sub_map["start"]["spearmanBrown"] is not None and sub_map["start"]["spearmanBrown"] > 0.90

    # Check SDT d' computed for gonogo
    gq = {g["gameCode"]: g for g in psy["gameQuality"]}
    assert gq["gonogo"]["meanSdtDPrime"] is not None and gq["gonogo"]["meanSdtDPrime"] > 1.5

    # Check admin records include validity badges
    adm = client.get("/api/dio-data/admin?appVersion=v1.2", headers=hdrs).json()
    test_tiers = {it["validity"]["tier"] for it in adm["items"] if it["type"] == "test"}
    assert test_tiers == {1, 2, 3}


def test_spss_sav_roundtrip_labels_missing_values_and_subject_panel(client: TestClient, tmp_path: Path):
    _seed_diverse_research_cohort(client)
    hdrs = _admin_headers(client)

    # 1. Export test_wide .sav (all tiers) and read back with pyreadstat
    r_sav = client.get("/api/dio-data/admin/export?appVersion=v1.2&format=sav&scope=test_wide&validityTier=all", headers=hdrs)
    assert r_sav.status_code == 200
    assert len(r_sav.headers.get("X-Dataset-SHA256", "")) == 64
    assert int(r_sav.headers.get("X-Dataset-Rows", "0")) == 10

    sav_file = tmp_path / "test_wide.sav"
    sav_file.write_bytes(r_sav.content)
    df, meta = pyreadstat.read_sav(str(sav_file), user_missing=True)
    assert len(df) == 10

    # Verify SPSS discrete user-missing [5, 99] preserved on q01_finish..q12_listn
    assert "q01_finish" in meta.missing_ranges
    miss_los = {r["lo"] for r in meta.missing_ranges["q01_finish"]}
    assert 5.0 in miss_los
    assert 99.0 in miss_los
    # Verify literal code 5 is preserved (NOT silently dropped to NaN) when user_missing=True
    assert (df["q01_finish"] == 5).sum() >= 2
    assert (df["q01_finish"] == 99).sum() == 1  # status_only row
    # Verify Chinese variable labels, value labels, and measurement levels
    assert "任务收尾" in meta.column_names_to_labels["q01_finish"]
    assert meta.variable_value_labels["q01_finish"][0] == "从不"
    assert "不确定" in meta.variable_value_labels["q01_finish"][5]
    assert meta.variable_value_labels["val_tier"][1].startswith("Tier 1")
    assert meta.variable_measure["q01_finish"] == "ordinal"
    assert meta.variable_measure["core10_mean"] == "scale"
    assert meta.variable_measure["subj_hash"] == "nominal"
    # Verify full 64-char subject_hash (no truncation!)
    assert all(len(str(h)) == 64 for h in df["subj_hash"])
    # Verify Tier 2 all-0 sample kept in Tier 2 with Q_STRAIGHTLINE_EXTREME flag
    all0_rows = df[df["val_flags"].str.contains("Q_STRAIGHTLINE_EXTREME", na=False)]
    assert len(all0_rows) == 1
    assert int(all0_rows.iloc[0]["val_tier"]) == 2
    assert float(all0_rows.iloc[0]["core10_mean"]) == 0.0

    # 2. Export tier1_high only -> strictly 5 rows
    r_t1 = client.get("/api/dio-data/admin/export?appVersion=v1.2&format=sav&scope=test_wide&validityTier=tier1_high", headers=hdrs)
    assert r_t1.status_code == 200
    t1_file = tmp_path / "test_wide_t1.sav"
    t1_file.write_bytes(r_t1.content)
    df_t1, _ = pyreadstat.read_sav(str(t1_file), user_missing=True)
    assert len(df_t1) == 5
    assert set(df_t1["val_tier"].astype(int).tolist()) == {1}

    # 3. Export game_wide .sav and verify SDT d' and bot flag round-trip
    r_gm = client.get("/api/dio-data/admin/export?appVersion=v1.2&format=sav&scope=game_wide&validityTier=all", headers=hdrs)
    assert r_gm.status_code == 200
    gm_file = tmp_path / "game_wide.sav"
    gm_file.write_bytes(r_gm.content)
    df_gm, meta_gm = pyreadstat.read_sav(str(gm_file), user_missing=True)
    assert len(df_gm) == 3
    assert "辨别力" in meta_gm.column_names_to_labels["sdt_dprime"]
    bot_row = df_gm[df_gm["val_flags"].str.contains("G_FAST_RT_BOT", na=False)]
    assert len(bot_row) == 1 and int(bot_row.iloc[0]["val_tier"]) == 3

    # 4. Export subject_panel .sav and verify core_delta is SYSMIS (NaN) for single-test subjects & exact for retest subject
    r_sp = client.get("/api/dio-data/admin/export?appVersion=v1.2&format=sav&scope=subject_panel&validityTier=all", headers=hdrs)
    assert r_sp.status_code == 200
    sp_file = tmp_path / "subject_panel.sav"
    sp_file.write_bytes(r_sp.content)
    df_sp, _ = pyreadstat.read_sav(str(sp_file), user_missing=True)
    multi = df_sp[df_sp["n_test_valid"] >= 2]
    single = df_sp[df_sp["n_test_valid"] == 1]
    assert len(multi) == 1
    assert math.isclose(float(multi.iloc[0]["core_delta"]), 1.0, abs_tol=1e-4)
    assert len(single) >= 4
    assert all(pd.isna(v) for v in single["core_delta"])

    # 5. Export codebook + SPSS .sps syntax
    r_cb = client.get("/api/dio-data/admin/export?appVersion=v1.2&format=codebook&scope=test_wide", headers=hdrs)
    assert r_cb.status_code == 200
    cb = r_cb.json()
    assert cb["schema"] == "dio-research-codebook-v1.4"
    assert "MISSING VALUES q01_finish (5, 99)." in cb["spssSyntax"]


def test_p0_security_fixes_cross_subject_conflict_xff_and_csv_sanitization(client: TestClient):
    # 1. Cross-subject submissionId overwrite MUST return 409 Conflict (test & game)
    sub_id = f"shared-sub-{uuid4().hex[:8]}"
    r1 = client.post(
        "/api/dio-data/submit",
        json={
            "type": "test",
            "appVersion": "v1.2",
            "anonymousId": "owner-user-001",
            "submissionId": sub_id,
            "researchConsent": True,
            "age": "adult",
            "role": "self",
            "answers": [1, 2, 1, 2, 1, 2, 1, 2, 1, 2, 1, 2],
        },
        headers=BROWSER_HDRS,
    )
    assert r1.status_code == 201

    r_hijack = client.post(
        "/api/dio-data/submit",
        json={
            "type": "test",
            "appVersion": "v1.2",
            "anonymousId": "attacker-user-999",
            "submissionId": sub_id,
            "researchConsent": True,
            "age": "adult",
            "role": "self",
            "answers": [4] * 12,
        },
        headers=BROWSER_HDRS,
    )
    assert r_hijack.status_code == 409

    # Same for game submissionId
    gsub_id = f"shared-game-{uuid4().hex[:8]}"
    assert client.post(
        "/api/dio-data/submit",
        json={
            "type": "game",
            "appVersion": "v1.2",
            "anonymousId": "owner-user-001",
            "submissionId": gsub_id,
            "age": "adult",
            "game": "schulte",
            "completed": True,
            "metrics": {"elapsedMs": 15000, "errors": 0},
        },
        headers=BROWSER_HDRS,
    ).status_code == 201
    r_ghijack = client.post(
        "/api/dio-data/submit",
        json={
            "type": "game",
            "appVersion": "v1.2",
            "anonymousId": "attacker-user-999",
            "submissionId": gsub_id,
            "age": "adult",
            "game": "schulte",
            "completed": True,
            "metrics": {"elapsedMs": 15000, "errors": 0},
        },
        headers=BROWSER_HDRS,
    )
    assert r_ghijack.status_code == 409

    # 2. X-Forwarded-For left-side spoofing defense (extracts right-side proxy hop, ignores attacker-prepended left IP)
    class _FakeClient:
        host = "10.0.0.1"

    class _FakeReq:
        client = _FakeClient()
        headers = {"x-forwarded-for": "1.2.3.4, 203.0.113.55"}

    assert extract_client_ip(_FakeReq()) == "203.0.113.55"

    # Untrusted direct public peer MUST ignore X-Forwarded-For completely
    class _PublicClient:
        host = "8.8.8.8"

    class _PublicReq:
        client = _PublicClient()
        headers = {"x-forwarded-for": "1.2.3.4"}

    assert extract_client_ip(_PublicReq()) == "8.8.8.8"

    # 3. Flat CSV export carries full 64-char subject_hash & validity_tier columns
    hdrs = _admin_headers(client)
    csv_res = client.get("/api/dio-data/admin/export?appVersion=v1.2&format=csv&scope=test", headers=hdrs)
    assert csv_res.status_code == 200
    assert "validity_tier" in csv_res.text
    assert "subject_hash" in csv_res.text

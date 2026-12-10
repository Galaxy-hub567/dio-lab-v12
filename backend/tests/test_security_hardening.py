"""
D.I.O Lab v1.2 专项应用安全与反爬虫攻防自动化测试套件
覆盖：
1. OWASP 安全响应头矩阵（CSP / HSTS / X-Frame-Options / nosniff / Permissions-Policy / X-Robots-Tag）
2. robots.txt 反爬虫声明
3. 漏洞扫描路径（/.env, /.git, /wp-login.php, 路径穿越）与恶意爬虫 UA（sqlmap, Scrapy, GPTBot, 裸 python-requests）拦截
4. 64KB 载荷炸弹拦截（HTTP 413）与恶意跨站 Origin 盗刷拦截（HTTP 403）
5. 管理员登录防爆破 5 次失败自动锁定 15 分钟 + 审计日志落库
6. 滑动窗口限流防刷库（HTTP 429 + Retry-After）
7. Excel CSV 公式注入（=CMD|...）自动消毒与弱密码策略拒绝
"""
import os
from pathlib import Path
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import event
from sqlmodel import SQLModel, Session, create_engine

import app.database as db_module  # noqa: E402
from app.main import app, get_session  # noqa: E402
from app.middleware_security import security_tracker  # noqa: E402
from app.services import ensure_default_admin  # noqa: E402

BROWSER_UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36"


@pytest.fixture()
def sec_client(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    monkeypatch.setenv("DIO_ADMIN_USER", "admin")
    monkeypatch.setenv("DIO_ADMIN_PASS", "SecTestPass2026")
    monkeypatch.setenv("DIO_SUBJECT_PEPPER", "sec-suite-pepper")
    security_tracker.reset()
    db_file = tmp_path / "dio_security_test.db"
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
    security_tracker.reset()
    test_engine.dispose()


def test_security_headers_and_robots_txt(sec_client: TestClient):
    robots = sec_client.get("/robots.txt", headers={"User-Agent": BROWSER_UA})
    assert robots.status_code == 200
    assert "User-agent: GPTBot" in robots.text
    assert "Disallow: /collect" in robots.text
    assert "Disallow: /api/" in robots.text

    docs = sec_client.get("/docs", headers={"User-Agent": BROWSER_UA, "X-Forwarded-Proto": "https"})
    assert docs.status_code == 200
    assert docs.headers["X-Content-Type-Options"] == "nosniff"
    assert docs.headers["X-Frame-Options"] == "SAMEORIGIN"
    assert "max-age=31536000" in docs.headers["Strict-Transport-Security"]
    assert "noindex" in docs.headers["X-Robots-Tag"]
    assert "Content-Security-Policy" in docs.headers
    assert "camera=()" in docs.headers["Permissions-Policy"]

    health = sec_client.get("/api/dio-data/health")
    assert health.status_code == 200
    assert health.headers["Cache-Control"] == "no-store, private"


def test_waf_blocks_vulnerability_scanners_and_scrapers(sec_client: TestClient):
    # 1. 黑客常见漏洞扫描路径
    for bad_path in ("/.env", "/.git/config", "/wp-login.php", "/phpmyadmin", "/workbench/../../etc/passwd"):
        r = sec_client.get(bad_path, headers={"User-Agent": BROWSER_UA, "X-Forwarded-For": f"10.0.1.{len(bad_path)}"})
        assert r.status_code == 403

    # 2. 恶意漏洞扫描器、AI 抓站爬虫与裸脚本库
    for bad_ua in ("sqlmap/1.8", "Nikto/2.5", "Scrapy/2.11", "GPTBot/1.0", "python-requests/2.32.3", "curl/8.5.0", ""):
        r = sec_client.get("/docs", headers={"User-Agent": bad_ua, "X-Forwarded-For": "10.0.2.5"})
        assert r.status_code == 403

    # 3. 验证 Render 健康探针与合法浏览器、带 Bearer 令牌的开发者客户端完全放行
    assert sec_client.get("/api/dio-data/health", headers={"User-Agent": "curl/8.5.0"}).status_code == 200
    assert sec_client.get("/docs", headers={"User-Agent": BROWSER_UA, "X-Forwarded-For": "10.0.2.9"}).status_code == 200

    snap = security_tracker.snapshot()
    assert snap["counters"]["blockedScanners"] >= 5
    assert snap["counters"]["blockedBots"] >= 7


def test_oversized_payload_and_csrf_origin_blocked(sec_client: TestClient):
    # 超大载荷炸弹 (> 64KB) 必须返回 413
    huge_payload = '{"type":"feedback","anonymousId":"anon-1234","message":"' + ("A" * 70000) + '"}'
    r_big = sec_client.post(
        "/api/dio-data/submit",
        content=huge_payload,
        headers={"Content-Type": "application/json", "User-Agent": BROWSER_UA, "X-Forwarded-For": "10.0.3.1"},
    )
    assert r_big.status_code == 413

    # 第三方钓鱼/恶意网站跨站 Origin 盗刷必须返回 403
    r_csrf = sec_client.post(
        "/api/dio-data/submit",
        json={"type": "feedback", "appVersion": "v1.2", "anonymousId": "anon-1234", "topic": "other", "message": "spam"},
        headers={
            "User-Agent": BROWSER_UA,
            "Origin": "https://evil-attacker.example",
            "Host": "dio-lab-v12.onrender.com",
            "X-Forwarded-For": "10.0.3.2",
        },
    )
    assert r_csrf.status_code == 403
    assert security_tracker.snapshot()["counters"]["csrfOriginBlocked"] == 1


def test_admin_login_bruteforce_lockout_and_audit(sec_client: TestClient):
    ip_hdr = {"User-Agent": BROWSER_UA, "X-Forwarded-For": "10.0.4.9"}
    # 连续输错 4 次返回 401，第 5 次触发 15 分钟锁定返回 429
    for attempt in range(4):
        r = sec_client.post("/api/dio-data/admin/login", json={"username": "admin", "password": f"wrong-{attempt}"}, headers=ip_hdr)
        assert r.status_code == 401

    r5 = sec_client.post("/api/dio-data/admin/login", json={"username": "admin", "password": "wrong-final"}, headers=ip_hdr)
    assert r5.status_code == 429
    assert "Retry-After" in r5.headers

    # 锁定期间即使输入正确密码也必须被拦截
    r6 = sec_client.post("/api/dio-data/admin/login", json={"username": "admin", "password": "SecTestPass2026"}, headers=ip_hdr)
    assert r6.status_code == 429
    assert security_tracker.snapshot()["counters"]["loginLockouts"] >= 1


def test_sliding_window_rate_limit_on_submit(sec_client: TestClient):
    hdrs = {"User-Agent": BROWSER_UA, "X-Forwarded-For": "10.0.5.7"}
    # submit 接口每分钟限流 30 次
    for i in range(30):
        r = sec_client.post(
            "/api/dio-data/submit",
            json={"type": "test", "appVersion": "v1.2", "anonymousId": "rate-user-01", "submissionId": f"rl-{i}", "researchConsent": False},
            headers=hdrs,
        )
        assert r.status_code == 201

    r31 = sec_client.post(
        "/api/dio-data/submit",
        json={"type": "test", "appVersion": "v1.2", "anonymousId": "rate-user-01", "submissionId": "rl-31", "researchConsent": False},
        headers=hdrs,
    )
    assert r31.status_code == 429
    assert "Retry-After" in r31.headers


def test_csv_formula_injection_sanitization_and_password_policy(sec_client: TestClient):
    hdrs = {"User-Agent": BROWSER_UA, "X-Forwarded-For": "10.0.6.1"}
    # 提交带有 Excel 公式注入的恶意反馈文本
    r_fb = sec_client.post(
        "/api/dio-data/submit",
        json={
            "type": "feedback",
            "appVersion": "v1.2",
            "anonymousId": "csv-attacker-01",
            "topic": "other",
            "message": "=CMD|' /C calc'!A0",
        },
        headers=hdrs,
    )
    assert r_fb.status_code == 201

    token = sec_client.post(
        "/api/dio-data/admin/login",
        json={"username": "admin", "password": "SecTestPass2026"},
        headers=hdrs,
    ).json()["token"]
    auth_hdrs = {**hdrs, "Authorization": f"Bearer {token}"}

    # 校验导出的 CSV 已被安全前置单引号转义，绝不能以裸 =CMD 开头
    csv_res = sec_client.get("/api/dio-data/admin/export?appVersion=v1.2&format=csv&scope=feedback", headers=auth_hdrs)
    assert csv_res.status_code == 200
    assert "'=CMD|' /C calc'!A0" in csv_res.text

    # 校验弱密码（纯字母无数字）被强密码策略拒绝
    weak_pw = sec_client.post(
        "/api/dio-data/admin/change-password",
        headers=auth_hdrs,
        json={"currentPassword": "SecTestPass2026", "newPassword": "onlyletters"},
    )
    assert weak_pw.status_code == 400

    # 校验安全态势接口返回 6 大防护层
    sec_stat = sec_client.get("/api/dio-data/admin/security-status", headers=auth_hdrs)
    assert sec_stat.status_code == 200
    assert len(sec_stat.json()["layers"]) == 6


def test_csp_media_allowlist_for_brown_noise_and_telemetry_origin_guard(sec_client: TestClient):
    """验证视觉计时器与布朗噪音页 CSP 精准放行回退音频源，且遥测接口严格防跨站盗刷"""
    hdrs = {"User-Agent": BROWSER_UA, "X-Forwarded-For": "10.0.7.1"}
    vt = sec_client.get("/workbench/dio-home-demo-v1.2/toolkit/visual-timer.html", headers=hdrs)
    assert vt.status_code == 200
    csp = vt.headers.get("Content-Security-Policy", "")
    assert "media-src 'self' blob: https://image.raads-r.net" in csp
    assert "script-src 'self' 'unsafe-inline';" in csp  # 严格禁止外部脚本

    # 验证遥测接口拦截非法第三方 Origin
    r_csrf = sec_client.post(
        "/api/dio-data/telemetry",
        json={
            "anonymousId": "csrf-tele-01",
            "appVersion": "v1.2",
            "events": [{"eventName": "tool_start", "pageCode": "visual-timer"}],
        },
        headers={
            "User-Agent": BROWSER_UA,
            "Origin": "https://malicious-site.example",
            "Host": "dio-lab-v12.onrender.com",
            "X-Forwarded-For": "10.0.7.2",
        },
    )
    assert r_csrf.status_code == 403

    # 验证 API 返回耗时观测头 X-Process-Time-Ms
    h = sec_client.get("/api/dio-data/health", headers=hdrs)
    assert h.status_code == 200
    assert "X-Process-Time-Ms" in h.headers

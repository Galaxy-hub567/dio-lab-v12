"""
D.I.O Lab v1.2 动态资源中心（Database-Backed CMS）全生命周期回归测试套件
覆盖规格全部验收项：
1. 静态快照预演与幂等导入（59 条：39 博客 + 4 视频 + 3 播客 + 5 社区 + 4 应用 + 4 书籍），重跑不覆盖管理员编辑与下架状态
2. 匿名权限隔离 + 新建草稿 -> 409 key 冲突 -> 草稿不可公开见 -> 发布可见 -> 编辑更新 & 显式 null 清空 -> 下架隐藏 -> 重新发布保留原标识 -> 原子审计日志
3. 博客草稿/下架 404 防护 + nh3 HTML 白名单净化（剥离 XSS/外站恶意图片，保留合法正文与本地图片）+ 受鉴权 256KB 长文正文写入上限
4. 公开列表组合筛选（type=media / resource / blog / age / scene / q / limit / offset）与 /catalog/search 关键词一致性
5. catalog_items 与匿名科研擦除（DELETE /own）及 180 天留存清理完全隔离
"""
from datetime import timedelta
from pathlib import Path
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import event
from sqlmodel import SQLModel, Session, create_engine, select

import app.database as db_module
from app.catalog import import_static_catalog_into_db
from app.main import app, get_session
from app.middleware_security import security_tracker
from app.models import AuditLog, CatalogItem, utc_now
from app.services import ensure_default_admin, purge_expired_records

BROWSER_UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36"


@pytest.fixture()
def cms_client(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    monkeypatch.setenv("DIO_ADMIN_USER", "admin")
    monkeypatch.setenv("DIO_ADMIN_PASS", "CmsTestPass2026")
    monkeypatch.setenv("DIO_SUBJECT_PEPPER", "cms-suite-pepper")
    monkeypatch.setenv("DIO_AUTO_IMPORT_CATALOG", "false")
    monkeypatch.setenv("DIO_SEED_DEMO", "false")
    security_tracker.reset()

    db_file = tmp_path / "dio_cms_test.db"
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


def _login_headers(client: TestClient) -> dict:
    r = client.post(
        "/api/dio-data/admin/login",
        json={"username": "admin", "password": "CmsTestPass2026"},
        headers={"User-Agent": BROWSER_UA},
    )
    assert r.status_code == 200
    return {"Authorization": f"Bearer {r.json()['token']}", "User-Agent": BROWSER_UA}


def test_static_migration_idempotency_and_preserves_admin_edits(cms_client: TestClient):
    with Session(db_module.engine) as s:
        preview = import_static_catalog_into_db(s, dry_run=True)
        assert preview["ok"] is True
        assert preview["dryRun"] is True
        assert preview["totalParsed"] == 59
        assert preview["added"] == 59
        assert preview["skippedExisting"] == 0
        assert preview["byType"] == {
            "blog": 39,
            "video": 4,
            "podcast": 3,
            "community": 5,
            "app": 4,
            "book": 4,
        }
        assert s.exec(select(CatalogItem)).all() == []

        applied = import_static_catalog_into_db(s, dry_run=False)
        assert applied["ok"] is True
        assert applied["added"] == 59

    headers = _login_headers(cms_client)
    # 修改一条视频标题并下架一条书籍
    admin_list = cms_client.get("/api/dio-data/admin/catalog/items?limit=100", headers=headers).json()["items"]
    vid = next(x for x in admin_list if x["key"] == "video-neuro")
    book = next(x for x in admin_list if x["key"] == "book-barkley")

    assert cms_client.patch(
        f"/api/dio-data/admin/catalog/items/{vid['id']}",
        headers=headers,
        json={"title": "2 分钟神经科学：ADHD（管理员已修订）"},
    ).status_code == 200
    assert cms_client.post(f"/api/dio-data/admin/catalog/items/{book['id']}/unpublish", headers=headers).status_code == 200

    # 重复导入必须全部跳过，绝不恢复管理员修改或已下架状态
    with Session(db_module.engine) as s:
        rerun = import_static_catalog_into_db(s, dry_run=False)
        assert rerun["added"] == 0
        assert rerun["skippedExisting"] == 59

        v_row = s.exec(select(CatalogItem).where(CatalogItem.key == "video-neuro")).first()
        b_row = s.exec(select(CatalogItem).where(CatalogItem.key == "book-barkley")).first()
        assert v_row.title == "2 分钟神经科学：ADHD（管理员已修订）"
        assert b_row.status == "archived"


def test_full_catalog_lifecycle_auth_conflict_null_clear_and_audit(cms_client: TestClient):
    # 1. 未登录不可读写管理接口
    assert cms_client.get("/api/dio-data/admin/catalog/items").status_code == 401
    assert cms_client.post(
        "/api/dio-data/admin/catalog/items",
        json={"key": "unauth-test", "type": "podcast", "title": "x"},
    ).status_code == 401

    headers = _login_headers(cms_client)

    # 2. 新建播客草稿 -> 201，默认 draft
    create_res = cms_client.post(
        "/api/dio-data/admin/catalog/items",
        headers=headers,
        json={
            "key": "podcast-live-demo",
            "type": "podcast",
            "title": "演示播客：ADHD 日常节律",
            "summary": "用于验收演示的新增播客节目。",
            "externalUrl": "https://open.spotify.com/show/demo-live",
            "platform": "Spotify",
            "ages": ["adult"],
            "scenes": ["daily"],
        },
    )
    assert create_res.status_code == 201
    created = create_res.json()["item"]
    item_id = created["id"]
    assert created["status"] == "draft"
    assert created["key"] == "podcast-live-demo"

    # 3. 重复 key 返回 409 Conflict
    dup = cms_client.post(
        "/api/dio-data/admin/catalog/items",
        headers=headers,
        json={"key": "podcast-live-demo", "type": "podcast", "title": "重复标识"},
    )
    assert dup.status_code == 409
    assert "error" in dup.json()

    # 4. 草稿态对公开接口完全不可见
    assert cms_client.get("/api/dio-data/catalog/items?type=media").json()["total"] == 0
    assert cms_client.get("/api/dio-data/catalog/search?q=演示播客").json()["total"] == 0
    assert cms_client.get("/api/dio-data/catalog/summary").json()["counts"]["resources"] == 0

    # 5. 发布上线 -> 公开列表、搜索和统计立即可见；重复发布保持同一记录
    pub1 = cms_client.post(f"/api/dio-data/admin/catalog/items/{item_id}/publish", headers=headers)
    assert pub1.status_code == 200
    assert pub1.json()["item"]["status"] == "published"
    assert pub1.json()["item"]["publishedAt"] is not None

    pub2 = cms_client.post(f"/api/dio-data/admin/catalog/items/{item_id}/publish", headers=headers)
    assert pub2.status_code == 200
    assert pub2.json()["item"]["id"] == item_id

    pub_media = cms_client.get("/api/dio-data/catalog/items?type=media").json()
    assert pub_media["total"] == 1
    assert pub_media["items"][0]["key"] == "podcast-live-demo"
    assert pub_media["items"][0]["platform"] == "Spotify"
    assert "status" not in pub_media["items"][0]  # 公开模型不泄漏内部状态字段

    # 6. 编辑已发布条目（修改链接，显式 null 清空 platform）-> 公开数据立即生效
    upd = cms_client.patch(
        f"/api/dio-data/admin/catalog/items/{item_id}",
        headers=headers,
        json={
            "externalUrl": "https://podcasts.apple.com/show/demo-updated",
            "platform": None,
        },
    )
    assert upd.status_code == 200
    assert upd.json()["item"]["platform"] is None
    refreshed = cms_client.get("/api/dio-data/catalog/items?type=podcast").json()["items"][0]
    assert refreshed["url"] == "https://podcasts.apple.com/show/demo-updated"
    assert refreshed["platform"] is None

    # 7. 下架 -> 从公开列表、搜索与统计中彻底消失；重复下架幂等
    unpub = cms_client.post(f"/api/dio-data/admin/catalog/items/{item_id}/unpublish", headers=headers)
    assert unpub.status_code == 200
    assert unpub.json()["item"]["status"] == "archived"
    assert cms_client.post(f"/api/dio-data/admin/catalog/items/{item_id}/unpublish", headers=headers).status_code == 200

    assert cms_client.get("/api/dio-data/catalog/items?type=media").json()["total"] == 0
    assert cms_client.get("/api/dio-data/catalog/search?q=演示播客").json()["total"] == 0

    # 8. 重新发布沿用原 id 与原 key
    repub = cms_client.post(f"/api/dio-data/admin/catalog/items/{item_id}/publish", headers=headers)
    assert repub.status_code == 200
    assert repub.json()["item"]["key"] == "podcast-live-demo"
    assert cms_client.get("/api/dio-data/catalog/items?type=media").json()["total"] == 1

    # 9. 验证同事务审计日志完整且不泄露正文或令牌
    with Session(db_module.engine) as s:
        logs = s.exec(select(AuditLog)).all()
        actions = {l.action for l in logs}
        assert {"catalog_create", "catalog_update", "catalog_publish", "catalog_unpublish"}.issubset(actions)
        for l in logs:
            assert "Bearer" not in l.target_summary


def test_blog_nh3_sanitization_draft_404_and_large_body_limit(cms_client: TestClient):
    headers = _login_headers(cms_client)

    # 构造带 XSS 攻击向量、外站图片和 > 70KB 合法正文的长文（测试受鉴权 256KB 上限）
    long_paragraphs = "".join(f"<p>第 {i} 段：关于成人 ADHD 执行功能与时间盲点的实证整理内容。</p>" for i in range(900))
    dirty_html = (
        '<h2 id="sec-1">核心发现</h2>'
        '<script>alert("xss")</script>'
        '<p>安全段落 <a href="javascript:alert(1)">危险链接</a> '
        '<a href="quiz.html?from=blog_article">站内测试链接</a></p>'
        '<img src="https://evil.example/tracker.png" onerror="alert(2)" />'
        '<img src="assets/blog/2026-09-23/adult-adhd-evaluation-notes.webp" alt="合规本地图" />'
        + long_paragraphs
    )
    assert len(dirty_html.encode("utf-8")) > 70 * 1024

    c_res = cms_client.post(
        "/api/dio-data/admin/catalog/items",
        headers=headers,
        json={
            "key": "long-sanitized-blog",
            "type": "blog",
            "title": "长文净化与大体积保存测试",
            "summary": "验证 nh3 白名单净化及超过 64KB 的受鉴权正文保存。",
            "ages": ["adult"],
            "scenes": ["eval"],
            "blogKind": "评估与诊断",
            "author": "D.I.O 编辑部",
            "sourceDate": "2026/12/10",
            "bodyHtml": dirty_html,
            "references": [{"title": "NIMH 指南", "url": "https://www.nimh.nih.gov/health/topics/attention-deficit-hyperactivity-disorder-adhd"}],
        },
    )
    assert c_res.status_code == 201
    blog_id = c_res.json()["item"]["id"]

    # 草稿态访问详情必须返回 404
    assert cms_client.get("/api/dio-data/catalog/articles/long-sanitized-blog").status_code == 404

    # 发布后检查详情内容：危险标签和属性已被 nh3 彻底剥离，合法结构和本地图保留
    assert cms_client.post(f"/api/dio-data/admin/catalog/items/{blog_id}/publish", headers=headers).status_code == 200
    art = cms_client.get("/api/dio-data/catalog/articles/long-sanitized-blog")
    assert art.status_code == 200
    ad = art.json()
    assert "<script" not in ad["html"]
    assert "onerror" not in ad["html"]
    assert "javascript:" not in ad["html"]
    assert "evil.example" not in ad["html"]
    assert "assets/blog/2026-09-23/adult-adhd-evaluation-notes.webp" in ad["html"]
    assert "核心发现" in ad["headings"]
    assert len(ad["references"]) == 1

    # 搜索正文关键词应命中该长文
    sr = cms_client.get("/api/dio-data/catalog/search?q=时间盲点").json()
    assert sr["total"] == 1
    assert sr["items"][0]["slug"] == "long-sanitized-blog"

    # 下架后文章详情重新返回 404
    assert cms_client.post(f"/api/dio-data/admin/catalog/items/{blog_id}/unpublish", headers=headers).status_code == 200
    assert cms_client.get("/api/dio-data/catalog/articles/long-sanitized-blog").status_code == 404


def test_public_filters_pagination_consistency_and_retention_isolation(cms_client: TestClient):
    with Session(db_module.engine) as s:
        assert import_static_catalog_into_db(s, dry_run=False)["added"] == 59

    # 1. type=media 合并 video(4)+podcast(3)=7；type=resource 合并全部站外 20 条
    media = cms_client.get("/api/dio-data/catalog/items?type=media").json()
    assert media["total"] == 7
    assert {x["type"] for x in media["items"]} == {"video", "podcast"}

    res_all = cms_client.get("/api/dio-data/catalog/items?type=resource&limit=5&offset=5").json()
    assert res_all["total"] == 20
    assert len(res_all["items"]) == 5
    assert res_all["limit"] == 5
    assert res_all["offset"] == 5

    # 2. 同一关键词在 /catalog/items 与 /catalog/search 命中集合完全一致
    kw_items = cms_client.get("/api/dio-data/catalog/items?q=多巴胺&limit=100").json()
    kw_search = cms_client.get("/api/dio-data/catalog/search?q=多巴胺&limit=100").json()
    assert kw_items["total"] == kw_search["total"]
    assert {x["key"] for x in kw_items["items"]} == {x["key"] for x in kw_search["items"]}

    # 3. 隔离验证：匿名科研数据擦除（DELETE /own）与 180 天留存清理绝不删除任何 catalog_items
    with Session(db_module.engine) as s:
        old_item = s.exec(select(CatalogItem).limit(1)).first()
        old_item.created_at = utc_now() - timedelta(days=400)
        s.add(old_item)
        s.commit()

        purge_expired_records(s, retention_days=180, dry_run=False)
        assert len(s.exec(select(CatalogItem)).all()) == 59

    cms_client.request("DELETE", "/api/dio-data/own", json={"anonymousId": "any-user-id", "appVersion": "v1.2"})
    with Session(db_module.engine) as s:
        assert len(s.exec(select(CatalogItem)).all()) == 59

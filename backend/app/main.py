"""
D.I.O Lab v1.2 后端主入口（FastAPI · 顶级全栈与数据库治理版）
100% 向下兼容 v1.2 全部客户端接口，并扩展科研统计分析、反馈工单流、UTF-8 BOM CSV/JSON 导出、
批量管理、180 天治理控制台、密码轮换、会话注销、审计日志以及定制化 /docs 与 /reference 文档中心。
"""
import json
import os
from contextlib import asynccontextmanager
from datetime import timedelta
from pathlib import Path
from typing import Literal, Optional
from uuid import uuid4

from dotenv import load_dotenv
from fastapi import Body, Depends, FastAPI, Query, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import FileResponse, HTMLResponse, JSONResponse, PlainTextResponse, RedirectResponse, Response
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from fastapi.staticfiles import StaticFiles
from sqlmodel import Session, delete, func, select

from . import database as db
from .catalog import (
    CatalogServiceError,
    create_catalog_item,
    ensure_catalog_bootstrapped_if_empty,
    get_admin_catalog_item,
    get_article_detail,
    get_catalog_summary,
    list_admin_catalog_items,
    list_public_catalog_items,
    publish_catalog_item,
    search_catalog,
    unpublish_catalog_item,
    update_catalog_item,
)
from .database import get_db_dialect_name, get_session, init_db, measure_db_latency_ms
from .docs_ui import render_branded_swagger_html, render_scalar_reference_html
from .middleware_security import (
    ROBOTS_TXT_CONTENT,
    DioSecurityMiddleware,
    extract_client_ip,
    security_tracker,
)
from .game_registry import (
    GameRegistryError,
    compute_dynamic_game_result,
    create_game_definition,
    ensure_games_bootstrapped_if_empty,
    export_games_pack,
    get_public_game,
    import_games_pack,
    list_admin_games,
    list_public_games,
    set_game_status,
    update_game_definition,
)
from .models import (
    AdminBatchDeleteRequest,
    AdminCatalogCreateRequest,
    AdminCatalogUpdateRequest,
    AdminDeleteRecordRequest,
    AdminFeedbackUpdateRequest,
    AdminGameCreateRequest,
    AdminGameImportRequest,
    AdminGameUpdateRequest,
    AdminLoginRequest,
    AdminPasswordChangeRequest,
    AdminSession,
    AdminUser,
    AnonymousSubject,
    AuditLog,
    CatalogItem,
    FeedbackMessage,
    GameDefinition,
    GameRecord,
    InteractionEvent,
    OwnDataRequest,
    RecordType,
    SubmitRecordRequest,
    TelemetryBatchRequest,
    TestSubmission,
    utc_now,
)
from .psychometrics import (
    build_research_codebook,
    compute_psychometrics_report,
    export_spss_sav_bytes,
    export_wide_csv,
)
from .security import (
    dummy_verify_password,
    generate_admin_token,
    hash_anonymous_id,
    hash_password,
    hash_token,
    sanitize_text_input,
    validate_password_strength,
    verify_password,
)
from .services import (
    build_analytics_dashboard,
    build_game_difficulty_and_metrics,
    ensure_default_admin,
    ensure_demo_seed_if_enabled,
    export_records_csv,
    get_version_breakdown,
    purge_expired_records,
    record_audit_log,
    serialize_feedback_record,
    serialize_game_record,
    serialize_telemetry_event,
    serialize_test_record,
    upsert_subject,
)

load_dotenv()
FRONTEND_ROOT = Path(__file__).resolve().parent.parent.parent / "frontend"

OPENAPI_TAGS = [
    {
        "name": "1. 系统观测与健康检查",
        "description": "检测服务存活状态、数据库引擎类型（PostgreSQL / SQLite WAL）、实时往返时延与核心表统计。",
    },
    {
        "name": "2. 客户端匿名采集与隐私权",
        "description": "严格兼容 D.I.O Lab v1.2 前台（`dio-collection.js` / `quiz.js` / `privacy.html`），采用 HMAC-SHA256 单向脱敏与幂等防重入库。",
    },
    {
        "name": "3. 管理员认证与安全会话",
        "description": "基于 PBKDF2-HMAC-SHA256（20 万轮加盐哈希）与 12 小时 Bearer 会话令牌，支持主动注销与在线改密。",
    },
    {
        "name": "4. 数据分析、导出与治理后台",
        "description": "支撑 `/collect` 交互式数据管理台：实时多维科研分析、筛选检索、反馈工单处理、UTF-8 BOM CSV/JSON 导出、批量删除、180 天清理与审计日志。",
    },
    {
        "name": "5. 动态资源中心与全文检索（Content Catalog）",
        "description": "由数据库 `catalog_items` 实时驱动的公开资源列表、博客全文检索、单篇详情，以及管理员新建、编辑、发布与下架内容管理接口。",
    },
    {
        "name": "6. 认知训练游戏库与动态导入（Cogmed × Lumosity）",
        "description": "参考 Cogmed（自适应工作记忆）与 Lumosity（注意过滤 / 极速匹配 / 规则切换）打造的数据库驱动游戏引擎，支持管理员通过 JSON 包或预置扩展包动态导入新游戏并即时在 `/workbench/dio-home-demo-v1.2/game/cog-lab.html` 试玩与入库。",
    },
]

SUBMIT_OPENAPI_EXAMPLES = {
    "test_research": {
        "summary": "① 自测答卷（同意匿名上传用于研究）",
        "value": {
            "type": "test",
            "appVersion": "v1.2",
            "anonymousId": "550e8400-e29b-41d4-a716-446655440000",
            "researchConsent": True,
            "submissionId": "demo-sub-adult-001",
            "version": "20261129-1",
            "age": "adult",
            "role": "self",
            "answers": [3, 2, 3, 2, 1, 3, 2, 2, 3, 1, 2, 2],
        },
    },
    "test_status_only": {
        "summary": "② 自测状态（用户选择不上传答案）",
        "value": {
            "type": "test",
            "appVersion": "v1.2",
            "anonymousId": "550e8400-e29b-41d4-a716-446655440000",
            "researchConsent": False,
            "submissionId": "demo-sub-status-002",
        },
    },
    "game_gonogo": {
        "summary": "③ 专注小游戏成绩（红绿灯反应，后端自动算正确率与均反应时）",
        "value": {
            "type": "game",
            "appVersion": "v1.2",
            "anonymousId": "550e8400-e29b-41d4-a716-446655440000",
            "submissionId": "demo-game-gonogo-001",
            "age": "adult",
            "game": "gonogo",
            "completed": True,
            "metrics": {
                "hits": 17,
                "misses": 1,
                "falseAlarms": 1,
                "correctRejections": 5,
                "reactionTimesMs": [368, 402, 385, 419, 390],
            },
        },
    },
    "feedback": {
        "summary": "④ 站内匿名反馈（零 PII）",
        "value": {
            "type": "feedback",
            "appVersion": "v1.2",
            "anonymousId": "550e8400-e29b-41d4-a716-446655440000",
            "topic": "resource",
            "message": "建议补充更多面向高校大学生的专注时间管理案例。",
        },
    },
}

bearer_scheme = HTTPBearer(auto_error=False, description="管理员登录后获得的 Bearer Token（格式：直接填 token 值即可）")


class DioApiError(Exception):
    """返回符合 v1.2 前端约定的 {"error": "..."} JSON 错误响应"""
    def __init__(self, status_code: int, message: str):
        self.status_code = status_code
        self.message = message


@asynccontextmanager
async def lifespan(_app: FastAPI):
    init_db()
    with Session(db.engine) as session:
        ensure_default_admin(session)
        ensure_games_bootstrapped_if_empty(session)
        ensure_demo_seed_if_enabled(session)
        auto_cat = os.getenv("DIO_AUTO_IMPORT_CATALOG", "").strip().lower()
        if auto_cat in ("1", "true", "yes") or (
            auto_cat == "" and os.getenv("DIO_SEED_DEMO", "false").strip().lower() in ("1", "true", "yes")
        ):
            ensure_catalog_bootstrapped_if_empty(session)
        purge_expired_records(session)
    yield


app = FastAPI(
    title="D.I.O Lab v1.4 Psychometrics, SPSS Research & Cognitive Platform API",
    version="1.4.0",
    description=(
        "D.I.O Lab（Development, Improvement, Optimize）中文 ADHD 非诊断性日常注意力行为自评参考、动态资源中心与认知训练平台后端接口服务。\n\n"
        "- **科研级心理测量与原生 SPSS (.sav) 导出（v1.4.0）**：内置三层效度标定（Tier 1 核心 / Tier 2 敏感性复核 / Tier 3 排除）、Cronbach's α / Spearman-Brown / r_it / 信号检测论 d' 与 c，一键导出含中文变量标签、值标签及离散用户缺失值（`5=不确定`）的原生 SPSS `.sav` 宽表。\n"
        "- **数据库驱动动态内容中心与认知游戏库**：10 张规范化核心表，支持管理员在线管理资源文章与 Cogmed × Lumosity 认知游戏包。\n"
        "- **隐私优先架构**：所有匿名主体经 `HMAC-SHA256` 单向加盐脱敏，零 PII，支持自助一键擦除与 180 天自动清理。\n"
        "- **纵深安全与可追溯审计**：防伪造反代 IP 解析、跨主体幂等防覆写、CSV 公式注入全列消毒、`nh3` 白名单净化与不可变审计日志。"
    ),
    openapi_tags=OPENAPI_TAGS,
    docs_url=None,
    redoc_url=None,
    lifespan=lifespan,
)

# 启用 GZip 传输压缩（将 478KB blog-posts.js 与 JSON 响应压缩约 75%，显著提升公网加载速度）
app.add_middleware(GZipMiddleware, minimum_size=500)

_extra_origins = [x.strip() for x in os.getenv("CORS_ORIGINS", "").split(",") if x.strip()]
app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://127.0.0.1:8000",
        "http://localhost:8000",
        "http://127.0.0.1:5173",
        "http://localhost:5173",
        *_extra_origins,
    ],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)
# 注册全站纵深安全防护中间件（最外层拦截扫描器、恶意爬虫、超限流量与超大载荷，并下发 OWASP 安全头）
app.add_middleware(DioSecurityMiddleware)


@app.exception_handler(DioApiError)
async def _handle_dio_error(_req: Request, exc: DioApiError):
    return JSONResponse(status_code=exc.status_code, content={"error": exc.message, "detail": exc.message})


@app.exception_handler(CatalogServiceError)
async def _handle_catalog_error(_req: Request, exc: CatalogServiceError):
    return JSONResponse(status_code=exc.status_code, content={"error": exc.message, "detail": exc.message})


@app.exception_handler(GameRegistryError)
async def _handle_game_registry_error(_req: Request, exc: GameRegistryError):
    return JSONResponse(status_code=exc.status_code, content={"error": exc.message, "detail": exc.message})


@app.exception_handler(RequestValidationError)
async def _handle_validation_error(_req: Request, exc: RequestValidationError):
    return JSONResponse(
        status_code=400,
        content={"error": "请求数据格式不正确，请检查填写内容。", "detail": exc.errors()},
    )


def _client_ip(request: Request) -> str:
    return extract_client_ip(request)


def require_admin_context(
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(bearer_scheme),
    session: Session = Depends(get_session),
) -> tuple[AdminUser, AdminSession]:
    if not credentials or not credentials.credentials.strip():
        raise DioApiError(401, "需要管理员登录")
    raw_token = credentials.credentials.strip()
    t_hash = hash_token(raw_token)
    adm_sess = session.get(AdminSession, t_hash)
    if not adm_sess:
        raise DioApiError(401, "登录已失效，请重新登录")

    exp = adm_sess.expires_at if adm_sess.expires_at.tzinfo else adm_sess.expires_at.replace(tzinfo=utc_now().tzinfo)
    if utc_now() >= exp:
        session.delete(adm_sess)
        session.commit()
        raise DioApiError(401, "登录已过期，请重新登录")

    admin = session.get(AdminUser, adm_sess.admin_id)
    if not admin:
        raise DioApiError(401, "管理员账号不存在")
    return admin, adm_sess


def require_admin_user(ctx: tuple[AdminUser, AdminSession] = Depends(require_admin_context)) -> AdminUser:
    return ctx[0]


# =====================================================================
# 反爬虫策略 robots.txt 与定制化 API 文档入口（/docs 与 /reference）
# =====================================================================

@app.get("/robots.txt", include_in_schema=False)
def robots_txt():
    return PlainTextResponse(content=ROBOTS_TXT_CONTENT, media_type="text/plain; charset=utf-8")


@app.get("/docs", include_in_schema=False)
def custom_swagger_docs():
    if os.getenv("DIO_ENABLE_DOCS", "true").lower() not in ("1", "true", "yes"):
        raise DioApiError(404, "文档入口已在生产环境关闭")
    return render_branded_swagger_html()


@app.get("/reference", include_in_schema=False)
def custom_scalar_reference():
    if os.getenv("DIO_ENABLE_DOCS", "true").lower() not in ("1", "true", "yes"):
        raise DioApiError(404, "文档入口已在生产环境关闭")
    return render_scalar_reference_html()


# =====================================================================
# 1. 系统观测与健康检查
# =====================================================================

@app.get(
    "/api/dio-data/health",
    tags=["1. 系统观测与健康检查"],
    summary="服务健康状态与数据库实时探针",
    description="返回后端版本、当前数据库方言（PostgreSQL / SQLite WAL）、实时往返时延（ms）及各核心业务表行数，供云平台健康探针与管理后台状态灯使用。",
)
def health_check(session: Session = Depends(get_session)):
    latency_ms = measure_db_latency_ms(session)
    subjects = session.exec(select(func.count()).select_from(AnonymousSubject)).one()
    tests = session.exec(select(func.count()).select_from(TestSubmission)).one()
    games = session.exec(select(func.count()).select_from(GameRecord)).one()
    feedbacks = session.exec(select(func.count()).select_from(FeedbackMessage)).one()
    events = session.exec(select(func.count()).select_from(InteractionEvent)).one()
    catalog_total = session.exec(select(func.count()).select_from(CatalogItem)).one()
    game_def_total = session.exec(select(func.count()).select_from(GameDefinition)).one()
    audit_count = session.exec(select(func.count()).select_from(AuditLog)).one()
    catalog_counts = get_catalog_summary(session)["counts"]
    noise_dir = FRONTEND_ROOT / "workbench" / "dio-home-demo-v1.2" / "assets" / "noise"
    noise_tracks = len(list(noise_dir.glob("*.mp3"))) if noise_dir.is_dir() else 0
    return {
        "ok": True,
        "service": "dio-v1.2-backend",
        "version": "1.4.0",
        "appVersion": "v1.2",
        "supportedAppVersions": ["v1.2", "v1.1"],
        "database": {
            "dialect": get_db_dialect_name(session.get_bind()),
            "latencyMs": latency_ms,
            "retentionDays": int(os.getenv("DIO_RETENTION_DAYS", "180")),
            "tableCount": 10,
        },
        "counts": {
            "subjects": subjects,
            "tests": tests,
            "games": games,
            "feedbacks": feedbacks,
            "interactionEvents": events,
            "catalogItems": catalog_total,
            "gameDefinitions": game_def_total,
            "auditLogs": audit_count,
        },
        "versionCounts": get_version_breakdown(session),
        "catalog": catalog_counts,
        "assets": {
            "brownNoiseTracks": noise_tracks,
            "designSystemMounted": (FRONTEND_ROOT / "dio" / "ui" / "index.html").is_file(),
            "v11ArchiveMounted": (FRONTEND_ROOT / "workbench" / "dio-home-demo-v1.1" / "index.html").is_file(),
        },
        "serverTimeUtc": utc_now().isoformat().replace("+00:00", "Z"),
    }


@app.get(
    "/api/workbench/config",
    tags=["1. 系统观测与健康检查"],
    summary="工作台多版本导航配置（兼容前端工作台入口）",
    description="返回 D.I.O Lab 当前版（v1.2）、历史归档版（v1.1）、视觉设计系统（/dio/ui/）与 API 文档中心的结构化导航配置。",
)
def workbench_config(session: Session = Depends(get_session)):
    return {
        "ok": True,
        "service": "dio-v1.2-backend",
        "version": "1.4.0",
        "projects": [
            {
                "id": "dio-v1.2",
                "group": "D.I.O 当前版 (v1.2)",
                "name": "D.I.O 网页 · v1.2",
                "url": "/workbench/dio-home-demo-v1.2/",
                "appVersion": "v1.2",
                "status": "current",
            },
            {
                "id": "dio-v1.2-collect",
                "group": "D.I.O 当前版 (v1.2)",
                "name": "D.I.O 数据管理与动态资源后台 · v1.2",
                "url": "/workbench/dio-home-demo-v1.2/collect.html",
                "appVersion": "v1.2",
                "status": "admin",
            },
            {
                "id": "dio-cog-lab",
                "group": "D.I.O 当前版 (v1.2)",
                "name": "Cogmed × Lumosity 认知训练实验室（动态游戏引擎）",
                "url": "/workbench/dio-home-demo-v1.2/game/cog-lab.html",
                "appVersion": "v1.2",
                "status": "cognitive_lab",
            },
            {
                "id": "dio-ui",
                "group": "D.I.O 当前版 (v1.2)",
                "name": "D.I.O 设计系统 (v1.1 UI Tokens)",
                "url": "/dio/ui/",
                "status": "design_system",
            },
            {
                "id": "dio-v1.1",
                "group": "D.I.O 版本归档 (v1.1)",
                "name": "D.I.O 网页 · v1.1（历史归档）",
                "url": "/workbench/dio-home-demo-v1.1/",
                "appVersion": "v1.1",
                "status": "archive",
            },
            {
                "id": "dio-v1.1-collect",
                "group": "D.I.O 版本归档 (v1.1)",
                "name": "D.I.O 数据管理 · v1.1",
                "url": "/workbench/dio-home-demo-v1.1/collect.html",
                "appVersion": "v1.1",
                "status": "archive_admin",
            },
            {
                "id": "dio-api-docs",
                "group": "开发者与接口文档",
                "name": "Swagger 调试台 & Scalar 文档",
                "url": "/docs",
                "referenceUrl": "/reference",
                "status": "docs",
            },
        ],
        "versionCounts": get_version_breakdown(session),
    }


# =====================================================================
# 2. 客户端匿名采集与隐私权（100% 兼容 dio-collection.js / quiz.js / privacy.html）
# =====================================================================

@app.post(
    "/api/dio-data/submit",
    status_code=201,
    tags=["2. 客户端匿名采集与隐私权"],
    summary="提交匿名答卷、专注小游戏成绩或站内反馈",
    description="前台统一采集入口：自动将 `anonymousId` 经 HMAC-SHA256 脱敏入库；答卷与游戏支持 `submissionId` 幂等防重；小游戏自动在服务端计算正确率、平均反应时与总练习秒数。",
)
def submit_record(
    payload: SubmitRecordRequest = Body(..., openapi_examples=SUBMIT_OPENAPI_EXAMPLES),
    session: Session = Depends(get_session),
):
    subject_hash = hash_anonymous_id(payload.anonymousId)
    upsert_subject(session, subject_hash, payload.appVersion)

    if payload.type == RecordType.test:
        sub_id = (payload.submissionId or str(uuid4())).strip()
        existing = session.exec(select(TestSubmission).where(TestSubmission.submission_id == sub_id)).first()

        if payload.researchConsent is False:
            if existing:
                if existing.subject_hash != subject_hash:
                    raise DioApiError(409, "该提交编号已被其他匿名主体占用，禁止跨主体访问或覆盖")
                return {"ok": True, "id": existing.id, "uploadStatus": existing.upload_status}
            row = TestSubmission(
                submission_id=sub_id,
                subject_hash=subject_hash,
                app_version=payload.appVersion,
                research_consent=False,
                upload_status="not_uploaded",
                purpose="status_only",
            )
            session.add(row)
            session.commit()
            session.refresh(row)
            return {"ok": True, "id": row.id, "uploadStatus": "not_uploaded"}

        if not payload.age or not payload.answers:
            raise DioApiError(400, "缺少答卷年龄段或选项数据")
        if any((not isinstance(a, int) or a < 0 or a > 5) for a in payload.answers):
            raise DioApiError(400, "答卷选项数值超出有效范围")

        child_range = payload.range.value if (payload.age.value == "young" and payload.range) else None
        if payload.age.value == "young" and not child_range:
            child_range = "preschool"

        if existing:
            if existing.subject_hash != subject_hash:
                raise DioApiError(409, "该提交编号已被其他匿名主体占用，禁止跨主体覆盖")
            existing.research_consent = True
            existing.upload_status = "uploaded"
            existing.purpose = "research"
            existing.age_group = payload.age.value
            existing.child_range = child_range
            existing.respondent_role = payload.role or "self"
            existing.questionnaire_version = payload.version or "20261129-1"
            existing.answers_json = json.dumps(payload.answers)
            existing.question_count = len(payload.answers)
            session.add(existing)
            session.commit()
            session.refresh(existing)
            return {"ok": True, "id": existing.id, "uploadStatus": "uploaded"}

        row = TestSubmission(
            submission_id=sub_id,
            subject_hash=subject_hash,
            app_version=payload.appVersion,
            research_consent=True,
            upload_status="uploaded",
            purpose="research",
            age_group=payload.age.value,
            child_range=child_range,
            respondent_role=payload.role or "self",
            questionnaire_version=payload.version or "20261129-1",
            answers_json=json.dumps(payload.answers),
            question_count=len(payload.answers),
        )
        session.add(row)
        session.commit()
        session.refresh(row)
        return {"ok": True, "id": row.id, "uploadStatus": "uploaded"}

    if payload.type == RecordType.game:
        if not payload.age or not payload.game or payload.metrics is None:
            raise DioApiError(400, "缺少小游戏名称、年龄段或成绩指标")
        sub_id = (payload.submissionId or str(uuid4())).strip()
        existing_game = session.exec(select(GameRecord).where(GameRecord.submission_id == sub_id)).first()
        if existing_game:
            if existing_game.subject_hash != subject_hash:
                raise DioApiError(409, "该游戏提交编号已被其他匿名主体占用，禁止跨主体访问")
            return {"ok": True, "id": existing_game.id}

        game_code = payload.game.strip().lower()
        try:
            difficulty, enriched_metrics = compute_dynamic_game_result(
                session=session,
                age_group=payload.age.value,
                game_code=game_code,
                raw_metrics=payload.metrics,
            )
        except ValueError as err:
            raise DioApiError(400, str(err))

        game_row = GameRecord(
            submission_id=sub_id,
            subject_hash=subject_hash,
            app_version=payload.appVersion,
            age_group=payload.age.value,
            game_code=game_code,
            completed=bool(payload.completed),
            difficulty_json=json.dumps(difficulty, ensure_ascii=False),
            metrics_json=json.dumps(enriched_metrics, ensure_ascii=False),
        )
        session.add(game_row)
        session.commit()
        session.refresh(game_row)
        return {"ok": True, "id": game_row.id}

    if payload.type == RecordType.feedback:
        clean_msg = sanitize_text_input(payload.message or "")
        if not clean_msg:
            raise DioApiError(400, "反馈内容不能为空")
        valid_topics = {"resource", "correction", "privacy", "other"}
        topic = payload.topic if payload.topic in valid_topics else "other"

        fb_row = FeedbackMessage(
            subject_hash=subject_hash,
            app_version=payload.appVersion,
            topic=topic,
            message=clean_msg,
            status="pending",
        )
        session.add(fb_row)
        session.commit()
        session.refresh(fb_row)
        return {"ok": True, "id": fb_row.id}

    raise DioApiError(400, "未知的提交类型")


@app.post(
    "/api/dio-data/telemetry",
    status_code=201,
    tags=["2. 客户端匿名采集与隐私权"],
    summary="上报匿名工具包与内容交互行为（视觉计时器 / 布朗噪音 / 资源检索 / 长文阅读）",
    description="将视觉计时器专注完成、布朗噪音音轨偏好、场景筛选与文章阅读事件以 HMAC-SHA256 匿名脱敏写入 `interaction_events` 表，严格零 PII 且受 180 天自动清理与用户一键擦除约束。",
)
def submit_telemetry(payload: TelemetryBatchRequest, session: Session = Depends(get_session)):
    subject_hash = hash_anonymous_id(payload.anonymousId)
    upsert_subject(session, subject_hash, payload.appVersion)
    valid_scenes = {"intro", "eval", "daily", "support", "all"}
    inserted_ids = []
    for ev in payload.events:
        scene = ev.scene if ev.scene in valid_scenes else None
        target = sanitize_text_input(ev.targetId or "")[:128] or None
        meta_raw = json.dumps(ev.meta or {}, ensure_ascii=False)
        if len(meta_raw) > 2048:
            raise DioApiError(400, "单条遥测事件的扩展属性超过 2KB 上限")
        row = InteractionEvent(
            subject_hash=subject_hash,
            app_version=payload.appVersion,
            event_name=ev.eventName,
            page_code=ev.pageCode,
            age_group=ev.age.value if ev.age else None,
            scene=scene,
            target_id=target,
            duration_sec=ev.durationSec,
            meta_json=meta_raw,
        )
        session.add(row)
        session.flush()
        inserted_ids.append(row.id)
    session.commit()
    return {"ok": True, "ingested": len(inserted_ids), "ids": inserted_ids}


@app.post(
    "/api/dio-data/own/tests",
    tags=["2. 客户端匿名采集与隐私权"],
    summary="查询当前浏览器的历史测试答卷（「我的答卷」）",
)
def get_own_tests(payload: OwnDataRequest, session: Session = Depends(get_session)):
    subject_hash = hash_anonymous_id(payload.anonymousId)
    rows = session.exec(
        select(TestSubmission)
        .where(
            TestSubmission.subject_hash == subject_hash,
            TestSubmission.app_version == payload.appVersion,
        )
        .order_by(TestSubmission.created_at.desc(), TestSubmission.id.desc())
    ).all()
    return {"items": [serialize_test_record(r) for r in rows]}


@app.delete(
    "/api/dio-data/own",
    tags=["2. 客户端匿名采集与隐私权"],
    summary="撤回同意并物理擦除当前浏览器的全部云端记录",
    description="兑现隐私策略中的「被遗忘权」：按哈希后的匿名编号彻底物理删除该用户在答卷、游戏、反馈及主体表中的全部行。",
)
def delete_own_records(payload: OwnDataRequest, session: Session = Depends(get_session)):
    subject_hash = hash_anonymous_id(payload.anonymousId)

    session.exec(
        delete(TestSubmission).where(
            TestSubmission.subject_hash == subject_hash,
            TestSubmission.app_version == payload.appVersion,
        )
    )
    session.exec(
        delete(GameRecord).where(
            GameRecord.subject_hash == subject_hash,
            GameRecord.app_version == payload.appVersion,
        )
    )
    session.exec(
        delete(FeedbackMessage).where(
            FeedbackMessage.subject_hash == subject_hash,
            FeedbackMessage.app_version == payload.appVersion,
        )
    )
    session.exec(
        delete(InteractionEvent).where(
            InteractionEvent.subject_hash == subject_hash,
            InteractionEvent.app_version == payload.appVersion,
        )
    )

    rem_t = session.exec(select(func.count()).select_from(TestSubmission).where(TestSubmission.subject_hash == subject_hash)).one()
    rem_g = session.exec(select(func.count()).select_from(GameRecord).where(GameRecord.subject_hash == subject_hash)).one()
    rem_f = session.exec(select(func.count()).select_from(FeedbackMessage).where(FeedbackMessage.subject_hash == subject_hash)).one()
    rem_e = session.exec(select(func.count()).select_from(InteractionEvent).where(InteractionEvent.subject_hash == subject_hash)).one()
    if rem_t + rem_g + rem_f + rem_e == 0:
        subj = session.get(AnonymousSubject, subject_hash)
        if subj:
            session.delete(subj)

    session.commit()
    return {"ok": True}


# =====================================================================
# 3. 管理员认证与安全会话
# =====================================================================

@app.post(
    "/api/dio-data/admin/login",
    tags=["3. 管理员认证与安全会话"],
    summary="管理员登录并签发 12 小时 Bearer 会话令牌（含防爆破锁定）",
)
def admin_login(payload: AdminLoginRequest, request: Request, session: Session = Depends(get_session)):
    ip = _client_ip(request)
    uname = sanitize_text_input(payload.username)

    lock_wait = security_tracker.check_login_lockout(ip, uname)
    if lock_wait > 0:
        mins = max(1, (lock_wait + 59) // 60)
        return JSONResponse(
            status_code=429,
            content={"error": f"连续登录失败次数过多，已触发防爆破保护，请约 {mins} 分钟后再试。"},
            headers={"Retry-After": str(lock_wait)},
        )

    admin = session.exec(select(AdminUser).where(AdminUser.username == uname)).first()
    if not admin:
        # 常量时间空跑 PBKDF2，防止通过响应时间枚举管理员账号名
        dummy_verify_password(payload.password)
        valid = False
    else:
        valid = verify_password(payload.password, admin.password_salt, admin.password_hash)

    if not valid:
        fail_count, locked = security_tracker.record_login_failure(ip, uname)
        record_audit_log(
            session,
            uname or "unknown",
            "login_locked" if locked else "login_failed",
            f"登录密码校验失败（连续第 {fail_count} 次" + ("，已触发 15 分钟锁定）" if locked else "）"),
            ip,
        )
        if locked:
            return JSONResponse(
                status_code=429,
                content={"error": "连续登录失败达到 5 次，账号与来源 IP 已自动锁定 15 分钟。"},
                headers={"Retry-After": "900"},
            )
        raise DioApiError(401, "管理员账号或密码错误")

    security_tracker.clear_login_failures(ip, uname)
    raw_token, token_hash = generate_admin_token()
    expires = utc_now() + timedelta(hours=12)
    session.add(AdminSession(token_hash=token_hash, admin_id=admin.id, expires_at=expires))
    session.commit()
    record_audit_log(session, admin.username, "login", "管理员登录匿名数据管理台", ip)
    return {"token": raw_token, "username": admin.username, "expiresAt": expires.isoformat()}


@app.post(
    "/api/dio-data/admin/logout",
    tags=["3. 管理员认证与安全会话"],
    summary="退出登录并立即吊销当前 Bearer 令牌",
)
def admin_logout(
    request: Request,
    ctx: tuple[AdminUser, AdminSession] = Depends(require_admin_context),
    session: Session = Depends(get_session),
):
    admin, adm_sess = ctx
    session.delete(adm_sess)
    session.commit()
    record_audit_log(session, admin.username, "logout", "管理员主动退出并吊销会话令牌", _client_ip(request))
    return {"ok": True}


@app.post(
    "/api/dio-data/admin/change-password",
    tags=["3. 管理员认证与安全会话"],
    summary="校验旧密码并安全轮换管理员密码（自动吊销其他设备会话）",
)
def admin_change_password(
    payload: AdminPasswordChangeRequest,
    request: Request,
    ctx: tuple[AdminUser, AdminSession] = Depends(require_admin_context),
    session: Session = Depends(get_session),
):
    admin, current_sess = ctx
    if not verify_password(payload.currentPassword, admin.password_salt, admin.password_hash):
        raise DioApiError(400, "当前密码不正确，无法修改密码")
    strength_err = validate_password_strength(payload.newPassword)
    if strength_err:
        raise DioApiError(400, strength_err)
    new_salt, new_hash = hash_password(payload.newPassword)
    admin.password_salt = new_salt
    admin.password_hash = new_hash
    session.add(admin)
    # 吊销该管理员的其他旧会话，仅保留当前会话
    session.exec(
        delete(AdminSession).where(
            AdminSession.admin_id == admin.id,
            AdminSession.token_hash != current_sess.token_hash,
        )
    )
    session.commit()
    record_audit_log(session, admin.username, "change_password", "轮换管理员密码并吊销其他登录会话", _client_ip(request))
    return {"ok": True, "message": "管理员密码已更新"}


# =====================================================================
# 4. 数据分析、导出与治理后台（支撑 /collect 全功能工作台）
# =====================================================================

@app.get(
    "/api/dio-data/admin",
    tags=["4. 数据分析、导出与治理后台"],
    summary="拉取全站匿名归档记录（支持关键词检索与自动 180 天清理）",
)
def admin_list_records(
    appVersion: str = Query(default="v1.2", max_length=16),
    limit: int = Query(default=500, ge=1, le=2000),
    search: Optional[str] = Query(default=None, max_length=100, description="按匿名主体前缀、反馈内容或游戏名模糊检索"),
    _admin: AdminUser = Depends(require_admin_user),
    session: Session = Depends(get_session),
):
    purge_expired_records(session)

    if appVersion.lower() == "all":
        tests = session.exec(select(TestSubmission)).all()
        games = session.exec(select(GameRecord)).all()
        feedbacks = session.exec(select(FeedbackMessage)).all()
    else:
        tests = session.exec(select(TestSubmission).where(TestSubmission.app_version == appVersion)).all()
        games = session.exec(select(GameRecord).where(GameRecord.app_version == appVersion)).all()
        feedbacks = session.exec(select(FeedbackMessage).where(FeedbackMessage.app_version == appVersion)).all()

    merged = (
        [serialize_test_record(r) for r in tests]
        + [serialize_game_record(r) for r in games]
        + [serialize_feedback_record(r) for r in feedbacks]
    )
    if search and search.strip():
        kw = search.strip().lower()
        merged = [
            item
            for item in merged
            if kw in item["subject"].lower()
            or kw in str(item.get("age") or "").lower()
            or kw in json.dumps(item["payload"], ensure_ascii=False).lower()
        ]
    merged.sort(key=lambda item: (item["createdAt"], item["id"]), reverse=True)
    total = len(merged)
    return {"items": merged[:limit], "total": total}


@app.get(
    "/api/dio-data/admin/analytics",
    tags=["4. 数据分析、导出与治理后台"],
    summary="获取多维科研分析指标、14 天趋势、认知游戏表现与 10 表数据库探针",
)
def admin_analytics(
    appVersion: str = Query(default="v1.2", max_length=16),
    _admin: AdminUser = Depends(require_admin_user),
    session: Session = Depends(get_session),
):
    return build_analytics_dashboard(session, app_version=appVersion)


@app.get(
    "/api/dio-data/admin/psychometrics",
    tags=["4. 数据分析、导出与治理后台"],
    summary="实时心理测量信效度引擎（三层效度漏斗、Cronbach's α、Spearman-Brown、r_it 与信号检测论 d'/c）",
    description="对 12 题分年龄自评量表与 10 款认知训练游戏执行实时质量分层（Tier 1 核心 / Tier 2 敏感性复核 / Tier 3 排除），自动将 5=不确定 设为缺失值排除，避免统计污染。",
)
def admin_psychometrics(
    appVersion: str = Query(default="v1.2", max_length=16),
    ageGroup: Literal["all", "young", "youth", "adult", "senior"] = Query(default="all"),
    validityTier: Literal["tier1_high", "tier1_and_2", "all"] = Query(default="tier1_and_2"),
    _admin: AdminUser = Depends(require_admin_user),
    session: Session = Depends(get_session),
):
    return compute_psychometrics_report(
        session=session,
        app_version=appVersion,
        age_group=ageGroup,
        validity_tier=validityTier,
    )


@app.patch(
    "/api/dio-data/admin/feedback/{feedback_id}",
    tags=["4. 数据分析、导出与治理后台"],
    summary="更新站内反馈工单状态（待处理 / 已阅 / 已解决）与内部备注",
)
def admin_update_feedback(
    feedback_id: int,
    payload: AdminFeedbackUpdateRequest,
    request: Request,
    admin: AdminUser = Depends(require_admin_user),
    session: Session = Depends(get_session),
):
    row = session.get(FeedbackMessage, feedback_id)
    if not row:
        raise DioApiError(404, f"未找到反馈记录 ID={feedback_id}")
    old_status = row.status
    row.status = payload.status.value
    if payload.adminNote is not None:
        row.admin_note = sanitize_text_input(payload.adminNote)
    session.add(row)
    session.commit()
    session.refresh(row)
    record_audit_log(
        session,
        admin.username,
        "update_feedback",
        f"更新反馈 #{row.id} 状态：{old_status} → {row.status}",
        _client_ip(request),
    )
    return {"ok": True, "item": serialize_feedback_record(row)}


@app.delete(
    "/api/dio-data/admin/record",
    tags=["4. 数据分析、导出与治理后台"],
    summary="精确删除单条指定记录（写入审计日志）",
)
def admin_delete_single_record(
    payload: AdminDeleteRecordRequest,
    request: Request,
    admin: AdminUser = Depends(require_admin_user),
    session: Session = Depends(get_session),
):
    model_cls = {
        RecordType.test: TestSubmission,
        RecordType.game: GameRecord,
        RecordType.feedback: FeedbackMessage,
    }[payload.type]

    row = session.get(model_cls, payload.id)
    version_ok = payload.appVersion.lower() == "all" or (row is not None and row.app_version == payload.appVersion)
    if not row or row.subject_hash != payload.subject or not version_ok:
        raise DioApiError(404, "未找到要删除的记录")

    session.delete(row)
    session.commit()
    record_audit_log(
        session,
        admin.username,
        "delete_record",
        f"删除 {payload.type.value} 记录 #{payload.id}（主体 {payload.subject[:12]}）",
        _client_ip(request),
    )
    return {"ok": True}


@app.post(
    "/api/dio-data/admin/records/batch-delete",
    tags=["4. 数据分析、导出与治理后台"],
    summary="事务级批量删除多条选中记录",
)
def admin_batch_delete_records(
    payload: AdminBatchDeleteRequest,
    request: Request,
    admin: AdminUser = Depends(require_admin_user),
    session: Session = Depends(get_session),
):
    model_map = {
        RecordType.test: TestSubmission,
        RecordType.game: GameRecord,
        RecordType.feedback: FeedbackMessage,
    }
    deleted_count = 0
    for item in payload.records:
        row = session.get(model_map[item.type], item.id)
        version_ok = item.appVersion.lower() == "all" or (row is not None and row.app_version == item.appVersion)
        if row and row.subject_hash == item.subject and version_ok:
            session.delete(row)
            deleted_count += 1
    session.commit()
    record_audit_log(
        session,
        admin.username,
        "batch_delete",
        f"批量删除 {deleted_count} 条匿名记录",
        _client_ip(request),
    )
    return {"ok": True, "deletedCount": deleted_count}


@app.get(
    "/api/dio-data/admin/export",
    tags=["4. 数据分析、导出与治理后台"],
    summary="一键导出匿名科研数据集（原生 SPSS .sav / UTF-8 BOM CSV / JSON / 科研数据字典 Codebook）",
    description=(
        "支持原生 IBM SPSS `.sav` 二进制格式（含完整中文变量标签、值标签、测量尺度、多层次效度 Tier 1/2/3 与 `5=不确定` 离散用户缺失值）、"
        "宽表与长表 UTF-8 BOM CSV（全列防公式注入）及 JSON/SPSS 语法字典；每次导出均写入管理员审计日志。"
    ),
)
def admin_export_dataset(
    request: Request,
    appVersion: str = Query(default="v1.2", max_length=16),
    format: Literal["csv", "json", "sav", "codebook"] = Query(default="csv"),
    scope: Literal["all", "test", "game", "feedback", "telemetry", "test_wide", "game_wide", "subject_panel"] = Query(default="all"),
    validityTier: Literal["all", "tier1_high", "tier1_and_2"] = Query(default="all"),
    admin: AdminUser = Depends(require_admin_user),
    session: Session = Depends(get_session),
):
    stamp = utc_now().strftime("%Y%m%d_%H%M")
    wide_scope = scope if scope in ("test_wide", "game_wide", "subject_panel") else ("game_wide" if scope == "game" else "test_wide")

    if format == "sav":
        sav_bytes, manifest = export_spss_sav_bytes(
            session=session,
            scope=wide_scope,
            app_version=appVersion,
            validity_tier=validityTier,
        )
        record_audit_log(
            session,
            admin.username,
            "export_sav",
            f"导出 SPSS .sav（version={appVersion}, scope={wide_scope}, tier={validityTier}, rows={manifest['rows']}, sha256={manifest['sha256'][:12]}）",
            _client_ip(request),
        )
        return Response(
            content=sav_bytes,
            media_type="application/octet-stream",
            headers={
                "Content-Disposition": f'attachment; filename="dio_{appVersion}_{wide_scope}_{validityTier}_{stamp}.sav"',
                "X-Dataset-SHA256": manifest["sha256"],
                "X-Dataset-Rows": str(manifest["rows"]),
                "X-Dataset-Columns": str(manifest["columns"]),
            },
        )

    if format == "codebook":
        cb = build_research_codebook(
            session=session,
            scope=wide_scope,
            app_version=appVersion,
            validity_tier=validityTier,
        )
        record_audit_log(
            session,
            admin.username,
            "export_codebook",
            f"导出科研数据字典与 SPSS 语法（version={appVersion}, scope={wide_scope}, tier={validityTier}）",
            _client_ip(request),
        )
        return Response(
            content=json.dumps(cb, ensure_ascii=False, indent=2).encode("utf-8"),
            media_type="application/json; charset=utf-8",
            headers={
                "Content-Disposition": f'attachment; filename="dio_{appVersion}_{wide_scope}_codebook_{stamp}.json"',
            },
        )

    if format == "csv":
        if scope in ("test_wide", "game_wide", "subject_panel"):
            csv_text = export_wide_csv(session, scope=scope, app_version=appVersion, validity_tier=validityTier)
        else:
            csv_text = export_records_csv(session, app_version=appVersion, scope=scope)
        record_audit_log(session, admin.username, "export_csv", f"导出 CSV 数据集（version={appVersion}, scope={scope}, tier={validityTier}）", _client_ip(request))
        return Response(
            content=csv_text.encode("utf-8"),
            media_type="text/csv; charset=utf-8",
            headers={"Content-Disposition": f'attachment; filename="dio_{appVersion}_{scope}_{stamp}.csv"'},
        )

    is_all = appVersion.lower() == "all"
    tests = (
        session.exec(select(TestSubmission) if is_all else select(TestSubmission).where(TestSubmission.app_version == appVersion)).all()
        if scope in ("all", "test")
        else []
    )
    games = (
        session.exec(select(GameRecord) if is_all else select(GameRecord).where(GameRecord.app_version == appVersion)).all()
        if scope in ("all", "game")
        else []
    )
    feedbacks = (
        session.exec(select(FeedbackMessage) if is_all else select(FeedbackMessage).where(FeedbackMessage.app_version == appVersion)).all()
        if scope in ("all", "feedback")
        else []
    )
    events = (
        session.exec(select(InteractionEvent) if is_all else select(InteractionEvent).where(InteractionEvent.app_version == appVersion)).all()
        if scope == "telemetry"
        else []
    )
    bundle = {
        "exportedAt": utc_now().isoformat().replace("+00:00", "Z"),
        "appVersion": appVersion,
        "scope": scope,
        "counts": {"tests": len(tests), "games": len(games), "feedbacks": len(feedbacks), "telemetryEvents": len(events)},
        "items": (
            [serialize_test_record(r) for r in tests]
            + [serialize_game_record(r) for r in games]
            + [serialize_feedback_record(r) for r in feedbacks]
            + [serialize_telemetry_event(r) for r in events]
        ),
    }
    record_audit_log(session, admin.username, "export_json", f"导出 JSON 数据集（version={appVersion}, scope={scope}）", _client_ip(request))
    return Response(
        content=json.dumps(bundle, ensure_ascii=False, indent=2).encode("utf-8"),
        media_type="application/json; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="dio_{appVersion}_{scope}_{stamp}.json"'},
    )


@app.post(
    "/api/dio-data/admin/retention-cleanup",
    tags=["4. 数据分析、导出与治理后台"],
    summary="手动触发 180 天留存策略预演扫描（dry_run=true）或物理清理",
)
def admin_retention_cleanup(
    request: Request,
    retention_days: int = Query(default=180, ge=1, le=3650),
    dry_run: bool = Query(default=True, description="True=仅预览受影响行数不删库；False=正式物理删除"),
    admin: AdminUser = Depends(require_admin_user),
    session: Session = Depends(get_session),
):
    summary = purge_expired_records(session, retention_days=retention_days, dry_run=dry_run)
    if not dry_run:
        record_audit_log(
            session,
            admin.username,
            "retention_cleanup",
            f"执行 {retention_days} 天超期清理（答卷 {summary['expired_tests']} / 游戏 {summary['expired_games']} / 反馈 {summary['expired_feedbacks']} / 交互事件 {summary['expired_events']}）",
            _client_ip(request),
        )
    return {"ok": True, "dryRun": dry_run, **summary}


@app.get(
    "/api/dio-data/admin/security-status",
    tags=["4. 数据分析、导出与治理后台"],
    summary="查看应用层 WAF、反爬虫、滑动限流与爆破锁定实时安全态势",
)
def admin_security_status(_admin: AdminUser = Depends(require_admin_user)):
    return security_tracker.snapshot()


@app.get(
    "/api/dio-data/admin/audit-logs",
    tags=["4. 数据分析、导出与治理后台"],
    summary="查看管理员高敏操作不可变审计轨迹",
)
def admin_list_audit_logs(
    limit: int = Query(default=40, ge=1, le=200),
    _admin: AdminUser = Depends(require_admin_user),
    session: Session = Depends(get_session),
):
    rows = session.exec(select(AuditLog).order_by(AuditLog.created_at.desc(), AuditLog.id.desc()).limit(limit)).all()
    return {
        "items": [
            {
                "id": r.id,
                "adminUsername": r.admin_username,
                "action": r.action,
                "targetSummary": r.target_summary,
                "ipHint": r.ip_hint,
                "createdAt": (
                    r.created_at.replace(tzinfo=utc_now().tzinfo).isoformat().replace("+00:00", "Z")
                    if r.created_at.tzinfo is None
                    else r.created_at.isoformat().replace("+00:00", "Z")
                ),
            }
            for r in rows
        ]
    }


# =====================================================================
# 5. 动态资源中心与全文检索（数据库 catalog_items 实时驱动 + 管理员 CRUD 状态机）
# =====================================================================

@app.get(
    "/api/dio-data/catalog/items",
    tags=["5. 动态资源中心与全文检索（Content Catalog）"],
    summary="公开资源中心列表（实时读取数据库已发布内容，支持 type=media 合并视频与播客）",
)
def catalog_public_items(
    type: Literal["all", "media", "resource", "blog", "video", "podcast", "community", "app", "book"] = Query(default="all"),
    age: Literal["all", "young", "youth", "adult", "senior"] = Query(default="all"),
    scene: Literal["all", "intro", "eval", "daily", "support"] = Query(default="all"),
    q: str = Query(default="", max_length=100, description="关键词（与 /catalog/search 复用同一匹配规则）"),
    limit: int = Query(default=50, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    session: Session = Depends(get_session),
):
    return list_public_catalog_items(
        session=session,
        item_type=type,
        age=age,
        scene=scene,
        q=q,
        limit=limit,
        offset=offset,
    )


@app.get(
    "/api/dio-data/catalog/summary",
    tags=["5. 动态资源中心与全文检索（Content Catalog）"],
    summary="获取全站已发布科普长文、精选资源、布朗噪音与水彩插画实时统计清单",
)
def catalog_summary(session: Session = Depends(get_session)):
    return get_catalog_summary(session)


@app.get(
    "/api/dio-data/catalog/search",
    tags=["5. 动态资源中心与全文检索（Content Catalog）"],
    summary="服务端全文检索数据库内已发布的科普长文正文与站外资源",
    description="支持按关键词 `q`（标题、摘要、章节标题及正文）、年龄段 `age`、阅读场景 `scene` 与媒介类型 `type`（含 `resource` 与 `media` 聚合语义）联合筛选。",
)
def catalog_search(
    q: str = Query(default="", max_length=100, description="检索关键词（支持多词空格分隔）"),
    age: Literal["all", "young", "youth", "adult", "senior"] = Query(default="all"),
    scene: Literal["all", "intro", "eval", "daily", "support"] = Query(default="all"),
    type: Literal["all", "media", "blog", "resource", "video", "podcast", "community", "app", "book"] = Query(default="all"),
    limit: int = Query(default=20, ge=1, le=100),
    session: Session = Depends(get_session),
):
    return search_catalog(session=session, q=q, age=age, scene=scene, item_type=type, limit=limit)


@app.get(
    "/api/dio-data/catalog/articles/{slug}",
    tags=["5. 动态资源中心与全文检索（Content Catalog）"],
    summary="获取单篇已发布科普文章的结构化详情、净化正文、导读目录与参考文献",
)
def catalog_article_detail(slug: str, session: Session = Depends(get_session)):
    art = get_article_detail(session, slug)
    if not art:
        raise DioApiError(404, f"未找到已发布的科普文章：{slug}")
    return art


@app.get(
    "/api/dio-data/admin/catalog/items",
    tags=["5. 动态资源中心与全文检索（Content Catalog）"],
    summary="【管理员】分页查询全部状态（草稿 / 已发布 / 已下架）的资源与博客摘要",
)
def admin_catalog_list(
    type: Literal["all", "media", "resource", "blog", "video", "podcast", "community", "app", "book"] = Query(default="all"),
    status: Literal["all", "draft", "published", "archived"] = Query(default="all"),
    q: str = Query(default="", max_length=100),
    limit: int = Query(default=50, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    _admin: AdminUser = Depends(require_admin_user),
    session: Session = Depends(get_session),
):
    return list_admin_catalog_items(
        session=session,
        item_type=type,
        status=status,
        q=q,
        limit=limit,
        offset=offset,
    )


@app.get(
    "/api/dio-data/admin/catalog/items/{item_id}",
    tags=["5. 动态资源中心与全文检索（Content Catalog）"],
    summary="【管理员】获取单条资源完整编辑数据（含博客正文 HTML 与参考文献）",
)
def admin_catalog_get_one(
    item_id: int,
    _admin: AdminUser = Depends(require_admin_user),
    session: Session = Depends(get_session),
):
    return {"item": get_admin_catalog_item(session, item_id)}


@app.post(
    "/api/dio-data/admin/catalog/items",
    status_code=201,
    tags=["5. 动态资源中心与全文检索（Content Catalog）"],
    summary="【管理员】新建资源或博客草稿（key 冲突返回 409，同事务写入审计日志）",
)
def admin_catalog_create(
    payload: AdminCatalogCreateRequest,
    request: Request,
    admin: AdminUser = Depends(require_admin_user),
    session: Session = Depends(get_session),
):
    item = create_catalog_item(session, payload, admin.username, _client_ip(request))
    return {"ok": True, "item": item}


@app.patch(
    "/api/dio-data/admin/catalog/items/{item_id}",
    tags=["5. 动态资源中心与全文检索（Content Catalog）"],
    summary="【管理员】局部更新资源内容（未传字段保持原值，显式 null 清空可空字段）",
)
def admin_catalog_update(
    item_id: int,
    payload: AdminCatalogUpdateRequest,
    request: Request,
    admin: AdminUser = Depends(require_admin_user),
    session: Session = Depends(get_session),
):
    item = update_catalog_item(session, item_id, payload, admin.username, _client_ip(request))
    return {"ok": True, "item": item}


@app.post(
    "/api/dio-data/admin/catalog/items/{item_id}/publish",
    tags=["5. 动态资源中心与全文检索（Content Catalog）"],
    summary="【管理员】校验必填字段并发布草稿或恢复已下架内容（幂等）",
)
def admin_catalog_publish(
    item_id: int,
    request: Request,
    admin: AdminUser = Depends(require_admin_user),
    session: Session = Depends(get_session),
):
    item = publish_catalog_item(session, item_id, admin.username, _client_ip(request))
    return {"ok": True, "item": item}


@app.post(
    "/api/dio-data/admin/catalog/items/{item_id}/unpublish",
    tags=["5. 动态资源中心与全文检索（Content Catalog）"],
    summary="【管理员】下架已发布资源（标记为 archived 并保留原记录便于恢复，幂等）",
)
def admin_catalog_unpublish(
    item_id: int,
    request: Request,
    admin: AdminUser = Depends(require_admin_user),
    session: Session = Depends(get_session),
):
    item = unpublish_catalog_item(session, item_id, admin.username, _client_ip(request))
    return {"ok": True, "item": item}


# =====================================================================
# 6. 认知训练游戏库与动态导入（Cogmed × Lumosity Engine）
# =====================================================================

@app.get(
    "/api/dio-data/games",
    tags=["6. 认知训练游戏库与动态导入（Cogmed × Lumosity）"],
    summary="获取所有已上线的认知训练游戏定义（支持按年龄段/认知域/来源筛选）",
)
def public_list_games(
    age: Optional[str] = Query(default=None, max_length=16, description="young | youth | adult | senior"),
    domain: Optional[str] = Query(default=None, max_length=32, description="working_memory | attention | flexibility | processing_speed | inhibition | emotion"),
    inspiration: Optional[str] = Query(default=None, max_length=32, description="cogmed | lumosity | dio_core | custom"),
    engineType: Optional[str] = Query(default=None, max_length=32),
    session: Session = Depends(get_session),
):
    ensure_games_bootstrapped_if_empty(session)
    return list_public_games(session, age=age, domain=domain, inspiration=inspiration, engine_type=engineType)


@app.get(
    "/api/dio-data/games/{code}",
    tags=["6. 认知训练游戏库与动态导入（Cogmed × Lumosity）"],
    summary="获取单个已上线游戏的完整配置与分年龄自适应难度参数",
)
def public_get_game(code: str, session: Session = Depends(get_session)):
    ensure_games_bootstrapped_if_empty(session)
    return get_public_game(session, code.strip().lower())


@app.get(
    "/api/dio-data/admin/games",
    tags=["6. 认知训练游戏库与动态导入（Cogmed × Lumosity）"],
    summary="【管理员】列出数据库中的全部游戏定义（含草稿、已发布、已下架与可导入扩展包清单）",
)
def admin_list_games(
    status: Optional[str] = Query(default="all", max_length=24),
    _admin: AdminUser = Depends(require_admin_user),
    session: Session = Depends(get_session),
):
    ensure_games_bootstrapped_if_empty(session)
    return list_admin_games(session, status=status)


@app.post(
    "/api/dio-data/admin/games",
    status_code=201,
    tags=["6. 认知训练游戏库与动态导入（Cogmed × Lumosity）"],
    summary="【管理员】手动新建一款自定义认知训练游戏",
)
def admin_create_game(
    payload: AdminGameCreateRequest,
    request: Request,
    admin: AdminUser = Depends(require_admin_user),
    session: Session = Depends(get_session),
):
    item = create_game_definition(session, payload, admin.username, _client_ip(request))
    return {"ok": True, "item": item}


@app.patch(
    "/api/dio-data/admin/games/{game_id}",
    tags=["6. 认知训练游戏库与动态导入（Cogmed × Lumosity）"],
    summary="【管理员】编辑指定游戏的文案、引擎类型或分年龄难度配置",
)
def admin_update_game(
    game_id: int,
    payload: AdminGameUpdateRequest,
    request: Request,
    admin: AdminUser = Depends(require_admin_user),
    session: Session = Depends(get_session),
):
    item = update_game_definition(session, game_id, payload, admin.username, _client_ip(request))
    return {"ok": True, "item": item}


@app.post(
    "/api/dio-data/admin/games/{game_id}/publish",
    tags=["6. 认知训练游戏库与动态导入（Cogmed × Lumosity）"],
    summary="【管理员】发布游戏上线（立即在前台游戏实验室可见并可玩）",
)
def admin_publish_game(
    game_id: int,
    request: Request,
    admin: AdminUser = Depends(require_admin_user),
    session: Session = Depends(get_session),
):
    item = set_game_status(session, game_id, "published", admin.username, _client_ip(request))
    return {"ok": True, "item": item}


@app.post(
    "/api/dio-data/admin/games/{game_id}/unpublish",
    tags=["6. 认知训练游戏库与动态导入（Cogmed × Lumosity）"],
    summary="【管理员】下架游戏（归档保留历史玩家成绩）",
)
def admin_unpublish_game(
    game_id: int,
    request: Request,
    admin: AdminUser = Depends(require_admin_user),
    session: Session = Depends(get_session),
):
    item = set_game_status(session, game_id, "archived", admin.username, _client_ip(request))
    return {"ok": True, "item": item}


@app.post(
    "/api/dio-data/admin/games/import",
    tags=["6. 认知训练游戏库与动态导入（Cogmed × Lumosity）"],
    summary="【管理员】一键导入 Cogmed/Lumosity 进阶扩展包或自定义 JSON 游戏包",
    description="支持传入 `presetPack`（`cogmed_advanced` / `lumosity_advanced` / `all_presets`）或自定义 `games` JSON 数组，事务级幂等入库并立即在前台可玩。",
)
def admin_import_games(
    payload: AdminGameImportRequest,
    request: Request,
    admin: AdminUser = Depends(require_admin_user),
    session: Session = Depends(get_session),
):
    ensure_games_bootstrapped_if_empty(session)
    return import_games_pack(session, payload, admin.username, _client_ip(request))


@app.get(
    "/api/dio-data/admin/games/export",
    tags=["6. 认知训练游戏库与动态导入（Cogmed × Lumosity）"],
    summary="【管理员】导出全部游戏定义为可移植 JSON 游戏包（dio-game-pack-v1）",
)
def admin_export_games(
    _admin: AdminUser = Depends(require_admin_user),
    session: Session = Depends(get_session),
):
    ensure_games_bootstrapped_if_empty(session)
    pack = export_games_pack(session)
    return Response(
        content=json.dumps(pack, ensure_ascii=False, indent=2).encode("utf-8"),
        media_type="application/json; charset=utf-8",
        headers={"Content-Disposition": 'attachment; filename="dio_games_pack_v1.json"'},
    )


# =====================================================================
# 6. 前端静态资源托管（/ 跳转至 v1.2 首页，/collect 跳转至管理后台，/workbench 多版本入口）
# =====================================================================

if FRONTEND_ROOT.is_dir():
    @app.get("/", include_in_schema=False)
    def _root_redirect():
        return RedirectResponse(url="/workbench/dio-home-demo-v1.2/index.html")

    @app.get("/collect", include_in_schema=False)
    def _collect_redirect():
        return RedirectResponse(url="/workbench/dio-home-demo-v1.2/collect.html")

    @app.get("/workbench", include_in_schema=False)
    @app.get("/workbench/", include_in_schema=False)
    def _workbench_hub():
        html = """<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>D.I.O Lab 多版本工作台入口</title>
  <style>
    body{margin:0;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif;background:#faf8f4;color:#252321;padding:40px 20px}
    .wrap{max-width:860px;margin:0 auto}
    h1{margin:0 0 8px;font-size:28px}
    p.sub{margin:0 0 28px;color:#655d56;line-height:1.7}
    .grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(250px,1fr));gap:16px}
    a.card{display:block;padding:20px;border-radius:16px;background:#fff;border:1px solid #e7e2d9;text-decoration:none;color:inherit;transition:transform .15s,border-color .15s}
    a.card:hover{transform:translateY(-2px);border-color:#245b47}
    .tag{display:inline-block;font-size:12px;padding:3px 10px;border-radius:999px;background:#eaf4ef;color:#245b47;font-weight:600;margin-bottom:10px}
    .tag.arch{background:#f1efea;color:#655d56}
    h2{margin:0 0 6px;font-size:17px}
    .desc{font-size:13.5px;color:#655d56;line-height:1.6}
  </style>
</head>
<body>
  <div class="wrap">
    <h1>D.I.O Lab 全栈工作台</h1>
    <p class="sub">前后端一体化部署入口 · 支持 v1.2 当前版、v1.1 历史归档版、视觉设计系统及 API 接口文档中心。</p>
    <div class="grid">
      <a class="card" href="/workbench/dio-home-demo-v1.2/index.html"><span class="tag">当前版 · v1.2</span><h2>D.I.O 官网主页</h2><div class="desc">四年龄段科普、12 题自测、5 款专注力小游戏、9 轨本地布朗噪音与动态资源中心。</div></a>
      <a class="card" href="/workbench/dio-home-demo-v1.2/collect.html"><span class="tag">后台治理 · v1.2</span><h2>数据管理与资源 CMS</h2><div class="desc">多维科研大盘、资源文章在线编辑发布、反馈工单处理与 Excel 导出。</div></a>
      <a class="card" href="/workbench/dio-home-demo-v1.2/game/cog-lab.html"><span class="tag">Cogmed × Lumosity</span><h2>认知训练实验室 (v1.3)</h2><div class="desc">数据库动态驱动：空间矩阵回溯、逆序数字、候鸟定向追踪、极速匹配与双轨规则切换，支持后台 JSON 动态导入新游戏。</div></a>
      <a class="card" href="/dio/ui/index.html"><span class="tag">Design System</span><h2>D.I.O 视觉规范</h2><div class="desc">全站色彩 Token、字体层级与组件规范文档（v1.1 设计系统）。</div></a>
      <a class="card" href="/workbench/dio-home-demo-v1.1/index.html"><span class="tag arch">历史归档 · v1.1</span><h2>D.I.O 网页 · v1.1</h2><div class="desc">保留 v1.1 完整页面与独立数据版本隔离（支持共用本地布朗噪音音频）。</div></a>
      <a class="card" href="/workbench/dio-home-demo-v1.1/collect.html"><span class="tag arch">历史后台 · v1.1</span><h2>D.I.O 数据管理 · v1.1</h2><div class="desc">查看归档在 v1.1 版本下的测试、游戏与反馈记录。</div></a>
      <a class="card" href="/docs"><span class="tag arch">OpenAPI</span><h2>Swagger &amp; Scalar 文档</h2><div class="desc">在线调试全部 26+ REST API 接口与实时数据库探针。</div></a>
    </div>
  </div>
</body>
</html>"""
        return HTMLResponse(content=html)

    @app.get("/workbench/dio-home-demo-v1.1/assets/noise/{filename}", include_in_schema=False)
    def _v11_shared_noise_audio(filename: str):
        """Deduplicate 58MB of brown-noise MP3s by serving v1.1 audio from v1.2 local assets."""
        clean = Path(filename).name
        if clean != filename or not clean.lower().endswith(".mp3"):
            raise DioApiError(404, "音频文件不存在")
        noise_dir = (FRONTEND_ROOT / "workbench" / "dio-home-demo-v1.2" / "assets" / "noise").resolve()
        target = (noise_dir / clean).resolve()
        try:
            target.relative_to(noise_dir)
        except ValueError as exc:
            raise DioApiError(403, "非法音频路径") from exc
        if not target.is_file():
            raise DioApiError(404, "音频文件不存在")
        return FileResponse(path=str(target), media_type="audio/mpeg")

    if (FRONTEND_ROOT / "workbench").is_dir():
        app.mount("/workbench", StaticFiles(directory=str(FRONTEND_ROOT / "workbench"), html=True), name="v12-workbench")
    if (FRONTEND_ROOT / "dio").is_dir():
        app.mount("/dio", StaticFiles(directory=str(FRONTEND_ROOT / "dio"), html=True), name="v12-dio")

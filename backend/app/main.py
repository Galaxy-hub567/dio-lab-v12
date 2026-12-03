"""
D.I.O Lab v1.2 后端主入口（FastAPI）
100% 实现 v1.2 前端（dio-collection.js / quiz.js / legal.js / privacy.html / collect.html）约定的全部接口：
- GET    /api/dio-data/health        —— 数据库与服务健康检查
- POST   /api/dio-data/submit        —— 统一接收匿名答卷、专注小游戏成绩与站内反馈
- POST   /api/dio-data/own/tests     —— 查询当前浏览器的历史答卷（「我的答卷」）
- DELETE /api/dio-data/own           —— 撤回同意并物理删除当前浏览器的全部服务器记录
- POST   /api/dio-data/admin/login   —— collect.html 管理员登录鉴权
- GET    /api/dio-data/admin         —— collect.html 拉取全站匿名归档记录（含 180 天自动清理）
- DELETE /api/dio-data/admin/record  —— collect.html 管理员删除单条记录
同时自动挂载 ../frontend 静态目录，单命令即可在本地完整联调前后端与数据库。
"""
import json
import os
from contextlib import asynccontextmanager
from datetime import timedelta
from pathlib import Path
from typing import Optional
from uuid import uuid4

from dotenv import load_dotenv
from fastapi import Depends, FastAPI, Header, Query, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, RedirectResponse
from fastapi.staticfiles import StaticFiles
from sqlmodel import Session, delete, func, select

from . import database as db
from .database import get_session, init_db
from .models import (
    AdminDeleteRecordRequest,
    AdminLoginRequest,
    AdminSession,
    AdminUser,
    AnonymousSubject,
    FeedbackMessage,
    GameRecord,
    OwnDataRequest,
    RecordType,
    SubmitRecordRequest,
    TestSubmission,
    utc_now,
)
from .security import (
    generate_admin_token,
    hash_anonymous_id,
    hash_token,
    verify_password,
)
from .services import (
    build_game_difficulty_and_metrics,
    ensure_default_admin,
    ensure_demo_seed_if_enabled,
    purge_expired_records,
    serialize_feedback_record,
    serialize_game_record,
    serialize_test_record,
    upsert_subject,
)

load_dotenv()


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
        ensure_demo_seed_if_enabled(session)
        purge_expired_records(session)
    yield


app = FastAPI(
    title="D.I.O Lab v1.2 Backend & Anonymous Research Data API",
    version="1.2.0",
    description="适配 D.I.O 网页 v1.2 与 collect.html 匿名数据管理后台的 FastAPI + SQLModel 关系型数据库服务。",
    lifespan=lifespan,
)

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


@app.exception_handler(DioApiError)
async def _handle_dio_error(_req: Request, exc: DioApiError):
    return JSONResponse(status_code=exc.status_code, content={"error": exc.message, "detail": exc.message})


@app.exception_handler(RequestValidationError)
async def _handle_validation_error(_req: Request, exc: RequestValidationError):
    return JSONResponse(
        status_code=400,
        content={"error": "请求数据格式不正确，请检查填写内容。", "detail": exc.errors()},
    )


def require_admin_user(
    authorization: Optional[str] = Header(default=None),
    session: Session = Depends(get_session),
) -> AdminUser:
    """校验 Authorization: Bearer <token> 管理员会话"""
    if not authorization or not authorization.lower().startswith("bearer "):
        raise DioApiError(401, "需要管理员登录")
    raw_token = authorization.split(" ", 1)[1].strip()
    if not raw_token:
        raise DioApiError(401, "需要管理员登录")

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
    return admin


# =====================================================================
# 1. 健康检查接口
# =====================================================================

@app.get("/api/dio-data/health")
def health_check(session: Session = Depends(get_session)):
    subjects = session.exec(select(func.count()).select_from(AnonymousSubject)).one()
    tests = session.exec(select(func.count()).select_from(TestSubmission)).one()
    games = session.exec(select(func.count()).select_from(GameRecord)).one()
    feedbacks = session.exec(select(func.count()).select_from(FeedbackMessage)).one()
    return {
        "ok": True,
        "service": "dio-v1.2-backend",
        "appVersion": "v1.2",
        "counts": {
            "subjects": subjects,
            "tests": tests,
            "games": games,
            "feedbacks": feedbacks,
        },
    }


# =====================================================================
# 2. 客户端匿名数据采集与个人数据管理接口（dio-collection.js / quiz.js / privacy.html）
# =====================================================================

@app.post("/api/dio-data/submit", status_code=201)
def submit_record(payload: SubmitRecordRequest, session: Session = Depends(get_session)):
    subject_hash = hash_anonymous_id(payload.anonymousId)
    upsert_subject(session, subject_hash, payload.appVersion)

    # 分支 A：分年龄自测答卷（含同意上传研究答卷 & 不上传仅保存完成状态）
    if payload.type == RecordType.test:
        sub_id = (payload.submissionId or str(uuid4())).strip()
        existing = session.exec(select(TestSubmission).where(TestSubmission.submission_id == sub_id)).first()

        if payload.researchConsent is False:
            if existing:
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

        # researchConsent == True：校验答卷内容并落库
        if not payload.age or not payload.answers:
            raise DioApiError(400, "缺少答卷年龄段或选项数据")
        if any((not isinstance(a, int) or a < 0 or a > 5) for a in payload.answers):
            raise DioApiError(400, "答卷选项数值超出有效范围")

        child_range = payload.range.value if (payload.age.value == "young" and payload.range) else None
        if payload.age.value == "young" and not child_range:
            child_range = "preschool"

        if existing:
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

    # 分支 B：五款专注小游戏成绩记录
    if payload.type == RecordType.game:
        if not payload.age or not payload.game or payload.metrics is None:
            raise DioApiError(400, "缺少小游戏名称、年龄段或成绩指标")
        sub_id = (payload.submissionId or str(uuid4())).strip()
        existing_game = session.exec(select(GameRecord).where(GameRecord.submission_id == sub_id)).first()
        if existing_game:
            return {"ok": True, "id": existing_game.id}

        try:
            difficulty, enriched_metrics = build_game_difficulty_and_metrics(
                age_group=payload.age.value,
                game_code=payload.game.value,
                raw_metrics=payload.metrics,
            )
        except ValueError as err:
            raise DioApiError(400, str(err))

        game_row = GameRecord(
            submission_id=sub_id,
            subject_hash=subject_hash,
            app_version=payload.appVersion,
            age_group=payload.age.value,
            game_code=payload.game.value,
            completed=bool(payload.completed),
            difficulty_json=json.dumps(difficulty, ensure_ascii=False),
            metrics_json=json.dumps(enriched_metrics, ensure_ascii=False),
        )
        session.add(game_row)
        session.commit()
        session.refresh(game_row)
        return {"ok": True, "id": game_row.id}

    # 分支 C：站内联系与反馈留言
    if payload.type == RecordType.feedback:
        clean_msg = (payload.message or "").strip()
        if not clean_msg:
            raise DioApiError(400, "反馈内容不能为空")
        valid_topics = {"resource", "correction", "privacy", "other"}
        topic = payload.topic if payload.topic in valid_topics else "other"

        fb_row = FeedbackMessage(
            subject_hash=subject_hash,
            app_version=payload.appVersion,
            topic=topic,
            message=clean_msg,
        )
        session.add(fb_row)
        session.commit()
        session.refresh(fb_row)
        return {"ok": True, "id": fb_row.id}

    raise DioApiError(400, "未知的提交类型")


@app.post("/api/dio-data/own/tests")
def get_own_tests(payload: OwnDataRequest, session: Session = Depends(get_session)):
    """供 quiz.html「我的答卷」按匿名浏览器 ID 回看自己的历史测试记录"""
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


@app.delete("/api/dio-data/own")
def delete_own_records(payload: OwnDataRequest, session: Session = Depends(get_session)):
    """供 privacy.html「撤回同意并删除本版本记录」一键物理删除该浏览器的全部云端记录"""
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

    # 若该匿名主体名下已没有任何记录，一并清理主体行
    rem_t = session.exec(select(func.count()).select_from(TestSubmission).where(TestSubmission.subject_hash == subject_hash)).one()
    rem_g = session.exec(select(func.count()).select_from(GameRecord).where(GameRecord.subject_hash == subject_hash)).one()
    rem_f = session.exec(select(func.count()).select_from(FeedbackMessage).where(FeedbackMessage.subject_hash == subject_hash)).one()
    if rem_t + rem_g + rem_f == 0:
        subj = session.get(AnonymousSubject, subject_hash)
        if subj:
            session.delete(subj)

    session.commit()
    return {"ok": True}


# =====================================================================
# 3. collect.html 管理员认证与数据归档管理接口
# =====================================================================

@app.post("/api/dio-data/admin/login")
def admin_login(payload: AdminLoginRequest, session: Session = Depends(get_session)):
    admin = session.exec(select(AdminUser).where(AdminUser.username == payload.username.strip())).first()
    if not admin or not verify_password(payload.password, admin.password_salt, admin.password_hash):
        raise DioApiError(401, "管理员账号或密码错误")

    raw_token, token_hash = generate_admin_token()
    expires = utc_now() + timedelta(hours=12)
    session.add(AdminSession(token_hash=token_hash, admin_id=admin.id, expires_at=expires))
    session.commit()
    return {"token": raw_token, "expiresAt": expires.isoformat()}


@app.get("/api/dio-data/admin")
def admin_list_records(
    appVersion: str = Query(default="v1.2", max_length=16),
    limit: int = Query(default=500, ge=1, le=2000),
    _admin: AdminUser = Depends(require_admin_user),
    session: Session = Depends(get_session),
):
    """验证管理员身份后，先执行 180 天超期清理，再汇总测试答卷、小游戏与反馈记录"""
    purge_expired_records(session)

    tests = session.exec(select(TestSubmission).where(TestSubmission.app_version == appVersion)).all()
    games = session.exec(select(GameRecord).where(GameRecord.app_version == appVersion)).all()
    feedbacks = session.exec(select(FeedbackMessage).where(FeedbackMessage.app_version == appVersion)).all()

    merged = (
        [serialize_test_record(r) for r in tests]
        + [serialize_game_record(r) for r in games]
        + [serialize_feedback_record(r) for r in feedbacks]
    )
    merged.sort(key=lambda item: (item["createdAt"], item["id"]), reverse=True)
    total = len(merged)
    return {"items": merged[:limit], "total": total}


@app.delete("/api/dio-data/admin/record")
def admin_delete_single_record(
    payload: AdminDeleteRecordRequest,
    _admin: AdminUser = Depends(require_admin_user),
    session: Session = Depends(get_session),
):
    """按记录类型、主键 ID 与匿名用户哈希精确删除单条记录"""
    model_cls = {
        RecordType.test: TestSubmission,
        RecordType.game: GameRecord,
        RecordType.feedback: FeedbackMessage,
    }[payload.type]

    row = session.get(model_cls, payload.id)
    if not row or row.subject_hash != payload.subject or row.app_version != payload.appVersion:
        raise DioApiError(404, "未找到要删除的记录")

    session.delete(row)
    session.commit()
    return {"ok": True}


# =====================================================================
# 4. 本地前端联调静态托管（访问 / 自动跳转至 v1.2 首页，访问 /collect 跳转至管理台）
# =====================================================================

FRONTEND_ROOT = Path(__file__).resolve().parent.parent.parent / "frontend"

if FRONTEND_ROOT.is_dir():
    @app.get("/", include_in_schema=False)
    def _root_redirect():
        return RedirectResponse(url="/workbench/dio-home-demo-v1.2/index.html")

    @app.get("/collect", include_in_schema=False)
    def _collect_redirect():
        return RedirectResponse(url="/workbench/dio-home-demo-v1.2/collect.html")

    if (FRONTEND_ROOT / "workbench").is_dir():
        app.mount("/workbench", StaticFiles(directory=str(FRONTEND_ROOT / "workbench"), html=True), name="v12-workbench")
    if (FRONTEND_ROOT / "dio").is_dir():
        app.mount("/dio", StaticFiles(directory=str(FRONTEND_ROOT / "dio"), html=True), name="v12-dio")

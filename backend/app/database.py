"""
数据库连接引擎与无损结构迁移模块：
- 本地默认 SQLite（WAL 并发模式 + 外键约束）
- 云端自动识别 postgres:// / postgresql:// 并切换为 psycopg3 + 连接池自动保活
- 内置幂等列迁移检查，确保已有 Neon PostgreSQL 生产表升级时不丢失数据、不报错
"""
import os
import time
from pathlib import Path
from sqlalchemy import event, inspect, text
from sqlmodel import Session, SQLModel, create_engine

BASE_DIR = Path(__file__).resolve().parent.parent
DATA_DIR = BASE_DIR / "data"
DATA_DIR.mkdir(parents=True, exist_ok=True)

DEFAULT_SQLITE_URL = f"sqlite:///{(DATA_DIR / 'dio_v12.db').as_posix()}"


def normalize_database_url(raw_url: str) -> str:
    """将云平台常见的 postgres:// 或 postgresql:// 自动转换为 SQLAlchemy 2 + psycopg3 驱动格式"""
    url = raw_url.strip()
    if url.startswith("postgres://"):
        return "postgresql+psycopg://" + url[len("postgres://") :]
    if url.startswith("postgresql://"):
        return "postgresql+psycopg://" + url[len("postgresql://") :]
    return url


DATABASE_URL = normalize_database_url(os.getenv("DATABASE_URL", DEFAULT_SQLITE_URL))
is_sqlite = DATABASE_URL.startswith("sqlite")

if is_sqlite:
    engine = create_engine(DATABASE_URL, connect_args={"check_same_thread": False})

    @event.listens_for(engine, "connect")
    def _configure_sqlite(dbapi_connection, _connection_record):
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA journal_mode=WAL;")
        cursor.execute("PRAGMA foreign_keys=ON;")
        cursor.close()
else:
    # 云端 Serverless PostgreSQL（如 Neon / Supabase）长时间空闲会回收连接，开启 pool_pre_ping 自动重连防报错
    engine = create_engine(
        DATABASE_URL,
        pool_pre_ping=True,
        pool_recycle=300,
    )


def get_db_dialect_name(target_engine=None) -> str:
    eng = target_engine or engine
    name = eng.dialect.name.lower()
    if "postgres" in name:
        return "PostgreSQL"
    if "sqlite" in name:
        return "SQLite (WAL)"
    return name


def measure_db_latency_ms(session: Session) -> float:
    t0 = time.perf_counter()
    session.exec(text("SELECT 1")).first()
    return round((time.perf_counter() - t0) * 1000.0, 2)


def run_schema_migrations(target_engine=None) -> None:
    """
    幂等执行线上已有表的增量列迁移（兼容 SQLite 与 PostgreSQL）。
    当 Neon 生产库已存在旧版 feedback_messages 表时，安全补齐 status 与 admin_note 列。
    """
    eng = target_engine or engine
    insp = inspect(eng)
    table_names = set(insp.get_table_names())
    if "feedback_messages" in table_names:
        existing_cols = {c["name"] for c in insp.get_columns("feedback_messages")}
        with eng.begin() as conn:
            if "status" not in existing_cols:
                conn.execute(
                    text("ALTER TABLE feedback_messages ADD COLUMN status VARCHAR(24) NOT NULL DEFAULT 'pending'")
                )
            if "admin_note" not in existing_cols:
                conn.execute(
                    text("ALTER TABLE feedback_messages ADD COLUMN admin_note TEXT")
                )


def init_db(target_engine=None) -> None:
    """根据 models.py 自动创建缺失的数据表，并执行增量列迁移"""
    from . import models  # noqa: F401
    eng = target_engine or engine
    SQLModel.metadata.create_all(eng)
    run_schema_migrations(eng)


def get_session():
    """FastAPI 依赖注入：每个 HTTP 请求自动分配一个数据库会话，结束后自动归还"""
    with Session(engine) as session:
        yield session

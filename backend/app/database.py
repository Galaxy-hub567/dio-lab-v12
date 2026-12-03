"""
数据库连接引擎（本地默认 SQLite WAL；云端自动识别 postgres:// 或 postgresql:// 并启用连接池防断连）
"""
import os
from pathlib import Path
from sqlalchemy import event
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


def init_db() -> None:
    """根据 models.py 中的类定义自动创建所有数据表（已存在则跳过）"""
    from . import models  # noqa: F401
    SQLModel.metadata.create_all(engine)


def get_session():
    """FastAPI 依赖注入：每个 HTTP 请求自动分配一个数据库会话，结束后自动归还"""
    with Session(engine) as session:
        yield session

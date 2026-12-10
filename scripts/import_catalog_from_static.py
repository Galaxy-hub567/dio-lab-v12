"""
D.I.O Lab v1.2 静态资源中心 -> 数据库（catalog_items）一次性幂等迁移导入脚本

用法：
  # 1. 预览导入（默认 dry-run，不写库，检查新增、跳过、错误和各分类计数）
  python scripts/import_catalog_from_static.py --dry-run

  # 2. 正式执行导入（按 key 幂等，跳过已有记录，绝不覆盖管理员编辑或下架状态）
  python scripts/import_catalog_from_static.py --apply

  # 3. 指定目标数据库连接（如生产 Neon PostgreSQL）
  python scripts/import_catalog_from_static.py --apply --database-url "postgresql://..."
"""
import argparse
import os
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
BACKEND_DIR = ROOT / "backend"
sys.path.insert(0, str(BACKEND_DIR))


def main() -> int:
    parser = argparse.ArgumentParser(description="将静态资源中心与博客数据幂等导入 catalog_items 数据库表。")
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--dry-run", action="store_true", help="仅预览导入计划并校验快照，不写入数据库（默认）")
    mode.add_argument("--apply", action="store_true", help="正式执行建表并导入未存在的目录条目")
    parser.add_argument("--database-url", default="", help="可选覆盖 DATABASE_URL（默认读取环境变量或本地 SQLite）")
    args = parser.parse_args()

    if args.database_url:
        os.environ["DATABASE_URL"] = args.database_url.strip()

    from dotenv import load_dotenv
    from sqlmodel import Session

    load_dotenv(BACKEND_DIR / ".env")
    import app.database as db
    from app.catalog import import_static_catalog_into_db

    dry_run = not args.apply
    db.init_db()

    with Session(db.engine) as session:
        report = import_static_catalog_into_db(session, dry_run=dry_run)

    mode_label = "DRY-RUN 预览（未写库）" if dry_run else "APPLY 正式导入"
    print(f"=== D.I.O Lab 动态资源中心迁移报告 [{mode_label}] ===")
    print(f"目标数据库引擎：{db.get_db_dialect_name(db.engine)}")
    print(f"解析快照总条目：{report['totalParsed']}")
    print(f"本次预计/实际新增：{report['added']}")
    print(f"跳过已存在记录：{report['skippedExisting']}")
    print(f"各分类计数：{report['byType']}")

    if report["errors"]:
        print(f"\n[ERROR] 发现 {len(report['errors'])} 项快照校验错误（已中止写入）：")
        for err in report["errors"]:
            print(f"  - {err}")
        return 1

    print("\n校验全部通过，零断图、零重复、零缺失正文。")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

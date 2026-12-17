"""
D.I.O Lab v1.3 动态认知训练游戏库与导入引擎（Cogmed × Lumosity × 自定义 JSON 导入）

核心职责：
1. 数据库 `game_definitions` 表作为认知训练游戏库的唯一真相来源（内置 D.I.O 5 款 + Cogmed 2 款 + Lumosity 3 款 = 10 款默认上线游戏）
2. 支持管理员通过 `POST /api/dio-data/admin/games/import` 一键导入内置进阶扩展包（Cogmed 旋转矩阵 / Lumosity 空间极速匹配 / 星群扫描）或导入任意自定义 JSON 游戏定义包
3. 提供统一的动态服务端难度快照与成绩计算引擎 `compute_dynamic_game_result`，100% 兼容原有 5 款游戏，并支持全部 5 种参数化 Cogmed/Lumosity 引擎与任意 `custom_metrics` 导入游戏
"""
import json
import re
from typing import Any, Dict, List, Optional, Tuple

from sqlalchemy.exc import IntegrityError
from sqlmodel import Session, select

from .models import (
    AdminGameCreateRequest,
    AdminGameImportRequest,
    AdminGameUpdateRequest,
    CatalogItemStatus,
    GameDefinition,
    utc_now,
)
from .security import sanitize_text_input

GAME_CODE_RE = re.compile(r"^[a-z][a-z0-9_-]{1,39}$")
VALID_DOMAINS = {"working_memory", "attention", "flexibility", "processing_speed", "inhibition", "emotion"}
VALID_INSPIRATIONS = {"dio_core", "cogmed", "lumosity", "custom"}
VALID_ENGINES = {"legacy_builtin", "grid_span", "digit_span", "flanker", "speed_match", "rule_switch", "custom_metrics"}
VALID_AGES = {"young", "youth", "adult", "senior"}


class GameRegistryError(Exception):
    def __init__(self, status_code: int, message: str):
        self.status_code = status_code
        self.message = message
        super().__init__(message)


# =====================================================================
# 默认内置 10 款游戏定义（原 D.I.O 5 款 + Cogmed 2 款 + Lumosity 3 款）
# =====================================================================

BUILTIN_GAMES: List[Dict[str, Any]] = [
    # --- 原有 D.I.O Core 5 款（100% 兼容 focus.html） ---
    {
        "code": "schulte",
        "name": "舒尔特方格",
        "emoji": "🔢",
        "domain": "attention",
        "inspiration": "dio_core",
        "engine_type": "legacy_builtin",
        "tagline": "视觉搜索与注意力广度 · 1–2 分钟",
        "how_to_play": "按从小到大的顺序依次点击方格中的数字。点错不会结束，但会记录失误次数。",
        "scientific_rationale": "经典视觉扫描与选择性注意训练，帮助评估视野搜索速度与持续专注稳定性。",
        "target_ages": ["young", "youth", "adult", "senior"],
        "age_config": {
            "young": {"gridSize": 3},
            "youth": {"gridSize": 5},
            "adult": {"gridSize": 5},
            "senior": {"gridSize": 4},
        },
        "scoring_schema": {"primaryMetric": "elapsedMs", "direction": "lower_better", "unit": "ms"},
        "sort_order": 1,
    },
    {
        "code": "gonogo",
        "name": "红绿灯反应",
        "emoji": "🚦",
        "domain": "inhibition",
        "inspiration": "dio_core",
        "engine_type": "legacy_builtin",
        "tagline": "冲动抑制与 Go/No-Go 反应 · 1–2 分钟",
        "how_to_play": "看到绿灯尽快点击或按空格；看到红灯时忍住不要按。",
        "scientific_rationale": "经典 Go/No-Go 范式，量化反应抑制能力（误按 False Alarm）与反应时波动。",
        "target_ages": ["young", "youth", "adult", "senior"],
        "age_config": {
            "young": {"trials": 16, "stimulusMs": 1300},
            "youth": {"trials": 24, "stimulusMs": 850},
            "adult": {"trials": 24, "stimulusMs": 800},
            "senior": {"trials": 16, "stimulusMs": 1500},
        },
        "scoring_schema": {"primaryMetric": "accuracy", "direction": "higher_better", "unit": "%"},
        "sort_order": 2,
    },
    {
        "code": "memory",
        "name": "记忆翻牌",
        "emoji": "🃏",
        "domain": "working_memory",
        "inspiration": "dio_core",
        "engine_type": "legacy_builtin",
        "tagline": "空间位置与视觉短时记忆 · 2 分钟",
        "how_to_play": "每次翻开两张牌寻找相同图案，尽量用更少的步数和用时配对全部卡片。",
        "scientific_rationale": "视觉空间短时配对任务，训练位置编码与信息刷新。",
        "target_ages": ["young", "youth", "adult", "senior"],
        "age_config": {
            "young": {"pairs": 6, "previewMs": 2500},
            "youth": {"pairs": 8, "previewMs": 0},
            "adult": {"pairs": 10, "previewMs": 0},
            "senior": {"pairs": 6, "previewMs": 2500},
        },
        "scoring_schema": {"primaryMetric": "moves", "direction": "lower_better", "unit": "步"},
        "sort_order": 3,
    },
    {
        "code": "stroop",
        "name": "颜色干扰",
        "emoji": "🎨",
        "domain": "inhibition",
        "inspiration": "dio_core",
        "engine_type": "legacy_builtin",
        "tagline": "抗干扰力与 Stroop 抑制 · 1 分钟",
        "how_to_play": "只看文字的墨水颜色，忽略字面含义，在限时内尽量答对更多题。",
        "scientific_rationale": "经典 Stroop 色词干扰范式，同时与 Lumosity Color Match 同源，锻炼冲突监控与抗干扰能力。",
        "target_ages": ["young", "youth", "adult", "senior"],
        "age_config": {
            "young": {"colors": 3, "limitSeconds": 40},
            "youth": {"colors": 4, "limitSeconds": 45},
            "adult": {"colors": 4, "limitSeconds": 45},
            "senior": {"colors": 4, "limitSeconds": 60},
        },
        "scoring_schema": {"primaryMetric": "correct", "direction": "higher_better", "unit": "题"},
        "sort_order": 4,
    },
    {
        "code": "breath",
        "name": "呼吸气泡",
        "emoji": "🫧",
        "domain": "emotion",
        "inspiration": "dio_core",
        "engine_type": "legacy_builtin",
        "tagline": "情绪节律与自主神经放松 · 1–2 分钟",
        "how_to_play": "跟随气泡吸气、屏息、呼气的节奏完成多轮呼吸练习。",
        "scientific_rationale": "节律呼吸引导（Box Breathing / 4-2-6），辅助平复焦虑与过载情绪。",
        "target_ages": ["young", "youth", "adult", "senior"],
        "age_config": {
            "young": {"phases": [3, 1, 3, 0], "rounds": 3},
            "youth": {"phases": [4, 4, 4, 4], "rounds": 5},
            "adult": {"phases": [4, 4, 4, 4], "rounds": 5},
            "senior": {"phases": [4, 2, 6, 0], "rounds": 5},
        },
        "scoring_schema": {"primaryMetric": "practiceSeconds", "direction": "higher_better", "unit": "秒"},
        "sort_order": 5,
    },
    # --- 参考 Cogmed 的 2 款自适应工作记忆训练 ---
    {
        "code": "grid_span",
        "name": "空间矩阵回溯",
        "emoji": "🧩",
        "domain": "working_memory",
        "inspiration": "cogmed",
        "engine_type": "grid_span",
        "tagline": "参考 Cogmed Visual Data Link / Lumosity Memory Matrix · 自适应空间广度",
        "how_to_play": "观察方阵中依次亮起的格子，演示结束后按要求顺序（正序或倒序）复现点击。连续答对自动增加广度，失误自动回退。",
        "scientific_rationale": "借鉴 Cogmed 经典的 Corsi Block 空间工作记忆自适应阶梯算法（Parametrically Adaptive），始终让你在当前记忆广度边界练习。",
        "target_ages": ["young", "youth", "adult", "senior"],
        "age_config": {
            "young": {"gridSize": 3, "startSpan": 2, "maxSpanCap": 6, "trials": 6, "flashMs": 750, "reverse": False},
            "youth": {"gridSize": 4, "startSpan": 3, "maxSpanCap": 8, "trials": 8, "flashMs": 600, "reverse": False},
            "adult": {"gridSize": 4, "startSpan": 4, "maxSpanCap": 9, "trials": 8, "flashMs": 550, "reverse": True},
            "senior": {"gridSize": 3, "startSpan": 2, "maxSpanCap": 6, "trials": 6, "flashMs": 850, "reverse": False},
        },
        "scoring_schema": {"primaryMetric": "maxSpan", "direction": "higher_better", "unit": "格"},
        "sort_order": 11,
    },
    {
        "code": "digit_span",
        "name": "逆序数字序列",
        "emoji": "🔢",
        "domain": "working_memory",
        "inspiration": "cogmed",
        "engine_type": "digit_span",
        "tagline": "参考 Cogmed Input Module · 言语/数字工作记忆倒背",
        "how_to_play": "屏幕逐个闪现一串数字，演示结束后请用数字键盘按「倒序」（儿童/老年可选正序）输入。每轮按正确率动态升降序列长度。",
        "scientific_rationale": "借鉴 Cogmed 标志性的倒背数字广度任务（Backward Digit Span），要求在工作记忆中同时保持并主动翻转信息顺序。",
        "target_ages": ["young", "youth", "adult", "senior"],
        "age_config": {
            "young": {"startSpan": 3, "maxSpanCap": 6, "trials": 6, "stepMs": 900, "reverse": False},
            "youth": {"startSpan": 3, "maxSpanCap": 8, "trials": 8, "stepMs": 750, "reverse": True},
            "adult": {"startSpan": 4, "maxSpanCap": 9, "trials": 8, "stepMs": 700, "reverse": True},
            "senior": {"startSpan": 3, "maxSpanCap": 7, "trials": 6, "stepMs": 950, "reverse": True},
        },
        "scoring_schema": {"primaryMetric": "maxSpan", "direction": "higher_better", "unit": "位"},
        "sort_order": 12,
    },
    # --- 参考 Lumosity 的 3 款注意过滤 / 加工速度 / 认知灵活训练 ---
    {
        "code": "flanker",
        "name": "候鸟定向追踪",
        "emoji": "🕊️",
        "domain": "attention",
        "inspiration": "lumosity",
        "engine_type": "flanker",
        "tagline": "参考 Lumosity Lost in Migration · 选择性注意与侧翼抗干扰",
        "how_to_play": "屏幕出现一排 5 个方向箭头（中间为领头鸟，四周为干扰群）。请忽略周围方向，仅按「正中间」箭头的方向点击或按方向键！",
        "scientific_rationale": "源自 Eriksen Flanker 范式与 Lumosity 热门游戏 Lost in Migration，直接量化冲突抑制代价（Flanker Effect = 不一致反应时 − 一致反应时）。",
        "target_ages": ["young", "youth", "adult", "senior"],
        "age_config": {
            "young": {"trials": 16, "incongruentRatio": 0.4, "timeoutMs": 3200},
            "youth": {"trials": 24, "incongruentRatio": 0.5, "timeoutMs": 2200},
            "adult": {"trials": 24, "incongruentRatio": 0.55, "timeoutMs": 2000},
            "senior": {"trials": 18, "incongruentRatio": 0.45, "timeoutMs": 3200},
        },
        "scoring_schema": {"primaryMetric": "accuracy", "direction": "higher_better", "unit": "%"},
        "sort_order": 13,
    },
    {
        "code": "speed_match",
        "name": "极速符号匹配",
        "emoji": "⚡",
        "domain": "processing_speed",
        "inspiration": "lumosity",
        "engine_type": "speed_match",
        "tagline": "参考 Lumosity Speed Match · 1-Back / 2-Back 极速信息加工",
        "how_to_play": "快速判断当前卡片上的几何符号与「前 1 张」（成人/青少年可升级前 2 张）是否完全一致！按 ←(不同) / →(相同) 或点击按钮抢答。",
        "scientific_rationale": "结合 Lumosity Speed Match 与 N-Back 工作记忆更新范式，训练快速视觉识别、信息刷新与在时间压力下的准确决策。",
        "target_ages": ["young", "youth", "adult", "senior"],
        "age_config": {
            "young": {"nBack": 1, "limitSeconds": 40, "symbolCount": 4},
            "youth": {"nBack": 1, "limitSeconds": 45, "symbolCount": 5},
            "adult": {"nBack": 2, "limitSeconds": 45, "symbolCount": 5},
            "senior": {"nBack": 1, "limitSeconds": 50, "symbolCount": 4},
        },
        "scoring_schema": {"primaryMetric": "score", "direction": "higher_better", "unit": "分"},
        "sort_order": 14,
    },
    {
        "code": "rule_switch",
        "name": "双轨规则切换",
        "emoji": "🍃",
        "domain": "flexibility",
        "inspiration": "lumosity",
        "engine_type": "rule_switch",
        "tagline": "参考 Lumosity Ebb & Flow / Brain Shift · 任务切换与认知灵活度",
        "how_to_play": "绿色提示卡出现时按「箭头朝向」判断（左/右）；琥珀色提示卡出现时按「卡片颜色」判断（青色=左 / 珊瑚色=右）。规则随时切换！",
        "scientific_rationale": "借鉴 Lumosity Ebb and Flow & Brain Shift 的任务切换范式（Task-Switching），直接量化大脑的切换代价（Switch Cost = 切换轮反应时 − 重复轮反应时）。",
        "target_ages": ["young", "youth", "adult", "senior"],
        "age_config": {
            "young": {"trials": 16, "switchProbability": 0.35},
            "youth": {"trials": 24, "switchProbability": 0.45},
            "adult": {"trials": 24, "switchProbability": 0.5},
            "senior": {"trials": 18, "switchProbability": 0.35},
        },
        "scoring_schema": {"primaryMetric": "accuracy", "direction": "higher_better", "unit": "%"},
        "sort_order": 15,
    },
]


# =====================================================================
# 可供管理员一键导入的 Cogmed / Lumosity 进阶扩展包（演示动态导入能力）
# =====================================================================

IMPORTABLE_PRESET_PACKS: Dict[str, List[Dict[str, Any]]] = {
    "cogmed_advanced": [
        {
            "code": "cogmed_reverse_matrix",
            "name": "Cogmed 进阶 · 5×5 逆序星阵",
            "emoji": "🌌",
            "domain": "working_memory",
            "inspiration": "cogmed",
            "engineType": "grid_span",
            "tagline": "参考 Cogmed Rotating/Reverse Matrix · 高阶逆序空间广度",
            "howToPlay": "在更大的 5×5 矩阵中观察亮点顺序，然后以「完全相反的顺序」依次点出，挑战高阶空间工作记忆上限。",
            "scientificRationale": "在 Corsi 空间广度基础上叠加逆序操纵负荷，专门强化视空间工作记忆的中央执行成分。",
            "targetAges": ["youth", "adult"],
            "ageConfig": {
                "youth": {"gridSize": 5, "startSpan": 3, "maxSpanCap": 9, "trials": 8, "flashMs": 550, "reverse": True},
                "adult": {"gridSize": 5, "startSpan": 4, "maxSpanCap": 10, "trials": 10, "flashMs": 500, "reverse": True},
            },
            "scoringSchema": {"primaryMetric": "maxSpan", "direction": "higher_better", "unit": "格"},
            "sortOrder": 21,
        },
        {
            "code": "cogmed_digit_sprint",
            "name": "Cogmed 进阶 · 极速倒背冲刺",
            "emoji": "🎯",
            "domain": "working_memory",
            "inspiration": "cogmed",
            "engineType": "digit_span",
            "tagline": "参考 Cogmed RM 高频倒背 · 快节奏数字翻转",
            "howToPlay": "数字闪现速度加快至 550ms/位，需在短时间内记住并倒序复现 4–10 位数字序列。",
            "scientificRationale": "压缩编码窗口以检验工作记忆刷新速度与抗衰减韧性。",
            "targetAges": ["youth", "adult"],
            "ageConfig": {
                "youth": {"startSpan": 4, "maxSpanCap": 9, "trials": 8, "stepMs": 580, "reverse": True},
                "adult": {"startSpan": 4, "maxSpanCap": 10, "trials": 10, "stepMs": 520, "reverse": True},
            },
            "scoringSchema": {"primaryMetric": "maxSpan", "direction": "higher_better", "unit": "位"},
            "sortOrder": 22,
        },
    ],
    "lumosity_advanced": [
        {
            "code": "lumosity_speed_2back",
            "name": "Lumosity 进阶 · 极速 2-Back 闪电战",
            "emoji": "🚀",
            "domain": "processing_speed",
            "inspiration": "lumosity",
            "engineType": "speed_match",
            "tagline": "参考 Lumosity Speed Match / Memory Match Overdrive · 60 秒双步刷新",
            "howToPlay": "连续 60 秒判断当前符号是否与「前 2 张」一致，保持高速连击并避免误判。",
            "scientificRationale": "2-Back 高频刷新考验工作记忆容量与持续时间压力下的选择性抑制。",
            "targetAges": ["youth", "adult"],
            "ageConfig": {
                "youth": {"nBack": 2, "limitSeconds": 50, "symbolCount": 5},
                "adult": {"nBack": 2, "limitSeconds": 60, "symbolCount": 6},
            },
            "scoringSchema": {"primaryMetric": "score", "direction": "higher_better", "unit": "分"},
            "sortOrder": 23,
        },
        {
            "code": "lumosity_high_conflict_flanker",
            "name": "Lumosity 进阶 · 高冲突风暴领航",
            "emoji": "🦅",
            "domain": "attention",
            "inspiration": "lumosity",
            "engineType": "flanker",
            "tagline": "参考 Lumosity Lost in Migration 高难版 · 75% 冲突干扰率",
            "howToPlay": "超过七成回合四周干扰箭头与中间目标相反，且作答时限缩短，专注锁定中心！",
            "scientificRationale": "高比例不一致试次显著提高前扣带皮层冲突监测负荷，适合进阶注意过滤训练。",
            "targetAges": ["youth", "adult"],
            "ageConfig": {
                "youth": {"trials": 28, "incongruentRatio": 0.7, "timeoutMs": 1700},
                "adult": {"trials": 30, "incongruentRatio": 0.75, "timeoutMs": 1500},
            },
            "scoringSchema": {"primaryMetric": "accuracy", "direction": "higher_better", "unit": "%"},
            "sortOrder": 24,
        },
    ],
}


def _iso_utc(dt) -> Optional[str]:
    if dt is None:
        return None
    if dt.tzinfo is None:
        from datetime import timezone
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.isoformat().replace("+00:00", "Z")


def serialize_game_definition(row: GameDefinition) -> Dict[str, Any]:
    return {
        "id": row.id,
        "code": row.code,
        "name": row.name,
        "emoji": row.emoji,
        "domain": row.domain,
        "inspiration": row.inspiration,
        "engineType": row.engine_type,
        "tagline": row.tagline,
        "howToPlay": row.how_to_play,
        "scientificRationale": row.scientific_rationale,
        "targetAges": json.loads(row.target_ages_json or "[]"),
        "ageConfig": json.loads(row.age_config_json or "{}"),
        "scoringSchema": json.loads(row.scoring_schema_json or "{}"),
        "status": row.status,
        "sortOrder": row.sort_order,
        "isBuiltin": row.is_builtin,
        "createdAt": _iso_utc(row.created_at),
        "updatedAt": _iso_utc(row.updated_at),
        "publishedAt": _iso_utc(row.published_at),
    }


def ensure_games_bootstrapped_if_empty(session: Session) -> int:
    """幂等初始化内置 10 款游戏（保留管理员已有自定义修改）"""
    existing_codes = set(session.exec(select(GameDefinition.code)).all())
    added = 0
    now = utc_now()
    for spec in BUILTIN_GAMES:
        if spec["code"] in existing_codes:
            continue
        row = GameDefinition(
            code=spec["code"],
            name=spec["name"],
            emoji=spec["emoji"],
            domain=spec["domain"],
            inspiration=spec["inspiration"],
            engine_type=spec["engine_type"],
            tagline=spec["tagline"],
            how_to_play=spec["how_to_play"],
            scientific_rationale=spec["scientific_rationale"],
            target_ages_json=json.dumps(spec["target_ages"], ensure_ascii=False),
            age_config_json=json.dumps(spec["age_config"], ensure_ascii=False),
            scoring_schema_json=json.dumps(spec["scoring_schema"], ensure_ascii=False),
            status="published",
            sort_order=spec["sort_order"],
            is_builtin=True,
            created_at=now,
            updated_at=now,
            published_at=now,
        )
        session.add(row)
        added += 1
    if added > 0:
        session.commit()
    return added


def _validate_game_fields(domain: str, inspiration: str, engine_type: str, target_ages: List[str]) -> Tuple[str, str, str, List[str]]:
    d = domain.strip().lower()
    if d not in VALID_DOMAINS:
        raise GameRegistryError(400, f"不支持的认知域：{domain}（可选：{', '.join(sorted(VALID_DOMAINS))}）")
    insp = inspiration.strip().lower()
    if insp not in VALID_INSPIRATIONS:
        raise GameRegistryError(400, f"不支持的参考来源：{inspiration}（可选：{', '.join(sorted(VALID_INSPIRATIONS))}）")
    eng = engine_type.strip().lower()
    if eng not in VALID_ENGINES:
        raise GameRegistryError(400, f"不支持的游戏引擎模板：{engine_type}（可选：{', '.join(sorted(VALID_ENGINES))}）")
    ages = [a.strip().lower() for a in target_ages if a.strip().lower() in VALID_AGES]
    if not ages:
        ages = ["young", "youth", "adult", "senior"]
    return d, insp, eng, ages


def list_public_games(
    session: Session,
    age: Optional[str] = None,
    domain: Optional[str] = None,
    inspiration: Optional[str] = None,
    engine_type: Optional[str] = None,
) -> Dict[str, Any]:
    rows = session.exec(
        select(GameDefinition)
        .where(GameDefinition.status == "published")
        .order_by(GameDefinition.sort_order.asc(), GameDefinition.id.asc())
    ).all()
    items = []
    for r in rows:
        ser = serialize_game_definition(r)
        if age and age != "all" and age not in ser["targetAges"]:
            continue
        if domain and domain != "all" and ser["domain"] != domain:
            continue
        if inspiration and inspiration != "all" and ser["inspiration"] != inspiration:
            continue
        if engine_type and engine_type != "all" and ser["engineType"] != engine_type:
            continue
        items.append(ser)
    return {
        "items": items,
        "total": len(items),
        "presetPacks": list(IMPORTABLE_PRESET_PACKS.keys()),
    }


def get_public_game(session: Session, code: str) -> Dict[str, Any]:
    row = session.exec(
        select(GameDefinition).where(GameDefinition.code == code, GameDefinition.status == "published")
    ).first()
    if not row:
        raise GameRegistryError(404, f"未找到已发布的游戏：{code}")
    return serialize_game_definition(row)


def list_admin_games(session: Session, status: Optional[str] = None) -> Dict[str, Any]:
    stmt = select(GameDefinition).order_by(GameDefinition.sort_order.asc(), GameDefinition.id.asc())
    if status and status != "all":
        stmt = stmt.where(GameDefinition.status == status)
    rows = session.exec(stmt).all()
    all_rows = session.exec(select(GameDefinition.status)).all()
    counts = {"published": 0, "draft": 0, "archived": 0}
    for st in all_rows:
        if st in counts:
            counts[st] += 1
    return {
        "items": [serialize_game_definition(r) for r in rows],
        "total": len(rows),
        "statusCounts": counts,
        "availablePresetPacks": {
            k: [{"code": g["code"], "name": g["name"], "inspiration": g["inspiration"], "engineType": g["engineType"]} for g in v]
            for k, v in IMPORTABLE_PRESET_PACKS.items()
        },
    }


def create_game_definition(
    session: Session,
    payload: AdminGameCreateRequest,
    admin_username: str,
    ip_hint: Optional[str] = None,
) -> Dict[str, Any]:
    from .services import record_audit_log

    code = payload.code.strip().lower()
    if not GAME_CODE_RE.match(code):
        raise GameRegistryError(400, "游戏编码仅允许小写字母开头及数字/下划线/连字符")
    domain, insp, eng, ages = _validate_game_fields(payload.domain, payload.inspiration, payload.engineType, payload.targetAges)

    now = utc_now()
    row = GameDefinition(
        code=code,
        name=sanitize_text_input(payload.name),
        emoji=(payload.emoji or "🧠")[:16],
        domain=domain,
        inspiration=insp,
        engine_type=eng,
        tagline=sanitize_text_input(payload.tagline),
        how_to_play=sanitize_text_input(payload.howToPlay),
        scientific_rationale=sanitize_text_input(payload.scientificRationale),
        target_ages_json=json.dumps(ages, ensure_ascii=False),
        age_config_json=json.dumps(payload.ageConfig or {}, ensure_ascii=False),
        scoring_schema_json=json.dumps(payload.scoringSchema or {}, ensure_ascii=False),
        status=payload.status.value,
        sort_order=payload.sortOrder,
        is_builtin=False,
        created_at=now,
        updated_at=now,
        published_at=now if payload.status == CatalogItemStatus.published else None,
    )
    session.add(row)
    try:
        session.flush()
    except IntegrityError as exc:
        session.rollback()
        raise GameRegistryError(409, f"游戏编码 `{code}` 已存在，请换一个编码或使用导入覆盖模式") from exc

    record_audit_log(
        session,
        admin_username,
        "game_create",
        f"新增游戏 `{row.code}`（{row.name} · 引擎 {row.engine_type}）",
        ip_hint,
        commit=False,
    )
    session.commit()
    session.refresh(row)
    return serialize_game_definition(row)


def update_game_definition(
    session: Session,
    game_id: int,
    payload: AdminGameUpdateRequest,
    admin_username: str,
    ip_hint: Optional[str] = None,
) -> Dict[str, Any]:
    from .services import record_audit_log

    row = session.get(GameDefinition, game_id)
    if not row:
        raise GameRegistryError(404, f"未找到游戏 ID={game_id}")

    fields = payload.model_fields_set
    if "name" in fields and payload.name is not None:
        row.name = sanitize_text_input(payload.name)
    if "emoji" in fields and payload.emoji is not None:
        row.emoji = payload.emoji[:16]
    if "domain" in fields and payload.domain is not None:
        d, _, _, _ = _validate_game_fields(payload.domain, row.inspiration, row.engine_type, json.loads(row.target_ages_json or "[]"))
        row.domain = d
    if "inspiration" in fields and payload.inspiration is not None:
        _, insp, _, _ = _validate_game_fields(row.domain, payload.inspiration, row.engine_type, json.loads(row.target_ages_json or "[]"))
        row.inspiration = insp
    if "engineType" in fields and payload.engineType is not None:
        _, _, eng, _ = _validate_game_fields(row.domain, row.inspiration, payload.engineType, json.loads(row.target_ages_json or "[]"))
        row.engine_type = eng
    if "tagline" in fields and payload.tagline is not None:
        row.tagline = sanitize_text_input(payload.tagline)
    if "howToPlay" in fields and payload.howToPlay is not None:
        row.how_to_play = sanitize_text_input(payload.howToPlay)
    if "scientificRationale" in fields and payload.scientificRationale is not None:
        row.scientific_rationale = sanitize_text_input(payload.scientificRationale)
    if "targetAges" in fields and payload.targetAges is not None:
        _, _, _, ages = _validate_game_fields(row.domain, row.inspiration, row.engine_type, payload.targetAges)
        row.target_ages_json = json.dumps(ages, ensure_ascii=False)
    if "ageConfig" in fields and payload.ageConfig is not None:
        row.age_config_json = json.dumps(payload.ageConfig, ensure_ascii=False)
    if "scoringSchema" in fields and payload.scoringSchema is not None:
        row.scoring_schema_json = json.dumps(payload.scoringSchema, ensure_ascii=False)
    if "sortOrder" in fields and payload.sortOrder is not None:
        row.sort_order = payload.sortOrder

    row.updated_at = utc_now()
    session.add(row)
    record_audit_log(
        session,
        admin_username,
        "game_update",
        f"更新游戏 `{row.code}` 配置（{row.name}）",
        ip_hint,
        commit=False,
    )
    session.commit()
    session.refresh(row)
    return serialize_game_definition(row)


def set_game_status(
    session: Session,
    game_id: int,
    new_status: str,
    admin_username: str,
    ip_hint: Optional[str] = None,
) -> Dict[str, Any]:
    from .services import record_audit_log

    row = session.get(GameDefinition, game_id)
    if not row:
        raise GameRegistryError(404, f"未找到游戏 ID={game_id}")
    now = utc_now()
    row.status = new_status
    row.updated_at = now
    if new_status == "published" and row.published_at is None:
        row.published_at = now
    session.add(row)
    action = "game_publish" if new_status == "published" else "game_unpublish"
    record_audit_log(
        session,
        admin_username,
        action,
        f"{'发布' if new_status == 'published' else '下架'}游戏 `{row.code}`（{row.name}）",
        ip_hint,
        commit=False,
    )
    session.commit()
    session.refresh(row)
    return serialize_game_definition(row)


def import_games_pack(
    session: Session,
    payload: AdminGameImportRequest,
    admin_username: str,
    ip_hint: Optional[str] = None,
) -> Dict[str, Any]:
    """一键导入内置 Cogmed/Lumosity 进阶扩展包或自定义 JSON 游戏数组（幂等事务）"""
    from .services import record_audit_log

    incoming: List[AdminGameCreateRequest] = []
    if payload.presetPack:
        pack = payload.presetPack.strip().lower()
        if pack == "all_presets":
            for items in IMPORTABLE_PRESET_PACKS.values():
                incoming.extend(AdminGameCreateRequest(**g) for g in items)
        elif pack in IMPORTABLE_PRESET_PACKS:
            incoming.extend(AdminGameCreateRequest(**g) for g in IMPORTABLE_PRESET_PACKS[pack])
        else:
            raise GameRegistryError(400, f"未知的预置游戏包：{payload.presetPack}（可选：cogmed_advanced | lumosity_advanced | all_presets）")

    if payload.games:
        incoming.extend(payload.games)

    if not incoming:
        raise GameRegistryError(400, "请提供至少一个游戏定义（games）或选择一个预置扩展包（presetPack）")

    created_codes: List[str] = []
    updated_codes: List[str] = []
    skipped_codes: List[str] = []
    now = utc_now()

    for spec in incoming:
        code = spec.code.strip().lower()
        if not GAME_CODE_RE.match(code):
            raise GameRegistryError(400, f"非法游戏编码：{spec.code}")
        domain, insp, eng, ages = _validate_game_fields(spec.domain, spec.inspiration, spec.engineType, spec.targetAges)
        target_status = "published" if payload.autoPublish else spec.status.value

        existing = session.exec(select(GameDefinition).where(GameDefinition.code == code)).first()
        if existing:
            if not payload.overwrite:
                skipped_codes.append(code)
                continue
            existing.name = sanitize_text_input(spec.name)
            existing.emoji = (spec.emoji or "🧠")[:16]
            existing.domain = domain
            existing.inspiration = insp
            existing.engine_type = eng
            existing.tagline = sanitize_text_input(spec.tagline)
            existing.how_to_play = sanitize_text_input(spec.howToPlay)
            existing.scientific_rationale = sanitize_text_input(spec.scientificRationale)
            existing.target_ages_json = json.dumps(ages, ensure_ascii=False)
            existing.age_config_json = json.dumps(spec.ageConfig or {}, ensure_ascii=False)
            existing.scoring_schema_json = json.dumps(spec.scoringSchema or {}, ensure_ascii=False)
            existing.status = target_status
            existing.sort_order = spec.sortOrder
            existing.updated_at = now
            if target_status == "published" and existing.published_at is None:
                existing.published_at = now
            session.add(existing)
            updated_codes.append(code)
        else:
            row = GameDefinition(
                code=code,
                name=sanitize_text_input(spec.name),
                emoji=(spec.emoji or "🧠")[:16],
                domain=domain,
                inspiration=insp,
                engine_type=eng,
                tagline=sanitize_text_input(spec.tagline),
                how_to_play=sanitize_text_input(spec.howToPlay),
                scientific_rationale=sanitize_text_input(spec.scientificRationale),
                target_ages_json=json.dumps(ages, ensure_ascii=False),
                age_config_json=json.dumps(spec.ageConfig or {}, ensure_ascii=False),
                scoring_schema_json=json.dumps(spec.scoringSchema or {}, ensure_ascii=False),
                status=target_status,
                sort_order=spec.sortOrder,
                is_builtin=False,
                created_at=now,
                updated_at=now,
                published_at=now if target_status == "published" else None,
            )
            session.add(row)
            created_codes.append(code)

    record_audit_log(
        session,
        admin_username,
        "game_import",
        f"导入游戏包（新增 {len(created_codes)} / 更新 {len(updated_codes)} / 跳过 {len(skipped_codes)}）：{','.join((created_codes + updated_codes)[:8])}",
        ip_hint,
        commit=False,
    )
    session.commit()
    return {
        "ok": True,
        "createdCount": len(created_codes),
        "updatedCount": len(updated_codes),
        "skippedCount": len(skipped_codes),
        "created": created_codes,
        "updated": updated_codes,
        "skipped": skipped_codes,
    }


def export_games_pack(session: Session) -> Dict[str, Any]:
    rows = session.exec(select(GameDefinition).order_by(GameDefinition.sort_order.asc(), GameDefinition.id.asc())).all()
    return {
        "format": "dio-game-pack-v1",
        "exportedAt": _iso_utc(utc_now()),
        "count": len(rows),
        "games": [
            {
                "code": r.code,
                "name": r.name,
                "emoji": r.emoji,
                "domain": r.domain,
                "inspiration": r.inspiration,
                "engineType": r.engine_type,
                "tagline": r.tagline,
                "howToPlay": r.how_to_play,
                "scientificRationale": r.scientific_rationale,
                "targetAges": json.loads(r.target_ages_json or "[]"),
                "ageConfig": json.loads(r.age_config_json or "{}"),
                "scoringSchema": json.loads(r.scoring_schema_json or "{}"),
                "status": r.status,
                "sortOrder": r.sort_order,
            }
            for r in rows
        ],
    }


# =====================================================================
# 动态服务端难度快照与成绩计算（兼容原 5 款 + Cogmed/Lumosity + 自定义游戏）
# =====================================================================

def compute_dynamic_game_result(
    session: Session,
    age_group: str,
    game_code: str,
    raw_metrics: Dict[str, Any],
) -> Tuple[Dict[str, Any], Dict[str, Any]]:
    from .services import build_game_difficulty_and_metrics

    # 1. 原有 5 款内置游戏 100% 走原精确逻辑（保证历史回归测试零漂移）
    if game_code in ("schulte", "gonogo", "memory", "stroop", "breath"):
        return build_game_difficulty_and_metrics(age_group, game_code, raw_metrics)

    # 2. 查表验证游戏定义是否已注册
    game_def = session.exec(select(GameDefinition).where(GameDefinition.code == game_code)).first()
    if not game_def:
        raise ValueError(f"未注册的游戏编码：{game_code}（请先在后台游戏库中导入或创建）")

    age_configs = json.loads(game_def.age_config_json or "{}")
    cfg = age_configs.get(age_group) or age_configs.get("adult") or next(iter(age_configs.values()), {})
    eng = game_def.engine_type

    if eng == "grid_span":
        difficulty = {
            "gridSize": int(cfg.get("gridSize", 4)),
            "startSpan": int(cfg.get("startSpan", 3)),
            "trials": int(cfg.get("trials", 8)),
            "reverse": bool(cfg.get("reverse", False)),
        }
        correct = max(0, int(raw_metrics.get("correctTrials", raw_metrics.get("correct", 0))))
        total = max(1, int(raw_metrics.get("trialsCompleted", raw_metrics.get("totalTrials", difficulty["trials"]))))
        max_span = max(0, int(raw_metrics.get("maxSpan", 0)))
        avg_ms = max(0, int(raw_metrics.get("avgResponseMs", 0)))
        metrics = {
            "maxSpan": max_span,
            "correctTrials": correct,
            "trialsCompleted": total,
            "accuracy": round((correct / total) * 100),
            "avgResponseMs": avg_ms,
        }
        return difficulty, metrics

    if eng == "digit_span":
        difficulty = {
            "startSpan": int(cfg.get("startSpan", 3)),
            "trials": int(cfg.get("trials", 8)),
            "stepMs": int(cfg.get("stepMs", 750)),
            "reverse": bool(cfg.get("reverse", True)),
        }
        correct = max(0, int(raw_metrics.get("correctTrials", raw_metrics.get("correct", 0))))
        total = max(1, int(raw_metrics.get("trialsCompleted", raw_metrics.get("totalTrials", difficulty["trials"]))))
        max_span = max(0, int(raw_metrics.get("maxSpan", 0)))
        avg_ms = max(0, int(raw_metrics.get("avgResponseMs", 0)))
        metrics = {
            "maxSpan": max_span,
            "correctTrials": correct,
            "trialsCompleted": total,
            "accuracy": round((correct / total) * 100),
            "avgResponseMs": avg_ms,
            "mode": "backward" if difficulty["reverse"] else "forward",
        }
        return difficulty, metrics

    if eng == "flanker":
        difficulty = {
            "trials": int(cfg.get("trials", 24)),
            "incongruentRatio": float(cfg.get("incongruentRatio", 0.5)),
            "timeoutMs": int(cfg.get("timeoutMs", 2200)),
        }
        correct = max(0, int(raw_metrics.get("correct", 0)))
        incorrect = max(0, int(raw_metrics.get("incorrect", 0)))
        total_ans = correct + incorrect
        if total_ans <= 0:
            raise ValueError("候鸟定向追踪未产生有效作答")
        cong_rt = raw_metrics.get("congruentRtMs")
        incong_rt = raw_metrics.get("incongruentRtMs")
        cong_val = max(0, int(cong_rt)) if isinstance(cong_rt, (int, float)) else None
        incong_val = max(0, int(incong_rt)) if isinstance(incong_rt, (int, float)) else None
        flanker_effect = (incong_val - cong_val) if (cong_val is not None and incong_val is not None) else None
        metrics = {
            "correct": correct,
            "incorrect": incorrect,
            "accuracy": round((correct / total_ans) * 100),
            "congruentRtMs": cong_val,
            "incongruentRtMs": incong_val,
            "flankerEffectMs": flanker_effect,
        }
        return difficulty, metrics

    if eng == "speed_match":
        difficulty = {
            "nBack": int(cfg.get("nBack", 1)),
            "limitSeconds": int(cfg.get("limitSeconds", 45)),
            "symbolCount": int(cfg.get("symbolCount", 5)),
        }
        hits = max(0, int(raw_metrics.get("hits", 0)))
        correct_rej = max(0, int(raw_metrics.get("correctRejections", 0)))
        false_alarms = max(0, int(raw_metrics.get("falseAlarms", 0)))
        misses = max(0, int(raw_metrics.get("misses", 0)))
        correct = max(0, int(raw_metrics.get("correct", hits + correct_rej)))
        incorrect = max(0, int(raw_metrics.get("incorrect", false_alarms + misses)))
        total_ans = correct + incorrect
        if total_ans <= 0:
            raise ValueError("极速符号匹配未产生有效作答")
        avg_rt = raw_metrics.get("avgReactionMs")
        avg_rt_val = max(0, int(avg_rt)) if isinstance(avg_rt, (int, float)) else None
        score = max(0, int(raw_metrics.get("score", correct * 100 - incorrect * 35)))
        metrics = {
            "nBack": difficulty["nBack"],
            "correct": correct,
            "incorrect": incorrect,
            "hits": hits,
            "falseAlarms": false_alarms,
            "misses": misses,
            "accuracy": round((correct / total_ans) * 100),
            "avgReactionMs": avg_rt_val,
            "score": score,
        }
        return difficulty, metrics

    if eng == "rule_switch":
        difficulty = {
            "trials": int(cfg.get("trials", 24)),
            "switchProbability": float(cfg.get("switchProbability", 0.45)),
        }
        correct = max(0, int(raw_metrics.get("correct", 0)))
        incorrect = max(0, int(raw_metrics.get("incorrect", 0)))
        total_ans = correct + incorrect
        if total_ans <= 0:
            raise ValueError("双轨规则切换未产生有效作答")
        rep_rt = raw_metrics.get("repeatRtMs")
        sw_rt = raw_metrics.get("switchRtMs")
        rep_val = max(0, int(rep_rt)) if isinstance(rep_rt, (int, float)) else None
        sw_val = max(0, int(sw_rt)) if isinstance(sw_rt, (int, float)) else None
        switch_cost = (sw_val - rep_val) if (rep_val is not None and sw_val is not None) else None
        metrics = {
            "correct": correct,
            "incorrect": incorrect,
            "accuracy": round((correct / total_ans) * 100),
            "repeatRtMs": rep_val,
            "switchRtMs": sw_val,
            "switchCostMs": switch_cost,
        }
        return difficulty, metrics

    # custom_metrics: 安全接收任意管理员导入自定义游戏的指标字典
    sanitized: Dict[str, Any] = {}
    for k, v in list(raw_metrics.items())[:24]:
        ck = str(k).strip()[:40]
        if not ck:
            continue
        if isinstance(v, (int, float, bool)):
            sanitized[ck] = v
        elif isinstance(v, str):
            sanitized[ck] = sanitize_text_input(v)[:120]
    if not sanitized:
        raise ValueError("自定义游戏未提交有效指标数据")
    return dict(cfg), sanitized

"""
D.I.O Lab v1.4.0 — 心理测量信效度引擎、多层次效度标定与原生 SPSS (.sav) 科研导出模块

严格对齐 frontend/workbench/dio-home-demo-v1.2/test-data.js 与 test-results.js (v20261129-1)：
- 12 题分年龄日常注意力行为观察量表，选项 0=从不, 1=极少, 2=有时, 3=经常, 4=非常经常, 5=不确定/未观察到
- 核心 10 题分 4 维度：
  * start（开始与收尾）: q1(任务收尾), q4(开始任务)           [2 题 -> Spearman-Brown + r]
  * organize（组织与提醒）: q2(组织步骤), q3(记住安排)        [2 题 -> Spearman-Brown + r]
  * attention（注意与抗干扰）: q7(集体情境), q8(一次一件事), q12(听见别人) [3 题 -> Cronbach's alpha]
  * pace（活动与冲动节律）: q5(身体活动), q6(停下来), q9(先想再行动)       [3 题 -> Cronbach's alpha]
- 补充情绪 2 题（不计入 ADHD 核心分）：
  * feelings: q10(烦躁感受), q11(情绪变化)                    [2 题 -> Spearman-Brown + r]

核心科研工程保证：
1. 三层效度标定（Tier 1 高信效度核心样本 / Tier 2 敏感性分析复核样本 / Tier 3 排除样本），严禁物理删库；
   遵循防误杀共识：核心 10 题全 0（健康对照）或全 4（极重度困扰）归入 Tier 2 并带 Q_STRAIGHTLINE_EXTREME 标记，
   仅全 5 / 未授权 / 结构错误 / 缺失 ≥50% 归入 Tier 3。
2. 原生 SPSS .sav 二进制导出（pyreadstat.write_sav）：写入完整中文变量标签、值标签、测量尺度、
   以及离散用户缺失值 missing_ranges=[5, 99]（绝不把 5="不确定" 当 5 分最高严重度污染统计！）。
3. 信号检测论（SDT）Hautus (1995) log-linear 校正 d' 与 c（适用于 gonogo / speed_match）。
4. 主体面板宽表（subject_panel）：保留首测 T0、末测与差值 core_delta；单次有效测评时 core_delta 严格为 SYSMIS (NaN)，严禁填 0。
"""
from __future__ import annotations

import csv
import hashlib
import io
import json
import math
import os
import tempfile
from collections import Counter, defaultdict
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

import numpy as np
import pandas as pd
import pyreadstat
from sqlmodel import Session, select

from .models import (
    AnonymousSubject,
    GameDefinition,
    GameRecord,
    InteractionEvent,
    TestSubmission,
    utc_now,
)
from .security import sanitize_csv_cell

# =====================================================================
# 1. 量表结构与 SPSS 编码元数据（严格对齐 test-data.js & test-results.js）
# =====================================================================

QUESTION_META: List[Dict[str, Any]] = [
    {"idx": 0, "id": "q1", "sav": "q01_finish", "topic": "任务收尾", "domain": "start", "supplemental": False, "label": "Q1 任务收尾（开始与收尾维度）"},
    {"idx": 1, "id": "q2", "sav": "q02_organ", "topic": "组织步骤", "domain": "organize", "supplemental": False, "label": "Q2 组织步骤（组织与提醒维度）"},
    {"idx": 2, "id": "q3", "sav": "q03_remem", "topic": "记住安排", "domain": "organize", "supplemental": False, "label": "Q3 记住安排（组织与提醒维度）"},
    {"idx": 3, "id": "q4", "sav": "q04_start", "topic": "开始任务", "domain": "start", "supplemental": False, "label": "Q4 开始任务（开始与收尾维度）"},
    {"idx": 4, "id": "q5", "sav": "q05_body", "topic": "身体活动", "domain": "pace", "supplemental": False, "label": "Q5 身体活动（活动与冲动节律维度）"},
    {"idx": 5, "id": "q6", "sav": "q06_stop", "topic": "停下来", "domain": "pace", "supplemental": False, "label": "Q6 停下来（活动与冲动节律维度）"},
    {"idx": 6, "id": "q7", "sav": "q07_group", "topic": "集体情境", "domain": "attention", "supplemental": False, "label": "Q7 集体情境（注意与抗干扰维度）"},
    {"idx": 7, "id": "q8", "sav": "q08_focus", "topic": "一次一件事", "domain": "attention", "supplemental": False, "label": "Q8 一次一件事（注意与抗干扰维度）"},
    {"idx": 8, "id": "q9", "sav": "q09_impul", "topic": "先想再行动", "domain": "pace", "supplemental": False, "label": "Q9 先想再行动（活动与冲动节律维度）"},
    {"idx": 9, "id": "q10", "sav": "q10_irrit", "topic": "烦躁感受", "domain": "feelings", "supplemental": True, "label": "Q10 烦躁感受（补充情绪项，非ADHD核心分）"},
    {"idx": 10, "id": "q11", "sav": "q11_mood", "topic": "情绪变化", "domain": "feelings", "supplemental": True, "label": "Q11 情绪变化（补充情绪项，非ADHD核心分）"},
    {"idx": 11, "id": "q12", "sav": "q12_listn", "topic": "听见别人", "domain": "attention", "supplemental": False, "label": "Q12 听见别人（注意与抗干扰维度）"},
]

CORE_ITEM_INDICES: List[int] = [q["idx"] for q in QUESTION_META if not q["supplemental"]]
FEELING_ITEM_INDICES: List[int] = [q["idx"] for q in QUESTION_META if q["supplemental"]]

DOMAIN_ITEMS: Dict[str, Dict[str, Any]] = {
    "start": {"title": "开始与收尾", "indices": [0, 3], "min_valid": 2, "is_core": True},
    "organize": {"title": "组织与提醒", "indices": [1, 2], "min_valid": 2, "is_core": True},
    "attention": {"title": "注意与抗干扰", "indices": [6, 7, 11], "min_valid": 2, "is_core": True},
    "pace": {"title": "活动与冲动节律", "indices": [4, 5, 8], "min_valid": 2, "is_core": True},
    "feelings": {"title": "补充情绪体验", "indices": [9, 10], "min_valid": 2, "is_core": False},
}

ALLOWED_AGE_ROLES: Dict[str, set[str]] = {
    "young": {"parent"},
    "youth": {"self", "parent"},
    "adult": {"self", "observer"},
    "senior": {"self", "observer"},
}

ITEM_VALUE_LABELS: Dict[int, str] = {
    0: "从不",
    1: "极少",
    2: "有时",
    3: "经常",
    4: "非常经常",
    5: "不确定 / 未观察到（用户缺失值）",
    99: "未授权上传 / 系统未采集（用户缺失值）",
}

VALIDITY_TIER_LABELS: Dict[int, str] = {
    1: "Tier 1 · 高信效度核心样本",
    2: "Tier 2 · 谨慎纳入（敏感性分析复核）",
    3: "Tier 3 · 质控排除样本",
}

VALIDITY_TIER_CODES: Dict[int, str] = {
    1: "tier1_high",
    2: "tier2_caution",
    3: "tier3_excluded",
}

AGE_GROUP_CODES: Dict[str, int] = {"young": 1, "youth": 2, "adult": 3, "senior": 4}
AGE_GROUP_LABELS: Dict[int, str] = {
    1: "幼儿/儿童 (3–12岁)",
    2: "青少年 (13–17岁)",
    3: "成人 (18–59岁)",
    4: "老年 (60岁及以上)",
    9: "未上传 / 未知",
}

AGE_SUB_LABELS: Dict[int, str] = {
    1: "学龄前 (3–5岁)",
    2: "学龄儿童 (6–12岁)",
    3: "青少年 (13–17岁)",
    4: "成人 (18–59岁)",
    5: "老年 (60岁及以上)",
    9: "未上传 / 未知",
}

ROLE_CODES: Dict[str, int] = {"self": 1, "parent": 2, "observer": 3}
ROLE_LABELS: Dict[int, str] = {
    1: "本人自评 (self)",
    2: "家长/照护者 (parent)",
    3: "熟悉家人/伴侣 (observer)",
    9: "未上传 / 未知",
}

DOMAIN_CODES: Dict[str, int] = {
    "working_memory": 1,
    "attention": 2,
    "flexibility": 3,
    "processing_speed": 4,
    "inhibition": 5,
    "emotion": 6,
}
DOMAIN_LABELS: Dict[int, str] = {
    1: "工作记忆 (working_memory)",
    2: "选择性注意 (attention)",
    3: "认知灵活度 (flexibility)",
    4: "加工速度 (processing_speed)",
    5: "冲动抑制 (inhibition)",
    6: "情绪节律 (emotion)",
    9: "其他 / 自定义",
}

INSPIRATION_CODES: Dict[str, int] = {"dio_core": 1, "cogmed": 2, "lumosity": 3, "custom": 4}
INSPIRATION_LABELS: Dict[int, str] = {
    1: "D.I.O 核心范式",
    2: "Cogmed 工作记忆范式",
    3: "Lumosity 认知训练范式",
    4: "管理员自定义导入",
}

BINARY_CHOICE_GAMES = {"flanker", "speed_match", "rule_switch"}


# =====================================================================
# 2. 数学工具：高精度逆标准正态分位函数（Acklam 近似，零 SciPy 依赖）
# =====================================================================

def _norm_ppf(p: float) -> float:
    """Inverse standard normal CDF (Acklam's rational approximation, |err| < 1.15e-9)."""
    if p <= 0.0:
        return -8.0
    if p >= 1.0:
        return 8.0
    a = [
        -3.969683028665376e01,
        2.209460984245205e02,
        -2.759285104469687e02,
        1.383577518672690e02,
        -3.066479806614716e01,
        2.506628277459239e00,
    ]
    b = [
        -5.447609879822406e01,
        1.615858368580409e02,
        -1.556989798598866e02,
        6.680131188771972e01,
        -1.328068155288572e01,
    ]
    c = [
        -7.784894002430293e-03,
        -3.223964580411365e-01,
        -2.400758277161838e00,
        -2.549732539343734e00,
        4.374664141464968e00,
        2.938163982698783e00,
    ]
    d = [
        7.784695709041462e-03,
        3.224671290700398e-01,
        2.445134137142996e00,
        3.754408661907416e00,
    ]
    plow = 0.02425
    phigh = 1.0 - plow
    if p < plow:
        q = math.sqrt(-2.0 * math.log(p))
        return (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / (
            (((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1.0
        )
    if p <= phigh:
        q = p - 0.5
        r = q * q
        return (
            (((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q
            / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1.0)
        )
    q = math.sqrt(-2.0 * math.log(1.0 - p))
    return -(((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / (
        (((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1.0
    )


def compute_sdt_metrics(
    hits: Optional[int],
    misses: Optional[int],
    false_alarms: Optional[int],
    correct_rejections: Optional[int],
) -> Tuple[Optional[float], Optional[float]]:
    """Hautus (1995) log-linear corrected Signal Detection Theory d' and criterion c."""
    if None in (hits, misses, false_alarms, correct_rejections):
        return None, None
    n_sig = int(hits) + int(misses)
    n_noise = int(false_alarms) + int(correct_rejections)
    if n_sig <= 0 or n_noise <= 0:
        return None, None
    hr = (int(hits) + 0.5) / (n_sig + 1.0)
    far = (int(false_alarms) + 0.5) / (n_noise + 1.0)
    z_h = _norm_ppf(hr)
    z_f = _norm_ppf(far)
    d_prime = round(z_h - z_f, 4)
    criterion_c = round(-0.5 * (z_h + z_f), 4)
    return d_prime, criterion_c


def _safe_float(val: Any) -> Optional[float]:
    if val is None:
        return None
    try:
        f = float(val)
        return None if (math.isnan(f) or math.isinf(f)) else f
    except (TypeError, ValueError):
        return None


def _utc_dt(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def _iso_utc(dt: datetime) -> str:
    return _utc_dt(dt).isoformat().replace("+00:00", "Z")


def _encode_age_sub(age_group: Optional[str], child_range: Optional[str]) -> int:
    if age_group == "young":
        return 2 if child_range == "school" else 1
    return {"youth": 3, "adult": 4, "senior": 5}.get(age_group or "", 9)


# =====================================================================
# 3. 多层次效度分层与维度计分（问卷 + 认知游戏）
# =====================================================================

def evaluate_test_record(row: TestSubmission) -> Dict[str, Any]:
    """
    对单条自测记录执行三层效度标定（Tier 1 / 2 / 3）与四维+情绪派生计分。
    严格区分 0-4（有效观测）与 5（不确定/用户缺失值），绝不把 5 计入均分。
    """
    flags: List[str] = []

    if not row.research_consent or row.upload_status == "not_uploaded":
        return {
            "tier": 3,
            "tierCode": VALIDITY_TIER_CODES[3],
            "tierLabel": VALIDITY_TIER_LABELS[3],
            "flags": ["Q_NO_CONSENT"],
            "nValid12": 0,
            "nUnknown12": 0,
            "pctUnknown12": None,
            "nCoreValid": 0,
            "coreMean": None,
            "coreSumProrated": None,
            "coreRawSum": None,
            "feelingsMean": None,
            "itemSd10": None,
            "domains": {k: None for k in DOMAIN_ITEMS},
            "answers": None,
        }

    try:
        answers = json.loads(row.answers_json or "[]")
    except Exception:
        answers = []

    if not isinstance(answers, list) or len(answers) != 12 or any((not isinstance(x, int) or x < 0 or x > 5) for x in answers):
        flags.append("Q_BAD_LENGTH")
        return {
            "tier": 3,
            "tierCode": VALIDITY_TIER_CODES[3],
            "tierLabel": VALIDITY_TIER_LABELS[3],
            "flags": flags,
            "nValid12": 0,
            "nUnknown12": 0,
            "pctUnknown12": None,
            "nCoreValid": 0,
            "coreMean": None,
            "coreSumProrated": None,
            "coreRawSum": None,
            "feelingsMean": None,
            "itemSd10": None,
            "domains": {k: None for k in DOMAIN_ITEMS},
            "answers": None,
        }

    # 检查跨年龄-角色合法性
    age = (row.age_group or "").strip()
    role = (row.respondent_role or "self").strip()
    allowed_roles = ALLOWED_AGE_ROLES.get(age)
    role_invalid = allowed_roles is None or role not in allowed_roles
    if role_invalid:
        flags.append("Q_ROLE_AGE_MISMATCH")

    valid_12 = [a for a in answers if 0 <= a <= 4]
    unknown_12 = [a for a in answers if a == 5]
    n_valid_12 = len(valid_12)
    n_unknown_12 = len(unknown_12)
    pct_unknown_12 = round((n_unknown_12 / 12.0) * 100.0, 2)

    core_vals = [answers[i] for i in CORE_ITEM_INDICES if 0 <= answers[i] <= 4]
    n_core_valid = len(core_vals)

    # 维度计分（双题维度须 2/2 有效；三题维度须 >=2/3 有效）
    domain_means: Dict[str, Optional[float]] = {}
    core_domain_missing = False
    for dom_id, cfg in DOMAIN_ITEMS.items():
        vals = [answers[i] for i in cfg["indices"] if 0 <= answers[i] <= 4]
        if len(vals) >= cfg["min_valid"]:
            domain_means[dom_id] = round(sum(vals) / len(vals), 4)
        else:
            domain_means[dom_id] = None
            if cfg["is_core"]:
                core_domain_missing = True

    core_mean = round(sum(core_vals) / n_core_valid, 4) if n_core_valid >= 8 else None
    core_sum_prorated = round(core_mean * 10.0, 4) if core_mean is not None else None
    core_raw_sum = int(sum(core_vals)) if n_core_valid == 10 else None
    feelings_mean = domain_means["feelings"]

    item_sd_10: Optional[float] = None
    if n_core_valid >= 2:
        item_sd_10 = round(float(np.std(core_vals, ddof=1)), 4)

    # 效度分层判定（遵循三专家 + GPT-6.3 防误杀共识）
    hard_exclude = False
    caution = False

    if role_invalid:
        hard_exclude = True

    if n_unknown_12 == 12 or n_core_valid == 0:
        flags.append("Q_ALL_UNKNOWN")
        hard_exclude = True
    elif n_unknown_12 >= 6:
        flags.append("Q_UNKNOWN_HIGH_50PCT")
        hard_exclude = True
    elif n_unknown_12 >= 3:
        flags.append("Q_UNKNOWN_MOD_25PCT")
        caution = True
    elif core_domain_missing:
        flags.append("Q_PARTIAL_CORE_MISSING")
        caution = True

    # 直线作答判定：仅当核心 10 题全部有效且完全同值时标记 Tier 2（绝不误杀全 0 健康对照或全 4 极重度用户）
    if n_core_valid == 10 and len(set(core_vals)) == 1:
        only_val = core_vals[0]
        if only_val in (0, 4):
            flags.append("Q_STRAIGHTLINE_EXTREME")
        else:
            flags.append("Q_STRAIGHTLINE_MID")
        caution = True

    tier = 3 if hard_exclude else (2 if caution else 1)
    return {
        "tier": tier,
        "tierCode": VALIDITY_TIER_CODES[tier],
        "tierLabel": VALIDITY_TIER_LABELS[tier],
        "flags": flags,
        "nValid12": n_valid_12,
        "nUnknown12": n_unknown_12,
        "pctUnknown12": pct_unknown_12,
        "nCoreValid": n_core_valid,
        "coreMean": core_mean,
        "coreSumProrated": core_sum_prorated,
        "coreRawSum": core_raw_sum,
        "feelingsMean": feelings_mean,
        "itemSd10": item_sd_10,
        "domains": domain_means,
        "answers": answers,
    }


def evaluate_game_record(row: GameRecord) -> Dict[str, Any]:
    """对单条认知训练游戏记录进行效度分层、异常 RT/零作答检测与信号检测论 d'/c 计算。"""
    flags: List[str] = []
    try:
        diff = json.loads(row.difficulty_json or "{}")
    except Exception:
        diff = {}
    try:
        m = json.loads(row.metrics_json or "{}")
    except Exception:
        m = {}

    code = (row.game_code or "").strip().lower()
    hard_exclude = False
    caution = False

    if not row.completed:
        flags.append("G_INCOMPLETE")
        hard_exclude = True

    if m.get("isSimulated") is True:
        flags.append("G_SIMULATED")
        hard_exclude = True

    # 提取通用指标
    acc = _safe_float(m.get("accuracy"))
    elapsed_ms = _safe_float(m.get("elapsedMs"))
    if elapsed_ms is None and m.get("practiceSeconds") is not None:
        ps = _safe_float(m.get("practiceSeconds"))
        elapsed_ms = ps * 1000.0 if ps is not None else None

    rts_raw = m.get("reactionTimesMs")
    rts = [float(x) for x in rts_raw if isinstance(x, (int, float)) and x >= 0] if isinstance(rts_raw, list) else []
    fast_rt_pct: Optional[float] = None
    if rts:
        fast_cnt = sum(1 for x in rts if x < 150.0)
        fast_rt_pct = round((fast_cnt / len(rts)) * 100.0, 2)
        if fast_rt_pct >= 20.0:
            flags.append("G_FAST_RT_BOT")
            hard_exclude = True
        elif fast_rt_pct >= 10.0:
            flags.append("G_FAST_RT_WARN")
            caution = True

    rt_mean: Optional[float] = None
    for k in ("averageReactionMs", "avgReactionMs", "avgResponseMs"):
        if m.get(k) is not None:
            rt_mean = _safe_float(m.get(k))
            break
    if rt_mean is None and m.get("congruentRtMs") is not None and m.get("incongruentRtMs") is not None:
        c_rt = _safe_float(m.get("congruentRtMs"))
        i_rt = _safe_float(m.get("incongruentRtMs"))
        if c_rt is not None and i_rt is not None:
            rt_mean = round((c_rt + i_rt) / 2.0, 2)
    if rt_mean is None and m.get("repeatRtMs") is not None and m.get("switchRtMs") is not None:
        r_rt = _safe_float(m.get("repeatRtMs"))
        s_rt = _safe_float(m.get("switchRtMs"))
        if r_rt is not None and s_rt is not None:
            rt_mean = round((r_rt + s_rt) / 2.0, 2)

    # 信号检测论 d' / c
    hits = int(m["hits"]) if isinstance(m.get("hits"), (int, float)) else None
    misses = int(m["misses"]) if isinstance(m.get("misses"), (int, float)) else None
    fa = int(m["falseAlarms"]) if isinstance(m.get("falseAlarms"), (int, float)) else None
    cr = int(m["correctRejections"]) if isinstance(m.get("correctRejections"), (int, float)) else None
    sdt_dp, sdt_c = compute_sdt_metrics(hits, misses, fa, cr)

    # 专项范式规则
    if code == "schulte":
        grid = int(diff.get("gridSize", 5) or 5)
        errs = int(m.get("errors", 0) or 0)
        min_ms = {3: 1500, 4: 2500, 5: 4000}.get(grid, 1500)
        if elapsed_ms is None or elapsed_ms <= 0:
            flags.append("G_ZERO_RESPONSE")
            hard_exclude = True
        elif elapsed_ms < min_ms:
            flags.append("G_FAST_RT_BOT")
            hard_exclude = True
        if errs > grid * grid * 3:
            flags.append("G_CHANCE_ACCURACY")
            hard_exclude = True
        elif errs > grid * 2:
            flags.append("G_HIGH_ERROR_RATE")
            caution = True

    elif code == "gonogo":
        total_tr = (hits or 0) + (misses or 0) + (fa or 0) + (cr or 0)
        if total_tr == 0 or ((hits or 0) + (fa or 0) == 0):
            flags.append("G_ZERO_RESPONSE")
            hard_exclude = True
        elif (cr or 0) == 0 and (fa or 0) >= 3:
            flags.append("G_SINGLE_KEY_SPAM")
            hard_exclude = True
        if rt_mean is not None:
            if rt_mean < 150:
                if "G_FAST_RT_BOT" not in flags:
                    flags.append("G_FAST_RT_BOT")
                hard_exclude = True
            elif rt_mean < 180:
                flags.append("G_FAST_RT_WARN")
                caution = True
            elif rt_mean > 8000:
                flags.append("G_TIMEOUT_OUTLIER")
                hard_exclude = True

    elif code == "memory":
        pairs = int(diff.get("pairs", 6) or 6)
        moves = int(m.get("moves", 0) or 0)
        if elapsed_ms is None or elapsed_ms <= 0 or moves <= 0:
            flags.append("G_ZERO_RESPONSE")
            hard_exclude = True
        elif moves < pairs or elapsed_ms < pairs * 400:
            flags.append("G_FAST_RT_BOT")
            hard_exclude = True

    elif code == "stroop":
        total_ans = int(m.get("correct", 0) or 0) + int(m.get("incorrect", 0) or 0)
        if total_ans <= 0:
            flags.append("G_ZERO_RESPONSE")
            hard_exclude = True
        elif acc is not None and acc < 30.0:
            flags.append("G_CHANCE_ACCURACY")
            hard_exclude = True

    elif code == "breath":
        rounds = int(m.get("rounds", 0) or 0)
        expected = int(diff.get("rounds", 3) or 3)
        if rounds <= 0 or (elapsed_ms is not None and elapsed_ms <= 0):
            flags.append("G_ZERO_RESPONSE")
            hard_exclude = True
        elif rounds < expected:
            flags.append("G_SHORT_BREATH")
            caution = True

    else:
        # 动态 Cogmed / Lumosity / 自定义游戏通用质控
        max_span = _safe_float(m.get("maxSpan"))
        total_ans = int(m.get("correct", 0) or 0) + int(m.get("incorrect", 0) or 0)
        if total_ans == 0 and hits is not None and cr is not None:
            total_ans = (hits or 0) + (misses or 0) + (fa or 0) + (cr or 0)
        if max_span is not None and max_span <= 0 and (rt_mean is None or rt_mean <= 0):
            flags.append("G_ZERO_RESPONSE")
            hard_exclude = True
        if rt_mean is not None:
            if rt_mean < 150:
                if "G_FAST_RT_BOT" not in flags:
                    flags.append("G_FAST_RT_BOT")
                hard_exclude = True
            elif rt_mean < 180:
                if "G_FAST_RT_WARN" not in flags:
                    flags.append("G_FAST_RT_WARN")
                caution = True
            elif rt_mean > 8000:
                flags.append("G_TIMEOUT_OUTLIER")
                hard_exclude = True
        if code in BINARY_CHOICE_GAMES and acc is not None:
            if acc < 50.0 and total_ans >= 8:
                flags.append("G_CHANCE_ACCURACY")
                hard_exclude = True
            elif 50.0 <= acc <= 55.0 and total_ans >= 8:
                flags.append("G_BORDERLINE_ACC")
                caution = True

    tier = 3 if hard_exclude else (2 if caution else 1)
    return {
        "tier": tier,
        "tierCode": VALIDITY_TIER_CODES[tier],
        "tierLabel": VALIDITY_TIER_LABELS[tier],
        "flags": flags,
        "accuracy": acc,
        "elapsedMs": elapsed_ms,
        "rtMeanMs": rt_mean,
        "fastRtPct": fast_rt_pct,
        "sdtDPrime": sdt_dp,
        "sdtCriterionC": sdt_c,
    }


# =====================================================================
# 4. 心理测量统计核心（Cronbach's α / Spearman-Brown / r_it / 删项 α）
# =====================================================================

def _pearson_r(x: np.ndarray, y: np.ndarray) -> Tuple[Optional[float], Optional[str]]:
    if len(x) < 3:
        return None, "insufficient_n"
    sx = float(np.std(x, ddof=1))
    sy = float(np.std(y, ddof=1))
    if sx <= 1e-12 or sy <= 1e-12:
        return None, "zero_variance"
    r = float(np.corrcoef(x, y)[0, 1])
    if math.isnan(r) or math.isinf(r):
        return None, "numerical_undefined"
    return round(r, 4), None


def _cronbach_alpha(matrix: np.ndarray) -> Tuple[Optional[float], Optional[str]]:
    """Compute raw Cronbach's alpha on an (N, k) complete numeric matrix."""
    if matrix.ndim != 2:
        return None, "invalid_shape"
    n, k = matrix.shape
    if n < 3:
        return None, "insufficient_n"
    if k < 2:
        return None, "insufficient_items"
    item_vars = np.var(matrix, axis=0, ddof=1)
    total_scores = np.sum(matrix, axis=1)
    total_var = float(np.var(total_scores, ddof=1))
    if total_var <= 1e-12:
        return None, "zero_variance"
    alpha = (k / (k - 1.0)) * (1.0 - float(np.sum(item_vars)) / total_var)
    if math.isnan(alpha) or math.isinf(alpha):
        return None, "numerical_undefined"
    return round(alpha, 4), None


def _spearman_brown_2item(x: np.ndarray, y: np.ndarray) -> Tuple[Optional[float], Optional[float], Optional[str]]:
    r, err = _pearson_r(x, y)
    if err or r is None:
        return None, r, err
    denom = 1.0 + r
    if abs(denom) <= 1e-12:
        return None, r, "zero_denominator"
    sb = (2.0 * r) / denom
    if math.isnan(sb) or math.isinf(sb):
        return None, r, "numerical_undefined"
    return round(sb, 4), r, None


def _version_query(model_cls, app_version: str):
    stmt = select(model_cls)
    if app_version and app_version.lower() != "all":
        stmt = stmt.where(model_cls.app_version == app_version)
    return stmt


def _tier_allowed(tier: int, filter_mode: str) -> bool:
    if filter_mode == "tier1_high":
        return tier == 1
    if filter_mode == "tier1_and_2":
        return tier in (1, 2)
    return True


def compute_psychometrics_report(
    session: Session,
    app_version: str = "v1.2",
    age_group: str = "all",
    validity_tier: str = "tier1_and_2",
) -> Dict[str, Any]:
    """
    实时计算 D.I.O Lab 心理测量信效度诊断与数据质量分层漏斗报告。
    """
    tests = session.exec(_version_query(TestSubmission, app_version).order_by(TestSubmission.created_at.asc(), TestSubmission.id.asc())).all()
    games = session.exec(_version_query(GameRecord, app_version).order_by(GameRecord.created_at.asc(), GameRecord.id.asc())).all()

    if age_group and age_group.lower() != "all":
        tests = [t for t in tests if (t.age_group or "").lower() == age_group.lower()]
        games = [g for g in games if (g.age_group or "").lower() == age_group.lower()]

    # 1. 效度分层漏斗
    test_tier_counts = {1: 0, 2: 0, 3: 0}
    test_flag_counter: Counter[str] = Counter()
    evaluated_tests: List[Tuple[TestSubmission, Dict[str, Any]]] = []
    for t in tests:
        ev = evaluate_test_record(t)
        test_tier_counts[ev["tier"]] += 1
        for fl in ev["flags"]:
            test_flag_counter[fl] += 1
        evaluated_tests.append((t, ev))

    game_tier_counts = {1: 0, 2: 0, 3: 0}
    game_flag_counter: Counter[str] = Counter()
    evaluated_games: List[Tuple[GameRecord, Dict[str, Any]]] = []
    for g in games:
        ev = evaluate_game_record(g)
        game_tier_counts[ev["tier"]] += 1
        for fl in ev["flags"]:
            game_flag_counter[fl] += 1
        evaluated_games.append((g, ev))

    total_t = len(tests)
    total_g = len(games)

    # 2. 按所选效度层筛选答卷进入信效度计算
    selected_tests = [(t, ev) for t, ev in evaluated_tests if _tier_allowed(ev["tier"], validity_tier) and ev["answers"] is not None]

    # 构建完整核心 10 题矩阵（Listwise，剔除含 5=不确定 的行）
    core_complete_rows: List[List[int]] = []
    for _, ev in selected_tests:
        ans = ev["answers"]
        vals = [ans[i] for i in CORE_ITEM_INDICES]
        if all(0 <= v <= 4 for v in vals):
            core_complete_rows.append(vals)

    core_mat = np.array(core_complete_rows, dtype=float) if core_complete_rows else np.empty((0, 10), dtype=float)
    overall_alpha, alpha_reason = _cronbach_alpha(core_mat)

    # 奇偶折半信度（Spearman-Brown）
    split_half_sb: Optional[float] = None
    split_half_r: Optional[float] = None
    split_half_reason: Optional[str] = None
    if core_mat.shape[0] >= 3:
        odd_sum = np.sum(core_mat[:, 0::2], axis=1)
        even_sum = np.sum(core_mat[:, 1::2], axis=1)
        split_half_sb, split_half_r, split_half_reason = _spearman_brown_2item(odd_sum, even_sum)
    else:
        split_half_reason = "insufficient_n"

    # 分维度信度（2 题用 Spearman-Brown，3 题用 Cronbach's alpha）
    subscales: List[Dict[str, Any]] = []
    for dom_id, cfg in DOMAIN_ITEMS.items():
        idxs = cfg["indices"]
        sub_rows = [
            [ev["answers"][i] for i in idxs]
            for _, ev in selected_tests
            if all(0 <= ev["answers"][i] <= 4 for i in idxs)
        ]
        sub_mat = np.array(sub_rows, dtype=float) if sub_rows else np.empty((0, len(idxs)), dtype=float)
        n_sub = int(sub_mat.shape[0])
        mean_val = round(float(np.mean(sub_mat)), 4) if n_sub > 0 else None
        sd_val = round(float(np.std(np.mean(sub_mat, axis=1), ddof=1)), 4) if n_sub >= 2 else None
        raw_alpha, raw_alpha_reason = _cronbach_alpha(sub_mat)

        if len(idxs) == 2:
            sb_val, r12, sb_reason = _spearman_brown_2item(sub_mat[:, 0], sub_mat[:, 1]) if n_sub >= 3 else (None, None, "insufficient_n")
            primary_metric = "spearman_brown"
            primary_val = sb_val
            primary_reason = sb_reason
        else:
            sb_val, r12 = None, None
            primary_metric = "cronbach_alpha"
            primary_val = raw_alpha
            primary_reason = raw_alpha_reason

        subscales.append(
            {
                "id": dom_id,
                "title": cfg["title"],
                "itemCount": len(idxs),
                "isCore": cfg["is_core"],
                "validN": n_sub,
                "mean": mean_val,
                "sd": sd_val,
                "recommendedMetric": primary_metric,
                "recommendedValue": primary_val,
                "reasonCode": primary_reason,
                "cronbachAlpha": raw_alpha,
                "spearmanBrown": sb_val,
                "interItemR": r12,
            }
        )

    # 12 题逐题心理测量诊断（均值、SD、不确定率、地板/天花板效应、校正项总相关 r_it、删项后 alpha）
    item_diagnostics: List[Dict[str, Any]] = []
    core_pos_map = {q_idx: pos for pos, q_idx in enumerate(CORE_ITEM_INDICES)}
    for q in QUESTION_META:
        idx = q["idx"]
        all_vals = [ev["answers"][idx] for _, ev in selected_tests]
        obs_vals = [v for v in all_vals if 0 <= v <= 4]
        n_all = len(all_vals)
        n_obs = len(obs_vals)
        unk_pct = round((sum(1 for v in all_vals if v == 5) / n_all) * 100.0, 1) if n_all > 0 else None
        floor_pct = round((sum(1 for v in obs_vals if v == 0) / n_obs) * 100.0, 1) if n_obs > 0 else None
        ceil_pct = round((sum(1 for v in obs_vals if v == 4) / n_obs) * 100.0, 1) if n_obs > 0 else None
        i_mean = round(float(np.mean(obs_vals)), 3) if n_obs > 0 else None
        i_sd = round(float(np.std(obs_vals, ddof=1)), 3) if n_obs >= 2 else None

        r_it: Optional[float] = None
        alpha_del: Optional[float] = None
        if not q["supplemental"] and core_mat.shape[0] >= 3:
            pos = core_pos_map[idx]
            rest_cols = [c for c in range(core_mat.shape[1]) if c != pos]
            rest_sum = np.sum(core_mat[:, rest_cols], axis=1)
            r_it, _ = _pearson_r(core_mat[:, pos], rest_sum)
            alpha_del, _ = _cronbach_alpha(core_mat[:, rest_cols])

        warnings: List[str] = []
        if unk_pct is not None and unk_pct >= 20.0:
            warnings.append("不确定率≥20%")
        if floor_pct is not None and floor_pct >= 15.0:
            warnings.append("地板效应≥15%")
        if ceil_pct is not None and ceil_pct >= 15.0:
            warnings.append("天花板效应≥15%")
        if r_it is not None and r_it < 0.30:
            warnings.append("区分度偏低(r_it<0.30)")
        if alpha_del is not None and overall_alpha is not None and alpha_del > overall_alpha + 0.02:
            warnings.append("删项后α显著上升")

        item_diagnostics.append(
            {
                "id": q["id"],
                "savVar": q["sav"],
                "topic": q["topic"],
                "domain": q["domain"],
                "supplemental": q["supplemental"],
                "validN": n_obs,
                "mean": i_mean,
                "sd": i_sd,
                "unknownRatePct": unk_pct,
                "floorPct": floor_pct,
                "ceilingPct": ceil_pct,
                "correctedItemTotalR": r_it,
                "alphaIfDeleted": alpha_del,
                "warnings": warnings,
            }
        )

    # 3. 认知训练游戏效度与信号检测论汇总
    game_by_code: Dict[str, List[Dict[str, Any]]] = defaultdict(list)
    for g, ev in evaluated_games:
        game_by_code[g.game_code].append(ev)

    game_quality: List[Dict[str, Any]] = []
    for code, evs in sorted(game_by_code.items()):
        t1 = sum(1 for e in evs if e["tier"] == 1)
        t2 = sum(1 for e in evs if e["tier"] == 2)
        t3 = sum(1 for e in evs if e["tier"] == 3)
        valid_evs = [e for e in evs if _tier_allowed(e["tier"], validity_tier)]
        dps = [e["sdtDPrime"] for e in valid_evs if e["sdtDPrime"] is not None]
        cs = [e["sdtCriterionC"] for e in valid_evs if e["sdtCriterionC"] is not None]
        rts = [e["rtMeanMs"] for e in valid_evs if e["rtMeanMs"] is not None]
        accs = [e["accuracy"] for e in valid_evs if e["accuracy"] is not None]
        game_quality.append(
            {
                "gameCode": code,
                "total": len(evs),
                "tier1": t1,
                "tier2": t2,
                "tier3": t3,
                "validRatePct": round(((t1 + t2) / len(evs)) * 100.0, 1) if evs else 0.0,
                "meanAccuracy": round(float(np.mean(accs)), 2) if accs else None,
                "meanRtMs": round(float(np.mean(rts)), 1) if rts else None,
                "meanSdtDPrime": round(float(np.mean(dps)), 3) if dps else None,
                "meanSdtCriterionC": round(float(np.mean(cs)), 3) if cs else None,
            }
        )

    return {
        "generatedAt": _iso_utc(utc_now()),
        "filters": {
            "appVersion": app_version,
            "ageGroup": age_group,
            "validityTier": validity_tier,
        },
        "methodologyNote": "非诊断性日常注意力自评与认知练习质控引擎；5=不确定已设为缺失值剔除，核心10题与情绪2题分离计分；2题维度推荐 Spearman-Brown。",
        "validityFunnel": {
            "tests": {
                "total": total_t,
                "tier1": test_tier_counts[1],
                "tier2": test_tier_counts[2],
                "tier3": test_tier_counts[3],
                "tier1Pct": round((test_tier_counts[1] / total_t) * 100.0, 1) if total_t else 0.0,
                "tier2Pct": round((test_tier_counts[2] / total_t) * 100.0, 1) if total_t else 0.0,
                "tier3Pct": round((test_tier_counts[3] / total_t) * 100.0, 1) if total_t else 0.0,
                "topFlags": [{"flag": k, "count": v} for k, v in test_flag_counter.most_common(10)],
            },
            "games": {
                "total": total_g,
                "tier1": game_tier_counts[1],
                "tier2": game_tier_counts[2],
                "tier3": game_tier_counts[3],
                "tier1Pct": round((game_tier_counts[1] / total_g) * 100.0, 1) if total_g else 0.0,
                "tier2Pct": round((game_tier_counts[2] / total_g) * 100.0, 1) if total_g else 0.0,
                "tier3Pct": round((game_tier_counts[3] / total_g) * 100.0, 1) if total_g else 0.0,
                "topFlags": [{"flag": k, "count": v} for k, v in game_flag_counter.most_common(10)],
            },
        },
        "scaleReliability": {
            "selectedSubmissions": len(selected_tests),
            "listwiseCoreN": int(core_mat.shape[0]),
            "coreCronbachAlpha": overall_alpha,
            "alphaReasonCode": alpha_reason,
            "splitHalfSpearmanBrown": split_half_sb,
            "splitHalfR": split_half_r,
            "splitHalfReasonCode": split_half_reason,
            "subscales": subscales,
        },
        "itemDiagnostics": item_diagnostics,
        "gameQuality": game_quality,
    }


# =====================================================================
# 5. 三张科研宽表构建（test_wide / game_wide / subject_panel）与 SPSS .sav 生成
# =====================================================================

def _build_test_wide_table(
    session: Session,
    app_version: str = "v1.2",
    validity_tier: str = "all",
) -> Tuple[pd.DataFrame, Dict[str, Any]]:
    rows = session.exec(
        _version_query(TestSubmission, app_version).order_by(TestSubmission.created_at.asc(), TestSubmission.id.asc())
    ).all()

    # 计算每个主体的波次 wave_num 和距上次重测间隔 retest_hr
    subj_wave: Dict[str, int] = defaultdict(int)
    subj_last_dt: Dict[str, datetime] = {}

    records: List[Dict[str, Any]] = []
    for r in rows:
        ev = evaluate_test_record(r)
        if not _tier_allowed(ev["tier"], validity_tier):
            continue
        subj_wave[r.subject_hash] += 1
        cur_dt = _utc_dt(r.created_at)
        prev_dt = subj_last_dt.get(r.subject_hash)
        retest_hr = round((cur_dt - prev_dt).total_seconds() / 3600.0, 2) if prev_dt else np.nan
        subj_last_dt[r.subject_hash] = cur_dt

        ans = ev["answers"]
        rec: Dict[str, Any] = {
            "sub_id": str(r.submission_id or f"test-{r.id}"),
            "subj_hash": str(r.subject_hash),
            "wave_num": int(subj_wave[r.subject_hash]),
            "retest_hr": retest_hr,
            "created_utc": _iso_utc(r.created_at),
            "app_ver": str(r.app_version or "v1.2"),
            "q_ver": str(r.questionnaire_version or ""),
            "consent_ok": 1 if (r.research_consent and r.upload_status != "not_uploaded") else 0,
            "age_grp": AGE_GROUP_CODES.get(r.age_group or "", 9),
            "age_sub": _encode_age_sub(r.age_group, r.child_range),
            "resp_role": ROLE_CODES.get(r.respondent_role or "", 9) if r.research_consent else 9,
        }
        for q in QUESTION_META:
            # 重要：5=不确定 保留字面值 5；未授权/缺失记为 99（两者都在 missing_ranges 标记为 SPSS 离散用户缺失值）
            rec[q["sav"]] = int(ans[q["idx"]]) if ans is not None else 99

        rec.update(
            {
                "n_valid_12": int(ev["nValid12"]),
                "n_unk_12": int(ev["nUnknown12"]),
                "pct_unk_12": float(ev["pctUnknown12"]) if ev["pctUnknown12"] is not None else np.nan,
                "dom_start_m": float(ev["domains"]["start"]) if ev["domains"]["start"] is not None else np.nan,
                "dom_org_m": float(ev["domains"]["organize"]) if ev["domains"]["organize"] is not None else np.nan,
                "dom_attn_m": float(ev["domains"]["attention"]) if ev["domains"]["attention"] is not None else np.nan,
                "dom_pace_m": float(ev["domains"]["pace"]) if ev["domains"]["pace"] is not None else np.nan,
                "core10_mean": float(ev["coreMean"]) if ev["coreMean"] is not None else np.nan,
                "core10_sum": float(ev["coreSumProrated"]) if ev["coreSumProrated"] is not None else np.nan,
                "feel2_mean": float(ev["feelingsMean"]) if ev["feelingsMean"] is not None else np.nan,
                "item_sd_10": float(ev["itemSd10"]) if ev["itemSd10"] is not None else np.nan,
                "val_tier": int(ev["tier"]),
                "val_flags": ";".join(ev["flags"]),
            }
        )
        records.append(rec)

    columns = [
        "sub_id", "subj_hash", "wave_num", "retest_hr", "created_utc", "app_ver", "q_ver",
        "consent_ok", "age_grp", "age_sub", "resp_role",
        *[q["sav"] for q in QUESTION_META],
        "n_valid_12", "n_unk_12", "pct_unk_12",
        "dom_start_m", "dom_org_m", "dom_attn_m", "dom_pace_m",
        "core10_mean", "core10_sum", "feel2_mean", "item_sd_10",
        "val_tier", "val_flags",
    ]
    df = pd.DataFrame(records, columns=columns)

    column_labels = {
        "sub_id": "幂等答卷唯一编号 (submission_id)",
        "subj_hash": "匿名主体完整哈希 (HMAC-SHA256)",
        "wave_num": "主体内测评波次序号 (1=首次T0)",
        "retest_hr": "距上次测评间隔（小时）",
        "created_utc": "提交时间 (UTC ISO-8601)",
        "app_ver": "前端应用版本号",
        "q_ver": "问卷题库版本号",
        "consent_ok": "是否同意匿名研究上传",
        "age_grp": "年龄大组",
        "age_sub": "细分年龄段（含学龄前/学龄）",
        "resp_role": "填答者视角角色",
        **{q["sav"]: q["label"] for q in QUESTION_META},
        "n_valid_12": "12题有效观测数（0-4计分题数）",
        "n_unk_12": "12题选择不确定(5)题数",
        "pct_unk_12": "12题不确定比例 (%)",
        "dom_start_m": "开始与收尾维度均分 (Q1,Q4; 0-4)",
        "dom_org_m": "组织与提醒维度均分 (Q2,Q3; 0-4)",
        "dom_attn_m": "注意与抗干扰维度均分 (Q7,Q8,Q12; 0-4)",
        "dom_pace_m": "活动与冲动节律维度均分 (Q5,Q6,Q9; 0-4)",
        "core10_mean": "核心10题有效均分（不含Q10/Q11; 0-4）",
        "core10_sum": "核心10题等比折算总分 (0-40)",
        "feel2_mean": "补充情绪体验均分 (Q10,Q11; 0-4)",
        "item_sd_10": "核心10题个体内作答标准差（直线作答指标）",
        "val_tier": "多层次效度分层等级",
        "val_flags": "触发的数据质量与效度标记（分号分隔）",
    }
    value_labels: Dict[str, Dict[int, str]] = {
        "consent_ok": {0: "未同意/仅存状态", 1: "同意匿名研究上传"},
        "age_grp": AGE_GROUP_LABELS,
        "age_sub": AGE_SUB_LABELS,
        "resp_role": ROLE_LABELS,
        **{q["sav"]: ITEM_VALUE_LABELS for q in QUESTION_META},
        "val_tier": VALIDITY_TIER_LABELS,
    }
    missing_ranges: Dict[str, List[int]] = {
        "age_grp": [9],
        "age_sub": [9],
        "resp_role": [9],
        **{q["sav"]: [5, 99] for q in QUESTION_META},
    }
    measure: Dict[str, str] = {
        "sub_id": "nominal",
        "subj_hash": "nominal",
        "wave_num": "ordinal",
        "retest_hr": "scale",
        "created_utc": "nominal",
        "app_ver": "nominal",
        "q_ver": "nominal",
        "consent_ok": "nominal",
        "age_grp": "ordinal",
        "age_sub": "ordinal",
        "resp_role": "nominal",
        **{q["sav"]: "ordinal" for q in QUESTION_META},
        "n_valid_12": "scale",
        "n_unk_12": "scale",
        "pct_unk_12": "scale",
        "dom_start_m": "scale",
        "dom_org_m": "scale",
        "dom_attn_m": "scale",
        "dom_pace_m": "scale",
        "core10_mean": "scale",
        "core10_sum": "scale",
        "feel2_mean": "scale",
        "item_sd_10": "scale",
        "val_tier": "ordinal",
        "val_flags": "nominal",
    }
    meta = {
        "file_label": f"D.I.O Lab 问卷科研宽表 ({app_version} / {validity_tier})",
        "column_labels": column_labels,
        "variable_value_labels": value_labels,
        "missing_ranges": missing_ranges,
        "variable_measure": measure,
    }
    return df, meta


def _build_game_wide_table(
    session: Session,
    app_version: str = "v1.2",
    validity_tier: str = "all",
) -> Tuple[pd.DataFrame, Dict[str, Any]]:
    rows = session.exec(
        _version_query(GameRecord, app_version).order_by(GameRecord.created_at.asc(), GameRecord.id.asc())
    ).all()
    defs = {d.code: d for d in session.exec(select(GameDefinition)).all()}

    sess_seq: Dict[Tuple[str, str], int] = defaultdict(int)
    records: List[Dict[str, Any]] = []
    for r in rows:
        ev = evaluate_game_record(r)
        if not _tier_allowed(ev["tier"], validity_tier):
            continue
        key = (r.subject_hash, r.game_code)
        sess_seq[key] += 1
        try:
            m = json.loads(r.metrics_json or "{}")
        except Exception:
            m = {}
        gd = defs.get(r.game_code)
        dom_code = DOMAIN_CODES.get(gd.domain, 9) if gd else 9
        insp_code = INSPIRATION_CODES.get(gd.inspiration, 1) if gd else 1

        err_cnt = m.get("errors")
        if err_cnt is None:
            err_cnt = m.get("incorrect")

        records.append(
            {
                "sub_id": str(r.submission_id or f"game-{r.id}"),
                "subj_hash": str(r.subject_hash),
                "sess_seq": int(sess_seq[key]),
                "created_utc": _iso_utc(r.created_at),
                "app_ver": str(r.app_version or "v1.2"),
                "age_grp": AGE_GROUP_CODES.get(r.age_group or "", 9),
                "game_code": str(r.game_code),
                "cog_domain": int(dom_code),
                "insp_src": int(insp_code),
                "completed": 1 if r.completed else 0,
                "acc_pct": float(ev["accuracy"]) if ev["accuracy"] is not None else np.nan,
                "err_cnt": float(err_cnt) if isinstance(err_cnt, (int, float)) else np.nan,
                "elapsed_ms": float(ev["elapsedMs"]) if ev["elapsedMs"] is not None else np.nan,
                "rt_mean_ms": float(ev["rtMeanMs"]) if ev["rtMeanMs"] is not None else np.nan,
                "fast_rt_pct": float(ev["fastRtPct"]) if ev["fastRtPct"] is not None else np.nan,
                "max_span": float(m["maxSpan"]) if isinstance(m.get("maxSpan"), (int, float)) else np.nan,
                "hits_cnt": float(m["hits"]) if isinstance(m.get("hits"), (int, float)) else np.nan,
                "miss_cnt": float(m["misses"]) if isinstance(m.get("misses"), (int, float)) else np.nan,
                "fa_cnt": float(m["falseAlarms"]) if isinstance(m.get("falseAlarms"), (int, float)) else np.nan,
                "cr_cnt": float(m["correctRejections"]) if isinstance(m.get("correctRejections"), (int, float)) else np.nan,
                "sdt_dprime": float(ev["sdtDPrime"]) if ev["sdtDPrime"] is not None else np.nan,
                "sdt_c": float(ev["sdtCriterionC"]) if ev["sdtCriterionC"] is not None else np.nan,
                "flank_eff": float(m["flankerEffectMs"]) if isinstance(m.get("flankerEffectMs"), (int, float)) else np.nan,
                "sw_cost": float(m["switchCostMs"]) if isinstance(m.get("switchCostMs"), (int, float)) else np.nan,
                "gm_score": float(m["score"]) if isinstance(m.get("score"), (int, float)) else np.nan,
                "val_tier": int(ev["tier"]),
                "val_flags": ";".join(ev["flags"]),
            }
        )

    columns = [
        "sub_id", "subj_hash", "sess_seq", "created_utc", "app_ver", "age_grp",
        "game_code", "cog_domain", "insp_src", "completed",
        "acc_pct", "err_cnt", "elapsed_ms", "rt_mean_ms", "fast_rt_pct",
        "max_span", "hits_cnt", "miss_cnt", "fa_cnt", "cr_cnt",
        "sdt_dprime", "sdt_c", "flank_eff", "sw_cost", "gm_score",
        "val_tier", "val_flags",
    ]
    df = pd.DataFrame(records, columns=columns)

    column_labels = {
        "sub_id": "局次唯一编号 (submission_id)",
        "subj_hash": "匿名主体完整哈希 (HMAC-SHA256)",
        "sess_seq": "该主体在该款游戏中的第N局（学习曲线序号）",
        "created_utc": "完成时间 (UTC ISO-8601)",
        "app_ver": "前端应用版本号",
        "age_grp": "难度年龄组",
        "game_code": "游戏唯一编码",
        "cog_domain": "所属认知域",
        "insp_src": "范式参考来源",
        "completed": "是否完整完成本局",
        "acc_pct": "正确率 (%)",
        "err_cnt": "错误/失误次数",
        "elapsed_ms": "总用时 / 练习时长 (ms)",
        "rt_mean_ms": "平均反应时 (ms)",
        "fast_rt_pct": "极端过快(<150ms)试次占比 (%)",
        "max_span": "最高工作记忆广度 (grid_span/digit_span)",
        "hits_cnt": "击中数 Hits",
        "miss_cnt": "漏报数 Misses",
        "fa_cnt": "虚报/冲动误按数 False Alarms",
        "cr_cnt": "正确抑制数 Correct Rejections",
        "sdt_dprime": "信号检测论辨别力 d' (Hautus校正)",
        "sdt_c": "信号检测论反应偏向 c (负值偏冲动)",
        "flank_eff": "侧翼冲突代价 Flanker Effect (ms)",
        "sw_cost": "规则切换代价 Switch Cost (ms)",
        "gm_score": "游戏综合积分",
        "val_tier": "多层次效度分层等级",
        "val_flags": "触发的数据质量与效度标记（分号分隔）",
    }
    value_labels = {
        "age_grp": AGE_GROUP_LABELS,
        "cog_domain": DOMAIN_LABELS,
        "insp_src": INSPIRATION_LABELS,
        "completed": {0: "未完成", 1: "已完成"},
        "val_tier": VALIDITY_TIER_LABELS,
    }
    missing_ranges = {"age_grp": [9], "cog_domain": [9]}
    measure = {
        "sub_id": "nominal",
        "subj_hash": "nominal",
        "sess_seq": "scale",
        "created_utc": "nominal",
        "app_ver": "nominal",
        "age_grp": "ordinal",
        "game_code": "nominal",
        "cog_domain": "nominal",
        "insp_src": "nominal",
        "completed": "nominal",
        "acc_pct": "scale",
        "err_cnt": "scale",
        "elapsed_ms": "scale",
        "rt_mean_ms": "scale",
        "fast_rt_pct": "scale",
        "max_span": "scale",
        "hits_cnt": "scale",
        "miss_cnt": "scale",
        "fa_cnt": "scale",
        "cr_cnt": "scale",
        "sdt_dprime": "scale",
        "sdt_c": "scale",
        "flank_eff": "scale",
        "sw_cost": "scale",
        "gm_score": "scale",
        "val_tier": "ordinal",
        "val_flags": "nominal",
    }
    meta = {
        "file_label": f"D.I.O Lab 认知训练游戏科研宽表 ({app_version} / {validity_tier})",
        "column_labels": column_labels,
        "variable_value_labels": value_labels,
        "missing_ranges": missing_ranges,
        "variable_measure": measure,
    }
    return df, meta


def _build_subject_panel_table(
    session: Session,
    app_version: str = "v1.2",
    validity_tier: str = "all",
) -> Tuple[pd.DataFrame, Dict[str, Any]]:
    """
    主体级合并宽表（1 行 = 1 个匿名主体 subject_hash）。
    严格执行 GPT-6.3 收敛共识：仅当同一主体有效测评次数 >= 2 时计算 core_delta = core_last - core_t0；
    仅 1 次测评时 core_delta 严格为 SYSMIS (NaN)，绝不填 0！
    """
    tests = session.exec(
        _version_query(TestSubmission, app_version).order_by(TestSubmission.created_at.asc(), TestSubmission.id.asc())
    ).all()
    games = session.exec(
        _version_query(GameRecord, app_version).order_by(GameRecord.created_at.asc(), GameRecord.id.asc())
    ).all()
    events = session.exec(_version_query(InteractionEvent, app_version)).all()
    subjects = {s.subject_hash: s for s in session.exec(select(AnonymousSubject)).all()}

    t_by_s: Dict[str, List[Tuple[TestSubmission, Dict[str, Any]]]] = defaultdict(list)
    for t in tests:
        t_by_s[t.subject_hash].append((t, evaluate_test_record(t)))

    g_by_s: Dict[str, List[Tuple[GameRecord, Dict[str, Any]]]] = defaultdict(list)
    for g in games:
        g_by_s[g.subject_hash].append((g, evaluate_game_record(g)))

    e_by_s: Dict[str, List[InteractionEvent]] = defaultdict(list)
    for e in events:
        e_by_s[e.subject_hash].append(e)

    all_hashes = sorted(set(t_by_s.keys()) | set(g_by_s.keys()) | set(e_by_s.keys()))
    records: List[Dict[str, Any]] = []

    for sh in all_hashes:
        t_list = t_by_s.get(sh, [])
        g_list = g_by_s.get(sh, [])
        e_list = e_by_s.get(sh, [])
        s_obj = subjects.get(sh)

        valid_tests = [(t, ev) for t, ev in t_list if ev["tier"] in (1, 2) and ev["coreMean"] is not None]
        if validity_tier == "tier1_high":
            valid_tests = [(t, ev) for t, ev in valid_tests if ev["tier"] == 1]

        valid_games = [(g, ev) for g, ev in g_list if ev["tier"] in (1, 2)]
        if validity_tier == "tier1_high":
            valid_games = [(g, ev) for g, ev in valid_games if ev["tier"] == 1]

        has_t1 = any(ev["tier"] == 1 for _, ev in t_list)
        has_g1 = any(ev["tier"] == 1 for _, ev in g_list)
        panel_tier = 1 if (has_t1 and has_g1) else (2 if (has_t1 or has_g1 or valid_tests or valid_games) else 3)

        if not _tier_allowed(panel_tier, validity_tier):
            continue

        # 众数年龄与跨龄冲突检测
        ages = [t.age_group for t, _ in valid_tests if t.age_group] + [g.age_group for g, _ in valid_games if g.age_group]
        modal_age = AGE_GROUP_CODES.get(Counter(ages).most_common(1)[0][0], 9) if ages else 9
        age_conflict = 1 if len(set(ages)) > 1 else 0

        # T0 与末次有效问卷 + Delta（单次测评 core_delta 严格为 NaN）
        core_t0 = np.nan
        core_last = np.nan
        core_delta = np.nan
        span_days = np.nan
        t0_start = t0_org = t0_attn = t0_pace = t0_feel = np.nan

        if valid_tests:
            t0_row, t0_ev = valid_tests[0]
            tl_row, tl_ev = valid_tests[-1]
            core_t0 = float(t0_ev["coreMean"])
            core_last = float(tl_ev["coreMean"])
            t0_start = float(t0_ev["domains"]["start"]) if t0_ev["domains"]["start"] is not None else np.nan
            t0_org = float(t0_ev["domains"]["organize"]) if t0_ev["domains"]["organize"] is not None else np.nan
            t0_attn = float(t0_ev["domains"]["attention"]) if t0_ev["domains"]["attention"] is not None else np.nan
            t0_pace = float(t0_ev["domains"]["pace"]) if t0_ev["domains"]["pace"] is not None else np.nan
            t0_feel = float(t0_ev["feelingsMean"]) if t0_ev["feelingsMean"] is not None else np.nan
            if len(valid_tests) >= 2:
                core_delta = round(core_last - core_t0, 4)
                span_days = round((_utc_dt(tl_row.created_at) - _utc_dt(t0_row.created_at)).total_seconds() / 86400.0, 2)

        # 游戏基线（每款游戏取首次有效局）
        first_game: Dict[str, Tuple[GameRecord, Dict[str, Any], Dict[str, Any]]] = {}
        for g, ev in valid_games:
            if g.game_code not in first_game:
                try:
                    mj = json.loads(g.metrics_json or "{}")
                except Exception:
                    mj = {}
                first_game[g.game_code] = (g, ev, mj)

        def _fg_ev(code: str, field: str) -> float:
            tup = first_game.get(code)
            if not tup:
                return np.nan
            val = tup[1].get(field)
            return float(val) if val is not None else np.nan

        def _fg_m(code: str, field: str) -> float:
            tup = first_game.get(code)
            if not tup:
                return np.nan
            val = _safe_float(tup[2].get(field))
            return float(val) if val is not None else np.nan

        focus_sec = sum(int(e.duration_sec or 0) for e in e_list if e.page_code in ("visual-timer", "brown-noise"))
        blog_reads = sum(1 for e in e_list if e.event_name == "blog_read")

        records.append(
            {
                "subj_hash": sh,
                "first_utc": _iso_utc(s_obj.first_seen_at) if s_obj else "",
                "last_utc": _iso_utc(s_obj.last_seen_at) if s_obj else "",
                "modal_age": modal_age,
                "age_conflict": age_conflict,
                "n_test_all": len(t_list),
                "n_test_valid": len(valid_tests),
                "core_t0": core_t0,
                "core_last": core_last,
                "core_delta": core_delta,
                "span_days": span_days,
                "t0_start_m": t0_start,
                "t0_org_m": t0_org,
                "t0_attn_m": t0_attn,
                "t0_pace_m": t0_pace,
                "t0_feel2_m": t0_feel,
                "n_game_valid": len(valid_games),
                "n_game_types": len(first_game),
                "t0_gonogo_acc": _fg_ev("gonogo", "accuracy"),
                "t0_gonogo_dp": _fg_ev("gonogo", "sdtDPrime"),
                "t0_gonogo_rt": _fg_ev("gonogo", "rtMeanMs"),
                "t0_stroop_acc": _fg_ev("stroop", "accuracy"),
                "t0_schulte_ms": _fg_ev("schulte", "elapsedMs"),
                "t0_grid_span": _fg_m("grid_span", "maxSpan"),
                "t0_digit_span": _fg_m("digit_span", "maxSpan"),
                "t0_flank_eff": _fg_m("flanker", "flankerEffectMs"),
                "t0_sw_cost": _fg_m("rule_switch", "switchCostMs"),
                "t0_speed_dp": _fg_ev("speed_match", "sdtDPrime"),
                "tool_focus_min": round(focus_sec / 60.0, 2),
                "blog_read_cnt": blog_reads,
                "panel_tier": panel_tier,
            }
        )

    columns = [
        "subj_hash", "first_utc", "last_utc", "modal_age", "age_conflict",
        "n_test_all", "n_test_valid", "core_t0", "core_last", "core_delta", "span_days",
        "t0_start_m", "t0_org_m", "t0_attn_m", "t0_pace_m", "t0_feel2_m",
        "n_game_valid", "n_game_types",
        "t0_gonogo_acc", "t0_gonogo_dp", "t0_gonogo_rt", "t0_stroop_acc", "t0_schulte_ms",
        "t0_grid_span", "t0_digit_span", "t0_flank_eff", "t0_sw_cost", "t0_speed_dp",
        "tool_focus_min", "blog_read_cnt", "panel_tier",
    ]
    df = pd.DataFrame(records, columns=columns)

    column_labels = {
        "subj_hash": "匿名主体完整哈希（主键）",
        "first_utc": "主体首次活跃时间 (UTC)",
        "last_utc": "主体末次活跃时间 (UTC)",
        "modal_age": "主体众数年龄组",
        "age_conflict": "是否出现跨年龄组混用冲突",
        "n_test_all": "历史答卷总提交数",
        "n_test_valid": "有效核心答卷次数 (Tier 1/2)",
        "core_t0": "基线（首次有效）核心10题均分 (0-4)",
        "core_last": "末次有效核心10题均分 (0-4)",
        "core_delta": "前后测核心均分差值 (core_last - core_t0；单次测评为SYSMIS)",
        "span_days": "首末有效测评间隔天数",
        "t0_start_m": "基线开始与收尾维度均分",
        "t0_org_m": "基线组织与提醒维度均分",
        "t0_attn_m": "基线注意与抗干扰维度均分",
        "t0_pace_m": "基线活动与冲动节律维度均分",
        "t0_feel2_m": "基线补充情绪均分",
        "n_game_valid": "有效认知游戏总局数",
        "n_game_types": "覆盖的有效游戏种类数",
        "t0_gonogo_acc": "红绿灯基线正确率 (%)",
        "t0_gonogo_dp": "红绿灯基线辨别力 d'",
        "t0_gonogo_rt": "红绿灯基线均反应时 (ms)",
        "t0_stroop_acc": "颜色干扰基线正确率 (%)",
        "t0_schulte_ms": "舒尔特方格基线用时 (ms)",
        "t0_grid_span": "空间矩阵基线最高广度",
        "t0_digit_span": "逆序数字基线最高广度",
        "t0_flank_eff": "候鸟侧翼冲突代价 (ms)",
        "t0_sw_cost": "规则切换代价 (ms)",
        "t0_speed_dp": "极速匹配基线辨别力 d'",
        "tool_focus_min": "工具包累计专注分钟",
        "blog_read_cnt": "科普长文阅读篇数",
        "panel_tier": "主体面板综合效度层级",
    }
    value_labels = {
        "modal_age": AGE_GROUP_LABELS,
        "age_conflict": {0: "一致无冲突", 1: "存在跨年龄段混用"},
        "panel_tier": {
            1: "Tier 1 · 含核心问卷+有效游戏跨模态配对",
            2: "Tier 2 · 仅单模块有效数据",
            3: "Tier 3 · 无有效研究数据",
        },
    }
    missing_ranges = {"modal_age": [9]}
    measure = {c: ("nominal" if c in ("subj_hash", "first_utc", "last_utc", "age_conflict") else "ordinal" if c in ("modal_age", "panel_tier") else "scale") for c in columns}
    meta = {
        "file_label": f"D.I.O Lab 主体级跨模态面板宽表 ({app_version} / {validity_tier})",
        "column_labels": column_labels,
        "variable_value_labels": value_labels,
        "missing_ranges": missing_ranges,
        "variable_measure": measure,
    }
    return df, meta


def build_research_table(
    session: Session,
    scope: str = "test_wide",
    app_version: str = "v1.2",
    validity_tier: str = "all",
) -> Tuple[pd.DataFrame, Dict[str, Any]]:
    if scope == "game_wide":
        return _build_game_wide_table(session, app_version=app_version, validity_tier=validity_tier)
    if scope == "subject_panel":
        return _build_subject_panel_table(session, app_version=app_version, validity_tier=validity_tier)
    return _build_test_wide_table(session, app_version=app_version, validity_tier=validity_tier)


def export_spss_sav_bytes(
    session: Session,
    scope: str = "test_wide",
    app_version: str = "v1.2",
    validity_tier: str = "all",
) -> Tuple[bytes, Dict[str, Any]]:
    """
    生成真正可直接用 IBM SPSS Statistics / Jamovi / R haven 打开的原生 .sav 二进制文件。
    同时返回可复现的数据快照元数据（含行数与 SHA-256 校验和）。
    """
    df, meta = build_research_table(session, scope=scope, app_version=app_version, validity_tier=validity_tier)

    # 若筛选后为空表，保留全部列结构（确保 SPSS 元数据仍有效）
    # pyreadstat 需要字符串列为 str/object、数值列为 float/int
    for col, mtype in meta["variable_measure"].items():
        if col in df.columns and len(df) == 0:
            df[col] = pd.Series(dtype="object" if col in ("sub_id", "subj_hash", "created_utc", "app_ver", "q_ver", "val_flags", "game_code", "first_utc", "last_utc") else "float64")

    fd, tmp_path = tempfile.mkstemp(prefix="dio_export_", suffix=".sav")
    os.close(fd)
    try:
        pyreadstat.write_sav(
            df,
            tmp_path,
            file_label=meta["file_label"][:64],
            column_labels=meta["column_labels"],
            variable_value_labels=meta["variable_value_labels"],
            missing_ranges=meta["missing_ranges"],
            variable_measure=meta["variable_measure"],
            compress=True,
        )
        raw_bytes = Path(tmp_path).read_bytes()
    finally:
        try:
            Path(tmp_path).unlink(missing_ok=True)
        except OSError:
            pass

    manifest = {
        "scope": scope,
        "appVersion": app_version,
        "validityTier": validity_tier,
        "rows": int(len(df)),
        "columns": int(len(df.columns)),
        "sha256": hashlib.sha256(raw_bytes).hexdigest(),
        "exportedAt": _iso_utc(utc_now()),
    }
    return raw_bytes, manifest


def export_wide_csv(
    session: Session,
    scope: str = "test_wide",
    app_version: str = "v1.2",
    validity_tier: str = "all",
) -> str:
    """导出宽表 UTF-8 BOM CSV，所有文本列统一防 Excel 公式注入消毒。"""
    df, _ = build_research_table(session, scope=scope, app_version=app_version, validity_tier=validity_tier)
    buf = io.StringIO()
    buf.write("\ufeff")
    writer = csv.writer(buf)
    writer.writerow(list(df.columns))
    for _, row in df.iterrows():
        out_row = []
        for val in row.tolist():
            if val is None or (isinstance(val, float) and math.isnan(val)):
                out_row.append("")
            elif isinstance(val, (int, float, np.integer, np.floating)):
                out_row.append(val)
            else:
                out_row.append(sanitize_csv_cell(str(val)))
        writer.writerow(out_row)
    return buf.getvalue()


def build_research_codebook(
    session: Session,
    scope: str = "test_wide",
    app_version: str = "v1.2",
    validity_tier: str = "all",
) -> Dict[str, Any]:
    """生成完整科研数据字典 JSON + 可直接在 SPSS 运行的 .sps 语法说明。"""
    df, meta = build_research_table(session, scope=scope, app_version=app_version, validity_tier=validity_tier)
    variables = []
    sps_lines = [
        f"* D.I.O Lab v1.4.0 Research Codebook Syntax ({scope}, version={app_version}, tier={validity_tier}).",
        f"* Exported UTC: {_iso_utc(utc_now())}.",
        "",
    ]
    for col in df.columns:
        lbl = meta["column_labels"].get(col, col)
        v_labels = meta["variable_value_labels"].get(col)
        miss = meta["missing_ranges"].get(col)
        meas = meta["variable_measure"].get(col, "nominal")
        variables.append(
            {
                "name": col,
                "label": lbl,
                "measure": meas,
                "valueLabels": v_labels or {},
                "missingValues": miss or [],
            }
        )
        safe_lbl = lbl.replace("'", "''")
        sps_lines.append(f"VARIABLE LABELS {col} '{safe_lbl}'.")
        if v_labels:
            pairs = " ".join(f"{k} '{str(v).replace(chr(39), chr(39)*2)}'" for k, v in v_labels.items())
            sps_lines.append(f"VALUE LABELS {col} {pairs}.")
        if miss:
            miss_s = ", ".join(str(x) for x in miss)
            sps_lines.append(f"MISSING VALUES {col} ({miss_s}).")
        sps_lines.append(f"VARIABLE LEVEL {col} ({meas.upper()}).")

    return {
        "schema": "dio-research-codebook-v1.4",
        "scope": scope,
        "appVersion": app_version,
        "validityTier": validity_tier,
        "rowCount": int(len(df)),
        "exportedAt": _iso_utc(utc_now()),
        "questionnaireVersion": "20261129-1",
        "scoringRules": {
            "coreItems": [q["sav"] for q in QUESTION_META if not q["supplemental"]],
            "supplementalItems": [q["sav"] for q in QUESTION_META if q["supplemental"]],
            "domains": {k: {"title": v["title"], "minValid": v["min_valid"]} for k, v in DOMAIN_ITEMS.items()},
            "missingPolicy": "5=不确定/未观察到 与 99=未授权上传 均为 SPSS 离散用户缺失值，不计入均值、总分与 Cronbach's alpha。",
            "validityTiers": VALIDITY_TIER_LABELS,
        },
        "variables": variables,
        "spssSyntax": "\n".join(sps_lines) + "\n",
    }

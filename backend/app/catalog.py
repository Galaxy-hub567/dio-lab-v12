"""
D.I.O Lab v1.2 动态资源中心核心服务层（Database-First Catalog · nh3 HTML 净化 · 静态快照迁移 · 统一检索）

核心职责：
1. 数据库 `catalog_items` 表为上线后内容的唯一真相来源（博客、视频、播客、社区、外部应用、书籍）
2. 统一使用 `nh3` 白名单对博客正文 HTML 执行服务端净化（迁移导入与后台保存共用同一套净化逻辑）
3. 复用同一套过滤与关键词匹配逻辑服务 `GET /catalog/items` 与 `GET /catalog/search`
4. 提供管理员 CRUD、发布/下架状态机校验，并与 `audit_logs` 在同一数据库事务内原子提交
5. 静态快照解析器（仅用于一次性幂等导入）与静态视觉/音景资产清点（仅静态资产使用 mtime 缓存）
"""
import html as html_lib
import json
import re
from html.parser import HTMLParser
from pathlib import Path
from typing import Any, Dict, List, Optional, Sequence, Tuple
from urllib.parse import urlparse

import nh3
from sqlalchemy.exc import IntegrityError
from sqlmodel import Session, func, select

from .models import (
    AdminCatalogCreateRequest,
    AdminCatalogUpdateRequest,
    CatalogItem,
    CatalogItemStatus,
    CatalogItemType,
    utc_now,
)
from .security import sanitize_text_input

FRONTEND_V12_DIR = (
    Path(__file__).resolve().parent.parent.parent
    / "frontend"
    / "workbench"
    / "dio-home-demo-v1.2"
)
V12_ASSET_WEB_PREFIX = "/workbench/dio-home-demo-v1.2/"

ALL_AGES = ["young", "youth", "adult", "senior"]
VALID_AGES = set(ALL_AGES)
ALL_SCENES = ["intro", "eval", "daily", "support"]
VALID_SCENES = set(ALL_SCENES)
VALID_TYPES = {t.value for t in CatalogItemType}
EXTERNAL_TYPES = {"video", "podcast", "community", "app", "book"}
KEY_RE = re.compile(r"^[a-z0-9][a-z0-9_-]{1,158}$")

BLOG_COVER_BY_KIND = {
    "概念与术语": "intro",
    "大脑与成因": "intro",
    "日常体验": "intro",
    "表现类型": "intro",
    "成人日常支持": "daily",
    "成人自我观察": "daily",
    "老年与女性": "daily",
    "儿童与家长": "family",
    "幼儿与家长": "family",
    "青少年支持": "teen",
    "学习与鉴别": "clarity",
    "共存与鉴别": "clarity",
    "信息辨别": "clarity",
}

DEFAULT_COVER_BY_TYPE = {
    "blog": "/workbench/dio-home-demo-v1.2/assets/card-art/items/blog-eval.webp",
    "video": "/workbench/dio-home-demo-v1.2/assets/card-art/items/video-what.webp",
    "podcast": "/workbench/dio-home-demo-v1.2/assets/card-art/items/podcast-ihave.webp",
    "community": "/workbench/dio-home-demo-v1.2/assets/card-art/items/reddit-adhd.webp",
    "app": "/workbench/dio-home-demo-v1.2/assets/card-art/items/forest.webp",
    "book": "/workbench/dio-home-demo-v1.2/assets/card-art/items/book-adhd20.webp",
}

# 与前端 blog-index.js 对齐的五大场景博客精选顺序
CURATED_BLOG_SLUGS: Dict[str, List[str]] = {
    "all": [
        "how-do-they-test-for-adhd-what-an-evaluation-looks-like",
        "find-your-adhd-type-with-our-adhd-quiz-inattentive-hyperactive-or-combined",
        "took-an-adult-adhd-quiz-10-coping-strategies-to-use-now",
        "adhd-in-teens-spot-signs-support-success-take-a-quiz",
        "your-guide-to-an-adult-adhd-diagnosis-what-to-do-after-an-adhd-quiz",
    ],
    "intro": [
        "what-is-adhd-your-guide-to-symptoms-types-diagnosis",
        "find-your-adhd-type-with-our-adhd-quiz-inattentive-hyperactive-or-combined",
        "is-add-real-what-the-term-means-today",
        "what-causes-adhd-in-the-brain-dopamine-brain-networks-and-development-explained",
        "adhd-in-women-a-guide-to-hidden-symptoms",
    ],
    "eval": [
        "how-do-they-test-for-adhd-what-an-evaluation-looks-like",
        "adult-adhd-self-report-scale-asrs-v1-1-scoring-and-interpretation-guide",
        "adhd-assessment-for-children-a-parents-guide-to-tools-forms-and-next-steps",
        "who-can-provide-an-official-adhd-diagnosis",
        "dsm-5-adhd-criteria-a-complete-guide-for-adults-and-parents",
    ],
    "daily": [
        "took-an-adult-adhd-quiz-10-coping-strategies-to-use-now",
        "thriving-with-adhd-at-work-strategies-advice-an-adhd-quiz",
        "teen-adhd-school-success-15-classroom-solutions-quiz",
        "adhd-masking-quiz-uncover-hidden-symptoms-in-women-adults",
        "high-functioning-adhd-uncover-hidden-signs-with-our-quiz",
    ],
    "support": [
        "tdah-test-what-it-means-and-how-to-use-adhd-screening-safely",
        "after-your-adhd-quiz-a-guide-to-your-next-steps",
        "tiktok-adhd-fact-fiction-your-adhd-quiz-for-real-signs",
        "adhd-in-teens-spot-signs-support-success-take-a-quiz",
        "does-my-child-have-adhd-kids-quiz-parent-guide",
    ],
}

# =====================================================================
# 异常与 HTML 白名单净化（nh3）
# =====================================================================


class CatalogServiceError(Exception):
    """目录服务层业务异常（映射为统一 {"error": "..."} HTTP 响应）"""

    def __init__(self, status_code: int, message: str) -> None:
        self.status_code = status_code
        self.message = message
        super().__init__(message)


_ALLOWED_HTML_TAGS = {
    "p", "h2", "h3", "h4", "ul", "ol", "li", "strong", "em", "b", "i",
    "blockquote", "hr", "br", "code", "pre", "table", "thead", "tbody",
    "tr", "th", "td", "a", "img", "span", "input",
}

_ALLOWED_HTML_ATTRS = {
    "a": {"href", "title", "target"},
    "img": {"src", "alt", "width", "height", "loading", "decoding", "class"},
    "h2": {"id"},
    "h3": {"id"},
    "h4": {"id"},
    "th": {"align", "colspan", "rowspan"},
    "td": {"align", "colspan", "rowspan"},
    "ol": {"start"},
    "ul": {"class"},
    "li": {"class"},
    "input": {"type", "disabled", "checked"},
}


def _is_safe_local_asset_path(raw_path: str) -> bool:
    val = (raw_path or "").strip()
    if not val or ".." in val or "\\" in val or "\x00" in val:
        return False
    if val.startswith(("assets/", "/workbench/dio-home-demo-v1.2/assets/")):
        return True
    return False


def _nh3_attribute_filter(tag: str, attr: str, value: str) -> Optional[str]:
    v = value.strip()
    if tag == "img" and attr == "src":
        return v if _is_safe_local_asset_path(v) else None
    if tag == "a" and attr == "target":
        return v if v in ("_blank", "_self") else None
    if tag == "input":
        if attr == "type":
            return "checkbox" if v.lower() == "checkbox" else None
        if attr == "disabled":
            return ""
        if attr == "checked":
            return ""
    if tag in ("th", "td") and attr == "align":
        return v.lower() if v.lower() in ("left", "center", "right") else None
    return value


def sanitize_blog_html(raw_html: Optional[str]) -> str:
    """使用 nh3 对博客正文 HTML 执行严格白名单净化（防 XSS、脚本注入与外站恶意图片）"""
    if not raw_html or not raw_html.strip():
        return ""
    cleaned = nh3.clean(
        raw_html,
        tags=_ALLOWED_HTML_TAGS,
        attributes=_ALLOWED_HTML_ATTRS,
        url_schemes={"http", "https"},
        link_rel="noopener noreferrer",
        attribute_filter=_nh3_attribute_filter,
    )
    return cleaned.strip()


def normalize_http_url(raw_url: Optional[str], field_label: str = "外部链接") -> Optional[str]:
    if raw_url is None:
        return None
    val = sanitize_text_input(raw_url)
    if not val:
        return None
    parsed = urlparse(val)
    if parsed.scheme not in ("http", "https") or not parsed.netloc:
        raise CatalogServiceError(400, f"{field_label}必须是有效的 http:// 或 https:// 网址")
    return val


def normalize_cover_image(raw_cover: Optional[str]) -> Optional[str]:
    if raw_cover is None:
        return None
    val = sanitize_text_input(raw_cover)
    if not val:
        return None
    if not _is_safe_local_asset_path(val):
        raise CatalogServiceError(400, "封面路径仅允许使用站内本地资产目录（assets/... 或 /workbench/dio-home-demo-v1.2/assets/...）")
    if val.startswith("assets/"):
        return V12_ASSET_WEB_PREFIX + val
    return val


def resolve_cover_image(item_type: str, cover_image: Optional[str], blog_kind: Optional[str] = None) -> str:
    if cover_image and _is_safe_local_asset_path(cover_image):
        if cover_image.startswith("assets/"):
            return V12_ASSET_WEB_PREFIX + cover_image
        return cover_image
    if item_type == "blog":
        cover_key = BLOG_COVER_BY_KIND.get(blog_kind or "", "eval")
        return f"{V12_ASSET_WEB_PREFIX}assets/card-art/items/blog-{cover_key}.webp"
    return DEFAULT_COVER_BY_TYPE.get(item_type, DEFAULT_COVER_BY_TYPE["video"])


def _normalize_enum_list(values: Sequence[Any], allowed: set[str], field_label: str) -> List[str]:
    out: List[str] = []
    for v in values:
        s = v.value if hasattr(v, "value") else str(v).strip().lower()
        if s not in allowed:
            raise CatalogServiceError(400, f"{field_label}包含非法枚举值：{s}")
        if s not in out:
            out.append(s)
    return out


def _normalize_references(refs: Sequence[Any]) -> List[Dict[str, str]]:
    out: List[Dict[str, str]] = []
    for ref in refs:
        if isinstance(ref, dict):
            title = sanitize_text_input(str(ref.get("title") or ""))
            url = normalize_http_url(str(ref.get("url") or ""), "参考文献链接")
        else:
            title = sanitize_text_input(getattr(ref, "title", ""))
            url = normalize_http_url(getattr(ref, "url", ""), "参考文献链接")
        if not title or not url:
            raise CatalogServiceError(400, "每条参考文献必须同时包含标题和有效的 HTTP(S) 链接")
        out.append({"title": title[:240], "url": url})
    return out


def _validate_key(raw_key: str) -> str:
    key = sanitize_text_input(raw_key).lower()
    if not KEY_RE.match(key):
        raise CatalogServiceError(400, "内容标识 key 需为 2~160 位小写字母、数字、连字符或下划线，且以字母或数字开头")
    return key


def _iso_utc(dt: Optional[Any]) -> Optional[str]:
    if dt is None:
        return None
    if dt.tzinfo is None:
        from datetime import timezone
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.isoformat().replace("+00:00", "Z")


# =====================================================================
# HTML 正文文本/标题解析辅助（用于搜索匹配、字数与阅读时长计算）
# =====================================================================


class _ArticleHTMLParser(HTMLParser):
    def __init__(self) -> None:
        super().__init__()
        self.text_parts: List[str] = []
        self.headings: List[str] = []
        self._in_heading = False
        self._cur_heading: List[str] = []
        self.image_srcs: List[str] = []

    def handle_starttag(self, tag: str, attrs: List[Tuple[str, Optional[str]]]) -> None:
        t = tag.lower()
        if t in ("h2", "h3"):
            self._in_heading = True
            self._cur_heading = []
        elif t == "img":
            src = dict(attrs).get("src")
            if src:
                self.image_srcs.append(src)
        elif t in ("p", "li", "br", "div", "section"):
            self.text_parts.append(" ")

    def handle_endtag(self, tag: str) -> None:
        t = tag.lower()
        if t in ("h2", "h3") and self._in_heading:
            self._in_heading = False
            heading = re.sub(r"\s+", " ", "".join(self._cur_heading)).strip()
            if heading:
                self.headings.append(heading)
            self.text_parts.append(" ")

    def handle_data(self, data: str) -> None:
        if not data:
            return
        self.text_parts.append(data)
        if self._in_heading:
            self._cur_heading.append(data)


def _extract_html_stats(body_html: Optional[str]) -> Dict[str, Any]:
    if not body_html:
        return {"plainText": "", "headings": [], "charCount": 0, "readingMinutes": 1, "inlineImages": 0, "imageSrcs": []}
    parser = _ArticleHTMLParser()
    parser.feed(body_html)
    plain = re.sub(r"\s+", " ", html_lib.unescape("".join(parser.text_parts))).strip()
    chars = len(re.sub(r"\s+", "", plain))
    mins = max(1, round(chars / 420)) if chars else 1
    return {
        "plainText": plain,
        "headings": parser.headings,
        "charCount": chars,
        "readingMinutes": mins,
        "inlineImages": len(parser.image_srcs),
        "imageSrcs": parser.image_srcs,
    }


def _extract_snippet(text: str, terms: List[str], window: int = 110) -> str:
    if not text:
        return ""
    low = text.lower()
    pos = -1
    for t in terms:
        i = low.find(t)
        if i != -1 and (pos == -1 or i < pos):
            pos = i
    if pos == -1:
        return text[:window] + ("…" if len(text) > window else "")
    start = max(0, pos - 30)
    end = min(len(text), start + window)
    prefix = "…" if start > 0 else ""
    suffix = "…" if end < len(text) else ""
    return prefix + text[start:end].strip() + suffix


# =====================================================================
# 静态资产清点（仅静态音景与图片目录使用 mtime 缓存）
# =====================================================================

_STATIC_MEDIA_KEY: Optional[Tuple[float, float, int, int]] = None
_STATIC_MEDIA_CACHE: Optional[Dict[str, Any]] = None


def _parse_soundscapes(bn_js: str, vt_js: str) -> List[Dict[str, Any]]:
    embedded_files = set(re.findall(r"file:\s*'([^']+)'", vt_js))
    tracks: List[Dict[str, Any]] = []
    entry_re = re.compile(
        r"\{\s*name:\s*'([^']+)'\s*,\s*file:\s*'([^']+)'\s*,\s*swell:\s*([0-9.]+)\s*,\s*desc:\s*'([^']+)'\s*\}"
    )
    for m in entry_re.finditer(bn_js):
        name, fname, swell, desc = m.groups()
        tracks.append(
            {
                "name": name,
                "file": fname,
                "swell": float(swell),
                "description": desc,
                "embeddedInVisualTimer": fname in embedded_files,
                "fallbackUrl": f"https://image.raads-r.net/brown-noise-edited/{fname}/{fname}.mp3",
            }
        )
    return tracks


def get_static_media_inventory() -> Dict[str, Any]:
    """仅缓存静态音景与本地图片目录统计，不缓存动态数据库目录条目"""
    global _STATIC_MEDIA_KEY, _STATIC_MEDIA_CACHE
    bn_path = FRONTEND_V12_DIR / "toolkit" / "brown-noise.js"
    vt_path = FRONTEND_V12_DIR / "toolkit" / "visual-timer.js"
    card_art_dir = FRONTEND_V12_DIR / "assets" / "card-art" / "items"
    blog_img_dir = FRONTEND_V12_DIR / "assets" / "blog"

    wc_count = len(list(card_art_dir.glob("*.webp"))) if card_art_dir.is_dir() else 0
    bi_count = sum(1 for p in blog_img_dir.rglob("*") if p.is_file()) if blog_img_dir.is_dir() else 0
    key = (
        bn_path.stat().st_mtime if bn_path.exists() else 0.0,
        vt_path.stat().st_mtime if vt_path.exists() else 0.0,
        wc_count,
        bi_count,
    )
    if _STATIC_MEDIA_CACHE is not None and _STATIC_MEDIA_KEY == key:
        return _STATIC_MEDIA_CACHE

    soundscapes = _parse_soundscapes(
        bn_path.read_text("utf-8", errors="ignore") if bn_path.exists() else "",
        vt_path.read_text("utf-8", errors="ignore") if vt_path.exists() else "",
    )
    _STATIC_MEDIA_KEY = key
    _STATIC_MEDIA_CACHE = {
        "soundscapes": soundscapes,
        "watercolorCards": wc_count,
        "blogIllustrations": bi_count,
    }
    return _STATIC_MEDIA_CACHE


# =====================================================================
# 静态快照解析与一次性幂等迁移导入（原 HTML/JS -> catalog_items）
# =====================================================================


def _infer_blog_scenes(slug: str, kind: str, title: str, summary: str) -> List[str]:
    text = f"{title} {summary}".lower()
    out: List[str] = []
    if any(k in kind for k in ("概念", "成因", "表现类型", "日常体验")) or re.search(r"什么是|三种表现|神经|add", text):
        out.append("intro")
    if any(k in kind for k in ("评估", "标准", "鉴别", "筛查")) or re.search(r"量表|诊断|dsm", text):
        out.append("eval")
    if any(k in kind for k in ("日常支持", "自我观察", "青少年支持", "老年与女性")) or re.search(r"策略|课堂|工作|伪装|高功能|女性", text):
        out.append("daily")
    if any(k in kind for k in ("后续", "儿童与家长", "幼儿与家长", "信息辨别", "筛查")) or re.search(r"下一步|问卷|家长|安全使用|tiktok", text):
        out.append("support")
    for scene_key, slugs in CURATED_BLOG_SLUGS.items():
        if scene_key != "all" and slug in slugs and scene_key not in out:
            out.append(scene_key)
    if not out:
        out.append("intro")
    return out


def _infer_resource_scenes(item_type: str, title: str, description: str) -> List[str]:
    text = f"{title} {description}".lower()
    scenes: List[str] = []
    if item_type in ("community", "app"):
        scenes.append("support")
    if re.search(r"评估|量表|测试|诊断|dsm", text):
        scenes.append("eval")
    if re.search(r"什么是|体征|神经科学|add|基础", text):
        scenes.append("intro")
    if item_type in ("book", "app") or re.search(r"策略|专注|管理|工作|习惯|自我护理|掌控", text):
        scenes.append("daily")
    if not scenes:
        scenes.append("intro")
    return scenes


def _parse_blog_index(js_text: str) -> List[Dict[str, Any]]:
    items: List[Dict[str, Any]] = []
    entry_re = re.compile(
        r"\{\s*title:\s*'([^']+)'\s*,\s*date:\s*'([^']+)'\s*,\s*author:\s*'([^']+)'\s*,"
        r"\s*slug:\s*'([^']+)'\s*,\s*kind:\s*'([^']+)'\s*,\s*ages:\s*(allAges|\[[^\]]+\])\s*,"
        r"\s*summary:\s*'([^']+)'\s*\}"
    )
    for m in entry_re.finditer(js_text):
        title, date_s, author, slug, kind, ages_expr, summary = m.groups()
        ages = list(ALL_AGES) if ages_expr == "allAges" else re.findall(r"'([^']+)'", ages_expr)
        items.append(
            {
                "slug": slug,
                "title": title,
                "date": date_s,
                "author": author,
                "kind": kind,
                "ages": ages,
                "summary": summary,
            }
        )
    return items


def _parse_blog_posts(js_text: str) -> Tuple[Dict[str, Dict[str, str]], Dict[str, Dict[str, Any]]]:
    refs: Dict[str, Dict[str, str]] = {}
    for m in re.finditer(r"(\w+):\s*\['([^']+)'\s*,\s*'([^']+)'\]", js_text):
        refs[m.group(1)] = {"title": m.group(2), "url": m.group(3)}

    posts: Dict[str, Dict[str, Any]] = {}
    marker = "var posts = "
    start = js_text.find(marker)
    if start != -1:
        json_start = js_text.find("{", start)
        end_marker = js_text.find("var exported", json_start)
        if json_start != -1 and end_marker != -1:
            blob = js_text[json_start:end_marker].strip().rstrip(";")
            try:
                posts = json.loads(blob)
            except json.JSONDecodeError:
                posts = {}
    return refs, posts


def _parse_resources_html_cards(html_text: str) -> List[Dict[str, Any]]:
    cards: List[Dict[str, Any]] = []
    blocks = re.findall(r'<a\s+class="rcard resource-card"[\s\S]*?</a>', html_text)
    for blk in blocks:
        m_id = re.search(r'data-id="([^"]+)"', blk)
        m_type = re.search(r'data-type="([^"]+)"', blk)
        m_ages = re.search(r'data-ages="([^"]+)"', blk)
        m_href = re.search(r'href="([^"]+)"', blk)
        m_art = re.search(r'data-art="([^"]+)"', blk)
        m_title = re.search(r'<h3\s+class="rcard-t">([\s\S]*?)</h3>', blk)
        m_desc = re.search(r'<p\s+class="rcard-d">([\s\S]*?)</p>', blk)
        m_tags = re.search(r'<div\s+class="resource-card-tags">([\s\S]*?)</div>', blk)

        platform = ""
        if m_tags:
            spans = [html_lib.unescape(s).strip() for s in re.findall(r"<span>([\s\S]*?)</span>", m_tags.group(1))]
            if len(spans) >= 2:
                platform = spans[1].split("·")[0].strip()

        did = m_id.group(1).strip() if m_id else ""
        dtype = m_type.group(1).strip() if m_type else ""
        ages = [a for a in (m_ages.group(1).split() if m_ages else []) if a in VALID_AGES] or list(ALL_AGES)
        title = re.sub(r"\s+", " ", html_lib.unescape(m_title.group(1))).strip() if m_title else ""
        desc = re.sub(r"\s+", " ", html_lib.unescape(m_desc.group(1))).strip() if m_desc else ""
        href = html_lib.unescape(m_href.group(1)).strip() if m_href else ""
        art = m_art.group(1).strip() if m_art else did

        cards.append(
            {
                "key": did,
                "type": dtype,
                "title": title,
                "summary": desc,
                "external_url": href,
                "platform": platform or None,
                "cover_image": f"{V12_ASSET_WEB_PREFIX}assets/card-art/items/{art}.webp",
                "ages": ages,
                "scenes": _infer_resource_scenes(dtype, title, desc),
            }
        )
    return cards


def parse_static_catalog_snapshot(frontend_dir: Path = FRONTEND_V12_DIR) -> Tuple[List[Dict[str, Any]], List[str]]:
    """
    解析原静态文件（blog-index.js / blog-posts.js / resources.html）生成待导入条目清单，
    并在写库前校验重复 key、漏解析、空正文、非法 URL 与本地断图。
    """
    records: List[Dict[str, Any]] = []
    errors: List[str] = []
    seen_keys: set[str] = set()

    bi_path = frontend_dir / "resources" / "blog-index.js"
    bp_path = frontend_dir / "resources" / "blog-posts.js"
    rh_path = frontend_dir / "resources.html"
    rh_snapshot_path = Path(__file__).resolve().parent / "seed_snapshots" / "resources_v12_snapshot.html"

    # 1. 解析 39 篇博客文章
    if not bi_path.exists() or not bp_path.exists():
        errors.append("缺少博客源文件 resources/blog-index.js 或 resources/blog-posts.js")
    else:
        meta_list = _parse_blog_index(bi_path.read_text("utf-8", errors="ignore"))
        refs_map, posts_map = _parse_blog_posts(bp_path.read_text("utf-8", errors="ignore"))
        for idx, item in enumerate(meta_list):
            slug = item["slug"].strip().lower()
            if slug in seen_keys:
                errors.append(f"[blog:{slug}] 批次内存在重复 key")
                continue
            seen_keys.add(slug)

            post_data = posts_map.get(item["slug"]) or {}
            raw_html = post_data.get("html") or ""
            clean_html = sanitize_blog_html(raw_html)
            if not clean_html:
                errors.append(f"[blog:{slug}] 缺少有效正文 HTML")
                continue

            cover_key = BLOG_COVER_BY_KIND.get(item["kind"], "eval")
            cover_rel = f"assets/card-art/items/blog-{cover_key}.webp"
            if not (frontend_dir / cover_rel).exists():
                errors.append(f"[blog:{slug}] 封面断图：{cover_rel}")

            stats = _extract_html_stats(clean_html)
            for im_src in stats["imageSrcs"]:
                local_rel = im_src[len(V12_ASSET_WEB_PREFIX):] if im_src.startswith(V12_ASSET_WEB_PREFIX) else im_src.lstrip("/")
                if not (frontend_dir / local_rel).exists():
                    errors.append(f"[blog:{slug}] 正文插图断图：{im_src}")

            ref_list = [refs_map[k] for k in (post_data.get("refs") or []) if k in refs_map]
            records.append(
                {
                    "key": slug,
                    "type": "blog",
                    "status": "published",
                    "title": item["title"],
                    "summary": item["summary"],
                    "external_url": None,
                    "platform": "D.I.O 专栏",
                    "cover_image": V12_ASSET_WEB_PREFIX + cover_rel,
                    "ages": item["ages"],
                    "scenes": _infer_blog_scenes(slug, item["kind"], item["title"], item["summary"]),
                    "blog_kind": item["kind"],
                    "author": item["author"],
                    "source_date": item["date"],
                    "body_html": clean_html,
                    "references": ref_list,
                    "sort_order": 100 + idx * 10,
                }
            )

    # 2. 解析 20 项站外精选资源卡片（优先读已改造前的原静态快照，兼容原 resources.html）
    ext_cards: List[Dict[str, Any]] = []
    if rh_path.exists():
        ext_cards = _parse_resources_html_cards(rh_path.read_text("utf-8", errors="ignore"))
    if not ext_cards and rh_snapshot_path.exists():
        ext_cards = _parse_resources_html_cards(rh_snapshot_path.read_text("utf-8", errors="ignore"))

    if not ext_cards:
        errors.append("缺少站外资源源文件 resources.html 或静态快照 seed_snapshots/resources_v12_snapshot.html")
    else:
        per_type_counter: Dict[str, int] = {}
        for card in ext_cards:
            key = card["key"].strip().lower()
            dtype = card["type"]
            if not key or dtype not in EXTERNAL_TYPES:
                errors.append(f"[resource:{key or 'unknown'}] 缺少合法 key 或 type({dtype})")
                continue
            if key in seen_keys:
                errors.append(f"[{dtype}:{key}] 批次内存在重复 key")
                continue
            seen_keys.add(key)

            if not card["title"] or not card["summary"]:
                errors.append(f"[{dtype}:{key}] 缺少标题或简介")
                continue
            parsed_url = urlparse(card["external_url"])
            if parsed_url.scheme not in ("http", "https") or not parsed_url.netloc:
                errors.append(f"[{dtype}:{key}] 非法站外链接：{card['external_url']}")
                continue

            cover_rel = card["cover_image"][len(V12_ASSET_WEB_PREFIX):]
            if not (frontend_dir / cover_rel).exists():
                errors.append(f"[{dtype}:{key}] 封面断图：{cover_rel}")

            seq = per_type_counter.get(dtype, 0)
            per_type_counter[dtype] = seq + 1
            records.append(
                {
                    "key": key,
                    "type": dtype,
                    "status": "published",
                    "title": card["title"],
                    "summary": card["summary"],
                    "external_url": card["external_url"],
                    "platform": card["platform"],
                    "cover_image": card["cover_image"],
                    "ages": card["ages"],
                    "scenes": card["scenes"],
                    "blog_kind": None,
                    "author": None,
                    "source_date": None,
                    "body_html": None,
                    "references": [],
                    "sort_order": 100 + seq * 10,
                }
            )

    return records, errors


def import_static_catalog_into_db(
    session: Session,
    dry_run: bool = True,
    frontend_dir: Path = FRONTEND_V12_DIR,
) -> Dict[str, Any]:
    """
    幂等导入静态快照内容至 `catalog_items`：
    - 按 `key` 查重，已有记录（无论已编辑或已下架）一律跳过不覆盖
    - 写入前校验快照完整性；若存在校验错误则拒绝写入并返回错误明细
    """
    parsed, errors = parse_static_catalog_snapshot(frontend_dir=frontend_dir)
    existing_keys = set(session.exec(select(CatalogItem.key)).all())

    by_type: Dict[str, int] = {t.value: 0 for t in CatalogItemType}
    to_insert: List[CatalogItem] = []
    skipped = 0
    now = utc_now()

    for rec in parsed:
        by_type[rec["type"]] = by_type.get(rec["type"], 0) + 1
        if rec["key"] in existing_keys:
            skipped += 1
            continue
        to_insert.append(
            CatalogItem(
                key=rec["key"],
                type=rec["type"],
                status=CatalogItemStatus.published.value,
                title=rec["title"],
                summary=rec["summary"],
                external_url=rec["external_url"],
                platform=rec["platform"],
                cover_image=rec["cover_image"],
                ages_json=json.dumps(rec["ages"], ensure_ascii=False),
                scenes_json=json.dumps(rec["scenes"], ensure_ascii=False),
                blog_kind=rec["blog_kind"],
                author=rec["author"],
                source_date=rec["source_date"],
                body_html=rec["body_html"],
                references_json=json.dumps(rec["references"], ensure_ascii=False),
                sort_order=rec["sort_order"],
                created_at=now,
                updated_at=now,
                published_at=now,
            )
        )

    added = len(to_insert)
    if not dry_run and not errors and to_insert:
        session.add_all(to_insert)
        session.commit()

    return {
        "dryRun": dry_run,
        "ok": len(errors) == 0,
        "totalParsed": len(parsed),
        "added": added if (dry_run or not errors) else 0,
        "skippedExisting": skipped,
        "errors": errors,
        "byType": by_type,
    }


def ensure_catalog_bootstrapped_if_empty(session: Session) -> Optional[Dict[str, Any]]:
    """当显式启用自动初始化且 catalog_items 为空表时执行一次幂等导入（永不覆盖管理员改动）"""
    count = session.exec(select(func.count()).select_from(CatalogItem)).one()
    if count > 0:
        return None
    return import_static_catalog_into_db(session, dry_run=False)


# =====================================================================
# 序列化与统一检索匹配逻辑（公开卡片 / 文章详情 / 管理摘要 / 管理编辑）
# =====================================================================


def _parse_json_list(raw: Optional[str]) -> List[Any]:
    try:
        data = json.loads(raw or "[]")
        return data if isinstance(data, list) else []
    except json.JSONDecodeError:
        return []


def _public_item_url(row: CatalogItem) -> str:
    if row.type == "blog":
        return f"{V12_ASSET_WEB_PREFIX}blog-article.html?post={row.key}"
    return row.external_url or ""


def serialize_public_card(row: CatalogItem) -> Dict[str, Any]:
    """公开资源列表卡片（严控对外字段，不返回内部管理字段和长正文）"""
    ages = _parse_json_list(row.ages_json)
    scenes = _parse_json_list(row.scenes_json)
    card: Dict[str, Any] = {
        "key": row.key,
        "type": row.type,
        "title": row.title,
        "summary": row.summary,
        "platform": row.platform,
        "ages": ages,
        "scenes": scenes,
        "coverImage": resolve_cover_image(row.type, row.cover_image, row.blog_kind),
        "url": _public_item_url(row),
        "sortOrder": row.sort_order,
    }
    if row.type == "blog":
        card["blogKind"] = row.blog_kind or "科普文章"
        card["author"] = row.author or "D.I.O 编辑部"
        card["sourceDate"] = row.source_date or ((_iso_utc(row.published_at) or "")[:10].replace("-", "/"))
        card["publishedAt"] = _iso_utc(row.published_at)
    return card


def serialize_admin_summary(row: CatalogItem) -> Dict[str, Any]:
    """管理列表摘要（不含 bodyHtml 大字段，加载轻快）"""
    return {
        "id": row.id,
        "key": row.key,
        "type": row.type,
        "status": row.status,
        "title": row.title,
        "summary": row.summary,
        "externalUrl": row.external_url,
        "platform": row.platform,
        "coverImage": row.cover_image,
        "resolvedCoverImage": resolve_cover_image(row.type, row.cover_image, row.blog_kind),
        "ages": _parse_json_list(row.ages_json),
        "scenes": _parse_json_list(row.scenes_json),
        "blogKind": row.blog_kind,
        "author": row.author,
        "sourceDate": row.source_date,
        "sortOrder": row.sort_order,
        "hasBody": bool(row.body_html and row.body_html.strip()),
        "referenceCount": len(_parse_json_list(row.references_json)),
        "url": _public_item_url(row),
        "createdAt": _iso_utc(row.created_at),
        "updatedAt": _iso_utc(row.updated_at),
        "publishedAt": _iso_utc(row.published_at),
    }


def serialize_admin_detail(row: CatalogItem) -> Dict[str, Any]:
    """管理单条完整编辑数据（含净化后的 bodyHtml 与结构化 references）"""
    data = serialize_admin_summary(row)
    data["bodyHtml"] = row.body_html or ""
    data["references"] = _parse_json_list(row.references_json)
    return data


def _score_and_match_row(row: CatalogItem, terms: List[str]) -> Tuple[bool, int, Dict[str, Any]]:
    """
    /catalog/items 与 /catalog/search 共用的唯一关键词匹配与评分逻辑，
    确保同一关键词在列表过滤与全文搜索中语义 100% 一致。
    """
    stats = _extract_html_stats(row.body_html) if row.type == "blog" else {"plainText": "", "headings": [], "charCount": 0, "readingMinutes": 0}
    if not terms:
        return True, 1, stats

    t_low = (row.title or "").lower()
    s_low = (row.summary or "").lower()
    k_low = (row.blog_kind or "").lower()
    p_low = (row.platform or "").lower()
    key_low = (row.key or "").lower()
    h_low = " ".join(stats["headings"]).lower()
    b_low = stats["plainText"].lower()

    total_score = 0
    for term in terms:
        hits = 0
        if term in t_low:
            hits += 12
        if term in k_low or term in p_low or term in key_low:
            hits += 6
        if term in s_low:
            hits += 6
        if term in h_low:
            hits += 5
        if b_low:
            cnt = b_low.count(term)
            if cnt > 0:
                hits += min(10, cnt * 2)
        if hits == 0:
            return False, 0, stats
        total_score += hits
    return True, total_score, stats


def _query_published_rows(session: Session, item_type: str = "all") -> List[CatalogItem]:
    tf = (item_type or "all").strip().lower()
    stmt = select(CatalogItem).where(CatalogItem.status == CatalogItemStatus.published.value)
    if tf == "media":
        stmt = stmt.where(CatalogItem.type.in_(["video", "podcast"]))
    elif tf == "resource":
        stmt = stmt.where(CatalogItem.type.in_(list(EXTERNAL_TYPES)))
    elif tf in VALID_TYPES:
        stmt = stmt.where(CatalogItem.type == tf)
    elif tf != "all":
        raise CatalogServiceError(400, f"不支持的资源类型筛选：{item_type}")
    stmt = stmt.order_by(CatalogItem.sort_order.asc(), CatalogItem.id.asc())
    return list(session.exec(stmt).all())


# =====================================================================
# 公开目录查询接口服务（全部实时读取数据库已发布记录）
# =====================================================================


def list_public_catalog_items(
    session: Session,
    item_type: str = "all",
    age: str = "all",
    scene: str = "all",
    q: str = "",
    limit: int = 50,
    offset: int = 0,
) -> Dict[str, Any]:
    rows = _query_published_rows(session, item_type=item_type)
    age_f = (age or "all").strip().lower()
    scene_f = (scene or "all").strip().lower()
    clean_q = (q or "").strip()
    terms = [t.lower() for t in re.split(r"\s+", clean_q) if t]

    filtered: List[CatalogItem] = []
    for row in rows:
        ages = _parse_json_list(row.ages_json)
        scenes = _parse_json_list(row.scenes_json)
        if age_f != "all" and age_f not in ages:
            continue
        if scene_f != "all" and scene_f not in scenes:
            continue
        matched, _, _ = _score_and_match_row(row, terms)
        if not matched:
            continue
        filtered.append(row)

    # 稳定排序：栏目顺序 + 稳定标识打破平局
    type_rank = {"blog": 0, "video": 1, "podcast": 2, "community": 3, "app": 4, "book": 5}
    filtered.sort(key=lambda r: (type_rank.get(r.type, 9), r.sort_order, r.key, r.id or 0))

    total = len(filtered)
    capped_limit = max(1, min(limit, 100))
    safe_offset = max(0, offset)
    page_rows = filtered[safe_offset : safe_offset + capped_limit]
    return {
        "items": [serialize_public_card(r) for r in page_rows],
        "total": total,
        "limit": capped_limit,
        "offset": safe_offset,
    }


def search_catalog(
    session: Session,
    q: str = "",
    age: str = "all",
    scene: str = "all",
    item_type: str = "all",
    limit: int = 20,
) -> Dict[str, Any]:
    """保留既有响应结构与 type=resource 聚合语义，改为实时检索数据库已发布记录"""
    rows = _query_published_rows(session, item_type=item_type)
    clean_q = (q or "").strip()
    terms = [t.lower() for t in re.split(r"\s+", clean_q) if t]
    age_f = (age or "all").strip().lower()
    scene_f = (scene or "all").strip().lower()
    type_f = (item_type or "all").strip().lower()

    results: List[Tuple[int, int, str, Dict[str, Any]]] = []
    for row in rows:
        ages = _parse_json_list(row.ages_json)
        scenes = _parse_json_list(row.scenes_json)
        if age_f != "all" and age_f not in ages:
            continue
        if scene_f != "all" and scene_f not in scenes:
            continue

        matched, score, stats = _score_and_match_row(row, terms)
        if not matched:
            continue

        cover = resolve_cover_image(row.type, row.cover_image, row.blog_kind)
        if row.type == "blog":
            snippet = _extract_snippet(stats["plainText"] or row.summary, terms) if terms else row.summary
            item_dict: Dict[str, Any] = {
                "itemType": "blog",
                "key": row.key,
                "slug": row.key,
                "title": row.title,
                "kind": row.blog_kind or "科普文章",
                "author": row.author or "D.I.O 编辑部",
                "date": row.source_date or ((_iso_utc(row.published_at) or "")[:10].replace("-", "/")),
                "ages": ages,
                "scenes": scenes,
                "readingMinutes": stats["readingMinutes"],
                "charCount": stats["charCount"],
                "snippet": snippet,
                "coverImage": cover,
                "url": _public_item_url(row),
                "score": score,
            }
        else:
            item_dict = {
                "itemType": "resource",
                "key": row.key,
                "id": row.key,
                "resourceType": row.type,
                "platform": row.platform,
                "title": row.title,
                "ages": ages,
                "scenes": scenes,
                "snippet": row.summary,
                "coverImage": cover,
                "url": _public_item_url(row),
                "score": score,
            }
        results.append((score, row.sort_order, row.key, item_dict))

    results.sort(key=lambda x: (-x[0], x[1], x[2]))
    capped = max(1, min(limit, 100))
    return {
        "query": clean_q,
        "filters": {"age": age_f, "scene": scene_f, "type": type_f},
        "total": len(results),
        "items": [x[3] for x in results[:capped]],
    }


def get_article_detail(session: Session, slug: str) -> Optional[Dict[str, Any]]:
    """仅返回数据库内已发布的博客文章；草稿、下架与不存在均返回 None（路由层返回 404）"""
    clean_slug = (slug or "").strip().lower()
    row = session.exec(
        select(CatalogItem).where(
            CatalogItem.key == clean_slug,
            CatalogItem.type == CatalogItemType.blog.value,
            CatalogItem.status == CatalogItemStatus.published.value,
        )
    ).first()
    if not row:
        return None

    stats = _extract_html_stats(row.body_html)
    ages = _parse_json_list(row.ages_json)
    scenes = _parse_json_list(row.scenes_json)
    refs = _parse_json_list(row.references_json)

    others = session.exec(
        select(CatalogItem)
        .where(
            CatalogItem.type == CatalogItemType.blog.value,
            CatalogItem.status == CatalogItemStatus.published.value,
            CatalogItem.key != row.key,
        )
        .order_by(CatalogItem.sort_order.asc(), CatalogItem.id.asc())
    ).all()
    related = []
    for other in others:
        o_ages = _parse_json_list(other.ages_json)
        if other.blog_kind == row.blog_kind or bool(set(o_ages) & set(ages)):
            o_stats = _extract_html_stats(other.body_html)
            related.append(
                {
                    "slug": other.key,
                    "title": other.title,
                    "kind": other.blog_kind or "科普文章",
                    "readingMinutes": o_stats["readingMinutes"],
                    "url": _public_item_url(other),
                }
            )
        if len(related) >= 4:
            break

    source_date = row.source_date or ((_iso_utc(row.published_at) or "")[:10].replace("-", "/"))
    return {
        "key": row.key,
        "slug": row.key,
        "title": row.title,
        "date": source_date,
        "sourceDate": row.source_date,
        "publishedAt": _iso_utc(row.published_at),
        "author": row.author or "D.I.O 编辑部",
        "kind": row.blog_kind or "科普文章",
        "blogKind": row.blog_kind or "科普文章",
        "ages": ages,
        "scenes": scenes,
        "summary": row.summary,
        "charCount": stats["charCount"],
        "readingMinutes": stats["readingMinutes"],
        "headings": stats["headings"],
        "inlineImages": stats["inlineImages"],
        "coverImage": resolve_cover_image("blog", row.cover_image, row.blog_kind),
        "url": _public_item_url(row),
        "references": refs,
        "plainText": stats["plainText"],
        "html": row.body_html or "",
        "relatedArticles": related,
    }


def get_catalog_summary(session: Session) -> Dict[str, Any]:
    """内容数量从数据库已发布记录实时统计；音景与静态图片资产继续读取静态清单"""
    pub_rows = _query_published_rows(session, item_type="all")
    media = get_static_media_inventory()

    blog_rows = [r for r in pub_rows if r.type == "blog"]
    res_rows = [r for r in pub_rows if r.type in EXTERNAL_TYPES]

    total_chars = 0
    total_mins = 0
    by_kind: Dict[str, int] = {}
    by_scene: Dict[str, int] = {s: 0 for s in ALL_SCENES}

    for b in blog_rows:
        st = _extract_html_stats(b.body_html)
        total_chars += st["charCount"]
        total_mins += st["readingMinutes"]
        k = b.blog_kind or "科普文章"
        by_kind[k] = by_kind.get(k, 0) + 1
        for sc in _parse_json_list(b.scenes_json):
            if sc in by_scene:
                by_scene[sc] += 1

    res_by_type: Dict[str, int] = {}
    for r in res_rows:
        res_by_type[r.type] = res_by_type.get(r.type, 0) + 1
        for sc in _parse_json_list(r.scenes_json):
            if sc in by_scene:
                by_scene[sc] += 1

    avg_mins = round(total_mins / len(blog_rows), 1) if blog_rows else 0.0
    soundscapes = media["soundscapes"]

    return {
        "appVersion": "v1.2",
        "source": "database",
        "counts": {
            "articles": len(blog_rows),
            "totalArticleChars": total_chars,
            "avgReadingMinutes": avg_mins,
            "resources": len(res_rows),
            "publishedTotal": len(pub_rows),
            "soundscapes": len(soundscapes),
            "visualTimerEmbeddedTracks": sum(1 for s in soundscapes if s["embeddedInVisualTimer"]),
            "watercolorCards": media["watercolorCards"],
            "blogIllustrations": media["blogIllustrations"],
        },
        "articlesByKind": by_kind,
        "resourcesByType": res_by_type,
        "itemsByScene": by_scene,
        "soundscapes": soundscapes,
    }


# =====================================================================
# 管理员资源目录 CRUD 与状态机（与 audit_logs 同一事务原子提交）
# =====================================================================


def _validate_publish_requirements(row: CatalogItem) -> None:
    if not (row.title or "").strip():
        raise CatalogServiceError(400, "发布失败：标题不能为空")
    if not (row.summary or "").strip():
        raise CatalogServiceError(400, "发布失败：简介不能为空")
    ages = _parse_json_list(row.ages_json)
    scenes = _parse_json_list(row.scenes_json)
    if not ages:
        raise CatalogServiceError(400, "发布失败：请至少选择一个适用年龄段")
    if not scenes:
        raise CatalogServiceError(400, "发布失败：请至少选择一个阅读或使用场景")
    if row.type == CatalogItemType.blog.value:
        if not (row.body_html or "").strip():
            raise CatalogServiceError(400, "发布失败：博客文章正文不能为空")
    else:
        url = (row.external_url or "").strip()
        parsed = urlparse(url)
        if parsed.scheme not in ("http", "https") or not parsed.netloc:
            raise CatalogServiceError(400, "发布失败：站外资源必须填写有效的 http:// 或 https:// 目标链接")


def list_admin_catalog_items(
    session: Session,
    item_type: str = "all",
    status: str = "all",
    q: str = "",
    limit: int = 50,
    offset: int = 0,
) -> Dict[str, Any]:
    tf = (item_type or "all").strip().lower()
    sf = (status or "all").strip().lower()
    clean_q = (q or "").strip()
    terms = [t.lower() for t in re.split(r"\s+", clean_q) if t]

    all_rows = list(session.exec(select(CatalogItem)).all())
    status_counts = {"draft": 0, "published": 0, "archived": 0}
    for r in all_rows:
        if r.status in status_counts:
            status_counts[r.status] += 1

    filtered: List[CatalogItem] = []
    for r in all_rows:
        if tf == "media" and r.type not in ("video", "podcast"):
            continue
        elif tf == "resource" and r.type not in EXTERNAL_TYPES:
            continue
        elif tf in VALID_TYPES and r.type != tf:
            continue
        if sf != "all" and r.status != sf:
            continue
        matched, _, _ = _score_and_match_row(r, terms)
        if not matched:
            continue
        filtered.append(r)

    # 管理台默认按类型 + 排序位 + ID 稳定排列，方便管理员精确掌控展示次序
    type_rank = {"blog": 0, "video": 1, "podcast": 2, "community": 3, "app": 4, "book": 5}
    filtered.sort(key=lambda r: (type_rank.get(r.type, 9), r.sort_order, r.key, r.id or 0))

    total = len(filtered)
    capped_limit = max(1, min(limit, 100))
    safe_offset = max(0, offset)
    page_rows = filtered[safe_offset : safe_offset + capped_limit]
    return {
        "items": [serialize_admin_summary(r) for r in page_rows],
        "total": total,
        "limit": capped_limit,
        "offset": safe_offset,
        "statusCounts": status_counts,
    }


def get_admin_catalog_item(session: Session, item_id: int) -> Dict[str, Any]:
    row = session.get(CatalogItem, item_id)
    if not row:
        raise CatalogServiceError(404, f"未找到资源条目 ID={item_id}")
    return serialize_admin_detail(row)


def create_catalog_item(
    session: Session,
    payload: AdminCatalogCreateRequest,
    admin_username: str,
    ip_hint: Optional[str] = None,
) -> Dict[str, Any]:
    from .services import record_audit_log

    key = _validate_key(payload.key)
    exists = session.exec(select(CatalogItem).where(CatalogItem.key == key)).first()
    if exists:
        raise CatalogServiceError(409, f"内容标识 key '{key}' 已存在，请使用其他唯一标识。")

    title = sanitize_text_input(payload.title)
    if not title:
        raise CatalogServiceError(400, "标题不能为空")
    summary = sanitize_text_input(payload.summary or "")
    ext_url = normalize_http_url(payload.externalUrl, "外部链接")
    platform = sanitize_text_input(payload.platform or "")[:80] or None
    cover = normalize_cover_image(payload.coverImage)
    ages = _normalize_enum_list(payload.ages, VALID_AGES, "适用年龄段")
    scenes = _normalize_enum_list(payload.scenes, VALID_SCENES, "使用场景")
    blog_kind = sanitize_text_input(payload.blogKind or "")[:64] or None
    author = sanitize_text_input(payload.author or "")[:80] or None
    source_date = sanitize_text_input(payload.sourceDate or "")[:32] or None
    clean_body = sanitize_blog_html(payload.bodyHtml) if payload.bodyHtml is not None else None
    refs = _normalize_references(payload.references)
    sort_order = payload.sortOrder if payload.sortOrder is not None else 10

    now = utc_now()
    row = CatalogItem(
        key=key,
        type=payload.type.value,
        status=CatalogItemStatus.draft.value,
        title=title,
        summary=summary,
        external_url=ext_url,
        platform=platform,
        cover_image=cover,
        ages_json=json.dumps(ages, ensure_ascii=False),
        scenes_json=json.dumps(scenes, ensure_ascii=False),
        blog_kind=blog_kind,
        author=author,
        source_date=source_date,
        body_html=clean_body,
        references_json=json.dumps(refs, ensure_ascii=False),
        sort_order=sort_order,
        created_at=now,
        updated_at=now,
        published_at=None,
    )
    try:
        session.add(row)
        session.flush()
        record_audit_log(
            session,
            admin_username,
            "catalog_create",
            f"新建资源草稿 [{row.type}] key={row.key} (ID={row.id}, status=draft)",
            ip_hint,
            commit=False,
        )
        session.commit()
    except IntegrityError:
        session.rollback()
        raise CatalogServiceError(409, f"内容标识 key '{key}' 并发冲突，请更换唯一标识。")
    except Exception:
        session.rollback()
        raise
    session.refresh(row)
    return serialize_admin_detail(row)


def update_catalog_item(
    session: Session,
    item_id: int,
    payload: AdminCatalogUpdateRequest,
    admin_username: str,
    ip_hint: Optional[str] = None,
) -> Dict[str, Any]:
    from .services import record_audit_log

    row = session.get(CatalogItem, item_id)
    if not row:
        raise CatalogServiceError(404, f"未找到资源条目 ID={item_id}")

    fields = payload.model_fields_set
    if "type" in fields and payload.type is not None:
        row.type = payload.type.value
    if "title" in fields:
        if payload.title is None or not sanitize_text_input(payload.title):
            raise CatalogServiceError(400, "标题不能为空")
        row.title = sanitize_text_input(payload.title)
    if "summary" in fields:
        row.summary = sanitize_text_input(payload.summary or "")
    if "externalUrl" in fields:
        row.external_url = normalize_http_url(payload.externalUrl, "外部链接") if payload.externalUrl is not None else None
    if "platform" in fields:
        row.platform = (sanitize_text_input(payload.platform or "")[:80] or None) if payload.platform is not None else None
    if "coverImage" in fields:
        row.cover_image = normalize_cover_image(payload.coverImage) if payload.coverImage is not None else None
    if "ages" in fields and payload.ages is not None:
        row.ages_json = json.dumps(_normalize_enum_list(payload.ages, VALID_AGES, "适用年龄段"), ensure_ascii=False)
    if "scenes" in fields and payload.scenes is not None:
        row.scenes_json = json.dumps(_normalize_enum_list(payload.scenes, VALID_SCENES, "使用场景"), ensure_ascii=False)
    if "blogKind" in fields:
        row.blog_kind = (sanitize_text_input(payload.blogKind or "")[:64] or None) if payload.blogKind is not None else None
    if "author" in fields:
        row.author = (sanitize_text_input(payload.author or "")[:80] or None) if payload.author is not None else None
    if "sourceDate" in fields:
        row.source_date = (sanitize_text_input(payload.sourceDate or "")[:32] or None) if payload.sourceDate is not None else None
    if "bodyHtml" in fields:
        row.body_html = sanitize_blog_html(payload.bodyHtml) if payload.bodyHtml is not None else None
    if "references" in fields:
        refs = _normalize_references(payload.references) if payload.references is not None else []
        row.references_json = json.dumps(refs, ensure_ascii=False)
    if "sortOrder" in fields and payload.sortOrder is not None:
        row.sort_order = payload.sortOrder

    # 若当前为已发布状态，编辑保存也必须满足公开展示必填约束
    if row.status == CatalogItemStatus.published.value:
        _validate_publish_requirements(row)

    row.updated_at = utc_now()
    changed_list = sorted(fields)
    try:
        session.add(row)
        session.flush()
        record_audit_log(
            session,
            admin_username,
            "catalog_update",
            f"更新资源 [{row.type}] key={row.key} (ID={row.id}, status={row.status}, fields={','.join(changed_list) or 'none'})",
            ip_hint,
            commit=False,
        )
        session.commit()
    except Exception:
        session.rollback()
        raise
    session.refresh(row)
    return serialize_admin_detail(row)


def publish_catalog_item(
    session: Session,
    item_id: int,
    admin_username: str,
    ip_hint: Optional[str] = None,
) -> Dict[str, Any]:
    from .services import record_audit_log

    row = session.get(CatalogItem, item_id)
    if not row:
        raise CatalogServiceError(404, f"未找到资源条目 ID={item_id}")

    _validate_publish_requirements(row)
    old_status = row.status
    now = utc_now()
    row.status = CatalogItemStatus.published.value
    if row.published_at is None:
        row.published_at = now
    row.updated_at = now

    try:
        session.add(row)
        session.flush()
        record_audit_log(
            session,
            admin_username,
            "catalog_publish",
            f"发布资源 [{row.type}] key={row.key} (ID={row.id}, {old_status} -> published)",
            ip_hint,
            commit=False,
        )
        session.commit()
    except Exception:
        session.rollback()
        raise
    session.refresh(row)
    return serialize_admin_detail(row)


def unpublish_catalog_item(
    session: Session,
    item_id: int,
    admin_username: str,
    ip_hint: Optional[str] = None,
) -> Dict[str, Any]:
    from .services import record_audit_log

    row = session.get(CatalogItem, item_id)
    if not row:
        raise CatalogServiceError(404, f"未找到资源条目 ID={item_id}")

    old_status = row.status
    row.status = CatalogItemStatus.archived.value
    row.updated_at = utc_now()

    try:
        session.add(row)
        session.flush()
        record_audit_log(
            session,
            admin_username,
            "catalog_unpublish",
            f"下架资源 [{row.type}] key={row.key} (ID={row.id}, {old_status} -> archived)",
            ip_hint,
            commit=False,
        )
        session.commit()
    except Exception:
        session.rollback()
        raise
    session.refresh(row)
    return serialize_admin_detail(row)

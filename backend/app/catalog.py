"""
D.I.O Lab v1.2 内容知识库解析与全文检索引擎（Content Catalog & Full-Text Search）
自动从同步的前端静态知识资产中解析并建立内存索引（带 mtime 自动失效缓存）：
1. 39 篇中文 ADHD 完整科普文章（resources/blog-index.js + resources/blog-posts.js 全文、章节大纲、字数、阅读时长与 NIMH/CDC 权威参考文献）
2. 25 项精选外部资源（resources.html 视频 / 播客 / 同伴社区 / 效率应用 / 延伸阅读）
3. 9 轨布朗噪音与视觉计时器内置 5 轨环境音清单
4. 全站水彩卡片插画（assets/card-art/items/*.webp）与文章配图资产清点
"""
import html as html_lib
import json
import re
from html.parser import HTMLParser
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

FRONTEND_V12_DIR = (
    Path(__file__).resolve().parent.parent.parent
    / "frontend"
    / "workbench"
    / "dio-home-demo-v1.2"
)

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

ALL_AGES = ["young", "youth", "adult", "senior"]


class _ArticleHTMLParser(HTMLParser):
    """提取文章纯文本正文与二级/三级章节标题，用于全文检索与字数统计"""

    def __init__(self) -> None:
        super().__init__()
        self.text_parts: List[str] = []
        self.headings: List[str] = []
        self._in_heading = False
        self._cur_heading: List[str] = []
        self.image_count = 0

    def handle_starttag(self, tag: str, attrs: List[Tuple[str, Optional[str]]]) -> None:
        t = tag.lower()
        if t in ("h2", "h3"):
            self._in_heading = True
            self._cur_heading = []
        elif t == "img":
            self.image_count += 1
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


class _ResourceCardParser(HTMLParser):
    """从 resources.html 精准解析全部精选外部资源卡片"""

    def __init__(self) -> None:
        super().__init__()
        self.cards: List[Dict[str, Any]] = []
        self._cur: Optional[Dict[str, Any]] = None
        self._depth = 0
        self._capture: Optional[str] = None
        self._buf: List[str] = []

    def handle_starttag(self, tag: str, attrs: List[Tuple[str, Optional[str]]]) -> None:
        attr_map = dict(attrs)
        cls = attr_map.get("class") or ""
        if tag == "a" and "resource-card" in cls.split():
            ages_raw = (attr_map.get("data-ages") or "").strip()
            self._cur = {
                "id": attr_map.get("data-id") or "",
                "type": attr_map.get("data-type") or "other",
                "ages": [a for a in ages_raw.split() if a] or list(ALL_AGES),
                "href": attr_map.get("href") or "",
                "title": "",
                "description": "",
                "art": "",
                "tags": [],
            }
            self._depth = 1
            return

        if self._cur is not None:
            self._depth += 1
            if "dio-card-art" in cls.split() and attr_map.get("data-art"):
                self._cur["art"] = attr_map["data-art"]
            elif "rcard-t" in cls.split():
                self._capture = "title"
                self._buf = []
            elif "rcard-d" in cls.split():
                self._capture = "description"
                self._buf = []
            elif tag == "span" and self._capture is None and "resource-card-tags" in cls:
                pass

    def handle_endtag(self, tag: str) -> None:
        if self._cur is None:
            return
        if self._capture in ("title", "description") and tag in ("h3", "p", "h4"):
            self._cur[self._capture] = re.sub(r"\s+", " ", "".join(self._buf)).strip()
            self._capture = None
            self._buf = []
        self._depth -= 1
        if self._depth <= 0:
            if self._cur.get("id") and self._cur.get("title"):
                self.cards.append(self._cur)
            self._cur = None

    def handle_data(self, data: str) -> None:
        if self._cur is not None and self._capture:
            self._buf.append(data)


def _infer_scenes(item_type: str, kind: str, combined_text: str) -> List[str]:
    """与前端 resources.js / blog-index.js 保持一致的场景归类逻辑"""
    text = combined_text.lower()
    scenes: List[str] = []
    if item_type in ("community", "app"):
        scenes.append("support")
    if (
        "评估" in kind
        or "筛查" in kind
        or "标准" in kind
        or "诊断" in kind
        or re.search(r"评估|量表|测试|诊断|dsm", text)
    ):
        scenes.append("eval")
    if (
        "概念" in kind
        or "成因" in kind
        or re.search(r"什么是|体征|神经科学|add|基础", text)
    ):
        scenes.append("intro")
    if (
        item_type in ("book", "app")
        or "支持" in kind
        or "自我观察" in kind
        or re.search(r"策略|专注|管理|工作|习惯|自我护理|掌控|日常", text)
    ):
        scenes.append("daily")
    if not scenes:
        scenes.append("intro")
    return scenes


def _parse_blog_index(js_text: str) -> List[Dict[str, Any]]:
    """从 resources/blog-index.js 提取 39 篇文章元数据列表"""
    items: List[Dict[str, Any]] = []
    entry_re = re.compile(
        r"\{\s*title:\s*'([^']+)'\s*,\s*date:\s*'([^']+)'\s*,\s*author:\s*'([^']+)'\s*,"
        r"\s*slug:\s*'([^']+)'\s*,\s*kind:\s*'([^']+)'\s*,\s*ages:\s*(allAges|\[[^\]]+\])\s*,"
        r"\s*summary:\s*'([^']+)'\s*\}"
    )
    for m in entry_re.finditer(js_text):
        title, date_s, author, slug, kind, ages_expr, summary = m.groups()
        if ages_expr == "allAges":
            ages = list(ALL_AGES)
        else:
            ages = re.findall(r"'([^']+)'", ages_expr)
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
    """从 resources/blog-posts.js 提取参考文献字典与 39 篇完整正文 JSON"""
    refs: Dict[str, Dict[str, str]] = {}
    for m in re.finditer(r"(\w+):\s*\['([^']+)'\s*,\s*'([^']+)'\]", js_text):
        refs[m.group(1)] = {"title": m.group(2), "url": m.group(3)}

    posts: Dict[str, Dict[str, Any]] = {}
    marker = "var posts = "
    start = js_text.find(marker)
    if start != -1:
        json_start = js_text.find("{", start)
        # 定位 posts 对象结束后的分号行（紧接着 var exported = {}）
        end_marker = js_text.find(";\n  var exported", json_start)
        if end_marker == -1:
            end_marker = js_text.find("var exported", json_start)
        if json_start != -1 and end_marker != -1:
            blob = js_text[json_start:end_marker].strip().rstrip(";")
            try:
                posts = json.loads(blob)
            except json.JSONDecodeError:
                posts = {}
    return refs, posts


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


_CACHE_KEY: Optional[Tuple[float, float, float]] = None
_CACHE_DATA: Optional[Dict[str, Any]] = None


def _compute_mtime_key() -> Tuple[float, float, float]:
    files = [
        FRONTEND_V12_DIR / "resources" / "blog-index.js",
        FRONTEND_V12_DIR / "resources" / "blog-posts.js",
        FRONTEND_V12_DIR / "resources.html",
    ]
    return tuple(f.stat().st_mtime if f.exists() else 0.0 for f in files)


def get_catalog_index(force_reload: bool = False) -> Dict[str, Any]:
    """加载并缓存全站知识库索引（文件变更时自动失效重载）"""
    global _CACHE_KEY, _CACHE_DATA
    mtime_key = _compute_mtime_key()
    if not force_reload and _CACHE_DATA is not None and _CACHE_KEY == mtime_key:
        return _CACHE_DATA

    articles: List[Dict[str, Any]] = []
    articles_by_slug: Dict[str, Dict[str, Any]] = {}
    bi_path = FRONTEND_V12_DIR / "resources" / "blog-index.js"
    bp_path = FRONTEND_V12_DIR / "resources" / "blog-posts.js"

    if bi_path.exists():
        meta_list = _parse_blog_index(bi_path.read_text("utf-8", errors="ignore"))
        refs_map, posts_map = (
            _parse_blog_posts(bp_path.read_text("utf-8", errors="ignore"))
            if bp_path.exists()
            else ({}, {})
        )
        for item in meta_list:
            slug = item["slug"]
            post_data = posts_map.get(slug, {})
            raw_html = post_data.get("html") or ""
            parser = _ArticleHTMLParser()
            parser.feed(raw_html)
            plain_text = re.sub(r"\s+", " ", html_lib.unescape("".join(parser.text_parts))).strip()
            char_count = len(re.sub(r"\s+", "", plain_text))
            reading_mins = max(1, round(char_count / 420)) if char_count else 1
            cover_key = BLOG_COVER_BY_KIND.get(item["kind"], "eval")
            ref_list = [refs_map[k] for k in (post_data.get("refs") or []) if k in refs_map]
            scenes = _infer_scenes("blog", item["kind"], f"{item['title']} {item['summary']}")
            enriched = {
                **item,
                "type": "blog",
                "scenes": scenes,
                "charCount": char_count,
                "readingMinutes": reading_mins,
                "headings": parser.headings,
                "inlineImages": parser.image_count,
                "coverImage": f"/workbench/dio-home-demo-v1.2/assets/card-art/items/blog-{cover_key}.webp",
                "url": f"/workbench/dio-home-demo-v1.2/blog-article.html?post={slug}",
                "references": ref_list,
                "plainText": plain_text,
                "html": raw_html,
            }
            articles.append(enriched)
            articles_by_slug[slug] = enriched

    resources: List[Dict[str, Any]] = []
    res_path = FRONTEND_V12_DIR / "resources.html"
    if res_path.exists():
        rp = _ResourceCardParser()
        rp.feed(res_path.read_text("utf-8", errors="ignore"))
        for card in rp.cards:
            scenes = _infer_scenes(card["type"], "", f"{card['title']} {card['description']}")
            art_slug = card.get("art") or card["id"]
            resources.append(
                {
                    "id": card["id"],
                    "title": card["title"],
                    "description": card["description"],
                    "type": card["type"],
                    "ages": card["ages"],
                    "scenes": scenes,
                    "href": card["href"],
                    "coverImage": f"/workbench/dio-home-demo-v1.2/assets/card-art/items/{art_slug}.webp",
                }
            )

    bn_path = FRONTEND_V12_DIR / "toolkit" / "brown-noise.js"
    vt_path = FRONTEND_V12_DIR / "toolkit" / "visual-timer.js"
    soundscapes = _parse_soundscapes(
        bn_path.read_text("utf-8", errors="ignore") if bn_path.exists() else "",
        vt_path.read_text("utf-8", errors="ignore") if vt_path.exists() else "",
    )

    card_art_dir = FRONTEND_V12_DIR / "assets" / "card-art" / "items"
    watercolor_count = len(list(card_art_dir.glob("*.webp"))) if card_art_dir.is_dir() else 0
    blog_img_dir = FRONTEND_V12_DIR / "assets" / "blog"
    blog_img_count = sum(1 for p in blog_img_dir.rglob("*") if p.is_file()) if blog_img_dir.is_dir() else 0

    _CACHE_KEY = mtime_key
    _CACHE_DATA = {
        "articles": articles,
        "articlesBySlug": articles_by_slug,
        "resources": resources,
        "soundscapes": soundscapes,
        "assets": {
            "watercolorCards": watercolor_count,
            "blogIllustrations": blog_img_count,
            "blogPostsBytes": bp_path.stat().st_size if bp_path.exists() else 0,
        },
    }
    return _CACHE_DATA


def get_catalog_summary() -> Dict[str, Any]:
    idx = get_catalog_index()
    articles = idx["articles"]
    resources = idx["resources"]
    soundscapes = idx["soundscapes"]

    total_chars = sum(a["charCount"] for a in articles)
    avg_mins = round(sum(a["readingMinutes"] for a in articles) / len(articles), 1) if articles else 0.0

    by_kind: Dict[str, int] = {}
    by_scene: Dict[str, int] = {"intro": 0, "eval": 0, "daily": 0, "support": 0}
    for a in articles:
        by_kind[a["kind"]] = by_kind.get(a["kind"], 0) + 1
        for sc in a["scenes"]:
            if sc in by_scene:
                by_scene[sc] += 1

    res_by_type: Dict[str, int] = {}
    for r in resources:
        res_by_type[r["type"]] = res_by_type.get(r["type"], 0) + 1
        for sc in r["scenes"]:
            if sc in by_scene:
                by_scene[sc] += 1

    return {
        "appVersion": "v1.2",
        "counts": {
            "articles": len(articles),
            "totalArticleChars": total_chars,
            "avgReadingMinutes": avg_mins,
            "resources": len(resources),
            "soundscapes": len(soundscapes),
            "visualTimerEmbeddedTracks": sum(1 for s in soundscapes if s["embeddedInVisualTimer"]),
            "watercolorCards": idx["assets"]["watercolorCards"],
            "blogIllustrations": idx["assets"]["blogIllustrations"],
        },
        "articlesByKind": by_kind,
        "resourcesByType": res_by_type,
        "itemsByScene": by_scene,
        "soundscapes": soundscapes,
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


def search_catalog(
    q: str = "",
    age: str = "all",
    scene: str = "all",
    item_type: str = "all",
    limit: int = 20,
) -> Dict[str, Any]:
    """服务端全文检索引擎：同时检索 39 篇科普长文（含全文正文）与 25 项精选资源"""
    idx = get_catalog_index()
    clean_q = (q or "").strip()
    terms = [t.lower() for t in re.split(r"\s+", clean_q) if t]
    age_f = (age or "all").strip().lower()
    scene_f = (scene or "all").strip().lower()
    type_f = (item_type or "all").strip().lower()

    results: List[Dict[str, Any]] = []

    if type_f in ("all", "blog"):
        for a in idx["articles"]:
            if age_f != "all" and age_f not in a["ages"]:
                continue
            if scene_f != "all" and scene_f not in a["scenes"]:
                continue

            score = 0
            if not terms:
                score = 1
            else:
                t_low = a["title"].lower()
                s_low = a["summary"].lower()
                h_low = " ".join(a["headings"]).lower()
                b_low = a["plainText"].lower()
                k_low = a["kind"].lower()
                matched_all = True
                for term in terms:
                    term_hits = 0
                    if term in t_low:
                        term_hits += 12
                    if term in k_low:
                        term_hits += 6
                    if term in s_low:
                        term_hits += 6
                    if term in h_low:
                        term_hits += 5
                    body_cnt = b_low.count(term)
                    if body_cnt > 0:
                        term_hits += min(10, body_cnt * 2)
                    if term_hits == 0:
                        matched_all = False
                        break
                    score += term_hits
                if not matched_all:
                    continue

            snippet = _extract_snippet(a["plainText"] or a["summary"], terms) if terms else a["summary"]
            results.append(
                {
                    "itemType": "blog",
                    "slug": a["slug"],
                    "title": a["title"],
                    "kind": a["kind"],
                    "author": a["author"],
                    "date": a["date"],
                    "ages": a["ages"],
                    "scenes": a["scenes"],
                    "readingMinutes": a["readingMinutes"],
                    "charCount": a["charCount"],
                    "snippet": snippet,
                    "coverImage": a["coverImage"],
                    "url": a["url"],
                    "score": score,
                }
            )

    if type_f in ("all", "resource", "video", "podcast", "community", "app", "book"):
        for r in idx["resources"]:
            if type_f not in ("all", "resource") and r["type"] != type_f:
                continue
            if age_f != "all" and age_f not in r["ages"]:
                continue
            if scene_f != "all" and scene_f not in r["scenes"]:
                continue

            score = 0
            if not terms:
                score = 1
            else:
                t_low = r["title"].lower()
                d_low = r["description"].lower()
                matched_all = True
                for term in terms:
                    term_hits = 0
                    if term in t_low:
                        term_hits += 12
                    if term in d_low:
                        term_hits += 6
                    if term_hits == 0:
                        matched_all = False
                        break
                    score += term_hits
                if not matched_all:
                    continue

            results.append(
                {
                    "itemType": "resource",
                    "id": r["id"],
                    "resourceType": r["type"],
                    "title": r["title"],
                    "ages": r["ages"],
                    "scenes": r["scenes"],
                    "snippet": r["description"],
                    "coverImage": r["coverImage"],
                    "url": r["href"],
                    "score": score,
                }
            )

    results.sort(key=lambda x: (-x["score"], x.get("date", ""), x["title"]))
    capped = max(1, min(limit, 100))
    return {
        "query": clean_q,
        "filters": {"age": age_f, "scene": scene_f, "type": type_f},
        "total": len(results),
        "items": results[:capped],
    }


def get_article_detail(slug: str) -> Optional[Dict[str, Any]]:
    idx = get_catalog_index()
    art = idx["articlesBySlug"].get(slug)
    if not art:
        return None
    related = [
        {
            "slug": other["slug"],
            "title": other["title"],
            "kind": other["kind"],
            "readingMinutes": other["readingMinutes"],
            "url": other["url"],
        }
        for other in idx["articles"]
        if other["slug"] != slug
        and (other["kind"] == art["kind"] or bool(set(other["ages"]) & set(art["ages"])))
    ][:4]
    return {
        "slug": art["slug"],
        "title": art["title"],
        "date": art["date"],
        "author": art["author"],
        "kind": art["kind"],
        "ages": art["ages"],
        "scenes": art["scenes"],
        "summary": art["summary"],
        "charCount": art["charCount"],
        "readingMinutes": art["readingMinutes"],
        "headings": art["headings"],
        "inlineImages": art["inlineImages"],
        "coverImage": art["coverImage"],
        "url": art["url"],
        "references": art["references"],
        "plainText": art["plainText"],
        "html": art["html"],
        "relatedArticles": related,
    }

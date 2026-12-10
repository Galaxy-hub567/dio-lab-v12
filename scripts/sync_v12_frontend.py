"""
拉取并同步 https://ssevn.online/workbench/dio-home-demo-v1.2/ 的全部最新静态前端资源到本地 frontend/ 目录：
- 支持 --force 强制刷新已存在文件（跟进上游最新 HTML/CSS/JS 与水彩插画更新）
- 默认严格保护本地增强版旗舰后台文件（collect.html / collect.css / collect.js），避免被上游旧版覆盖
- 自动识别带 ?v=... 版本查询参数的脚本、样式、WebP/PNG/SVG 图片、字体与音频资源
"""
import argparse
import hashlib
import re
import time
import urllib.parse
from collections import deque
from pathlib import Path
import httpx

BASE_ORIGIN = "https://ssevn.online"
V12_PREFIX = "/workbench/dio-home-demo-v1.2/"
ROOT_DIR = Path(__file__).resolve().parent.parent / "frontend"

# 本地已升级为动态 API 驱动与旗舰科研工作台的定制文件，同步上游时默认严格保护不被覆盖
PROTECTED_LOCAL_PATHS = {
    f"{V12_PREFIX}collect.html",
    f"{V12_PREFIX}collect.css",
    f"{V12_PREFIX}collect.js",
    f"{V12_PREFIX}resources.html",
    f"{V12_PREFIX}resources.js",
    f"{V12_PREFIX}blog.html",
    f"{V12_PREFIX}blog-article.html",
    f"{V12_PREFIX}resources/blog-dynamic.js",
}

SEED_PATHS = [
    f"{V12_PREFIX}index.html",
    f"{V12_PREFIX}young.html",
    f"{V12_PREFIX}youth.html",
    f"{V12_PREFIX}adult.html",
    f"{V12_PREFIX}senior.html",
    f"{V12_PREFIX}quiz.html",
    f"{V12_PREFIX}blog.html",
    f"{V12_PREFIX}blog-article.html",
    f"{V12_PREFIX}resources.html",
    f"{V12_PREFIX}toolkit.html",
    f"{V12_PREFIX}toolkit/visual-timer.html",
    f"{V12_PREFIX}toolkit/brown-noise.html",
    f"{V12_PREFIX}about.html",
    f"{V12_PREFIX}contact.html",
    f"{V12_PREFIX}privacy.html",
    f"{V12_PREFIX}terms.html",
    f"{V12_PREFIX}game/focus.html",
    f"{V12_PREFIX}game/focus-source/vendor.js",
    f"{V12_PREFIX}game/focus-source/vendor.css",
    f"{V12_PREFIX}assets/dio-wordmark-dim.png",
    f"{V12_PREFIX}assets/card-art/items/blog-intro.webp",
    f"{V12_PREFIX}assets/card-art/items/blog-daily.webp",
    f"{V12_PREFIX}assets/card-art/items/blog-family.webp",
    f"{V12_PREFIX}assets/card-art/items/blog-teen.webp",
    f"{V12_PREFIX}assets/card-art/items/blog-clarity.webp",
    f"{V12_PREFIX}assets/card-art/items/blog-eval.webp",
]

ASSET_EXTS = {
    ".html", ".css", ".js", ".mjs", ".json",
    ".svg", ".png", ".jpg", ".jpeg", ".webp", ".gif", ".ico",
    ".woff", ".woff2", ".mp3", ".wav", ".ogg",
}

ATTR_RE = re.compile(r'''(?:href|src|srcset)=["']([^"']+)["']''', re.IGNORECASE)
CSS_URL_RE = re.compile(r'''url\(["']?([^"')]+)["']?\)''', re.IGNORECASE)
IMPORT_RE = re.compile(r'''import\s+(?:[^'"]+from\s+)?["']([^"']+)["']''')
QUOTED_ASSET_RE = re.compile(
    r'''["']([^"'\s]+\.(?:html|css|js|mjs|svg|png|jpg|jpeg|webp|ico|json|mp3|wav|ogg|woff2?)(?:\?[^"'\s]*)?)["']'''
)
EMBEDDED_ASSETS_RE = re.compile(
    r'''assets/[a-zA-Z0-9_./-]+\.(?:webp|png|jpg|jpeg|svg|gif|ico|mp3|wav|ogg|woff2?)''',
    re.IGNORECASE,
)


def clean_rel_url(current_url: str, ref: str) -> list[str]:
    results = []
    parts = [p.strip().split()[0] for p in ref.split(",") if p.strip()]
    for part in parts:
        if part.startswith(("data:", "mailto:", "tel:", "javascript:", "#", "http://", "https://")):
            if not part.startswith("https://ssevn.online/"):
                continue
        full = urllib.parse.urljoin(current_url, part)
        parsed = urllib.parse.urlparse(full)
        if parsed.scheme in ("http", "https") and parsed.netloc == "ssevn.online":
            path = parsed.path
            if path.endswith("/"):
                path += "index.html"
            ext = Path(path).suffix.lower()
            if (path.startswith(V12_PREFIX) or path.startswith("/dio/")) and (ext in ASSET_EXTS):
                results.append(path)
    return results


def fetch_with_retry(client: httpx.Client, full_url: str) -> tuple[bytes, str] | None:
    for attempt in range(4):
        try:
            r = client.get(full_url)
            if r.status_code == 404:
                return None
            r.raise_for_status()
            return r.content, r.headers.get("content-type", "")
        except Exception as e:
            if attempt == 3:
                print(f"[FAIL] {full_url} -> {e}")
                return None
            time.sleep(0.5 * (attempt + 1))
    return None


def main():
    parser = argparse.ArgumentParser(description="Sync upstream D.I.O v1.2 frontend assets safely.")
    parser.add_argument("--force", action="store_true", help="Re-fetch and update existing non-protected files.")
    args = parser.parse_args()

    queue = deque(SEED_PATHS)
    seen = set()
    added = 0
    updated = 0
    unchanged = 0
    protected = 0
    not_found = 0

    with httpx.Client(
        follow_redirects=True,
        timeout=20.0,
        headers={"User-Agent": "Mozilla/5.0 DIO-LocalSync/1.2.2"},
    ) as client:
        while queue:
            url_path = queue.popleft()
            if url_path in seen:
                continue
            seen.add(url_path)

            if url_path in PROTECTED_LOCAL_PATHS:
                protected += 1
                continue

            full_url = BASE_ORIGIN + url_path
            local_file = ROOT_DIR / url_path.lstrip("/")
            local_file.parent.mkdir(parents=True, exist_ok=True)

            existed = local_file.exists() and local_file.stat().st_size > 0
            if existed and not args.force:
                raw = local_file.read_bytes()
                ctype = ""
                unchanged += 1
            else:
                res = fetch_with_retry(client, full_url)
                if res is None:
                    not_found += 1
                    continue
                raw, ctype = res
                if existed:
                    old_raw = local_file.read_bytes()
                    if hashlib.sha256(old_raw).hexdigest() == hashlib.sha256(raw).hexdigest():
                        unchanged += 1
                    else:
                        local_file.write_bytes(raw)
                        updated += 1
                else:
                    local_file.write_bytes(raw)
                    added += 1

            ext = Path(url_path).suffix.lower()
            if ext in (".html", ".css", ".js", ".mjs") or "text" in ctype or "javascript" in ctype:
                text = raw.decode("utf-8", errors="ignore")
                candidates = []
                candidates.extend(ATTR_RE.findall(text))
                candidates.extend(CSS_URL_RE.findall(text))
                candidates.extend(IMPORT_RE.findall(text))
                candidates.extend(QUOTED_ASSET_RE.findall(text))
                for emb in EMBEDDED_ASSETS_RE.findall(text):
                    candidates.append(f"{V12_PREFIX}{emb}")
                for cand in candidates:
                    for next_path in clean_rel_url(full_url, cand):
                        if next_path not in seen:
                            queue.append(next_path)

    print(
        f"Sync complete: added={added}, updated={updated}, unchanged={unchanged}, "
        f"protected={protected}, missing/404={not_found} -> {ROOT_DIR}"
    )


if __name__ == "__main__":
    main()

"""
D.I.O Lab v1.2 企业级纵深安全防护中间件（Application WAF · 限流 · 防爬虫 · 防爆破 · 安全响应头）

核心防御层：
1. 恶意漏洞扫描器 & 路径探测拦截（/.env, /.git, /wp-login.php, ../ 路径穿越等 -> 403 + 临时封禁）
2. 恶意爬虫 / 自动化工具特征拦截（sqlmap, nikto, nuclei, scrapy, python-requests, curl 等，
   同时放行正常浏览器、带合法 Bearer 令牌的开发者请求、Render 健康探针与本地测试客户端）
3. 请求体大小上限保护（默认 64KB -> 413 Payload Too Large，防 JSON 炸弹打爆内存）
4. 分级滑动窗口限流（登录 / 提交 / 导出 / 常规接口 / 静态页面独立配额，内置 LRU 桶上限防 OOM）
5. 跨站滥用校验（针对客户端写入接口核验 Origin / Referer 来源）
6. 管理员登录防爆破指数锁定（5 次连续失败锁定 15 分钟）
7. 全站 OWASP 标准安全响应头（CSP / HSTS / X-Frame-Options / nosniff / Permissions-Policy / X-Robots-Tag）
"""
import ipaddress
import os
import re
import time
from collections import OrderedDict, deque
from typing import Any, Deque, Dict, Optional, Tuple
from urllib.parse import urlparse

from fastapi import Request
from fastapi.responses import JSONResponse
from starlette.middleware.base import BaseHTTPMiddleware

# 常见黑客漏洞扫描与敏感路径探测黑名单
SUSPICIOUS_PATH_RE = re.compile(
    r"(?i)(?:^|/)(?:\.env|\.git|\.svn|\.hg|\.htaccess|\.DS_Store|wp-login\.php|wp-admin|wp-content|"
    r"xmlrpc\.php|phpmyadmin|pma|adminer|phpinfo\.php|actuator|cgi-bin|server-status|config\.php|"
    r"backup\.sql|dump\.sql|id_rsa|etc/passwd|proc/self)|\.\./|\.\.\\|%2e%2e|%00"
)

# 已知漏洞扫描器、自动化攻击工具与恶意爬虫 User-Agent 特征
BLOCKED_SCANNER_UA_RE = re.compile(
    r"(?i)(?:sqlmap|nikto|acunetix|netsparker|nuclei|masscan|zgrab|nmap|dirbuster|gobuster|ffuf|"
    r"wpscan|nessus|openvas|havij|burpsuite|hydra|medusa|metasploit|w3af|jaeles|feroxbuster|"
    r"scrapy|httrack|webcopier|offline explorer|sitegrabber|teleport|harvest|extract|"
    r"gptbot|ccbot|bytespider|claudebot|anthropic-ai|omgilibot|facebookexternalhit|"
    r"ahrefsbot|semrushbot|mj12bot|dotbot|petalbot|barkrowler|dataforseobot|censysinspect|shodan)"
)

# 裸脚本 HTTP 库特征（无浏览器指纹且无管理员认证令牌时拦截，防脚本批量灌库/抓站）
RAW_SCRIPT_UA_RE = re.compile(
    r"(?i)^(?:python-requests|python-urllib|urllib|aiohttp|httpx|go-http-client|java/|curl/|wget/|libwww-perl|scrapy|httpclient|okhttp|node-fetch|undici)"
)

MAX_BODY_BYTES = int(os.getenv("DIO_MAX_BODY_BYTES", str(64 * 1024)))  # 64 KB（公开接口默认上限）
MAX_ADMIN_CATALOG_BODY_BYTES = int(os.getenv("DIO_MAX_ADMIN_CATALOG_BODY_BYTES", str(256 * 1024)))  # 256 KB（仅限受鉴权管理员正文写入）
MAX_TRACKED_IPS = 4096

ROBOTS_TXT_CONTENT = """# D.I.O Lab v1.2 — 安全与反爬虫策略
User-agent: GPTBot
Disallow: /

User-agent: CCBot
Disallow: /

User-agent: Bytespider
Disallow: /

User-agent: ClaudeBot
Disallow: /

User-agent: Scrapy
Disallow: /

User-agent: AhrefsBot
Disallow: /

User-agent: SemrushBot
Disallow: /

User-agent: MJ12bot
Disallow: /

User-agent: *
Disallow: /api/
Disallow: /collect
Disallow: /docs
Disallow: /reference
Disallow: /openapi.json
Disallow: /workbench/dio-home-demo-v1.2/collect.html
Disallow: /workbench/dio-home-demo-v1.1/collect.html
Allow: /workbench/dio-home-demo-v1.2/index.html
"""


_TRUSTED_PROXY_NETS = (
    ipaddress.ip_network("127.0.0.0/8"),
    ipaddress.ip_network("10.0.0.0/8"),
    ipaddress.ip_network("172.16.0.0/12"),
    ipaddress.ip_network("192.168.0.0/16"),
    ipaddress.ip_network("100.64.0.0/10"),  # CGNAT / Render internal proxy mesh
    ipaddress.ip_network("::1/128"),
    ipaddress.ip_network("fc00::/7"),
)


def _is_trusted_proxy_peer(peer: str) -> bool:
    """Only trust X-Forwarded-For / X-Real-IP when direct peer is a reverse proxy or Starlette TestClient."""
    if not peer:
        return False
    if peer == "testclient":
        return True
    try:
        addr = ipaddress.ip_address(peer)
        return any(addr in net for net in _TRUSTED_PROXY_NETS)
    except ValueError:
        return False


def extract_client_ip(request: Request) -> str:
    """安全提取真实客户端 IP：仅在直连对端为可信反代时解析 X-Forwarded-For，并按可信跳数从右向左提取防伪造。"""
    peer = (request.client.host if request.client else "").strip()
    if _is_trusted_proxy_peer(peer):
        xff = request.headers.get("x-forwarded-for", "")
        if xff:
            parts = [p.strip() for p in xff.split(",") if p.strip()]
            if parts:
                try:
                    hops = max(1, int(os.getenv("DIO_TRUST_PROXY_HOPS", "1")))
                except ValueError:
                    hops = 1
                idx = max(0, len(parts) - hops)
                return parts[idx][:64]
        xri = request.headers.get("x-real-ip", "").strip()
        if xri:
            return xri[:64]
    return (peer or "unknown")[:64]


class SecurityTracker:
    """
    进程内轻量级安全状态机：
    - 滑动窗口限流桶（带 LRU 容量封顶，防止恶意海量 IP 耗尽内存）
    - 登录爆破失败计数与 15 分钟自动锁定
    - 漏洞扫描 IP 短时惩罚封禁（10 分钟）
    - 实时安全态势统计（供 /collect 治理面板展示）
    """

    def __init__(self) -> None:
        self._rate_buckets: OrderedDict[str, Deque[float]] = OrderedDict()
        self._login_failures: OrderedDict[str, Tuple[int, float]] = OrderedDict()
        self._ip_bans: OrderedDict[str, float] = OrderedDict()
        self.stats: Dict[str, int] = {
            "blockedScanners": 0,
            "blockedBots": 0,
            "rateLimited": 0,
            "loginLockouts": 0,
            "oversizedPayloads": 0,
            "csrfOriginBlocked": 0,
        }

    def reset(self) -> None:
        """供自动化测试隔离状态使用"""
        self._rate_buckets.clear()
        self._login_failures.clear()
        self._ip_bans.clear()
        for k in self.stats:
            self.stats[k] = 0

    def _evict_if_needed(self, store: OrderedDict) -> None:
        while len(store) > MAX_TRACKED_IPS:
            store.popitem(last=False)

    def is_ip_banned(self, ip: str) -> int:
        now = time.monotonic()
        until = self._ip_bans.get(ip)
        if until is None:
            return 0
        if now >= until:
            self._ip_bans.pop(ip, None)
            return 0
        return max(1, int(until - now))

    def ban_ip(self, ip: str, duration_sec: int = 600) -> None:
        self._ip_bans[ip] = time.monotonic() + duration_sec
        self._ip_bans.move_to_end(ip)
        self._evict_if_needed(self._ip_bans)

    def check_rate_limit(self, bucket_key: str, limit: int, window_sec: int) -> Tuple[bool, int, int]:
        """
        返回 (allowed, remaining, retry_after_sec)
        """
        now = time.monotonic()
        dq = self._rate_buckets.get(bucket_key)
        if dq is None:
            dq = deque()
            self._rate_buckets[bucket_key] = dq
            self._evict_if_needed(self._rate_buckets)
        else:
            self._rate_buckets.move_to_end(bucket_key)

        cutoff = now - window_sec
        while dq and dq[0] <= cutoff:
            dq.popleft()

        if len(dq) >= limit:
            retry_after = max(1, int(dq[0] + window_sec - now))
            self.stats["rateLimited"] += 1
            return False, 0, retry_after

        dq.append(now)
        remaining = max(0, limit - len(dq))
        return True, remaining, 0

    def check_login_lockout(self, ip: str, username: str) -> int:
        """检查 IP 或账号是否处于爆破锁定状态，返回剩余锁定秒数（0 表示未锁定）"""
        now = time.monotonic()
        max_wait = 0
        for key in (f"ip:{ip}", f"user:{username.lower()}"):
            entry = self._login_failures.get(key)
            if not entry:
                continue
            count, until = entry
            if until > now:
                max_wait = max(max_wait, int(until - now))
            elif until > 0 and until <= now:
                self._login_failures.pop(key, None)
        return max_wait

    def record_login_failure(self, ip: str, username: str, max_attempts: int = 5, lock_sec: int = 900) -> Tuple[int, bool]:
        """记录登录失败次数；达到 5 次触发 15 分钟锁定"""
        now = time.monotonic()
        locked_now = False
        highest_count = 0
        for key in (f"ip:{ip}", f"user:{username.lower()}"):
            count, until = self._login_failures.get(key, (0, 0.0))
            if until > 0 and now >= until:
                count = 0
                until = 0.0
            count += 1
            if count >= max_attempts:
                until = now + lock_sec
                locked_now = True
            self._login_failures[key] = (count, until)
            self._login_failures.move_to_end(key)
            self._evict_if_needed(self._login_failures)
            highest_count = max(highest_count, count)
        if locked_now:
            self.stats["loginLockouts"] += 1
        return highest_count, locked_now

    def clear_login_failures(self, ip: str, username: str) -> None:
        self._login_failures.pop(f"ip:{ip}", None)
        self._login_failures.pop(f"user:{username.lower()}", None)

    def snapshot(self) -> Dict[str, Any]:
        now = time.monotonic()
        active_bans = sum(1 for u in self._ip_bans.values() if u > now)
        active_locks = sum(1 for _, u in self._login_failures.values() if u > now)
        return {
            "wafActive": True,
            "maxBodyBytes": MAX_BODY_BYTES,
            "activeBannedIps": active_bans,
            "activeLoginLocks": active_locks,
            "counters": dict(self.stats),
            "layers": [
                {"name": "应用层 WAF & 扫描器拦截", "status": "active", "detail": "拦截 /.env, /.git, 路径穿越与 sqlmap/nikto/Scrapy/AI 爬虫"},
                {"name": "多级滑动窗口限流", "status": "active", "detail": "登录 10次/5分 · 提交 30次/分 · 遥测 60次/分 · 导出 12次/分 · LRU 防内存耗尽"},
                {"name": "登录爆破保护与常量时间鉴权", "status": "active", "detail": "连续失败 5 次自动锁定 15 分钟，防止账号枚举与字典爆破"},
                {"name": "OWASP 安全响应头与音频 CSP 精准放行", "status": "active", "detail": "CSP(精准放行布朗噪音音频域) + HSTS + X-Frame-Options(SAMEORIGIN) + nosniff"},
                {"name": "载荷炸弹与 CSV 公式注入防护", "status": "active", "detail": "64KB 请求体上限 + Excel (=,+,@,-) 公式注入自动消毒 + GZip 传输压缩"},
                {"name": "隐私脱敏与跨站来源校验", "status": "active", "detail": "HMAC-SHA256 匿名主体 + Origin/Referer 校验 + X-Robots-Tag noindex"},
            ],
        }


security_tracker = SecurityTracker()


def _is_trusted_origin(origin_or_ref: str, request_host: str) -> bool:
    if not origin_or_ref:
        return True
    try:
        parsed = urlparse(origin_or_ref)
        host_port = parsed.netloc.lower()
    except Exception:
        return False
    if not host_port:
        return False
    req_host = (request_host or "").lower()
    if host_port == req_host:
        return True
    if host_port.startswith(("127.0.0.1", "localhost")):
        return True
    extra = [x.strip().lower() for x in os.getenv("CORS_ORIGINS", "").split(",") if x.strip()]
    for allowed in extra:
        if urlparse(allowed).netloc.lower() == host_port:
            return True
    return False


def _select_rate_policy(path: str, method: str) -> Tuple[str, int, int]:
    """根据路由敏感度分配独立的滑动窗口限流配额 (scope, max_requests, window_seconds)"""
    if path == "/api/dio-data/admin/login":
        return "admin_login", 10, 300
    if path == "/api/dio-data/admin/export":
        return "admin_export", 12, 60
    if path == "/api/dio-data/submit":
        return "client_submit", 30, 60
    if path == "/api/dio-data/telemetry":
        return "client_telemetry", 60, 60
    if path in ("/api/dio-data/own/tests", "/api/dio-data/own"):
        return "client_own", 30, 60
    if path.startswith("/api/"):
        return "api_general", 120, 60
    return "static_web", 360, 60


class DioSecurityMiddleware(BaseHTTPMiddleware):
    """挂载在 FastAPI 最外层的纵深安全防护中间件"""

    async def dispatch(self, request: Request, call_next):
        path = request.url.path or "/"
        raw_path = request.scope.get("raw_path", b"").decode("utf-8", errors="ignore") or path
        method = request.method.upper()
        ip = extract_client_ip(request)
        ua = (request.headers.get("user-agent") or "").strip()
        has_bearer = (request.headers.get("authorization") or "").lower().startswith("bearer ")
        peer_host = (request.client.host if request.client else "").strip().lower()
        is_test_client = (peer_host == "testclient") and (ua.lower() == "testclient")
        is_health_probe = path == "/api/dio-data/health" and method == "GET"

        # 1. 放行 Render 健康检查，避免误伤容器存活探测
        if not is_health_probe:
            # 1a. 拦截漏洞扫描路径与目录穿越（命中直接 403 并临时封禁 IP 10 分钟）
            if SUSPICIOUS_PATH_RE.search(path) or SUSPICIOUS_PATH_RE.search(raw_path):
                security_tracker.stats["blockedScanners"] += 1
                if not is_test_client:
                    security_tracker.ban_ip(ip, duration_sec=600)
                return JSONResponse(status_code=403, content={"error": "禁止访问非法或敏感路径"})

            # 1b. 检查是否处于恶意扫描惩罚封禁期
            if not is_test_client:
                ban_left = security_tracker.is_ip_banned(ip)
                if ban_left > 0:
                    return JSONResponse(
                        status_code=403,
                        content={"error": "检测到异常扫描行为，访问已被临时限制。"},
                        headers={"Retry-After": str(ban_left)},
                    )

            # 1c. 拦截已知黑客扫描器、批量下载器与 AI 抓取爬虫
            if ua and BLOCKED_SCANNER_UA_RE.search(ua):
                security_tracker.stats["blockedBots"] += 1
                return JSONResponse(status_code=403, content={"error": "自动化爬虫与扫描器访问已被拦截"})

            # 1d. 拦截伪装缺失 UA 或裸脚本库对业务/页面的高频抓站（放行带合法 Bearer 令牌的 API 调试与测试客户端）
            if not is_test_client and not has_bearer and path != "/robots.txt":
                if not ua or RAW_SCRIPT_UA_RE.search(ua):
                    security_tracker.stats["blockedBots"] += 1
                    return JSONResponse(
                        status_code=403,
                        content={"error": "请使用正常浏览器或认证客户端访问（已启用反爬虫保护）。"},
                    )

        # 2. 请求体大小限制（公开接口严控 64KB；仅对带 Bearer 鉴权的管理员正文写入接口放宽至 256KB）
        if method in ("POST", "PUT", "PATCH", "DELETE"):
            is_admin_large_write = (
                has_bearer
                and method in ("POST", "PATCH")
                and (
                    path.startswith("/api/dio-data/admin/catalog/items")
                    or path.startswith("/api/dio-data/admin/games")
                )
            )
            body_limit = MAX_ADMIN_CATALOG_BODY_BYTES if is_admin_large_write else MAX_BODY_BYTES
            cl = request.headers.get("content-length")
            if cl and cl.isdigit() and int(cl) > body_limit:
                security_tracker.stats["oversizedPayloads"] += 1
                kb = body_limit // 1024
                return JSONResponse(status_code=413, content={"error": f"请求数据体积超过安全上限（{kb}KB）"})

        # 3. 跨站来源防护（防止恶意第三方网页盗刷匿名写入接口）
        if path in (
            "/api/dio-data/submit",
            "/api/dio-data/telemetry",
            "/api/dio-data/own/tests",
            "/api/dio-data/own",
        ) and not is_test_client:
            origin = request.headers.get("origin", "")
            referer = request.headers.get("referer", "")
            req_host = request.headers.get("host", "")
            if origin and not _is_trusted_origin(origin, req_host):
                security_tracker.stats["csrfOriginBlocked"] += 1
                return JSONResponse(status_code=403, content={"error": "非法跨站请求来源（Origin 校验未通过）"})
            if not origin and referer and not _is_trusted_origin(referer, req_host):
                security_tracker.stats["csrfOriginBlocked"] += 1
                return JSONResponse(status_code=403, content={"error": "非法跨站请求来源（Referer 校验未通过）"})

        # 4. 多级滑动窗口限流（可通过环境变量 DIO_DISABLE_RATE_LIMIT=1 在压测时关闭）
        rl_headers: Dict[str, str] = {}
        if not is_health_probe and os.getenv("DIO_DISABLE_RATE_LIMIT", "0") != "1":
            scope, limit, window_sec = _select_rate_policy(path, method)
            allowed, remaining, retry_after = security_tracker.check_rate_limit(f"{scope}:{ip}", limit, window_sec)
            rl_headers = {
                "X-RateLimit-Limit": str(limit),
                "X-RateLimit-Remaining": str(remaining),
            }
            if not allowed:
                return JSONResponse(
                    status_code=429,
                    content={"error": f"请求过于频繁，请在 {retry_after} 秒后再试。"},
                    headers={"Retry-After": str(retry_after), **rl_headers},
                )

        t0 = time.perf_counter()
        response = await call_next(request)
        elapsed_ms = round((time.perf_counter() - t0) * 1000.0, 2)

        # 5. 全站 OWASP 标准安全响应头矩阵
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["X-Frame-Options"] = "SAMEORIGIN"
        response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
        response.headers["Permissions-Policy"] = "camera=(), microphone=(), geolocation=(), payment=(), usb=()"
        response.headers["Cross-Origin-Opener-Policy"] = "same-origin"

        # 仅在 HTTPS 链路下发 HSTS（Render 代理通过 x-forwarded-proto=https 传入）
        if request.url.scheme == "https" or request.headers.get("x-forwarded-proto", "").lower() == "https":
            response.headers["Strict-Transport-Security"] = "max-age=31536000; includeSubDomains"

        # 为不同路径精准定制 CSP（防 XSS 同时兼容站内脚本、iframe 小游戏、布朗噪音音频回退源与 Swagger/Scalar 文档）
        if path in ("/docs", "/reference"):
            response.headers["Content-Security-Policy"] = (
                "default-src 'self'; "
                "script-src 'self' 'unsafe-inline' https://cdn.jsdelivr.net; "
                "style-src 'self' 'unsafe-inline' https://cdn.jsdelivr.net; "
                "img-src 'self' data: https:; "
                "font-src 'self' data: https://cdn.jsdelivr.net; "
                "connect-src 'self' https://cdn.jsdelivr.net; "
                "frame-ancestors 'self'; base-uri 'self'; object-src 'none'"
            )
        elif not path.startswith("/api/"):
            response.headers["Content-Security-Policy"] = (
                "default-src 'self'; "
                "script-src 'self' 'unsafe-inline'; "
                "style-src 'self' 'unsafe-inline'; "
                "img-src 'self' data: blob:; "
                "font-src 'self' data:; "
                "connect-src 'self'; "
                "media-src 'self' blob: https://image.raads-r.net; "
                "frame-src 'self'; "
                "frame-ancestors 'self'; base-uri 'self'; object-src 'none'"
            )

        # 禁止搜索引擎索引管理后台、API 文档与接口路径
        is_sensitive_path = (
            path.startswith("/api/")
            or path in ("/collect", "/docs", "/reference", "/openapi.json")
            or path.endswith("/collect.html")
        )
        if is_sensitive_path:
            response.headers["X-Robots-Tag"] = "noindex, nofollow, noarchive"
            response.headers["Cache-Control"] = "no-store, private"
        elif response.status_code == 200:
            # 静态水彩插画、字体与带 ?v= 版本号的 JS/CSS 启用长效浏览器缓存（大幅提升 32 张 WebP 与 478KB 博客加载体验）
            lower_p = path.lower()
            if lower_p.endswith((".webp", ".png", ".jpg", ".jpeg", ".svg", ".ico", ".woff", ".woff2")) or (
                request.url.query and "v=" in request.url.query and lower_p.endswith((".js", ".css"))
            ):
                response.headers["Cache-Control"] = "public, max-age=86400, stale-while-revalidate=604800"
            elif lower_p.endswith(".html"):
                response.headers["Cache-Control"] = "public, max-age=300, must-revalidate"

        if path.startswith("/api/"):
            response.headers["X-Process-Time-Ms"] = str(elapsed_ms)

        for hk, hv in rl_headers.items():
            response.headers[hk] = hv

        return response

"""
隐私与安全加密工具模块：
1. 匿名浏览器编号单向哈希（HMAC-SHA256）：数据库只存 subject_hash，绝不存客户端原始 UUID。
2. 管理员密码哈希（PBKDF2-HMAC-SHA256，200,000 轮迭代 + 随机盐）：绝不存明文密码，含常量时间防枚举校验。
3. 管理员会话令牌（随机安全 Token，数据库仅存其 SHA-256 摘要）。
4. 输入控制字符消毒与 Excel CSV 公式注入（=, +, -, @）防御。
"""
import hashlib
import hmac
import os
import re
import secrets
from typing import Any, Optional

_CONTROL_CHARS_RE = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]")
_CSV_DANGEROUS_PREFIXES = ("=", "+", "-", "@", "\t", "\r")
_DUMMY_SALT = "00112233445566778899aabbccddeeff"


def hash_anonymous_id(raw_anonymous_id: str) -> str:
    """将浏览器生成的 UUID 转换为不可逆的 64 位十六进制 subject_hash"""
    pepper = os.getenv("DIO_SUBJECT_PEPPER", "dio-lab-v12-local-pepper-change-in-prod")
    cleaned = raw_anonymous_id.strip()
    return hmac.new(pepper.encode("utf-8"), cleaned.encode("utf-8"), hashlib.sha256).hexdigest()


def hash_password(password: str, salt: str | None = None) -> tuple[str, str]:
    """使用 PBKDF2-HMAC-SHA256 对管理员密码加盐哈希"""
    actual_salt = salt or secrets.token_hex(16)
    dk = hashlib.pbkdf2_hmac(
        "sha256",
        password.encode("utf-8"),
        actual_salt.encode("utf-8"),
        200_000,
    )
    return actual_salt, dk.hex()


def verify_password(password: str, salt: str, expected_hash: str) -> bool:
    """常量时间比对管理员密码，防止时序攻击"""
    _, computed = hash_password(password, salt=salt)
    return hmac.compare_digest(computed, expected_hash)


def dummy_verify_password(password: str) -> None:
    """当用户名不存在时执行等时 PBKDF2 计算，防止通过响应耗时枚举管理员账号"""
    hash_password(password, salt=_DUMMY_SALT)


def validate_password_strength(password: str) -> Optional[str]:
    """校验新密码复杂度（至少 8 位且同时包含字母与数字）"""
    if len(password) < 8:
        return "新密码长度至少需要 8 位"
    if not any(ch.isalpha() for ch in password) or not any(ch.isdigit() for ch in password):
        return "新密码必须同时包含英文字母与数字"
    return None


def generate_admin_token() -> tuple[str, str]:
    """生成返回给前端的明文 Bearer Token，以及存入数据库的 SHA-256 哈希"""
    raw_token = secrets.token_urlsafe(32)
    token_hash = hashlib.sha256(raw_token.encode("utf-8")).hexdigest()
    return raw_token, token_hash


def hash_token(raw_token: str) -> str:
    return hashlib.sha256(raw_token.strip().encode("utf-8")).hexdigest()


def sanitize_text_input(raw: str) -> str:
    """清除空字节与不可见控制字符（保留正常换行与中文文本）"""
    return _CONTROL_CHARS_RE.sub("", raw or "").strip()


def sanitize_csv_cell(value: Any) -> str:
    """防御 Excel CSV 公式注入（OWASP CSV Injection）：对 =, +, -, @ 等危险开头单元格自动前置单引号"""
    s = sanitize_text_input(str(value if value is not None else ""))
    if s and s[0] in _CSV_DANGEROUS_PREFIXES:
        return "'" + s
    return s

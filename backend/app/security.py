"""
隐私与安全加密工具模块：
1. 匿名浏览器编号单向哈希（HMAC-SHA256）：数据库只存 subject_hash，绝不存客户端原始 UUID。
2. 管理员密码哈希（PBKDF2-HMAC-SHA256，200,000 轮迭代 + 随机盐）：绝不存明文密码。
3. 管理员会话令牌（随机安全 Token，数据库仅存其 SHA-256 摘要）。
"""
import hashlib
import hmac
import os
import secrets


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


def generate_admin_token() -> tuple[str, str]:
    """生成返回给前端的明文 Bearer Token，以及存入数据库的 SHA-256 哈希"""
    raw_token = secrets.token_urlsafe(32)
    token_hash = hashlib.sha256(raw_token.encode("utf-8")).hexdigest()
    return raw_token, token_hash


def hash_token(raw_token: str) -> str:
    return hashlib.sha256(raw_token.strip().encode("utf-8")).hexdigest()

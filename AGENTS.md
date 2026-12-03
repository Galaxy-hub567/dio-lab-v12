# AGENTS.md — D.I.O Lab v1.2 后端与数据库协作契约

1. **接口契约零破坏原则**
   - 前端 `dio-collection.js`、`quiz.js`、`legal.js`、`game/focus.js`、`collect.js` 均使用 `/api/dio-data/*` 路径。
   - 错误响应 JSON 必须包含顶层 `"error"` 中文字段（如 `{"error": "需要管理员登录"}`），以便前端直接提示。
2. **隐私与安全底线**
   - 浏览器端传入的 `anonymousId` 必须先经 `security.hash_anonymous_id()` 转为 `subject_hash` 再落库，数据库严禁存储明文 `anonymousId`。
   - 管理员密码必须使用 `PBKDF2-HMAC-SHA256` 加盐哈希存储，严禁明文落库。
   - 严格执行 **180 天超期记录自动物理清理**（`services.purge_expired_records`）与用户一键擦除（`DELETE /api/dio-data/own`）。
3. **测试验证命令**
   - 修改任何后端或数据库代码后，必须在 `backend/` 目录运行 `pytest -v` 确保全部自动化用例通过。

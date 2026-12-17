# D.I.O Lab 前后端一致性对齐规范（`Oversadtrue/D.I.O-page` ↔ `Galaxy-hub567/dio-lab-v12`）

> 本文档逐接口、逐字段、逐静态路径核对了队友前端仓库 **`Oversadtrue/D.I.O-page`**（含 `v1.2` 当前版、`v1.1` 归档版、`dio/ui` 视觉规范）与后端仓库 **`Galaxy-hub567/dio-lab-v12`**（`v1.2.4`）的 100% 契约一致性，均已通过自动化回归测试（`25/25 passed`）。

---

## 1. 客户端采集与隐私接口契约（`dio-collection.js` / `quiz.js` / `game/focus.js` / `legal.js` / `privacy.html`）

| 前端调用位置 | HTTP 路由 | 请求关键字段 | 后端校验与响应契约 | 对齐状态 |
| --- | --- | --- | --- | --- |
| `quiz.js` (`uploadTest`) | `POST /api/dio-data/submit` | `type="test"`, `appVersion` (`v1.2`/`v1.1`), `anonymousId`, `submissionId`, `researchConsent=true`, `version="20261129-1"`, `age`, `range`, `role`, `answers[12]` | `201` `{ ok: true, id, uploadStatus: "uploaded" }`；空字符串 `range=""` 自动转 `None`；`submissionId` 幂等防重 | ✅ 100% 对齐 |
| `quiz.js` (`saveTestStatus`) | `POST /api/dio-data/submit` | `type="test"`, `appVersion`, `anonymousId`, `submissionId`, `researchConsent=false` | `201` `{ ok: true, id, uploadStatus: "not_uploaded" }`；不存答案仅记录完成状态 | ✅ 100% 对齐 |
| `game/focus.js` (`submit('game')`) | `POST /api/dio-data/submit` | `type="game"`, `appVersion`, `anonymousId`, `age`, `game`, `completed=true`, `metricsVersion=1`, `metrics`, `submissionId` | `201` `{ ok: true, id }`；服务端按分年龄难度表补齐 `difficulty` 与派生指标（见下表） | ✅ 100% 对齐 |
| `legal.js` (`submit('feedback')`) | `POST /api/dio-data/submit` | `type="feedback"`, `appVersion`, `anonymousId`, `topic` (`resource`/`correction`/`privacy`/`other`), `message` | `201` `{ ok: true, id }`；非法分类兜底为 `other` | ✅ 100% 对齐 |
| `quiz.js` (`testHistory`) | `POST /api/dio-data/own/tests` | `{ anonymousId, appVersion }` | `200` `{ items: [{ id, subject, appVersion, type, age, createdAt, payload }] }`；严格按 `appVersion` 隔离 | ✅ 100% 对齐 |
| `privacy.html` (`erase`) | `DELETE /api/dio-data/own` | `{ anonymousId, appVersion }` | `200` `{ ok: true }`；物理擦除该匿名主体在该版本下的全部答卷、游戏、反馈与遥测 | ✅ 100% 对齐 |

---

## 2. 五款专注力小游戏难度与指标契约（`vendor.js` ↔ `services.py` ↔ `collect.js`）

| 游戏 ID | 前端 `onDone` 原始 `metrics` | 后端写入的 `difficulty`（按 `young`/`youth`/`adult`/`senior`） | 后端补全供 `collect.js` 渲染的 `metrics` |
| --- | --- | --- | --- |
| `schulte` | `{ elapsedMs, errors }` | `{ gridSize: 3 / 5 / 5 / 4 }` | `{ elapsedMs, errors }` |
| `gonogo` | `{ hits, misses, falseAlarms, correctRejections, reactionTimesMs }` | `{ trials: 16/24/24/16, stimulusMs: 1300/850/800/1500 }` | 原字段 + `accuracy` + `averageReactionMs` |
| `memory` | `{ elapsedMs, moves }` | `{ pairs: 6/8/10/6, previewMs: 2500/0/0/2500 }` | `{ elapsedMs, moves }` |
| `stroop` | `{ correct, incorrect }` | `{ colors: 3/4/4/4, limitSeconds: 40/45/45/60 }` | `{ correct, incorrect, accuracy }` |
| `breath` | `{ rounds }`（默认 `child=3`, 其他 `5`） | `{ phases: [3,1,3,0]/[4,4,4,4]/[4,4,4,4]/[4,2,6,0], rounds: 3/5/5/5 }` | `{ rounds, practiceSeconds }` |

---

## 3. 管理后台与多版本契约（`collect.html` / `collect.js` / `/workbench/`）

| 接口路由 | 说明 | 版本兼容 |
| --- | --- | --- |
| `POST /api/dio-data/admin/login` | `{ username, password }` → `{ token, username, expiresAt }`（失败返回 `{ error }`） | 通用 |
| `GET /api/dio-data/admin?appVersion=...` | 返回 `{ items, total }`，每条含 `appVersion` | 支持 `v1.2` / `v1.1` / `all` |
| `DELETE /api/dio-data/admin/record` | `{ id, subject, type, appVersion }` → `{ ok: true }` | 支持 `v1.2` / `v1.1` / `all` |
| `GET /api/dio-data/admin/analytics?appVersion=...` | 多维分析 + `versionBreakdown` | 支持 `v1.2` / `v1.1` / `all` |
| `GET /api/dio-data/admin/export?appVersion=...&format=csv\|json` | Excel UTF-8 BOM CSV / JSON 导出 | 支持 `v1.2` / `v1.1` / `all` |
| `GET /api/workbench/config` | 返回多版本工作台导航配置（兼容 `ssevn.online/workbench/`） | `v1.2` + `v1.1` + `/dio/ui/` |
| `GET /api/dio-data/health` | 返回 `version: "1.2.4"`、`supportedAppVersions`、`versionCounts`、`assets` 探针 | 通用 |

---

## 4. 静态资源、音频去重与跨域对接说明

- **本地 9 轨布朗噪音音频**：已完整同步至 `/workbench/dio-home-demo-v1.2/assets/noise/*.mp3`，并通过去重路由 `/workbench/dio-home-demo-v1.1/assets/noise/{filename}` 复用于 `v1.1`（避免仓库和镜像重复存 58 MB MP3）。
- **零断链校验**：已扫描 `v1.2` 与 `v1.1` 全部 HTML 页面，本地静态资源与老指南重定向页（`resources/guides/*.html`）断链数为 **0**。
- **如队友独立域名 `https://ssevn.online` 需要直连本后端 API**：只需在 Render 环境变量设置 `CORS_ORIGINS=https://ssevn.online` 即可安全放行跨域写请求，同时保持对第三方站点的 CSRF 防护。

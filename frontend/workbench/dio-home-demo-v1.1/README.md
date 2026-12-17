# D.I.O — 三人口分区 ADHD 支持入口（静态站）

一套纯静态的多页站点：首页按 **青少年 / 成人 / 老年** 三条线分流，每条线再连到自测、工具、资源与博客。没有构建步骤，没有外部字体与 CDN 请求，纸面恒纯白。

## 打开方式

双击 `index.html` 可用；推荐本地服务（部分复制链接与埋点按 http 源工作）：

```bash
python -m http.server 8911
# http://127.0.0.1:8911/
```

## 页面地图

```
index.html ──┬─ youth.html ─────┐
             ├─ adult.html ─────┼─ quiz.html（按年龄段与身份呈现测试题）
             ├─ senior.html ────┤
             ├─ quiz.html       │
             ├─ resources.html ─┼─ resources/detail.html?id=<资源ID>
             ├─ toolkit.html ───┬─ toolkit/visual-timer.html
             │                  └─ toolkit/brown-noise.html
             └─ blog.html?post=<文章ID>
             └─ privacy.html / terms.html / contact.html
```

`collect.html` 是不挂入站内导航的管理员数据页；只有管理员账号登录后才可查看经同意保存的匿名记录。

- **三条锁**：首页三分区结构不变；人群是主轴不是筛选器；原站内容体系只搬不删。
- **老年线不做量表**：闸门第三道门会把 60+ 引到 `senior.html`，首页「替家里长辈看」也直接进老年专区。
- **站内导航**：所有根页头部有「站点」折叠菜单，三专区与自测页页脚有完整站内+法律链接；三专区另有常驻「本页导航」悬浮窗（`floatnav.css`/`floatnav.js`，从本页锚点按身份生成，游戏面板打开时自动收起）。
- 每页只引 `tokens.css` + 共用组件 `patterns.css` + 自身 CSS。

## 文件

| 类别 | 文件 |
| --- | --- |
| 入口页 | `index.html` / `app.js` / `style.css` |
| 三专区 | `youth.html`+`youth.css`+`youth.js`、`adult.html`+`adult.css`+`adult.js`、`senior.html`+`senior.css`+`senior.js` |
| 自测 | `quiz.html` / `quiz.css` / `quiz.js`（三档结果指向专区与工具） |
| 小游戏 | `game/skins.js`（三区皮肤+参数表）、`game/game.js`、`game/game.css`（青少年 3 局 / 成人 4 局 / 老年 4 局（15 秒 / 3 分钟 / 90 秒 / 计时格）） |
| 工具包 | `toolkit.html` / `toolkit.css` / `toolkit.js`，子页 `toolkit/visual-timer.*`、`toolkit/brown-noise.*`、`toolkit/tool.css` |
| 资源中心 | `resources.html` / `resources.css` / `resources.js`，`resources/data.js`、`why.js`、`embed.js`、`detail.html`、`detail.css`、`detail.js` |
| 博客 | `blog.html` / `blog.css` / `blog.js`（定位 5 篇精选指南，`?post=` 页内深链直达单篇，非独立 URL） |
| 法律页 | `privacy.html` / `terms.html` / `contact.html` / `legal.css` / `legal.js` |
| 布朗噪音音频 | `assets/noise/*.mp3`（9 个原站 adhdquiz.net 真实音频，本地缓存，失败回退原站域名；非浏览器合成） |
| 全站共用 | `tokens.css`（设计令牌）、`patterns.css`（跨页组件）、`sitenav.css`（全站菜单与页脚导航）、`floatnav.css`/`floatnav.js`（三专区悬浮导航窗）、`dimtheme.css`/`dimtheme.js`（调暗底色开关，状态存 `dio.dim`） |
| 资源 | `assets/`（字标、图标、favicon） |
| 校对脚本 | `shots/*.py`（headless Edge + CDP 断言） |

## 设计令牌（`tokens.css`）

- 五色三级：薄荷 `#4FBFA6` / 珊瑚 `#F08B7E` / 天蓝 `#8FD2EE` / 暖黄 `#FBD24B` / 玫红 `#E63A72`，各只有 tint / base / deep。
- 纸面 `--paper: #FFFFFF` 恒纯白（浅色模式）；另有「调暗底色」开关切到护眼深色（仅重定向 token，不改组件）；`--zone` 按页/按分区切换主色。
- 主按钮珊瑚底配墨字 `#2A2422`（6.33:1），白字压珊瑚只有 2.41:1，未采用。
- 圆角：标签 8 / 控件 12 / 输入 18 / 卡片 22 / 面板 32 / 按钮 999。
- 动效 120 / 200 / 320ms，`prefers-reduced-motion` 下降为瞬时。
- 系统字体栈，零外部字库请求。

## 交互与存储口径

| 行为 | 说明 |
| --- | --- |
| 滚动 | 首页分区进入视口 → 主色、导航高亮、进度点、`01/03` 计数同步 |
| 键盘 | `↑ ↓ ← →` 在三分区间跳转；`Esc` 关闭抽屉/游戏面板；`Tab` 可达全部交互 |
| 复制链接 | 复制 `youth.html` / `adult.html` / `senior.html` 的当前完整 URL |
| 测评答案、游戏记录、站内反馈 | 仅主动同意后按浏览器匿名编号保存，180 天自动删除；隐私页可撤回并删除 |
| 偏好 | 「上次去的分区、身份选择、游戏难度、工具预设」存本机，7 天过期；各专区页脚「清除本机记录」可清空 |
| 老年模式 | 正文 ≥19px、触控 ≥52px、无倒计时音、不记分数、可大字切换与双人轮流 |

## 埋点

`window.dioTrack(name, data)` 写入 `window.dataLayer`。主要事件：

- 首页/导航：`home_view`、`module_click`、`quiz_cta_click`、`site_nav_*`
- 自测：`quiz_start`、`quiz_age_block`、`quiz_complete`、`result_to_destination`、`result_to_resource`
- 游戏：`game_view`、`game_start`、`game_level_change`、`game_fail_first_30s`、`game_complete`、`game_duo_start`
- 资源/工具/博客：`resource_out`、`resource_embed_open`、`tool_start`、`tool_complete`、`blog_article_open`、`blog_quiz_click`
- 三区悬浮导航：`floatnav_view`、`floatnav_open`、`floatnav_jump`、`floatnav_top`
- 法律页：`legal_page_view`
- 主题：`theme_dim_toggle`（{on}）

## 验证

`shots/` 下是按批次留存的 CDP 断言脚本（`p04check.py` / `p01check.py` / `p03check.py` / `p1check.py` / `v4check.py` / `gamefixcheck.py` / `labelnavcheck.py` / `floatnav_check.py` / `floatnoise_check.py` / `dimcheck.py` / `finalcheck.py` 等）。它们启动独立 headless Edge profile，逐页断言结构、计算样式、交互、埋点与 390px 移动视口无横向溢出。运行方式：

```bash
python shots/finalcheck.py
```

## 说明

品牌字标使用提供的位图，未做矢量重绘。医疗边界全站 inline 提示：自测是教育性筛查，不是诊断；结果给「位置/倾向/档位」，不给分数或评级。

## 事件字典（全站 72 个）

数据层统一写入 `window.dataLayer`（`{event, ...payload}`）。

- **页面/模块**：`adult_page_view'`、`blog_page_view'`、`enter_view'`、`game_view'`、`hero_impression'`、`home_view'`、`identity_hesitate'`、`identity_impression'`、`module_click'`、`module_copy_link'`、`module_hesitate'`、`module_impression'`、`module_view_switch'`、`quiz_age_gate_view'`、`quiz_page_view'`、`resource_detail_view'`、`resources_page_view'`、`result_band_view'`、`senior_page_view'`、`student_cta_view'`、`tool_page_view'`、`youth_page_view'`、`youth_section_view'`
- **身份/表单**：`adult_script_copy'`、`blog_share_copy'`、`identity_hesitate'`、`identity_impression'`、`identity_select'`、`module_copy_link'`、`parent_checklist_use'`、`parent_talk_copy'`、`result_copy_parent'`、`senior_checklist_use'`、`senior_sheet_copy'`、`senior_sheet_print'`、`senior_talk_copy'`、`student_cta_view'`、`teacher_sheet_print'`
- **自测/结果**：`index_complete'`、`quiz_abandon'`、`quiz_age_block'`、`quiz_age_gate_view'`、`quiz_age_pass'`、`quiz_answer_click'`、`quiz_complete'`、`quiz_cta_click'`、`quiz_idle'`、`quiz_page_view'`、`quiz_panel_open'`、`quiz_start'`、`result_band_view'`、`result_copy_parent'`、`result_to_destination'`、`result_to_resource'`
- **游戏**：`game_abandon'`、`game_complete'`、`game_duo_start'`、`game_fail_first_30s'`、`game_focus_lapsed'`、`game_level_change'`、`game_next_day_return'`、`game_start'`、`game_view'`
- **资源/工具/博客**：`blog_article_open'`、`blog_filter'`、`blog_page_view'`、`blog_quiz_click'`、`blog_share_copy'`、`resource_detail_view'`、`resource_embed_open'`、`resource_jump'`、`resource_out'`、`resource_suggest_submit'`、`tool_complete'`、`tool_page_view'`、`tool_preset'`、`tool_start'`
- **主题**：`theme_dim_toggle'`

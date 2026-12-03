"""
定制化 API 文档中心：
1. /docs      —— D.I.O Lab 视觉定制版 Swagger UI（内置顶栏导航、认证指南、持久化 Authorize 令牌、接口搜索过滤）
2. /reference —— 现代三栏式 Scalar 交互式 OpenAPI 参考文档（自动生成 curl / Python / JS 调用代码）
"""
from fastapi.responses import HTMLResponse


def render_branded_swagger_html(openapi_url: str = "/openapi.json", title: str = "D.I.O Lab v1.2 API 调试文档") -> HTMLResponse:
    html = f"""<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>{title}</title>
  <link rel="icon" href="/workbench/dio-home-demo-v1.2/assets/favicon-64.png" type="image/png" />
  <link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/swagger-ui-dist@5/swagger-ui.css" />
  <style>
    :root {{
      --dio-mint-tint: #EAF6EF;
      --dio-mint: #4FBFA6;
      --dio-mint-deep: #136A5A;
      --dio-coral-tint: #FDEFEA;
      --dio-coral: #F08B7E;
      --dio-coral-deep: #A63C2E;
      --dio-sky-tint: #F2F8F8;
      --dio-sky-deep: #1A5C79;
      --dio-sun-tint: #FEF7E1;
      --dio-sun-deep: #6E4C00;
      --dio-paper: #FFFFFF;
      --dio-paper-soft: #FBFAF8;
      --dio-text: #2A2422;
      --dio-muted: #6B625C;
      --dio-line: #EDE5DA;
    }}
    * {{ box-sizing: border-box; }}
    body {{
      margin: 0;
      background: var(--dio-paper-soft);
      color: var(--dio-text);
      font-family: "PingFang SC", "HarmonyOS Sans SC", "MiSans", "Noto Sans SC", "Microsoft YaHei", system-ui, sans-serif;
    }}
    .dio-doc-bar {{
      position: sticky;
      top: 0;
      z-index: 50;
      background: rgba(255, 255, 255, 0.94);
      backdrop-filter: blur(10px);
      border-bottom: 1px solid var(--dio-line);
    }}
    .dio-doc-bar-inner {{
      max-width: 1280px;
      margin: 0 auto;
      padding: 12px 24px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 16px;
      flex-wrap: wrap;
    }}
    .dio-doc-brand {{
      display: flex;
      align-items: center;
      gap: 10px;
      text-decoration: none;
      color: var(--dio-text);
      font-weight: 700;
      font-size: 16px;
    }}
    .dio-doc-brand img {{
      height: 28px;
      width: auto;
    }}
    .dio-badge {{
      display: inline-flex;
      align-items: center;
      padding: 2px 10px;
      border-radius: 999px;
      font-size: 12px;
      font-weight: 600;
      background: var(--dio-mint-tint);
      color: var(--dio-mint-deep);
    }}
    .dio-doc-nav {{
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
    }}
    .dio-doc-nav a {{
      text-decoration: none;
      font-size: 13px;
      font-weight: 600;
      color: var(--dio-text);
      padding: 7px 14px;
      border-radius: 999px;
      border: 1px solid var(--dio-line);
      background: var(--dio-paper);
      transition: all 0.16s ease;
    }}
    .dio-doc-nav a:hover {{
      border-color: var(--dio-mint-deep);
      color: var(--dio-mint-deep);
      background: var(--dio-mint-tint);
    }}
    .dio-doc-nav a.is-active {{
      background: var(--dio-mint-deep);
      border-color: var(--dio-mint-deep);
      color: #FFFFFF;
    }}
    .dio-doc-nav a.is-cta {{
      background: var(--dio-coral);
      border-color: var(--dio-coral);
      color: var(--dio-text);
    }}
    .dio-doc-hero {{
      max-width: 1280px;
      margin: 22px auto 0;
      padding: 0 24px;
    }}
    .dio-doc-hero-card {{
      background: var(--dio-paper);
      border: 1px solid var(--dio-line);
      border-radius: 20px;
      padding: 22px 26px;
      box-shadow: 0 4px 16px rgba(90, 66, 50, 0.05);
      display: grid;
      gap: 14px;
    }}
    .dio-doc-hero-top {{
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 16px;
      flex-wrap: wrap;
    }}
    .dio-doc-hero h1 {{
      margin: 0 0 6px;
      font-size: 24px;
      color: var(--dio-text);
      letter-spacing: -0.01em;
    }}
    .dio-doc-hero p {{
      margin: 0;
      font-size: 14px;
      color: var(--dio-muted);
      line-height: 1.65;
    }}
    .dio-doc-pills {{
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
    }}
    .dio-doc-pill {{
      font-size: 12px;
      font-weight: 600;
      padding: 4px 11px;
      border-radius: 999px;
      background: var(--dio-paper-soft);
      border: 1px solid var(--dio-line);
      color: var(--dio-text);
    }}
    .dio-doc-pill.mint {{ background: var(--dio-mint-tint); color: var(--dio-mint-deep); border-color: #c5e6d4; }}
    .dio-doc-pill.sky {{ background: var(--dio-sky-tint); color: var(--dio-sky-deep); border-color: #cde3ec; }}
    .dio-doc-pill.sun {{ background: var(--dio-sun-tint); color: var(--dio-sun-deep); border-color: #f3df9e; }}
    .dio-auth-tip {{
      font-size: 13px;
      color: var(--dio-mint-deep);
      background: var(--dio-mint-tint);
      border-radius: 12px;
      padding: 10px 14px;
      line-height: 1.6;
    }}
    .dio-auth-tip code {{
      background: rgba(255, 255, 255, 0.8);
      padding: 1px 6px;
      border-radius: 6px;
      font-family: ui-monospace, "SF Mono", Consolas, monospace;
      color: var(--dio-text);
    }}

    /* Swagger UI 深度美颜覆写 */
    #swagger-ui {{
      max-width: 1280px;
      margin: 0 auto 64px;
      padding: 0 8px;
    }}
    .swagger-ui .topbar {{ display: none !important; }}
    .swagger-ui .info {{ margin: 18px 0 10px !important; }}
    .swagger-ui .info .title {{ display: none !important; }}
    .swagger-ui .scheme-container {{
      background: var(--dio-paper) !important;
      border: 1px solid var(--dio-line) !important;
      border-radius: 16px !important;
      box-shadow: 0 2px 10px rgba(90, 66, 50, 0.04) !important;
      padding: 16px 20px !important;
      margin: 12px 0 18px !important;
    }}
    .swagger-ui .opblock-tag {{
      border-bottom: 1px solid var(--dio-line) !important;
      font-size: 18px !important;
      color: var(--dio-text) !important;
      padding: 14px 8px !important;
    }}
    .swagger-ui .opblock {{
      border-radius: 14px !important;
      border-width: 1px !important;
      box-shadow: 0 2px 8px rgba(90, 66, 50, 0.04) !important;
      overflow: hidden;
      margin-bottom: 12px !important;
    }}
    .swagger-ui .opblock .opblock-summary {{ padding: 8px 14px !important; }}
    .swagger-ui .opblock .opblock-summary-method {{
      border-radius: 999px !important;
      min-width: 74px !important;
      font-weight: 700 !important;
    }}
    .swagger-ui .opblock.opblock-get {{ border-color: #cbe3ed !important; background: #f8fcfd !important; }}
    .swagger-ui .opblock.opblock-get .opblock-summary-method {{ background: var(--dio-sky-deep) !important; }}
    .swagger-ui .opblock.opblock-post {{ border-color: #c5e6d4 !important; background: #f5fbf7 !important; }}
    .swagger-ui .opblock.opblock-post .opblock-summary-method {{ background: var(--dio-mint-deep) !important; }}
    .swagger-ui .opblock.opblock-patch {{ border-color: #f3df9e !important; background: #fffdf5 !important; }}
    .swagger-ui .opblock.opblock-patch .opblock-summary-method {{ background: var(--dio-sun-deep) !important; }}
    .swagger-ui .opblock.opblock-delete {{ border-color: #f5cdc6 !important; background: #fef8f7 !important; }}
    .swagger-ui .opblock.opblock-delete .opblock-summary-method {{ background: var(--dio-coral-deep) !important; }}
    .swagger-ui .btn.authorize {{
      border-radius: 999px !important;
      border-color: var(--dio-mint-deep) !important;
      color: var(--dio-mint-deep) !important;
      font-weight: 600 !important;
    }}
    .swagger-ui .btn.authorize svg {{ fill: var(--dio-mint-deep) !important; }}
    .swagger-ui .btn.execute {{
      border-radius: 999px !important;
      background: var(--dio-mint-deep) !important;
      border-color: var(--dio-mint-deep) !important;
    }}
    .swagger-ui .filter-container input {{
      border-radius: 12px !important;
      border: 1.5px solid #d5cabd !important;
      padding: 10px 14px !important;
      background: var(--dio-paper) !important;
    }}
    .swagger-ui section.models {{
      border-radius: 16px !important;
      border: 1px solid var(--dio-line) !important;
      background: var(--dio-paper) !important;
    }}
  </style>
</head>
<body>
  <header class="dio-doc-bar">
    <div class="dio-doc-bar-inner">
      <a class="dio-doc-brand" href="/workbench/dio-home-demo-v1.2/index.html">
        <img src="/workbench/dio-home-demo-v1.2/assets/dio-logo-mark.png" alt="D.I.O Lab" />
        <span>D.I.O Lab API 中心</span>
        <span class="dio-badge">v1.2 · OpenAPI 3.1</span>
      </a>
      <nav class="dio-doc-nav" aria-label="文档导航">
        <a href="/docs" class="is-active">Swagger 调试台</a>
        <a href="/reference">Scalar 现代文档</a>
        <a href="/openapi.json" target="_blank">OpenAPI JSON</a>
        <a href="/collect" class="is-cta">匿名数据管理后台</a>
        <a href="/workbench/dio-home-demo-v1.2/index.html">返回官网</a>
      </nav>
    </div>
  </header>

  <section class="dio-doc-hero">
    <div class="dio-doc-hero-card">
      <div class="dio-doc-hero-top">
        <div>
          <h1>D.I.O Lab v1.2 后端与匿名科研数据库 REST API</h1>
          <p>面向幼儿、青少年、成人及老年四年龄分区的匿名筛查采集、专注力小游戏指标计算、隐私一键删除、180 天自动治理及科研分析导出接口。</p>
        </div>
        <div class="dio-doc-pills">
          <span class="dio-doc-pill mint">7 张规范化关系表</span>
          <span class="dio-doc-pill sky">HMAC-SHA256 匿名脱敏</span>
          <span class="dio-doc-pill sun">PBKDF2 + Bearer 鉴权</span>
          <span class="dio-doc-pill">PostgreSQL / SQLite WAL</span>
        </div>
      </div>
      <div class="dio-auth-tip">
        <strong>快速在线联调指南：</strong>先展开下方 <code>POST /api/dio-data/admin/login</code> 点 <code>Try it out</code> 使用测试账号（<code>admin</code> / <code>dio2026admin</code>）获取 <code>token</code>，再点击右侧绿色 <strong>Authorize</strong> 按钮填入令牌，即可直接在线调试统计分析、CSV 导出、工单处理、180 天清理与审计日志全部管理员接口！
      </div>
    </div>
  </section>

  <div id="swagger-ui"></div>

  <script src="https://cdn.jsdelivr.net/npm/swagger-ui-dist@5/swagger-ui-bundle.js"></script>
  <script>
    window.addEventListener('DOMContentLoaded', () => {{
      window.ui = SwaggerUIBundle({{
        url: '{openapi_url}',
        dom_id: '#swagger-ui',
        deepLinking: true,
        displayRequestDuration: true,
        filter: true,
        persistAuthorization: true,
        docExpansion: 'list',
        defaultModelsExpandDepth: 1,
        syntaxHighlight: {{ theme: 'agate' }},
        presets: [SwaggerUIBundle.presets.apis],
        layout: 'BaseLayout'
      }});
    }});
  </script>
</body>
</html>"""
    return HTMLResponse(content=html)


def render_scalar_reference_html(openapi_url: str = "/openapi.json", title: str = "D.I.O Lab v1.2 · Scalar API 参考文档") -> HTMLResponse:
    html = f"""<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>{title}</title>
  <link rel="icon" href="/workbench/dio-home-demo-v1.2/assets/favicon-64.png" type="image/png" />
  <style>
    body {{
      margin: 0;
      font-family: "PingFang SC", "HarmonyOS Sans SC", "Microsoft YaHei", system-ui, sans-serif;
    }}
    .dio-scalar-bar {{
      position: sticky;
      top: 0;
      z-index: 9999;
      background: #FFFFFF;
      border-bottom: 1px solid #EDE5DA;
      padding: 10px 20px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      flex-wrap: wrap;
    }}
    .dio-scalar-brand {{
      display: flex;
      align-items: center;
      gap: 10px;
      text-decoration: none;
      color: #2A2422;
      font-weight: 700;
      font-size: 15px;
    }}
    .dio-scalar-brand img {{ height: 26px; width: auto; }}
    .dio-scalar-nav {{ display: flex; gap: 8px; flex-wrap: wrap; }}
    .dio-scalar-nav a {{
      text-decoration: none;
      font-size: 13px;
      font-weight: 600;
      color: #2A2422;
      padding: 6px 13px;
      border-radius: 999px;
      border: 1px solid #EDE5DA;
      background: #FFFFFF;
    }}
    .dio-scalar-nav a.active {{
      background: #136A5A;
      border-color: #136A5A;
      color: #FFFFFF;
    }}
    .dio-scalar-nav a.cta {{
      background: #F08B7E;
      border-color: #F08B7E;
      color: #2A2422;
    }}
  </style>
</head>
<body>
  <header class="dio-scalar-bar">
    <a class="dio-scalar-brand" href="/workbench/dio-home-demo-v1.2/index.html">
      <img src="/workbench/dio-home-demo-v1.2/assets/dio-logo-mark.png" alt="D.I.O Lab" />
      <span>D.I.O Lab API · Scalar 现代三栏文档</span>
    </a>
    <nav class="dio-scalar-nav">
      <a href="/docs">Swagger 调试台</a>
      <a href="/reference" class="active">Scalar 现代文档</a>
      <a href="/collect" class="cta">匿名数据管理后台</a>
      <a href="/workbench/dio-home-demo-v1.2/index.html">返回官网</a>
    </nav>
  </header>

  <script
    id="api-reference"
    data-url="{openapi_url}"
    data-configuration='{{"theme":"kepler","layout":"modern","hideDarkModeToggle":false,"defaultHttpClient":{{"targetKey":"python","clientKey":"httpx"}}}}'
  ></script>
  <script src="https://cdn.jsdelivr.net/npm/@scalar/api-reference"></script>
</body>
</html>"""
    return HTMLResponse(content=html)

# 10 分钟免费生成永久公网网址（Neon PostgreSQL + Render 一键部署指南）

本方案**完全免费、无需绑定信用卡、数据库永不过期**，部署完成后你将获得三个全网手机/电脑都能随时打开的 `https://` 网址：
- 网站首页：`https://<你的名字>.onrender.com/`
- 管理后台：`https://<你的名字>.onrender.com/collect`
- 接口文档：`https://<你的名字>.onrender.com/docs`

> 💡 **为什么选 Neon + Render 组合？**
> Render 自带的免费网页托管（Web Service）是永久免费的，但 Render 自带的免费数据库只有 30 天有效期；而 **Neon（neon.tech）** 的免费 PostgreSQL 数据库**永久免费、不绑信用卡**，两者搭配最稳妥！

---

## 第一步：把本地准备好的代码推送到你的 GitHub（2 分钟）

1. 打开浏览器登录你的 GitHub（`Galaxy-hub567`），访问新建仓库页：https://github.com/new
2. **Repository name** 填：`dio-lab-v12`（可选 Public 或 Private，**不要**勾选 Add a README file），点击绿色 **Create repository**。
3. 复制页面上那行 `https://github.com/Galaxy-hub567/dio-lab-v12.git`，在电脑 PowerShell 打开 `D:\AntigravityProjects\dio-v1.2-fullstack` 运行以下两行命令（本地仓库我已经帮你 `git init` 并 `git commit` 好了！）：
   ```powershell
   git remote add origin https://github.com/Galaxy-hub567/dio-lab-v12.git
   git push -u origin main
   ```

---

## 第二步：在 Neon 一键领一个永久免费云数据库（2 分钟）

1. 打开 https://neon.tech ，点击右上角 **Sign Up / Log In** → 选择 **Continue with GitHub** 一键登录。
2. 首次进入会让你建一个项目（Project name 随便填 `dio-db`，Region 选离国内近的 **Singapore 新加坡**），点 **Create project**。
3. 建好后会直接弹出一个以 `postgresql://neondb_owner:...` 开头的连接地址（**Connection string**），点击 **Copy** 复制下来备用！

---

## 第三步：在 Render 一键读取蓝图生成公网网址（3 分钟）

因为我已经在项目根目录为你写好了 `render.yaml` 自动部署蓝图，你不需要手动敲任何启动命令：

1. 打开 https://dashboard.render.com ，点击 **Continue with GitHub** 登录（同样无需绑卡，如果弹出付费套餐推荐直接点右上角跳过或选 Free）。
2. 点击顶部 **New +** 按钮 → 选择 **Blueprint**。
3. 在列表里找到你刚刚推送的仓库 **`dio-lab-v12`**，点击 **Connect**（如果没看到，点 Configure GitHub account 授权一下该仓库）。
4. Blueprint Name 随便填 `dio-lab-v12`，页面会自动识别我们的 `render.yaml` 并只让你填两个空格：
   - **`DATABASE_URL`**：粘贴刚才从 Neon 复制的那串 `postgresql://...` 地址
   - **`DIO_ADMIN_PASS`**：填你想给 `collect.html` 设置的管理员密码（比如 `dio2026admin`）
5. 点击底部的 **Apply / Deploy**！

等待约 2 分钟构建显示绿色 **`Live`**，点开页面顶部的 `https://dio-lab-v12-xxxx.onrender.com`，你的个人独立全栈公网网站和云数据库就正式上线了！

*(注：Render 免费版如果 15 分钟没人访问会自动休眠省电；给老师演示前，自己先点开一次网址唤醒 20 秒，之后老师点开就是秒开！)*

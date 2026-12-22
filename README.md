# 我的 FongMi 在线配置（单仓，自动维护）

一个可以长期用的 FongMi / 影视TV「点播」**单仓**在线配置，不是多仓索引：

- 在 `sources.json` 里维护几个**当前活跃**的上游点播配置（带主用和备用地址）；
- GitHub Actions **每 6 小时**按顺序检查它们：取**第一个可用的**上游，把它的单仓配置（`sites` 数组）发布成 `docs/config.json`；
- 当前首选的源挂了，会自动切到下一个可用的；全都没取到就保留上一版 `config.json`，不会把线上配置弄空；
- 搬过来的配置里，原来以 `./`、`../` 开头的相对路径会先按原配置地址补成绝对地址（否则 spider.jar / js / py 会 404）；
- 同时生成 `docs/status.json` 和 `docs/index.html` 状态页。

> 它不生产也不托管任何影片内容；内容来自上游公开配置。上游站点的可用性由各上游维护者负责。

## 一、发布到 GitHub（一次性，约 2 分钟）

前提：有一个 GitHub 账号（公开仓库即可）。

1. 在 GitHub 新建一个空仓库，例如 `my-fongmi`，**不要**勾选 README / .gitignore / License。
2. 这个目录**已经初始化好 git 仓库并提交了首个 commit**，加上远端后 push 即可（把 `<你的用户名>` 换成你的 GitHub 用户名）：

   ```powershell
   cd D:\ziyong\APK\online-config
   git remote add origin https://github.com/<你的用户名>/my-fongmi.git
   git push -u origin main
   ```

   第一次 push 如果弹出登录窗口，用浏览器登录 GitHub 即可。以后改了 `sources.json`，照常 `git add . && git commit -m "update sources" && git push`。

3. 打开仓库的 **Settings → Pages**：
   - Source 选 **Deploy from a branch**
   - Branch 选 `main`，目录选 **`/docs`**，点 **Save**。
   - 等 1～2 分钟，Pages 面板会给出地址：`https://<你的用户名>.github.io/my-fongmi/`
4. 打开仓库 **Settings → Actions → General → Workflow permissions**，选 **Read and write permissions**；然后在 **Actions** 里点 `update-config` → **Run workflow** 刷新一次。

发布后：

| 用途 | 地址 |
| --- | --- |
| FongMi 填的配置（单仓） | `https://<你的用户名>.github.io/my-fongmi/config.json` |
| 状态面板 | `https://<你的用户名>.github.io/my-fongmi/` |
| 备用 CDN（jsDelivr） | `https://cdn.jsdelivr.net/gh/<你的用户名>/my-fongmi@main/docs/config.json` |

在 FongMi：**设置 → 点播** → 配置地址填上面的单仓地址 → 确定。就是普通的一份点播配置，没有多仓切换。

## 二、当前收进的上游（按优先级，2026-12-22 实测）

| 顺序 | 上游 | 说明 |
|---:|---|---|
| 1 | `qist/tvbox`（jsm.json） | 约 1.4 万 star、长期日更，153 站 + 5 组直播，首选 |
| 2 | `zhuzhuyule/juhe-subhub`（tvbox.json） | 每天自动检测拼装的单仓，220 站、几十组直播 |
| 3 | `Inliang/tvbox`（zijian.json） | 126 站 + 10 组直播，近期每日提交 |
| 4 | `hebijunge/tvbox-config`（fongmi 推荐版） | 4 个实测推荐站，求稳 |
| 5 | `jiusanzhou/tvbox`（tvbox.json） | 15 个精选站 + 9 组直播，有站点健康状态 |
| 6 | `25175/tvyuan`（tvbox.json） | 每小时测速的纯 CMS 站，不依赖 JAR，兜底 |

每个上游在 `sources.json` 里有主地址和备用地址。`docs/config.json` 每次只放**一个**上游的配置：当前是排第一的 `qist/tvbox`。想换首选，就调整 `sources.json` 里的顺序；想删掉哪个，直接删那一项。

**不想自建仓库？** 这些上游地址本身就能直接填进 FongMi（复制 `sources.json` 里的 `url` / `alt`），只是没有自动巡检和故障切换。最简单的：

- `https://qist.wyfc.qzz.io/jsm.json`（qist 的 Cloudflare 镜像；不要用它的 jsDelivr 地址，实测 spider.jar 会 403）
- `https://cdn.jsdelivr.net/gh/Inliang/tvbox@main/zijian.json`
- `https://cdn.jsdelivr.net/gh/zhuzhuyule/juhe-subhub@main/docs/tvbox.json`

## 三、日常维护

- 什么都不用做：Actions 每 6 小时跑一轮，把结果提交回 `docs/`。
- 想手动刷新：Actions → `update-config` → Run workflow。
- 本地测试：`node scripts/update.mjs`（需要 Node 20+）。
- 状态页会显示当前发布的来源、每个上游本次的 HTTP 状态/响应大小/站点数/上游最后提交时间。

## 四、说明与限制

- 只检查**配置地址还能不能取到**，不逐个试播里面的影片；配置有效 ≠ 每个站都能播，各站点的可用性由上游检测与维护。
- 自动兜底只在“整个上游配置取不到/不是合法单仓 JSON”时触发；上游内部的某个站点挂了不会触发切换。
- 这类配置的内容来自第三方站点，请自行确认合规性，仅用于个人测试学习；不要公开传播其中的内容或将其用于商业用途。
- GitHub Actions 的定时任务在高峰期可能延迟 5～20 分钟；GitHub Pages 发布也有几十秒延迟。
- 如果你的网络访问不了 GitHub Pages，可改用 jsDelivr 地址。

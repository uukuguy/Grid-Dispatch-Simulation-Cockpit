# 在 Vercel 发布潮境试玩版

[在线试玩](https://grid-dispatch-simulation-cockpit.vercel.app/) · [返回首页](../README.zh-CN.md) · [部署配置](../vercel.json) · [公测版限速与迁移记录](validation/hosted-beta.json)

公开试玩使用浏览器算力，支持 5 万母线的经营区总览、八个区域调度席、推演、故障编排、低频振荡练习、历史回放与本地备份。只发布合成数据。教员分配、正式身份、集中存档和内网只读接入使用[内网服务版](ARCHITECTURE.md#内网部署)。

## 试玩版与正式版域名

| 版本 | Vercel 域名 | 发布安排 |
| --- | --- | --- |
| 公开试玩版 | [grid-dispatch-simulation-cockpit.vercel.app](https://grid-dispatch-simulation-cockpit.vercel.app/) | 保留现有项目和域名，玩家可在原浏览器继续演练 |
| 正式版 | `tidal-grid.vercel.app` | 仅列入发布计划，尚未预订。正式版上线时核对可用性并单独绑定 |

GitHub 仓库已更名为 [uukuguy/Tidal-Grid](https://github.com/uukuguy/Tidal-Grid)。更新试玩版时，沿用现有 Vercel 项目 `grid-dispatch-simulation-cockpit`，让原域名直接提供页面。请勿将试玩站重定向到正式版。若重新导入仓库，请检查 Vercel 根据仓库名建议的项目名，避免误用 `tidal-grid` 发布试玩版。

浏览器按来源隔离数据。试玩版在 IndexedDB 的 `tide-training-v1` 保存班次与回放，在 localStorage 的 `tide-file` 及其班次键下保存当前进度指针和方案草案。仓库改名无需更改这些键。正式版上线前应在独立环境验证试玩版 JSON 备份的导入和去重，跨域跳转无法自动带走存档。

## 双语试玩版

[中文调度席](https://grid-dispatch-simulation-cockpit.vercel.app/?lang=zh) · [English](https://grid-dispatch-simulation-cockpit.vercel.app/?lang=en) · [英文应急挑战](https://grid-dispatch-simulation-cockpit.vercel.app/?lang=en&view=emergency)

首次访问根路径默认中文。地址中的 `lang=en`、`lang=zh`、`lang=zh-CN` 可指定显示语言。游戏仅把语言选择写入 `tide-language`，不改动班次、快照、指令或备份格式。离线文件的 GitHub 链接只有在点击时才访问外站。

### 当前试玩站

2026-12-26 15:26 UTC，原域名切换至 [`2083458`](https://github.com/uukuguy/Tidal-Grid/commit/2083458366ed4c5d2a44f5bc27105aad5f7181dd)。[浏览器实测](validation/dispatch-browser.json)验证公开路径下 42 个文件与本地构建逐字节相同。离线单页为 24,721,714 B，SHA-256 为 `9399b715a4f4d5a965d5d68aa788971197bcd966c9d8383e39de7c3e07522f36`。分包版 HTML、CSS 和 JavaScript（含 Worker）的 gzip 估算为 465,908 B。28 张 WebP 均原样发布。

本次匿名 Chromium 冷启动访问 10 个响应，含默认高清地形的响应体共 1,484,899 B。首帧绘制 0.68 秒，单步键可用 6.49 秒，高清就绪 8.01 秒。重开后 9 个静态文件命中缓存。计时取自单台云端设备上与其他测试并行的一次访问，只供复现时参考。

升级前后在原域名复用同一个隔离测试档案。验证两局历史、最近班次指针与两份草案，云港「海湾保供」仍在 19:30:45，方案 B 保留 238 MW。中英文各导出一次，业务记录与升级前相同。旧档中的席位名称按显示语言呈现，玩家票号、备注和原始记录不改写。[胜负与读档验收](VALIDATION.md#任务判定与旧档验收)

### 双语版上线记录

此前双语版构建的离线单页为 24,688,588 B，运行 `sha256sum release/index.html` 应得 `b3f4ec58bce9ebc2caba0bec71164378408944e914108164ada3971b033d02e8`。分包版 HTML、CSS 与 JavaScript 含 Worker 的 gzip 估算为 455,239 B。高清图沿用 28 个字节一致的 WebP 文件。校验方法见[双语验收记录](VALIDATION.md#双语增量验收)。

2026-12-26 从 [`8c615fc`](https://github.com/uukuguy/Tidal-Grid/commit/8c615fc81d2752a6417c030b9f28f0334da78fc5) 构建并切换原试玩域名。[匿名 Chromium 验收记录](validation/bilingual-browser.json)列出 42 个与本地构建逐字节匹配的文件。另用独立浏览器档案打开中文、英文和英文应急入口，检查语言偏好、雪原阶段目标和 GitHub 链接。

本次冷启动含经营区高清图在内共 10 个响应体，按 `encodedBodySize` 合计 1,473,867 B。首帧绘制用时 0.91 秒，单步键在 4.09 秒时可用，高清地形在 5.02 秒时就绪。关闭页面后重访，9 个静态资源命中浏览器缓存。这是一台云端设备的一次观测，实际体验取决于网络和设备。

在切换窄屏修复版本前，独立测试档案保存了总调度席和云港两局。切换后重开同一浏览器，云港时钟仍为 19:30:45，方案 B 仍含 238 MW 草案。核对两次导出的班次、最近进度指针和各席位数据，切换语言后再次导出，三份业务数据一致。测试全程使用合成数据。

在原站用两种界面语言分别复核 19 种触控视口，经营区总览和 5 万母线全网图的地图控件均可点击。390 × 844 模拟触屏下，在全网图上打开演练中心，静置 61.1 秒采集的 46 张画面逐像素相同。应急挑战、故障编排、阶段目标和调度指令也通过了静置与窗口切换检查。

## 首版上线记录（双语更新前）

[应急挑战直达](https://grid-dispatch-simulation-cockpit.vercel.app/?view=emergency)会打开选题窗，保留原有演练，随后从地址栏移除打开面板的参数。取消选题可回原局。

首个公开测试版于 2026-12-26 用 Vercel CLI 构建，含弹窗稳定性修复的应用提交为 [`51ea6b6`](https://github.com/uukuguy/Tidal-Grid/commit/51ea6b6f6aa574a329511840e072d8ee190b6703)。先暂缓分配域名，核对入口、计算线程、主脚本、样式和三组地图，再切换原生产域名。切换后，匿名访问 `/`、`/index.html` 和 `/?view=emergency` 都返回 200，三个响应解压后相同。[42 个公开文件](validation/public-assets.json)均与该提交的本地构建逐字节相同。首屏 HTML、CSS 与 JavaScript 含 Worker 的 gzip 估算为 385,143 B，另按需下载 WebP 和字体。离线 HTML 为 24,524,761 B。

[匿名浏览器实测](validation/public-browser.json)在新建的 Chromium 配置中，首班含经营区高清图共 10 个响应，按 `encodedBodySize` 统计为 1,405,861 B，比原站整包 17,717,918 B 少 92.1%。同一配置关页后再访问，9 个静态资源的 `transferSize` 为 0，HTML 重新验证。记录含当次浏览器计时，受网络和本机并发计算影响。

该历史版本离线下载的 SHA-256 为 `77579d6d078e895d95827c7ced4da24e1b304a53fad1f74db291d21af9c62dd0`。在仓库根目录执行 `sha256sum release/index.html` 可核对文件。

该历史版本的 HTML 引用了 `index-DnOGGBMw.js` 和 `style-DG0BO1cm.css`。Worker 为 `local.worker-PUKJdr9J.js`。后续版本的文件名会改变。Git 推送是否自动发布取决于项目的 Git 集成和生产分支设置。

[演练中心顶部](images/challenge-entry.webp)有席位任务、应急挑战和故障编排。打开[应急挑战](images/challenges.webp)能看到 9 个独立场景。公开地址的 1440 像素视口核对了 5 万母线、回到原局、云港阶段目标与存档导出。1280 和 390 像素视口从简介接管「极夜山口」，核对了雪原地图。左下角的切换仅列当前席位。长期开着页面时可先暂停并等待存档，再强制刷新。保留站点存储。

## 从 GitHub 部署

1. 在试玩版项目的 Git 设置中核对关联仓库 `uukuguy/Tidal-Grid`。选择含 [vercel.json](../vercel.json) 的 `main` 分支作为生产分支。发布前可用 `work` 预览。
2. 根目录选仓库根目录 `./`，框架用 Vite，Node.js 选 24.x。保留仓库中的命令和输出目录。项目若有原先的手动覆盖，先对照下表。
3. 部署后打开站点根路径 `/`。首次进入应显示“潮境 · 试玩版”的线路动画，然后进入“瀚海互联经营区 · 跨区驰援”，时钟暂停在 19∶30∶00。检查区域电网、单步、复盘档案和重新打开后的进度。
4. 为长期游玩保留同一个生产域名。预览地址、生产地址、独立域名和本地文件各有自己的存档空间。换地址前请在旧地址的 **复盘档案 → 导出备份** 下载 JSON，再在新地址 **导入备份**。重复的班次会保留原记录。

| 项目 | 值 |
| --- | --- |
| Install Command | `npm ci --include=dev --no-audit --no-fund` |
| Build Command | `npm run build:vercel` |
| Output Directory | `dist-vercel` |
| 环境变量、启动服务 | 均无需配置。请勿提供内网地址、真实数据或密钥 |
| 线上入口 | `/` 或 `/index.html`，所有资源均为同源相对地址 |

`release/index.html` 供下载后双击运行，内嵌所有地形。`dist/` 则搭配本地 Node 服务。误用这两个目录发布会导致首屏过大或找不到 `/api`。

## 加载和缓存

- HTML 自带启动图形和关键样式。线路脉冲、中心光环与三段指示分别伴随界面下载、仿真引擎启动和初始潮流计算或历史恢复。等待较久时会显示重新载入入口。系统开启“减少动态效果”时使用静态提示。
- 首班下载经营区地图。区域地图随所选场景获取。挑战列表只读 576 × 384 预览图。主图解码期间可继续操作，等待超过约 0.65 秒会显示加载提示。若下载失败可在原班次重试高清图。首次从区域任务恢复也不需要先加载经营区大图。
- 构建脚本对照源文件校验全部 28 张 WebP。经营区 3120 × 2080，云港 3900 × 2600，其余七区 2730 × 1820。Vercel 发布过程无需重新采样，也无需额外图片优化服务。
- HTML 每次访问重新验证，带内容哈希的 `/assets/` 文件可在浏览器缓存一年。新构建引用新文件名，浏览器可以沿用未变化的图、字体和脚本。Vercel 按客户端能力协商传输压缩。不要手工替换 JS 为 `.gz` 文件。
- 同一浏览器和站点下用 IndexedDB 保存演练，localStorage 保存座席视角和方案草案。HTTP 缓存命中只影响下载，清除站点存储会删除进度。若浏览器禁止持久存储，界面会提示临时练习。换设备或清理数据前请导出。备份含票号及操作理由，请妥善保管。

| 启动 | 等待高清地形 |
| --- | --- |
| ![启动时的电网动画](images/startup.webp) | ![预览和高清图切换](images/progressive.webp) |

## 发布核对与旧档迁移

可在已构建 `dist-vercel` 的目录中运行[匿名验收](../scripts/published_test.py)。脚本用全新的浏览器环境，访问原站公开文件，无需管理员身份。另见下文 Python 环境安装命令。

```sh
.venv/bin/python scripts/published_test.py https://grid-dispatch-simulation-cockpit.vercel.app/ --match dist-vercel
.venv/bin/python scripts/language_test.py https://grid-dispatch-simulation-cockpit.vercel.app/
.venv/bin/python scripts/outcome_test.py https://grid-dispatch-simulation-cockpit.vercel.app/
DIALOG_HOLD_SECONDS=60 .venv/bin/python scripts/dialog_test.py https://grid-dispatch-simulation-cockpit.vercel.app/
```

- 添加 `--files-only` 跳过浏览器，仅核对文件。若只需验证交互即可去掉 `--match dist-vercel`。本机预览可将网址替换为 `npm run preview:vercel` 打印的回环地址。
- 原地升级验证使用此前发布的 `f1f9ca2` 静态目录作为旧站。执行 `.venv/bin/python scripts/upgrade_test.py 旧版目录/dist-vercel`，在同一回环地址先保存 4 局，再切换到新构建。检查记录、三星、回放分支、方案 B 草案、视角和时标。独立窗口还检查了重复导入跳过已有班次，以及新旧 6 局一起导出。旧局沿用旧规则，另开练习启用当前版本。
- [弹窗静置检查](../scripts/dialog_test.py)也在生产站执行。云港跳闸后依次打开演练中心、阶段目标和调度指令，每个窗口分别核对 4 张相同的静置画面。继续运行时另核对时钟更新、报告和档案的切换。只在独立测试档案中执行，避免影响已有进度。
- [南屿进线](../scripts/feeder_test.py)和[手机工具栏](../scripts/mobile_map_test.py)也接受生产地址作为首个参数。模拟触屏包括 19 种视口。实体设备性能须在对应设备上测试。

## 原生产站与拆包版对照

旧站的 HTML 与 `a15df1b` 的单文件相同。线上虽有 Brotli 压缩，仍需整包下载 17,717,918 B。首个拆包版 `f1f9ca2` 首班 10 个响应体共 1,360,335 B，下降 92.3%。逐项校验生产站的 42 个文件，解压后与该次本地构建一致。生产站首次访问和缓存命中时的时延、CPU 占用差异很大，不宜用单次打开推断固定提速倍数。

下表是同机回环对照。每组 3 次冷启动，使用独立 Chromium 环境，交替测试顺序，所有请求共享带宽，每次请求附加 80 ms。旧站使用当时获取的原始 Brotli 响应体，拆包版使用本机 Brotli 级别 5 与原始 WebP、字体。计时均从导航开始，取各项中位数。可操作以单步键可用为准，高清以经营区 3120 像素宽原图解码为准。[分次记录](validation/launch.json)

| 带宽 | 首次绘制，旧 / 新 | 可操作，旧 / 新 | 高清，旧 / 新 |
| --- | ---: | ---: | ---: |
| 2 Mbps | 71.32 / 0.38 秒 | 74.33 / 4.72 秒 | 75.04 / 6.82 秒 |
| 10 Mbps | 14.91 / 0.49 秒 | 17.31 / 3.80 秒 | 18.18 / 5.31 秒 |
| 50 Mbps | 3.62 / 0.62 秒 | 6.04 / 3.89 秒 | 6.67 / 5.07 秒 |

## 本地传输实测

[公测版 51ea6b6](validation/hosted-beta.json) 在 2 Mbps 共享带宽、每个请求额外 80 ms 条件下，首次总调度席下载 1,388,179 B。展开九张挑战卡新增 655,566 B，进入云港新增 3,576,658 B，再次进入云港只传输 5,870 B 的 HTML。测试保留了总调度席和云港两局、两处时钟和方案 B 草案，还核对了高清地形及计算线程分别遇到一次 HTTP 503 后的恢复。该次同时运行其他浏览器测试，耗时包含资源争用。

### 首次拆包时的对照

拆包版 `f1f9ca2` 的另一组 Chromium 冷启动，所有请求共享 2 Mbps，每次请求增加 80 ms 等待。场景顺序会影响缓存命中。该组数据只统计各阶段新增的下载。

| 阶段 | 下载量 | 实际内容 |
| --- | ---: | --- |
| 首次进入总调度席 | 1,346,771 B | HTML、主脚本、样式、Worker、字体、经营区预览和高清地形 |
| 展开九张应急挑战 | 655,566 B | 新增八张区域预览，经营区预览已缓存 |
| 接管云港 | 3,576,658 B | 云港高清图与选中设备图 |
| 关页后重新进入云港 | 5,654 B | 只请求 HTML，浏览器复用其余资源 |

同版本离线文件为 24,197,610 B。若把整份 HTML 以同样的 gzip 6 压缩，响应体约 17.87 MB。按上述路径首次进入总调度席节省约 92.5% 的传输量。所有区域电网地图仍保存在部署目录中。

在这次限速实测中，首次绘制约 0.48 秒，总调度席操作界面约 6.2 秒，经营区高清图约 7.0 秒。云港沙盘出现后，约 1.2 秒完成一次 5 秒仿真步进，约 15.9 秒显示高清图。首次绘制时间包含浏览器启动渲染，全部耗时包含运行测试的开销。结果不代表线上承诺。

## 本地复现

```sh
npm ci --include=dev --no-audit --no-fund
npm run build:vercel
npm run preview:vercel -- --host 127.0.0.1
```

在另一个终端可运行浏览器验收。需要 Python 3.12、uv 和 Chromium，`CHROMIUM` 默认是 `/usr/bin/chromium`。脚本自行启动临时回环服务器，不依赖预览进程。

```sh
uv sync --frozen
mkdir -p var
git show a15df1b:release/index.html > var/legacy.html
uv run --frozen python scripts/hosted_test.py --mbps 2 --latency-ms 80 --upgrade-from var/legacy.html --out var/hosted.json
uv run --frozen python scripts/launch_comparison.py var/legacy.html --mbps 10 50 2 --repeat 3 --out var/launch.json
```

历史版文件需有相应 Git 历史。没有旧版时，第一条验收命令可去掉 `--upgrade-from var/legacy.html`，跳过旧档迁移和第二条对照命令。迁移验证会在同一来源先开两个班次并保存未发草案，再替换为新构建，核对时钟、档案、B 方案和备份导出。2 Mbps 下旧 HTML 仅下载就超过 70 秒。脚本按文件大小和带宽给旧站预留下载时间，新站启动检查仍为 60 秒。对照命令默认在本机重压两版 HTML，若另有匹配的原始 Brotli 响应体，可用 `--wire 路径` 校验并复用。不同构建和重压方式会改变字节数。

常规静态验收只提供构建目录内的静态文件，读 `vercel.json` 的缓存头，为 HTML、CSS、JS 使用 gzip 6。限速由所有请求共享，包含 Worker。统计值为响应体字节，未含握手和报文头。脚本还会模拟雪原大图和 Worker 各一次 HTTP 503，验证重试和班次恢复。[首次拆包实测](validation/hosted.json)和[公测版实测](validation/hosted-beta.json)均来自本地 Chromium。线上延迟、缓存命中、Brotli 压缩和玩家 CPU 速度会不同。

## 发布后排查

| 现象 | 检查 |
| --- | --- |
| 看见旧版或缺少演练中心 | 核对生产域名指向的 Git 分支和提交，核对输出目录 |
| HTML 单次传输十几 MB | 检查是否直接发布了单文件，或把分支旧配置带到 Vercel |
| 控制台请求 `/api` 或出现 WebSocket 错误 | 检查是否部署了 `dist` 或自定义了错误的构建命令 |
| 启动画面一直等待 | 检查同源 JS、CSS 和 Worker 能否返回正确 MIME 类型。若配置了 CSP，允许同源 Worker、脚本、字体、图片和项目所需样式。新部署后刷新页面获取最新文件名 |
| 高清图加载失败 | 检查静态文件是否为 WebP。避免把资源的 404 重写成 HTML。网络恢复后点“重试高清” |
| 进度消失 | 回到原域名、浏览器和用户配置，核对浏览器隐私策略，或从先前导出的本地备份恢复 |

# 潮境试玩版验收记录

[操作说明](../README.zh-CN.md) · [内核和恢复](ARCHITECTURE.md) · [指标定义](RULES.md) · [需求](TASK.md)

本记录使用合成输入。数据文件保留每次试验的对象、条件、统计量或逐项结果。命令在仓库根目录执行，输出放入 `var/`，便于与已提交样例比较。时延、墙钟和命令 ID 不要求逐位相同。

## 任务判定与旧档验收

2026-12-26 应用版本 `2083458` 通过 196 项自动化测试。增加安澜的[收支与分支核对](../tests/incidents.test.ts)和[外部交换越限检查](../tests/power.test.ts)后共通过 198 项。另以固定局号 9099 将 204 组可选任务与模型组合分别置于三种初始工况、三个难度，核对 1,836 份预览与 1,836 次实际开局的目标和星级条件。这里验证的是开局一致性。各难度通关可行性的验证范围见下方参考走查记录。

- 在演练中心用中英文分别核对 93 项席位任务和 9 项应急挑战，再检查 13 种布局。生产站的总览与全网图在两种语言下各测试 19 种触控视口。
- [结算走查](../scripts/outcome_test.py)从新档检查首关阈值、提前结束、未评分、同题再练、风险刚好用尽与超时的边界。跳回首次超时的版本，核对失星原因和报告。再走一遍南屿「灯塔熄灭」，验证第二星先点亮、遥测中断清零、重新复稳与自动交班，刷新后仍为三星。另见[实机报告](images/scores.webp)。
- 在 Chromium 上核对静态站和离线单页，Firefox 直接打开本地文件验证。保留既有存储键与任务 ID。核对旧版和上一版的视角、星级、历史、方案草稿、分支与备份去重。另在[原试玩域名](VERCEL.md#当前试玩站)跨发布切换核对业务记录。
- 术语更新只处理界面上的总调度席、区域调度席、片区调度席及相应英文。历史[报告样例](validation/report.json)同步课程的 `kind` 和 `area` 展示文本。历次发布与传输记录中的人工说明也使用当前称谓，原有协议字段、数值及测量路径保留。

```sh
npm test
ALL_BRIEFINGS=1 ./node_modules/.bin/tsx --test tests/workbook.test.ts
.venv/bin/python scripts/outcome_test.py http://127.0.0.1:4173/
.venv/bin/python scripts/outcome_test.py offline
BROWSER=firefox .venv/bin/python scripts/outcome_test.py file
```

## 双语增量验收

2026-12-26 在 `npm run build` 和 `npm run build:vercel` 两条路径验证中英文切换。`npm test` 通过 185 项。校验 102 个任务的英文文案、11 个模型中的设备别名和 1,836 组开局预览。翻译后阶段目标、星级要求的数值均与引擎输出一致。

[浏览器脚本](../scripts/language_test.py)从新建配置起步，核对 GitHub 链接目标、安全属性和启动时无 GitHub 请求。在经营区总览 Canvas、雪原阶段目标、振荡回放、A/B 方案对比、核令、存档和报告中切换语言。断言 5 万母线图标签重绘、回放时刻不变、方案曲线路径不变、档案业务内容不变，玩家填写的中文理由仍按原文显示。已验证 Chromium 静态版与断网单页，以及 Firefox 直接打开本地文件。[旧档升级](../scripts/upgrade_test.py)另在同一来源切换历史版与新版，核对草案、星级、视角、历史回放、分支与重复导入。

```sh
npm run preview:vercel -- --host 127.0.0.1 --port 4173 --strictPort
# 在另一终端从仓库根目录运行
.venv/bin/python scripts/language_test.py http://127.0.0.1:4173/
.venv/bin/python scripts/language_test.py offline
BROWSER=firefox .venv/bin/python scripts/language_test.py file
.venv/bin/python scripts/briefing_test.py http://127.0.0.1:4173/
TRIAL_LANGUAGE=en .venv/bin/python scripts/briefing_test.py http://127.0.0.1:4173/
TRIAL_LANGUAGE=en .venv/bin/python scripts/mobile_map_test.py http://127.0.0.1:4173/
```

## 从启动到回放

2026-12-25 至 26 日在 Linux、Node.js 24.22.3、Python 3.12、Chromium 与 Firefox 上执行。`npm run build`、`npm run build:vercel` 均通过，`npm test` 182 项通过，跳过 0 项。`npm run import -- demo lab` 导入 9 母线、12 交流支路快照，初始有功平衡残差绝对值低于 1e-9 MW。

另取公测源码的干净归档，在同平台上使用预先填充的 npm 缓存执行 `npm ci --offline`。设置 `npm_config_offline=true`，重新构建服务版、单页版和静态版，逐文件比较 `dist/`、`release/index.html` 和 `dist-vercel/`，与原构建的内容一致。同一归档用预先准备的 uv 缓存执行 `uv sync --offline --frozen --extra planning`，安装 67 个包，核对过 pandapower 3.5.6、PyPSA 1.2.4、HiGHS 1.16.1 和 Playwright 1.66.1。目标内网仍需按现场安装条件复验。

1. 从默认的总调度席切换至云港区域调度席，推进至 45 秒线路故障，检查两端跳闸、潮流和告警，确认告警。
2. 对港城备用线末端拟票、预演、签发。核对 2 秒延时后实际位置和负载变化。调低 G2 目标，确认实际值按爬坡变化。
3. 55 秒结束，浏览器核对三条回执、10 秒热越限、操作前后差异、规则证据、导出的 JSON 和回放定位。安全 94、合规 100、效率 98。因未发生失供，恢复项为空。
4. 从历史帧另开分支，继续核对简化 AGC、失供场景、5 万母线全图和区域电网下钻。静态版 Chromium 和真实 `file://` 下的 Firefox 均通过扩展脚本，无脚本异常。
5. 另按 [API 示例](API.md) 在服务端留档并重新计算，55 秒班次的 20 帧、77 秒班次的 25 帧和 205 秒班次的 57 帧均一致。历史播放读保存的结果，复算独立执行事件。

[双母线转供样例报告](validation/report.json)在云港模型运行 360 秒，安全 96、合规 100、恢复 100、效率 69。因仍有未取证事项，结论为“部分可评价”。

## 需求与检查对应关系

| 关注点 | 已执行的检查或记录 |
| --- | --- |
| 初态、拓扑、端开断、母联、平衡与孤岛 | [潮流测试](../tests/power.test.ts)、[独立参照](validation/pandapower.json)、[快照验证](../tests/source.test.ts) |
| 延迟、爬坡、AGC 饱和、幂等、过期版本、同刻顺序、无人值守、异常停止 | [会话测试](../tests/episode.test.ts) |
| 天气、固定随机流、脚本、故障编排与共同原因 | [天气](../tests/weather.test.ts)、[事件](../tests/program.test.ts)、[场景生成器](../engine/scenario.ts) |
| 失供积分、未知、时序证据、未评估项、成绩与难度 | [演练](../tests/mission.test.ts)、[难度](../tests/difficulty.test.ts)、[应急](../tests/incidents.test.ts) |
| 考试隔离、教员授权、复核、重启、分支和多会话 | [API](../tests/api.test.ts)、[会话](../tests/episode.test.ts)、[复现](../tests/reproduce.test.ts) |
| 总调度席与区域调度席权限、全网导航、A/B 方案、备份和历史迁移 | [目录](../tests/directory.test.ts)、[全图](../tests/atlas.test.ts)、[拟令](../tests/planning.test.ts)、[存档](../tests/portable.test.ts)、[升级](../scripts/hosted_test.py) |
| 机端调压、无功限幅、延时和电压目标草案 | [内核](../tests/regulation.test.ts)、[调压操作](../scripts/voltage_test.py) |
| 演练选择、目标与开局一致、移动端进线和旧版进度 | [目录与目标](../tests/workbook.test.ts)、[任务简介](../scripts/briefing_test.py)、[全网控件](../scripts/mobile_map_test.py)、[南屿进线](../scripts/feeder_test.py)、[同源换版](../scripts/upgrade_test.py) |
| 低频传播、观测、辨源和测量 | [振荡](OSCILLATIONS.md)、[波形](../tests/swing.test.ts)、[测点](../tests/oscGrid.test.ts)、[辨源](../tests/hunt.test.ts) |
| 单文件离线、浏览器闭环、缓存和部署 | [浏览器](../scripts/browser_test.py)、[布局](../scripts/layout_test.py)、[传输与故障重试](VERCEL.md) |

## 课程可达性

- [标准班](validation/courses.json)覆盖 93 个席位任务和 9 个应急挑战。[八区互联](validation/joint.json)另对 88 个区域专属、共训和综合处置任务逐项跑完。脚本使用允许的命令、真实延时和相同的公开状态机。逐项检查回执、全程电气覆盖、已确认违规和交班结果。
- 固定晚高峰，种子 20261224。[跟班](validation/training/guided.json)、[标准](validation/training/standard.json)、[极限](validation/training/expert.json)各 102 项。另跑[极限种子 9099](validation/training/expert-9099.json)。四组共 408 局，每局都达到三星并逐项核验步骤、指令预算、风险和追加扰动。标准与跟班每题 7 至 11 项阶段目标，极限每题 9 至 13 项。
- 八区互联极限档在[局号 20261224](validation/training/joint-expert.json)和[局号 9099](validation/training/joint-expert-9099.json)各跑 88 局，176 局都完成全部阶段并取得三星，每局包含 9 至 13 项阶段目标。逐题记录追加跳闸的线路、复稳时长、用令数、风险累计与轨迹安全评分。
- 同一局号可以在两种模型上产生不同的潮流约束。以“雷暴过境”为例，云港在八区互联中须同时守住本地设备和 340 MW 受入断面。极限档局号 20261224 和 9099 对应不同的故障组合。最初直接套用区域电网出力分配，前一局累计风险达 89 秒，超出 75 秒的上限。保持原评分与故障脚本，重新分配本地水电、火电出力，两局均使用 10 令完成 9 个阶段，分别累计风险 61 秒和 42 秒。
- 例如云港区域电网单独运行的极限档局号 9099，“雷暴过境”完成了所有练习目标，轨迹安全得分仍只有 23。请结合越限时长、失供电量、未验证区间和人工复核项阅读，不能仅按星数判断处置质量。
- 上述结果只能证明在已测工况和种子下存在可行路径。脚本能读场景以便构造复现实验，未随学员页面分发。三星为练习成就，安全分按轨迹单独计算。未逐一证明其他随机种子、所有工况或自由编排场景可恢复。

## 试玩界面专项

- 仓库更名为 `Tidal-Grid` 前，用独立 Chromium 配置在[试玩站](https://grid-dispatch-simulation-cockpit.vercel.app/)保存总调度席「跨区驰援」和云港「海湾保供」两局，关闭浏览器。更名后用同一配置重开原地址，首页直接返回 200。两局时钟分别恢复到 19:30:05 和 19:30:35，云港方案 B 保留了未下发的 245 MW 草案。前后两次导出备份的 `record` 内容一致，两个班次 ID 均未改变。重新构建的 42 个文件与线上试玩版逐字节一致。
- 任务与可用模型共 204 种搭配，含校核用例。逐一组合 3 种工况和 3 档难度，使用局号 9099 独立开局 1,836 次。逐项比对开局前的阶段编号、文字、顺序、三星要求与开局后任务，全部一致。这项检查只核对开局，不计入上面的通关记录。
- [弹窗稳定性](../scripts/dialog_test.py)在 Chromium 和离线 Firefox 中开启系统动效，触发云港线路跳闸。在演练中心、阶段目标和调度指令分别停留，等待字体和图片就绪，每个窗口连续取 4 张全屏截图，同一组内像素一致。运行中打开调度指令，时钟继续推进。核对搜索、确认交班进报告及档案进报告时，逐帧没有露出无弹窗的底图。手机宽度下首次显示已定位到当前任务，按 Esc 逐层返回。
- 在[公开试玩](https://grid-dispatch-simulation-cockpit.vercel.app/)上使用 390 × 844 模拟触屏，先按 `G` 打开 5 万母线全网图，再进演练中心。静置 60.4 秒，34 张截图相同。3,176 次动画帧回调中，弹窗始终可见，位置和尺寸不变。另切到应急挑战和故障编排，每个面板 4 张截图组内一致。仅在等待界面稳定后比较静止像素，运行时量测、等待提示和振荡实验仍可更新。
- 对 24 个实际渲染状态检查浮标、设备节点、告警与视图控件的遮挡，覆盖八区、经营区总览、送受断面和下钻。手机另对总览和全网各测 19 种视口，核对控件触达和视图切换。
- 用触控 Chromium 在中文、英文下各选择 93 项席位任务和 9 项应急挑战，打开每个阶段目标窗口。英文检查还覆盖卡片、简介和阶段目标中的可访问标签。按 13 种尺寸复核任务列表、应急卡片和左下角的切换任务，包括 320 × 568 竖屏及 500 × 320 横屏。检查总调度席入口、区域调度席按钮、窗口标题和卡片文字有无遮挡。窗口可滚到最后一个阶段和第三颗星，保留操作按钮。白障封关标准档展示 11 项，极限档 13 项。标准档从窗口直接开局后，与局内简报的顺序和文字逐项一致。
- 南屿开局核对 2,816 条母线、2,949 条支路和 130 条进线。只看骨干时有 13 条母线。选中下级母线和支路都能跟踪至主变，单电压筛选时跨电压进线消失。推进到 40 秒见 L107 跳闸，离岛医院下级母线失电。
- 云港 G1 在机端目标 1.025 pu 时改发 1.032 pu，2 秒后核对回执与实测。分别在 6 种尺寸点击测试主控区，另从调度指令面板拟定 1.028 pu 的草案并在刷新后核对。所有移动端结论来自桌面浏览器模拟的视口与触控，未覆盖实体 iOS 和 Android 设备。

## 数值校核

[pandapower 3.5.6 对照](validation/pandapower.json)覆盖 11 个模型的初态、单端分闸、跳闸、转供、调整出力，共 55 个工况。对云港、经营区、片区调度席和校核网另做 4 次机端电压调整，合计 59 个工况。按有效设备逐项对照，全部通过。

| 量 | 最大绝对差 | 校核容差 |
| --- | ---: | ---: |
| 母线电压 pu | 6.02e-10 | 1e-6 |
| 支路有功 MW | 9.78e-7 | 1e-4 |
| 支路无功 Mvar | 1.29e-6 | 1e-4 |
| 负载率百分点 | 4.75e-7 | 1e-3 |
| 平衡有功 MW | 4.96e-7 | 1e-4 |

[PyPSA 与 HiGHS 的单时段例子](validation/plan.json)在 9 母线教学网求有功计划，再送回交流内核校验。最大负载率由 114.79% 降至 97.70%。外部交换在交流解中包含网损。此结果只覆盖给定模型、输入与目标函数。

## 单会话性能

[逐次记录](validation/benchmark.json)使用 Intel Xeon Platinum 8573C，容器限额 4 核、32 GiB，Linux x64。Fastify、回环 HTTP、SQLite WAL、WebSocket。每个模型交替分合指定备用线末端 20 次，每次推进 2 仿真秒。核对同版本回执、实际分合位、潮流变化和功率平衡。P95 取排序后第 19 个样本，单位均为毫秒。

| 模型 | 母线 / 交流支路 | 开关 / 机组 | 首次观测 | 最后一轮 AC P95 | 推进到推送 P95 | 发令到推送 P95 |
| --- | --- | --- | ---: | ---: | ---: | ---: |
| 校核 | 9 / 12 | 21 / 3 | 79.7 | 0.4 | 30.8 | 59.8 |
| 临海 | 180 / 210 | 363 / 3 | 177.9 | 6.1 | 29.7 | 42.7 |
| 星岚 | 12,000 / 20,298 | 39,918 / 3 | 273.2 | 47.9 | 234.8 | 247.4 |
| 总调度席 | 50,000 / 59,994 | 117,922 / 30 | 1,456.1 | 228.8 | 777.9 | 832.1 |

互联模型另有 2 条定功率直流。发令到推送含命令受理、推进、计算和持久化，不含浏览器绘制和等待用户点击的时间。进程启动分项为模块载入 1,119.9 ms、监听 215.3 ms、首次目录 1,914.4 ms。首次观测在服务就绪后单独计时。本机结果达到单会话的 2 秒工程目标。实际内网硬件、多会话并发、远程网络、复杂保护与 N-1 尚未测量。

[分层目录测试](validation/directory.json)单独生成 6 个经营区、36 个区域、432 个片区、17,280 站、1,105,920 母线，使用内存 SQLite。预热 50 次后各测 1,000 次，路径定位 P95 1.19 ms、每页 32 项 P95 1.50 ms。只测索引和查询。试玩仍为 8 个区域电网，最大交流工况 50,000 母线。

## 本地复现

```sh
mkdir -p var
npm ci
npm run build
npm run build:vercel
npm test
ALL_BRIEFINGS=1 node_modules/.bin/tsx --test --test-name-pattern pre-launch tests/workbook.test.ts
npm run import -- demo lab
npm run --silent bench > var/bench.json
npm run --silent drill -- section harbor > var/section.json
npm run --silent drill -- --verify > var/courses.json
npm run --silent drill -- --joint > var/joint.json
for tier in guided standard expert
do
  node_modules/.bin/tsx scripts/tier_check.ts "$tier" > "var/$tier.json"
done
node_modules/.bin/tsx scripts/tier_check.ts expert 9099 > var/expert-9099.json
JOINT=1 node_modules/.bin/tsx scripts/tier_check.ts expert 20261224 > var/joint-expert.json
JOINT=1 node_modules/.bin/tsx scripts/tier_check.ts expert 9099 > var/joint-expert-9099.json
node_modules/.bin/tsx scripts/region_benchmark.ts > var/directory.json
```

联算命令可以在局号后追加一个或多个课程 ID，例如 `storm`。省略课程 ID 时核验全部 88 题。`npm run --silent drill -- --joint whiteout glacier` 单独复核雪原的两项综合处置。5 万母线的批量计算建议顺序执行，CPU 争用可能触发求解器超时。

校核工具使用锁定的 Python 3.12 环境。设置 `CHROMIUM` 可选择已安装的 Chromium，默认 `/usr/bin/chromium`。Firefox 使用对应 Playwright 发行版。浏览器和 Python 依赖可在外网准备后随离线包转运。

```sh
uv sync --frozen --extra planning
.venv/bin/ruff check scripts
export OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1 MKL_NUM_THREADS=1
.venv/bin/python scripts/check_reference.py --all --out var/ref.json
.venv/bin/python scripts/plan.py > var/plan.json
.venv/bin/playwright install firefox
.venv/bin/python scripts/browser_test.py file --browser firefox --extended --images var/firefox
SHOTS=var/dialog-firefox .venv/bin/python scripts/dialog_test.py file
DIALOG_HOLD_SECONDS=60 SHOTS=var/dialog-phone .venv/bin/python scripts/dialog_test.py offline
.venv/bin/python scripts/browser_test.py offline --extended --images var/chromium
.venv/bin/python scripts/layout_test.py
for name in mobile_map briefing feeder voltage navigation emergency difficulty program province network deck redispatch hunt swing resume backup dialog
do
  .venv/bin/python "scripts/${name}_test.py" offline || exit 1
done
```

使用 `npm start` 或 `npm run preview:vercel` 后，另开终端用实际站点 URL 替代 `browser_test.py` 的 `offline` 参数。[静态启动与带宽测试](VERCEL.md)另列冷启动、缓存、升级和减速条件。目标内网仍需按[内网部署](ARCHITECTURE.md#内网部署)独立演练安装、启动、身份、恢复和导出。

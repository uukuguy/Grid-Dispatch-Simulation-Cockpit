<p align="center"><a href="README.md">English</a>　·　<strong>简体中文</strong></p>

<a href="https://grid-dispatch-simulation-cockpit.vercel.app/?lang=zh"><img width="100%" src="docs/images/cover-zh.webp" alt="潮境 · 电网调度模拟驾驶舱 · 首次公测试玩版。云港湾枢线于 19:30:45 跳闸。"></a>

<p align="center">
  <strong><a href="https://grid-dispatch-simulation-cockpit.vercel.app/?lang=zh">在线试玩</a></strong>　/　
  <a href="https://grid-dispatch-simulation-cockpit.vercel.app/?lang=zh&view=emergency">直达应急挑战</a>　/　
  <a href="https://github.com/uukuguy/Tidal-Grid/raw/refs/heads/main/release/index.html">下载离线单页版</a>
</p>

# 潮境 · 电网调度模拟驾驶舱

19:30:45，云港湾枢线两端跳闸，另外两条线路已经过载。港城备用线一端带电，海湾电厂能降出力，但机组爬坡需要时间。**你的第一道指令发给谁？**

坐上总调度席，协调八区之间的支援。也可以接手一个区域电网，从告警一路查到失电的母线。调度指令有执行回执。交班后可以回到下令的那一秒，试试另一种处置顺序。

**首个公开测试版** · 单人演练 · 简体中文与英文 · 合成教学数据 · 无需注册

[![瀚海互联经营区总览，八区的送受电方向与重点通道](docs/images/national.webp)](https://grid-dispatch-simulation-cockpit.vercel.app/?lang=zh)

在顶部工具栏或打开的弹窗中点 **EN** 或 **中文**，地图、图表和任务简介会同步切换。浏览器会记住语言选择。点 **GitHub** 图标，可在新标签页打开 [Tidal-Grid 仓库](https://github.com/uukuguy/Tidal-Grid)。

## 第一次接班

首次打开进入 **总调度席 · 跨区驰援**，时钟停在晚高峰 19:30:00。下方是主控区，右侧查看设备、量测和告警。**一个班次就是一局演练**，从载入任务开始，到交班或提前结束为止。下次打开会优先恢复上次的班次。

| 想做什么 | 从哪里开始 |
| --- | --- |
| 在总调度席查看某个区域 | 点地图上的区域名称，或从 **选择区域** 进入。可以查交换功率、站点和馈线，本班任务与时钟保持不变。 |
| 接手区域任务 | 进入 **演练中心 → 席位任务**，选区域、选任务。**区域专项** 单独计算所选区域。**八区互联** 在 5 万母线模型中联算，操作权限限定在本区，可以查看操作对其他七区的影响。 |
| 比较两个处置方案 | 暂停后从地图选设备，也可把一座可调电厂拖到另一座，拟定等量出力转移。A、B 两案各能排四条指令，最多推演 30 秒，核对后逐条签发。推演不会提前揭示未来故障。 |
| 直接处理险情 | 进入 [**应急挑战**](https://grid-dispatch-simulation-cockpit.vercel.app/?lang=zh&view=emergency)，查看风险和用令限制，选择难度、局号，再点 **接管现场**。只打开链接可随时返回原局。 |

### 第一关怎样通关

点击地图下方的 [**三星通关条件**](docs/images/guide.webp)，随时核对还差什么。以标准档、晚高峰的「跨区驰援」为例，**倒计时归零时集齐三星才算通关**。

| 星 | 本关的判定 |
| --- | --- |
| 及时响应 | 从首个告警出现开始计时，60 秒内确认。确认告警后，还要下达能改变运行状态的指令。 |
| 保持稳定 | 云港 G1、G2、G3 的实际总出力比开局增加至少 **180 MW**，交流受入断面功率绝对值不超过 **340 MW**。有效调度生效后，全网供电正常、遥测齐全、无越限、无调节缺额、无待执行指令，连续维持 **30 秒**。中断后重新计时。 |
| 到时交班 | 守到 **8 分钟**结束，前两星仍满足，整班累计风险不超过 **90 秒**，没有确认违规或电气状态未知的记录。 |

提前结束或到时缺星都算未通关，已得星仍有记录。点 **查看差距**，可以沿证据回到失星时刻。**同题再练** 会单开一局，保留原始记录。

**三星为什么只有 98 分？** 南屿「灯塔熄灭」这局失供了 2 秒，交班时已全部恢复。安全 98 分、合规 100 分、恢复 100%、效率 98 分。四项分别计分，通关看星级。展开 **评分怎么算** 能看到每一项扣分依据，`—` 表示该项未评分。[判定规则与公式](docs/RULES.md)

[![南屿「灯塔熄灭」三星交班报告，展开失供扣分与首次响应时间](docs/images/scores.webp)](docs/images/clear.webp)

### 开局前先看阶段目标

选中任务卡，在 **任务简介** 的 **阶段目标** 旁点 **查看全部**，就能看到与局内简报一致的逐项要求、达标阈值和三星条件。更换工况、难度或联算范围后，预览随之更新。**返回选择** 会保留当前选择，**载入演练** 会新开一局，原进度留在复盘档案。

<p align="center">
  <a href="docs/images/task-phone.webp"><img width="212" src="docs/images/task-phone.webp" alt="手机选题时固定显示任务简介和关键目标"></a>　
  <a href="docs/images/stages.webp"><img width="570" src="docs/images/stages.webp" alt="白障封关标准档完整的十一项阶段目标和三星条件"></a>
</p>

以雪原区域调度席「白障封关」为例。区域专项晚高峰下，雪峰电厂至少增发 **27 MW**，冰河水电站至少增发 **15 MW**。还要投入雪冰联络、恢复冰湖联络站供电、核实全网状态，再连续复稳 30 秒。标准档共 11 项，极限档增至 13 项。

**复杂度** 描述这道题本身。**跟班、标准、极限** 决定这一局的值守方式和约束。跟班会在首个扰动时暂停，极限会追加跳闸和遥测中断，缩短确认时限，并限制用令。即使最后恢复了供电，整班累计风险仍可能超时。

![雪原区域调度席，光热镜场与山口外送通道](docs/images/snow.webp)

## 总调度席与八区，各有难题

瀚海互联经营区共有 **93 项席位任务、9 个应急挑战**。总调度席 3 项，每区 11 项，临海片区调度席另有 2 项。各区都有 **3 项本区专属、5 项八区共训、3 项综合处置**。

<p align="center">
  <a href="docs/images/regions/harbor-zh.webp"><img width="160" src="docs/images/regions/harbor-zh.webp" alt="云港 · 港城环网 · 2,304 条母线"></a>
  <a href="docs/images/regions/valley-zh.webp"><img width="160" src="docs/images/regions/valley-zh.webp" alt="岚川 · 峡谷水电 · 1,536 条母线"></a>
  <a href="docs/images/regions/plains-zh.webp"><img width="160" src="docs/images/regions/plains-zh.webp" alt="朔原 · 风电汇集 · 4,096 条母线"></a>
  <a href="docs/images/regions/metro-zh.webp"><img width="160" src="docs/images/regions/metro-zh.webp" alt="星岚 · 都市负荷 · 12,000 条母线"></a>
</p>

<p align="center">
  <a href="docs/images/regions/works-zh.webp"><img width="160" src="docs/images/regions/works-zh.webp" alt="安澜 · 工业园区 · 6,144 条母线"></a>
  <a href="docs/images/regions/isles-zh.webp"><img width="160" src="docs/images/regions/isles-zh.webp" alt="南屿 · 跨海电缆 · 2,816 条母线"></a>
  <a href="docs/images/regions/ridge-zh.webp"><img width="160" src="docs/images/regions/ridge-zh.webp" alt="雪原 · 高原外送 · 3,240 条母线"></a>
  <a href="docs/images/regions/flex-zh.webp"><img width="160" src="docs/images/regions/flex-zh.webp" alt="北辰 · 双库调节 · 8,192 条母线"></a>
</p>

*数字为区域电网独立模型的母线数。八区互联使用不同的负荷尺度和馈线划分，不能将八个独立模型的母线数直接相加换算。*

<details>
<summary><strong>展开总调度席、八区与片区调度席任务索引</strong></summary>

五类共训覆盖晚峰平衡、备用接力、双端复电、检修转供和 AGC 联调，按各区的设备、负荷与目标分别设计。综合处置要求应对多次扰动或同时守住多项约束。切换区域时会优先保留当前共训主题或综合处置分类，便于对照。

| 席位 | 专属任务 | 综合处置 | 应急挑战 |
| --- | --- | --- | --- |
| 总调度席 | 跨区驰援、北电入城、北环复联 | — | 东线告急 |
| 云港 | 海湾保供、夜航泊位、海雾封岬 | 备用告急、夏夜复演、雷暴过境 | 港城不眠 |
| 岚川 | 峡谷分流、上库泄洪、冷湖续电 | 峡谷双险、两库错峰、雾锁南峡 | 峡江夜汛 |
| 朔原 | 风口骤静、沙幕吞光、西汇改道 | 风带东移、金沙断面、制氢夜班 | 沙墙压境 |
| 星岚 | 点亮金融城、西城生命线、算力环守夜 | 航站灯火、西城保电、云端迁移 | 午夜急诊 |
| 安澜 | 不停的产线、炉火不熄、空分保压 | 连铸不停、低温空分、错峰复产 | 铁水未冷 |
| 南屿 | 孤岛灯塔、两湾接力、白浪避风 | 潮汐孤城、冷链靠港、海雾绕航 | 灯塔熄灭 |
| 雪原 | 雪线越岭、镜场覆雪、冰河南线 | 白障封关、融冰窗口、雪线落日 | 极夜山口 |
| 北辰 | 双库接力、东湖回路、风停双库起 | 双城换班、库间接棒、长风回潮 | 两城晚峰 |
| 临海片区调度席 | 双母线转供、复电操作票 | — | — |

[查看席位选择窗](docs/images/challenge-entry.webp) · [综合处置配置](data/combined-missions.json) · [应急挑战配置](data/incidents.json)

</details>

[![九个应急挑战，当前选中雪原区域调度席的极夜山口](docs/images/challenges.webp)](https://grid-dispatch-simulation-cockpit.vercel.app/?lang=zh&view=emergency)

## 安澜用电 648 MW，只发了 574 MW，为什么没有掉频？

[**看一页图解 · 故障前后 30 秒**](docs/Anlan-zh-CN.pdf)　/　[English PDF](docs/Anlan-en.pdf)

**还要看联络站。** 安澜「铁水未冷」的 19:30:00 分支里，三台机组发出 574 MW，曲江联络站从外部受入约 78.446 MW。其中 74 MW 补足本区用电，4.446 MW 补偿网损。点顶部的 [**交流潮流收敛**](docs/images/boundary.webp) 可核对外部交换和限额。正值为受入，负值为送出。

| 「铁水未冷」实机回放，单位 MW | 需求 | 失供 | 实际供电 | 本地发电 | 外部交换 | 网损 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| [19:30:00 · 故障前](docs/images/balance.webp) | 648.000 | 0 | 648.000 | 574 | +78.446 | 4.446 |
| [19:30:30 · 主变跳闸，接管现场](docs/images/transfer.webp) | 650.592 | 157.628 | 492.964 | 574 | −78.177 | 2.859 |

跳闸后，钢厂失去供电通道，剩余负荷用不完本地发电，曲江转为外送。**这时缺的是一条能把电送到钢厂的路径。** 比较两帧时都可用「本地发电 + 净受入 = 实际供电 + 网损」核对。

整个同步系统若出现持续的有功缺口，频率会下降。试玩版按准静态交流潮流求解，外网等值节点承担平衡，交换越限会告警。模型不计算这次事故的频率轨迹，潮流收敛也无法证明频率安全。[适用范围与复算](docs/ARCHITECTURE.md#有功平衡与频率)

## 从跨区通道查到一条进线

**重点高亮** 点亮重点通道，其他线路仍然可见。切到 **全部潮流** 可以展开其他通道的读数。按 `G` 进入全网拓扑，查看 **50,000 条母线、59,994 条交流支路和 2 条直流联络**。按 `/` 搜索设备。滚轮或双指缩放，拖动平移。

在南屿「孤岛灯塔」里选中一个环网内的母线，点 **查看进线**，就能沿高亮路径追到上级站。南屿开局有 130 个下级环网，2,816 条母线都接入了电网。推进到第 40 秒，再观察海缆跳闸后离岛医院的供电状态。

<p align="center">
  <a href="docs/images/grid.webp"><img width="594" src="docs/images/grid.webp" alt="五万母线全网拓扑与电压等级图例"></a>　
  <a href="docs/images/inlet-phone.webp"><img width="172" src="docs/images/inlet-phone.webp" alt="手机选中南屿下级主变，沿高亮进线追踪上级站"></a>
</p>

## 在云港处置一次跳闸

进入 **演练中心 → 席位任务 → 云港区域调度席 → 本区专属 → 海湾保供**。选择 **区域专项、标准、晚高峰**，载入演练。

![湾枢线两端跳闸，其他通道显示当前潮流，调度方案位于下方](docs/images/harbor.webp)

### 在跳闸这一刻对比两套方案

暂停在 **19:30:45**。在 **A** 中先拟令合上 L58，再将 G2 的目标设为 244 MW。在 **B** 中保持备用线断开，只将 G2 调至 238 MW。分别点 **推演**，然后点 **对比**，把游标移到 **+14 秒**。实线和虚线显示两种决策下最大负载率的变化。看图时演练时钟仍然暂停。

![推演第 14 秒，方案 A 最大负载率为 111.5%，方案 B 为 115.0%](docs/images/plans.webp)

<details>
<summary><strong>展开前 55 秒的操作示例</strong> · 内含处置提示</summary>

1. 在主控区选择 **单令**。点 **+30s**，再单步三次。**19:30:45** 湾枢线跳闸。点告警，核对两端开关状态，再确认告警。设备仍在故障中。
2. 在本教学场景中选择 **港城备用线 L58**，核对末端分位和闭锁条件。点 **合闸**，填写练习票号 `YG-001` 和理由，先预演，再签发。保留自动推进选项，2 秒后核对实际合位与潮流变化。
3. 点 **海湾电厂 G2**，将有功目标设为 **238 MW**。目标在 **19:30:50** 生效。再单步 5 秒，实际出力从 268 降至 **258 MW**，机组还在爬坡。
4. 可以结束本次短练习，打开 **操作影响** 看指令前后的量测和回执。也可以继续调整至交班，争取三星。回放时选择 **从此练习** 会另开分支，保留原局。

![操作影响对照指令生效前后的设备状态与数值](docs/images/evidence.webp)

这次短练习记录了 10 秒过载。全程没有发生失供，恢复分留空。星数反映练习目标达成情况，安全分会把整局经历的风险算进去。

</details>

| 操作 | 用途 |
| --- | --- |
| 空格、`.` | 运行或暂停、暂停时单步推进 |
| `C` | 打开调度指令，查看当前设备可以下达的操作、控制权和闭锁条件 |
| `G`、`/` | 切换全网拓扑、搜索设备 |
| `O` | 在即时量测练习中打开低频振荡实验 |
| **故障编排** | 最多配置 8 个事件。可叠加或替换跳闸、机组限发、负荷突变、遥测中断、远控闭锁或母联分闸 |

## 看振荡传播，试着找出源头

总调度席和区域调度席都能观察传播。先比较两站的频差，再沿线路检查有功增量。相邻两个同向峰顶相隔 **2 秒**，对应 **0.5 Hz**。用频谱和同频能流方向交叉核对，再决定往哪条支路追。

<a href="docs/images/oscillations.mp4"><picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="docs/images/wave-still.webp">
  <img width="100%" src="docs/images/oscillations.webp" alt="实录的低频振荡从一个区域向外传播，底部显示两站同步波形">
</picture></a>

[完整 16 秒录屏](docs/images/oscillations.mp4) · [量测、辨源与模型精度](docs/OSCILLATIONS.md)

**辨源挑战** 的源头可以藏在馈线深处的带电负荷母线上。逐级查看区域电网、片区和馈线，锁定判断后才会显示源点与源端波纹。实验与调度评分分开运行。

## 保存进度，换设备继续

**老玩家无需迁移存档。** GitHub 仓库更名为 `Tidal-Grid` 后，用原来的浏览器和用户配置打开[原试玩地址](https://grid-dispatch-simulation-cockpit.vercel.app/?lang=zh)即可继续。正式版计划使用 `tidal-grid.vercel.app`，浏览器会分别保存两个站点的数据。

切换语言会保留当前班次、指令草案和手写备注。在线试玩和离线单页版都会在本机保存班次、星级、操作、回放、视角与方案草案。打开 **复盘档案** 可以找回玩过的记录。旧班次沿用旧计星规则，辨源实验的临时波形只保留在当前会话中。

换设备、换浏览器、换域名、移动 HTML 文件或清理站点数据前，请先从 **复盘档案 → 导出备份** 下载 JSON。在新地址点 **导入备份**，等待复算。重复班次保留本机记录。恢复进度需要备份文件，单局评价报告只供查阅。备份含操作票号和理由，需妥善保管。隐私模式或受管浏览器可能禁用持久存储。

## 在本机运行

[离线单页试玩版](https://github.com/uukuguy/Tidal-Grid/raw/refs/heads/main/release/index.html) 约 24.7 MB，包含仿真内核、地形、字体和合成数据。保存完整文件后，用现代桌面浏览器打开即可离线练习。

从源码构建使用 **Node.js 24**，保留开发依赖。美术成品已随仓库提供。

```sh
git clone https://github.com/uukuguy/Tidal-Grid.git
cd Tidal-Grid
npm ci
npm run build:vercel
npm run preview:vercel
```

静态试玩版输出到 `dist-vercel/`，由浏览器 Web Worker 计算，按需下载高清地形。在同一目录执行下列命令，可以构建单页版并启动服务版。

```sh
npm run build
npm start
```

打开 [127.0.0.1:3000](http://127.0.0.1:3000)。服务版使用独立计算线程、SQLite 和 WebSocket，增加教员编排、任务分配、考试与复核。开发时另开终端执行 `npm run dev`，Vite 会将 `/api` 转发到 3000 端口。运行服务需要 `tsx`。

<details>
<summary><strong>配置、自检与故障排查</strong></summary>

- 更名前已通过 HTTPS 克隆仓库的开发者可执行 `git remote set-url origin https://github.com/uukuguy/Tidal-Grid.git` 更新远程地址。
- `HOST` 和 `PORT` 控制监听地址与端口，本机使用默认回环地址即可。`GRID_HOME` 默认指向 `var/`。保护数据库以及首次生成的 `instructor.key`、`admin.key`、`sessions.key`。右上角 **调度席身份** 可登录本机教员或管理员。正式内网部署前需接入统一身份和 HTTPS。
- 如果还是旧页面，请在原生产域名强制刷新，保留站点存储。加载停滞时核对 Worker 权限和图片重试入口，参见[部署排查](docs/VERCEL.md)。
- 无法签发时，检查辖区、操作票、挂牌、远控状态、未执行指令或 AGC 参与情况。求解异常可从回放定位变化，未知量测不能当成零。
- 大电网推进速度受 CPU 和存储性能影响。可降低倍率，按仿真时钟核对进度。

```sh
npm run check
npm test
npm run import -- demo lab
mkdir -p var
npm run --silent drill -- section harbor > var/section.json
npm run --silent drill -- --verify > var/courses.json
npm run --silent drill -- --joint > var/joint.json
npm run --silent reproduce
```

在服务版完成至少一局后再执行 `reproduce`。浏览器验收、Python 3.12、独立数值校核与联算的复现方式见[验收记录](docs/VALIDATION.md)。

</details>

## 仿真与验收

离散事件驱动的准静态交流潮流内核，在电气状态变化后重新核算拓扑与潮流。断路器延时、机组爬坡、简化 AGC、无功限幅、失供和缺测都会留下可供复盘的记录。

- **11 个合成模型** 覆盖 9 母线校核网、180 母线片区电网、八个区域电网和 5 万母线互联电网。使用 pandapower 独立核对 [59 个工况](docs/validation/pandapower.json)，另有 [PyPSA 与 HiGHS 计划计算示例](docs/validation/plan.json)。
- **102 个任务** 均有[参考走查记录](docs/validation/courses.json)。**88 个区域任务** 另有[八区互联记录](docs/validation/joint.json)。这些记录证明已测条件下存在可行路径，换局号或自编故障后结果可能变化。
- 公开版使用合成数据和教学规则。频率稳定、暂态、保护配合和 N−1 安全性未评估。百万母线试验只测目录查询。系统没有生产控制通道。真实电网数据、规程和内网部署需另行校核与验收。

### 技术资料

[架构与恢复](docs/ARCHITECTURE.md) · [API 与内网只读接口](docs/API.md) · [教学规则与评分](docs/RULES.md) · [验证与性能](docs/VALIDATION.md) · [Vercel 部署](docs/VERCEL.md) · [资源盘点与下一阶段](ASSUMPTIONS.md) · [美术源文件](art/README.md) · [原始任务](docs/TASK.md)

<p align="center"><a href="README.md">Read in English</a>　·　<a href="https://grid-dispatch-simulation-cockpit.vercel.app/?lang=zh">进入调度席</a></p>

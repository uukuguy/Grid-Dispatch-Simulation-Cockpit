<p align="center"><strong>English</strong>　·　<a href="README.zh-CN.md">简体中文</a></p>

<a href="https://grid-dispatch-simulation-cockpit.vercel.app/"><img width="100%" src="docs/images/cover-en.webp" alt="Tidal Grid · Public Beta 01. A line trips in Yungang at 19:30:45."></a>

<p align="center">
  <strong><a href="https://grid-dispatch-simulation-cockpit.vercel.app/">Play in your browser</a></strong>　/　
  <a href="https://grid-dispatch-simulation-cockpit.vercel.app/?view=emergency">Open emergency challenges</a>　/　
  <a href="https://github.com/uukuguy/Tidal-Grid/raw/refs/heads/main/release/index.html">Download the offline HTML</a>
</p>

# Tidal Grid · Power Grid Dispatch Simulator

At 19:30:45, both breakers on Yungang’s Bay–Hub line trip. Two other lines are overloaded. A spare circuit is live at one end. The thermal plant can ramp down, but it needs time. **Which order goes first?**

Take the national dispatch desk or run one of eight provinces. Time keeps moving between orders. Replay a switching decision down to the second. A shift is one playthrough, from taking the desk to handing it over or ending early.

**Public Beta 01** · Single player · Chinese interface · Synthetic training data · No account required

[![National dispatch across all eight provinces. Bright paths mark priority corridors.](docs/images/national.webp)](https://grid-dispatch-simulation-cockpit.vercel.app/)

## Start a shift

A new profile opens **跨区驰援** at the national desk, paused at 19:30:00. A returning player resumes the last shift. The control deck is below the map. The panel on the right shows the selected device, measurements and alarms.

| To do this | Use these controls |
| --- | --- |
| Inspect a province during a national mission | Click its name on the map or use **选择省网**. The national assignment and clock stay with you. |
| Take a provincial assignment | Open **演练中心 → 席位任务**, choose a province and pick a mission. **省网专项** runs that province alone. **八省互联** runs the 50,000-bus system with your authority limited to that province. |
| Compare options | Pause and select devices, or drag between controllable plants to propose a balanced output transfer. Stage up to four orders in each of plans **A** and **B**. Preview up to 30 seconds before issuing orders individually. Scheduled surprises stay hidden. |
| Work an incident | Open [**应急挑战**](https://grid-dispatch-simulation-cockpit.vercel.app/?view=emergency). Read the budget, choose a seed, then take over with **接管现场**. Opening the link alone keeps your shift intact. |

### Know the objectives before committing

Select a card. Under **任务简介**, click **查看全部** next to **阶段目标** for the exact checkpoints, limits and requirements for each star. Change difficulty, starting conditions or network scope and the preview updates. **返回选择** keeps the selection. **载入演练** starts a new shift and leaves the old one in the archive.

<p align="center">
  <a href="docs/images/task-phone.webp"><img width="212" src="docs/images/task-phone.webp" alt="Phone-sized task picker showing the Whiteout objectives"></a>　
  <a href="docs/images/stages.webp"><img width="570" src="docs/images/stages.webp" alt="All eleven Whiteout checkpoints and the requirements for each star on Standard"></a>
</p>

In Snowfield’s **白障封关** at the evening peak, two plants must increase output by at least **27 MW** and **15 MW**. Restore the connection, verify supply and hold the grid within limits for 30 seconds. That is part of an eleven-step standard shift. Expert adds two more checks.

**复杂度** describes the scenario. **跟班** (guided), **标准** (standard) and **极限** (expert) change how you play it. Guided pauses at the first disturbance. Expert adds a trip and a telemetry gap, shortens the confirmation window and caps orders. A recovered grid can still miss the risk budget.

![Snowfield’s solar thermal complex and mountain corridor during Whiteout](docs/images/snow.webp)

## Eight provinces, eight different problems

The Hanhai operating area has **93 desk missions** and **nine emergency challenges**. National dispatch has three missions. Each province has three local missions, five shared drills and three combined scenarios. Linhai district adds two switching exercises.

<p align="center">
  <a href="docs/images/regions/harbor-en.webp"><img width="160" src="docs/images/regions/harbor-en.webp" alt="Yungang · 云港 · Port ring · 2,304 buses"></a>
  <a href="docs/images/regions/valley-en.webp"><img width="160" src="docs/images/regions/valley-en.webp" alt="Lanchuan · 岚川 · Hydro valleys · 1,536 buses"></a>
  <a href="docs/images/regions/plains-en.webp"><img width="160" src="docs/images/regions/plains-en.webp" alt="Shuoyuan · 朔原 · Wind farms · 4,096 buses"></a>
  <a href="docs/images/regions/metro-en.webp"><img width="160" src="docs/images/regions/metro-en.webp" alt="Xinglan · 星岚 · City loads · 12,000 buses"></a>
</p>

<p align="center">
  <a href="docs/images/regions/works-en.webp"><img width="160" src="docs/images/regions/works-en.webp" alt="Anlan · 安澜 · Steel mills · 6,144 buses"></a>
  <a href="docs/images/regions/isles-en.webp"><img width="160" src="docs/images/regions/isles-en.webp" alt="Nanyu · 南屿 · Subsea cables · 2,816 buses"></a>
  <a href="docs/images/regions/ridge-en.webp"><img width="160" src="docs/images/regions/ridge-en.webp" alt="Snowfield · 雪原 · Export hub · 3,240 buses"></a>
  <a href="docs/images/regions/flex-en.webp"><img width="160" src="docs/images/regions/flex-en.webp" alt="Beichen · 北辰 · Reservoirs · 8,192 buses"></a>
</p>

*Counts are buses in the standalone provincial models. The interconnected model uses a different load scale and feeder layout.*

<details>
<summary><strong>Find a mission by its Chinese in-game title</strong></summary>

Match each desk to the Chinese name on its province card. **国调** is national dispatch and **临海** is Linhai district.

The five shared themes are peak balancing, reserve replacement, two-ended restoration, maintenance transfers and simplified AGC. Each province uses its own equipment and targets. Combined scenarios put multiple disturbances or constraints on the same desk.

| Desk | Local | Combined | Crisis |
| --- | --- | --- | --- |
| 国调 | 跨区驰援、北电入城、北环复联 | — | 东线告急 |
| 云港 | 海湾保供、夜航泊位、海雾封岬 | 备用告急、夏夜复演、雷暴过境 | 港城不眠 |
| 岚川 | 峡谷分流、上库泄洪、冷湖续电 | 峡谷双险、两库错峰、雾锁南峡 | 峡江夜汛 |
| 朔原 | 风口骤静、沙幕吞光、西汇改道 | 风带东移、金沙断面、制氢夜班 | 沙墙压境 |
| 星岚 | 点亮金融城、西城生命线、算力环守夜 | 航站灯火、西城保电、云端迁移 | 午夜急诊 |
| 安澜 | 不停的产线、炉火不熄、空分保压 | 连铸不停、低温空分、错峰复产 | 铁水未冷 |
| 南屿 | 孤岛灯塔、两湾接力、白浪避风 | 潮汐孤城、冷链靠港、海雾绕航 | 灯塔熄灭 |
| 雪原 | 雪线越岭、镜场覆雪、冰河南线 | 白障封关、融冰窗口、雪线落日 | 极夜山口 |
| 北辰 | 双库接力、东湖回路、风停双库起 | 双城换班、库间接棒、长风回潮 | 两城晚峰 |
| 临海 | 双母线转供、复电操作票 | — | — |

[Browse the desk picker](docs/images/challenge-entry.webp) · [Combined scenarios](data/combined-missions.json) · [Emergency definitions](data/incidents.json)

</details>

[![Nine illustrated emergencies with the Snowfield mountain pass selected](docs/images/challenges.webp)](https://grid-dispatch-simulation-cockpit.vercel.app/?view=emergency)

## Trace a fault to the feeder

**重点高亮** highlights priority corridors while keeping the other routes visible. **全部潮流** adds the remaining readings. Press `G` to see the full topology with **50,000 buses, 59,994 AC branches and two DC links**. Press `/` to find an asset. Zoom with a wheel or pinch, then drag to pan.

In Nanyu, select a bus on a ring and tap **查看进线**. The bright connection leads back to its parent transformer. All 2,816 buses are connected at the start of **孤岛灯塔**. Watch what happens to the hospital feeder when the cable trips at 40 seconds.

<p align="center">
  <a href="docs/images/grid.webp"><img width="594" src="docs/images/grid.webp" alt="The full 50,000-bus graph with AC and DC connections"></a>　
  <a href="docs/images/inlet-phone.webp"><img width="172" src="docs/images/inlet-phone.webp" alt="A highlighted transformer inlet on Nanyu’s mobile topology"></a>
</p>

## Work the Yungang incident

Open **演练中心 → 席位任务 → 云港省调 → 本省专属 → 海湾保供**. When you switch provinces, the picker may keep the previous shared topic or combined category. Choose **省网专项**, **标准** and **晚高峰** for this run.

![Yungang after the Bay–Hub trip, with the two open ends and live readings on other lines](docs/images/harbor.webp)

<details>
<summary><strong>Walk through the first 55 seconds</strong> · contains hints</summary>

1. Switch the lower deck to **单令**. Advance 30 seconds, then step three times. At **19:30:45** select the Bay–Hub alarm, check both ends and acknowledge it. Acknowledgment leaves the equipment out of service.
2. In this synthetic exercise, inspect the far end of spare line **港城备用线 L58**. Check its open position and interlocks. Choose **合闸**, enter training ticket `YG-001` and a reason, then preview and issue the order. With automatic advance enabled, check the closed position two seconds later.
3. Select **海湾电厂 G2** and set **238 MW**. The target takes effect at **19:30:50**. Step five seconds. Actual output has moved from 268 to **258 MW** and is still ramping.
4. End the short exercise to inspect **操作影响**, or continue to handover for stars. In replay, select **从此练习** to branch from that moment. The original record stays available.

![Action receipts with measurements before and after the command](docs/images/evidence.webp)

The short run records 10 seconds of thermal overload. The recovery score is blank because no load was lost. Stars track mission objectives. The safety score measures the whole trajectory.

</details>

| Control | Action |
| --- | --- |
| `Space` · `.` | Run or pause · advance one step when paused |
| `C` | Inspect available orders, authority and interlocks for the selected device |
| `G` · `/` | Toggle full topology · search |
| `O` | Open the oscillation lab in a practice shift with live measurements |
| **故障编排** | Add or replace up to eight events, including trips, derating, load changes, missing telemetry, remote blocks and coupler opening |

## Follow an oscillation

Watch a disturbance travel through the national or provincial network. Compare frequency deviation at two stations with the change in active power on a line. Two successive peaks **2 seconds** apart correspond to **0.5 Hz**. Check the spectrum and same-frequency power direction before picking a source.

<a href="docs/images/oscillations.mp4"><picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="docs/images/wave-still.webp">
  <img width="100%" src="docs/images/oscillations.webp" alt="A recorded teaching signal spreading across eight areas with synchronized waveforms">
</picture></a>

[Full 16-second clip](docs/images/oscillations.mp4) · [Measurement and source-finding guide](docs/OSCILLATIONS.md)

In **辨源挑战** the source can be an energized load bus deep in a feeder. Follow the measured signal down through the regions. Source markers and ripples are hidden until you lock in a choice. The lab runs separately from dispatch scoring.

## Keep your progress

**Returning players** can continue at the [original trial address](https://grid-dispatch-simulation-cockpit.vercel.app/) in the same browser profile. The GitHub rename to `Tidal-Grid` leaves your saves in place. The full release is planned for `tidal-grid.vercel.app`. Browsers keep each site's data separate.

The hosted trial and the single file save shifts, stars, commands, replay history, camera position and drafts in your browser. Open **复盘档案** to return to earlier runs. Older shifts retain their scoring rules. Temporary source-finding traces last only for the open session.

Before changing device, browser, domain or file location, use **复盘档案 → 导出备份**. Import the JSON with **导入备份** at the destination. Duplicate shift IDs keep the local copy. A score report is for review. Use a backup to restore progress. Backups include ticket numbers and reasons. Browser privacy settings can disable persistent storage.

## Run locally

The [offline edition](https://github.com/uukuguy/Tidal-Grid/raw/refs/heads/main/release/index.html) is one 24.5 MB HTML file. Save it and open it in a modern desktop browser. It includes the solver, terrain, fonts and synthetic data.

For source builds, use **Node.js 24** with development dependencies installed. Production art is checked in.

```sh
git clone https://github.com/uukuguy/Tidal-Grid.git
cd Tidal-Grid
npm ci
npm run build:vercel
npm run preview:vercel
```

The static output in `dist-vercel/` runs the solver in a Web Worker and loads full-resolution terrain on demand. For the local service and single-file builds, run the following in the same checkout.

```sh
npm run build
npm start
```

Open [127.0.0.1:3000](http://127.0.0.1:3000). The service uses worker threads, SQLite and WebSockets. It adds instructors, assignment, exams and review. During development, `npm run dev` in another terminal proxies `/api` to port 3000. The service uses `tsx` at runtime.

<details>
<summary><strong>Configuration, verification and troubleshooting</strong></summary>

- If you cloned the project before the rename and use HTTPS, update your remote with `git remote set-url origin https://github.com/uukuguy/Tidal-Grid.git`.
- `HOST` and `PORT` control the listener. Keep the loopback default for local use. `GRID_HOME` defaults to `var/`. Protect the database and the generated `instructor.key`, `admin.key` and `sessions.key`. Use **调度席身份** to sign in locally. Configure organizational identity and HTTPS before internal deployment.
- For an older web build, hard-refresh the original domain and keep site data. If loading stalls, check Worker access, image retry and the [deployment settings](docs/VERCEL.md).
- A disabled order can indicate a local-only device, an authority boundary, a tag, a pending order or AGC participation. If a solve fails, inspect the last change in replay. Unknown readings stay unknown.
- Large networks can advance more slowly than the requested speed. Reduce the multiplier and follow the simulation clock.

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

Run `reproduce` after finishing a service shift. [Full verification](docs/VALIDATION.md) covers browser checks, Python 3.12, independent calculations and the 50,000-bus runs.

</details>

## Simulation and evidence

The discrete-event engine recomputes topology and quasi-static AC power flow after electrical changes. Breaker delays, ramp limits, simplified AGC, reactive limits, interrupted supply and missing measurements feed the replay and evaluation.

- **11 synthetic models** span a 9-bus reference, a 180-bus district, eight provinces and the national network. [59 operating points](docs/validation/pandapower.json) were checked independently against pandapower. [PyPSA and HiGHS](docs/validation/plan.json) provide a separate planning example.
- **102 missions** have [reference runs](docs/validation/courses.json). All **88 provincial assignments** also have [interconnected runs](docs/validation/joint.json). These establish feasible paths for the recorded settings. Different seeds and custom events can change the outcome.
- The public beta uses synthetic data and teaching rules. Frequency stability, transients, protection coordination and N−1 security remain unassessed. The million-bus experiment covers directory lookup only. There is no control path to a live grid. Real data and procedures require independent validation.

### The Longest Night

The wind has dropped in the mountains. Can the port wait half an hour? [Explore the full-game concept](docs/vision/README.md) through five posters, a story and a design proposal in Chinese. The proposed campaign is separate from the playable public beta.

### Technical documentation

The detailed engineering notes are in Chinese.

[Architecture and recovery](docs/ARCHITECTURE.md) · [API and read-only integration](docs/API.md) · [Rules and scoring](docs/RULES.md) · [Validation and benchmarks](docs/VALIDATION.md) · [Vercel delivery](docs/VERCEL.md) · [Assumptions and remaining work](ASSUMPTIONS.md) · [Art sources](art/README.md) · [Original brief](docs/TASK.md)

<p align="center"><a href="README.zh-CN.md">阅读中文版</a>　·　<a href="https://grid-dispatch-simulation-cockpit.vercel.app/">Take the desk</a></p>

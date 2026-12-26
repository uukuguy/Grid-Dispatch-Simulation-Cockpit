# 接口与数据字典

服务版路由见 [server/app.ts](../server/app.ts)，同一工作线程入口见 [engine/runtime.ts](../engine/runtime.ts)。Vercel 静态试玩和离线单文件均在浏览器的专用工作线程中传消息，仿真无需 HTTP 接口。所有版本都只改变演练内部状态。文中的编号、阈值和票号来自合成练习。

## 一个可执行例子

在本机运行 `npm start` 后，另开终端运行下列 Node 24 示例。先取得同一学员 Cookie，随后创建练习，在故障点确认告警，并核对受理与实际合位两个不同的状态。演练时钟按仿真秒运行。

```sh
node --input-type=module <<'JS'
const base = 'http://127.0.0.1:3000/api/'
const first = await fetch(base+'models')
const cookie = first.headers.getSetCookie()[0].split(';')[0]
await first.json()
async function post(path,body) {
  const r=await fetch(base+path,{
    method:'POST',headers:{cookie,'content-type':'application/json'},body:JSON.stringify(body)
  })
  const data=await r.json()
  if (!r.ok) throw Error(data.error)
  return data
}
let o=await post('episodes',{options:{model:'harbor',course:'outage',tier:'standard'}})
const path='episodes/'+o.id+'/'
const advance=seconds=>post(path+'advance',{seconds})
o=await advance(45)
async function act(id,intent,ticket=''){
  const r=await post(path+'actions',{id,version:o.version,intent,ticket,reason:'核对故障和设备状态'})
  o=r.observation
  console.log(r.receipt.status,r.receipt.message)
  if(['rejected','failed'].includes(r.receipt.status)) throw Error(r.receipt.message)
}
await act('check',{kind:'ack',target:'trip:L24'})
await act('tie',{kind:'switch',target:'L58:T',closed:true},'YG-001')
o=await advance(2)
console.log(o.t,o.network.edges.find(e=>e.id==='L58').positions,o.summary.peak)
await act('set',{kind:'generator',target:'G2',mw:238})
o=await advance(30)
console.log(o.t,o.units.find(g=>g.id==='G2').p,o.summary.external)
await post(path+'finish',{})
for(const suffix of ['evaluation','replay?v='+o.version]){
  const response=await fetch(base+path+suffix,{headers:{cookie}})
  if(!response.ok) throw Error(await response.text())
  const data=await response.json()
  console.log(suffix,data.scores??data.summary.peak)
}
JS
```

## 身份与生命周期

首次同源访问会创建签名的学员 Cookie。测试客户端必须保存并复用。带 Origin 的请求要求来源主机与目标 Host 相同。浏览器断连后先读取当前观测，再恢复订阅。服务端连续运行不依赖页面是否打开。

| 方法与路径 | 用途 |
| --- | --- |
| `GET /api/health` | 工作线程可用性、求解器标识、网关变量是否设置 |
| `GET /api/data/status` | 仅管理员，校验配置，不探测真实连通性 |
| `POST /api/login` | `role` 为 `instructor` 或 `admin` 时提交对应 `key`。`learner` 回到原学员会话。特权身份最长 8 小时，进程重启失效 |
| `GET /api/models` | 当前身份、可选模型、快照、公开课程、教学规则、持久化能力 |
| `POST /api/scenarios/generate` | 传 `{options,director?}`，返回私有方案的临时句柄、公开课程和模型。按发起身份管理，内存中最多 64 项 |
| `POST /api/episodes` | 传 `{scenario}` 使用句柄，或传 `{options,director?}` 直接创建。返回首帧可见状态，响应中的 `id` 是会话标识 |
| `GET /api/episodes` | 本人档案。教员、管理员可查其他学员。星级按课程和难度分别汇总 |

`options` 包括 `model`、`snapshot`、`course`、`mode`、`seed`、`tier` 和可选 `program`。默认云港晚高峰，练习种子 20261224。模型、课程要匹配。`tier` 可选 `guided`、`standard`、`expert`。只有教员或管理员能创建考试或提交 `director`。考试种子由服务端生成。

`director` 可配置 `events`、`duration`、`step`、`latency`、`level`、`examinee`、`objective`、`rules`、`allowPause`。`events` 为最多 64 个事件的完整列表。事件为 `{at,type,target,value?}`，其中 `at` 是班次起点后的整数秒。`trip/repair` 退出和释放设备，`open` 分母联，`lock/unlock` 改变远控，`telemetry/restoreTelemetry` 中断和恢复母线遥测。`derate` 为机组可用上限相对额定值的比例，`load` 为 `SYSTEM` 负荷曲线的倍率，范围 0.5–1.5。设备和恢复语义见 [规则说明](RULES.md)。

自编练习只在新建标准练习时使用。下例以初始快照为起点，原任务和原记录保留。`append` 为真时保留该标准任务事件，冲突设备拒绝。`spread` 允许 0–30 秒，在时间边界内对一项事件的起止使用同一随机偏移。最多 8 项，区域调度席限本区。自编不计星。

```json
{
  "options": {
    "model": "harbor", "course": "outage", "mode": "practice",
    "seed": 20261224,
    "program": {
      "append": false, "spread": 0,
      "items": [
        {"type":"trip","target":"L24","at":20,"until":70},
        {"type":"telemetry","target":"B3","at":35,"until":95},
        {"type":"derate","target":"G1","value":0.62,"at":80,"until":120}
      ]
    }
  }
}
```

## 会话操作

下表省略前缀 `/api/episodes/:id/`。动作只允许本人下达。信用主体取服务会话，客户端不用传操作者。教学预演与方案只读取可见的即时练习状态。

| 方法与后缀 | 输入与返回 |
| --- | --- |
| `GET observation`、`GET events` | 最近可见状态、已可见事件序列 |
| `WS stream` | 首条为当前观测，随后发布已保存的更新。只订阅一个会话 |
| `POST actions` | 传完整命令，返回 `{receipt,observation}`。HTTP 成功不表示动作已执行 |
| `POST advance` | `{seconds}`，暂停后前进 1–120 秒，仍逐事件计算 |
| `POST watch` | `{version}`，按 `canWatch` 开放，至多 60 秒，遇新事件、回执或相关状态变化可提前返回 |
| `POST pause`、`POST resume` | `{}` 或 `{speed}`，允许的值由观测 `speeds` 决定 |
| `POST preview` | 一条 `intent`。隔离计算，不能用于考试、延迟量测或已结束会话 |
| `POST study` | `{version,steps}`，1–4 条有序设备意图，比较同一初态未来 30 秒的预测轨迹。确认告警不参与 |
| `POST source-round` | `{version,scope,level}`，等级 1–3，作用域取当前模型标识、`national` 或联合模型内的区域标识 |
| `POST source-view`、`POST source-answer` | 传 `{key,view}` 取下级量测，或 `{key,bus}` 锁定已查看的带电候选母线。见 [振荡说明](OSCILLATIONS.md) |
| `POST finish`、`GET evaluation` | 提前交班传 `{}`，到时自动截断。结束后可获取报告和证据 |
| `GET replay?v=42` | 还原指定版本的观测，学员须先结束 |
| `POST branch` | `{v}`，新练习保留父标识和分支点。`v=0` 从初态重练。考试进行中禁用 |
| `GET truth`、`POST inject` | 仅教员或管理员。分别返回场景/状态/量测真值，或追加一个未发生的事件 |
| `POST review` | 仅教员或管理员，结束后提交 `{v,ruleId,decision,reason}`，追加记录保留原判定 |

错误体使用 `{error}`。格式错误、无权限、资源不存在、版本冲突及结构校验失败分别可能返回 400、403、404、409、422。命令本身被拒绝时看 `receipt.status` 和 `message`。收到过期版本提示应主动重读状态和核对意图。网络重试使用**同一 ID、版本和命令内容**，不要自动创建新的命令。

## 命令、回执与量测

- 命令为 `{id,version,intent,ticket,reason}`。`id` 在单次演练内唯一，最多 80 字符。`version` 是下令时的当前状态版本。票号和理由将作为规则证据。完整字段见 [commands.ts](../engine/commands.ts)。
- 回执包含原命令、操作者 `actor`、提交墙钟 `wall`、提交秒 `at`、计划生效秒 `due`、实际处理秒 `effective`、结果 `status`、说明 `message`、关联版本和 `eventId`。结果可为 `pending`、`executed`、`failed` 或 `rejected`。两个不同版本可能处在同一仿真秒。
- `version/t` 表示当前版本与仿真时刻，`meterVersion/measuredAt` 表示量测版本与量测时刻。延迟量测保留真实时标。`profile/authority/course` 标识模型、控制范围与课程，`phase` 为 paused、running、finished、truncated 或 exception。

| 意图 kind | 字段 | 教学语义 |
| --- | --- | --- |
| switch | target、closed | 线路 ID 加 `:F` 或 `:T` 标明首末端，母联用自身 ID |
| generator | target、mw | 在线机组的有功目标，受上限、爬坡和 AGC 归属约束 |
| voltage | target、pu | 具有 `voltageControl` 的在线机组，目标步长 0.001 pu。受理与执行时都校验范围、供电和调度权限。到期后重算无功和端电压 |
| dc | target、mw | 直流送端目标，非负，受容量、状态和爬坡约束 |
| agc | target 固定为 AGC、enabled、mw、weights | 参与组总出力目标，各机组正权重表示参与 |
| ack | target | 指定尚未确认的告警 ID，例如 `trip:L24` |

| 字段 | 口径 |
| --- | --- |
| `summary` | demand、generation、losses、external、reserve、unserved、important、unknown 均为 MW。external 正值为受入。peak 为最高负载率百分比。minV/maxV 为 pu。valid 为求解与平衡检查结果 |
| `network.buses` | id、name、region、zone、group、kv、demand、critical、vm、angle、supply、missing。功角单位为度，supply 取 0 失电、1 有参考、2 有源岛待核 |
| `network.edges` | kind、from、to、positions、locks、unavailable、p/q、pt/qt、loading。两端分别以流入支路为正，MW/Mvar，loading 为百分数。未知值为 null |
| `units/dc/agc` | p 为实际出力或送端功率，target 为目标，cap 为可用上限，ramp 为 MW/s。AGC 的 tracking 为跟踪残差，shortfall 为分配不足 |
| `units[].voltageControl` | 可选的 `{min,max}` 机端调压范围，单位 pu。用 `voltageTarget ?? vm` 读取设定值，实际电压取对应母线 `vm`，实际无功为机组 `q`，单位 Mvar |
| `sections/zones` | 断面是带方向系数的支路功率和。分区给出需求、失供、未知和最低电压等汇总 |
| `alarms/pending/receipts/logs` | 活动告警、待执行队列、最近回执和事件。告警按 id 和 origin 版本区分每次发生 |
| `mission` | `progress.list` 给出阶段目标、读数、首次达成证据和当前状态。`items` 给出三项练习星条件。`dutyRisk` 记录普通练习整班风险，`budget` 记录应急题风险和用令。`followUp` 与 `aftershock` 仅在相应扰动出现后有值。考试和自编脚本无此字段 |

### 机端调压示例

云港区域电网晚高峰初态中，G1 的调压范围是 0.990 至 1.040 pu。取得本局最新版本后，可向命令端点提交如下意图。示例中的 `version` 仅适用于仍在初始版本的会话。

```json
{"id":"regulate-01","version":0,"intent":{"kind":"voltage","target":"G1","pu":1.032},"ticket":"","reason":"核对水电站无功余量"}
```

查看回执的 `due` 和 `effective`。在机组的 2 秒延时结束后，比较目标、B1 实测电压和机组无功。达到无功上下限后，实测值可以偏离目标。未声明调压范围的机组会拒绝这类命令。

## 大网图层

- `GET search?q=...&zone=...` 按 ID 或名称查找设备。`GET detail?group=...&v=...` 读取指定馈线的同版本量测。`GET topology` 返回静态设备及端点索引。`GET field?v=...` 返回与图层索引对应的二进制显示数据。运行中请求过期帧会返回 409。
- [atlas.ts](../engine/atlas.ts) 定义格式 1。小端 float32 头依次为 `0x544701`、请求版本、量测版本、仿真秒、母线数、支路数、系统负荷倍率、有效标记。每条母线占三个数，依次为电压、相角、供电状态含缺测位 4。每条支路也是三个数，依次为功率、负载率、位置位掩码。首端位 1，末端位 2，退出位 4。末尾包括直流。缺测或不可计算的数值可能为 NaN。
- 二进制只用于绘图。必须核对版本、计数和数组长度，不得把显示数据写回求解器。局部负荷倍率读取观测的 `localFactor`。

## 只读内网接口

[Source](../engine/source.ts) 是网关的类型约束。`DemoSource` 使用合成样本，`IntranetSource` 位于 [server/connector.ts](../server/connector.ts)。训练服务和导入工具没有向生产电网下令的方法。运维侧设置 `GRID_DATA_URL` 和可选的 `GRID_READ_TOKEN`，端点须为没有内嵌凭据、查询串和片段的 HTTPS 地址。浏览器不接收令牌，也不能选择网关。

网关接收 JSON POST，请求体为 `{operation,request_id,params}`。请求头 `X-Request-ID` 与正文一致，令牌使用 Bearer 方式传递。默认 6 秒超时，禁止重定向，网络故障或 5xx 最多重试一次，沿用相同的请求 ID。

| 操作 | 参数 | 结果核心字段 |
| --- | --- | --- |
| `query_grid_directory` | model_id、version、node_id 可省、offset、limit | path 为根到当前节点，items 为一页直属子节点 |
| `load_grid_model` | model_id、version | scope、network、asset_map、units、injection、frequency_hz |
| `load_operating_snapshot` | model_id、version、timestamp | initial、base_mva、topology 为 exact 或 approximate |
| `query_timeseries` | asset_ids、time_range、fields | 设备、字段、采样时标、接收时标、值和质量 |
| `query_fault_history` | time_range、region、asset_class | asset_id、occurred_at、block_id、action、cause、released_at |
| `query_weather` | locations、time_range、data_type、as_of | location、timestamp、issued_at、temp_c、wind_mps、storm、type |
| `query_regulations` | scope、effective_at | 文号、版本、条号、原文、适用范围、状态、有效期与签审 |
| `query_interchange_plan` | section_ids、time_range | section_id、timestamp、issued_at、mw、source、receiver、authority |
| `query_agent` | topic、query | excerpts 只含依据文档、位置与摘录。不可驱动设备操作 |

所有返回均包含 `schema_version="1.0"`、`request_id`、`source`、`source_version`、`retrieved_at`、`quality`、`warnings`、`data`。质量取 verified、synthetic、partial 或 missing。missing 拒收。时标使用含时区的 ISO 8601，`time_range` 含 start、end，起点必须早于终点。量测字段可选 `p_mw`、`q_mvar`、`vm_pu`、`closed`。相同设备、时标、字段不能重复，缺测必须为 null。实测、预报区分 observed 和 forecast。只允许取截至 as_of 已发布的值，实测时标也不能越过 as_of。

### 从经营区定位到母线

以下命令可在仓库根目录直接运行，打印八个区域电网及其汇总母线数。每次读取均锁定同一个模型版本。

```sh
node --import tsx --input-type=module <<'JS'
import { DemoSource } from './engine/source.ts'
const source = new DemoSource()
const { data } = await source.query('query_grid_directory', {
  model_id:'union', version:'CN-SYN-NATIONAL-2.0', offset:0, limit:8
})
console.table(data.items.map(({id,name,buses}) => ({id,name,buses})))
JS
```

- 每个节点使用不透明的 `id`，另带 name、kind、parent_id、children、buses。目录层级依次为全网、经营区、区域、片区、厂站、馈线、母线。协议枚举依次保留 `national`、`region`、`province`、`city`、`station`、`feeder`、`bus`，界面名称不参与 ID 匹配。实际层次依模型而定。独立区域模型可以区域电网为根。
- 下钻传入子节点 ID，定位已知母线也可直接传其 ID。返回路径包含当前节点，最多 32 层。offset 从零开始，limit 取 1–256。根据父节点 children 和实际返回量翻页。版本变化时重新定位。目录可见性与班次控制权分别授权。
- [SQLite 目录适配](../server/directory.ts) 与 [合成层级基准](../scripts/region_benchmark.ts) 展示按版本、父节点和顺序号分页。目录容量和交流潮流计算规模分别实测。

### 接入和校验

```sh
npm run import -- demo lab
# 内网已配置网关、模型版本和带时区快照时标时运行
npm run import -- intranet "$MODEL_ID" "$MODEL_VERSION" "$SNAPSHOT_AT"
```

[导入脚本](../scripts/import_snapshot.ts) 调用 `importPair`，并行读取模型与工况。核对标识、版本、基准容量、快照时标、设备与来源 ID 的双向唯一映射、模型/快照质量一致性和无功口径，再执行初始交流潮流。partial 不可作为初态。拓扑可信度、警告和来源请求 ID 随摘要返回。输出摘要供对照，不覆盖试玩模型。内网正式启用前仍须核验拓扑真实性、边界等值、潮流偏差、签审规则、席位授权和数据留存。

## 单机存档

本地 Worker 通过 `backup-local` 和 `merge-local` 处理个人练习备份。这两项没有 HTTP 路由。导出文件的 `record.format` 为 `tidal-grid/local-1`，`last` 指向最近班次，`shifts` 记录局号、模型与配置版本、父分支、时间轴输入和终止状态。`desks` 按班次分开保存视角、图层和未发指令。恢复时从内置模型复算，不从文件装载可执行逻辑、外部网架或评分结论。适用于版本兼容的离线单文件和 Vercel 在线试玩版。两者可通过 JSON 互相迁移。不能迁移考试或代替服务器备份。

`trainingVersion` 是可选的逐局版本。缺省或 `practice-tier-1` 使用旧计星条件与原机组能力，`practice-tier-2` 才启用新版普通任务风险累计和已配置的调压功能。分支继承父局规则。旧题 ID 和 `kind=进阶` 继续有效，界面把这一组显示为“综合处置”。备份格式与 IndexedDB 名称均未改变。导入时校验版本、完整动作序列和父子关系，冲突或未知版本不会覆盖本机记录。

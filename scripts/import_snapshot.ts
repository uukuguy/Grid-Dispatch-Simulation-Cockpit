import { DemoSource, importPair } from '../engine/source'
import { modelFor, portfolio, initialStates } from '../engine/model'
import { IntranetSource } from '../server/connector'

const [source = 'demo', model_id = 'harbor', version, timestamp] = process.argv.slice(2)
const demo = source === 'demo'
if (!['intranet', 'demo'].includes(source) || (!demo && (!version || !timestamp)))
  throw Error('用法：demo [模型] 或 intranet 模型 版本 时标')
const port = demo ? new DemoSource() : new IntranetSource()
const profile = portfolio.find((p) => p.id === model_id)
if (demo && !profile) throw Error('未知演示电网')
const pair = await importPair(port, {
  model_id,
  version: version ?? modelFor(profile!).version,
  timestamp: timestamp ?? initialStates[0].timestamp,
})
console.log(JSON.stringify({ model_id, version: pair.grid.model.version, ...pair.summary }, null, 2))

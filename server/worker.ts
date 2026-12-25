import { parentPort, workerData } from 'node:worker_threads'
import { Runtime, failure } from '../engine/runtime'
import { SqlStore } from './storage'
const port = parentPort!
const runtime = new Runtime(
  new SqlStore(workerData.path),
  (obs) => port.postMessage({ obs }),
  (error) => port.postMessage({ error })
)
port.on('message', async ({ seq, actor, request }) => {
  try {
    const result = await runtime.request(actor, request)
    port.postMessage({ seq, result }, result instanceof ArrayBuffer ? [result] : [])
  } catch (error) {
    port.postMessage({ seq, ...failure(error) })
  }
})

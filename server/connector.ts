import { decode, queries, type Operation, type Source, type Params, type Envelope } from '../engine/source'

/** Only the server operator chooses the endpoint. No arbitrary URLs or control methods. */
export class IntranetSource implements Source {
  private readonly endpoint: URL
  constructor(
    url = process.env.GRID_DATA_URL,
    private readonly token = process.env.GRID_READ_TOKEN,
    private readonly timeout = 6000,
    private readonly client: typeof fetch = fetch
  ) {
    if (!url) throw Error('未配置内网只读数据网关')
    const end = new URL(url)
    if (end.protocol !== 'https:' || end.username || end.password || end.search || end.hash)
      throw Error('数据网关必须是无内嵌凭据的 HTTPS 地址')
    this.endpoint = end
  }
  async query<K extends Operation>(op: K, params: Params<K>): Promise<Envelope<K>> {
    if (!Object.hasOwn(queries, op)) throw Error('不支持的查询')
    const input = queries[op].parse(params),
      rid = crypto.randomUUID()
    const headers: Record<string, string> = { 'Content-Type': 'application/json', 'X-Request-ID': rid }
    if (this.token) headers.Authorization = 'Bearer ' + this.token
    for (let attempt = 0; attempt < 2; attempt++) {
      let response: Response
      try {
        response = await this.client(this.endpoint, {
          method: 'POST',
          body: JSON.stringify({ operation: op, request_id: rid, params: input }),
          headers,
          redirect: 'error',
          signal: AbortSignal.timeout(this.timeout),
        })
      } catch {
        if (!attempt) continue
        throw Error('数据源超时或无法连接 · ' + rid)
      }
      if (!response.ok) {
        await response.body?.cancel()
        if (!attempt && response.status >= 500) continue
        throw Error('只读网关返回 HTTP ' + response.status + ' · ' + rid)
      }
      try {
        const envelope = decode(op, params, await response.json())
        if (envelope.request_id !== rid) throw Error()
        return envelope
      } catch {
        throw Error('来源结构、请求 ID 或数据质量不合格 · ' + rid)
      }
    }
    throw Error('数据服务不可用 · ' + rid)
  }
}

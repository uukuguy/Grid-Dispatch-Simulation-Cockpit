import { app } from './app'
const server = await app()
const url = await server.listen({
  host: process.env.HOST || '127.0.0.1',
  port: Number(process.env.PORT || 3000),
})
console.log('潮境 · 调度演练服务已启动', url)
for (const sig of ['SIGINT', 'SIGTERM']) process.once(sig, () => server.close())

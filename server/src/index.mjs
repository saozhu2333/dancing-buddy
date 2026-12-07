import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import express from 'express'
import { errorHandler } from './middleware/error-handler.mjs'
import { RequestError } from './lib/request-error.mjs'
import { musicRoutes } from './routes/music.mjs'
import { vocabularyRoutes } from './routes/vocabulary.mjs'
import { mountLocalKeyboards } from './routes/local-keyboards.mjs'

const app = express()
app.disable('x-powered-by')
app.use((_request, response, next) => {
  response.set('X-Content-Type-Options', 'nosniff')
  next()
})
app.use('/api', (request, response, next) => {
  response.set('Cache-Control', 'no-store')
  const origin = request.get('origin')
  if (!['GET', 'HEAD'].includes(request.method) &&
    (request.get('sec-fetch-site') === 'cross-site' ||
      (origin && origin !== `${request.protocol}://${request.get('host')}`))) {
    return next(new RequestError(403, '请求来源无效'))
  }
  next()
})
app.use('/api', express.json({ limit: '192kb' }))

app.get('/api/health', (_request, response) => response.json({ ok: true }))
app.use('/api', vocabularyRoutes, musicRoutes)
mountLocalKeyboards(app)

app.use('/api', (_request, _response, next) => next(new RequestError(404, '接口不存在')))
const game = fileURLToPath(new URL('../../app/dist', import.meta.url))
const admin = fileURLToPath(new URL('../../backend/dist', import.meta.url))
if (existsSync(join(admin, 'index.html'))) {
  app.get('/admin/', (request, response, next) => {
    if (request.query.tab === 'vocabulary') return response.redirect('/vocabulary/')
    next()
  })
  app.get(['/music', '/music/', '/vocabulary', '/vocabulary/'], (_request, response) => {
    response.sendFile(join(admin, 'index.html'))
  })
  app.use('/admin', express.static(admin))
}
if (existsSync(join(game, 'index.html'))) {
  app.use(express.static(game))
}
app.use(errorHandler)

const host = process.env.HOST || '127.0.0.1'
const port = Number(process.env.PORT || 3016)
const server = app.listen(port, host, error => {
  if (error) {
    console.error('启动失败', error.code || error.name)
    process.parentPort?.postMessage({ error: error.code || error.name })
    process.exitCode = 1
    return
  }
  const actualPort = server.address().port
  console.log(`舞动的老铁已启动 http://${host}:${actualPort}`)
  process.parentPort?.postMessage({ port: actualPort })
})

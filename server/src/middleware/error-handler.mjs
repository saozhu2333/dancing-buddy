import multer from 'multer'
import { RequestError } from '../lib/request-error.mjs'

export function errorHandler(error, _request, response, next) {
  if (response.headersSent) return next(error)
  if (error instanceof RequestError) return response.status(error.status).json({ error: error.message })
  if (error instanceof multer.MulterError) {
    return response.status(400).json({ error: error.code === 'LIMIT_FILE_SIZE' ? 'MP3 文件不能超过 20 MB' : '上传字段无效' })
  }
  if (error.status === 400 || error.status === 413 || error.status === 404) {
    return response.status(error.status).json({ error: '请求内容无效或资源不存在' })
  }
  console.error(error.code || error.name)
  if (error.errcode === 5) return response.status(503).json({ error: '本地数据库正忙，请稍后重试' })
  response.status(500).json({ error: '服务暂时无法处理请求' })
}

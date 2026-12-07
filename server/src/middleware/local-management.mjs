import { RequestError } from '../lib/request-error.mjs'

export const isLocalManagement = request => ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(request.socket.remoteAddress) &&
  /^(127\.0\.0\.1|localhost|\[::1\])(?::\d+)?$/i.test(request.get('host') ?? '')
export const requireLocalManagement = (request, _response, next) => {
  next(isLocalManagement(request) ? undefined : new RequestError(403, '请在本机打开管理页面'))
}

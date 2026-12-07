import { execFile, spawn } from 'node:child_process'
import { mkdtemp, rm, rmdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { RequestError } from '../lib/request-error.mjs'

const compile = promisify(execFile)
const source = fileURLToPath(new URL('../platform/windows/LocalKeyboards.cs', import.meta.url))
const namesSource = fileURLToPath(new URL('../platform/windows/WindowsKeyboardNames.cs', import.meta.url))
const confirmationSource = fileURLToPath(new URL('../platform/windows/KeyboardConfirmation.cs', import.meta.url))
let building
let active

function executable() {
  building ??= (async () => {
    const directory = await mkdtemp(join(tmpdir(), 'rhythm-keyboards-'))
    const file = join(directory, 'LocalKeyboards.exe')
    try {
      const compiler = join(process.env.WINDIR || 'C:\\Windows', 'Microsoft.NET', 'Framework64', 'v4.0.30319', 'csc.exe')
      await compile(compiler, ['/nologo', '/r:System.Windows.Forms.dll', `/out:${file}`, source, namesSource, confirmationSource], { windowsHide: true, timeout: 15000 })
      return file
    } catch (error) {
      await rm(file, { force: true }).catch(() => {})
      await rmdir(directory).catch(() => {})
      throw error
    }
  })().catch(error => { building = undefined; throw error })
  return building
}

function requireLocalKeyboard(request) {
  const local = ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(request.socket.remoteAddress)
  const host = /^(127\.0\.0\.1|localhost|\[::1\])(?::\d+)?$/i.test(request.get('host') ?? '')
  const token = request.params.token
  if (!local || !host || request.get('sec-fetch-site') !== 'same-origin' || !/^[0-9a-f]{32}$/.test(token)) {
    throw new RequestError(403, '只能从本机游戏页面连接键盘')
  }
  return token
}

export function mountLocalKeyboards(app) {
  app.post('/api/local-keyboards/:token/command', (request, response) => {
    const token = requireLocalKeyboard(request)
    const connection = active
    if (connection?.token !== token || !connection.input?.writable) throw new RequestError(404, '键盘连接已断开')
    const { action, id, code, repeat } = request.body ?? {}
    let command
    if (['bind', 'listen', 'hold', 'release'].includes(action)) command = action
    else if (action === 'key' && Number.isSafeInteger(id) && id > 0 && typeof code === 'string' && /^(Space|Backspace|[A-Z])$/.test(code)) {
      command = `key:${id}:${code}:${repeat === true ? 1 : 0}`
    } else throw new RequestError(400, '键盘事件无效')
    if (connection.input.writableLength > 4096) throw new RequestError(429, '键盘事件过多')
    connection.input.write(`${command}\n`)
    response.sendStatus(204)
  })

  app.get('/api/local-keyboards/:token', async (request, response) => {
    const token = requireLocalKeyboard(request)
    if (process.platform !== 'win32') throw new RequestError(501, '实体键盘配对需要 Windows')
    active?.disconnect()
    let child
    let closed = false
    const disconnect = () => {
      if (closed) return
      closed = true
      child?.kill()
      if (active === connection) active = undefined
      if (!response.destroyed && !response.writableEnded) response.end()
    }
    const connection = { token, disconnect, input: undefined }
    active = connection
    response.once('close', disconnect)
    let file
    try { file = await executable() }
    catch { throw new RequestError(503, 'Windows 键盘助手启动失败') }
    if (closed) return

    child = spawn(file, [token, String(process.pid)], { windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] })
    connection.input = child.stdin
    child.stdin.on('error', () => {})
    response.set('Content-Type', 'text/event-stream')
    response.flushHeaders()
    const heartbeat = setInterval(() => response.write(': heartbeat\n\n'), 10000)
    const finish = () => {
      clearInterval(heartbeat)
      disconnect()
    }
    child.once('error', finish)
    child.once('exit', finish)
    let keyboardIds = new Set()
    createInterface({ input: child.stdout }).on('line', line => {
      if (closed) return
      if (line === 'ready') return response.write('data: {"ready":true}\n\n')
      if (line === 'focus:0' || line === 'focus:1') {
        return response.write(`data: ${JSON.stringify({ focused: line.endsWith('1') })}\n\n`)
      }
      if (line === 'browser-focus:0' || line === 'browser-focus:1') {
        return response.write(`data: ${JSON.stringify({ browserFocused: line.endsWith('1') })}\n\n`)
      }
      if (line.startsWith('devices:')) {
        const devices = line.slice(8).split(',').flatMap(entry => {
          const [id, name] = entry.split(':')
          if (!/^[0-9a-f]{1,16}$/.test(id) || !/^[A-Za-z0-9+/=]{0,4096}$/.test(name ?? '')) return []
          return [{ id, name: Buffer.from(name, 'base64').toString('utf8').replace(/\p{Cc}/gu, '').trim().slice(0, 100) }]
        })
        keyboardIds = new Set(devices.map(device => device.id))
        return response.write(`data: ${JSON.stringify({ devices })}\n\n`)
      }
      const match = /^([0-9a-f]{1,16}):(Space|Backspace|[A-Z]):([01])$/.exec(line)
      if (match && keyboardIds.has(match[1])) response.write(`data: ${JSON.stringify({ device: match[1], code: match[2], rightShift: match[3] === '1' })}\n\n`)
      const verified = /^verified:([0-9a-f]{1,16}):([01]):(Space|Backspace|[A-Z]):([1-9]\d{0,15}):(\d{1,2})$/.exec(line)
      if (verified && keyboardIds.has(verified[1])) {
        response.write(`data: ${JSON.stringify({ device: verified[1], rightShift: verified[2] === '1', code: verified[3], requestId: Number(verified[4]), offsetMs: Number(verified[5]) })}\n\n`)
      }
    })
  })
}

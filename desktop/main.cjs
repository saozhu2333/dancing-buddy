const { app, BrowserWindow, Menu, dialog, session, shell, utilityProcess } = require('electron')
const { mkdirSync } = require('node:fs')
const path = require('node:path')

const title = '舞动的老铁'
// 版权署名：发布界面与系统「关于」信息共用，请勿在重构中删除。
const copyright = '© 2026 Mario·王'
const copyrightNotice = '游戏代码 © 2026 Mario·王。未经事先书面许可，不得改编、二次创作、衍生、商用或重新分发。音乐与美术素材版权归各自原权利人所有。'
const root = path.join(__dirname, '..')
const icon = path.join(__dirname, 'assets', 'icon.png')
const webPreferences = { sandbox: true, contextIsolation: true, nodeIntegration: false }
const minimumWindow = { minWidth: 960, minHeight: 700 }
const port = 3018
let backend
let game
let splash
let quitting = false

function startServer() {
  const env = { ...process.env, HOST: '127.0.0.1', PORT: String(port) }
  if (app.isPackaged) {
    const data = app.getPath('userData')
    mkdirSync(data, { recursive: true })
    env.RHYTHM_SQLITE_PATH = path.join(data, 'rhythm.sqlite')
    env.RHYTHM_MEDIA_PATH = path.join(data, 'media')
  }
  backend = utilityProcess.fork(path.join(root, 'server', 'src', 'index.mjs'), [], { env })
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('本地服务启动超时')), 15000)
    backend.once('message', message => {
      clearTimeout(timer)
      if (message.port === port) resolve(`http://127.0.0.1:${port}`)
      else if (message.error === 'EADDRINUSE') reject(new Error(`本机端口 ${port} 已被占用，请关闭占用它的程序后重试。`))
      else reject(new Error(`本地服务启动失败（${message.error || '未知错误'}）`))
    })
    backend.once('exit', code => {
      clearTimeout(timer)
      if (quitting) return
      if (game?.isVisible()) fail(new Error(`本地服务已退出（${code}）`))
      else reject(new Error(`本地服务已退出（${code}）`))
    })
  })
}

function fail(error) {
  if (quitting) return
  dialog.showErrorBox(title, error.message)
  app.quit()
}

async function start() {
  splash = new BrowserWindow({ width: 420, height: 370, frame: false, resizable: false, show: false, icon,
    backgroundColor: '#161024', webPreferences })
  splash.once('ready-to-show', () => splash.show())
  await splash.loadFile(path.join(__dirname, 'splash.html'))
  const [origin] = await Promise.all([startServer(), new Promise(resolve => setTimeout(resolve, 1200))])

  game = new BrowserWindow({ width: 1280, height: 900, ...minimumWindow, show: false, title, icon,
    backgroundColor: '#161024', autoHideMenuBar: true, webPreferences })
  const allowed = url => new URL(url).origin === origin
  const allowFullscreen = (contents, permission, requestingUrl, details) =>
    contents === game.webContents && permission === 'fullscreen' && details.isMainFrame &&
    typeof requestingUrl === 'string' && allowed(requestingUrl)
  session.defaultSession.setPermissionCheckHandler(allowFullscreen)
  session.defaultSession.setPermissionRequestHandler((contents, permission, callback, details) => {
    callback(allowFullscreen(contents, permission, details.requestingUrl, details))
  })
  game.webContents.on('will-navigate', (event, url) => { if (!allowed(url)) event.preventDefault() })
  game.webContents.on('will-redirect', (event, url) => { if (!allowed(url)) event.preventDefault() })
  game.webContents.setWindowOpenHandler(({ url }) => {
    if (allowed(url)) return { action: 'allow', overrideBrowserWindowOptions: { ...minimumWindow, icon, webPreferences } }
    if (new URL(url).protocol === 'https:') shell.openExternal(url).catch(() => {})
    return { action: 'deny' }
  })
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    { label: '游戏', submenu: [
      { label: '游戏首页', click: () => game.loadURL(origin).catch(fail) },
      { label: '音乐', click: () => game.loadURL(`${origin}/music/`).catch(fail) },
      { label: '词库', click: () => game.loadURL(`${origin}/vocabulary/`).catch(fail) },
      { label: '打开数据目录', click: () => shell.openPath(app.isPackaged ? app.getPath('userData') : path.join(root, 'server', 'data')) },
      { type: 'separator' },
      { label: '关于 舞动的老铁', click: () => dialog.showMessageBox({ type: 'info', title, message: `${title} ${app.getVersion()}`, detail: copyrightNotice, buttons: ['好'], noLink: true }) },
      { type: 'separator' },
      { role: 'quit', label: '退出' },
    ] },
  ]))

  await game.loadURL(origin)
  await game.webContents.executeJavaScript('document.fonts.ready.then(() => true)')
  game.show()
  splash.close()
}

app.setName(title)
app.setAboutPanelOptions({ applicationName: title, applicationVersion: app.getVersion(), version: app.getVersion(), copyright })
app.setAppUserModelId('com.local.rhythm')
if (app.isPackaged) {
  const profile = path.join(app.getPath('appData'), 'RhythmDesktop')
  mkdirSync(profile, { recursive: true })
  app.setPath('userData', profile)
}
if (!app.requestSingleInstanceLock()) app.quit()
else {
  app.on('second-instance', () => {
    const window = game || splash
    if (!window || window.isDestroyed()) return
    if (window.isMinimized()) window.restore()
    window.focus()
  })
  app.on('before-quit', () => { quitting = true; backend?.kill() })
  app.on('window-all-closed', () => app.quit())
  app.whenReady().then(start).catch(fail)
}

// 便携版打包（npm run desktop:pack）
// 把 app / backend 构建产物、server、shared 和运行依赖复制到临时目录，再用 @electron/packager 生成 Windows x64 便携版。
// 输出：desktop/dist/portable/舞动的老铁-win32-x64/
// 国内网络若下载 Electron 失败，先设置 ELECTRON_MIRROR 指向镜像。
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, isAbsolute, join, relative, resolve } from 'node:path'
import { packager } from '@electron/packager'
import { writePrimaryVocabulary } from './primary-vocabulary.mjs'
import { dist, isInside, releaseDir } from './release-paths.mjs'

const root = resolve(import.meta.dirname, '..')
const output = join(releaseDir, 'portable')
mkdirSync(output, { recursive: true })
if (!isInside(realpathSync(dist), realpathSync(output))) throw new Error('便携版输出目录无效')
const staging = mkdtempSync(join(dist, 'stage-'))
const require = createRequire(import.meta.url)
const manifest = require('../package.json')
const applicationName = manifest.productName
const portableTarget = join(output, `${applicationName}-win32-x64`)
if (existsSync(portableTarget) && realpathSync(portableTarget) !== portableTarget) throw new Error('便携版路径不能是链接')
const runtime = require('../server/package.json')
const electronRequire = createRequire(require.resolve('electron/package.json'))
const electronVersion = electronRequire('./package.json').version
const copyrightNotice = '© 2026 Mario·王'

// 版权署名校验：缺少署名的源码不允许出包，避免重构时被误删。
for (const file of ['app/src/App.vue', 'desktop/main.cjs']) {
  if (!readFileSync(join(root, file), 'utf8').includes(copyrightNotice)) {
    throw new Error(`${file} 缺少版权署名「${copyrightNotice}」，请恢复后再打包`)
  }
}

const sheetJsRuntimeFiles = new Set(['', 'package.json', 'LICENSE', 'xlsx.mjs'])
const excelBrowserFiles = new Set(['browser', 'bundle', 'web-worker', 'types'])

function includeDependencyFile(name, filename) {
  const parts = filename.split(/[\\/]/)
  if (parts.includes('node_modules') || filename.endsWith('.map')) return false
  if (name === 'xlsx') return sheetJsRuntimeFiles.has(filename)
  if (name === 'read-excel-file') return !excelBrowserFiles.has(parts[0])
  return true
}

function keepDesktopLocales({ buildPath }) {
  const directory = join(buildPath, 'locales')
  const supported = new Set(['en-US.pak', 'zh-CN.pak'])
  for (const locale of readdirSync(directory)) {
    if (locale.endsWith('.pak') && !supported.has(locale)) rmSync(join(directory, locale))
  }
}

function copyProductionDependencies() {
  const copied = new Set()
  function copyDependency(name, from, optional = false) {
    const search = createRequire(from).resolve.paths(name)
    const modulePath = search.map(directory => join(directory, name)).find(directory =>
      existsSync(join(directory, 'package.json')))
    if (!modulePath) {
      if (optional) return
      throw new Error(`缺少运行依赖 ${name}`)
    }
    const repoPath = relative(root, modulePath)
    if (repoPath.startsWith('..') || isAbsolute(repoPath)) throw new Error(`运行依赖位于项目外 ${name}`)
    if (copied.has(modulePath)) return
    copied.add(modulePath)
    const destination = join(staging, repoPath)
    mkdirSync(dirname(destination), { recursive: true })
    cpSync(modulePath, destination, {
      recursive: true,
      filter: filename => includeDependencyFile(name, relative(modulePath, filename)),
    })
    const packageFile = join(modulePath, 'package.json')
    const dependency = JSON.parse(readFileSync(packageFile, 'utf8'))
    for (const child of Object.keys(dependency.dependencies || {})) {
      if (!(child in (dependency.optionalDependencies || {}))) copyDependency(child, packageFile)
    }
    for (const child of Object.keys(dependency.optionalDependencies || {})) copyDependency(child, packageFile, true)
    for (const child of Object.keys(dependency.peerDependencies || {})) {
      copyDependency(child, packageFile, dependency.peerDependenciesMeta?.[child]?.optional)
    }
  }
  for (const name of Object.keys(runtime.dependencies)) {
    if (name !== 'mysql2') copyDependency(name, join(root, 'server', 'package.json'))
  }
}

try {
  const runtimeFiles = [
    'backend/dist', 'desktop/assets', 'desktop/main.cjs', 'desktop/splash.html',
    'desktop/splash.css', 'server/sqlite.sql', 'server/src', 'server/assets', 'shared/word-chart.mjs',
  ]
  for (const file of runtimeFiles) {
    const destination = join(staging, file)
    mkdirSync(dirname(destination), { recursive: true })
    cpSync(join(root, file), destination, { recursive: true })
  }
  writePrimaryVocabulary(join(staging, 'server', 'assets', 'primary-vocabulary.json'))
  mkdirSync(join(staging, 'app'), { recursive: true })
  cpSync(join(dist, 'game-portable'), join(staging, 'app', 'dist'), { recursive: true })
  writeFileSync(join(staging, 'package.json'), JSON.stringify({
    name: manifest.name, productName: manifest.productName, version: manifest.version, main: manifest.main,
  }))
  copyProductionDependencies()

  const zip = await electronRequire('@electron/get').downloadArtifact({
    version: electronVersion, artifactName: 'electron', platform: 'win32', arch: 'x64',
    checksums: electronRequire('./checksums.json'), cacheRoot: process.env.electron_config_cache,
  })
  const [bundle] = await packager({
    dir: staging, out: output, name: applicationName, executableName: applicationName,
    platform: 'win32', arch: 'x64',
    electronVersion, electronZipDir: dirname(zip), prune: false, asar: false, overwrite: true,
    afterExtract: [keepDesktopLocales],
    icon: join(import.meta.dirname, 'assets', 'icon.ico'),
    win32metadata: {
      FileDescription: manifest.productName,
      ProductName: manifest.productName,
      CompanyName: manifest.author,
    },
    appCopyright: copyrightNotice,
  })
  console.log(`Windows 便携版 ${join(bundle, `${applicationName}.exe`)}`)
} finally {
  if (dirname(realpathSync(staging)) === realpathSync(dist)) rmSync(staging, { recursive: true, force: true })
}

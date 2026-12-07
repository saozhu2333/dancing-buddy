// 发行包构建（npm run desktop:installer / desktop:release）
// 以 desktop/dist/portable 中已生成的便携版为输入，用 electron-builder 生成 NSIS 安装包；
// 带 --installer-only 时只出安装包，否则同时生成便携 ZIP。
// 输出：desktop/dist/installer/
import { existsSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { Arch, Platform, build } from 'electron-builder'
import { releaseDir } from './release-paths.mjs'

const require = createRequire(import.meta.url)
const { productName, author } = require('../package.json')
const portable = join(releaseDir, 'portable', `${productName}-win32-x64`)
const icon = 'desktop/assets/icon.ico'

if (!existsSync(join(portable, `${productName}.exe`))) throw new Error('请先运行 npm run desktop:pack')

await build({
  prepackaged: portable,
  targets: Platform.WINDOWS.createTarget(process.argv.includes('--installer-only') ? ['nsis'] : ['nsis', 'zip'], Arch.x64),
  publish: 'never',
  config: {
    appId: 'com.local.rhythm',
    compression: 'normal',
    copyright: `© 2026 ${author}`,
    artifactName: '${productName}-${version}-便携版-${arch}.${ext}',
    directories: { app: '.', output: join(releaseDir, 'installer') },
    win: { icon, signAndEditExecutable: false, legalTrademarks: `舞动的老铁 © 2026 ${author}` },
    nsis: {
      artifactName: '${productName}-${version}-安装版-${arch}.${ext}',
      oneClick: false, // 引导式安装向导，而不是一键静默安装
      perMachine: false, // 默认装到当前用户目录，无需管理员权限
      allowToChangeInstallationDirectory: true, // 显示「选定安装位置」页，允许修改安装路径
      createDesktopShortcut: true,
      shortcutName: productName,
      installerIcon: icon,
      uninstallerIcon: icon,
      differentialPackage: false,
      deleteAppDataOnUninstall: false,
    },
  },
})

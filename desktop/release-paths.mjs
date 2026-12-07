import { existsSync, realpathSync } from 'node:fs'
import { isAbsolute, join, relative, resolve, sep } from 'node:path'

export const dist = join(import.meta.dirname, 'dist')
export const releaseDir = resolve(process.env.RHYTHM_RELEASE_DIR || dist)

export function isInside(directory, target) {
  const offset = relative(directory, target)
  return offset !== '' && offset !== '..' && !offset.startsWith('..' + sep) && !isAbsolute(offset)
}

if (releaseDir !== dist && !isInside(dist, releaseDir)) throw new Error('打包输出目录须位于 desktop/dist 中')
for (let directory = releaseDir; directory !== dist; directory = resolve(directory, '..')) {
  if (existsSync(directory) && !isInside(realpathSync(dist), realpathSync(directory))) {
    throw new Error('打包输出目录不能指向 desktop/dist 外部')
  }
}

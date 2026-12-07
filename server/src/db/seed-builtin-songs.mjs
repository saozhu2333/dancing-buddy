import { createHash } from 'node:crypto'
import { copyFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { generateWordChart } from '../../../shared/word-chart.mjs'

const assetsDir = fileURLToPath(new URL('../../assets/builtin-songs', import.meta.url))
const seedName = 'builtin-songs-v1'

// Called inside the database startup transaction so data and the seed marker commit together.
// 内置曲目作为普通曲目写入数据库：可在「音乐」页编辑、发布和删除。
export function seedBuiltinSongs(db) {
  const manifestFile = join(assetsDir, 'manifest.json')
  if (!existsSync(manifestFile)) return
  db.exec('CREATE TABLE IF NOT EXISTS rhythm_local_seeds (name TEXT PRIMARY KEY)')
  if (db.prepare('SELECT 1 FROM rhythm_local_seeds WHERE name = ?').get(seedName)) return

  const mediaDir = resolve(process.env.RHYTHM_MEDIA_PATH || fileURLToPath(new URL('../../media', import.meta.url)))
  mkdirSync(mediaDir, { recursive: true })
  const findTitle = db.prepare('SELECT 1 FROM rhythm_songs WHERE title = ? OR id = ?')
  const insertSong = db.prepare(`INSERT INTO rhythm_songs
    (id, title, artist, audio_key, duration_ms, bpm, offset_ms, theme, draft, published_version, is_live)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 1)`)
  const insertChart = db.prepare('INSERT INTO rhythm_chart_versions (song_id, version, chart) VALUES (?, 1, ?)')

  const { songs } = JSON.parse(readFileSync(manifestFile, 'utf8'))
  for (const song of songs) {
    if (findTitle.get(song.title, song.id)) continue
    const chart = song.chart
      ? JSON.parse(readFileSync(join(assetsDir, song.chart), 'utf8'))
      : generateWordChart(song)
    const chartJson = JSON.stringify(chart)
    const audioKey = `${createHash('sha256').update(song.file).digest('hex').slice(0, 36)}.mp3`
    const target = join(mediaDir, audioKey)
    if (!existsSync(target)) copyFileSync(join(assetsDir, song.file), target)
    insertSong.run(song.id, song.title, song.artist, audioKey, song.durationMs, song.bpm, song.offsetMs, song.theme, chartJson)
    insertChart.run(song.id, chartJson)
  }
  db.prepare('INSERT INTO rhythm_local_seeds (name) VALUES (?)').run(seedName)
}

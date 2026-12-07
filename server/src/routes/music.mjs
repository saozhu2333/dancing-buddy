import { randomBytes } from 'node:crypto'
import { mkdir, rm } from 'node:fs/promises'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { Router } from 'express'
import multer from 'multer'
import { parseFile } from 'music-metadata'
import { pool } from '../db/index.mjs'
import { RequestError } from '../lib/request-error.mjs'
import { isLocalManagement, requireLocalManagement } from '../middleware/local-management.mjs'
import { readWordChart, validateChart } from '../services/chart.mjs'
import { summarizeWordChart } from '../../../shared/word-chart.mjs'

const mediaDir = resolve(process.env.RHYTHM_MEDIA_PATH || fileURLToPath(new URL('../../media', import.meta.url)))
await mkdir(mediaDir, { recursive: true })
const upload = multer({
  storage: multer.diskStorage({
    destination: mediaDir,
    filename: (_request, _file, callback) => callback(null, randomBytes(18).toString('hex') + '.mp3'),
  }),
  limits: { fileSize: 20 * 1024 * 1024, files: 1, fields: 5, fieldSize: 256 },
})
const decodeJson = value => typeof value === 'string' ? JSON.parse(value) : value
const selectSong = async (id, executor = pool) => {
  if (!/^-?\d{1,10}$/.test(id)) throw new RequestError(404, '找不到这首曲目')
  const [rows] = await executor.execute(
    'SELECT * FROM rhythm_songs WHERE id = ?', [id],
  )
  if (!rows.length) throw new RequestError(404, '找不到这首曲目')
  return rows[0]
}
const songDetails = song => ({
  id: song.id, title: song.title, artist: song.artist, durationMs: song.duration_ms,
  bpm: song.bpm, offsetMs: song.offset_ms, theme: song.theme, isLive: Boolean(song.is_live),
  version: song.published_version, audioUrl: `/api/media/${song.audio_key}`,
})

export const musicRoutes = Router()

musicRoutes.get('/songs', async (_request, response) => {
  const [rows] = await pool.execute(
    `SELECT s.*, v.chart AS published_chart FROM rhythm_songs s
     JOIN rhythm_chart_versions v ON v.song_id = s.id AND v.version = s.published_version
     WHERE s.is_live = TRUE ORDER BY s.id DESC`,
  )
  response.json(rows.map(song => {
    const details = songDetails(song)
    const chart = readWordChart(decodeJson(song.published_chart), details)
    return { ...details, questionLevels: summarizeWordChart(chart) }
  }))
})
musicRoutes.get('/songs/:id', async (request, response) => {
  const song = await selectSong(request.params.id)
  if (!song.is_live) throw new RequestError(404, '这首曲目尚未发布')
  const [[version]] = await pool.execute(
    'SELECT chart FROM rhythm_chart_versions WHERE song_id = ? AND version = ?', [song.id, song.published_version],
  )
  if (!version) throw new RequestError(404, '找不到已发布谱面')
  const details = songDetails(song)
  const chart = readWordChart(decodeJson(version.chart), details)
  response.json({ ...details, chart })
})
musicRoutes.get('/media/:key', async (request, response, next) => {
  if (!/^[a-f0-9]{36}\.mp3$/.test(request.params.key)) throw new RequestError(404, '找不到音频')
  const [[song]] = await pool.execute('SELECT is_live FROM rhythm_songs WHERE audio_key = ?', [request.params.key])
  if (!song || (!song.is_live && !isLocalManagement(request))) throw new RequestError(404, '找不到音频')
  response.sendFile(request.params.key, { root: mediaDir }, error => {
    if (error) next(error)
  })
})

musicRoutes.use('/music', requireLocalManagement)
musicRoutes.get('/music/songs', async (_request, response) => {
  const [rows] = await pool.execute('SELECT * FROM rhythm_songs ORDER BY id DESC')
  response.json(rows.map(songDetails))
})
musicRoutes.post('/music/songs', upload.single('audio'), async (request, response) => {
  if (!request.file) throw new RequestError(400, '请选择 MP3 文件')
  let persisted = false
  try {
    const title = typeof request.body.title === 'string' ? request.body.title.trim() : ''
    const artist = typeof request.body.artist === 'string' ? request.body.artist.trim() : ''
    const bpm = Number(request.body.bpm)
    const offsetMs = Number(request.body.offsetMs || 0)
    const theme = request.body.theme || 'violet'
    if (!title || !artist || title.length > 120 || artist.length > 120 ||
      !Number.isInteger(bpm) || bpm < 40 || bpm > 260 ||
      !Number.isInteger(offsetMs) || offsetMs < 0 || !['violet', 'cyan', 'amber'].includes(theme)) {
      throw new RequestError(400, '请填写有效的歌名、艺人、BPM（40–260）、首拍偏移和舞台主题')
    }
    const metadata = await parseFile(request.file.path, { duration: true, skipCovers: true })
      .catch(() => { throw new RequestError(400, '无法读取这个 MP3 文件') })
    const durationMs = Math.round((metadata.format.duration ?? 0) * 1000)
    if (!/^MPEG [\d.]+ Layer 3$/.test(metadata.format.codec ?? '')) {
      throw new RequestError(400, '音频格式须为 MP3')
    }
    if (durationMs < 1500 || durationMs > 360000 || offsetMs >= durationMs) {
      throw new RequestError(400, '音频长度须为 1.5 秒至 6 分钟，首拍偏移须在音频范围内')
    }
    const [result] = await pool.execute(
      'INSERT INTO rhythm_songs (title, artist, audio_key, duration_ms, bpm, offset_ms, theme) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [title, artist, request.file.filename, durationMs, bpm, offsetMs, theme],
    )
    persisted = true
    response.status(201).json({ id: result.insertId })
  } finally {
    if (!persisted) await rm(request.file.path, { force: true }).catch(error => console.error('清理上传文件失败', error.code))
  }
})

musicRoutes.get('/music/songs/:id', async (request, response) => {
  const song = await selectSong(request.params.id)
  const details = songDetails(song)
  const storedDraft = decodeJson(song.draft)
  response.json({ ...details, draft: readWordChart(storedDraft, details), legacyDraft: storedDraft?.schemaVersion === 1 })
})
musicRoutes.put('/music/songs/:id/draft', async (request, response) => {
  const song = await selectSong(request.params.id)
  const chart = validateChart(request.body, song.duration_ms)
  await pool.execute('UPDATE rhythm_songs SET draft = ? WHERE id = ?', [JSON.stringify(chart), song.id])
  response.json({ draft: chart })
})
musicRoutes.post('/music/songs/:id/publish', async (request, response) => {
  const connection = await pool.getConnection()
  try {
    await connection.beginTransaction()
    const song = await selectSong(request.params.id, connection)
    const chart = validateChart(request.body ?? readWordChart(decodeJson(song.draft), songDetails(song)), song.duration_ms)
    const version = (song.published_version ?? 0) + 1
    await connection.execute('INSERT INTO rhythm_chart_versions (song_id, version, chart) VALUES (?, ?, ?)',
      [song.id, version, JSON.stringify(chart)])
    await connection.execute('UPDATE rhythm_songs SET is_live = TRUE, published_version = ?, draft = ? WHERE id = ?',
      [version, JSON.stringify(chart), song.id])
    await connection.commit()
    response.json({ version })
  } catch (error) {
    await connection.rollback()
    throw error
  } finally {
    connection.release()
  }
})
musicRoutes.post('/music/songs/:id/unpublish', async (request, response) => {
  const song = await selectSong(request.params.id)
  await pool.execute('UPDATE rhythm_songs SET is_live = FALSE WHERE id = ?', [song.id])
  response.sendStatus(204)
})
musicRoutes.delete('/music/songs/:id', async (request, response) => {
  const connection = await pool.getConnection()
  let song
  try {
    await connection.beginTransaction()
    song = await selectSong(request.params.id, connection)
    await connection.execute('DELETE FROM rhythm_chart_versions WHERE song_id = ?', [song.id])
    await connection.execute('DELETE FROM rhythm_songs WHERE id = ?', [song.id])
    await connection.commit()
  } catch (error) {
    await connection.rollback()
    throw error
  } finally {
    connection.release()
  }
  if (/^[a-f0-9]{36}\.mp3$/.test(song.audio_key)) {
    await rm(resolve(mediaDir, song.audio_key), { force: true })
      .catch(error => console.error('删除音频文件失败', error.code))
  }
  response.sendStatus(204)
})

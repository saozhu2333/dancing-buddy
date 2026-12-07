import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, statSync } from 'node:fs'
import { dirname, extname, resolve } from 'node:path'
import { parseArgs } from 'node:util'

const framesPerSecond = 100
const sampleRate = 10000
const samplesPerFrame = sampleRate / framesPerSecond
const minimumBpm = 40
const maximumBpm = 260
const uploadLimit = 20 * 1024 * 1024

function run(ffmpeg, args, consume = () => {}) {
  return new Promise((accept, reject) => {
    const child = spawn(ffmpeg, ['-hide_banner', '-nostdin', '-v', 'error', ...args], { windowsHide: true })
    let error = ''
    child.stderr.setEncoding('utf8').on('data', chunk => { error = (error + chunk).slice(-4000) })
    child.stdout.on('data', consume)
    child.once('error', cause => reject(new Error(`无法启动 FFmpeg。请检查 --ffmpeg 或 FFMPEG_PATH。 ${cause.message}`)))
    child.once('close', code => {
      if (code === 0) accept()
      else reject(new Error(error.trim() || `FFmpeg 退出，状态 ${code}`))
    })
  })
}

function decode(ffmpeg, file, consume) {
  return run(ffmpeg, ['-i', file, '-map', '0:a:0', '-vn', '-ac', '1', '-ar', String(sampleRate), '-f', 's16le', 'pipe:1'], consume)
}

// Use short envelopes for kick, full energy, and bright attacks, without storing the PCM file.
async function readEnvelopes(ffmpeg, file) {
  const bass = [], energy = [], bright = []
  let samples = 0, low = 0, kick = 0, smoothed = 0
  let bassPower = 0, fullPower = 0, brightPower = 0
  let pending = Buffer.alloc(0)
  await decode(ffmpeg, file, chunk => {
    const pcm = pending.length ? Buffer.concat([pending, chunk]) : chunk
    const complete = pcm.length - pcm.length % 2
    pending = pcm.subarray(complete)
    for (let byte = 0; byte < complete; byte += 2) {
      const x = pcm.readInt16LE(byte) / 32768
      low += (x - low) * .019
      kick += (x - low - kick) * .10
      smoothed += (x - smoothed) * .31
      bassPower += kick ** 2
      fullPower += x ** 2
      brightPower += (x - smoothed) ** 2
      if (++samples % samplesPerFrame === 0) {
        bass.push(Math.sqrt(bassPower / samplesPerFrame))
        energy.push(Math.sqrt(fullPower / samplesPerFrame))
        bright.push(Math.sqrt(brightPower / samplesPerFrame))
        bassPower = fullPower = brightPower = 0
      }
    }
  })
  const rising = (signal, i) => Math.max(0, Math.log1p(signal[i] * 50) - Math.log1p(signal[Math.max(0, i - 2)] * 50))
  const flux = bass.map((value, i) => .65 * rising(bass, i) + .3 * rising(bright, i) + .05 * rising(energy, i))
  const pulse = bass.map((value, i) => Math.max(0, value - bass[Math.max(0, i - 3)]) + .17 * flux[i])
  return { duration: samples / sampleRate, energy, flux, pulse }
}

function interpolate(values, position) {
  const index = Math.floor(position)
  const fraction = position - index
  return values[index] * (1 - fraction) + (values[index + 1] ?? values[index]) * fraction
}

function correlation(signal, period, from, to) {
  let cross = 0, left = 0, right = 0
  const last = to - Math.ceil(period) - 1
  for (let i = from; i < last; i++) {
    const a = signal[i], b = interpolate(signal, i + period)
    cross += a * b
    left += a * a
    right += b * b
  }
  return left > 0 && right > 0 ? cross / Math.sqrt(left * right) : 0
}

function findTempos(flux, from, to) {
  const candidates = []
  for (let period = 6000 / maximumBpm; period <= 6000 / minimumBpm; period += .5) {
    const bpm = 6000 / period
    const score = correlation(flux, period, from, to) + .55 * correlation(flux, 2 * period, from, to)
    candidates.push({ bpm, period, score })
  }
  candidates.sort((a, b) => b.score - a.score)
  const peaks = []
  for (const candidate of candidates) {
    if (peaks.every(other => Math.abs(other.bpm - candidate.bpm) > Math.max(2, candidate.bpm * .025))) peaks.push(candidate)
    if (peaks.length === 4) break
  }
  return peaks
}

function chooseWindow(audio, requestedSeconds) {
  const length = Math.min(Math.round(requestedSeconds * framesPerSecond), audio.energy.length)
  const last = audio.energy.length - length
  const reference = audio.energy.reduce((total, frame) => total + frame, 0) / audio.energy.length
  const tempos = findTempos(audio.flux, 0, audio.flux.length)
  let best
  for (let start = 0; ; start = Math.min(start + 200, last)) {
    const stop = start + length
    const quiet = audio.energy.slice(start, stop).filter(value => value < reference * .22).length / length
    const coherent = Math.max(...tempos.map(({ period }) =>
      .6 * correlation(audio.flux, period, start, stop) +
      .2 * correlation(audio.flux, period, start, start + Math.floor(length / 2)) +
      .2 * correlation(audio.flux, period, start + Math.floor(length / 2), stop)))
    const score = coherent - quiet * .9
    if (!best || score > best.score) best = { start, stop, score }
    if (start === last) return best
  }
}

function fitPhase(pulse, period, from, to) {
  let best = { phase: 0, strength: -1 }
  for (let phase = 0; phase < period; phase += .5) {
    let sum = 0, count = 0
    for (let beat = from + phase; beat < to - 1; beat += period) {
      sum += interpolate(pulse, beat)
      count++
    }
    if (count && sum / count > best.strength) best = { phase, strength: sum / count }
  }
  return best
}

function detectBeat(audio, from, to) {
  const candidates = findTempos(audio.flux, from, to)
  const baseline = audio.pulse.slice(from, to).reduce((sum, value) => sum + value, 0) / (to - from)
  let best
  for (const candidate of candidates) {
    const radius = Math.max(1.25, candidate.bpm * .015)
    const low = Math.max(minimumBpm, Math.floor((candidate.bpm - radius) * 10) / 10)
    const high = Math.min(maximumBpm, candidate.bpm + radius)
    for (let step = 0; low + step / 10 <= high; step++) {
      const bpm = low + step / 10
      const period = 6000 / bpm
      const { phase, strength } = fitPhase(audio.pulse, period, from, to)
      const contrast = strength / Math.max(.0001, baseline)
      // Identical pulses can score at half and double tempo. Favor ordinary dance tempos only as a tie-breaker.
      const score = candidate.score + Math.min(contrast, 5) * .13 + (bpm >= 80 && bpm <= 180 ? .06 : 0)
      if (!best || score > best.score) best = { bpm, period, phase, contrast, score }
    }
  }
  return best
}

async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: { ffmpeg: { type: 'string' }, seconds: { type: 'string', default: '60' } },
  })
  if (positionals.length !== 2) throw new Error('用法：node clip.mjs <输入音频> <输出.mp3> [--seconds 60] [--ffmpeg 路径]')
  const [input, output] = positionals.map(file => resolve(file))
  const seconds = Number(values.seconds)
  if (!Number.isFinite(seconds) || seconds < 1.5 || seconds > 360) throw new Error('片段长度须为 1.5–360 秒')
  if (!existsSync(input) || !statSync(input).isFile()) throw new Error('找不到输入音频文件')
  if (extname(output).toLowerCase() !== '.mp3' || existsSync(output)) throw new Error('请指定一个尚未存在的 .mp3 输出文件')
  const ffmpeg = values.ffmpeg || process.env.FFMPEG_PATH || 'ffmpeg'
  const audio = await readEnvelopes(ffmpeg, input)
  if (audio.duration < 1.5) throw new Error('音频不足 1.5 秒')
  if (!audio.energy.some(value => value > .003)) throw new Error('音频几乎全程静音，无法确定节拍')
  const window = chooseWindow(audio, seconds)
  const beat = detectBeat(audio, window.start, window.stop)
  const duration = Math.min(seconds, audio.duration)
  const latestStart = audio.duration - duration
  const periodSeconds = beat.period / framesPerSecond
  const firstWindowBeat = (window.start + beat.phase) / framesPerSecond
  const beatTime = firstWindowBeat - Math.max(0, Math.ceil((firstWindowBeat - .04 - latestStart) / periodSeconds)) * periodSeconds
  const start = Math.min(latestStart, Math.max(0, beatTime - .04))
  const expectedOffset = ((beatTime - start) * framesPerSecond % beat.period + beat.period) % beat.period
  const fadeIn = Math.min(.035, duration / 20)
  const fadeOut = Math.min(.85, duration / 8)
  mkdirSync(dirname(output), { recursive: true })
  await run(ffmpeg, ['-n', '-ss', start.toFixed(3), '-i', input, '-t', duration.toFixed(3), '-map', '0:a:0',
    '-map_metadata', '-1', '-vn', '-af',
    `volume=-1.5dB,afade=t=in:st=0:d=${fadeIn},afade=t=out:st=${(duration - fadeOut).toFixed(3)}:d=${fadeOut}`,
    '-c:a', 'libmp3lame', '-ar', '44100', '-ac', '2', '-b:a', '192k', output])
  const clip = await readEnvelopes(ffmpeg, output)
  const bytes = statSync(output).size
  if (Math.abs(clip.duration - duration) > .08 || bytes > uploadLimit) throw new Error('导出片段未通过时长或大小验证')
  const exportedPhase = fitPhase(clip.pulse, beat.period, 0, clip.pulse.length).phase
  const phaseDifference = Math.abs(exportedPhase - expectedOffset)
  const offset = Math.min(phaseDifference, beat.period - phaseDifference) <= beat.period / 4 ? exportedPhase : expectedOffset
  const bpm = Math.round(beat.bpm)
  const tempoDriftMs = Math.round(clip.duration * Math.abs(beat.bpm - bpm) / bpm * 1000)
  const coherence = correlation(clip.flux, beat.period, 0, clip.flux.length)
  console.log(JSON.stringify({
    output, format: 'MP3', bytes, startSeconds: Number(start.toFixed(3)),
    endSeconds: Number((start + clip.duration).toFixed(3)), durationSeconds: Number(clip.duration.toFixed(3)),
    bpm, estimatedBpm: Number(beat.bpm.toFixed(1)), firstBeatOffsetMs: Math.round(offset * 10),
    confidence: coherence >= .48 && beat.contrast >= 1.55 && tempoDriftMs <= 100 && clip.duration >= 8 ? 'stable' : 'review',
    tempoDriftMs,
  }, null, 2))
}

main().catch(error => { console.error(error.message); process.exitCode = 1 })

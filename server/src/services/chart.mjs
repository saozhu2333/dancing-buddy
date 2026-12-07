import { generateWordChart, spellingTimes, timeAfterBeat } from '../../../shared/word-chart.mjs'
import { RequestError } from '../lib/request-error.mjs'

export function validateChart(chart, durationMs) {
  if (chart?.schemaVersion !== 2 || !Array.isArray(chart.levels) || !chart.levels.length || chart.levels.length > 5) {
    throw new RequestError(400, '请先生成包含 1～5 星难度的单词谱面')
  }
  const seen = new Set()
  const levels = chart.levels.map(level => {
    const { stars, steps } = level ?? {}
    if (!Number.isInteger(stars) || stars < 1 || stars > 5 || seen.has(stars) ||
      !Array.isArray(steps) || !steps.length || steps.length > 600) {
      throw new RequestError(400, '星级须为 1～5 星且不可重复，每个星级须有 1～600 题')
    }
    seen.add(stars)
    let previousEnd = -1
    const checked = steps.map((step, index) => {
      const { inputStartMs, hitAtMs } = step ?? {}
      const spellingMs = hitAtMs - inputStartMs
      const end = hitAtMs + timeAfterBeat(spellingMs)
      if (!Number.isInteger(inputStartMs) || !Number.isInteger(hitAtMs) ||
        inputStartMs < 0 || inputStartMs <= previousEnd || spellingMs < spellingTimes[stars] - 1 || end > durationMs) {
        throw new RequestError(400, `${stars} 星第 ${index + 1} 题无效。请检查答题时长、踩点顺序和音频长度`)
      }
      previousEnd = end
      return { inputStartMs, hitAtMs }
    })
    return { stars, steps: checked }
  })
  return { schemaVersion: 2, levels: levels.sort((a, b) => a.stars - b.stars) }
}

export function readWordChart(chart, song) {
  if (chart?.schemaVersion !== 1) return chart
  if (!Array.isArray(chart.steps) || !chart.steps.length) return null
  const generated = generateWordChart(song)
  if (generated.levels.length) return generated
  const steps = chart.steps.map(({ inputStartMs, hitAtMs }) => ({ inputStartMs, hitAtMs }))
  return { schemaVersion: 2, levels: [{ stars: 5, steps }] }
}

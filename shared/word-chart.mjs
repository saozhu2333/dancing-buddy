export const goodWindowMs = 140
export const spellingTimes = [0, 5000, 4250, 3500, 2750, 2000]

export function timeAfterBeat(spellingMs) {
  return Math.max(goodWindowMs, Math.ceil(spellingMs * 12 / 88))
}

export function makeTimedStep(bpm, stars, hitAtMs) {
  const subdivisionMs = 60000 / bpm / 4
  const spellingMs = Math.ceil(spellingTimes[stars] / subdivisionMs - 1e-9) * subdivisionMs
  return { inputStartMs: Math.round(hitAtMs - spellingMs), hitAtMs: Math.round(hitAtMs) }
}

export function generateWordChart({ bpm, offsetMs, durationMs }) {
  const levels = []
  if (![bpm, offsetMs, durationMs].every(Number.isFinite) || bpm <= 0 || offsetMs < 0 || durationMs <= offsetMs) {
    return { schemaVersion: 2, levels }
  }
  const halfBeatMs = 30000 / bpm
  for (let stars = 1; stars <= 5; stars++) {
    const steps = []
    let previousEnd = -1
    const firstBeat = Math.max(0, Math.floor((spellingTimes[stars] - offsetMs) / halfBeatMs))
    for (let beat = firstBeat; ; beat++) {
      const step = makeTimedStep(bpm, stars, offsetMs + beat * halfBeatMs)
      const end = step.hitAtMs + timeAfterBeat(step.hitAtMs - step.inputStartMs)
      if (end > durationMs) break
      if (step.inputStartMs <= previousEnd) continue
      steps.push(step)
      previousEnd = end
    }
    if (steps.length) levels.push({ stars, steps })
  }
  return { schemaVersion: 2, levels }
}

export function summarizeWordChart(chart) {
  return (chart?.levels ?? []).filter(level => level.steps?.length).map(({ stars, steps }) => ({
    stars,
    questionCount: steps.length,
    answerMs: steps[0].hitAtMs - steps[0].inputStartMs,
  }))
}

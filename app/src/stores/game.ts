import { defineStore } from 'pinia'
import { goodWindowMs, timeAfterBeat, type DifficultySummary, type Step, type WordChart } from '../../../shared/word-chart.mjs'
export { timeAfterBeat }

export type Grade = 'Perfect' | 'Great' | 'Good' | 'Miss'
export type EnglishHintMode = 'full' | 'timed' | 'hidden'
export type CriticalCombo = 3 | 5 | 9

export function isCriticalCombo(combo: number): combo is CriticalCombo {
  return combo === 3 || combo === 5 || combo === 9
}

export const hitWindows = { Perfect: 45, Great: 90, Good: goodWindowMs }
export const spellingOnlyPoints = 200
export type RoundStep = Step & { endAtMs: number }

export function prepareRoundSteps(steps: Step[], audioEndMs: number): RoundStep[] {
  return steps.map((step, index) => {
    const desiredEnd = step.hitAtMs + timeAfterBeat(step.hitAtMs - step.inputStartMs)
    const nextStart = steps[index + 1]?.inputStartMs ?? Infinity
    return {
      ...step,
      endAtMs: Math.max(step.hitAtMs + hitWindows.Good, Math.min(desiredEnd, nextStart, audioEndMs)),
    }
  })
}
export type Song = {
  id: number
  title: string
  artist: string
  durationMs: number
  bpm: number
  offsetMs: number
  theme: string
  version?: number | null
  audioUrl?: string
  credit?: { sourceUrl: string; licenseUrl: string; licenseName?: string; sampleUrl?: string }
  language?: string
  questionLevels?: DifficultySummary[]
  chart?: WordChart
}

export function gradeAtDistance(distance: number): Grade {
  return distance <= hitWindows.Perfect ? 'Perfect' : distance <= hitWindows.Great ? 'Great' : distance <= hitWindows.Good ? 'Good' : 'Miss'
}

export function newScore() {
  return {
    score: 0, combo: 0, maxCombo: 0, comboBonus: 0, timingBonus: 0,
    grade: '' as Grade | '', timingGrade: '' as Grade | '', lastSpellingCorrect: false,
    spellingCorrect: 0, spellingOnly: 0, counts: { Perfect: 0, Great: 0, Good: 0, Miss: 0 },
  }
}

export function judgeAnswer(score: ReturnType<typeof newScore>, timing: Grade, spelled: boolean, distance: number) {
  score.timingGrade = timing
  score.lastSpellingCorrect = spelled
  score.grade = spelled ? timing : 'Miss'
  score.counts[timing]++
  if (spelled) score.spellingCorrect++
  if (!spelled || timing === 'Miss') {
    score.combo = 0
    if (spelled) {
      score.spellingOnly++
      score.score += spellingOnlyPoints
    }
    return
  }
  score.combo++
  score.maxCombo = Math.max(score.maxCombo, score.combo)
  const comboBonus = Math.min(500, (score.combo - 1) * 50)
  const timingBonus = Math.max(0, Math.round(200 * (1 - distance / hitWindows.Good)))
  score.comboBonus += comboBonus
  score.timingBonus += timingBonus
  score.score += { Perfect: 1000, Great: 700, Good: 400 }[timing] + comboBonus + timingBonus
}

export const useGame = defineStore('game', {
  state: () => ({
    phase: 'idle' as 'idle' | 'loading' | 'playing' | 'paused' | 'finished',
    ...newScore(),
    volume: 0.65,
    calibration: 0,
    englishHintMode: 'timed' as EnglishHintMode,
    soundEffects: true,
  }),
  actions: {
    resetRound() {
      Object.assign(this, newScore())
    },
    judge(timing: Grade, spelled: boolean, distance: number) {
      judgeAnswer(this, timing, spelled, distance)
    },
  },
})


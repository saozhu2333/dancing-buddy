import { timeAfterBeat, type Song } from '../../stores/game'
import { generateWordChart, spellingTimes, summarizeWordChart } from '../../../../shared/word-chart.mjs'

type Difficulty = { stars: number; spellingMs: number; hitBeats: number[] }
type PracticeTrack = Song & { audioUrl: string; difficulties: Difficulty[] }

function level(stars: number, start: number, interval: number, count: number): Difficulty {
  return {
    stars,
    spellingMs: spellingTimes[stars],
    hitBeats: Array.from({ length: count }, (_, index) => start + index * interval),
  }
}

export const practiceTracks: PracticeTrack[] = [
  {
    id: -12, title: '甩葱歌', artist: '用户提供音源',
    durationMs: 60000, bpm: 124.75, offsetMs: 45, theme: 'cyan', version: 1,
    audioUrl: '/music/ievan-polkka-60s.mp3',
    difficulties: [level(2, 16, 12, 9), level(3, 14, 10, 11), level(4, 12, 8, 14)],
  },
]

const fire: Song = {
  id: -13, title: '火花', artist: '劲舞团',
  durationMs: 60000, bpm: 154, offsetMs: 40, theme: 'violet', version: 1,
  audioUrl: '/music/huohua-60s.mp3',
}
const fireChart = generateWordChart(fire)

export const bundledTracks: Song[] = [
  ...practiceTracks,
  { ...fire, chart: fireChart, questionLevels: summarizeWordChart(fireChart) },
]

export function makePracticeChart(track: PracticeTrack, difficulty: Difficulty) {
  const beatMs = 60000 / track.bpm
  // Keep the full spelling budget and snap the word reveal to a sixteenth note.
  const spellingBeats = Math.ceil(difficulty.spellingMs * 4 / beatMs - 1e-9) / 4
  let previousEnd = -1
  const steps = difficulty.hitBeats.map(beat => {
    const hitAtMs = Math.round(track.offsetMs + beat * beatMs)
    const inputStartMs = Math.round(track.offsetMs + (beat - spellingBeats) * beatMs)
    const endAtMs = hitAtMs + timeAfterBeat(hitAtMs - inputStartMs)
    if (inputStartMs <= previousEnd || endAtMs > track.durationMs) {
      throw new Error(`${track.title} 的 ${difficulty.stars} 星谱面时间超出范围`)
    }
    previousEnd = endAtMs
    return { inputStartMs, hitAtMs }
  })
  return { schemaVersion: 1, steps }
}

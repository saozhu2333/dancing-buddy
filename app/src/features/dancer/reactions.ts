import type { Grade } from '../../stores/game'

export type DancerReaction = { kind: 'ready' | Exclude<Grade, 'Miss'>; at: number }

export function readyReaction(now: number, offset: number, beatMs: number): DancerReaction {
  const nextBeat = Math.floor((now - offset) / beatMs) + 1
  return { kind: 'ready', at: offset + nextBeat * beatMs }
}

export type ScorePop = { at: number; grade: Exclude<Grade, 'Miss'>; points: number; side: number; drift: number; rise: number }

export function scorePop(at: number, grade: ScorePop['grade'], points: number): ScorePop {
  const side = Math.random() < .5 ? -1 : 1
  return { at, grade, points, side, drift: side * (12 + Math.random() * 23), rise: 30 + Math.random() * 19 }
}

export function perfectShake(now: number, pop?: ScorePop) {
  const elapsed = pop?.grade === 'Perfect' ? now - pop.at : Infinity
  if (elapsed < 0 || elapsed >= 180) return undefined
  const phase = elapsed / 180
  const strength = (1 - phase) ** 2
  const x = 4 * strength * Math.cos(phase * Math.PI * 8)
  const y = 2 * strength * Math.sin(phase * Math.PI * 6)
  return `${x.toFixed(2)}px ${y.toFixed(2)}px`
}

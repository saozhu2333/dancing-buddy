import { gradeAtDistance, isCriticalCombo, judgeAnswer, newScore, type CriticalCombo, type RoundStep } from '../../stores/game'
import { scorePop, type DancerReaction, type ScorePop } from '../dancer/reactions'
import { spaceIsWordSeparator, spellingOf } from '../../utils/vocabulary'

export function newDuelPlayer() {
  return { score: newScore(), index: 0, typed: '', missedAt: -Infinity, reaction: undefined as DancerReaction | undefined, scorePop: undefined as ScorePop | undefined, critical: undefined as {combo: CriticalCombo; at: number} | undefined }
}

export type DuelPlayer = ReturnType<typeof newDuelPlayer>

export function physicalKeyboardPlayer(bindings: [string, string], device: string, rightShift: boolean) {
  const [first, second] = bindings
  if (device === first && device === second) return rightShift ? 1 : 0
  if (device === first) return 0
  if (device === second) return 1
  return -1
}

export function duelBurst(player: DuelPlayer, now: number, finished: boolean) {
  const hit = player.critical
  if (!hit || finished) return
  const progress = Math.max(0, now - hit.at) / 1000
  if (progress < 1) return { combo: hit.combo, progress }
}

function judge(player: DuelPlayer, distance: number, spelled: boolean, now: number) {
  const previousScore = player.score.score
  judgeAnswer(player.score, gradeAtDistance(distance), spelled, distance)
  const grade = player.score.grade
  player.scorePop = grade && grade !== 'Miss' ? scorePop(now, grade, player.score.score - previousScore) : undefined
  player.index++
  player.typed = ''
  player.reaction = undefined
  if (player.score.grade === 'Miss') {
    if (!Number.isFinite(player.missedAt)) player.missedAt = now
    player.critical = undefined
  } else {
    player.missedAt = -Infinity
    if (isCriticalCombo(player.score.combo)) player.critical = { combo: player.score.combo, at: now }
  }
}

export function expireDuelSteps(player: DuelPlayer, steps: RoundStep[], words: {english: string}[], now: number) {
  while (steps[player.index] && now > steps[player.index].endAtMs) {
    const answer = spellingOf(words[player.index]?.english ?? '')
    judge(player, Infinity, Boolean(answer && answer === player.typed), now)
  }
}

export function enterDuelKey(player: DuelPlayer, steps: RoundStep[], words: {english: string}[], now: number, code: string) {
  expireDuelSteps(player, steps, words, now)
  const step = steps[player.index]
  if (!step || now < step.inputStartMs) return
  const english = words[player.index]?.english ?? ''
  const answer = spellingOf(english)
  if (code === 'Space' && spaceIsWordSeparator(english, player.typed, answer)) return
  if (code === 'Space' || code === 'Hit') {
    judge(player, Math.abs(now - step.hitAtMs), Boolean(answer && player.typed === answer), now)
    return player.score.grade
  } else if (code === 'Backspace') {
    if (!player.typed) return
    player.typed = player.typed.slice(0, -1)
    if (player.reaction?.kind === 'ready') player.reaction = undefined
    return 'letter'
  } else if (/^[A-Z]$/.test(code) && player.typed.length < answer.length && player.typed !== answer) {
    player.typed += code.toLowerCase()
    return player.typed === answer ? 'complete' : 'letter'
  }
}

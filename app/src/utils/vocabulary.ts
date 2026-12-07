import type { EnglishHintMode, RoundStep } from '../stores/game'

type Word = { chinese: string; english: string }
export type ImportedWord = Word & { id: number; part: string | null }
export type WordBank = { id: number; name: string; wordCount: number; libraryId: number; libraryName: string }

export function spellingOf(english: string) {
  return spellingKey(english).toLowerCase().replace(/[^a-z]/g, '')
}

export const punctuationKeys = ["'", '-', '.']

export function spellingKey(key: string) {
  return key.normalize('NFKD').replace(/\p{M}/gu, '').replace(/[’‘]/g, "'").replace(/[‐‑–—]/g, '-')
}

export function spellingSeparators(english: string) {
  const separators = new Map<number, string>()
  let letters = 0
  for (const character of spellingKey(english.trim()).toLowerCase()) {
    if (/^[a-z]$/.test(character)) {
      letters++
    } else if (/\s/.test(character) || punctuationKeys.includes(character)) {
      const separator = /\s/.test(character) ? ' ' : character
      separators.set(letters, (separators.get(letters) ?? '') + separator)
    }
  }
  return separators
}

export function spaceIsWordSeparator(english: string, typed: string, answer: string) {
  if (!typed || typed === answer || !answer.startsWith(typed)) return false
  return /[ -]/.test(spellingSeparators(english).get(typed.length) ?? '')
}

export function spellingHintStage(mode: EnglishHintMode, step: RoundStep | undefined, now: number, spelled: boolean) {
  if (!step || now < step.inputStartMs || mode === 'hidden') return 0
  if (mode === 'full') return 2
  if (spelled) return 0
  const elapsed = (now - step.inputStartMs) / (step.hitAtMs - step.inputStartMs)
  return elapsed >= .8 ? 2 : elapsed >= .5 ? 1 : 0
}

export function spellingSlots(english: string) {
  let letterIndex = 0
  return Array.from(english.normalize('NFC').trim()).flatMap<{ character: string; letterIndex: number | null }>(character => {
    const letters = spellingOf(character)
    if (!letters) return [{ character, letterIndex: null }]
    return Array.from(letters, letter => ({ character: letters.length === 1 ? character : letter, letterIndex: letterIndex++ }))
  })
}

export function drawWords(pool: Word[], count: number): Word[] {
  if (!pool.length) return []
  const result: Word[] = []
  while (result.length < count) {
    const round = [...pool]
    for (let end = round.length - 1; end > 0; end--) {
      const index = Math.floor(Math.random() * (end + 1))
      ;[round[end], round[index]] = [round[index], round[end]]
    }
    if (round.length > 1 && round[0] === result.at(-1)) round.push(round.shift()!)
    result.push(...round.slice(0, count - result.length))
  }
  return result
}

function differentDuelPair(pool: Word[]): [Word, Word] | undefined {
  let first: { word: Word; spelling: string; meaning: string } | undefined
  let otherSpelling: Word | undefined
  let otherMeaning: Word | undefined
  for (const word of pool) {
    const spelling = spellingOf(word.english)
    const meaning = word.chinese.trim()
    if (!spelling || !meaning) continue
    if (!first) {
      first = { word, spelling, meaning }
      continue
    }
    if (spelling !== first.spelling && meaning !== first.meaning) return [first.word, word]
    if (spelling !== first.spelling) otherSpelling = word
    if (meaning !== first.meaning) otherMeaning = word
    if (otherSpelling && otherMeaning) return [otherSpelling, otherMeaning]
  }
}

export function hasDuelVocabulary(pool: Word[]) {
  return Boolean(differentDuelPair(pool))
}

export function drawDuelWords(pool: Word[], count: number): [Word[], Word[]] | undefined {
  const spellings = new Map<string, Word>()
  const meanings = new Set<string>()
  const shuffled = drawWords(pool, pool.length)
  for (const word of shuffled) {
    const spelling = spellingOf(word.english)
    const meaning = word.chinese.trim()
    if (!spelling || !meaning || spellings.has(spelling) || meanings.has(meaning)) continue
    spellings.set(spelling, word)
    meanings.add(meaning)
  }
  // The first randomly chosen translation can block two otherwise distinct entries.
  if (spellings.size < 2) {
    const pair = differentDuelPair(shuffled)
    if (!pair) return
    return [drawWords([pair[0]], count), drawWords([pair[1]], count)]
  }

  // Pair nearby lengths while keeping each normalized spelling in one player's deck.
  const ordered = [...spellings].sort(([one], [two]) => one.length - two.length).map(([, word]) => word)
  const decks: [Word[], Word[]] = [[], []]
  for (let index = 0; index < ordered.length; index += 2) {
    const side = Math.random() < .5 ? 0 : 1
    decks[side].push(ordered[index])
    if (ordered[index + 1]) decks[1 - side].push(ordered[index + 1])
  }
  return [drawWords(decks[0], count), drawWords(decks[1], count)]
}

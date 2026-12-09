<script setup lang="ts">
import { computed } from 'vue'
import OnScreenKey from '../ui/OnScreenKey.vue'
import { hitWindows, type EnglishHintMode, type RoundStep } from '../../stores/game'
import { spellingHintStage, spellingOf, spellingSlots } from '../../utils/vocabulary'

const props = defineProps<{
  word: { english: string; chinese: string }
  step: RoundStep
  now: number
  typed: string
  hint: EnglishHintMode
  pressed?: boolean
  disabled?: boolean
  hitLabel?: string
}>()
const emit = defineEmits<{ hit: [stamp: number] }>()

const slots = computed(() => spellingSlots(props.word.english))
const answer = computed(() => spellingOf(props.word.english))
const wordReady = computed(() => Boolean(answer.value && props.typed === answer.value))
const spellingMismatch = computed(() => Boolean(props.typed && !answer.value.startsWith(props.typed)))
const offsetToBeat = computed(() => props.now - props.step.hitAtMs)
const inHitZone = computed(() => Math.abs(offsetToBeat.value) <= hitWindows.Good)
const canHit = computed(() => wordReady.value && inHitZone.value)
const trackDuration = computed(() => props.step.endAtMs - props.step.inputStartMs)
const targetPosition = computed(() => 100 * (props.step.hitAtMs - props.step.inputStartMs) / trackDuration.value)
const windowWidth = computed(() => 200 * hitWindows.Good / trackDuration.value)
const cursorPosition = computed(() => Math.max(0, Math.min(100, 100 * (props.now - props.step.inputStartMs) / trackDuration.value)))
const hintStage = computed(() => spellingHintStage(props.hint, props.step, props.now, wordReady.value))

function displayedLetter(character: string, index: number) {
  if (props.hint === 'full') return character
  return props.typed[index] || (hintStage.value === 2 || (hintStage.value === 1 && index === 0) ? character : '')
}
</script>

<template>
  <div class="word-cue">
    <div class="word-prompt">
      <div class="word-meaning">{{ word.chinese }}</div>
      <div class="word-card" :class="{ solved: wordReady }" lang="en">
        <template v-for="(slot, index) in slots" :key="index">
          <span v-if="slot.letterIndex === null" class="word-separator" aria-hidden="true">{{ slot.character }}</span>
          <span v-else class="letter-slot"
            :class="{
              filled: slot.letterIndex < typed.length,
              next: slot.letterIndex === typed.length && !wordReady,
              incorrect: slot.letterIndex < typed.length && typed[slot.letterIndex] !== answer[slot.letterIndex],
            }">{{ displayedLetter(slot.character, slot.letterIndex) }}</span>
        </template>
      </div>
      <span class="word-length">{{ answer.length }} 个字母</span>
    </div>
    <p class="word-entry" :class="{ 'spelling-mismatch': spellingMismatch }">
      <span v-if="spellingMismatch">拼写不符，按退格修改</span>
      <span v-else-if="offsetToBeat > hitWindows.Good">{{ wordReady ? '踩点已过，进度条走完后结算' : '踩点已过，仍可完成拼写' }}</span>
      <span v-else-if="wordReady">光点经过判定区白线时按空格</span>
      <span v-else-if="!typed">{{ slots.length > answer.length ? '只输入字母，空格和符号会自动跳过' : '拼写英文' }}</span>
    </p>
    <div class="timing" :class="{ 'in-zone': inHitZone, 'can-hit': canHit }">
      <div class="timing-track" aria-hidden="true">
        <div class="timing-fill" :style="{ width: cursorPosition + '%' }"></div>
        <div class="timing-window" :style="{ left: targetPosition + '%', width: windowWidth + '%' }"></div>
        <div class="timing-target" :style="{ left: targetPosition + '%' }"></div>
        <div class="timing-cursor" :style="{ left: cursorPosition + '%' }"></div>
      </div>
      <OnScreenKey class="space-key" :class="{ pressed }" :disabled="disabled" :aria-label="hitLabel"
        @press="stamp => emit('hit', stamp)">踩点</OnScreenKey>
    </div>
  </div>
</template>

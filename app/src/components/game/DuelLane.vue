<script setup lang="ts">
import { computed } from 'vue'
import type { EnglishHintMode, RoundStep } from '../../stores/game'
import WordCue from './WordCue.vue'
import OnScreenKey from '../ui/OnScreenKey.vue'
import { duelBurst, type DuelPlayer } from '../../features/game/duel'

const props = defineProps<{
  number: 1 | 2; player: DuelPlayer; step?: RoundStep; word?: { english: string; chinese: string };
  now: number; hint: EnglishHintMode; virtual: boolean; playing: boolean; finished: boolean;
}>()
const emit = defineEmits<{ key: [code: string, stamp: number] }>()
const keys = ['QWERTYUIOP','ASDFGHJKL','ZXCVBNM']
const burst = computed(() => duelBurst(props.player, props.now, props.finished))
const hasCue = computed(() => Boolean(props.step && props.word))
const activeWord = computed(() => Boolean(hasCue.value && !props.finished && props.now >= (props.step?.inputStartMs ?? Infinity)))
const waitingWord = computed(() => hasCue.value && !activeWord.value)
</script>

<template>
  <section class="duel-lane" :data-player="number" :aria-label="`${number}P 玩家`">
    <header class="duel-lane-head"><strong>{{ number }}P</strong></header>
    <div class="duel-prompt">
      <div class="duel-grade" aria-live="polite">
        <strong v-if="player.score.grade" :class="player.score.grade.toLowerCase()">{{ player.score.grade }}</strong>
        <span v-if="player.score.combo"> × {{ player.score.combo }}</span>
        <strong v-if="burst" class="critical-grade" :data-combo="burst.combo">暴击</strong>
      </div>
      <div class="duel-cue-area">
        <WordCue v-if="step && word" :word="word" :step="step" :now="now"
          :typed="player.typed" :hint="hint" :disabled="!playing || waitingWord" :hit-label="number + 'P 单词踩点'"
          :class="{ waiting: waitingWord }" :inert="waitingWord" :aria-hidden="waitingWord ? 'true' : undefined"
          @hit="stamp => emit('key', 'Hit', stamp)" />
        <p v-if="!activeWord" class="notice duel-cue-notice">{{ finished ? `最高连击 ${player.score.maxCombo}` : now < 0 ? `准备 · ${Math.ceil(-now / 1000)}` : step ? '等待下一题' : '答题结束' }}</p>
      </div>
    </div>
    <div v-if="virtual && playing" class="virtual-keyboard" :aria-label="`${number}P 虚拟键盘`">
      <div v-for="row in keys" :key="row" class="letter-row">
        <OnScreenKey v-for="letter in row" :key="letter" :aria-label="`${number}P ${letter}`"
          @press="stamp => emit('key', letter, stamp)">{{ letter }}</OnScreenKey>
      </div>
      <div class="letter-row">
        <OnScreenKey class="duel-wide-key" @press="stamp => emit('key', 'Backspace', stamp)">退格</OnScreenKey>
        <OnScreenKey class="duel-wide-key" :aria-label="`${number}P 踩点`" @press="stamp => emit('key', 'Hit', stamp)">踩点</OnScreenKey>
      </div>
    </div>
    <footer>连击奖励 +{{ player.score.comboBonus }} · 踩点奖励 +{{ player.score.timingBonus }}</footer>
  </section>
</template>

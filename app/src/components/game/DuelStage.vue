<script setup lang="ts">
import { computed } from 'vue'
import PixelDancer from './PixelDancer.vue'
import CriticalBurst from './CriticalBurst.vue'
import DancerFeedback from './DancerFeedback.vue'
import { dancePoseAtBeat, dancerMotion, idlePose, victoryPose } from '../../features/dancer/dance'
import { duelBurst, type DuelPlayer } from '../../features/game/duel'
import { perfectShake } from '../../features/dancer/reactions'
import type { Song } from '../../stores/game'

const props = defineProps<{ players: [DuelPlayer, DuelPlayer]; now: number; song: Song; finished: boolean }>()
const stageShake = computed(() => props.finished ? undefined : props.players.map(player => perfectShake(props.now, player.scorePop)).find(Boolean))
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)')
const leader = computed(() => Math.sign(props.players[0].score.score - props.players[1].score.score))
const standing = computed(() => leader.value === 0 ? '比分持平' : `${leader.value > 0 ? 1 : 2}P 领先`)
const dancers = computed(() => ([1, 2] as const).map(number => {
  const player = props.players[number - 1]
  const skin = number === 1 ? 'star-pilot' : 'neon-cat'
  const motion = dancerMotion[skin]
  const miss = !props.finished && Number.isFinite(player.missedAt)
  const burst = duelBurst(player, props.now, props.finished)
  const position = leader.value === 0 ? 'even' : leader.value === (number === 1 ? 1 : -1) ? 'front' : 'back'
  let pose = idlePose
  if (miss) pose = motion.downcast[reducedMotion.matches || props.now - player.missedAt >= 100 ? 1 : 0]
  else if (props.finished) pose = victoryPose
  else if (burst) pose = motion.critical[reducedMotion.matches ? 3 : Math.floor(burst.progress * 4)]
  else if (!reducedMotion.matches) pose = dancePoseAtBeat(skin, (props.now - props.song.offsetMs) * props.song.bpm / 60000)
  return { number, skin, score: player.score.score, miss, burst, pose, position, reaction: props.finished ? undefined : player.reaction, combo: player.score.combo, scorePop: props.finished ? undefined : player.scorePop }
}))
const stageBurst = computed(() => {
  const [one, two] = dancers.value.map(dancer => dancer.burst)
  if (!one || !two) return one ?? two
  if (one.combo !== two.combo) return one.combo > two.combo ? one : two
  return one.progress <= two.progress ? one : two
})
</script>

<template>
  <section class="duel-stage" aria-label="共用舞台" :data-shaking="stageShake ? 'perfect' : undefined" :style="{ '--stage-shake': stageShake }">
    <div class="grid-floor" aria-hidden="true"></div>
    <div class="side-lights" aria-hidden="true"></div>
    <CriticalBurst v-if="stageBurst" :combo="stageBurst.combo" :progress="stageBurst.progress" />
    <div class="duel-scoreboard" aria-label="实时比分">
      <div v-for="dancer in dancers" :key="dancer.number" class="duel-score" :data-player="dancer.number">
        <strong>{{ dancer.number }}P</strong><b>{{ dancer.score.toLocaleString() }}</b>
      </div>
    </div>
    <p class="duel-standing" role="status">{{ standing }}</p>
    <div v-for="dancer in dancers" :key="dancer.number" class="duel-dancer" :data-player="dancer.number" :data-position="dancer.position">
      <span>{{ dancer.number }}P</span>
      <DancerFeedback v-slot="{ pose, glow, ghost }" :pose="dancer.pose" :now="now" :reaction="dancer.reaction"
        :score-pop="dancer.scorePop" :combo="dancer.combo" :active="!finished" :downcast="dancer.miss" :critical="dancer.burst?.progress">
        <PixelDancer :pose="pose" :glow="glow" :ghost="ghost" :downcast="dancer.miss" :skin-id="dancer.skin" :duel-player="dancer.number" />
      </DancerFeedback>
    </div>
  </section>
</template>

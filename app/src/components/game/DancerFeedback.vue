<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, shallowRef, watch } from 'vue'
import type { Pose } from '../../features/dancer/dance'
import type { DancerReaction, ScorePop } from '../../features/dancer/reactions'

const props = defineProps<{ pose: Pose; now: number; reaction?: DancerReaction; scorePop?: ScorePop; combo: number; active: boolean; downcast?: boolean; critical?: number }>()
const preference = window.matchMedia('(prefers-reduced-motion: reduce)')
const reduced = ref(preference.matches)
const updatePreference = (event: MediaQueryListEvent) => { reduced.value = event.matches }
onMounted(() => preference.addEventListener('change', updatePreference))
onUnmounted(() => preference.removeEventListener('change', updatePreference))

const previousPose = shallowRef<{ pose: Pose; at: number }>()
watch(() => props.pose, (_pose, previous) => {
  previousPose.value = props.active && !props.downcast && !reduced.value ? { pose: previous, at: props.now } : undefined
})
const ghost = computed(() => {
  if (!props.active || props.downcast || reduced.value || !previousPose.value) return
  const elapsed = props.now - previousPose.value.at
  if (elapsed >= 0 && elapsed < 95) return { pose: previousPose.value.pose, opacity: (.14 * (1 - elapsed / 95)).toFixed(3) }
})
const comboTier = computed(() => props.combo >= 9 ? 9 : props.combo >= 5 ? 5 : props.combo >= 3 ? 3 : 0)
const floating = computed(() => {
  const pop = props.scorePop
  if (!pop || pop.points <= 0) return
  const life = (props.now - pop.at) / 760
  if (life < 0 || life >= 1) return
  const flight = 1 - (1 - life) ** 2
  return {
    pop,
    style: {
      left: pop.side < 0 ? '6%' : '94%',
      opacity: Math.min(1, (1 - life) * 3),
      translate: reduced.value ? '-50% 0' : `calc(-50% + ${pop.drift * flight}px) ${-pop.rise * flight}px`,
    },
  }
})

const tiers = {
  ready: { duration: 150, strength: .035, count: 0, spread: 0 },
  Good: { duration: 230, strength: .07, count: 5, spread: 12 },
  Great: { duration: 300, strength: .13, count: 9, spread: 20 },
  Perfect: { duration: 360, strength: .2, count: 14, spread: 28 },
}
const effect = computed(() => {
  if (props.downcast) return
  if (props.critical !== undefined && props.critical >= .75) {
    return { kind: 'Perfect' as const, life: (props.critical - .75) * 4, landing: true }
  }
  const reaction = props.reaction
  if (!reaction) return
  const life = (props.now - reaction.at) / tiers[reaction.kind].duration
  if (life >= 0 && life < 1) return { kind: reaction.kind, life, landing: false }
})
const bodyStyle = computed(() => {
  const hit = effect.value
  if (!hit || props.pose.airborne || props.pose.view || props.pose.rotation || props.critical !== undefined || reduced.value) return
  const { life, kind } = hit
  const dip = life < .16 ? life / .16 : Math.max(0, 1 - (life - .16) / .25)
  const rebound = life > .41 ? Math.sin((life - .41) / .59 * Math.PI) * .32 : 0
  const depth = tiers[kind].strength * (dip - rebound)
  return { transform: `scale(${1 + depth * .57}, ${1 - depth})` }
})
const reactedPose = computed(() => {
  const hit = effect.value
  return hit?.kind === 'ready' && hit.life < .5 && bodyStyle.value
    ? { ...props.pose, headDrop: (props.pose.headDrop ?? 0) + 1 }
    : props.pose
})
const pixels = computed(() => {
  const hit = effect.value
  if (!hit || reduced.value) return []
  const { count, spread } = tiers[hit.kind]
  return Array.from({ length: count }, (_, index) => {
    const life = hit.life
    const direction = index % 2 === 0 ? 1 : -1
    const speed = .35 + ((index * 7) % 11) / 16
    const jump = 4 + ((index * 5) % 9)
    const travel = Math.sqrt(life)
    return {
      x: Math.round(22 + direction * (2 + spread * speed * travel)),
      y: Math.round(39 - Math.sin(life * Math.PI) * jump - life * (index % 3)),
      size: index % 3 ? 1 : 2,
      highlight: index % 3 === 0,
    }
  })
})
</script>

<template>
  <div class="dancer-feedback">
    <div v-if="ghost" class="dancer-feedback-ghost" :style="{ opacity: ghost.opacity }" aria-hidden="true">
      <slot :pose="ghost.pose" :glow="false" :ghost="true" />
    </div>
    <div class="dancer-feedback-body" :style="bodyStyle"><slot :pose="reactedPose" :glow="active && !downcast" :ghost="false" /></div>
    <span v-if="active && combo > 0" class="dancer-combo" :data-tier="comboTier" aria-hidden="true"><small>连击</small> ×{{ combo }}</span>
    <span v-if="floating" class="dancer-score-pop" :data-grade="floating.pop.grade" :style="floating.style" aria-hidden="true">+{{ floating.pop.points.toLocaleString() }}</span>
    <svg v-if="effect && effect.kind !== 'ready'" class="dancer-feedback-sparks" viewBox="0 0 44 43"
      :data-hit="effect.kind" :data-landing="effect.landing || undefined" aria-hidden="true" focusable="false">
      <g :opacity="reduced ? 0.64 : 1 - effect.life">
        <ellipse v-if="effect.kind !== 'Good' || reduced" cx="22" cy="39" :rx="reduced ? 12 : 6 + effect.life * 22"
          :ry="reduced ? 2 : 1 + effect.life * 2" fill="none" stroke="currentColor" stroke-width="0.75" />
        <g shape-rendering="crispEdges">
          <rect v-for="(pixel, index) in pixels" :key="index" :x="pixel.x" :y="pixel.y" :width="pixel.size" :height="pixel.size"
            :fill="pixel.highlight ? '#fff1ba' : 'currentColor'" />
        </g>
      </g>
    </svg>
  </div>
</template>

<style scoped>
.dancer-feedback { position: relative; width: fit-content; }
.dancer-feedback-body { position: relative; transform-origin: 50% 91%; }
.dancer-feedback-ghost { position: absolute; inset: 0; pointer-events: none; }
.dancer-feedback-ghost :deep(.pixel-dancer) { filter: saturate(.72); }
.dancer-combo, .dancer-score-pop { position: absolute; z-index: 2; pointer-events: none; font-weight: 800; font-variant-numeric: tabular-nums; white-space: nowrap; text-shadow: 0 1px 3px #120b20, 0 0 5px #120b20; }
.dancer-combo { top: 4%; left: 87%; padding: 2px 5px; border: 1px solid currentColor; border-radius: 4px; color: #e1d1ff; background: #211331db; font-size: clamp(10px, 1.5dvh, 17px); }
.dancer-combo small { font-size: .8em; }
.dancer-combo[data-tier="3"] { color: #ffc879; }
.dancer-combo[data-tier="5"] { color: #79f7ee; }
.dancer-combo[data-tier="9"] { color: #efa4ff; }
.dancer-score-pop { top: 43%; color: #ddf4ff; font-size: clamp(14px, 2.3dvh, 29px); }
.dancer-score-pop[data-grade="Great"] { color: #96faff; }
.dancer-score-pop[data-grade="Perfect"] { color: #ffe18b; }
.dancer-feedback-sparks { position: absolute; inset: 0; width: 100%; height: 100%; overflow: visible; pointer-events: none; color: var(--theme); }
.dancer-feedback-sparks[data-hit="Perfect"] { color: #ffe680; }
</style>

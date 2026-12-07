<script setup lang="ts">
import { computed } from 'vue'
import type { CriticalCombo } from '../../stores/game'

const props = defineProps<{ combo: CriticalCombo; progress: number }>()
const tiers = {
  3: { color: '#ffce79', secondary: '#ffe9b3', rings: 1, sparks: 8 },
  5: { color: '#56f3e8', secondary: '#c9ffff', rings: 2, sparks: 12 },
  9: { color: '#e79aff', secondary: '#ffe396', rings: 3, sparks: 18 },
}
const tier = computed(() => tiers[props.combo])
</script>

<template>
  <div class="critical-burst" :data-combo="combo" aria-hidden="true"
    :style="{ '--burst-color': tier.color, '--burst-highlight': tier.secondary, '--burst-progress': progress, '--burst-opacity': 1 - progress }">
    <div class="burst-light"></div>
    <div class="burst-waves">
      <i v-for="ring in tier.rings" :key="`ring-${ring}`" class="burst-ring" :style="{ '--ring-index': ring - 1 }"></i>
      <i v-for="spark in tier.sparks" :key="`spark-${spark}`" class="burst-spark"
        :style="{ '--angle': `${spark * (360 / tier.sparks)}deg`, '--travel': spark % 2 ? 1 : .75 }"></i>
    </div>
  </div>
</template>

<style scoped>
.critical-burst { position: absolute; z-index: 0; inset: 0; pointer-events: none; color: var(--burst-color); }
.burst-light { position: absolute; inset: 0; background: radial-gradient(ellipse at 50% 38%, color-mix(in srgb, currentColor 38%, transparent), transparent 61%); opacity: var(--burst-opacity); }
.critical-burst[data-combo="9"] .burst-light { box-shadow: inset 0 0 42px color-mix(in srgb, currentColor 55%, transparent); }
.burst-waves { position: absolute; top: 38%; left: 50%; width: min(66%, 540px); aspect-ratio: 1; translate: -50% -50%; }
.burst-ring { position: absolute; inset: 0; border: 2px solid; border-radius: 50%; box-shadow: 0 0 20px currentColor, inset 0 0 16px currentColor; opacity: calc(var(--burst-opacity) * .74); transform: scale(calc(.26 + var(--burst-progress) * 1.1 + var(--ring-index) * .16)); }
.burst-ring:nth-child(2) { border-color: var(--burst-highlight); box-shadow: none; }
.burst-ring:nth-child(3) { border-style: dashed; box-shadow: none; }
.burst-spark { position: absolute; top: 50%; left: 50%; width: 12px; height: 3px; border-radius: 1px; background: var(--burst-highlight); box-shadow: 0 0 9px currentColor; opacity: var(--burst-opacity); transform: rotate(var(--angle)) translateX(calc(34px + clamp(95px, 28vw, 280px) * var(--travel) * var(--burst-progress))); }
.burst-spark:nth-child(even) { width: 6px; height: 6px; background: currentColor; }
@media (prefers-reduced-motion: reduce) {
  .burst-light { opacity: .35; }
  .burst-spark { display: none; }
  .burst-ring { opacity: .5; transform: scale(calc(.66 + var(--ring-index) * .14)); }
}
</style>

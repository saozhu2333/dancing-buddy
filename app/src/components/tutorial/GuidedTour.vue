<script setup lang="ts">
import { nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import TourPortrait from './TourPortrait.vue'

const props = defineProps<{ step: number; total: number; title: string; speech: string; targets: string[]; focus?: boolean }>()
const card = ref<HTMLElement>()
const heading = ref<HTMLElement>()
const hole = ref<DOMRect>()
let frame = 0
let observer: ResizeObserver | undefined
let mutationObserver: MutationObserver | undefined

function update() {
  const boxes = props.targets.flatMap(selector => {
    const element = document.querySelector(selector)
    return element?.getClientRects().length ? [element.getBoundingClientRect()] : []
  })
  if (!boxes.length) {
    hole.value = undefined
    return
  }
  const bottomLimit = card.value?.getBoundingClientRect().top ?? innerHeight
  const left = Math.max(0, Math.min(...boxes.map(box => box.left)) - 5)
  const right = Math.min(innerWidth, Math.max(...boxes.map(box => box.right)) + 5)
  const top = Math.max(0, Math.min(...boxes.map(box => box.top)) - 5)
  const bottom = Math.min(bottomLimit, Math.max(...boxes.map(box => box.bottom)) + 5)
  if (bottom <= top || right <= left) hole.value = undefined
  else if (hole.value?.left !== left || hole.value.top !== top || hole.value.right !== right || hole.value.bottom !== bottom) {
    hole.value = new DOMRect(left, top, right - left, bottom - top)
  }
}

function schedule() {
  if (frame) return
  frame = requestAnimationFrame(() => {
    frame = 0
    update()
  })
}

async function follow() {
  await nextTick()
  observer?.disconnect()
  if (card.value) observer?.observe(card.value)
  for (const selector of props.targets) {
    const element = document.querySelector(selector)
    if (element) observer?.observe(element)
  }
  if (props.focus) {
    heading.value?.focus({ preventScroll: true })
    const selector = props.targets[0]
    const target = selector ? document.querySelector(selector) : null
    const bounds = target?.getBoundingClientRect()
    const limit = card.value?.getBoundingClientRect().top ?? innerHeight
    if (bounds && (bounds.top < 12 || bounds.bottom > limit - 12)) {
      window.scrollTo({ top: window.scrollY + bounds.top - 16, behavior: 'instant' })
    }
  }
  update()
}

watch(() => [props.step, props.focus, ...props.targets], follow, { flush: 'post' })

onMounted(() => {
  observer = new ResizeObserver(schedule)
  // Lists, the active question and the round controls can mount asynchronously.
  const stage = document.querySelector('main.shell')
  if (stage) {
    mutationObserver = new MutationObserver(schedule)
    mutationObserver.observe(stage, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'open'] })
  }
  window.addEventListener('scroll', schedule, { passive: true })
  window.addEventListener('resize', schedule)
  void follow()
})

onUnmounted(() => {
  observer?.disconnect()
  mutationObserver?.disconnect()
  window.removeEventListener('scroll', schedule)
  window.removeEventListener('resize', schedule)
  cancelAnimationFrame(frame)
})
</script>

<template>
  <Teleport to="body">
    <div class="tour-mask" aria-hidden="true">
      <template v-if="hole">
        <span class="tour-spotlight" :style="{ left: hole.left + 'px', top: hole.top + 'px', width: hole.width + 'px', height: hole.height + 'px' }"></span>
        <span class="tour-shield" :style="{ bottom: 'auto', height: hole.top + 'px' }"></span>
        <span class="tour-shield" :style="{ top: hole.bottom + 'px' }"></span>
        <span class="tour-shield" :style="{ right: 'auto', width: hole.left + 'px', top: hole.top + 'px', height: hole.height + 'px' }"></span>
        <span class="tour-shield" :style="{ left: hole.right + 'px', top: hole.top + 'px', height: hole.height + 'px' }"></span>
      </template>
      <span v-else class="tour-shield"></span>
    </div>
    <section ref="card" class="tour-card" aria-labelledby="tour-heading">
      <TourPortrait />
      <div class="tour-copy">
        <p class="tour-progress">紫电舞者 <span>{{ step }} / {{ total }}</span></p>
        <div aria-live="polite" aria-atomic="true">
          <h2 id="tour-heading" ref="heading" tabindex="-1">{{ title }}</h2>
          <p>{{ speech }}</p>
        </div>
        <div class="tour-actions"><slot /></div>
      </div>
    </section>
  </Teleport>
</template>

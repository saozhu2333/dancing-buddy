<script setup lang="ts">
import { onMounted, ref } from 'vue'

const props = defineProps<{ kind: 'virtual' | 'shared' | 'physical' }>()
const canvas = ref<HTMLCanvasElement>()

onMounted(() => {
  const context = canvas.value?.getContext('2d')
  if (!context) return
  const ink = '#0d1022'
  const trim = '#574b85'
  const plate = '#292446'
  const lavender = '#c4a1ff'
  const cyan = '#73e4ff'
  const gold = '#ffd0a0'
  function block(color: string, x: number, y: number, w: number, h: number) {
    context!.fillStyle = color
    context!.fillRect(x, y, w, h)
  }

  function keyboard(x: number, y: number, keys: number, accent: string, split = false) {
    const width = keys * 3 + 5
    block(ink, x - 1, y - 1, width + 2, 13)
    block(trim, x, y, width, 11)
    block(plate, x + 1, y + 1, width - 2, 8)
    for (let index = 0; index < keys; index++) {
      const color = split && index >= Math.ceil(keys / 2) ? cyan : accent
      block(color, x + 2 + index * 3, y + 2, 2, 2)
      block(color, x + 2 + index * 3, y + 5, 2, 2)
    }
    block('#e3d8fa', x + Math.floor(width / 3), y + 8, Math.floor(width / 3), 1)
  }

  if (props.kind === 'virtual') {
    block(ink, 5, 3, 33, 24)
    block(cyan, 7, 5, 29, 20)
    block('#183b51', 9, 7, 25, 16)
    block('#45829d', 11, 9, 20, 3)
    keyboard(11, 15, 5, cyan)
    block(ink, 29, 19, 3, 9)
    block('#e7fcff', 30, 20, 1, 7)
    block('#e7fcff', 31, 24, 5, 2)
    block(cyan, 34, 27, 2, 3)
  } else if (props.kind === 'shared') {
    block(lavender, 9, 5, 12, 2)
    block(cyan, 23, 5, 12, 2)
    block(lavender, 13, 8, 2, 3)
    block(cyan, 29, 8, 2, 3)
    keyboard(4, 15, 10, lavender, true)
  } else {
    block(gold, 16, 4, 2, 3)
    block(gold, 35, 12, 2, 4)
    keyboard(4, 7, 7, gold)
    keyboard(13, 18, 8, lavender)
  }
})
</script>

<template>
  <canvas ref="canvas" class="keyboard-pixel" width="44" height="32" aria-hidden="true"></canvas>
</template>

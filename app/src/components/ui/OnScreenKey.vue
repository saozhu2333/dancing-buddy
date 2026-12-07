<script setup lang="ts">
const emit = defineEmits<{ press: [stamp: number] }>()

function pressPointer(event: PointerEvent) {
  if (event.pointerType !== 'touch' && event.button === 0) emit('press', event.timeStamp)
}
</script>

<template>
  <button class="on-screen-key" type="button"
    @touchstart.prevent="event => emit('press', event.timeStamp)"
    @pointerdown.prevent="pressPointer"
    @click="event => { if (event.detail === 0) emit('press', event.timeStamp) }">
    <slot />
  </button>
</template>

<style scoped>
button.on-screen-key { touch-action: none; user-select: none; }
</style>

<script setup lang="ts">
import { useId } from 'vue'
import type { EnglishHintMode } from '../../stores/game'

const mode = defineModel<EnglishHintMode>({ required: true })
const emit = defineEmits<{ selected: [] }>()
const name = useId()
const options: { value: EnglishHintMode; label: string }[] = [
  { value: 'full', label: '直接显示' },
  { value: 'timed', label: '分段提示' },
  { value: 'hidden', label: '隐藏英文' },
]
</script>

<template>
  <fieldset class="hint-setting">
    <legend>英文提示</legend>
    <div class="hint-choices">
      <label v-for="option in options" :key="option.value" class="hint-choice">
        <input v-model="mode" type="radio" :name="name" :value="option.value"
          @click="mode === option.value && emit('selected')" @change="emit('selected')" />
        <span>{{ option.label }}</span>
      </label>
    </div>
  </fieldset>
</template>

<style scoped>
.hint-setting { min-inline-size: 0; margin: 0; padding: 0; border: 0; }
.hint-setting legend { margin-bottom: 4px; padding: 0; color: #cdbcde; font-size: 13px; }
.hint-choices { display: inline-flex; flex-wrap: wrap; gap: 3px; padding: 3px; border: 1px solid #4d3b66; border-radius: 8px; background: #171122; }
.hint-choice { position: relative; cursor: pointer; }
.hint-choice input { position: absolute; width: 1px; height: 1px; opacity: 0; }
.hint-choice span { display: block; min-width: 0; padding: 6px 8px; border-radius: 5px; color: #dfd2f3; font-size: 13px; }
.hint-choice input:checked + span { background: var(--theme); color: #1a1023; }
.hint-choice input:focus-visible + span { outline: 2px solid #8bf3e4; outline-offset: 2px; }
</style>

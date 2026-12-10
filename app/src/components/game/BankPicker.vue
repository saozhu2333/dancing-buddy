<script setup lang="ts">
import { computed, nextTick, ref } from 'vue'
import type { WordBank } from '../../utils/vocabulary'

const props = defineProps<{ banks: WordBank[]; modelValue: number }>()
const emit = defineEmits<{ 'update:modelValue': [id: number] }>()
const path = ref<string[]>([])
const search = ref('')
const list = ref<HTMLElement>()
const navigation = ref<HTMLElement>()

function split(name: string) {
  return name.split(/\s+\/\s+/).map(part => part.trim()).filter(Boolean)
}

const entries = computed(() => props.banks.map(bank => {
  const parts = split(bank.name)
  return { bank, name: parts.at(-1) ?? bank.name, parents: parts.slice(0, -1) }
}))
const foldersEnabled = computed(() => entries.value.some(entry => entry.parents.length > 0))
const selected = computed(() => entries.value.find(entry => entry.bank.id === props.modelValue))
const query = computed(() => search.value.trim().toLocaleLowerCase())
const under = (parents: string[], prefix: string[]) => prefix.every((part, index) => parents[index] === part)
const currentPath = computed(() => entries.value.some(entry => under(entry.parents, path.value)) ? path.value : [])
const currentEntries = computed(() => entries.value.filter(entry => under(entry.parents, currentPath.value)))
const folders = computed(() => {
  const counts = new Map<string, number>()
  for (const { parents } of currentEntries.value) {
    const next = parents[currentPath.value.length]
    if (next) counts.set(next, (counts.get(next) ?? 0) + 1)
  }
  return [...counts].map(([name, count]) => ({ name, count }))
})
const choices = computed(() => query.value
  ? entries.value.filter(({ bank }) => bank.name.toLocaleLowerCase().includes(query.value))
  : currentEntries.value.filter(({ parents }) => parents.length === currentPath.value.length))
const showSearch = computed(() => foldersEnabled.value || props.banks.length > 8)

async function browse(nextPath: string[]) {
  path.value = nextPath
  search.value = ''
  await nextTick()
  if (list.value) list.value.scrollTop = 0
  navigation.value?.focus({ preventScroll: true })
}
</script>

<template>
  <div class="bank-picker">
    <input v-if="showSearch" v-model="search" type="search" class="search-input"
      aria-label="搜索题库" placeholder="搜索题库名称或分类" @input="list?.scrollTo(0, 0)" />
    <nav v-if="foldersEnabled && !query" ref="navigation" tabindex="-1" class="bank-path" aria-label="当前题库目录">
      <template v-if="currentPath.length">
        <button type="button" @click="browse([])">全部分类</button>
        <template v-for="(part, index) in currentPath" :key="index">
          <span aria-hidden="true">›</span>
          <span v-if="index === currentPath.length - 1" class="bank-path-current" aria-current="location">{{ part }}</span>
          <button v-else type="button" @click="browse(currentPath.slice(0, index + 1))">{{ part }}</button>
        </template>
      </template>
      <span v-else class="bank-path-current">全部分类</span>
    </nav>
    <div ref="list" class="bank-list" :class="{ 'bank-list-scroll': showSearch }" role="group" aria-label="题库分类">
      <template v-if="!query">
        <button v-for="folder in folders" :key="folder.name" type="button" class="bank-folder" @click="browse([...currentPath, folder.name])">
          <span class="bank-folder-icon" aria-hidden="true"></span>
          <strong>{{ folder.name }}</strong>
          <small>{{ folder.count }} 个题库</small><span aria-hidden="true">›</span>
        </button>
      </template>
      <div v-if="choices.length" class="bank-choices" :class="{ 'bank-choices-grid': !showSearch }" role="group" aria-label="可选题库">
        <label v-for="entry in choices" :key="entry.bank.id" class="bank-choice" :class="{ active: modelValue === entry.bank.id }">
          <input type="radio" name="word-bank" data-selection-sound :value="entry.bank.id" :checked="modelValue === entry.bank.id"
            @change="emit('update:modelValue', entry.bank.id)" />
          <span class="bank-choice-name">
            <strong>{{ entry.name }}</strong>
            <small v-if="query && entry.parents.length">{{ entry.parents.join(' › ') }}</small>
          </span>
          <small>{{ entry.bank.wordCount }} 词</small>
        </label>
      </div>
      <p v-else-if="query" class="notice" role="status">没有找到匹配的题库。</p>
    </div>
    <p v-if="showSearch && selected" class="bank-selection">
      <span>已选题库</span> <strong>{{ [...selected.parents, selected.name].join(' › ') }}</strong>
    </p>
  </div>
</template>

<style scoped>
.bank-picker { display: grid; gap: 8px; margin-top: 12px; min-width: 0; }
.bank-picker .search-input { margin: 0; }
.bank-path { display: flex; flex-wrap: wrap; align-items: center; gap: 3px 6px; color: #c1b1d6; font-size: 12px; }
.bank-path button { padding: 3px 5px; font-size: inherit; overflow-wrap: anywhere; }
.bank-path-current { color: #efe0ff; font-weight: 700; overflow-wrap: anywhere; }
.bank-list { display: grid; gap: 5px; min-width: 0; }
.bank-list-scroll { max-height: min(280px, 42dvh); overflow: auto; overscroll-behavior: contain; padding: 3px; margin: -3px; scrollbar-gutter: stable; }
.bank-folder, .bank-choice { display: flex; align-items: center; gap: 7px; padding: 8px; border: 1px solid #4d3b66; border-radius: 6px; font-size: 13px; min-width: 0; text-align: left; }
.bank-folder { background: #21172f; color: #f0e2ff; }
.bank-folder:hover, .bank-choice:hover { border-color: var(--theme); }
.bank-folder-icon { flex: none; width: 14px; height: 10px; border: 1px solid #d0b3ff; border-radius: 2px; position: relative; }
.bank-folder-icon::before { content: ''; position: absolute; bottom: 100%; left: -1px; width: 6px; height: 3px; background: #d0b3ff; border-radius: 1px 1px 0 0; }
.bank-folder strong, .bank-choice-name { min-width: 0; overflow-wrap: anywhere; }
.bank-folder small, .bank-choice > small { margin-left: auto; flex: none; color: #c1b1d6; white-space: nowrap; }
.bank-choices { display: grid; gap: 5px; }
.bank-choices-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
.bank-choice { cursor: pointer; }
.bank-choice.active { border-color: var(--theme); background: #2a1a40; }
.bank-choice input { margin: 0; flex: none; accent-color: var(--theme); }
.bank-choice-name small { display: block; margin-top: 3px; color: #c1b1d6; }
.bank-selection { min-width: 0; margin: 0; color: #d8c5ec; font-size: 12px; line-height: 1.5; overflow-wrap: anywhere; }
.bank-selection span { color: #aa94c6; margin-inline-end: 4px; }
</style>

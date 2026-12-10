<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import CustomVocabulary from './components/CustomVocabulary.vue'
import { generateWordChart, makeTimedStep, summarizeWordChart, timeAfterBeat, type WordChart } from '../../shared/word-chart.mjs'

type Song = {
  id: number; title: string; artist: string; durationMs: number; bpm: number
  offsetMs: number; theme: string; isLive: boolean; version: number | null
  audioUrl: string; draft?: WordChart | null; legacyDraft?: boolean
}
const page = location.pathname.split('/')[1]
const busy = ref(false)
const message = ref('')
const error = ref('')
const songs = ref<Song[]>([])
const selected = ref<Song>()
const audio = ref<HTMLAudioElement>()
const chartText = ref('')
const uploaded = ref<HTMLInputElement>()
const title = ref('')
const artist = ref('')
const bpm = ref(120)
const offset = ref(0)
const theme = ref('violet')
const editorStars = ref(1)
const stars = [1, 2, 3, 4, 5]
const songSeconds = computed(() => ((selected.value?.durationMs ?? 0) / 1000).toFixed(1))
const difficultySummary = computed(() => {
  try {
    const chart = parseChart()
    return summarizeWordChart(chart)
  } catch {
    return []
  }
})
const savedPreviewStars = computed(() => {
  const levels = selected.value?.draft?.levels ?? []
  return levels.find(level => level.stars === editorStars.value)?.stars ?? levels[0]?.stars
})

async function request(path: string, options?: RequestInit) {
  const response = await fetch('/api' + path, options)
  if (response.status === 204) return
  const result = await response.json()
  if (!response.ok) throw Object.assign(new Error(result.error || '请求失败'), { status: response.status })
  return result
}
const api = (path: string, options?: RequestInit) => request('/music' + path, options)
const vocabularyApi = (path: string, options?: RequestInit) => request('/vocabulary' + path, options)

const json = (method: string, body: unknown): RequestInit => ({
  method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
})
const display = (chart: WordChart) => { chartText.value = JSON.stringify(chart, null, 2) }

async function action(work: () => Promise<void> | void) {
  if (busy.value) return
  message.value = error.value = ''
  busy.value = true
  try {
    await work()
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : '操作失败，请重试'
  } finally {
    busy.value = false
  }
}

async function list() {
  songs.value = await api('/songs')
}

async function edit(id: number) {
  selected.value = await api(`/songs/${id}`)
  display(selected.value?.draft ?? { schemaVersion: 2, levels: [] })
  editorStars.value = selected.value?.draft?.levels[0]?.stars ?? 1
}

async function upload() {
  await action(async () => {
    const file = uploaded.value?.files?.[0]
    if (!file) throw new Error('请先选择 MP3 文件')
    const data = new FormData()
    data.append('title', title.value)
    data.append('artist', artist.value)
    data.append('bpm', String(bpm.value))
    data.append('offsetMs', String(offset.value))
    data.append('theme', theme.value)
    data.append('audio', file)
    const song = await api('/songs', { method: 'POST', body: data })
    title.value = artist.value = ''
    if (uploaded.value) uploaded.value.value = ''
    await list()
    await edit(song.id)
    message.value = '音乐已上传，点击「按 BPM 生成各星级谱面」开始制谱。'
  })
}

function parseChart() {
  try {
    const chart = JSON.parse(chartText.value)
    if (chart?.schemaVersion !== 2 || !Array.isArray(chart.levels)) throw new Error()
    return chart as WordChart
  } catch {
    throw new Error('请填写有效的单词谱面 JSON，包含 schemaVersion: 2 和 levels 数组')
  }
}

function addStep() {
  void action(() => {
    const song = selected.value
    if (!song || !audio.value) return
    const chart = parseChart()
    const level = chart.levels.find(level => level.stars === editorStars.value)
    const step = makeTimedStep(song.bpm, editorStars.value, audio.value.currentTime * 1000)
    const steps = [...(level?.steps ?? []), step].sort((a, b) => a.inputStartMs - b.inputStartMs)
    let previousEnd = -1
    for (const { inputStartMs, hitAtMs } of steps) {
      if (inputStartMs <= previousEnd || !Number.isFinite(hitAtMs)) {
        throw new Error('当前位置会让答题时间与相邻题目重叠，或超出音频起点')
      }
      previousEnd = hitAtMs + timeAfterBeat(hitAtMs - inputStartMs)
      if (previousEnd > song.durationMs) throw new Error('当前位置离歌曲结尾太近，剩余答题时间不足')
    }
    chart.levels = [...chart.levels.filter(level => level.stars !== editorStars.value), { stars: editorStars.value, steps }]
      .sort((a, b) => a.stars - b.stars)
    display(chart)
    message.value = `已给 ${editorStars.value} 星添加 1 道题`
  })
}

function generate() {
  void action(() => {
    const song = selected.value
    if (!song) return
    const chart = generateWordChart(song)
    if (!chart.levels.length) throw new Error('首拍后没有足够时间生成题目，请检查首拍偏移或换一段更长的音频')
    display(chart)
    editorStars.value = chart.levels[0].stars
    message.value = `已生成 ${chart.levels.length} 个星级的单词谱面，请试听后保存。`
  })
}

async function save(publish: boolean) {
  await action(async () => {
    if (!selected.value) return
    const song = selected.value
    const id = song.id
    const chart = parseChart()
    if (publish) {
      const result = await api(`/songs/${id}/publish`, json('POST', chart))
      song.isLive = true
      song.version = result.version
      await list()
    } else {
      await api(`/songs/${id}/draft`, json('PUT', chart))
    }
    song.draft = chart
    song.legacyDraft = false
    message.value = publish ? '已发布。游戏端刷新曲库后可选到这首歌' : '谱面草稿已保存'
  })
}

async function remove() {
  await action(async () => {
    const song = selected.value
    if (!song) return
    if (!window.confirm(`确定删除《${song.title}》？音频和谱面会一起删除，且无法恢复。`)) return
    await api(`/songs/${song.id}`, { method: 'DELETE' })
    audio.value?.pause()
    selected.value = undefined
    chartText.value = ''
    await list()
    message.value = '曲目已删除'
  })
}

onMounted(() => { if (page === 'music') void action(list) })
</script>

<template>
  <main class="shell">
    <header>
      <a href="/"><span aria-hidden="true">◈</span> 舞动的老铁</a>
      <nav class="page-navigation" aria-label="本地管理">
        <a href="/music/" :aria-current="page === 'music' ? 'page' : undefined">音乐</a>
        <a href="/vocabulary/" :aria-current="page === 'vocabulary' ? 'page' : undefined">词库</a>
      </nav>
    </header>
    <p v-if="error" class="status error" role="alert">{{ error }}</p>
    <p v-else-if="message" class="status" role="status">{{ message }}</p>
    <CustomVocabulary v-if="page === 'vocabulary'" :api="vocabularyApi" />
    <section v-else-if="page !== 'music'" class="panel">
      <h1>管理后台</h1>
      <p>当前应用使用本地 SQLite 数据库。</p>
      <a class="button" href="/">返回游戏</a>
    </section>
    <div v-else class="layout">
      <aside>
        <form class="panel" @submit.prevent="upload">
          <h1>添加音乐</h1>
          <label>歌名 <input v-model.trim="title" maxlength="120" required /></label>
          <label>艺人 <input v-model.trim="artist" maxlength="120" required /></label>
          <div class="two">
            <label>BPM <input v-model.number="bpm" type="number" min="40" max="260" required /></label>
            <label>首拍偏移（ms） <input v-model.number="offset" type="number" min="0" required /></label>
          </div>
          <label>舞台主题 <select v-model="theme"><option value="violet">紫光</option><option value="cyan">青蓝</option><option value="amber">琥珀</option></select></label>
          <label>MP3 文件 <input ref="uploaded" type="file" accept=".mp3,audio/mpeg" required /></label>
          <button class="primary" :disabled="busy">上传音乐</button>
        </form>
        <section class="panel">
          <div class="heading"><h2>曲目</h2><button :disabled="busy" @click="action(list)">刷新</button></div>
          <p v-if="!songs.length">上传音乐后就能在这里编辑谱面。</p>
          <button v-for="song in songs" :key="song.id" class="song" :class="{ selected: selected?.id === song.id }" :disabled="busy" @click="action(() => edit(song.id))">
            <span>{{ song.title }}</span><small>{{ song.isLive ? '已发布' : '未上架' }}</small>
          </button>
        </section>
      </aside>
      <section class="panel editor">
        <template v-if="selected">
          <h2>{{ selected.title }}</h2>
          <p>{{ selected.artist }} · {{ songSeconds }} 秒 · {{ selected.bpm }} BPM <span v-if="selected.isLive">· 发布版本 {{ selected.version }}</span></p>
          <audio :key="selected.id" ref="audio" controls preload="metadata" :src="selected.audioUrl"></audio>
          <p v-if="selected.legacyDraft">当前显示按 BPM 转换后的旧谱面。保存草稿或重新发布即可保存各星级的题目。</p>
          <div class="tools">
            <button :disabled="busy" @click="generate">按 BPM 生成各星级谱面</button>
            <label>编辑与试玩星级
              <select v-model="editorStars"><option v-for="star in stars" :key="star" :value="star">{{ star }} 星</option></select>
            </label>
            <button :disabled="busy" @click="addStep">添加当前踩点</button>
          </div>
          <table v-if="difficultySummary.length" class="chart-levels">
            <thead><tr><th scope="col">难度</th><th scope="col">答题数量</th><th scope="col">每题踩点前时长</th></tr></thead>
            <tbody>
              <tr v-for="level in difficultySummary" :key="level.stars">
                <th scope="row">{{ level.stars }} 星</th><td>{{ level.questionCount }} 题</td>
                <td>约 {{ Number((level.answerMs / 1000).toFixed(2)) }} 秒</td>
              </tr>
            </tbody>
          </table>
          <details>
            <summary>编辑谱面 JSON</summary>
            <label>谱面 JSON <textarea v-model="chartText" spellcheck="false" rows="12"></textarea></label>
          </details>
          <div class="tools">
            <button :disabled="busy || !difficultySummary.length" @click="save(false)">保存草稿</button>
            <a v-if="savedPreviewStars" class="button" :href="`/?draft=${selected.id}&stars=${savedPreviewStars}`" target="_blank" rel="noopener">试玩已保存的 {{ savedPreviewStars }} 星 ↗</a>
            <button class="primary" :disabled="busy || !difficultySummary.length" @click="save(true)">发布谱面</button>
            <button v-if="selected.isLive" :disabled="busy" @click="action(async () => { if (!selected) return; await api('/songs/' + selected.id + '/unpublish', { method: 'POST' }); selected.isLive = false; await list(); message = '曲目已下架' })">下架</button>
            <button class="danger" :disabled="busy" @click="remove">删除曲目</button>
          </div>
        </template>
        <template v-else>
          <h2>谱面编辑</h2>
          <p>选择歌曲后，按 BPM 和首拍偏移生成各星级的出题时间与空格踩点。</p>
        </template>
      </section>
    </div>
  </main>
</template>

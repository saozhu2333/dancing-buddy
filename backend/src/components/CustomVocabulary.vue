<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'

type Bank = { id: number; libraryId: number; name: string; wordCount: number }
type Library = { id: number; name: string; banks: Bank[] }
type Word = { id: number; english: string; chinese: string; part: string | null }
type WordResult = { words: Word[]; added: number; skipped: number }
type CloudLibrary = { id: number; name: string; wordCount: number | null }
type CloudState = {
  baseUrl: string
  username: string
  password: string
  sessionId: string
  displayName: string
  libraries: CloudLibrary[]
  libraryId: number
}
type CloudLoginResult = { sessionId: string; username: string; libraries: CloudLibrary[] }
type CloudImportResult = { libraryId: number; name: string; banks: number; added: number; skipped: number; invalid: number }

const props = defineProps<{ api: (path: string, options?: RequestInit) => Promise<any> }>()
const libraries = ref<Library[]>([])
const libraryId = ref(0)
const library = computed(() => libraries.value.find(item => item.id === libraryId.value))
const activeBank = ref<Bank>()
const words = ref<Word[]>([])
const english = ref('')
const chinese = ref('')
const editing = ref<number>()
const removing = ref<number>()
const removingCategory = ref<{ type: 'library' | 'bank'; id: number }>()
const upload = ref<HTMLInputElement>()
const workbook = ref<File>()
const libraryUpload = ref<HTMLInputElement>()
const libraryWorkbook = ref<File>()
const wordSearch = ref('')
const displayedWordLimit = ref(100)
const matchingWords = computed(() => {
  const search = wordSearch.value.trim().toLowerCase()
  return search ? words.value.filter(word => word.english.toLowerCase().includes(search) || word.chinese.includes(search)) : words.value
})
const libraryName = ref('')
const bankName = ref('')
const busy = ref(false)
const error = ref('')
const message = ref('')

const cloudSources = [
  { key: 'kingsgame', label: '王者消消乐', baseUrl: 'http://kingsgame.tutouguai.cn' },
  { key: 'ylgy', label: '英乐个语', baseUrl: 'http://ylgy.tutouguai.cn' },
]
const clouds = reactive<Record<string, CloudState>>({})
for (const source of cloudSources) {
  clouds[source.key] = {
    baseUrl: source.baseUrl, username: '', password: '', sessionId: '', displayName: '', libraries: [], libraryId: 0,
  }
}

const json = (method: string, body: unknown): RequestInit => ({
  method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
})

async function action(work: () => Promise<void>) {
  if (busy.value) return
  busy.value = true
  error.value = message.value = ''
  try {
    await work()
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : '操作失败，请重试'
  } finally {
    busy.value = false
  }
}

function selectLibrary(id: number) {
  if (id === libraryId.value) return
  libraryId.value = id
  removingCategory.value = undefined
  clearBank()
  bankName.value = ''
}

function clearBank() {
  activeBank.value = undefined
  words.value = []
  workbook.value = undefined
  clearWordInputs()
}

function libraryWordCount(item: Library) {
  return item.banks.reduce((total, bank) => total + bank.wordCount, 0)
}

async function deleteLibrary(item: Library) {
  await action(async () => {
    await props.api(`/libraries/${item.id}`, { method: 'DELETE' })
    libraries.value = libraries.value.filter(candidate => candidate.id !== item.id)
    if (libraryId.value === item.id) selectLibrary(libraries.value[0]?.id ?? 0)
    removingCategory.value = undefined
    message.value = `已删除大分类「${item.name}」`
  })
}

async function deleteBank(bank: Bank) {
  await action(async () => {
    await props.api(`/banks/${bank.id}`, { method: 'DELETE' })
    const parent = libraries.value.find(item => item.id === bank.libraryId)
    if (parent) parent.banks = parent.banks.filter(item => item.id !== bank.id)
    if (activeBank.value?.id === bank.id) clearBank()
    removingCategory.value = undefined
    message.value = `已删除子分类「${bank.name}」`
  })
}

async function reload() {
  libraries.value = await props.api('/libraries')
  if (!library.value) selectLibrary(libraries.value[0]?.id ?? 0)
}

async function addLibrary() {
  await action(async () => {
    const created: Library = await props.api('/libraries', json('POST', { name: libraryName.value }))
    libraries.value.push(created)
    selectLibrary(created.id)
    libraryName.value = ''
    message.value = '词库已创建。请添加子分类，再录入词汇。'
  })
}

async function openBank(bank: Bank) {
  const detail: { words: Word[] } = await props.api(`/banks/${bank.id}`)
  activeBank.value = bank
  setWords(bank, detail.words)
  wordSearch.value = ''
  displayedWordLimit.value = 100
  clearWordInputs()
  workbook.value = undefined
  if (upload.value) upload.value.value = ''
}

async function addBank() {
  await action(async () => {
    const current = library.value
    if (!current) return
    const bank: Bank = await props.api(`/libraries/${current.id}/banks`, json('POST', { name: bankName.value }))
    current.banks.push(bank)
    bankName.value = ''
    await openBank(bank)
  })
}

function setWords(bank: Bank, updated: Word[]) {
  words.value = updated
  bank.wordCount = updated.length
}

function clearWordInputs() {
  english.value = chinese.value = ''
  editing.value = removing.value = undefined
}

function editWord(word: Word) {
  editing.value = word.id
  english.value = word.english
  chinese.value = word.chinese
}

async function saveWord() {
  await action(async () => {
    const bank = activeBank.value
    if (!bank) return
    const path = `/banks/${bank.id}/words`
    const body = { english: english.value, chinese: chinese.value }
    const result: WordResult = editing.value
      ? await props.api(`${path}/${editing.value}`, json('PATCH', body))
      : await props.api(path, json('POST', body))
    message.value = editing.value ? '词汇已更新' : result.added ? '已添加 1 个词' : '该词汇已存在'
    setWords(bank, result.words)
    clearWordInputs()
  })
}

async function importWords() {
  await action(async () => {
    const bank = activeBank.value
    if (!bank || !workbook.value) return
    const body = new FormData()
    body.append('file', workbook.value)
    const result: WordResult = await props.api(`/banks/${bank.id}/import`, { method: 'POST', body })
    setWords(bank, result.words)
    workbook.value = undefined
    if (upload.value) upload.value.value = ''
    message.value = `已导入 ${result.added} 个词，跳过 ${result.skipped} 个重复词`
  })
}

async function importLibrary() {
  await action(async () => {
    if (!libraryWorkbook.value) return
    const body = new FormData()
    body.append('file', libraryWorkbook.value)
    const result: { libraryId: number; name: string; banks: number; added: number; skipped: number } =
      await props.api('/import', { method: 'POST', body })
    await reload()
    selectLibrary(result.libraryId)
    const bank = library.value?.banks.find(item => item.id === activeBank.value?.id) ?? library.value?.banks[0]
    if (bank) await openBank(bank)
    libraryWorkbook.value = undefined
    if (libraryUpload.value) libraryUpload.value.value = ''
    message.value = `「${result.name}」已处理 ${result.banks} 个子分类，导入 ${result.added} 个词，跳过 ${result.skipped} 个重复词。`
  })
}

function cloudLabel(key: string) {
  return cloudSources.find(source => source.key === key)?.label ?? '云端'
}

async function cloudLogin(key: string) {
  await action(async () => {
    const state = clouds[key]
    const result: CloudLoginResult = await props.api('/cloud/login', json('POST', {
      provider: key, baseUrl: state.baseUrl, username: state.username, password: state.password,
    }))
    state.sessionId = result.sessionId
    state.displayName = result.username
    state.libraries = result.libraries ?? []
    state.libraryId = state.libraries[0]?.id ?? 0
    state.password = ''
    message.value = `已连接${cloudLabel(key)}，选择云词库后即可导入。`
  })
}

async function cloudImport(key: string) {
  await action(async () => {
    const state = clouds[key]
    if (!state.sessionId || !state.libraryId) return
    const result: CloudImportResult = await props.api('/cloud/import', json('POST', {
      sessionId: state.sessionId, libraryId: state.libraryId,
    }))
    await reload()
    selectLibrary(result.libraryId)
    const bank = library.value?.banks[0]
    if (bank) await openBank(bank)
    message.value = `已从${cloudLabel(key)}导入「${result.name}」：${result.banks} 个子分类，新增 ${result.added} 个词，跳过 ${result.skipped} 个重复或无效词。`
  })
}

function cloudLogout(key: string) {
  const state = clouds[key]
  if (state.sessionId) void props.api('/cloud/logout', json('POST', { sessionId: state.sessionId })).catch(() => {})
  state.sessionId = state.displayName = ''
  state.libraries = []
  state.libraryId = 0
}

async function deleteWord(id: number) {
  await action(async () => {
    const bank = activeBank.value
    if (!bank) return
    const result: WordResult = await props.api(`/banks/${bank.id}/words/${id}`, { method: 'DELETE' })
    setWords(bank, result.words)
    if (editing.value === id) clearWordInputs()
    removing.value = undefined
    message.value = '词汇已删除'
  })
}

onMounted(() => action(reload))
</script>

<template>
  <p v-if="error" class="status error" role="alert">{{ error }}</p>
  <p v-else-if="message" class="status" role="status">{{ message }}</p>
  <div class="layout">
    <aside>
      <section class="panel">
        <h1>自定义词库</h1>
        <form @submit.prevent="importLibrary">
          <h2>整本导入 .xls</h2>
          <p>文件名作为大分类，每张表的名称作为子分类。再次导入会合并到同名分类。</p>
          <label>词库文件 <input ref="libraryUpload" type="file" accept=".xls" :disabled="busy" required @change="libraryWorkbook = ($event.target as HTMLInputElement).files?.[0]" /></label>
          <button class="primary" :disabled="busy || !libraryWorkbook">导入整本词库</button>
        </form>
        <form @submit.prevent="addLibrary">
          <label>新词库名称 <input v-model.trim="libraryName" maxlength="80" placeholder="例如 课堂单词" required /></label>
          <button class="primary" :disabled="busy">创建词库</button>
        </form>
        <div v-for="item in libraries" :key="item.id" class="category">
          <div class="category-row">
            <button type="button" class="song" :class="{ selected: item.id === libraryId }"
              :aria-pressed="item.id === libraryId" :disabled="busy" @click="selectLibrary(item.id)">
              <span>{{ item.name }}</span><small>{{ item.banks.length }} 个子分类</small>
            </button>
            <button type="button" class="danger" :aria-label="`删除大分类 ${item.name}`"
              :aria-expanded="removingCategory?.type === 'library' && removingCategory.id === item.id"
              :disabled="busy" @click="removingCategory = { type: 'library', id: item.id }">删除</button>
          </div>
          <div v-if="removingCategory?.type === 'library' && removingCategory.id === item.id" class="category-confirm">
            <p role="alert">删除「{{ item.name }}」会一并删除其中 {{ item.banks.length }} 个子分类和 {{ libraryWordCount(item) }} 个词。</p>
            <button type="button" class="danger" :disabled="busy" @click="deleteLibrary(item)">确认删除大分类</button>
            <button type="button" :disabled="busy" @click="removingCategory = undefined">取消</button>
          </div>
        </div>
      </section>
      <section class="panel">
        <h2>云端词库导入</h2>
        <p>登录对应项目的管理账号后，可把云端词库整本导入到本地。同名大分类和子分类会合并，重复词汇会跳过。</p>
        <div v-for="source in cloudSources" :key="source.key">
          <h3>{{ source.label }}</h3>
          <template v-if="clouds[source.key].sessionId">
            <p>已连接账号 {{ clouds[source.key].displayName }}</p>
            <label v-if="clouds[source.key].libraries.length">云词库
              <select v-model.number="clouds[source.key].libraryId" :disabled="busy">
                <option v-for="item in clouds[source.key].libraries" :key="item.id" :value="item.id">
                  {{ item.name }}{{ item.wordCount ? `（${item.wordCount} 个词）` : '' }}
                </option>
              </select>
            </label>
            <p v-else>该账号下没有可导入的云词库。</p>
            <div class="tools">
              <button type="button" class="primary" :disabled="busy || !clouds[source.key].libraryId" @click="cloudImport(source.key)">导入到本地</button>
              <button type="button" :disabled="busy" @click="cloudLogout(source.key)">断开</button>
            </div>
          </template>
          <form v-else @submit.prevent="cloudLogin(source.key)">
            <label>服务地址 <input v-model.trim="clouds[source.key].baseUrl" maxlength="200" placeholder="http://..." required /></label>
            <label>账号 <input v-model.trim="clouds[source.key].username" maxlength="64" autocomplete="username" required /></label>
            <label>密码 <input v-model="clouds[source.key].password" type="password" maxlength="256" autocomplete="current-password" required /></label>
            <button class="primary" :disabled="busy">登录并读取词库</button>
          </form>
        </div>
      </section>
      <section v-if="library" class="panel">
        <h2>{{ library.name }} · 子分类</h2>
        <form @submit.prevent="addBank">
          <label>子分类名称 <input v-model.trim="bankName" maxlength="80" placeholder="例如 第一单元" required /></label>
          <button class="primary" :disabled="busy">创建子分类</button>
        </form>
        <div v-for="bank in library.banks" :key="bank.id" class="category">
          <div class="category-row">
            <button type="button" class="song" :class="{ selected: activeBank?.id === bank.id }"
              :aria-pressed="activeBank?.id === bank.id" :disabled="busy" @click="action(() => openBank(bank))">
              <span>{{ bank.name }}</span><small>{{ bank.wordCount ? `${bank.wordCount} 词` : '待录入词汇' }}</small>
            </button>
            <button type="button" class="danger" :aria-label="`删除子分类 ${bank.name}`"
              :aria-expanded="removingCategory?.type === 'bank' && removingCategory.id === bank.id"
              :disabled="busy" @click="removingCategory = { type: 'bank', id: bank.id }">删除</button>
          </div>
          <div v-if="removingCategory?.type === 'bank' && removingCategory.id === bank.id" class="category-confirm">
            <p role="alert">删除「{{ bank.name }}」会一并删除其中 {{ bank.wordCount }} 个词。</p>
            <button type="button" class="danger" :disabled="busy" @click="deleteBank(bank)">确认删除子分类</button>
            <button type="button" :disabled="busy" @click="removingCategory = undefined">取消</button>
          </div>
        </div>
      </section>
    </aside>
    <section class="panel">
      <template v-if="activeBank">
        <h2>{{ activeBank.name }} · 词汇</h2>
        <div class="word-entry">
          <form @submit.prevent="saveWord">
            <h3>{{ editing ? '编辑词汇' : '单个添加' }}</h3>
            <label>英文 <input v-model.trim="english" maxlength="255" spellcheck="false" required /></label>
            <label>中文释义 <input v-model.trim="chinese" maxlength="255" required /></label>
            <button class="primary" :disabled="busy">{{ editing ? '保存修改' : '添加词汇' }}</button>
            <button v-if="editing" type="button" :disabled="busy" @click="clearWordInputs">取消编辑</button>
          </form>
          <form @submit.prevent="importWords">
            <h3>Excel 导入</h3>
            <a class="button" href="/api/vocabulary/template">下载 Excel 模板</a>
            <p>填写「英文」和「中文释义」两列，保留表头。也可填写「词性」。</p>
            <label>Excel 文件 <input ref="upload" type="file" accept=".xlsx" :disabled="busy" @change="workbook = ($event.target as HTMLInputElement).files?.[0]" required /></label>
            <button class="primary" :disabled="busy || !workbook">导入 Excel</button>
          </form>
        </div>
        <h3>已添加 {{ words.length }} 个词</h3>
        <label v-if="words.length">搜索词汇 <input v-model="wordSearch" type="search" placeholder="按英文或中文查找" @input="displayedWordLimit = 100" /></label>
        <ul v-if="matchingWords.length" class="word-list">
          <li v-for="word in matchingWords.slice(0, displayedWordLimit)" :key="word.id">
            <span><strong lang="en">{{ word.english }}</strong><small>{{ word.part ? `${word.part} · ` : '' }}{{ word.chinese }}</small></span>
            <div v-if="removing === word.id">
              <button type="button" :disabled="busy" @click="deleteWord(word.id)">确认删除</button>
              <button type="button" :disabled="busy" @click="removing = undefined">取消</button>
            </div>
            <div v-else>
              <button type="button" :disabled="busy" @click="editWord(word)">编辑</button>
              <button type="button" :disabled="busy" @click="removing = word.id">删除</button>
            </div>
          </li>
        </ul>
        <button v-if="displayedWordLimit < matchingWords.length" type="button" @click="displayedWordLimit += 100">显示更多</button>
        <p v-else-if="wordSearch && !matchingWords.length">没有匹配的词汇。</p>
      </template>
      <template v-else>
        <h2>词汇编辑</h2>
        <p>选择或创建一个子分类，再录入英文和中文释义。</p>
      </template>
    </section>
  </div>
</template>

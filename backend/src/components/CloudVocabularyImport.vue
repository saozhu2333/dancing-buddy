<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref } from 'vue'

type Library = { id: number | string; name: string; wordCount: number | null }
type Login = { sessionId: string; username: string; libraries: Library[] }
type ImportResult = { libraryId: number; name: string; banks: number; added: number; skipped: number; invalid: number }

const props = defineProps<{ api: (path: string, options?: RequestInit) => Promise<any>; disabled?: boolean }>()
const emit = defineEmits<{ imported: [id: number] }>()
const providers = [
  { key: 'kingsgame', name: '王者消消乐', icon: '王' },
  { key: 'ylgy', name: '英乐个语', icon: '英' },
]
const steps = ['选择平台', '登录账号', '选择词库']
const dialog = ref<HTMLDialogElement>()
const launcher = ref<HTMLButtonElement>()
const stepHeading = ref<HTMLHeadingElement>()
const step = ref(0)
const provider = ref<(typeof providers)[number]>()
const baseUrl = ref('')
const username = ref('')
const password = ref('')
const session = ref<Login>()
const selected = ref<Library['id']>()
const search = ref('')
const busy = ref(false)
const error = ref('')
const result = ref<ImportResult>()
let unmounted = false

const matching = computed(() => {
  const query = search.value.trim().toLocaleLowerCase()
  return (session.value?.libraries ?? []).filter(library => library.name.toLocaleLowerCase().includes(query))
})
const chosen = computed(() => session.value?.libraries.find(library => library.id === selected.value))
const json = (body: unknown): RequestInit => ({
  method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
})

async function go(next: number) {
  step.value = next
  await nextTick()
  stepHeading.value?.focus()
}

function disconnect(id = session.value?.sessionId) {
  session.value = undefined
  selected.value = undefined
  search.value = ''
  if (id) void props.api('/cloud/logout', { ...json({ sessionId: id }), keepalive: true }).catch(() => {})
}

function close() {
  if (busy.value) return
  dialog.value?.close()
  disconnect()
  provider.value = undefined
  username.value = password.value = baseUrl.value = error.value = ''
  result.value = undefined
  step.value = 0
  launcher.value?.focus()
}

function open() {
  dialog.value?.showModal()
  void go(0)
}

function choosePlatform(platform: (typeof providers)[number]) {
  provider.value = platform
  baseUrl.value = ''
  error.value = ''
  void go(1)
}

function back() {
  error.value = ''
  password.value = ''
  if (step.value === 2) disconnect()
  else {
    provider.value = undefined
    username.value = baseUrl.value = ''
  }
  void go(step.value - 1)
}

async function login() {
  if (busy.value || !provider.value || !username.value || !password.value) return
  busy.value = true
  error.value = ''
  const credentials = { provider: provider.value.key, baseUrl: baseUrl.value, username: username.value, password: password.value }
  password.value = ''
  try {
    const connection: Login = await props.api('/cloud/login', json(credentials))
    if (unmounted) {
      disconnect(connection.sessionId)
      return
    }
    session.value = connection
    await go(2)
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : '登录失败，请重试。'
  } finally {
    busy.value = false
  }
}

async function importLibrary() {
  if (busy.value || !session.value || !chosen.value) return
  busy.value = true
  error.value = ''
  try {
    const imported: ImportResult = await props.api('/cloud/import', json({ sessionId: session.value.sessionId, libraryId: chosen.value.id }))
    if (unmounted) return
    result.value = imported
    disconnect()
    emit('imported', imported.libraryId)
    await go(3)
  } catch (cause) {
    if (cause instanceof Error && 'status' in cause && cause.status === 401) {
      disconnect()
      await go(1)
      error.value = '云端登录已过期，请重新登录。'
    } else {
      error.value = cause instanceof Error ? cause.message : '导入失败，请重试。'
    }
  } finally {
    busy.value = false
  }
}

onBeforeUnmount(() => {
  unmounted = true
  disconnect()
})
</script>

<template>
  <button ref="launcher" type="button" class="cloud-launch" :disabled="disabled" aria-haspopup="dialog" @click="open">
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" aria-hidden="true">
      <path d="M8 17H6a4 4 0 1 1 1-7.87A5.5 5.5 0 0 1 17.5 8a4.5 4.5 0 0 1 .5 9h-2M12 10v11m-4-4 4 4 4-4"/>
    </svg>
    <span><strong>导入云端词库</strong><small>王者消消乐 · 英乐个语</small></span>
  </button>

  <dialog ref="dialog" class="cloud-dialog" aria-labelledby="cloud-import-title" @cancel.prevent="close">
    <div class="cloud-wizard">
      <div class="cloud-rail">
        <p id="cloud-import-title">导入云端词库</p>
        <ol aria-label="导入进度">
          <li v-for="(label, index) in steps" :key="label" :aria-current="step === index ? 'step' : undefined" :class="{ complete: step > index }">
            <span aria-hidden="true">{{ step > index ? '✓' : index + 1 }}</span>{{ label }}
          </li>
        </ol>
      </div>
      <div class="cloud-pane" :aria-busy="busy">
        <button class="cloud-close" type="button" aria-label="关闭导入窗口" :disabled="busy" @click="close"><span aria-hidden="true">×</span></button>
        <div v-if="step === 0">
          <h2 ref="stepHeading" tabindex="-1">选择词库平台</h2>
          <p class="cloud-caption">从你已有管理账号的平台导入词库。</p>
          <div class="cloud-platforms">
            <button v-for="platform in providers" :key="platform.key" type="button" class="cloud-platform" @click="choosePlatform(platform)">
              <span class="cloud-platform-icon" aria-hidden="true">{{ platform.icon }}</span>
              <strong>{{ platform.name }}</strong>
              <span class="cloud-chevron" aria-hidden="true">›</span>
            </button>
          </div>
        </div>
        <form v-else-if="step === 1" @submit.prevent="login">
          <h2 ref="stepHeading" tabindex="-1">登录{{ provider?.name }}</h2>
          <p class="cloud-caption">{{ provider?.key === 'kingsgame' ? '请输入该平台的账号和密码。' : '请输入该平台的管理账号和密码。' }}</p>
          <label>账号 <input v-model.trim="username" maxlength="64" autocomplete="username" required :disabled="busy" /></label>
          <label>密码 <input v-model="password" type="password" maxlength="256" autocomplete="current-password" required :disabled="busy" /></label>
          <details class="cloud-advanced">
            <summary>高级设置</summary>
            <label>服务地址 <input v-model.trim="baseUrl" type="url" maxlength="200" placeholder="留空使用默认地址" :disabled="busy" /></label>
          </details>
          <p v-if="!baseUrl || baseUrl.toLowerCase().startsWith('http:')" class="cloud-note">当前连接使用 HTTP，账号和密码会以明文传输。</p>
          <p v-if="error" class="cloud-error" role="alert">{{ error }}</p>
          <div class="cloud-actions">
            <button type="button" :disabled="busy" @click="back">更换平台</button>
            <button type="submit" class="primary" :disabled="busy || !username || !password">{{ busy ? '正在登录…' : '登录并读取词库' }}</button>
          </div>
        </form>
        <form v-else-if="step === 2" @submit.prevent="importLibrary">
          <h2 ref="stepHeading" tabindex="-1">选择要导入的词库</h2>
          <p class="cloud-caption">{{ provider?.name }} · 已登录 {{ session?.username }}</p>
          <label v-if="(session?.libraries.length ?? 0) > 5">查找词库 <input v-model="search" type="search" placeholder="输入词库名称" :disabled="busy" /></label>
          <fieldset v-if="matching.length" class="cloud-libraries" aria-label="云端词库" :disabled="busy">
            <label v-for="library in matching" :key="library.id" class="cloud-library" :class="{ 'is-selected': selected === library.id }">
              <input v-model="selected" type="radio" name="cloud-library" :value="library.id" />
              <strong>{{ library.name }}</strong>
              <small v-if="library.wordCount !== null">{{ library.wordCount.toLocaleString() }} 词</small>
            </label>
          </fieldset>
          <p v-else class="cloud-empty">{{ search ? '没有匹配的词库。' : '该账号下还没有可导入的词库。' }}</p>
          <p v-if="chosen" class="cloud-note">「{{ chosen.name }}」将整本导入。本地同名分类会合并，重复词汇会跳过。</p>
          <p v-if="error" class="cloud-error" role="alert">{{ error }}</p>
          <div class="cloud-actions">
            <button type="button" :disabled="busy" @click="back">返回登录</button>
            <button type="submit" class="primary" :disabled="busy || !chosen">{{ busy ? '正在导入…' : '确认导入' }}</button>
          </div>
        </form>
        <div v-else-if="result">
          <h2 ref="stepHeading" tabindex="-1">导入完成</h2>
          <p class="cloud-caption">「{{ result.name }}」已导入本地词库。</p>
          <dl class="cloud-result">
            <div><dt>子分类</dt><dd>{{ result.banks }}</dd></div>
            <div><dt>新增词汇</dt><dd>{{ result.added }}</dd></div>
            <div><dt>跳过词汇</dt><dd>{{ result.skipped }}</dd></div>
            <div v-if="result.invalid"><dt>无效词汇</dt><dd>{{ result.invalid }}</dd></div>
          </dl>
          <div class="cloud-actions"><button class="primary" type="button" @click="close">查看本地词库</button></div>
        </div>
      </div>
    </div>
  </dialog>
</template>

<style scoped>
.cloud-launch { width: 100%; display: flex; align-items: center; gap: 11px; margin: 0 0 16px; padding: 11px; text-align: left; border: 1px solid #bda8df; background: #f0e9fc; color: #402767; }
.cloud-launch svg { width: 30px; padding: 4px; border-radius: 5px; background: #593985; color: #fff; }
.cloud-launch strong, .cloud-launch small { display: block; }
.cloud-launch small { margin-top: 3px; color: #654f7b; }
.cloud-launch:hover, .cloud-platform:hover { border-color: #734aac; background: #eae0f9; }
.cloud-dialog { width: min(730px, calc(100% - 24px)); max-height: calc(100dvh - 24px); padding: 0; border: 1px solid #c4afd9; border-radius: 12px; background: #fdfbff; color: #261935; box-shadow: 0 20px 70px #1f123749; }
.cloud-dialog::backdrop { background: #20133391; }
.cloud-wizard { display: grid; grid-template-columns: 178px minmax(0, 1fr); }
.cloud-rail { padding: 27px 16px; background: #352451; color: #f8f2ff; }
.cloud-rail > p { margin: 0 0 25px; font-size: 16px; font-weight: 700; }
.cloud-rail ol { display: grid; gap: 16px; margin: 0; padding: 0; list-style: none; }
.cloud-rail li { display: flex; gap: 9px; align-items: center; font-size: 13px; color: #d3c6e6; }
.cloud-rail li span { width: 24px; height: 24px; display: grid; flex: none; place-items: center; border: 1px solid #8d78a7; border-radius: 50%; font-variant-numeric: tabular-nums; }
.cloud-rail li[aria-current="step"] { color: white; font-weight: 700; }
.cloud-rail li[aria-current="step"] span, .cloud-rail .complete span { background: #e4d6ff; border-color: #e4d6ff; color: #3d245e; }
.cloud-pane { position: relative; padding: 26px; min-width: 0; }
.cloud-pane form { margin: 0; }
.cloud-pane h2 { margin: 0 24px 4px 0; font-size: clamp(19px, 4vw, 24px); }
.cloud-caption { margin: 0 0 19px; color: #665777; overflow-wrap: anywhere; }
.cloud-close { position: absolute; top: 10px; right: 10px; width: 32px; height: 32px; padding: 0; background: transparent; border-color: transparent; font-size: 23px; }
.cloud-platforms { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
.cloud-platform { display: flex; min-width: 0; text-align: left; gap: 10px; align-items: center; min-height: 74px; overflow-wrap: anywhere; }
.cloud-platform-icon { display: grid; flex: none; place-items: center; width: 34px; height: 34px; border-radius: 7px; background: #593985; color: #fff; font-weight: 700; }
.cloud-platform:nth-child(2) .cloud-platform-icon { background: #21645d; }
.cloud-chevron { margin-left: auto; font-size: 22px; }
.cloud-advanced { margin: 12px 0; color: #654f7b; font-size: 14px; }
.cloud-advanced summary { cursor: pointer; }
.cloud-advanced label { margin: 9px 0 0; }
.cloud-actions { display: flex; justify-content: flex-end; flex-wrap: wrap; gap: 8px; margin-top: 20px; }
.cloud-libraries { padding: 3px 5px; margin: 0; min-width: 0; max-height: min(31dvh, 250px); overflow: auto; border: 1px solid #dbcce9; border-radius: 7px; }
.cloud-library { display: flex; align-items: center; gap: 9px; margin: 0; padding: 8px; border-radius: 4px; cursor: pointer; }
.cloud-library + .cloud-library { border-top: 1px solid #e9dff2; }
.cloud-library input { width: auto; flex: none; accent-color: #643d9b; }
.cloud-library strong { min-width: 0; overflow-wrap: anywhere; }
.cloud-library small { margin-left: auto; white-space: nowrap; color: #665777; }
.cloud-library.is-selected { background: #eee3fd; }
.cloud-note, .cloud-empty { margin: 10px 0 0; font-size: 13px; color: #665777; overflow-wrap: anywhere; }
.cloud-error { padding: 7px 10px; color: #821a2e; background: #fce7ea; border-radius: 5px; overflow-wrap: anywhere; }
.cloud-result { display: grid; grid-template-columns: repeat(auto-fit, minmax(74px, 1fr)); gap: 8px; }
.cloud-result div { padding-top: 8px; border-top: 2px solid #c9b5e6; }
.cloud-result dt { color: #665777; font-size: 13px; }
.cloud-result dd { margin: 4px 0 0; color: #402767; font-size: 22px; font-weight: 700; }
@media (max-width: 620px) {
  .cloud-wizard { grid-template-columns: 1fr; }
  .cloud-rail { padding: 13px 17px; }
  .cloud-rail > p { margin: 0 0 8px; }
  .cloud-rail ol { grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 4px; }
  .cloud-rail li { gap: 4px; white-space: nowrap; }
  .cloud-pane { padding: 18px; }
}
@media (max-width: 410px) { .cloud-platforms { grid-template-columns: 1fr; } }
</style>

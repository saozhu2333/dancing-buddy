<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, reactive, ref, watch } from 'vue'
import gsap from 'gsap'
import PixelDancer from './components/game/PixelDancer.vue'
import GuidedTour from './components/tutorial/GuidedTour.vue'
import TourPortrait from './components/tutorial/TourPortrait.vue'
import CriticalBurst from './components/game/CriticalBurst.vue'
import DancerFeedback from './components/game/DancerFeedback.vue'
import { perfectShake, readyReaction, scorePop, type DancerReaction, type ScorePop } from './features/dancer/reactions'
import EnglishHintSetting from './components/ui/EnglishHintSetting.vue'
import WordCue from './components/game/WordCue.vue'
import BankPicker from './components/game/BankPicker.vue'
import KeyboardPixel from './components/ui/KeyboardPixel.vue'
import DuelLane from './components/game/DuelLane.vue'
import DuelStage from './components/game/DuelStage.vue'
import { enterDuelKey, expireDuelSteps, newDuelPlayer, physicalKeyboardPlayer, type DuelPlayer } from './features/game/duel'
import { dancerSkinIds, dancerSkins, defaultDancerSkin, type DancerSkinId } from './features/dancer/dancer-skins'
import { dancerMotion, dancePoseAtBeat, idlePose, victoryPose } from './features/dancer/dance'
import { gradeAtDistance, isCriticalCombo, prepareRoundSteps, spellingOnlyPoints, useGame, type CriticalCombo, type Grade, type RoundStep, type Song } from './stores/game'
import { bundledTracks, makePracticeChart, practiceTracks } from './features/game/tracks'
import { summarizeWordChart, type WordChart } from '../../shared/word-chart.mjs'
import { makeSoundEffects } from './services/sound-effects'
import { drawDuelWords, drawWords, hasDuelVocabulary, spellingKey, spellingOf, spellingHintStage, spaceIsWordSeparator, type ImportedWord, type WordBank } from './utils/vocabulary'

const game = useGame()
const defaultTrack = practiceTracks[0]
const songs = ref<Song[]>([...bundledTracks])
const selected = ref<Song>(defaultTrack)
const songSearch = ref('')
const searchableTitle = (title: string) => title.normalize('NFKC').toLowerCase().replace(/[\s\p{P}]+/gu, '')
const visibleSongs = computed(() => {
  const query = searchableTitle(songSearch.value)
  return query ? songs.value.filter(song => searchableTitle(song.title).includes(query)) : songs.value
})
const selectedStars = ref(0)
const practiceTrack = computed(() => practiceTracks.find(track => track.id === selected.value.id))
const difficultyOptions = computed(() => {
  const track = practiceTrack.value
  return track ? track.difficulties.map(difficulty => {
    const { steps } = makePracticeChart(track, difficulty)
    const first = steps[0]
    return { ...difficulty, questionCount: steps.length, answerMs: first ? first.hitAtMs - first.inputStartMs : 0 }
  }) : selected.value.questionLevels ?? []
})
const currentDifficulty = computed(() =>
  difficultyOptions.value.find(difficulty => difficulty.stars === selectedStars.value) ?? difficultyOptions.value[0],
)
const libraryError = ref('')
const error = ref('')
const timeMs = ref(0)
const done = ref(0)
const typedWord = ref('')
const hintSeen = ref(0)
const reviewWords = reactive(new Map<string, { chinese: string; english: string; missedSpelling: boolean; hint: number }>())
const pressedKeys = reactive(new Set<string>())
const steps = ref<RoundStep[]>([])
const roundWords = ref<ReturnType<typeof drawWords>>([])
const duelWords = ref<[ReturnType<typeof drawWords>, ReturnType<typeof drawWords>]>([[], []])
const banks = ref<WordBank[]>([])
const dancerSkin = ref<DancerSkinId>(defaultDancerSkin)
const skinPageOpen = ref(false)
const skinPageHeading = ref<HTMLElement>()
const skinEntry = ref<HTMLButtonElement>()
const selectedBank = ref(0)
const wordsByBank = ref<Record<number, ImportedWord[]>>({})
const wordSelections = ref<Record<number, number[]>>({})
const bankError = ref('')
const banksLoading = ref(false)
let bankListVersion = 0
const wordFilter = ref('')
const wordPageSize = 80
const wordLimit = ref(wordPageSize)
const pickerOpen = ref(false)
const activeBank = computed(() => banks.value.find(bank => bank.id === selectedBank.value))
const customLibraries = computed(() => {
  const libraries = new Map<number, string>()
  for (const bank of banks.value) {
    libraries.set(bank.libraryId, bank.libraryName)
  }
  return [...libraries].map(([id, name]) => ({ id, name }))
})
const visibleBanks = computed(() => banks.value.filter(bank => bank.libraryId === activeBank.value?.libraryId))
const bankWords = computed(() => wordsByBank.value[selectedBank.value] ?? [])
const pickedWords = computed({
  get: () => wordSelections.value[selectedBank.value] ?? bankWords.value.map(word => word.id),
  set: value => { wordSelections.value = { ...wordSelections.value, [selectedBank.value]: value } },
})
const wordPool = computed(() => {
  const ids = new Set(pickedWords.value)
  return bankWords.value.filter(word => ids.has(word.id))
})
const visibleWords = computed(() => {
  const query = wordFilter.value.trim().toLowerCase()
  if (!query) return bankWords.value
  const spelling = spellingOf(query)
  return bankWords.value.filter(word => word.chinese.includes(query) || word.english.toLowerCase().includes(query) ||
    Boolean(spelling && spellingOf(word.english).includes(spelling)))
})
const roundActive = computed(() => ['loading', 'playing', 'paused'].includes(game.phase))
const roundFrame = ref<HTMLElement>()
const roundContent = ref<HTMLElement>()
const roundScale = ref(1)
let roundResizeObserver: ResizeObserver | undefined

function fitRound() {
  const frame = roundFrame.value
  const content = roundContent.value
  if (!roundActive.value || !frame || !content || !frame.clientHeight || !content.offsetHeight) {
    roundScale.value = 1
    return
  }
  const availableHeight = frame.getBoundingClientRect().height
  const contentHeight = content.offsetHeight
  roundScale.value = Math.min(1, availableHeight / contentHeight)
}

watch(roundActive, fitRound, { flush: 'post' })

const fullscreenSupported = document.fullscreenEnabled
const fullscreen = ref(Boolean(document.fullscreenElement))
const fullscreenError = ref('')

function syncFullscreen() {
  fullscreen.value = Boolean(document.fullscreenElement)
  fullscreenError.value = ''
  fitRound()
}

async function toggleFullscreen() {
  try {
    if (document.fullscreenElement) await document.exitFullscreen()
    else await document.documentElement.requestFullscreen()
    await returnFocusToStage()
  } catch {
    fullscreenError.value = '当前窗口无法切换全屏'
  }
}
const currentWord = computed(() => roundWords.value[done.value])
const halo = ref<HTMLElement>()
const wave = ref<HTMLElement>()
const practiceStage = ref<HTMLElement>()
const duelStage = ref<HTMLElement>()
const step = computed(() => steps.value[done.value])
const judgedTime = computed(() => timeMs.value - (tutorialRound.value ? 0 : game.calibration))
const currentSpelling = computed(() => currentWord.value ? spellingOf(currentWord.value.english) : '')
const wordReady = computed(() => currentSpelling.value !== '' && typedWord.value === currentSpelling.value)
const canSpell = computed(() => Boolean(step.value && judgedTime.value >= step.value.inputStartMs))
const hintStage = computed(() => game.phase === 'playing'
  ? spellingHintStage(roundHint.value, step.value, judgedTime.value, wordReady.value)
  : 0)
const letterRows = ['QWERTYUIOP', 'ASDFGHJKL', 'ZXCVBNM']
const englishSetting = 'rhythm.englishHintMode'
const effectsSetting = 'rhythm.soundEffects'
const wordSetting = 'rhythm.grade-word-selections'
const bankSetting = 'rhythm.grade-word-bank'
const skinSetting = 'rhythm.dancer-skin'
const onboardingSetting = 'rhythm.onboarding-choice'
const onboarding = ref<HTMLDialogElement>()
const tourStep = ref(0)
const tutorialRound = ref(false)
const tutorialWaiting = ref(false)
const tutorialStarting = ref(false)
const tutorialReview = ref(false)
const tutorialError = ref('')
const tutorialTrack: Song = { id: 0, title: '新手试玩', artist: '紫电舞者的节拍', durationMs: 15000, bpm: 120, offsetMs: 0, theme: 'violet' }
const tutorialWords = [{ chinese: '猫', english: 'cat' }, { chinese: '书', english: 'book' }]
const tutorialChart = [{ inputStartMs: 0, hitAtMs: 3500 }, { inputStartMs: 4500, hitAtMs: 14000 }]
const roundSong = computed(() => tutorialRound.value ? tutorialTrack : selected.value)
const roundHint = computed(() => tutorialRound.value ? 'full' : game.englishHintMode)
const tutorialChapters = [
  { title: '挑一首歌', speech: '嗨，我是紫电舞者！先点一首歌，再选星级。刚上手的话，我推荐从星级最低的开始。', targets: ['#tour-songs'] },
  { title: '选出想练的单词', speech: '接着选词库的大分类和子分类，还能展开列表勾选单词。没有词库也可以继续，我准备了两个试玩词。', targets: ['#tour-banks'] },
  { title: '一起上舞台', speech: '正式游戏可以调节英文提示。先点「开始试玩」，我们用短节拍和两个样例词练完整局。', targets: ['#start-controls'] },
  { title: '先拼出英文', speech: '「猫」是 CAT。用实体键盘或点屏幕上的 C、A、T，输错就按退格。我会等你拼对。', targets: ['.stage .cue', '.practice-controls .virtual-keyboard'] },
  { title: '等到白线再踩点', speech: '拼对啦！光点开始走了。等它到白线，按空格或点「踩点」。早了或晚了也会保留拼写分。', targets: ['.stage .cue', '.practice-controls .virtual-keyboard'] },
  { title: '这一题交给你', speech: '把「书」拼成 BOOK，再按节拍踩点。答完后，我们一起看成绩。', targets: ['.stage .cue', '.practice-controls .virtual-keyboard'] },
  { title: '看看这局成绩', speech: '拼写和踩点分开统计，连击和踩点精度也能加分。点「查看复习」看看刚才有哪些词值得再练。', targets: ['.stage .overlay'] },
  { title: '复习刚才的单词', speech: '这里会列出拼错或看过英文提示的词。准备好了，就带上刚刚选的歌曲和词库去练习吧！', targets: ['.round-review'] },
]
const guideChapter = computed(() => {
  if (!tutorialRound.value) return tourStep.value
  if (game.phase === 'finished') return tutorialReview.value ? 8 : 7
  if (done.value > 0) return 6
  return tutorialWaiting.value ? 4 : 5
})
const activeTour = computed(() => tutorialChapters[guideChapter.value - 1])
const tourTargets = computed(() => tutorialRound.value && game.phase === 'paused' ? ['.stage .overlay'] : activeTour.value?.targets ?? [])
const copyrightDialog = ref<HTMLDialogElement>()
const tutorialButton = ref<HTMLButtonElement>()

function chooseExperience(choice: 'new' | 'experienced') {
  try { localStorage.setItem(onboardingSetting, choice) } catch { /* Play is still available without storage. */ }
  onboarding.value?.close()
  if (choice === 'new') startTutorial()
  else tutorialButton.value?.focus()
}

function startTutorial() {
  chooseMode('practice')
  tourStep.value = 1
  tutorialError.value = ''
}

async function endTutorial() {
  if (tutorialRound.value || tutorialStarting.value) stop()
  tourStep.value = 0
  tutorialError.value = ''
  await nextTick()
  document.getElementById('start-controls')?.focus()
}

const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)')
const draftId = new URLSearchParams(location.search).get('draft')
const draftMode = Boolean(draftId && /^\d{1,10}$/.test(draftId))
const atHome = computed(() => !draftMode && game.phase === 'idle')
const mode = ref<'practice' | 'duel' | null>(null)
const controller = ref<'virtual' | 'physical' | 'shared' | null>(null)
const controllerOptions = [
  { id: 'virtual', title: '虚拟键盘', description: '触摸或点击各自的屏幕键盘' },
  { id: 'shared', title: '共用一把键盘', description: '1P 直接按键，2P 按住右 Shift' },
  { id: 'physical', title: '实体键盘', description: '用两把键盘，分别绑定 1P 和 2P' },
] as const
const pairing = ref(false)
const keyboardStatus = ref('')
const keyboardReady = ref(false)
const keyboardForeground = ref(false)
const embeddedKeyboard = ref(false)
const embeddedKeyboardFocused = ref(false)
const confirmedKeyboards = ref<string[]>([])
const keyboards = ref<[string, string]>(['', ''])
type KeyboardDevice = { id: string; name: string }
const keyboardDevices = ref<(KeyboardDevice & { number: number; label: string })[]>([])
const recentKeyboard = ref('')
let nextKeyboardNumber = 1
const bindingsValid = computed(() => keyboards.value.every(id => keyboardDevices.value.some(device => device.id === id)))
const sharedKeyboard = computed(() => bindingsValid.value && keyboards.value[0] === keyboards.value[1])
const nativeKeyboardReady = computed(() => keyboardReady.value && keyboardForeground.value && bindingsValid.value)
const embeddedKeyboardReady = computed(() => keyboardReady.value && embeddedKeyboardFocused.value && bindingsValid.value &&
  keyboards.value.every(id => confirmedKeyboards.value.includes(id)))
const physicalReady = computed(() => nativeKeyboardReady.value || embeddedKeyboardReady.value || sharedKeyboard.value)
let duelKeyboardSource: 'native' | 'verified' | 'browser' | undefined
let rightShiftHeld = false
let keyboardStream: EventSource | undefined
let keyboardToken = ''
let keyboardLease: number | undefined
let sentKey = 0
let keyboardCommands = Promise.resolve(true)
let refreshingLease = false
const pendingKeyboardKeys = new Map<number, { code: string; stamp: number; songTime?: number; devices: Set<string>; holdUntil: number }>()
let normalTitle = ''
const inDuel = computed(() => !draftMode && mode.value === 'duel')
const canSelectGame = computed(() => mode.value === 'practice' || (inDuel.value && controller.value !== null && !pairing.value))
const duelPlayers = ref<[DuelPlayer, DuelPlayer]>([newDuelPlayer(), newDuelPlayer()])
const duelNumbers = [1, 2] as const
const duelWinner = computed(() => {
  const [one, two] = duelPlayers.value.map(player => player.score.score)
  return one === two ? '平局' : `${one > two ? 1 : 2}P 获胜`
})
const practicePool = wordPool
const duelVocabularyReady = computed(() => !inDuel.value || hasDuelVocabulary(practicePool.value))
const draftReady = ref(false)
const best = ref(0)
const missedAt = ref(-Infinity)
const dancerReaction = ref<DancerReaction>()
const dancerScorePop = ref<ScorePop>()
const stageShake = computed(() => roundActive.value && perfectShake(timeMs.value, dancerScorePop.value) || undefined)
const beatMs = computed(() => 60000 / roundSong.value.bpm)
const downcast = computed(() => Number.isFinite(missedAt.value))
const criticalHit = ref<{ combo: CriticalCombo; atMs: number; durationMs: number }>()
const activeCritical = computed(() => {
  const hit = criticalHit.value
  if (!hit || (game.phase !== 'playing' && game.phase !== 'paused')) return
  const progress = Math.max(0, timeMs.value - hit.atMs) / hit.durationMs
  if (progress < 1) return { combo: hit.combo, progress }
})
const dancerPose = computed(() => {
  const skinId = tutorialRound.value ? defaultDancerSkin : dancerSkin.value
  const motion = dancerMotion[skinId]
  if (downcast.value) {
    return reducedMotion.matches || timeMs.value - missedAt.value >= 100 ? motion.downcast[1] : motion.downcast[0]
  }
  if (activeCritical.value) {
    const poses = motion.critical
    return reducedMotion.matches ? poses[poses.length - 1] : poses[Math.floor(activeCritical.value.progress * poses.length)]
  }
  if (game.phase === 'finished' && game.score > 0) return victoryPose
  if (reducedMotion.matches || (game.phase !== 'playing' && game.phase !== 'paused')) return idlePose
  const beat = (timeMs.value - roundSong.value.offsetMs) / beatMs.value
  return dancePoseAtBeat(skinId, beat)
})
const theme = computed(() => ({ violet: '#bb91ff', cyan: '#59f5eb', amber: '#ffb579' })[selected.value.theme] || '#bb91ff')
const clock = (ms: number) => {
  const seconds = Math.floor(Math.max(0, ms) / 1000)
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
}
const storeKey = () => `rhythm.word-best.v2.${selected.value.id}.${activeVersion}.${selectedBank.value}.${currentDifficulty.value?.stars ?? 0}`
let audio: AudioContext | undefined
let gain: GainNode | undefined
let musicGain: GainNode | undefined
let soundPlayer: ReturnType<typeof makeSoundEffects> | undefined
let source: AudioBufferSourceNode | undefined
let startAt = 0
let frame = 0
let run = 0
let activeVersion = 0
let beatAnimation: gsap.core.Timeline | undefined
let hitAnimation: gsap.core.Timeline | undefined
let removeFromView = false

function prepareAudio() {
  const context = audio ??= new AudioContext()
  if (!gain || !musicGain) {
    gain = context.createGain()
    gain.connect(context.destination)
    musicGain = context.createGain()
    musicGain.connect(gain)
    soundPlayer = makeSoundEffects(context, gain, musicGain.gain)
  }
  gain.gain.value = game.volume
  return { context, music: musicGain }
}

async function playSelectionClick(event: MouseEvent) {
  if (!game.soundEffects || !(event.target instanceof Element) || !event.target.closest('[data-selection-sound]')) return
  try {
    const { context } = prepareAudio()
    if (context.state !== 'running') await context.resume()
    if (game.soundEffects && !removeFromView) soundPlayer?.play('select')
  } catch { /* Selection remains available when the browser blocks audio. */ }
}

async function request(path: string, options?: RequestInit) {
  const response = await fetch(path, options)
  if (!response.ok) {
    const body = await response.json().catch(() => ({}))
    throw Object.assign(new Error(body.error || '无法加载数据'), { status: response.status })
  }
  return response.json()
}

async function openSkinPage() {
  skinPageOpen.value = true
  await nextTick()
  skinPageHeading.value?.focus()
}

async function closeSkinPage() {
  skinPageOpen.value = false
  await nextTick()
  skinEntry.value?.focus()
}

async function selectDancerSkin(skinId: DancerSkinId) {
  dancerSkin.value = skinId
  try { localStorage.setItem(skinSetting, skinId) } catch { /* Use the selection for this session. */ }
  await closeSkinPage()
}

async function loadSongs() {
  libraryError.value = ''
  try {
    const published: Song[] = await request('/api/songs')
    const bundledTitles = new Set(bundledTracks.map(song => song.title))
    songs.value = [
      ...bundledTracks.map(song => published.find(entry => entry.title === song.title) ?? song),
      ...published.filter(song => !bundledTitles.has(song.title)),
    ]
    if (atHome.value) {
      selected.value = songs.value.find(song => song.id === selected.value.id) ??
        songs.value.find(song => song.title === selected.value.title) ?? defaultTrack
    }
  } catch (cause) {
    libraryError.value = cause instanceof Error ? cause.message : '曲库暂时不可用'
  }
}

async function loadBankWords(id: number) {
  bankError.value = ''
  if (wordsByBank.value[id]) return
  const version = bankListVersion
  try {
    const words: ImportedWord[] = await request(`/api/word-banks/${id}/words`)
    if (version === bankListVersion) wordsByBank.value[id] = words
  } catch (cause) {
    if (version === bankListVersion && id === selectedBank.value) {
      bankError.value = cause instanceof Error ? cause.message : '无法加载词汇'
    }
  }
}

async function loadBanks() {
  if (banksLoading.value) return
  banksLoading.value = true
  bankError.value = ''
  try {
    const updated: WordBank[] = await request('/api/word-banks')
    bankListVersion++
    wordsByBank.value = {}
    banks.value = updated
    if (!updated.length) {
      selectedBank.value = 0
      return
    }
    let remembered = selectedBank.value
    if (!remembered) {
      try { remembered = Number(localStorage.getItem(bankSetting)) } catch { /* Use the first bank. */ }
    }
    const bank = updated.find(item => item.id === remembered) ?? updated[0]
    if (selectedBank.value === bank.id) await loadBankWords(bank.id)
    else selectedBank.value = bank.id
  } catch (cause) {
    bankError.value = cause instanceof Error ? cause.message : '无法加载词库'
  } finally {
    banksLoading.value = false
  }
}

function selectCustomLibrary(id: number) {
  if (activeBank.value?.libraryId === id) return
  const first = banks.value.find(bank => bank.libraryId === id)
  if (first) selectedBank.value = first.id
}

function currentTime(performanceTime = performance.now()) {
  if (!audio || tutorialWaiting.value) return 0
  const output = audio.getOutputTimestamp?.()
  const contextTime = audio.state === 'running' && output?.performanceTime
    ? output.contextTime + (performanceTime - output.performanceTime) / 1000
    : audio.currentTime
  return (contextTime - startAt) * 1000
}

function choose(song: Song) {
  if (song.id !== selected.value.id) selectedStars.value = 0
  selected.value = song
  error.value = ''
}

function disconnectKeyboards() {
  keyboardStream?.close()
  keyboardStream = undefined
  keyboardToken = ''
  keyboardCommands = Promise.resolve(true)
  window.clearInterval(keyboardLease)
  pendingKeyboardKeys.clear()
  if (normalTitle) document.title = normalTitle
  normalTitle = ''
  keyboardReady.value = false
  keyboardForeground.value = false
  embeddedKeyboard.value = false
  embeddedKeyboardFocused.value = false
  confirmedKeyboards.value = []
}

function keyboardCommand(action: string, key?: { id: number; code: string; repeat: boolean }) {
  const token = keyboardToken
  const send = async () => {
    if (!token || keyboardToken !== token) return false
    try {
      const response = await fetch(`/api/local-keyboards/${token}/command`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action, ...key }),
        signal: AbortSignal.timeout(600),
      })
      return response.ok
    } catch { return false }
  }
  keyboardCommands = keyboardCommands.then(send)
  return keyboardCommands
}

async function refreshKeyboardLease() {
  if (!embeddedKeyboard.value || refreshingLease) return
  for (const [id, key] of pendingKeyboardKeys) {
    if (performance.now() - key.stamp > 300) pendingKeyboardKeys.delete(id)
  }
  refreshingLease = true
  try {
    await keyboardCommand(document.hidden || !document.hasFocus() ? 'release' : pairing.value || game.phase === 'playing' ? 'listen' : 'hold')
  } finally { refreshingLease = false }
}

async function enableEmbeddedKeyboard() {
  if (!keyboardReady.value || !document.hasFocus() || document.hidden) return
  embeddedKeyboard.value = true
  embeddedKeyboardFocused.value = false
  confirmedKeyboards.value = []
  keyboardStatus.value = ''
  window.clearInterval(keyboardLease)
  if (!await keyboardCommand('bind')) {
    if (embeddedKeyboard.value) {
      embeddedKeyboard.value = false
      keyboardStatus.value = '无法启用应用内双键盘，请重新连接实体键盘后再试。'
    }
    return
  }
  if (embeddedKeyboard.value) keyboardLease = window.setInterval(refreshKeyboardLease, 250)
}

function updateKeyboardDevices(devices: KeyboardDevice[]) {
  const unique = new Map(devices.map(device => [device.id, device]))
  const ids = [...unique.keys()]
  keyboardDevices.value = [...unique.values()].map(device => {
    const previous = keyboardDevices.value.find(item => item.id === device.id)
    const number = previous?.number ?? nextKeyboardNumber++
    const name = device.name || previous?.name || ''
    return { id: device.id, name, number, label: name ? `${name} · ${number}` : `未命名键盘 ${number}` }
  })
  if (!keyboardDevices.value.some(device => device.label === recentKeyboard.value)) recentKeyboard.value = ''
  if (!pairing.value) {
    if (duelKeyboardSource === 'browser') return
    if (!bindingsValid.value) {
      keyboardStatus.value = '已选择的实体键盘断开。请返回键盘设置重新选择。'
      if ((duelKeyboardSource === 'native' || duelKeyboardSource === 'verified') && roundActive.value) void pause()
    } else keyboardStatus.value = ''
    return
  }
  const [first, second] = keyboards.value
  const one = ids.includes(first) ? first : ids[0] ?? ''
  const two = ids.includes(second) ? second : ids.find(id => id !== one) ?? one
  keyboards.value = [one, two]
}

function resetKeyboards() {
  disconnectKeyboards()
  keyboards.value = ['', '']
  keyboardDevices.value = []
  recentKeyboard.value = ''
  nextKeyboardNumber = 1
  keyboardStatus.value = ''
}

function chooseMode(next: typeof mode.value) {
  resetKeyboards()
  mode.value = next
  if (next !== 'practice') tourStep.value = 0
  controller.value = null
  pairing.value = false
  error.value = ''
}

function chooseController(next: 'virtual' | 'physical' | 'shared') {
  resetKeyboards()
  controller.value = next
  pairing.value = next === 'physical'
  if (next !== 'physical') return

  const token = Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, '0')).join('')
  keyboardToken = token
  normalTitle = document.title
  document.title = `Rhythm local ${token}`
  const stream = new EventSource(`/api/local-keyboards/${token}`)
  keyboardStream = stream
  stream.onmessage = event => {
    if (keyboardStream !== stream) return
    const data = JSON.parse(event.data) as { ready?: boolean; focused?: boolean; browserFocused?: boolean; devices?: KeyboardDevice[]; device?: string; code?: string; rightShift?: boolean; requestId?: number; offsetMs?: number }
    if (data.ready) { keyboardReady.value = true; return }
    if (typeof data.focused === 'boolean') {
      keyboardForeground.value = data.focused
      if (!data.focused && duelKeyboardSource === 'native' && game.phase === 'playing') void pause()
      return
    }
    if (typeof data.browserFocused === 'boolean') {
      embeddedKeyboardFocused.value = embeddedKeyboard.value && data.browserFocused
      if (!data.browserFocused && duelKeyboardSource === 'verified' && game.phase === 'playing') void pause()
      return
    }
    if (data.devices) { updateKeyboardDevices(data.devices); return }
    if (!data.device || !data.code || document.hidden || !document.hasFocus()) return
    if (data.requestId !== undefined) {
      const key = pendingKeyboardKeys.get(data.requestId)
      if (!key || key.code !== data.code || !embeddedKeyboard.value || key.devices.has(data.device)) return
      key.devices.add(data.device)
      key.holdUntil = key.devices.size >= 2 ? 0 : Math.min(key.stamp + 300, performance.now() + 135)
      if (!confirmedKeyboards.value.includes(data.device)) confirmedKeyboards.value.push(data.device)
      if (pairing.value) {
        recentKeyboard.value = keyboardDevices.value.find(device => device.id === data.device)?.label ?? ''
      } else if (duelKeyboardSource === 'verified' && key.songTime !== undefined) {
        const player = physicalKeyboardPlayer(keyboards.value, data.device, Boolean(data.rightShift))
        if (player >= 0) duelKeyAt(player, data.code, key.songTime + (data.offsetMs ?? 0))
      }
      return
    }
    keyboardForeground.value = true
    if (pairing.value) {
      if (!keyboardDevices.value.some(device => device.id === data.device)) {
        updateKeyboardDevices([...keyboardDevices.value, { id: data.device, name: '' }])
      }
      recentKeyboard.value = keyboardDevices.value.find(device => device.id === data.device)?.label ?? ''
    } else if (duelKeyboardSource === 'native' && nativeKeyboardReady.value) {
      const player = physicalKeyboardPlayer(keyboards.value, data.device, Boolean(data.rightShift))
      if (player >= 0) duelKey(player, data.code)
    }
  }
  stream.onerror = () => {
    if (keyboardStream !== stream) return
    disconnectKeyboards()
    if ((duelKeyboardSource === 'native' || duelKeyboardSource === 'verified') && roundActive.value) void pause()
    if (!sharedKeyboard.value && duelKeyboardSource !== 'browser') keyboardStatus.value = '键盘助手未连接。可改用「共用一把键盘」，双设备分开控制需要连接 Windows 助手。'
  }
}

function backFromSelection() {
  chooseMode(inDuel.value ? 'duel' : null)
}

function stop() {
  run++
  cancelAnimationFrame(frame)
  if (source) {
    source.onended = null
    try { source.stop() } catch { /* Source may already have stopped. */ }
    source.disconnect()
    source = undefined
  }
  if (hitAnimation) hitAnimation.pause(hitAnimation.duration())
  beatAnimation?.pause(0)
  game.phase = 'idle'
  tutorialRound.value = tutorialWaiting.value = tutorialStarting.value = tutorialReview.value = false
  duelKeyboardSource = undefined
  pendingKeyboardKeys.clear()
  rightShiftHeld = false
  missedAt.value = -Infinity
  dancerReaction.value = undefined
  dancerScorePop.value = undefined
  criticalHit.value = undefined
  pressedKeys.clear()
  typedWord.value = ''
  hintSeen.value = 0
  reviewWords.clear()
  timeMs.value = done.value = 0
  steps.value = []
  roundWords.value = []
  duelWords.value = [[], []]
  duelPlayers.value = [newDuelPlayer(), newDuelPlayer()]
}

function makeTutorialBeat(context: AudioContext) {
  const sampleRate = context.sampleRate
  const buffer = context.createBuffer(1, tutorialTrack.durationMs / 1000 * sampleRate, sampleRate)
  const samples = buffer.getChannelData(0)
  const pulseLength = Math.round(sampleRate * .13)
  for (let beat = 0; beat < tutorialTrack.durationMs / 500; beat++) {
    const startSample = Math.round(beat * sampleRate * .5)
    const accent = beat === 7 || beat === 28
    for (let index = 0; index < pulseLength; index++) {
      const t = index / sampleRate
      const kick = Math.sin(2 * Math.PI * (76 * t + .35 * (1 - Math.exp(-70 * t))))
      const tick = Math.sin(2 * Math.PI * (accent ? 960 : 620) * t)
      samples[startSample + index] = (1 - Math.exp(-800 * t)) *
        (kick * .32 * Math.exp(-34 * t) + tick * (accent ? .28 : .10) * Math.exp(-68 * t))
    }
  }
  return buffer
}

async function startTutorialRound() {
  if (tutorialStarting.value) return
  stop()
  tutorialStarting.value = true
  tutorialError.value = ''
  const attempt = run
  try {
    const { context, music } = prepareAudio()
    await context.resume()
    if (attempt !== run || removeFromView) return
    if (context.state !== 'running') throw new Error('音频暂不可用，请再点一次开始试玩。')
    const buffer = makeTutorialBeat(context)
    steps.value = prepareRoundSteps(tutorialChart, tutorialTrack.durationMs)
    roundWords.value = tutorialWords
    game.resetRound()
    source = context.createBufferSource()
    source.buffer = buffer
    music.gain.cancelScheduledValues(context.currentTime)
    music.gain.setValueAtTime(1, context.currentTime)
    source.connect(music)
    tutorialRound.value = tutorialWaiting.value = true
    game.phase = 'playing'
    if (document.hidden || !document.hasFocus()) void pause()
    else frame = requestAnimationFrame(tick)
    void returnFocusToStage()
  } catch {
    if (attempt !== run) return
    stop()
    tutorialError.value = '试玩启动失败，请再点一次开始试玩。'
  } finally {
    if (attempt === run) tutorialStarting.value = false
  }
}

async function start() {
  if (!practicePool.value.length) return
  if (!duelVocabularyReady.value) {
    error.value = '同屏竞技至少需要两个拼写和释义都不同的单词，请多选词汇或换一个题库。'
    return
  }
  if (inDuel.value && controller.value === 'physical' && !physicalReady.value) {
    error.value = '请返回键盘设置，选择「共用一把键盘」或连接 Windows 助手。'
    return
  }
  tourStep.value = 0
  let pool = practicePool.value
  const bank = selectedBank.value
  stop()
  const attempt = run
  game.phase = 'loading'
  game.resetRound()
  best.value = 0
  error.value = ''
  try {
    const { context, music } = prepareAudio()
    await context.resume()
    if (game.soundEffects) await soundPlayer?.ready
    if (attempt !== run || removeFromView) return
    if (game.soundEffects) soundPlayer?.play('start')
    if (bank < 0 && !draftMode) {
      const latest: ImportedWord[] = await request(`/api/word-banks/${bank}/words`)
      if (attempt !== run) return
      const picked = wordSelections.value[bank]
      const checked = picked && new Set(picked)
      pool = checked ? latest.filter(word => checked.has(word.id)) : latest
      if (!pool.length) throw new Error('请刷新题库并重新选择练习词汇')
    }
    const track = draftMode ? undefined : practiceTrack.value
    const difficulty = currentDifficulty.value
    const song: Song = draftMode || track || selected.value.chart ? selected.value : await request(`/api/songs/${selected.value.id}`)
    const builtInLevel = track?.difficulties.find(level => level.stars === difficulty?.stars)
    const publishedLevel = song.chart?.levels.find(level => level.stars === difficulty?.stars)
    const questionSteps = track && builtInLevel ? makePracticeChart(track, builtInLevel).steps : publishedLevel?.steps
    if (attempt !== run) return
    if (!questionSteps?.length) throw new Error('这首歌没有所选星级的可用谱面，请刷新曲库后重试')
    let buffer: AudioBuffer
    if (song.audioUrl) {
      const response = await fetch(song.audioUrl)
      if (!response.ok) throw new Error('无法加载这首歌的音频')
      buffer = await context.decodeAudioData(await response.arrayBuffer())
    } else {
      throw new Error('这首歌没有可播放的音频')
    }
    if (attempt !== run || removeFromView) return
    if (inDuel.value && controller.value === 'physical' && !physicalReady.value) throw new Error('实体键盘连接已断开，请重新选择。')
    if (inDuel.value && controller.value !== 'virtual') {
      duelKeyboardSource = controller.value === 'physical' && embeddedKeyboardReady.value ? 'verified'
        : controller.value === 'physical' && nativeKeyboardReady.value ? 'native' : 'browser'
    }
    steps.value = prepareRoundSteps(questionSteps, buffer.duration * 1000)
    if (inDuel.value) {
      const decks = drawDuelWords(pool, steps.value.length)
      if (!decks) throw new Error('同屏竞技至少需要两个拼写和释义都不同的单词，请多选词汇或换一个题库。')
      duelWords.value = decks
    } else roundWords.value = drawWords(pool, steps.value.length)
    activeVersion = song.version ?? 0
    source = context.createBufferSource()
    source.buffer = buffer
    music.gain.cancelScheduledValues(context.currentTime)
    music.gain.setValueAtTime(1, context.currentTime)
    source.connect(music)
    startAt = context.currentTime + 1.5
    source.start(startAt)
    timeMs.value = -1500
    game.phase = 'playing'
    if (document.hidden || !document.hasFocus()) void pause()
    else frame = requestAnimationFrame(tick)
  } catch (cause) {
    if (attempt !== run) return
    stop()
    error.value = cause instanceof Error ? cause.message : '无法开始游戏'
  }
}

function playJudgmentSound(grade: Grade | '', combo: number) {
  if (!game.soundEffects || !grade || grade === 'Miss') return
  const effect = isCriticalCombo(combo) ? 'critical' : grade === 'Perfect' ? 'perfect' : grade === 'Great' ? 'hit' : 'space'
  soundPlayer?.play(effect)
}

function resolve(timing: Grade, distance = Infinity) {
  const word = currentWord.value
  const spelled = wordReady.value
  if (word && (!spelled || hintSeen.value)) {
    const key = JSON.stringify([word.chinese, word.english])
    const previous = reviewWords.get(key)
    reviewWords.set(key, {
      ...word,
      missedSpelling: !spelled || Boolean(previous?.missedSpelling),
      hint: Math.max(hintSeen.value, previous?.hint ?? 0),
    })
  }
  const previousScore = game.score
  game.judge(timing, spelled, distance)
  dancerScorePop.value = game.grade && game.grade !== 'Miss' ? scorePop(timeMs.value, game.grade, game.score - previousScore) : undefined
  dancerReaction.value = game.grade && game.grade !== 'Miss' ? { kind: game.grade, at: timeMs.value } : undefined
  playJudgmentSound(game.grade, game.combo)
  done.value++
  typedWord.value = ''
  hintSeen.value = 0
  if (game.grade === 'Miss') {
    if (!downcast.value) missedAt.value = timeMs.value
    criticalHit.value = undefined
  } else {
    missedAt.value = -Infinity
    if (isCriticalCombo(game.combo)) {
      const beats = game.combo === 9 ? 2.5 : 2
      const durationMs = Math.max(650, Math.min(1500, beatMs.value * beats))
      criticalHit.value = { combo: game.combo, atMs: timeMs.value, durationMs }
    }
  }
  if (game.grade === 'Perfect' && !reducedMotion.matches) hitAnimation?.restart()
}

function expire(now: number) {
  while (step.value && now > step.value.endAtMs) resolve('Miss')
}

function tick() {
  if (game.phase !== 'playing') return
  const now = currentTime()
  timeMs.value = now
  let waitingForKeyboard = false
  if (inDuel.value) {
    let expiry = now
    if (duelKeyboardSource === 'verified') {
      const stamp = performance.now()
      for (const [id, key] of pendingKeyboardKeys) {
        if (stamp - key.stamp > 300) pendingKeyboardKeys.delete(id)
        else if (key.songTime !== undefined && stamp < key.holdUntil) {
          expiry = Math.min(expiry, key.songTime)
          waitingForKeyboard = true
        }
      }
    }
    for (const [index, player] of duelPlayers.value.entries()) {
      expireDuelSteps(player, steps.value, duelWords.value[index], expiry - game.calibration)
    }
  } else expire(now - (tutorialRound.value ? 0 : game.calibration))
  const beat = (now - roundSong.value.offsetMs) / beatMs.value
  if (!reducedMotion.matches) beatAnimation?.progress(beat < 0 ? 0 : beat % 1, true)
  // Allow the last audible samples to reach the output device before settling the round.
  const end = Math.max((source?.buffer?.duration ?? 0) * 1000, steps.value.at(-1)?.endAtMs ?? 0)
  if (now > end + (tutorialRound.value ? 0 : Math.max(0, game.calibration)) && !activeCritical.value && !waitingForKeyboard) {
    game.phase = 'finished'
    pressedKeys.clear()
    best.value = game.score
    if (!draftMode && !inDuel.value && !tutorialRound.value) {
      try {
        best.value = Math.max(Number(localStorage.getItem(storeKey())) || 0, game.score)
        localStorage.setItem(storeKey(), String(best.value))
      } catch { /* Private browsing may block local storage. */ }
    }
    source?.disconnect()
    source = undefined
    return
  }
  frame = requestAnimationFrame(tick)
}

function duelKey(player: number, code: string, stamp = performance.now()) {
  duelKeyAt(player, code, currentTime(stamp))
}

function duelKeyAt(player: number, code: string, songTime: number) {
  if (!inDuel.value || game.phase !== 'playing') return
  const contestant = duelPlayers.value[player]
  const outcome = enterDuelKey(contestant, steps.value, duelWords.value[player], songTime - game.calibration, code)
  if (!outcome) return
  if (outcome === 'letter' || outcome === 'complete') {
    if (game.soundEffects) soundPlayer?.play(outcome)
    if (outcome === 'complete' && !Number.isFinite(contestant.missedAt)) {
      contestant.reaction = readyReaction(judgedTime.value, roundSong.value.offsetMs, beatMs.value)
    }
  } else {
    contestant.reaction = outcome === 'Miss' ? undefined : { kind: outcome, at: judgedTime.value }
    playJudgmentSound(outcome, contestant.score.combo)
  }
}

function input(code: string, stamp = performance.now()) {
  if (game.phase !== 'playing') return
  const now = currentTime(stamp) - (tutorialRound.value ? 0 : game.calibration)
  expire(now)
  const cue = step.value
  if (!cue || now < cue.inputStartMs) return
  // 分隔符只用于显示：按空格越过分隔符时不算踩点，退格始终删除可见字母。
  if (code === 'Space' && spaceIsWordSeparator(currentWord.value?.english ?? '', typedWord.value, currentSpelling.value)) return
  if (code === 'Space' || code === 'Hit') {
    if (tutorialWaiting.value) return
    const distance = Math.abs(now - cue.hitAtMs)
    const timing = gradeAtDistance(distance)
    resolve(timing, distance)
    return
  }
  if (code === 'Backspace') {
    if (game.soundEffects && typedWord.value) soundPlayer?.play('letter')
    typedWord.value = typedWord.value.slice(0, -1)
    if (dancerReaction.value?.kind === 'ready') dancerReaction.value = undefined
  } else if (!wordReady.value && /^[A-Z]$/.test(code) && typedWord.value.length < currentSpelling.value.length) {
    typedWord.value += code.toLowerCase()
    if (tutorialWaiting.value && wordReady.value && audio && source) {
      startAt = audio.currentTime
      source.start(startAt)
      tutorialWaiting.value = false
    }
    if (wordReady.value && !downcast.value) dancerReaction.value = readyReaction(timeMs.value, roundSong.value.offsetMs, beatMs.value)
    if (game.soundEffects) soundPlayer?.play(wordReady.value ? 'complete' : 'letter')
  }
}

function keyboardCode(event: KeyboardEvent) {
  return event.code === 'Space' || event.key === ' ' ? 'Space' : event.key === 'Backspace' ? 'Backspace' : spellingKey(event.key).toUpperCase()
}

async function returnFocusToStage() {
  if (game.phase !== 'playing') return
  await nextTick()
  if (game.phase === 'playing') (inDuel.value ? duelStage.value : practiceStage.value)?.focus({ preventScroll: true })
}

function keyboard(event: KeyboardEvent) {
  if (event.code === 'ShiftRight' && duelKeyboardSource === 'browser' && game.phase === 'playing') rightShiftHeld = true
  if (event.isComposing || event.altKey || event.ctrlKey || event.metaKey ||
    (event.target instanceof HTMLElement && (event.target.isContentEditable ||
      event.target.matches('textarea, select, input:not([type="range"], [type="checkbox"])')))) return
  if (event.code === 'Escape') {
    if (game.phase === 'playing') void pause()
    else if (tourStep.value && atHome.value) void endTutorial()
    return
  }
  if (embeddedKeyboard.value && (pairing.value || (duelKeyboardSource === 'verified' && game.phase === 'playing'))) {
    const code = keyboardCode(event)
    if (event.isTrusted && /^(Space|Backspace|[A-Z])$/.test(code) && document.hasFocus()) {
      event.preventDefault()
      if (pendingKeyboardKeys.size >= 32) return
      const id = ++sentKey
      const stamp = event.timeStamp
      pendingKeyboardKeys.set(id, { code, stamp, songTime: pairing.value ? undefined : currentTime(stamp),
        devices: new Set(), holdUntil: event.repeat ? 0 : stamp + 300 })
      void keyboardCommand('key', { id, code, repeat: event.repeat }).then(sent => { if (!sent) pendingKeyboardKeys.delete(id) })
    }
    return
  }
  if (game.phase !== 'playing') return
  if (tutorialRound.value && event.target instanceof HTMLElement && event.target.closest('.tour-actions')) return
  const code = keyboardCode(event)
  if (code !== 'Space' && code !== 'Backspace' && !/^[A-Z]$/.test(code)) return
  if (inDuel.value) {
    if (duelKeyboardSource) event.preventDefault()
    if (duelKeyboardSource === 'browser' && !event.repeat) {
      duelKey(rightShiftHeld && event.shiftKey ? 1 : 0, code, event.timeStamp)
    }
    return
  }
  event.preventDefault()
  if (event.repeat) return
  pressedKeys.add(code)
  input(code, event.timeStamp)
}

function releaseKey(event: KeyboardEvent) {
  if (event.code === 'ShiftRight') rightShiftHeld = false
  pressedKeys.delete(keyboardCode(event))
}

async function pause() {
  pressedKeys.clear()
  rightShiftHeld = false
  pendingKeyboardKeys.clear()
  if (game.phase !== 'playing') return
  game.phase = 'paused'
  cancelAnimationFrame(frame)
  hitAnimation?.pause()
  await audio?.suspend().catch(() => {})
}

async function resume() {
  if (game.phase !== 'paused' || ((duelKeyboardSource === 'native' || duelKeyboardSource === 'verified') && !physicalReady.value)) return
  const attempt = run
  await audio?.resume().catch(() => {})
  if (attempt !== run || game.phase !== 'paused' || audio?.state !== 'running' || document.hidden) return
  if (duelKeyboardSource === 'native' || duelKeyboardSource === 'verified') {
    if (!physicalReady.value) return
    duelKeyboardSource = embeddedKeyboardReady.value ? 'verified' : nativeKeyboardReady.value ? 'native' : 'browser'
  }
  game.phase = 'playing'
  if (hitAnimation && hitAnimation.progress() > 0 && hitAnimation.progress() < 1) hitAnimation.resume()
  frame = requestAnimationFrame(tick)
}

function visibility() {
  if (document.hidden) void pause()
  else if (atHome.value) void loadBanks()
}

function restorePage(event: PageTransitionEvent) {
  if (event.persisted && atHome.value) void loadBanks()
}

watch(() => game.volume, value => {
  if (gain) gain.gain.value = value
})
watch(() => game.englishHintMode, value => {
  try { localStorage.setItem(englishSetting, value) } catch { /* Local preferences may be unavailable. */ }
})
watch(() => game.soundEffects, value => {
  try { localStorage.setItem(effectsSetting, String(value)) } catch { /* Local preferences may be unavailable. */ }
})
watch(hintStage, level => {
  if (level > hintSeen.value) hintSeen.value = level
})
watch(wordSelections, value => {
  try { localStorage.setItem(wordSetting, JSON.stringify(value)) } catch { /* Local preferences may be unavailable. */ }
})
watch(wordFilter, () => { wordLimit.value = wordPageSize })
watch(selectedBank, value => {
  pickerOpen.value = false
  wordFilter.value = ''
  wordLimit.value = wordPageSize
  if (!value) return
  try { localStorage.setItem(bankSetting, String(value)) } catch { /* Local preferences may be unavailable. */ }
  void loadBankWords(value)
})
onMounted(() => {
  roundResizeObserver = new ResizeObserver(fitRound)
  if (roundFrame.value) roundResizeObserver.observe(roundFrame.value)
  if (roundContent.value) roundResizeObserver.observe(roundContent.value)
  window.addEventListener('resize', fitRound)
  document.addEventListener('fullscreenchange', syncFullscreen)
  try {
    const saved = localStorage.getItem(englishSetting)
    if (saved === 'full' || saved === 'timed' || saved === 'hidden') game.englishHintMode = saved
    else if (localStorage.getItem('rhythm.showEnglish') === 'false') game.englishHintMode = 'hidden'
  } catch { /* Keep the default. */ }
  try {
    const savedSkin = localStorage.getItem(skinSetting)
    if (savedSkin && Object.hasOwn(dancerSkins, savedSkin)) dancerSkin.value = savedSkin as DancerSkinId
  } catch { /* Use the default skin. */ }
  try { game.soundEffects = localStorage.getItem(effectsSetting) !== 'false' } catch { /* Keep the default. */ }
  try {
    const saved = JSON.parse(localStorage.getItem(wordSetting) ?? 'null')
    if (saved && typeof saved === 'object') {
      wordSelections.value = Object.fromEntries(Object.entries(saved).filter(([id, words]) =>
        /^-?\d+$/.test(id) && Array.isArray(words) && words.every(Number.isInteger),
      )) as Record<number, number[]>
    }
  } catch { /* Keep the full vocabulary. */ }
  beatAnimation = gsap.timeline({ paused: true }).fromTo(halo.value!, { scale: 1.04, opacity: .9 },
    { scale: .98, opacity: .35, duration: 1, ease: 'expo.out' })
  hitAnimation = gsap.timeline({ paused: true }).fromTo(wave.value!, { scale: .65, opacity: .8 },
    { scale: 1.75, opacity: 0, duration: .55, ease: 'power2.out', immediateRender: false })
  window.addEventListener('keydown', keyboard)
  window.addEventListener('keyup', releaseKey)
  window.addEventListener('blur', pause)
  window.addEventListener('pageshow', restorePage)
  document.addEventListener('visibilitychange', visibility)
  void loadBanks()
  if (draftMode) {
    void request(`/api/music/songs/${draftId}`).then((song: Song & { draft: WordChart | null }) => {
      if (!song.draft?.levels?.length) throw new Error('请先在音乐页保存谱面草稿')
      selectedStars.value = Number(new URLSearchParams(location.search).get('stars'))
      selected.value = { ...song, chart: song.draft, questionLevels: summarizeWordChart(song.draft) }
      draftReady.value = true
    }).catch(cause => { error.value = cause.message })
  } else {
    void loadSongs()
    let choice: string | null = null
    try { choice = localStorage.getItem(onboardingSetting) } catch { /* Ask on this visit. */ }
    if (choice !== 'new' && choice !== 'experienced') onboarding.value?.showModal()
  }
})
onUnmounted(() => {
  roundResizeObserver?.disconnect()
  window.removeEventListener('resize', fitRound)
  document.removeEventListener('fullscreenchange', syncFullscreen)
  removeFromView = true
  disconnectKeyboards()
  stop()
  beatAnimation?.kill()
  hitAnimation?.kill()
  window.removeEventListener('keydown', keyboard)
  window.removeEventListener('keyup', releaseKey)
  window.removeEventListener('blur', pause)
  window.removeEventListener('pageshow', restorePage)
  document.removeEventListener('visibilitychange', visibility)
  void audio?.close()
})
</script>

<template>
  <main class="shell" :class="{ 'in-round': roundActive, 'has-tour': activeTour }" :style="{ '--theme': theme }" @click.capture="playSelectionClick">
    <header class="top" :inert="Boolean(activeTour)">
      <a class="brand" href="/"><span class="brand-mark" aria-hidden="true">◈</span> 舞动的老铁</a>
      <nav class="home-navigation" aria-label="本地管理">
        <a class="admin-link" href="/music/">音乐</a>
        <a class="admin-link" href="/vocabulary/">词库</a>
        <button v-if="fullscreenSupported" class="admin-link fullscreen-button" type="button" @click="toggleFullscreen">
          {{ fullscreen ? '退出全屏' : '全屏' }}
        </button>
      </nav>
      <p v-if="fullscreenError" class="fullscreen-error" role="status">{{ fullscreenError }}</p>
    </header>
    <section v-if="atHome && !mode" class="home mode-home" aria-labelledby="mode-heading">
      <div class="mode-heading">
        <h1 id="mode-heading">节奏单词练习</h1>
        <button ref="tutorialButton" class="quiet" type="button" data-selection-sound @click="startTutorial">新手教程</button>
      </div>
      <div class="mode-options">
        <button type="button" data-selection-sound @click="chooseMode('practice')">
          <PixelDancer :pose="idlePose" :skin-id="dancerSkin" />
          <strong>练习模式</strong><small>选歌和词库，跟着节拍练习拼写</small>
        </button>
        <button type="button" data-selection-sound @click="chooseMode('duel')">
          <span class="mode-duel-dancers"><PixelDancer v-for="number in duelNumbers" :key="number" :pose="idlePose" :skin-id="number === 1 ? 'star-pilot' : 'neon-cat'" :duel-player="number" /></span>
          <strong>同屏竞技模式</strong><small>两人同屏，各自挑战不同单词</small>
        </button>
      </div>
      <footer class="home-footer">
        <button class="quiet" type="button" aria-haspopup="dialog" @click="copyrightDialog?.showModal()">版权声明</button>
      </footer>
    </section>
    <section v-if="atHome && inDuel && !canSelectGame" class="home mode-home" aria-labelledby="controller-heading">
      <button type="button" class="quiet" @click="chooseMode(null)">返回模式首页</button>
      <h1 id="controller-heading">选择对战键盘</h1>
      <div class="controller-options" role="group" aria-label="选择键盘方式">
        <button v-for="option in controllerOptions" :key="option.id" type="button" class="controller-card"
          :data-kind="option.id" data-selection-sound :aria-pressed="controller === option.id" @click="chooseController(option.id)">
          <KeyboardPixel :kind="option.id" />
          <span class="controller-card-text"><strong>{{ option.id === 'physical' && pairing ? '重新连接实体键盘' : option.title }}</strong>
            <small>{{ option.description }}</small></span>
        </button>
      </div>
      <div v-if="pairing" class="pairing">
        <p v-if="!keyboardReady && !keyboardStatus">正在连接 Windows 键盘助手…</p>
        <template v-if="keyboardReady">
          <p>按一下要确认的键盘，可查看它的设备名称和编号。同型号的键盘用编号区分。</p>
          <p v-if="embeddedKeyboard" class="notice" role="status">{{ embeddedKeyboardFocused ? '请分别在选中的两把键盘上按一下字母，确认后即可继续。' : '请保持当前游戏页面在前台，然后分别按两把键盘上的字母。' }}</p>
          <p v-else-if="!keyboardForeground && sharedKeyboard" class="notice" role="status">已选中同一把键盘，可以直接继续。游戏会使用网页键盘输入。</p>
          <template v-else-if="!keyboardForeground">
            <p class="keyboard-warning">应用内浏览器需要先确认两把键盘的按键来源。</p>
            <button type="button" class="quiet" @click="enableEmbeddedKeyboard">启用应用内双键盘</button>
          </template>
          <p v-else class="notice" role="status">键盘输入已激活</p>
          <div class="keyboard-assignments">
            <label v-for="number in duelNumbers" :key="number">{{ number }}P 实体键盘
              <select v-model="keyboards[number - 1]" :disabled="!keyboardDevices.length">
                <option value="" disabled>等待键盘</option>
                <option v-for="device in keyboardDevices" :key="device.id" :value="device.id" :title="device.label">{{ device.label }}</option>
              </select>
              <small v-if="embeddedKeyboard">{{ confirmedKeyboards.includes(keyboards[number - 1]) ? '已收到按键' : '等待此键盘按键' }}</small>
            </label>
          </div>
          <p v-if="recentKeyboard" class="notice" role="status">最近按键来自 {{ recentKeyboard }}</p>
          <button type="button" class="primary" :disabled="!physicalReady" @click="pairing = false">继续选歌</button>
        </template>
      </div>
      <p v-if="keyboardStatus" class="error" role="alert">{{ keyboardStatus }}</p>
    </section>
    <section v-if="atHome && canSelectGame" v-show="!skinPageOpen" class="home" aria-label="选歌和题库">
      <button type="button" class="quiet selection-back" :inert="Boolean(activeTour)" @click="backFromSelection">{{ inDuel ? '返回键盘设置' : '返回模式首页' }}</button>
      <div class="home-intro">
        <div><h1>{{ inDuel ? '同屏竞技' : '节奏单词练习' }}</h1><p>选歌曲、星级和题库，跟着节拍拼写随机单词。</p></div>
        <button v-if="!inDuel" ref="skinEntry" type="button" class="home-dancer" :inert="Boolean(activeTour)" data-selection-sound aria-label="选择舞者皮肤" @click="openSkinPage">
          <PixelDancer :pose="idlePose" :skin-id="dancerSkin" />
          <span>皮肤</span>
        </button>
      </div>
      <div class="home-options">
        <section id="tour-songs" class="library" :inert="Boolean(activeTour && tourStep !== 1)" aria-labelledby="song-heading" aria-describedby="song-usage-note">
          <div class="library-head"><h2 id="song-heading">选择歌曲</h2><button class="quiet" type="button" @click="loadSongs">刷新</button></div>
          <p id="song-usage-note" class="notice song-usage-note">歌曲仅供学习使用，建议 24 小时内删除。</p>
          <input v-model="songSearch" class="search-input" type="search" aria-label="搜索歌曲名" placeholder="搜索歌曲名" />
          <div class="track-list">
            <button v-for="song in visibleSongs" :key="song.id" class="track" :class="{ active: selected.id === song.id }"
              :aria-pressed="selected.id === song.id" type="button" data-selection-sound @click="choose(song)">
              <span class="track-icon" :class="song.theme" aria-hidden="true">◈</span>
              <span class="track-info"><strong>{{ song.title }}</strong><small>{{ song.artist }}<template v-if="song.language"> · {{ song.language }}</template></small></span>
              <small>{{ song.bpm }} BPM · {{ clock(song.durationMs) }}</small>
            </button>
            <p v-if="!visibleSongs.length" class="notice" role="status">没有匹配的歌曲。</p>
          </div>
          <p v-if="!visibleSongs.some(song => song.id === selected.id)" class="notice">当前选曲 · {{ selected.title }}</p>
          <div v-if="difficultyOptions.length" class="difficulty-select" role="group" aria-label="选择难度">
            <h3>选择难度</h3>
            <div class="difficulty-options">
              <button v-for="difficulty in difficultyOptions" :key="difficulty.stars" type="button" data-selection-sound
                :aria-label="difficulty.stars + ' 星'" :aria-pressed="currentDifficulty?.stars === difficulty.stars"
                @click="selectedStars = difficulty.stars">
                <span aria-hidden="true">{{ '★'.repeat(difficulty.stars) }}</span>
                <small>{{ difficulty.questionCount }} 题 · 每题约 {{ Number((difficulty.answerMs / 1000).toFixed(2)) }} 秒</small>
              </button>
            </div>
          </div>
          <p v-if="selected.credit" class="music-credit">
            {{ selected.artist }} · 60 秒剪辑（含淡入淡出） ·
            <a :href="selected.credit.sourceUrl" target="_blank" rel="noopener noreferrer">原曲</a> ·
            <a :href="selected.credit.licenseUrl" target="_blank" rel="noopener noreferrer">{{ selected.credit.licenseName ?? 'CC BY 4.0' }}</a>
            <template v-if="selected.credit.sampleUrl"> · <a :href="selected.credit.sampleUrl" target="_blank" rel="noopener noreferrer">原采样</a></template>
          </p>
          <p v-if="!difficultyOptions.length" class="notice">这首歌暂无可选的星级谱面。</p>
          <p v-if="libraryError" class="notice">{{ libraryError }}。可以先玩内置练习曲。</p>
        </section>
        <section id="tour-banks" class="library" :inert="Boolean(activeTour && tourStep !== 2)" aria-labelledby="bank-heading">
          <div class="bank-heading">
            <h2 id="bank-heading">选择题库</h2>
            <button type="button" class="quiet" :disabled="banksLoading" @click="loadBanks">刷新题库</button>
          </div>
          <div v-if="customLibraries.length" class="school-options" role="group" aria-label="词库大分类">
            <button v-for="library in customLibraries" :key="library.id" class="quiet" type="button" data-selection-sound
              :aria-pressed="activeBank?.libraryId === library.id" @click="selectCustomLibrary(library.id)">{{ library.name }}</button>
          </div>
          <BankPicker v-if="visibleBanks.length" :key="activeBank?.libraryId" v-model="selectedBank" :banks="visibleBanks" />
          <p v-if="bankError" class="notice" role="alert">
            {{ bankError }}。 <button type="button" class="quiet" @click="loadBanks">重试</button>
          </p>
          <p v-else-if="banksLoading || (selectedBank && !bankWords.length)" class="notice" role="status">正在加载词库…</p>
          <p v-else-if="!banks.length" class="notice">还没有可练习的词汇。 <a v-if="!activeTour" class="admin-link" href="/vocabulary/">前往词库导入</a></p>
          <details v-if="bankWords.length" class="word-picker" :open="pickerOpen"
            @toggle="event => { pickerOpen = (event.target as HTMLDetailsElement).open }">
            <summary>自选练习词汇 <span>{{ wordPool.length }} / {{ bankWords.length }}</span></summary>
            <div class="picker-actions">
              <button type="button" class="quiet" @click="pickedWords = bankWords.map(word => word.id)">全选</button>
              <button type="button" class="quiet" @click="pickedWords = []">清空</button>
            </div>
            <div v-if="pickerOpen">
              <input v-model="wordFilter" class="search-input" type="search" aria-label="筛选词汇" placeholder="搜索英文或中文" />
              <div class="word-options">
                <label v-for="word in visibleWords.slice(0, wordLimit)" :key="word.id">
                  <input v-model="pickedWords" type="checkbox" :value="word.id" />
                  <span>{{ word.chinese }}</span><small lang="en">{{ word.english }}</small>
                </label>
                <p v-if="!visibleWords.length" class="notice">没有匹配的词汇。</p>
                <button v-else-if="visibleWords.length > wordLimit" type="button" class="quiet" @click="wordLimit += wordPageSize">显示更多</button>
              </div>
            </div>
          </details>
        </section>
      </div>
      <div id="start-controls" class="home-controls" :inert="Boolean(activeTour && tourStep !== 3)" tabindex="-1" aria-label="开始游戏与英文提示设置">
        <EnglishHintSetting v-model="game.englishHintMode" />
        <div v-if="tourStep === 3" class="tour-start-action">
          <svg class="tour-start-pointer" viewBox="0 0 22 22" shape-rendering="crispEdges" aria-hidden="true">
            <path fill="#251634" d="M6 1h10v8h5v5h-3v3h-3v3h-3v2h-2v-2H7v-3H4v-3H1V9h5z" />
            <path fill="#ffe692" d="M8 3h6v8h5v2h-3v3h-3v3H9v-3H6v-3H3v-2h5z" />
            <path fill="#fff5ca" d="M8 3h2v10H5v-2h3z" />
            <path fill="#d88a48" d="M14 11h5v2h-3v3h-3v3h-2v-2h2v-3h1z" />
          </svg>
          <button class="primary" type="button" :disabled="tutorialStarting" @click="startTutorialRound">{{ tutorialStarting ? '准备中…' : '开始试玩' }}</button>
        </div>
        <button v-else class="primary" type="button" :disabled="!practicePool.length || !duelVocabularyReady" @click="start">开始游戏</button>
        <p v-if="tutorialError" class="error" role="alert">{{ tutorialError }}</p>
      </div>
      <p v-if="inDuel && practicePool.length && !duelVocabularyReady" class="notice">同屏竞技至少需要两个拼写和释义都不同的单词。请多选词汇或换一个题库。</p>
      <p v-if="bankWords.length && !wordPool.length" class="notice">请在所选题库至少勾选一个词。</p>
      <p v-if="error" class="error" role="alert">{{ error }}</p>
      <p v-if="inDuel && keyboardStatus" class="error" role="alert">{{ keyboardStatus }}</p>
      <p v-else-if="inDuel && controller === 'physical' && !physicalReady" class="keyboard-warning" role="status">请返回键盘设置选择「共用一把键盘」，或激活 Windows 助手。</p>
    </section>
    <section v-if="atHome && skinPageOpen" class="home skin-page" aria-labelledby="skin-page-heading">
      <div class="skin-page-head">
        <h1 id="skin-page-heading" ref="skinPageHeading" tabindex="-1">选择舞者皮肤</h1>
        <button type="button" class="quiet" @click="closeSkinPage">返回练习</button>
      </div>
      <div class="skin-options" role="group" aria-label="舞者皮肤">
        <button v-for="skinId in dancerSkinIds" :key="skinId" type="button" class="skin-option" data-selection-sound
          :style="{ '--skin-accent': dancerSkins[skinId].colors.accent }"
          :aria-pressed="skinId === dancerSkin" @click="selectDancerSkin(skinId)">
          <PixelDancer :pose="idlePose" :skin-id="skinId" />
          <strong>{{ dancerSkins[skinId].name }}</strong>
          <small v-if="skinId === dancerSkin">使用中</small>
        </button>
      </div>
    </section>
    <div ref="roundFrame" class="round-frame">
      <div ref="roundContent" class="round-content" :style="{ '--round-scale': roundScale }">
    <section v-if="inDuel && !atHome" ref="duelStage" class="game-view duel-arena" aria-label="同屏竞技舞台" tabindex="-1">
      <header class="duel-heading"><h1>{{ selected.title }}</h1><span>{{ clock(timeMs) }} / {{ clock(selected.durationMs) }}</span></header>
      <p v-if="game.phase === 'loading'" role="status">正在准备音频…</p>
      <template v-else>
        <DuelStage :players="duelPlayers" :now="judgedTime" :song="selected" :finished="game.phase === 'finished'" />
        <div class="duel-board">
          <DuelLane v-for="number in duelNumbers" :key="number" :number="number" :player="duelPlayers[number - 1]"
            :step="steps[duelPlayers[number - 1].index]" :word="duelWords[number - 1][duelPlayers[number - 1].index]"
            :now="judgedTime" :hint="game.englishHintMode" :virtual="controller === 'virtual'"
            :playing="game.phase === 'playing'" :finished="game.phase === 'finished'" @key="(code, stamp) => duelKey(number - 1, code, stamp)" />
        </div>
      </template>
      <div v-if="game.phase === 'finished'" class="duel-result" role="status"><h2>{{ duelWinner }}</h2></div>
      <p v-if="(controller === 'shared' || sharedKeyboard || duelKeyboardSource === 'browser') && game.phase !== 'finished'" class="notice">共用键盘 · 1P 直接按键 · 2P 按住右 Shift 再按键</p>
      <p v-if="keyboardStatus" class="error" role="alert">{{ keyboardStatus }}</p>
      <p v-else-if="(duelKeyboardSource === 'native' || duelKeyboardSource === 'verified') && game.phase === 'paused' && !physicalReady" class="keyboard-warning" role="status">请切回游戏窗口以恢复实体键盘输入。</p>
      <div class="controls">
        <div class="round-actions" role="group" aria-label="对局操作">
          <button v-if="game.phase === 'playing'" class="round-action-primary" type="button" @click="pause">暂停</button>
          <button v-if="game.phase === 'paused'" class="round-action-primary" type="button" :disabled="(duelKeyboardSource === 'native' || duelKeyboardSource === 'verified') && !physicalReady" @click="resume">继续</button>
          <button v-if="game.phase === 'finished'" class="round-action-primary" type="button" :disabled="!duelVocabularyReady" @click="start">再比一局</button>
          <button type="button" @click="stop">返回选歌</button>
        </div>
        <EnglishHintSetting v-model="game.englishHintMode" @selected="returnFocusToStage" />
      </div>
    </section>
    <div v-show="!atHome && !inDuel" class="game-view">
      <section ref="practiceStage" class="deck" aria-label="节奏舞台" tabindex="-1">
        <div class="stage" :class="{ boosted: game.combo >= 10, peak: game.combo >= 30 }" :data-shaking="stageShake ? 'perfect' : undefined" :style="{ '--stage-shake': stageShake }">
          <div class="grid-floor" aria-hidden="true"></div>
          <div class="side-lights" aria-hidden="true"></div>
          <div class="stage-effects" aria-hidden="true">
            <div ref="halo" class="halo"></div>
            <div ref="wave" class="wave"></div>
          </div>
          <CriticalBurst v-if="activeCritical" :combo="activeCritical.combo" :progress="activeCritical.progress" />
          <div class="stage-track">
            <div><span>{{ draftMode ? '谱面草稿试玩' : '当前曲目' }}</span><h1>{{ draftMode && !draftReady ? (error ? '试玩不可用' : '正在准备试玩') : roundSong.title }}</h1><p v-if="!draftMode || draftReady">{{ roundSong.artist }}</p></div>
            <div class="score"><span>得分</span><strong>{{ game.score.toLocaleString() }}</strong></div>
          </div>
          <div class="playfield">
            <DancerFeedback v-slot="{ pose, glow, ghost }" :pose="dancerPose" :now="timeMs" :reaction="roundActive ? dancerReaction : undefined"
              :score-pop="roundActive ? dancerScorePop : undefined" :combo="game.combo" :active="roundActive" :downcast="downcast" :critical="activeCritical?.progress">
              <PixelDancer :pose="pose" :glow="glow" :ghost="ghost" :downcast="downcast" :skin-id="tutorialRound ? defaultDancerSkin : dancerSkin" />
            </DancerFeedback>
            <template v-if="game.phase === 'playing' || game.phase === 'paused'">
              <div v-if="game.phase === 'paused'" class="overlay">
                <h2>已暂停</h2><button class="primary" @click="resume">继续</button>
              </div>
              <div v-else-if="timeMs < 0 && !canSpell" class="countdown">准备 · {{ Math.ceil(-timeMs / 1000) }}</div>
              <div v-else class="cue">
                <div class="judgment" aria-live="polite">
                  <div v-if="game.grade" :key="done" class="grade" :class="game.grade.toLowerCase()">
                    {{ game.grade }} <small v-if="game.combo">× {{ game.combo }}</small>
                    <strong v-if="activeCritical" class="critical-grade" :data-combo="activeCritical.combo">暴击</strong>
                  </div>
                  <p v-if="game.timingGrade" class="judgment-detail">
                    {{ game.lastSpellingCorrect ? '拼写正确' : '拼写未完成' }} · 踩点 {{ game.timingGrade }}
                    <template v-if="game.lastSpellingCorrect && game.timingGrade === 'Miss'"> · +{{ spellingOnlyPoints }} 分</template>
                  </p>
                </div>
                <template v-if="canSpell && currentWord">
                  <WordCue v-if="step" :word="currentWord" :step="step" :now="judgedTime" :typed="typedWord"
                    :hint="roundHint" :pressed="pressedKeys.has('Space')" @hit="stamp => input('Hit', stamp)" />
                </template>
                <p v-else>{{ step ? '等待下一题' : '舞台收尾' }}</p>
              </div>
            </template>
            <div v-else-if="game.phase === 'finished'" class="overlay">
              <h2>{{ tutorialRound ? '试玩结算' : '演出结束' }}</h2>
              <p>拼写正确 {{ game.spellingCorrect }} / {{ done }}<template v-if="game.spellingOnly"> · 只拼对 {{ game.spellingOnly }} 题，每题 +{{ spellingOnlyPoints }} 分</template></p>
              <p>最高连击 {{ game.maxCombo }} <template v-if="!draftMode && !tutorialRound">· 本机最佳 {{ best.toLocaleString() }}</template></p>
              <p>总分 {{ game.score.toLocaleString() }} · 连击奖励 +{{ game.comboBonus }} · 踩点奖励 +{{ game.timingBonus }}</p>
              <div class="grades" aria-label="踩点统计">
                <span>踩点</span><span v-for="(count, grade) in game.counts" :key="grade" :class="grade.toLowerCase()">{{ grade }} <b>{{ count }}</b></span>
              </div>
              <button v-if="!tutorialRound" class="primary" :disabled="!practicePool.length" @click="start">再来一局</button>
            </div>
            <div v-else class="overlay">
              <p>每个节拍点拼一个单词。拼完后，等光点到达白线再按空格。</p>
              <p v-if="!practicePool.length">请先<a class="admin-link" href="/vocabulary/">在词库中添加单词</a>。</p>
              <button class="primary" :disabled="game.phase === 'loading' || !practicePool.length || (draftMode && !draftReady)" @click="start">{{ game.phase === 'loading' ? '正在准备音频…' : '开始演出' }}</button>
              <p v-if="error" class="error" role="alert">{{ error }}</p>
            </div>
          </div>
          <div class="stage-footer">
            <span>{{ clock(timeMs) }} / {{ clock(roundSong.durationMs) }}</span>
            <span v-if="steps.length">题目 {{ Math.min(done + 1, steps.length) }} / {{ steps.length }}</span>
            <span><template v-if="currentDifficulty && !tutorialRound">{{ currentDifficulty.stars }} 星 · </template>{{ roundSong.bpm }} BPM</span>
          </div>
        </div>
        <div class="practice-controls">
          <div class="virtual-keyboard" v-if="game.phase === 'playing'" role="group" aria-label="虚拟键盘">
            <div v-for="(row, index) in letterRows" :key="row" class="letter-row">
              <button v-for="letter in row" :key="letter" :class="{ pressed: pressedKeys.has(letter) }" type="button" lang="en"
                @pointerdown.prevent="event => input(letter, event.timeStamp)"
                @click="event => { if (event.detail === 0) input(letter, event.timeStamp) }">{{ letter }}</button>
              <button v-if="index === letterRows.length - 1" :class="{ pressed: pressedKeys.has('Backspace') }"
                type="button" @pointerdown.prevent="event => input('Backspace', event.timeStamp)"
                @click="event => { if (event.detail === 0) input('Backspace', event.timeStamp) }">退格</button>
            </div>
            <div class="letter-row">
              <button class="virtual-space" :class="{ pressed: pressedKeys.has('Space') }" type="button"
                @pointerdown.prevent="event => input('Space', event.timeStamp)"
                @click="event => { if (event.detail === 0) input('Space', event.timeStamp) }">空格</button>
            </div>
          </div>
          <div v-if="!tutorialRound" class="controls">
            <div v-if="roundActive || (!draftMode && game.phase === 'finished')" class="round-actions" role="group" aria-label="对局操作">
              <button v-if="game.phase === 'playing'" class="round-action-primary" type="button" @click="pause">暂停</button>
              <button v-else-if="game.phase === 'paused'" class="round-action-primary" type="button" @click="resume">继续</button>
              <button type="button" @click="stop">{{ game.phase === 'finished' ? '返回首页' : '退出本局' }}</button>
            </div>
            <div class="round-settings" role="group" aria-label="音频与判定">
              <label>音量 <input v-model.number="game.volume" type="range" min="0" max="1" step="0.05" /></label>
              <label><input v-model="game.soundEffects" type="checkbox" /> 按键音效</label>
              <label>判定延迟 <input v-model.number="game.calibration" type="range" min="-200" max="200" step="5" :disabled="['playing','paused'].includes(game.phase)" /><span class="calibration-value">{{ game.calibration }} ms</span></label>
            </div>
            <EnglishHintSetting v-model="game.englishHintMode" @selected="returnFocusToStage" />
          </div>
        </div>
        <section v-if="game.phase === 'finished' && reviewWords.size" class="round-review library" aria-labelledby="review-heading">
          <h2 id="review-heading">本局复习 <small>{{ reviewWords.size }} 词</small></h2>
          <ul>
            <li v-for="[key, word] in reviewWords" :key="key">
              <span>{{ word.chinese }}</span><strong lang="en">{{ word.english }}</strong>
              <small>{{ [word.missedSpelling ? '拼写未完成' : '', word.hint === 2 ? '显示过答案' : word.hint === 1 ? '显示过首字母' : ''].filter(Boolean).join(' · ') }}</small>
            </li>
          </ul>
        </section>
      </section>
    </div>
      </div>
    </div>
    <GuidedTour v-if="activeTour" :step="guideChapter" :total="tutorialChapters.length" :title="activeTour.title"
      :speech="activeTour.speech" :targets="tourTargets" :focus="atHome || game.phase === 'finished'">
      <button v-if="guideChapter < 7" class="quiet" type="button" @click="endTutorial">退出教程</button>
      <button v-if="atHome && tourStep > 1" class="quiet" type="button" @click="tourStep--">上一步</button>
      <button v-if="atHome && tourStep < 3" class="primary" type="button" @click="tourStep++">下一步</button>
      <button v-if="guideChapter === 7 && reviewWords.size" class="primary" type="button" @click="tutorialReview = true">查看复习</button>
      <button v-if="guideChapter === 8" class="quiet" type="button" @click="tutorialReview = false">返回结算</button>
      <button v-if="guideChapter === 8 || (guideChapter === 7 && !reviewWords.size)" class="primary" type="button" @click="endTutorial">完成教程</button>
    </GuidedTour>
    <dialog ref="onboarding" class="home-dialog onboarding-dialog" aria-labelledby="onboarding-heading" aria-describedby="onboarding-description">
      <div class="onboarding-intro">
        <TourPortrait />
        <div>
          <h2 id="onboarding-heading">第一次玩？</h2>
          <p id="onboarding-description">我是{{ dancerSkins[defaultDancerSkin].name }}。选「新手」，我带你从选歌开始。</p>
        </div>
      </div>
      <div class="tour-actions">
        <button class="quiet" type="button" @click="chooseExperience('experienced')">老手</button>
        <button class="primary" type="button" autofocus @click="chooseExperience('new')">新手</button>
      </div>
    </dialog>
    <dialog ref="copyrightDialog" class="home-dialog copyright-dialog" aria-labelledby="copyright-heading">
      <h2 id="copyright-heading">版权声明</h2>
      <p>游戏代码 © 2026 Mario·王。</p>
      <section class="copyright-credits" aria-labelledby="copyright-credits-heading">
        <h3 id="copyright-credits-heading">协助者</h3>
        <div class="credit-links">
          <a href="https://xhslink.cn/o/9YTYKDwRZZN" target="_blank" rel="noopener noreferrer">
            <span class="credit-icon credit-xhs" aria-hidden="true">小红书</span>
            小红书
          </a>
          <a href="https://v.douyin.com/EM5XK21V-eU/" target="_blank" rel="noopener noreferrer">
            <svg class="credit-icon credit-douyin" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
              <path d="M14 5v10a4 4 0 1 1-4-4" fill="none" stroke="#25f4ee" stroke-width="2.5" stroke-linecap="round" transform="translate(-1 1)"/>
              <path d="M14 5v10a4 4 0 1 1-4-4m4-6c.6 2.7 2.5 4.3 5 4.5" fill="none" stroke="#fe2c55" stroke-width="2.5" stroke-linecap="round" transform="translate(1 0)"/>
              <path d="M14 5v10a4 4 0 1 1-4-4m4-6c.6 2.7 2.5 4.3 5 4.5" fill="none" stroke="#fff" stroke-width="2.5" stroke-linecap="round"/>
            </svg>
            抖音
          </a>
        </div>
      </section>
      <section class="copyright-credits" aria-labelledby="copyright-works-heading">
        <h3 id="copyright-works-heading">更多作品</h3>
        <div class="credit-links">
          <a class="credit-works-link" href="http://ylgy.tutouguai.cn/" target="_blank" rel="noopener noreferrer" title="英乐个语">
            <span class="credit-icon credit-works" aria-hidden="true">
              <svg viewBox="0 0 24 24" width="18" height="18" focusable="false">
                <rect x="2.5" y="7" width="19" height="10" rx="5" fill="none" stroke="currentColor" stroke-width="2"/>
                <path d="M7.5 10v4M5.5 12h4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
                <circle cx="16" cy="11" r="1.2" fill="currentColor"/>
                <circle cx="18.5" cy="13.5" r="1.2" fill="currentColor"/>
              </svg>
            </span>
            更多作品
            <span class="credit-tip" role="tooltip">英乐个语</span>
          </a>
        </div>
      </section>
      <form method="dialog" class="copyright-actions">
        <button class="primary" type="submit" autofocus>关闭</button>
      </form>
    </dialog>
  </main>
</template>

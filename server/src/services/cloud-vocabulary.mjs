import { randomUUID } from 'node:crypto'
import { RequestError } from '../lib/request-error.mjs'
import { wordLimit } from './vocabulary-excel.mjs'

const SESSION_TTL = 30 * 60 * 1000
const REQUEST_TIMEOUT = 20000
const PAGE_CONCURRENCY = 6

export const cloudProviders = [
  { key: 'kingsgame', label: '王者消消乐', origin: 'http://kingsgame.tutouguai.cn' },
  { key: 'ylgy', label: '英乐个语', origin: 'http://ylgy.tutouguai.cn' },
]

const sessions = new Map()

function providerFor(key) {
  const provider = cloudProviders.find(item => item.key === key)
  if (!provider) throw new RequestError(400, '请选择云端词库来源')
  return provider
}

function normalizeBaseUrl(value, provider) {
  const raw = (typeof value === 'string' && value.trim()) || provider.origin
  let url
  try {
    url = new URL(raw)
  } catch {
    throw new RequestError(400, '云端服务地址格式不正确')
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new RequestError(400, '云端服务地址必须以 http 或 https 开头')
  url.search = url.hash = ''
  url.pathname = url.pathname.replace(/\/+$/, '').replace(/\/api\/admin\/login$/, '')
  return url.href.replace(/\/$/, '')
}

async function cloudRequest(baseUrl, path, { method = 'GET', token, cookie, body } = {}) {
  const headers = { Accept: 'application/json' }
  if (body !== undefined) headers['Content-Type'] = 'application/json'
  if (token) headers.Authorization = `Bearer ${token}`
  if (cookie) headers.Cookie = cookie
  let response
  try {
    response = await fetch(baseUrl + path, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT),
    })
  } catch (error) {
    if (error?.name === 'TimeoutError') throw new RequestError(504, '连接云端服务超时，请稍后重试')
    throw new RequestError(502, '无法连接云端服务，请检查服务地址和网络')
  }
  const text = await response.text()
  let data = null
  try {
    data = text ? JSON.parse(text) : null
  } catch {
    data = null
  }
  if (!response.ok) {
    const message = typeof data?.message === 'string' && data.message.trim() ? data.message.trim() : `云端服务返回 ${response.status}`
    throw new RequestError(response.status === 401 || response.status === 403 ? 401 : 502, message)
  }
  return { data, response }
}

function authOf(session) {
  return session.token ? { token: session.token } : { cookie: session.cookie }
}

function readCookie(response) {
  const values = typeof response.headers.getSetCookie === 'function'
    ? response.headers.getSetCookie()
    : [response.headers.get('set-cookie')].filter(Boolean)
  return values.map(value => value.split(';')[0].trim()).filter(Boolean).join('; ')
}

function normalizeWord(word) {
  const english = typeof word?.en === 'string' ? word.en.trim() : ''
  const chinese = typeof word?.zh === 'string' ? word.zh.trim() : ''
  const part = typeof word?.pos === 'string' ? word.pos.trim().slice(0, 80) : ''
  if ((!/[a-z]/i.test(english.normalize('NFKD'))) || !chinese ||
    english.length > 255 || chinese.length > 255 ||
    /[\t\r\n]/.test(english) || /[\t\r\n]/.test(chinese)) return null
  return { english, chinese, part: part || null }
}

function categoryPaths(categories) {
  const byId = new Map(categories.map(category => [Number(category.id), category]))
  return id => {
    const names = []
    let category = byId.get(Number(id))
    while (category) {
      if (category.name) names.unshift(category.name)
      category = category.parentId == null ? null : byId.get(Number(category.parentId))
    }
    return names.join(' / ')
  }
}

function buildBanks(categories, wordsByCategory) {
  const pathOf = categoryPaths(categories)
  const banks = []
  let invalid = 0
  for (const [categoryId, rows] of wordsByCategory) {
    const words = []
    for (const row of rows) {
      const word = normalizeWord(row)
      if (word) words.push(word)
      else invalid += 1
    }
    if (!words.length) continue
    const name = pathOf(categoryId).slice(0, 80) || '未命名分类'
    banks.push({ name, words })
  }
  return { banks, invalid }
}

function splitLargeBanks(banks) {
  const result = []
  const usedNames = new Set()
  for (const bank of banks) {
    const chunks = []
    for (let offset = 0; offset < bank.words.length; offset += wordLimit) {
      chunks.push(bank.words.slice(offset, offset + wordLimit))
    }
    chunks.forEach((words, index) => {
      const suffix = chunks.length > 1 ? ` (${index + 1})` : ''
      const base = bank.name.slice(0, 80 - suffix.length)
      let name = base + suffix
      let serial = 2
      while (usedNames.has(name)) name = `${bank.name.slice(0, 75)} (${serial++})`
      usedNames.add(name)
      result.push({ name, words })
    })
  }
  return result
}

async function kingsgamePlayerLibraries(session) {
  const { data } = await cloudRequest(session.baseUrl, '/api/offline/libraries', authOf(session))
  const libraries = Array.isArray(data?.libraries) ? data.libraries : []
  const books = Array.isArray(data?.books) ? data.books : []
  return [...libraries.map(item => ({ ...item, id: Number(item.id) })),
    ...books.map(item => ({ ...item, id: `book:${item.id}` }))].map(item => ({
    id: item.id, name: String(item.name ?? ''), wordCount: Number(item.wordCount) || 0,
  }))
}

async function kingsgamePlayerLibrary(session, libraryId) {
  const path = typeof libraryId === 'string'
    ? `/api/offline/books/${libraryId.slice('book:'.length)}`
    : `/api/offline/libraries/${libraryId}`
  const { data } = await cloudRequest(session.baseUrl, path, authOf(session))
  const categories = Array.isArray(data?.categories) ? data.categories : []
  const rows = Array.isArray(data?.words) ? data.words : []
  const wordsByCategory = new Map()
  for (const word of rows) {
    const id = Number(word.categoryId)
    if (!wordsByCategory.has(id)) wordsByCategory.set(id, [])
    wordsByCategory.get(id).push(word)
  }
  return buildBanks(categories, wordsByCategory)
}

async function kingsgameLibraries(session) {
  if (session.player) return kingsgamePlayerLibraries(session)
  const { token } = authOf(session)
  const { data } = await cloudRequest(session.baseUrl, '/api/admin/libraries', { token })
  return (data?.libraries ?? []).map(library => ({
    id: Number(library.id), name: String(library.name ?? ''), wordCount: null,
  }))
}

async function kingsgameLibrary(session, libraryId) {
  if (session.player) return kingsgamePlayerLibrary(session, libraryId)
  const { token } = authOf(session)
  const { data } = await cloudRequest(session.baseUrl, `/api/admin/libraries/${libraryId}/categories`, { token })
  const categories = Array.isArray(data?.categories) ? data.categories : []
  if (!categories.length) throw new RequestError(409, '该云词库还没有分类，无法导入')
  const roots = categories.filter(category => category.parentId == null)
  const wordsByCategory = new Map()
  for (const root of roots) {
    const { data: wordData } = await cloudRequest(session.baseUrl, `/api/admin/categories/${root.id}/words`, { token })
    for (const word of wordData?.words ?? []) {
      const categoryId = Number(word.categoryId)
      if (!wordsByCategory.has(categoryId)) wordsByCategory.set(categoryId, [])
      wordsByCategory.get(categoryId).push(word)
    }
  }
  return buildBanks(categories, wordsByCategory)
}

async function ylgyLibraries(session) {
  const { cookie } = authOf(session)
  const { data } = await cloudRequest(session.baseUrl, '/api/admin/cloud-libraries', { cookie })
  return (Array.isArray(data) ? data : []).map(library => ({
    id: Number(library.id), name: String(library.name ?? ''), wordCount: Number(library.wordCount) || 0,
  }))
}

async function ylgyLibrary(session, libraryId) {
  const { cookie } = authOf(session)
  const base = `/api/admin/cloud-libraries/${libraryId}`
  const [{ data: categoryData }, { data: firstPage }] = await Promise.all([
    cloudRequest(session.baseUrl, `${base}/categories`, { cookie }),
    cloudRequest(session.baseUrl, `${base}/words?page=1`, { cookie }),
  ])
  const categories = Array.isArray(categoryData?.categories) ? categoryData.categories : []
  const total = Number(firstPage?.total) || 0
  if (!total) throw new RequestError(409, '该云词库还没有单词，无法导入')
  const pageSize = Number(firstPage?.pageSize) || 25
  const pageCount = Math.max(1, Math.ceil(total / pageSize))
  const rows = Array.isArray(firstPage?.words) ? [...firstPage.words] : []
  for (let start = 2; start <= pageCount; start += PAGE_CONCURRENCY) {
    const pages = []
    for (let page = start; page < start + PAGE_CONCURRENCY && page <= pageCount; page += 1) pages.push(page)
    const results = await Promise.all(pages.map(page => cloudRequest(session.baseUrl, `${base}/words?page=${page}`, { cookie })))
    for (const { data } of results) rows.push(...(Array.isArray(data?.words) ? data.words : []))
  }
  const wordsByCategory = new Map()
  for (const word of rows) {
    const categoryId = Number(word.categoryId)
    if (!wordsByCategory.has(categoryId)) wordsByCategory.set(categoryId, [])
    wordsByCategory.get(categoryId).push(word)
  }
  return buildBanks(categories, wordsByCategory)
}

function requireSession(sessionId) {
  const session = sessions.get(sessionId)
  if (!session || session.expiresAt < Date.now()) {
    sessions.delete(sessionId)
    throw new RequestError(401, '云端登录已过期，请重新登录')
  }
  return session
}

export async function createCloudSession(providerKey, { baseUrl, username, password } = {}) {
  const provider = providerFor(providerKey)
  const account = typeof username === 'string' ? username.trim() : ''
  if (!account || account.length > 64) throw new RequestError(400, '请输入云端账号')
  if (typeof password !== 'string' || !password) throw new RequestError(400, '请输入云端密码')
  const base = normalizeBaseUrl(baseUrl, provider)
  let session
  if (providerKey === 'kingsgame') {
    const { data } = await cloudRequest(base, '/api/admin/login', { method: 'POST', body: { username: account, password } })
    if (!data?.token) throw new RequestError(502, '云端登录响应异常，请检查账号权限')
    // This login endpoint returns a player token for ordinary accounts.
    const player = Boolean(data.role && data.role !== 'admin' && data.role !== 'manager')
    session = { token: player ? data.personalToken || data.token : data.token, player }
  } else {
    const { response } = await cloudRequest(base, '/api/admin/login', { method: 'POST', body: { username: account, password } })
    const cookie = readCookie(response)
    if (!cookie) throw new RequestError(502, '云端登录失败：服务端没有返回会话凭据')
    session = { cookie }
  }
  for (const [id, item] of sessions) {
    if (item.expiresAt < Date.now()) sessions.delete(id)
  }
  const id = randomUUID()
  sessions.set(id, { ...session, id, provider: providerKey, baseUrl: base, username: account, expiresAt: Date.now() + SESSION_TTL })
  try {
    const libraries = await listCloudLibraries(id)
    return { sessionId: id, username: account, provider: providerKey, label: provider.label, libraries }
  } catch (error) {
    sessions.delete(id)
    throw error
  }
}

export function closeCloudSession(sessionId) {
  sessions.delete(sessionId)
}

export async function listCloudLibraries(sessionId) {
  const session = requireSession(sessionId)
  return session.provider === 'ylgy' ? ylgyLibraries(session) : kingsgameLibraries(session)
}

export async function loadCloudLibrary(sessionId, libraryId) {
  const session = requireSession(sessionId)
  const isBook = session.player && typeof libraryId === 'string' && /^book:[1-9]\d*$/.test(libraryId)
  const id = isBook ? libraryId : Number(libraryId)
  if (!isBook && (!Number.isInteger(id) || id <= 0)) throw new RequestError(400, '请选择云端词库')
  const libraries = await listCloudLibraries(sessionId)
  const library = libraries.find(item => item.id === id)
  if (!library) throw new RequestError(404, '找不到该云词库')
  const loaded = session.provider === 'ylgy' ? await ylgyLibrary(session, id) : await kingsgameLibrary(session, id)
  return { name: library.name.slice(0, 80) || '云端词库', ...loaded, banks: splitLargeBanks(loaded.banks) }
}

import { fileURLToPath } from 'node:url'
import { Router } from 'express'
import { requireLocalManagement } from '../middleware/local-management.mjs'
import { pool } from '../db/index.mjs'
import { RequestError } from '../lib/request-error.mjs'
import { readLibraryWorkbook, readVocabularyWorkbook, uploadWorkbook, wordLimit } from '../services/vocabulary-excel.mjs'
import { closeCloudSession, createCloudSession, loadCloudLibrary } from '../services/cloud-vocabulary.mjs'

const template = fileURLToPath(new URL('../../assets/vocabulary-template.xlsx', import.meta.url))

function requireId(value) {
  if (!/^[1-9]\d{0,9}$/.test(value) || Number(value) > 4294967295) throw new RequestError(404, '找不到该词库或子分类')
  return Number(value)
}

function requireName(value) {
  const name = typeof value === 'string' ? value.trim() : ''
  if (!name || name.length > 80) throw new RequestError(400, '名称须为 1–80 个字符')
  return name
}

const wordKey = ({ english, chinese }) => JSON.stringify([english, chinese])

function requireWord(row, preserveText = false) {
  const english = typeof row?.english === 'string' ? row.english.trim() : ''
  const chinese = typeof row?.chinese === 'string' ? row.chinese.trim() : ''
  const part = typeof row?.part === 'string' ? row.part : null
  if ((preserveText ? !english : !/[a-z]/i.test(english.normalize('NFKD'))) || !chinese ||
    english.length > 255 || chinese.length > 255 || (part?.length ?? 0) > 80 ||
    (!preserveText && (/[\t\r\n]/.test(english) || /[\t\r\n]/.test(chinese)))) {
    throw new RequestError(400, `${row?.label ?? '词汇'}无效，请填写英文和中文释义，每项最多 255 字`)
  }
  return { english: preserveText ? row.english : english, chinese: preserveText ? row.chinese : chinese, part }
}

async function findBank(executor, id) {
  const [[bank]] = await executor.execute(
    'SELECT id, library_id AS libraryId, name FROM rhythm_custom_banks WHERE id = ?', [id],
  )
  if (!bank) throw new RequestError(404, '找不到该子分类')
  return bank
}

async function readWords(executor, bank) {
  const [words] = await executor.execute('SELECT id, english, chinese, part FROM rhythm_custom_words WHERE bank_id = ? ORDER BY id', [bank])
  return words
}

async function changeWords(request, work) {
  const id = requireId(request.params.id)
  const connection = await pool.getConnection()
  try {
    await connection.beginTransaction()
    await findBank(connection, id)
    const result = await work(connection, id, await readWords(connection, id))
    const words = await readWords(connection, id)
    await connection.commit()
    return { ...result, words }
  } catch (error) {
    await connection.rollback()
    throw error
  } finally {
    connection.release()
  }
}

async function insertWords(connection, id, current, incoming) {
  const existing = new Set(current.map(wordKey))
  const added = []
  for (const word of incoming) {
    const key = wordKey(word)
    if (existing.has(key)) continue
    existing.add(key)
    added.push([id, word.english, word.chinese, word.part])
  }
  if (current.length + added.length > wordLimit) throw new RequestError(400, `每个子分类最多保存 ${wordLimit} 个词`)
  for (let offset = 0; offset < added.length; offset += 200) {
    await connection.query('INSERT INTO rhythm_custom_words (bank_id, english, chinese, part) VALUES ?', [added.slice(offset, offset + 200)])
  }
  return { added: added.length, skipped: incoming.length - added.length }
}

function appendWords(request, incoming) {
  return changeWords(request, (connection, id, current) => insertWords(connection, id, current, incoming))
}

async function insertCloudWords(connection, bankId, incoming) {
  const [current] = await connection.execute('SELECT english, chinese FROM rhythm_custom_words WHERE bank_id = ?', [bankId])
  const existing = new Set(current.map(wordKey))
  const capacity = Math.max(0, wordLimit - current.length)
  const rows = []
  let skipped = 0
  for (const word of incoming) {
    const key = wordKey(word)
    if (existing.has(key)) {
      skipped += 1
      continue
    }
    existing.add(key)
    if (rows.length >= capacity) {
      skipped += 1
      continue
    }
    rows.push([bankId, word.english, word.chinese, word.part])
  }
  for (let offset = 0; offset < rows.length; offset += 200) {
    await connection.query('INSERT INTO rhythm_custom_words (bank_id, english, chinese, part) VALUES ?', [rows.slice(offset, offset + 200)])
  }
  return { added: rows.length, skipped }
}

async function deleteCategory(id, related, category, missing) {
  const connection = await pool.getConnection()
  try {
    await connection.beginTransaction()
    for (const statement of related) await connection.execute(statement, [id])
    const [result] = await connection.execute(category, [id])
    if (!result.affectedRows) throw new RequestError(404, missing)
    await connection.commit()
  } catch (error) {
    await connection.rollback()
    throw error
  } finally {
    connection.release()
  }
}

async function customGameBanks() {
  const [banks] = await pool.execute(
    `SELECT b.id, b.name, l.id AS libraryId, l.name AS libraryName, COUNT(w.id) AS wordCount
     FROM rhythm_custom_banks b JOIN rhythm_custom_libraries l ON l.id = b.library_id
     JOIN rhythm_custom_words w ON w.bank_id = b.id
     GROUP BY l.id, l.name, b.id, b.name ORDER BY l.id, b.id`,
  )
  return banks.map(bank => ({ ...bank, id: -bank.id }))
}

async function customGameWords(value) {
  const rows = await readWords(pool, requireId(value))
  if (!rows.length) throw new RequestError(404, '找不到可练习的词汇')
  return rows
}

export const vocabularyRoutes = Router()

vocabularyRoutes.get('/word-banks', async (_request, response) => response.json(await customGameBanks()))
vocabularyRoutes.get('/word-banks/:id/words', async (request, response) => {
  if (!request.params.id.startsWith('-')) throw new RequestError(404, '找不到该子分类')
  response.json(await customGameWords(request.params.id.slice(1)))
})

vocabularyRoutes.use('/vocabulary', requireLocalManagement)

vocabularyRoutes.get('/vocabulary/template', (_request, response) => {
  response.download(template, '自定义词库导入模板.xlsx')
})

vocabularyRoutes.post('/vocabulary/cloud/login', async (request, response) => {
  response.json(await createCloudSession(request.body?.provider, request.body))
})

vocabularyRoutes.post('/vocabulary/cloud/logout', (request, response) => {
  closeCloudSession(request.body?.sessionId)
  response.sendStatus(204)
})

vocabularyRoutes.post('/vocabulary/cloud/import', async (request, response) => {
  const cloud = await loadCloudLibrary(request.body?.sessionId, request.body?.libraryId)
  if (!cloud.banks.length) throw new RequestError(409, '该云词库没有可导入的单词')
  const connection = await pool.getConnection()
  try {
    await connection.beginTransaction()
    const [[library]] = await connection.execute('SELECT id FROM rhythm_custom_libraries WHERE name = ? ORDER BY owner_id, id LIMIT 1', [cloud.name])
    let libraryId = library?.id
    if (!libraryId) {
      const [result] = await connection.execute('INSERT INTO rhythm_custom_libraries (name) VALUES (?)', [cloud.name])
      libraryId = result.insertId
    }
    let added = 0
    let skipped = 0
    for (const bank of cloud.banks) {
      const [[existing]] = await connection.execute('SELECT id FROM rhythm_custom_banks WHERE library_id = ? AND name = ?', [libraryId, bank.name])
      let bankId = existing?.id
      if (!bankId) {
        const [result] = await connection.execute('INSERT INTO rhythm_custom_banks (library_id, name) VALUES (?, ?)', [libraryId, bank.name])
        bankId = result.insertId
      }
      const counts = await insertCloudWords(connection, bankId, bank.words)
      added += counts.added
      skipped += counts.skipped
    }
    await connection.commit()
    response.json({ libraryId, name: cloud.name, banks: cloud.banks.length, added, skipped, invalid: cloud.invalid })
  } catch (error) {
    await connection.rollback()
    throw error
  } finally {
    connection.release()
  }
})

vocabularyRoutes.get('/vocabulary/libraries', async (request, response) => {
  const [[libraries], [banks]] = await Promise.all([
    pool.execute('SELECT id, name FROM rhythm_custom_libraries ORDER BY id'),
    pool.execute(`SELECT b.id, b.library_id AS libraryId, b.name, COUNT(w.id) AS wordCount FROM rhythm_custom_banks b
      JOIN rhythm_custom_libraries l ON l.id = b.library_id LEFT JOIN rhythm_custom_words w ON w.bank_id = b.id
      GROUP BY b.id, b.library_id, b.name ORDER BY b.id`),
  ])
  response.json(libraries.map(library => ({ ...library, banks: banks.filter(bank => bank.libraryId === library.id) })))
})

vocabularyRoutes.post('/vocabulary/libraries', async (request, response) => {
  const name = requireName(request.body?.name)
  try {
    const [result] = await pool.execute('INSERT INTO rhythm_custom_libraries (name) VALUES (?)', [name])
    response.status(201).json({ id: result.insertId, name, banks: [] })
  } catch (error) {
    if (error.code === 'ER_DUP_ENTRY') throw new RequestError(409, '你的词库里已有同名词库')
    throw error
  }
})

vocabularyRoutes.post('/vocabulary/import', uploadWorkbook, async (request, response) => {
  const workbook = readLibraryWorkbook(request.file)
  const name = requireName(workbook.name)
  const banks = workbook.banks.map(bank => ({ name: requireName(bank.name), words: bank.words.map(word => requireWord(word, true)) }))
  const connection = await pool.getConnection()
  try {
    await connection.beginTransaction()
    const [[library]] = connection.execute('SELECT id FROM rhythm_custom_libraries WHERE name = ? ORDER BY owner_id, id LIMIT 1', [name])
    const libraryId = library?.id ?? connection.execute('INSERT INTO rhythm_custom_libraries (name) VALUES (?)', [name])[0].insertId
    let added = 0
    let skipped = 0
    for (const bank of banks) {
      const [[existing]] = connection.execute('SELECT id FROM rhythm_custom_banks WHERE library_id = ? AND name = ?', [libraryId, bank.name])
      const bankId = existing?.id ?? connection.execute('INSERT INTO rhythm_custom_banks (library_id, name) VALUES (?, ?)', [libraryId, bank.name])[0].insertId
      const counts = await insertWords(connection, bankId, await readWords(connection, bankId), bank.words)
      added += counts.added
      skipped += counts.skipped
    }
    await connection.commit()
    response.json({ libraryId, name, banks: banks.length, added, skipped })
  } catch (error) {
    await connection.rollback()
    throw error
  } finally {
    connection.release()
  }
})

vocabularyRoutes.post('/vocabulary/libraries/:id/banks', async (request, response) => {
  const libraryId = requireId(request.params.id)
  const name = requireName(request.body?.name)
  try {
    const [result] = await pool.execute(`INSERT INTO rhythm_custom_banks (library_id, name)
      SELECT id, ? FROM rhythm_custom_libraries WHERE id = ?`, [name, libraryId])
    if (!result.affectedRows) throw new RequestError(404, '找不到该词库')
    response.status(201).json({ id: result.insertId, libraryId, name, wordCount: 0 })
  } catch (error) {
    if (error.code === 'ER_DUP_ENTRY') throw new RequestError(409, '该词库已有同名子分类')
    throw error
  }
})

vocabularyRoutes.delete('/vocabulary/libraries/:id', async (request, response) => {
  await deleteCategory(requireId(request.params.id), [
    'DELETE FROM rhythm_custom_words WHERE bank_id IN (SELECT id FROM rhythm_custom_banks WHERE library_id = ?)',
    'DELETE FROM rhythm_custom_banks WHERE library_id = ?',
  ], 'DELETE FROM rhythm_custom_libraries WHERE id = ?', '找不到该词库')
  response.sendStatus(204)
})

vocabularyRoutes.delete('/vocabulary/banks/:id', async (request, response) => {
  await deleteCategory(requireId(request.params.id), [
    'DELETE FROM rhythm_custom_words WHERE bank_id = ?',
  ], 'DELETE FROM rhythm_custom_banks WHERE id = ?', '找不到该子分类')
  response.sendStatus(204)
})

vocabularyRoutes.get('/vocabulary/banks/:id', async (request, response) => {
  const bank = await findBank(pool, requireId(request.params.id))
  response.json({ ...bank, words: await readWords(pool, bank.id) })
})

vocabularyRoutes.post('/vocabulary/banks/:id/words', async (request, response) => {
  response.json(await appendWords(request, [requireWord(request.body)]))
})

vocabularyRoutes.post('/vocabulary/banks/:id/import', uploadWorkbook, async (request, response) => {
  await findBank(pool, requireId(request.params.id))
  const words = await readVocabularyWorkbook(request.file)
  response.json(await appendWords(request, words.map(requireWord)))
})

vocabularyRoutes.patch('/vocabulary/banks/:id/words/:wordId', async (request, response) => {
  const word = requireWord(request.body)
  const wordId = requireId(request.params.wordId)
  response.json(await changeWords(request, async (connection, id, current) => {
    if (!current.some(item => item.id === wordId)) throw new RequestError(404, '找不到该词汇')
    if (current.some(item => item.id !== wordId && wordKey(item) === wordKey(word))) throw new RequestError(409, '该词汇已存在')
    await connection.execute('UPDATE rhythm_custom_words SET english = ?, chinese = ? WHERE bank_id = ? AND id = ?', [word.english, word.chinese, id, wordId])
  }))
})

vocabularyRoutes.delete('/vocabulary/banks/:id/words/:wordId', async (request, response) => {
  const wordId = requireId(request.params.wordId)
  response.json(await changeWords(request, async (connection, id) => {
    const [result] = await connection.execute('DELETE FROM rhythm_custom_words WHERE bank_id = ? AND id = ?', [id, wordId])
    if (!result.affectedRows) throw new RequestError(404, '找不到该词汇')
  }))
})

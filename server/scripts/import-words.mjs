import mysql from 'mysql2/promise'
import { pool } from '../src/db/index.mjs'

const bankDefinitions = [
  ['primary', '三年级'], ['primary', '四年级'], ['primary', '五年级'],
  ['middle', '初一'], ['middle', '初二'], ['middle', '初三'],
  ['high', '高一'], ['high', '高二'], ['high', '高三'],
  ['ielts', '核心词汇'], ['toefl', '核心词汇'], ['toeic', '核心词汇'],
]

let source
let target
try {
  const { SOURCE_DB_HOST, SOURCE_DB_PORT, SOURCE_DB_NAME, SOURCE_DB_USER, SOURCE_DB_PASSWORD } = process.env
  if (!SOURCE_DB_HOST || !SOURCE_DB_NAME || !SOURCE_DB_USER || !SOURCE_DB_PASSWORD) {
    throw new Error('请通过 SOURCE_DB_* 环境变量提供源库配置')
  }
  source = await mysql.createConnection({
    host: SOURCE_DB_HOST, port: Number(SOURCE_DB_PORT || 3306),
    database: SOURCE_DB_NAME, user: SOURCE_DB_USER, password: SOURCE_DB_PASSWORD,
    connectTimeout: 5000,
  })
  const [rows] = await source.execute(
    `SELECT l.id AS bank_id, l.section, l.name, v.id AS word_id, v.english, v.chinese, v.part
      FROM vocabulary_libraries l JOIN vocabulary v ON v.library_id = l.id
      WHERE ${bankDefinitions.map(() => '(l.section = ? AND l.name = ?)').join(' OR ')}
      ORDER BY l.id, v.id`, bankDefinitions.flat(),
  )
  const banks = bankDefinitions.map(([section, name], sortOrder) => {
    const words = rows.filter(row => row.section === section && row.name === name)
    if (!words.length || new Set(words.map(word => word.bank_id)).size !== 1) {
      throw new Error(`源库分类缺失、为空或重名：${section} / ${name}`)
    }
    return { id: words[0].bank_id, section, name, sortOrder, words }
  })

  target = await pool.getConnection()
  await target.beginTransaction()
  for (const bank of banks) {
    await target.execute(
      `INSERT INTO rhythm_word_banks (id, section, name, sort_order) VALUES (?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET section = excluded.section, name = excluded.name, sort_order = excluded.sort_order`,
      [bank.id, bank.section, bank.name, bank.sortOrder],
    )
    for (let offset = 0; offset < bank.words.length; offset += 250) {
      const batch = bank.words.slice(offset, offset + 250)
        .map(row => [row.word_id, bank.id, row.english, row.chinese, row.part])
      await target.query(
        `INSERT INTO rhythm_words (id, bank_id, english, chinese, part) VALUES ?
         ON CONFLICT(id) DO UPDATE SET bank_id = excluded.bank_id, english = excluded.english, chinese = excluded.chinese, part = excluded.part`,
        [batch],
      )
    }
  }
  await target.commit()
  console.log(JSON.stringify(banks.map(({ section, name, words }) => ({ section, name, count: words.length }))))
} catch (error) {
  if (target) await target.rollback()
  console.error('词库导入失败', error.code || error.message)
  process.exitCode = 1
} finally {
  target?.release()
  await Promise.all([pool.end(), source?.end()])
}

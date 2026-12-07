import mysql from 'mysql2/promise'
import { databasePath, pool } from '../src/db/index.mjs'

const tables = [
  'rhythm_songs', 'rhythm_chart_versions', 'rhythm_word_banks', 'rhythm_words',
  'rhythm_users', 'rhythm_custom_libraries', 'rhythm_dancer_preferences',
  'rhythm_custom_banks', 'rhythm_custom_words',
]

let source
let target
try {
  const { DB_HOST, DB_PORT, DB_USER, DB_PASSWORD, DB_NAME } = process.env
  if (!DB_HOST || !DB_USER || !DB_NAME) throw new Error('请先在 server/.env 填写旧 MySQL 的 DB_* 配置')
  source = await mysql.createConnection({
    host: DB_HOST, port: Number(DB_PORT || 3306), user: DB_USER, password: DB_PASSWORD,
    database: DB_NAME, dateStrings: true, jsonStrings: true, connectTimeout: 6000,
  })
  await source.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ')
  await source.query('START TRANSACTION READ ONLY, WITH CONSISTENT SNAPSHOT')
  target = await pool.getConnection()
  await target.beginTransaction()
  for (const table of tables) {
    const [[{ count }]] = target.query(`SELECT COUNT(*) AS count FROM ${table}`)
    if (count) throw new Error('本地数据库已有数据。请将 RHYTHM_SQLITE_PATH 指向新的文件后再迁移')
  }

  const counts = {}
  for (const table of tables) {
    const [rows, fields] = await source.query(`SELECT * FROM ${table}`)
    const columns = fields.map(field => field.name)
    if (columns.some(column => !/^[a-z_]+$/.test(column))) throw new Error(`字段格式不兼容 ${table}`)
    for (let offset = 0; offset < rows.length; offset += 200) {
      const batch = rows.slice(offset, offset + 200).map(row => columns.map(column => row[column]))
      target.execute(`INSERT INTO ${table} (${columns.join(', ')}) VALUES ?`, [batch])
    }
    const [[{ count }]] = target.query(`SELECT COUNT(*) AS count FROM ${table}`)
    if (count !== rows.length) throw new Error(`迁移行数不一致 ${table}`)
    counts[table] = count
  }
  await source.rollback()
  await target.commit()
  console.log(JSON.stringify({ databasePath, counts }, null, 2))
} catch (error) {
  await target?.rollback()
  console.error('数据库迁移失败', error.code || error.message)
  process.exitCode = 1
} finally {
  target?.release()
  await Promise.all([pool.end(), source?.end()])
}

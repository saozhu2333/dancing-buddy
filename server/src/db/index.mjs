import { existsSync, mkdirSync, readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { loadEnvFile } from 'node:process'
import { fileURLToPath } from 'node:url'
import { DatabaseSync } from 'node:sqlite'
import { seedVocabulary } from './seed-vocabulary.mjs'
import { seedBuiltinSongs } from './seed-builtin-songs.mjs'

const envFile = fileURLToPath(new URL('../../.env', import.meta.url))
if (existsSync(envFile)) loadEnvFile(envFile)

export const databasePath = resolve(process.env.RHYTHM_SQLITE_PATH || fileURLToPath(new URL('../../data/rhythm.sqlite', import.meta.url)))
mkdirSync(dirname(databasePath), { recursive: true })
const db = new DatabaseSync(databasePath)
db.exec('PRAGMA busy_timeout = 5000; PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;')
db.exec(readFileSync(new URL('../../sqlite.sql', import.meta.url), 'utf8'))
db.exec('BEGIN IMMEDIATE')
try {
  if (!db.prepare('PRAGMA table_info(rhythm_custom_words)').all().some(column => column.name === 'part')) {
    db.exec('ALTER TABLE rhythm_custom_words ADD COLUMN part TEXT')
  }
  seedVocabulary(db)
  seedBuiltinSongs(db)
  db.exec('COMMIT')
} catch (error) {
  db.exec('ROLLBACK')
  throw error
}

function execute(sql, values = []) {
  if (/\bVALUES\s+\?/i.test(sql)) {
    const rows = values[0]
    sql = sql.replace(/\bVALUES\s+\?/i, `VALUES ${rows.map(row => `(${row.map(() => '?').join(',')})`).join(',')}`)
    values = rows.flat()
  }
  try {
    const statement = db.prepare(sql)
    if (/^\s*SELECT\b/i.test(sql)) return [statement.all(...values)]
    const result = statement.run(...values)
    return [{ insertId: Number(result.lastInsertRowid), affectedRows: result.changes }]
  } catch (error) {
    if ([1555, 2067].includes(error.errcode)) error.code = 'ER_DUP_ENTRY'
    throw error
  }
}

// Hold the database queue for the full duration of each multi-statement transaction.
let busy = Promise.resolve()
function acquire() {
  const previous = busy
  let release
  busy = new Promise(resolve => { release = resolve })
  return previous.then(() => release)
}

async function queued(sql, values) {
  const release = await acquire()
  try { return execute(sql, values) } finally { release() }
}

export const pool = {
  execute: queued,
  query: queued,
  async getConnection() {
    const release = await acquire()
    return {
      execute, query: execute,
      beginTransaction: () => db.exec('BEGIN IMMEDIATE'),
      commit: () => db.exec('COMMIT'),
      rollback: () => { if (db.isTransaction) db.exec('ROLLBACK') },
      release,
    }
  },
  async end() { await busy; db.close() },
}

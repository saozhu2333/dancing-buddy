import { databasePath, pool } from '../src/db/index.mjs'

await pool.end()
console.log(`本地数据库已就绪 ${databasePath}`)

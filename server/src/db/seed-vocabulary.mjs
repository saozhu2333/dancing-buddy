import { existsSync, readFileSync } from 'node:fs'

const seedFile = new URL('../../assets/primary-vocabulary.json', import.meta.url)
const seedName = 'portable-primary-vocabulary-v1'

// Called inside the database startup transaction so data and the seed marker commit together.
export function seedVocabulary(db) {
  if (!existsSync(seedFile)) return
  db.exec('CREATE TABLE IF NOT EXISTS rhythm_local_seeds (name TEXT PRIMARY KEY)')
  if (db.prepare('SELECT 1 FROM rhythm_local_seeds WHERE name = ?').get(seedName)) return

  const { name, banks } = JSON.parse(readFileSync(seedFile, 'utf8'))
  const library = db.prepare('SELECT id FROM rhythm_custom_libraries WHERE name = ? ORDER BY owner_id, id LIMIT 1').get(name)
  const libraryId = library?.id ?? db.prepare('INSERT INTO rhythm_custom_libraries (name) VALUES (?)').run(name).lastInsertRowid
  const findBank = db.prepare('SELECT id FROM rhythm_custom_banks WHERE library_id = ? AND name = ?')
  const createBank = db.prepare('INSERT INTO rhythm_custom_banks (library_id, name) VALUES (?, ?)')
  const hasWords = db.prepare('SELECT 1 FROM rhythm_custom_words WHERE bank_id = ? LIMIT 1')
  const insertWord = db.prepare('INSERT INTO rhythm_custom_words (bank_id, english, chinese, part) VALUES (?, ?, ?, ?)')

  for (const bank of banks) {
    const existing = findBank.get(libraryId, bank.name)
    const bankId = existing?.id ?? createBank.run(libraryId, bank.name).lastInsertRowid
    if (hasWords.get(bankId)) continue
    for (const { english, chinese, part } of bank.words) insertWord.run(bankId, english, chinese, part)
  }
  db.prepare('INSERT INTO rhythm_local_seeds (name) VALUES (?)').run(seedName)
}

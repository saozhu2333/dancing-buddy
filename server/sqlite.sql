CREATE TABLE IF NOT EXISTS rhythm_songs (
  id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT NOT NULL, artist TEXT NOT NULL,
  audio_key TEXT NOT NULL UNIQUE, duration_ms INTEGER NOT NULL, bpm INTEGER NOT NULL,
  offset_ms INTEGER NOT NULL DEFAULT 0, theme TEXT NOT NULL DEFAULT 'violet',
  draft TEXT, published_version INTEGER, is_live INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS rhythm_songs_live ON rhythm_songs(is_live, id);
CREATE TABLE IF NOT EXISTS rhythm_chart_versions (
  song_id INTEGER NOT NULL REFERENCES rhythm_songs(id), version INTEGER NOT NULL,
  chart TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY (song_id, version)
);
CREATE TABLE IF NOT EXISTS rhythm_word_banks (
  id INTEGER PRIMARY KEY, section TEXT NOT NULL, name TEXT NOT NULL, sort_order INTEGER NOT NULL, UNIQUE(section, name)
);
CREATE TABLE IF NOT EXISTS rhythm_words (
  id INTEGER PRIMARY KEY, bank_id INTEGER NOT NULL REFERENCES rhythm_word_banks(id),
  english TEXT NOT NULL, chinese TEXT NOT NULL, part TEXT
);
CREATE INDEX IF NOT EXISTS rhythm_words_bank ON rhythm_words(bank_id, id);
CREATE TABLE IF NOT EXISTS rhythm_users (
  id INTEGER PRIMARY KEY AUTOINCREMENT, username TEXT NOT NULL UNIQUE, password_hash TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS rhythm_custom_libraries (
  id INTEGER PRIMARY KEY AUTOINCREMENT, owner_id INTEGER NOT NULL DEFAULT 0, name TEXT COLLATE NOCASE NOT NULL,
  UNIQUE(owner_id, name)
);
CREATE TABLE IF NOT EXISTS rhythm_dancer_preferences (owner_id INTEGER PRIMARY KEY, skin_id TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS rhythm_custom_banks (
  id INTEGER PRIMARY KEY AUTOINCREMENT, library_id INTEGER NOT NULL REFERENCES rhythm_custom_libraries(id),
  name TEXT COLLATE NOCASE NOT NULL, revision INTEGER NOT NULL DEFAULT 0, UNIQUE(library_id, name)
);
CREATE TABLE IF NOT EXISTS rhythm_custom_words (
  id INTEGER PRIMARY KEY AUTOINCREMENT, bank_id INTEGER NOT NULL REFERENCES rhythm_custom_banks(id),
  english TEXT NOT NULL, chinese TEXT NOT NULL, part TEXT
);
CREATE INDEX IF NOT EXISTS rhythm_custom_words_bank ON rhythm_custom_words(bank_id, id);

import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';
import { config } from './config.js';

fs.mkdirSync(config.dataDir, { recursive: true });
fs.mkdirSync(path.join(config.dataDir, 'uploads'), { recursive: true });

export const db = new Database(path.join(config.dataDir, 'livepoll.db'));
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');
db.pragma('busy_timeout = 5000');

const migrations = [
  `
  CREATE TABLE users (
    id INTEGER PRIMARY KEY,
    email TEXT NOT NULL UNIQUE COLLATE NOCASE,
    name TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'presenter' CHECK (role IN ('admin','presenter')),
    locale TEXT NOT NULL DEFAULT 'nl',
    created_at INTEGER NOT NULL
  );
  CREATE TABLE sessions (
    token_hash TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires_at INTEGER NOT NULL,
    created_at INTEGER NOT NULL
  );
  CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
  CREATE TABLE themes (
    id TEXT PRIMARY KEY,
    owner_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    config TEXT NOT NULL,
    created_at INTEGER NOT NULL
  );
  CREATE TABLE presentations (
    id TEXT PRIMARY KEY,
    owner_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    theme_id TEXT NOT NULL,
    language TEXT NOT NULL DEFAULT 'nl',
    settings TEXT NOT NULL DEFAULT '{}',
    join_code TEXT UNIQUE,
    live_state TEXT,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  );
  CREATE TABLE slides (
    id TEXT PRIMARY KEY,
    presentation_id TEXT NOT NULL REFERENCES presentations(id) ON DELETE CASCADE,
    position INTEGER NOT NULL,
    type TEXT NOT NULL,
    data TEXT NOT NULL
  );
  CREATE INDEX slides_pres ON slides(presentation_id, position);
  CREATE TABLE participants (
    id INTEGER PRIMARY KEY,
    presentation_id TEXT NOT NULL REFERENCES presentations(id) ON DELETE CASCADE,
    token_hash TEXT NOT NULL UNIQUE,
    created_at INTEGER NOT NULL
  );
  CREATE TABLE responses (
    id INTEGER PRIMARY KEY,
    slide_id TEXT NOT NULL REFERENCES slides(id) ON DELETE CASCADE,
    participant_id INTEGER NOT NULL REFERENCES participants(id) ON DELETE CASCADE,
    value TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'approved' CHECK (status IN ('pending','approved','hidden')),
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    UNIQUE (slide_id, participant_id)
  );
  CREATE INDEX responses_slide ON responses(slide_id);
  `,
  `
  ALTER TABLE users ADD COLUMN avatar TEXT;
  ALTER TABLE users ADD COLUMN job_title TEXT NOT NULL DEFAULT '';
  -- Engels werd de standaardtaal; bestaande gebruikers volgen dat, tenzij een beheerder expliciet een standaardtaal koos.
  UPDATE users SET locale = 'en' WHERE NOT EXISTS (SELECT 1 FROM settings WHERE key = 'defaultLanguage');
  `,
  // 3: sessies. Elke keer dat een presentatie opnieuw gegeven wordt, gaan de resultaten naar het archief (runs).
  `
  ALTER TABLE presentations ADD COLUMN session_no INTEGER NOT NULL DEFAULT 1;
  ALTER TABLE participants ADD COLUMN session_no INTEGER NOT NULL DEFAULT 1;
  ALTER TABLE participants ADD COLUMN joined_at INTEGER;
  CREATE TABLE runs (
    id INTEGER PRIMARY KEY,
    presentation_id TEXT NOT NULL REFERENCES presentations(id) ON DELETE CASCADE,
    number INTEGER NOT NULL,
    name TEXT NOT NULL DEFAULT '',
    started_at INTEGER NOT NULL,
    ended_at INTEGER NOT NULL,
    participant_count INTEGER NOT NULL DEFAULT 0,
    response_count INTEGER NOT NULL DEFAULT 0,
    snapshot TEXT NOT NULL
  );
  CREATE INDEX runs_pres ON runs(presentation_id, number);
  `,
  // 4: een tijdelijk wachtwoord (aangemaakt of gereset door een beheerder) moet bij de eerste login gewijzigd worden.
  `
  ALTER TABLE users ADD COLUMN must_change_password INTEGER NOT NULL DEFAULT 0;
  `,
  // 5: resultaten van loadtests (tools/loadtest.mjs), te zien op de pagina Serverstatus.
  `
  CREATE TABLE loadtests (
    id INTEGER PRIMARY KEY,
    user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    summary TEXT NOT NULL,
    created_at INTEGER NOT NULL
  );
  `,
];

const version = db.pragma('user_version', { simple: true });
for (let i = version; i < migrations.length; i++) {
  db.transaction(() => {
    db.exec(migrations[i]);
    db.pragma(`user_version = ${i + 1}`);
  })();
}

export const now = () => Date.now();
export const parseJson = (s, fallback) => {
  try { return s ? JSON.parse(s) : fallback; } catch { return fallback; }
};

export function getSetting(key, fallback) {
  const row = db.prepare('SELECT value FROM settings WHERE key = ?').get(key);
  return row ? parseJson(row.value, fallback) : fallback;
}
export const defaultLanguage = () => getSetting('defaultLanguage', config.defaultLanguage);

export function setSetting(key, value) {
  db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value')
    .run(key, JSON.stringify(value));
}

import { DatabaseSync } from 'node:sqlite';
import { mkdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const DB_PATH = process.env.DB_PATH || '/data/gymtracker.db';
mkdirSync(dirname(DB_PATH), { recursive: true });

export const db = new DatabaseSync(DB_PATH);
db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');

db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id            INTEGER PRIMARY KEY,
  username      TEXT NOT NULL UNIQUE COLLATE NOCASE,
  display_name  TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  unit          TEXT NOT NULL DEFAULT 'kg' CHECK (unit IN ('kg', 'lb')),
  created_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS machines (
  id           INTEGER PRIMARY KEY,
  name         TEXT NOT NULL,
  brand        TEXT,
  model        TEXT,
  qr_value     TEXT,
  qr_key       TEXT UNIQUE,
  category     TEXT,
  muscles      TEXT,
  instructions TEXT,
  video_url    TEXT,
  info_url     TEXT,
  weight_stack TEXT,
  created_by   INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

-- Per-user machine setup, e.g. seat height or pad position
CREATE TABLE IF NOT EXISTS machine_notes (
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  machine_id INTEGER NOT NULL REFERENCES machines(id) ON DELETE CASCADE,
  notes      TEXT NOT NULL,
  PRIMARY KEY (user_id, machine_id)
);

CREATE TABLE IF NOT EXISTS workouts (
  id          INTEGER PRIMARY KEY,
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name        TEXT NOT NULL,
  notes       TEXT,
  started_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  finished_at TEXT
);
CREATE INDEX IF NOT EXISTS workouts_user ON workouts(user_id, started_at DESC);

CREATE TABLE IF NOT EXISTS exercises (
  id         INTEGER PRIMARY KEY,
  workout_id INTEGER NOT NULL REFERENCES workouts(id) ON DELETE CASCADE,
  machine_id INTEGER REFERENCES machines(id) ON DELETE SET NULL,
  name       TEXT NOT NULL,
  position   INTEGER NOT NULL,
  notes      TEXT
);
CREATE INDEX IF NOT EXISTS exercises_workout ON exercises(workout_id);
CREATE INDEX IF NOT EXISTS exercises_machine ON exercises(machine_id);

CREATE TABLE IF NOT EXISTS sets (
  id          INTEGER PRIMARY KEY,
  exercise_id INTEGER NOT NULL REFERENCES exercises(id) ON DELETE CASCADE,
  position    INTEGER NOT NULL,
  weight      REAL NOT NULL DEFAULT 0,
  unit        TEXT NOT NULL DEFAULT 'kg' CHECK (unit IN ('kg', 'lb')),
  reps        INTEGER NOT NULL DEFAULT 0,
  kind        TEXT NOT NULL DEFAULT 'working' CHECK (kind IN ('warmup', 'working', 'drop', 'failure')),
  rpe         REAL,
  notes       TEXT,
  created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX IF NOT EXISTS sets_exercise ON sets(exercise_id);
`);

// Machine QR stickers hold URLs like "https://www.precor.com/vsl621"; compare them loosely.
export function qrKey(value) {
  return String(value ?? '')
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/^www\./, '')
    .replace(/\/+$/, '');
}

export function transaction(fn) {
  db.exec('BEGIN');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

function seedMachines() {
  const { count } = db.prepare('SELECT COUNT(*) AS count FROM machines').get();
  if (count > 0) return;
  const seedPath = join(dirname(fileURLToPath(import.meta.url)), 'seed-machines.json');
  const machines = JSON.parse(readFileSync(seedPath, 'utf8'));
  const insert = db.prepare(`
    INSERT INTO machines (name, brand, model, qr_value, qr_key, category, muscles, instructions, video_url, info_url)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
  transaction(() => {
    for (const m of machines) {
      insert.run(m.name, m.brand, m.model, m.qr_value, qrKey(m.qr_value), m.category, m.muscles,
        m.instructions.join('\n'), m.video_url, m.info_url);
    }
  });
}
seedMachines();

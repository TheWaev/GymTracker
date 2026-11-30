import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { trimSlashes } from './validation.js';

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
  qr_value     TEXT,
  qr_key       TEXT UNIQUE,
  category     TEXT,
  muscles      TEXT,
  instructions TEXT,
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

-- Google / Apple accounts linked to a user. subject is the provider's stable user id.
CREATE TABLE IF NOT EXISTS identities (
  provider   TEXT NOT NULL,
  subject    TEXT NOT NULL,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  email      TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  PRIMARY KEY (provider, subject)
);

CREATE TABLE IF NOT EXISTS body_weights (
  id          INTEGER PRIMARY KEY,
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  measured_at TEXT NOT NULL,
  weight      REAL NOT NULL,
  unit        TEXT NOT NULL CHECK (unit IN ('kg', 'lb')),
  notes       TEXT
);
CREATE INDEX IF NOT EXISTS body_weights_user ON body_weights(user_id, measured_at);

-- Profile pictures: small square images, resized and re-encoded on the device (which drops photo metadata such as GPS).
CREATE TABLE IF NOT EXISTS avatars (
  user_id    INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  mime       TEXT NOT NULL CHECK (mime IN ('image/jpeg', 'image/png', 'image/webp')),
  data       BLOB NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

-- Optional "about you" answers, only ever reported in groups (see profile.js). A row means the user has been asked;
-- a null field means "prefer not to say". consented_at is when they last saved at least one answer.
CREATE TABLE IF NOT EXISTS demographics (
  user_id      INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  age_band     TEXT,
  region       TEXT,
  gender       TEXT,
  experience   TEXT,
  consented_at TEXT,
  updated_at   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
`);

// Values always go into SQL as bound parameters (?). Table and column names can't be bound, so the few places that
// build SQL around a name pass it through this first: only plain identifiers from our own code get through.
export function sqlName(name) {
  if (typeof name !== 'string' || !/^[a-z_][a-z0-9_]*$/.test(name)) throw new Error(`Not a valid SQL name: ${name}`);
  return name;
}

// "UPDATE <table> SET a = ?, b = ? WHERE id = ?" for the fields in data. Its keys must come from a fixed list in our
// code, never from the request; sqlName rejects anything else.
export function updateRow(table, id, data) {
  const cols = Object.keys(data);
  if (!cols.length) return;
  db.prepare(`UPDATE ${sqlName(table)} SET ${cols.map((c) => `${sqlName(c)} = ?`).join(', ')} WHERE id = ?`)
    .run(...cols.map((c) => data[c]), id);
}

const hasColumn = (table, column) => Boolean(db.prepare('SELECT 1 FROM pragma_table_info(?) WHERE name = ?').get(sqlName(table), column));
function addColumn(table, column, definition) {
  if (!hasColumn(table, column)) db.exec(`ALTER TABLE ${sqlName(table)} ADD COLUMN ${sqlName(column)} ${definition}`);
}

// Columns added after the first release.
addColumn('users', 'height_cm', 'REAL');
// Reps a new set starts at when there's no earlier set of that exercise to copy.
addColumn('users', 'default_reps', 'INTEGER NOT NULL DEFAULT 10');
// Admins may edit or delete any machine. Kept on the account, not matched by username, so a deleted admin's
// username can't be re-registered by someone else to get the rights back. Set with scripts/set-admin.mjs.
addColumn('users', 'is_admin', 'INTEGER NOT NULL DEFAULT 0');
addColumn('machines', 'kind', "TEXT NOT NULL DEFAULT 'strength'"); // strength | cardio
addColumn('machines', 'level_label', 'TEXT'); // what "level" means on a cardio machine, e.g. "Incline (%)"
// Free-weight exercises live alongside machines: barbell | dumbbell | kettlebell | bodyweight (null for machines).
addColumn('machines', 'equipment', 'TEXT');
addColumn('exercises', 'kind', "TEXT NOT NULL DEFAULT 'strength'");
// Cardio sets use these instead of weight and reps.
addColumn('sets', 'duration_s', 'INTEGER');
addColumn('sets', 'distance_m', 'REAL');
addColumn('sets', 'calories', 'INTEGER');
addColumn('sets', 'level', 'REAL');
addColumn('sets', 'heart_rate', 'INTEGER');

// Machines that share one QR code, like the stations of a Precor multi-station: scanning the code lists them to pick
// from. Seeded from multi-stations.json (catalogue.js); position keeps Precor's order.
db.exec(`
CREATE TABLE IF NOT EXISTS station_machines (
  group_key  TEXT NOT NULL,
  station    TEXT NOT NULL,
  position   INTEGER NOT NULL,
  machine_id INTEGER NOT NULL REFERENCES machines(id) ON DELETE CASCADE,
  PRIMARY KEY (group_key, machine_id)
);
-- Precor codes found live to lead to a multi-station, and which group of station_machines they open.
CREATE TABLE IF NOT EXISTS station_group_codes (
  code      TEXT PRIMARY KEY,
  group_key TEXT NOT NULL,
  name      TEXT NOT NULL
)`);

// Model numbers (e.g. "Vitality VSL602") aren't shown any more.
if (hasColumn('machines', 'model')) db.exec('ALTER TABLE machines DROP COLUMN model');

// Embedded manufacturer videos were removed (we don't hold the rights to show them), so drop the old column.
if (hasColumn('machines', 'video_url')) {
  db.exec('ALTER TABLE machines DROP COLUMN video_url');
}

// Machine QR stickers hold URLs like "https://www.precor.com/vsl621"; compare them loosely.
export function qrKey(value) {
  return trimSlashes(String(value ?? '')
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/^www\./, ''));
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

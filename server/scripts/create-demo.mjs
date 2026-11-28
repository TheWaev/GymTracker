// Create (or recreate) a demo account with sample history, for Google Play's reviewers.
// Run inside the container:  docker exec gymtracker node scripts/create-demo.mjs [username]
// Prints the username and a new random password once. Running it again replaces the account.
import { randomBytes } from 'node:crypto';
import { db } from '../src/db.js';
import { seedGymMachines } from '../src/catalogue.js';
import { createSession, hashPassword } from '../src/auth.js';

const username = process.argv[2] || 'playreview';
const password = randomBytes(12).toString('base64url');
const API = `http://127.0.0.1:${process.env.PORT || 3930}`;

seedGymMachines();
db.exec('PRAGMA foreign_keys = ON');
db.prepare('DELETE FROM users WHERE username = ?').run(username);
const { lastInsertRowid: userId } = db.prepare(
  "INSERT INTO users (username, display_name, password_hash, unit, height_cm) VALUES (?, 'Demo', ?, 'kg', 178)",
).run(username, await hashPassword(password));
const token = createSession(Number(userId));

async function call(path, body, method) {
  const res = await fetch(API + path, {
    method: method ?? (body ? 'POST' : 'GET'),
    headers: { Authorization: `Bearer ${token}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) throw new Error(`${path}: ${res.status} ${await res.text()}`);
  return res.json();
}

const machines = Object.fromEntries((await call('/api/machines')).map((m) => [m.name, m.id]));
const plan = [
  ['Leg Press', (w) => [[60, 12, 'warmup'], [90 + w * 2.5, 10], [100 + w * 2.5, 8]]],
  ['Diverging Lat Pulldown', (w) => [[40 + w * 1.25, 10], [45 + w * 1.25, 8]]],
  ['Converging Chest Press', (w) => [[35 + w * 1.25, 10], [40 + w * 1.25, 8], [30, 12, 'drop']]],
  ['Dumbbell curl', (w) => [[10 + Math.floor(w / 3) * 2, 12], [12 + Math.floor(w / 3) * 2, 10]]],
];
const day = 864e5;
for (let week = 8; week >= 1; week--) {
  for (const offset of [5, 2]) {
    const started = new Date(Date.now() - (week * 7 - offset) * day);
    started.setHours(18, 30, 0, 0);
    const w = await call('/api/workouts', {
      name: 'Evening workout', started_at: started.toISOString(), finished_at: new Date(started.getTime() + 55 * 60e3).toISOString(),
    });
    const progress = 8 - week;
    for (const [name, sets] of plan) {
      const { exercise_id } = await call(`/api/workouts/${w.id}/exercises`, { machine_id: machines[name] });
      for (const [weight, reps, kind] of sets(progress)) await call(`/api/exercises/${exercise_id}/sets`, { weight, reps, kind: kind ?? 'working' });
    }
    const { exercise_id: run } = await call(`/api/workouts/${w.id}/exercises`, { machine_id: machines.Treadmill });
    await call(`/api/exercises/${run}/sets`, { duration_s: (15 + progress) * 60, distance_m: 2400 + progress * 150, level: 1, calories: 180 + progress * 10 });
  }
  await call('/api/body', { weight: Math.round((84 - (8 - week) * 0.35) * 10) / 10, measured_at: new Date(Date.now() - week * 7 * day).toISOString() });
}
db.prepare('DELETE FROM sessions WHERE user_id = ?').run(Number(userId));

console.log(`Demo account ready.\n  Username: ${username}\n  Password: ${password}\nPut these in Play Console > App content > App access. They are not stored anywhere else.`);

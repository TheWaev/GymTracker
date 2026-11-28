import { readFileSync } from 'node:fs';
import { db, qrKey, transaction } from './db.js';
import { resolvePrecorCode } from './precor.js';

const load = (file) => JSON.parse(readFileSync(new URL(file, import.meta.url), 'utf8'));

// Scraped by scripts/scrape-precor.mjs: every Precor code that exists, with the machine's name.
const catalogue = new Map(load('./precor-catalogue.json').map((m) => [m.code, m]));
// Hand-written setup steps, muscles and category, keyed by Precor code.
const guides = load('./machine-guides.json');
// Machines at our gym, shown in the Machines list from the first start.
const gymCodes = load('./gym-machines.json');
// Standard cardio machines. They have no QR code; pick them from the list.
const cardioMachines = load('./cardio-machines.json');
// Free-weight exercises (barbell, dumbbell, kettlebell, bodyweight).
const freeWeights = load('./free-weights.json');

// Other Precor lines reuse exercise names (RSL204 and VSL204 are both "Biceps Curl"), so guides also match by name.
const guidesByName = new Map();
for (const [code, guide] of Object.entries(guides)) {
  const name = catalogue.get(code)?.name.toLowerCase();
  if (name) guidesByName.set(name, guide);
}
const guideFor = (code, name) => guides[code] ?? guidesByName.get(name.toLowerCase());

const CATEGORY_WORDS = [
  ['Legs', /leg|calf|glute|thigh|squat|hip/i],
  ['Chest', /chest|pec|fly/i],
  ['Back', /row|pulldown|pull-down|lat\b|back/i],
  ['Shoulders', /shoulder|lateral|delt/i],
  ['Arms', /bicep|tricep|curl|dip/i],
  ['Core', /abdom|\bab\b|crunch|torso|core/i],
];

export const precorQrValue = (code) => `https://www.precor.com/${code}`;

function machineFields({ code, name }) {
  const guide = guideFor(code, name);
  return {
    name,
    brand: 'Precor',
    qr_value: precorQrValue(code),
    category: guide?.category ?? CATEGORY_WORDS.find(([, re]) => re.test(name))?.[0] ?? 'Other',
    muscles: guide?.muscles ?? null,
    instructions: guide?.instructions.join('\n') ?? null,
    info_url: precorQrValue(code),
  };
}

// Insert a Precor machine unless one with the same QR code exists; returns its id either way.
function addPrecorMachine(entry) {
  const f = machineFields(entry);
  const key = qrKey(f.qr_value);
  db.prepare(`
    INSERT OR IGNORE INTO machines (name, brand, qr_value, qr_key, category, muscles, instructions, info_url)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
    .run(f.name, f.brand, f.qr_value, key, f.category, f.muscles, f.instructions, f.info_url);
  return db.prepare('SELECT id FROM machines WHERE qr_key = ?').get(key).id;
}

export function seedGymMachines() {
  db.exec('CREATE TABLE IF NOT EXISTS seeded_codes (code TEXT PRIMARY KEY)');
  const seeded = new Set(db.prepare('SELECT code FROM seeded_codes').all().map((r) => r.code));
  const markSeeded = db.prepare('INSERT INTO seeded_codes (code) VALUES (?)');
  transaction(() => {
    for (const code of gymCodes) {
      if (seeded.has(code) || !catalogue.has(code)) continue;
      addPrecorMachine(catalogue.get(code));
      markSeeded.run(code);
    }
    for (const m of cardioMachines) {
      const code = `cardio:${m.key}`;
      if (seeded.has(code)) continue;
      db.prepare(`
        INSERT INTO machines (name, kind, category, muscles, instructions, level_label)
        VALUES (?, 'cardio', 'Cardio', ?, ?, ?)`).run(m.name, m.muscles, m.instructions.join('\n'), m.level_label);
      markSeeded.run(code);
    }
    for (const f of freeWeights) {
      const code = `free:${f.key}`;
      if (seeded.has(code)) continue;
      db.prepare(`
        INSERT INTO machines (name, kind, equipment, category, muscles, instructions)
        VALUES (?, 'strength', ?, ?, ?, ?)`).run(f.name, f.equipment, f.category, f.muscles, f.instructions.join('\n'));
      markSeeded.run(code);
    }
  });
}

// Live lookups for codes newer than the catalogue. Limits keep us from hammering Precor
// or being used to make lots of outbound requests.
const LIVE_LOOKUP = (process.env.PRECOR_LOOKUP || 'on') !== 'off';
const misses = new Map(); // code -> retry-after timestamp
const userLookups = new Map(); // user id -> recent lookup timestamps

function allowLiveLookup(userId) {
  const now = Date.now();
  const recent = (userLookups.get(userId) ?? []).filter((t) => now - t < 60_000);
  if (recent.length >= 5) return false;
  recent.push(now);
  userLookups.set(userId, recent);
  return true;
}

// Find or create the machine for a Precor code. Returns its id, or null if Precor has no such machine.
export async function machineForPrecorCode(code, userId) {
  const known = catalogue.get(code);
  if (known) return addPrecorMachine(known);
  if (!LIVE_LOOKUP || (misses.get(code) ?? 0) > Date.now() || !allowLiveLookup(userId)) return null;
  let found = null;
  try {
    found = await resolvePrecorCode(code);
  } catch {
    // Network trouble: treat as not found for now.
  }
  if (!found) {
    misses.set(code, Date.now() + 60 * 60_000);
    return null;
  }
  catalogue.set(code, found);
  return addPrecorMachine(found);
}

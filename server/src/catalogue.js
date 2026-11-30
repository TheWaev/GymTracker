import { readFileSync } from 'node:fs';
import { db, qrKey, transaction } from './db.js';
import { resolvePrecorCode, resolvePrecorLink } from './precor.js';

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
// Precor multi-stations: one QR code on every station, and a machine for each exercise, with Precor's video.
// Keyed by the letters of the code: Precor sends every "rms…" code to the same Resolute Multi-Station videos.
// Others are found live (machineForPrecorCode) and kept in station_group_codes.
const multiStations = load('./multi-stations.json');
const multiStationsByKey = new Map(multiStations.map((g) => [g.key, g]));

// Other Precor lines reuse exercise names (RSL204 and VSL204 are both "Biceps Curl"), so guides also match by name.
const guidesByName = new Map();
for (const [code, guide] of Object.entries(guides)) {
  const name = catalogue.get(code)?.name.toLowerCase();
  if (name) guidesByName.set(name, guide);
}
const guideFor = (code, name) => guides[code] ?? guidesByName.get(name.toLowerCase());

// First match wins, so a plain "press" comes last: leg and shoulder presses keep their own group.
const CATEGORY_WORDS = [
  ['Legs', /leg|calf|glute|thigh|squat|hip|abduct|adduct|lunge/i],
  ['Chest', /chest|pec|fly|incline|decline|bench/i],
  ['Back', /row|pulldown|pull-down|pull-?up|chin-?up|lat\b|back/i],
  ['Shoulders', /shoulder|lateral|delt/i],
  ['Arms', /bicep|tricep|curl|dip/i],
  ['Core', /abdom|\bab\b|crunch|torso|core|chop|rotation|twist|oblique/i],
  ['Chest', /press/i],
];

const categoryFor = (name) => CATEGORY_WORDS.find(([, re]) => re.test(name))?.[0] ?? 'Other';

export const precorQrValue = (code) => `https://www.precor.com/${code}`;
const precorVideo = (mediaId) => `https://precor-3.wistia.com/medias/${mediaId}`;

function machineFields({ code, name, media_id }) {
  const guide = guideFor(code, name);
  return {
    name,
    brand: 'Precor',
    qr_value: precorQrValue(code),
    category: guide?.category ?? categoryFor(name),
    muscles: guide?.muscles ?? null,
    instructions: guide?.instructions.join('\n') ?? null,
    // The video itself: Precor's own short links only work for some lines in lower case (precor.com/vpl03 is a 404).
    info_url: media_id ? precorVideo(media_id) : precorQrValue(code),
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
    for (const group of multiStations) {
      group.stations.forEach((station, s) => station.exercises.forEach((ex, e) => {
        const code = `multi:${group.key}:${ex.media_id}`;
        if (seeded.has(code)) return;
        const { lastInsertRowid } = db.prepare(`
          INSERT INTO machines (name, brand, category, muscles, info_url) VALUES (?, 'Precor', ?, ?, ?)`)
          .run(ex.name, ex.category, ex.muscles, precorVideo(ex.media_id));
        db.prepare('INSERT INTO station_machines (group_key, station, position, machine_id) VALUES (?, ?, ?, ?)')
          .run(group.key, station.name, s * 100 + e, lastInsertRowid);
        markSeeded.run(code);
      }));
    }
  });
}

// The multi-station a Precor code belongs to, with its stations and their machines to pick from, or null.
export function multiStationFor(code) {
  const group = multiStationsByKey.get(code.match(/^[a-z]+/)?.[0])
    ?? db.prepare('SELECT group_key AS key, name FROM station_group_codes WHERE code = ?').get(code);
  if (!group) return null;
  const rows = db.prepare(`
    SELECT s.station, m.id, m.name, m.muscles, m.category, m.kind, m.equipment
    FROM station_machines s JOIN machines m ON m.id = s.machine_id
    WHERE s.group_key = ? ORDER BY s.position`).all(group.key);
  const stations = [];
  for (const { station, ...machine } of rows) {
    if (stations.at(-1)?.name !== station) stations.push({ name: station, machines: [] });
    stations.at(-1).machines.push(machine);
  }
  return { name: group.name, stations };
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

// A channel of videos found live (a multi-station): each video becomes a machine, grouped by station, and the code
// opens them to pick from. A channel we already ship, or found from another code, is reused rather than added twice.
function addChannel(code, channel) {
  const shipped = multiStations.find((g) => g.channel === channel.id);
  const key = shipped?.key ?? `wistia:${channel.id}`;
  transaction(() => {
    if (!shipped && !db.prepare('SELECT 1 FROM station_machines WHERE group_key = ?').get(key)) {
      const names = new Set();
      channel.stations.forEach((station, s) => station.exercises.forEach((ex, e) => {
        // The same exercise can appear at two stations (a pull-up on the chin bar and on the pulleys).
        const name = names.has(ex.name.toLowerCase()) ? `${ex.name} (${station.name})` : ex.name;
        names.add(name.toLowerCase());
        const { lastInsertRowid } = db.prepare(`
          INSERT INTO machines (name, brand, category, info_url) VALUES (?, 'Precor', ?, ?)`)
          .run(name, categoryFor(name), precorVideo(ex.media_id));
        db.prepare('INSERT INTO station_machines (group_key, station, position, machine_id) VALUES (?, ?, ?, ?)')
          .run(key, station.name, s * 100 + e, lastInsertRowid);
      }));
    }
    db.prepare('INSERT OR REPLACE INTO station_group_codes (code, group_key, name) VALUES (?, ?, ?)')
      .run(code, key, shipped?.name ?? channel.name);
  });
}

// Find or create the machine for a Precor code, looking it up with Precor if it's new to us.
// Returns { id } for a machine, { multiStation } for a multi-station to pick from, or null if Precor has neither.
export async function machineForPrecorCode(code, userId) {
  const known = catalogue.get(code);
  if (known) return { id: addPrecorMachine(known) };
  if (!LIVE_LOOKUP || (misses.get(code) ?? 0) > Date.now() || !allowLiveLookup(userId)) return null;
  let found = null;
  try {
    found = (await resolvePrecorCode(code)) ?? (await resolvePrecorLink(code));
  } catch {
    // Network trouble: treat as not found for now.
  }
  if (!found) {
    misses.set(code, Date.now() + 60 * 60_000);
    return null;
  }
  if (found.channel) {
    addChannel(code, found.channel);
    return { multiStation: multiStationFor(code), added: found.channel.name };
  }
  catalogue.set(code, found);
  return { id: addPrecorMachine(found), added: found.name };
}

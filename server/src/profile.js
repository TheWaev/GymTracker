// Profile pictures, the optional "about you" questions, and the admin-only statistics built from them.
import { db } from './db.js';
import { authenticate, publicUser } from './auth.js';
import { sendErrorsAsBadRequest } from './errors.js';

// --- Profile picture ---
// The app crops and re-encodes the picture to a small square before sending it, which also drops photo metadata
// (GPS position, camera details). The server doesn't trust that: it checks the type from the file's own bytes and caps
// the size. Only the owner can fetch it.

const AVATAR_MAX_BYTES = 256 * 1024;
const DATA_URL = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/]+={0,2})$/;

function sniffImageType(bytes) {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg';
  if (bytes.length >= 8 && bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (bytes.length >= 12 && bytes.toString('latin1', 0, 4) === 'RIFF' && bytes.toString('latin1', 8, 12) === 'WEBP') return 'image/webp';
  return null;
}

function parseAvatar(value) {
  // Base64 of the size cap, plus the "data:...;base64," prefix.
  if (typeof value !== 'string') throw new Error('Choose a JPEG, PNG or WebP picture');
  if (value.length > Math.ceil(AVATAR_MAX_BYTES / 3) * 4 + 64) throw new Error('That picture is too big');
  const match = DATA_URL.exec(value);
  if (!match) throw new Error('Choose a JPEG, PNG or WebP picture');
  const bytes = Buffer.from(match[2], 'base64');
  if (bytes.length < 64 || bytes.length > AVATAR_MAX_BYTES) throw new Error('That picture is too big');
  if (sniffImageType(bytes) !== match[1]) throw new Error("That file isn't a JPEG, PNG or WebP picture");
  return { mime: match[1], bytes };
}

// --- About you ---
// Coarse bands rather than exact values, so a group of answers says little about any one person.

export const DEMOGRAPHICS = {
  age_band: {
    label: 'Age',
    options: [['18-24', '18–24'], ['25-34', '25–34'], ['35-44', '35–44'], ['45-54', '45–54'], ['55-64', '55–64'], ['65+', '65 or over']],
  },
  region: {
    label: 'Where you live',
    options: [
      ['london', 'London'], ['south-east', 'South East England'], ['south-west', 'South West England'], ['east', 'East of England'],
      ['east-midlands', 'East Midlands'], ['west-midlands', 'West Midlands'], ['yorkshire', 'Yorkshire and the Humber'],
      ['north-west', 'North West England'], ['north-east', 'North East England'], ['wales', 'Wales'], ['scotland', 'Scotland'],
      ['northern-ireland', 'Northern Ireland'], ['ireland', 'Republic of Ireland'], ['europe', 'Elsewhere in Europe'],
      ['americas', 'The Americas'], ['rest-of-world', 'Rest of the world'],
    ],
  },
  gender: {
    label: 'Gender',
    options: [['woman', 'Woman'], ['man', 'Man'], ['non-binary', 'Non-binary'], ['another', 'Another gender']],
  },
  experience: {
    label: 'How long you have been training',
    options: [['beginner', 'Less than a year'], ['intermediate', '1–3 years'], ['advanced', 'More than 3 years']],
  },
};
const FIELDS = Object.keys(DEMOGRAPHICS);
const optionsForClient = Object.fromEntries(FIELDS.map((f) => [f, {
  label: DEMOGRAPHICS[f].label, options: DEMOGRAPHICS[f].options.map(([value, label]) => ({ value, label })),
}]));

// Every field must be present: a valid option, or null for "prefer not to say".
function parseDemographics(body) {
  const out = {};
  for (const f of FIELDS) {
    const v = body?.[f] ?? null;
    if (v !== null && !DEMOGRAPHICS[f].options.some(([value]) => value === v)) throw new Error(`Choose one of the listed answers for ${DEMOGRAPHICS[f].label.toLowerCase()}`);
    out[f] = v;
  }
  return out;
}

function demographicsFor(userId) {
  const row = db.prepare('SELECT * FROM demographics WHERE user_id = ?').get(userId);
  return { asked: Boolean(row), values: Object.fromEntries(FIELDS.map((f) => [f, row?.[f] ?? null])), options: optionsForClient };
}

// --- Statistics for admins ---
// Groups smaller than MIN_GROUP are hidden, so nobody can be picked out. When hiding one group would let it be worked out
// from the total, the next smallest group is hidden too. Only single-question breakdowns, never combinations.

const MIN_GROUP = 5;
const ACTIVE_DAYS = 30;

function hideSmallGroups(rows) {
  const hidden = new Set(rows.filter((r) => r.users < MIN_GROUP).map((r) => r.key));
  if (hidden.size === 1) {
    const next = rows.filter((r) => !hidden.has(r.key) && r.users > 0).sort((a, b) => a.users - b.users)[0];
    if (next) hidden.add(next.key);
  }
  return rows.map((r) => (hidden.has(r.key) ? { ...r, hidden: true } : r));
}

function analytics() {
  const since = new Date(Date.now() - ACTIVE_DAYS * 864e5).toISOString();
  const totalUsers = db.prepare('SELECT COUNT(*) AS n FROM users').get().n;
  // One row per user: their answers (if any) and how many workouts they started recently.
  const people = db.prepare(`
    SELECT d.age_band, d.region, d.gender, d.experience,
      (SELECT COUNT(*) FROM workouts w WHERE w.user_id = u.id AND w.started_at >= ?) AS workouts
    FROM users u LEFT JOIN demographics d ON d.user_id = u.id`).all(since);
  const answered = people.filter((p) => FIELDS.some((f) => p[f] !== null)).length;
  if (totalUsers < MIN_GROUP) return { min_group: MIN_GROUP, active_days: ACTIVE_DAYS, total_users: totalUsers, answered: null, fields: [] };

  const fields = FIELDS.map((f) => {
    const groups = [...DEMOGRAPHICS[f].options, [null, 'Not given']].map(([value, label]) => {
      const members = people.filter((p) => (p[f] ?? null) === value);
      return {
        key: value ?? '', label, users: members.length,
        active: members.filter((p) => p.workouts > 0).length,
        workouts: members.reduce((sum, p) => sum + p.workouts, 0),
      };
    });
    return {
      field: f, label: DEMOGRAPHICS[f].label,
      groups: hideSmallGroups(groups).map((g) => (g.hidden
        ? { value: g.key || null, label: g.label, users: null, active_share: null, workouts_per_user: null }
        : {
          value: g.key || null, label: g.label, users: g.users,
          active_share: Math.round((g.active / g.users) * 100) / 100,
          workouts_per_user: Math.round((g.workouts / g.users) * 10) / 10,
        })),
    };
  });
  return { min_group: MIN_GROUP, active_days: ACTIVE_DAYS, total_users: totalUsers, answered, fields };
}

export default async function profileRoutes(app) {
  app.addHook('preHandler', authenticate);
  sendErrorsAsBadRequest(app);

  app.get('/api/me/avatar', async (req, reply) => {
    const row = db.prepare('SELECT mime, data FROM avatars WHERE user_id = ?').get(req.user.id);
    if (!row) return reply.code(404).send({ error: 'No profile picture' });
    return reply.type(row.mime).header('Content-Security-Policy', "default-src 'none'").send(Buffer.from(row.data));
  });

  app.put('/api/me/avatar', async (req) => {
    const { mime, bytes } = parseAvatar(req.body?.image);
    db.prepare(`INSERT INTO avatars (user_id, mime, data, updated_at) VALUES (?, ?, ?, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
      ON CONFLICT (user_id) DO UPDATE SET mime = excluded.mime, data = excluded.data, updated_at = excluded.updated_at`)
      .run(req.user.id, mime, bytes);
    return publicUser(req.user);
  });

  app.delete('/api/me/avatar', async (req) => {
    db.prepare('DELETE FROM avatars WHERE user_id = ?').run(req.user.id);
    return publicUser(req.user);
  });

  app.get('/api/me/demographics', async (req) => demographicsFor(req.user.id));

  // Saving all nulls ("not now", or clearing your answers) still records that you were asked, so the app doesn't ask again.
  app.put('/api/me/demographics', async (req) => {
    const values = parseDemographics(req.body);
    const consented = FIELDS.some((f) => values[f] !== null);
    db.prepare(`
      INSERT INTO demographics (user_id, age_band, region, gender, experience, consented_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
      ON CONFLICT (user_id) DO UPDATE SET age_band = excluded.age_band, region = excluded.region, gender = excluded.gender,
        experience = excluded.experience, consented_at = excluded.consented_at, updated_at = excluded.updated_at`)
      .run(req.user.id, values.age_band, values.region, values.gender, values.experience, consented ? new Date().toISOString() : null);
    return demographicsFor(req.user.id);
  });

  app.get('/api/admin/analytics', async (req, reply) => {
    if (req.user.is_admin !== 1) return reply.code(403).send({ error: 'Only admins can see statistics' });
    return analytics();
  });
}

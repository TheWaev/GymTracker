import { db, qrKey, updateRow } from './db.js';
import { authenticate } from './auth.js';
import { sendErrorsAsBadRequest } from './errors.js';
import { machineForPrecorCode, multiStationFor, precorQrValue } from './catalogue.js';
import { precorCodeFromQr } from './precor.js';

const FIELDS = ['name', 'brand', 'category', 'muscles', 'instructions', 'info_url', 'weight_stack', 'level_label'];

// What to log about a scan that found nothing, so misses can be looked into: Precor links in full, anything else only
// by its host, since a QR code that isn't on a gym machine could hold anything.
function scanForLog(value, code) {
  let host = null;
  try { host = new URL(/^https?:\/\//i.test(value) ? value : `https://${value}`).hostname; } catch { /* not a URL */ }
  return host === 'precor.com' || host?.endsWith('.precor.com') || host === 'precor.co' || host?.endsWith('.precor.co')
    ? { qr: value.slice(0, 200), code } : { qr_host: host, code };
}

// The manufacturer page is shown as a link, so it must be a web address (not javascript: and the like).
function checkUrl(value) {
  let url;
  try { url = new URL(value); } catch { throw new Error('Manufacturer page must be a full https:// link'); }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') throw new Error('Manufacturer page must start with https://');
  return url.href;
}

function clean(body) {
  const out = {};
  for (const f of FIELDS) {
    if (body[f] === undefined) continue;
    out[f] = body[f] === null ? null : String(body[f]).trim().slice(0, 4000) || null;
    if (out[f] && f === 'info_url') out[f] = checkUrl(out[f]);
  }
  if (body.equipment !== undefined) {
    const equipment = body.equipment || null;
    if (equipment && !['barbell', 'dumbbell', 'kettlebell', 'bodyweight'].includes(equipment)) throw new Error('Unknown equipment');
    out.equipment = equipment;
  }
  if (body.kind !== undefined) {
    if (!['strength', 'cardio'].includes(body.kind)) throw new Error('Kind must be strength or cardio');
    out.kind = body.kind;
  }
  return out;
}

// Machines are shared, so only whoever added one, or an admin (users.is_admin, set with scripts/set-admin.mjs), may
// change or delete it. Admins also look after the built-in catalogue. Everyone keeps their own notes on any machine.
const canEdit = (m, user) => m.created_by === user.id || user.is_admin === 1;

function machineWithNotes(id, user) {
  const m = db.prepare('SELECT * FROM machines WHERE id = ?').get(id);
  if (!m) return null;
  const note = db.prepare('SELECT notes FROM machine_notes WHERE user_id = ? AND machine_id = ?').get(user.id, id);
  return { ...m, my_notes: note?.notes ?? '', can_edit: canEdit(m, user) };
}

export default async function machineRoutes(app) {
  app.addHook('preHandler', authenticate);
  sendErrorsAsBadRequest(app);

  app.get('/api/machines', async (req) => {
    return db.prepare(`
      SELECT m.*, (
        SELECT MAX(w.started_at) FROM exercises e JOIN workouts w ON w.id = e.workout_id
        WHERE e.machine_id = m.id AND w.user_id = ?
      ) AS last_used
      FROM machines m ORDER BY m.category, m.name`).all(req.user.id).map((m) => ({ ...m, can_edit: canEdit(m, req.user) }));
  });

  // A scanned or typed QR code: return the matching machine, adding it from Precor's catalogue if needed.
  // We never fetch the scanned URL itself; see precor.js.
  app.post('/api/machines/scan', async (req, reply) => {
    const value = String(req.body?.qr ?? '').trim().slice(0, 500);
    if (!value) return reply.code(400).send({ error: 'Missing QR code' });
    const code = precorCodeFromQr(value);
    // A multi-station has the same code on every station, so send back its machines to pick from.
    const multiStation = code && multiStationFor(code);
    if (multiStation) return { multi_station: multiStation };
    const keys = [qrKey(value), ...(code ? [qrKey(precorQrValue(code))] : [])];
    const existing = keys.map((k) => db.prepare('SELECT id FROM machines WHERE qr_key = ?').get(k)).find(Boolean);
    if (existing) return machineWithNotes(existing.id, req.user);
    if (code) {
      const found = await machineForPrecorCode(code, req.user.id);
      if (found?.added) req.log.info({ code, name: found.added }, 'added from Precor');
      if (found?.multiStation) return { multi_station: found.multiStation };
      if (found) return { ...machineWithNotes(found.id, req.user), discovered: true };
    }
    req.log.info(scanForLog(value, code), 'scan found no machine');
    return reply.code(404).send({
      error: code ? `Precor has no instructions for ${code.toUpperCase()}` : 'No machine is linked to this QR code yet',
      precor: Boolean(code),
    });
  });

  app.get('/api/machines/:id', async (req, reply) => {
    const m = machineWithNotes(Number(req.params.id), req.user);
    return m ?? reply.code(404).send({ error: 'Machine not found' });
  });

  app.post('/api/machines', async (req, reply) => {
    const body = req.body ?? {};
    const data = clean(body);
    if (!data.name) return reply.code(400).send({ error: 'Name is required' });
    const qrValue = String(body.qr_value ?? '').trim().slice(0, 500) || null;
    const key = qrValue ? qrKey(qrValue) : null;
    if (key && db.prepare('SELECT 1 FROM machines WHERE qr_key = ?').get(key)) {
      return reply.code(409).send({ error: 'That QR code is already linked to a machine' });
    }
    const { lastInsertRowid } = db.prepare(`
      INSERT INTO machines (name, brand, category, muscles, instructions, info_url, weight_stack, level_label, kind, equipment, qr_value, qr_key, created_by)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .run(...FIELDS.map((f) => data[f] ?? null), data.kind ?? 'strength', data.kind === 'cardio' ? null : data.equipment ?? null, qrValue, key, req.user.id);
    return machineWithNotes(lastInsertRowid, req.user);
  });

  app.patch('/api/machines/:id', async (req, reply) => {
    const id = Number(req.params.id);
    const machine = db.prepare('SELECT * FROM machines WHERE id = ?').get(id);
    if (!machine) return reply.code(404).send({ error: 'Machine not found' });
    const body = req.body ?? {};
    const data = clean(body);
    if ((Object.keys(data).length || body.qr_value !== undefined) && !canEdit(machine, req.user)) {
      return reply.code(403).send({ error: 'Only whoever added this machine can change it' });
    }
    if ('name' in data && !data.name) return reply.code(400).send({ error: 'Name is required' });
    if (body.qr_value !== undefined) {
      const qrValue = String(body.qr_value ?? '').trim().slice(0, 500) || null;
      const key = qrValue ? qrKey(qrValue) : null;
      if (key && db.prepare('SELECT 1 FROM machines WHERE qr_key = ? AND id != ?').get(key, id)) {
        return reply.code(409).send({ error: 'That QR code is already linked to another machine' });
      }
      Object.assign(data, { qr_value: qrValue, qr_key: key });
    }
    updateRow('machines', id, data);
    if (body.my_notes !== undefined) {
      const notes = String(body.my_notes ?? '').trim();
      if (notes) {
        db.prepare(`INSERT INTO machine_notes (user_id, machine_id, notes) VALUES (?, ?, ?)
          ON CONFLICT (user_id, machine_id) DO UPDATE SET notes = excluded.notes`).run(req.user.id, id, notes);
      } else {
        db.prepare('DELETE FROM machine_notes WHERE user_id = ? AND machine_id = ?').run(req.user.id, id);
      }
    }
    return machineWithNotes(id, req.user);
  });

  app.delete('/api/machines/:id', async (req, reply) => {
    const machine = db.prepare('SELECT * FROM machines WHERE id = ?').get(Number(req.params.id));
    if (!machine) return { ok: true };
    if (!canEdit(machine, req.user)) return reply.code(403).send({ error: 'Only whoever added this machine can delete it' });
    db.prepare('DELETE FROM machines WHERE id = ?').run(machine.id);
    return { ok: true };
  });

  // This user's past sessions on a machine, newest first, with every set.
  app.get('/api/machines/:id/history', async (req) => {
    const exercises = db.prepare(`
      SELECT e.id, e.notes, e.kind, w.id AS workout_id, w.name AS workout_name, w.started_at
      FROM exercises e JOIN workouts w ON w.id = e.workout_id
      WHERE e.machine_id = ? AND w.user_id = ?
      ORDER BY w.started_at DESC LIMIT 30`).all(Number(req.params.id), req.user.id);
    const setsFor = db.prepare('SELECT * FROM sets WHERE exercise_id = ? ORDER BY position');
    return exercises.map((e) => ({ ...e, sets: setsFor.all(e.id) }));
  });
}

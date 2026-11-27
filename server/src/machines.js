import { db, qrKey } from './db.js';
import { authenticate } from './auth.js';

const FIELDS = ['name', 'brand', 'model', 'category', 'muscles', 'instructions', 'video_url', 'info_url', 'weight_stack'];

function clean(body) {
  const out = {};
  for (const f of FIELDS) {
    if (body[f] === undefined) continue;
    out[f] = body[f] === null ? null : String(body[f]).trim() || null;
  }
  return out;
}

function machineWithNotes(id, userId) {
  const m = db.prepare('SELECT * FROM machines WHERE id = ?').get(id);
  if (!m) return null;
  const note = db.prepare('SELECT notes FROM machine_notes WHERE user_id = ? AND machine_id = ?').get(userId, id);
  return { ...m, my_notes: note?.notes ?? '' };
}

export default async function machineRoutes(app) {
  app.addHook('preHandler', authenticate);

  app.get('/api/machines', async (req) => {
    return db.prepare(`
      SELECT m.*, (
        SELECT MAX(w.started_at) FROM exercises e JOIN workouts w ON w.id = e.workout_id
        WHERE e.machine_id = m.id AND w.user_id = ?
      ) AS last_used
      FROM machines m ORDER BY m.category, m.name`).all(req.user.id);
  });

  app.get('/api/machines/lookup', async (req, reply) => {
    const key = qrKey(req.query.qr);
    if (!key) return reply.code(400).send({ error: 'Missing qr' });
    // Codes typed by hand ("VSL621") match the end of the stored URL.
    const m = db.prepare('SELECT id FROM machines WHERE qr_key = ?').get(key)
      ?? db.prepare(`SELECT id FROM machines WHERE qr_key LIKE '%/' || ? OR lower(model) LIKE '%' || ?`).get(key, key);
    if (!m) return reply.code(404).send({ error: 'No machine registered for this QR code', qr_key: key });
    return machineWithNotes(m.id, req.user.id);
  });

  app.get('/api/machines/:id', async (req, reply) => {
    const m = machineWithNotes(Number(req.params.id), req.user.id);
    return m ?? reply.code(404).send({ error: 'Machine not found' });
  });

  app.post('/api/machines', async (req, reply) => {
    const body = req.body ?? {};
    const data = clean(body);
    if (!data.name) return reply.code(400).send({ error: 'Name is required' });
    const qrValue = String(body.qr_value ?? '').trim() || null;
    const key = qrValue ? qrKey(qrValue) : null;
    if (key && db.prepare('SELECT 1 FROM machines WHERE qr_key = ?').get(key)) {
      return reply.code(409).send({ error: 'That QR code is already linked to a machine' });
    }
    const { lastInsertRowid } = db.prepare(`
      INSERT INTO machines (name, brand, model, category, muscles, instructions, video_url, info_url, weight_stack, qr_value, qr_key, created_by)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .run(...FIELDS.map((f) => data[f] ?? null), qrValue, key, req.user.id);
    return machineWithNotes(lastInsertRowid, req.user.id);
  });

  app.patch('/api/machines/:id', async (req, reply) => {
    const id = Number(req.params.id);
    if (!db.prepare('SELECT 1 FROM machines WHERE id = ?').get(id)) return reply.code(404).send({ error: 'Machine not found' });
    const body = req.body ?? {};
    const data = clean(body);
    if ('name' in data && !data.name) return reply.code(400).send({ error: 'Name is required' });
    if (body.qr_value !== undefined) {
      const qrValue = String(body.qr_value ?? '').trim() || null;
      const key = qrValue ? qrKey(qrValue) : null;
      if (key && db.prepare('SELECT 1 FROM machines WHERE qr_key = ? AND id != ?').get(key, id)) {
        return reply.code(409).send({ error: 'That QR code is already linked to another machine' });
      }
      Object.assign(data, { qr_value: qrValue, qr_key: key });
    }
    const cols = Object.keys(data);
    if (cols.length) {
      db.prepare(`UPDATE machines SET ${cols.map((c) => `${c} = ?`).join(', ')} WHERE id = ?`).run(...cols.map((c) => data[c]), id);
    }
    if (body.my_notes !== undefined) {
      const notes = String(body.my_notes ?? '').trim();
      if (notes) {
        db.prepare(`INSERT INTO machine_notes (user_id, machine_id, notes) VALUES (?, ?, ?)
          ON CONFLICT (user_id, machine_id) DO UPDATE SET notes = excluded.notes`).run(req.user.id, id, notes);
      } else {
        db.prepare('DELETE FROM machine_notes WHERE user_id = ? AND machine_id = ?').run(req.user.id, id);
      }
    }
    return machineWithNotes(id, req.user.id);
  });

  app.delete('/api/machines/:id', async (req) => {
    db.prepare('DELETE FROM machines WHERE id = ?').run(Number(req.params.id));
    return { ok: true };
  });

  // This user's past sessions on a machine, newest first, with every set.
  app.get('/api/machines/:id/history', async (req) => {
    const exercises = db.prepare(`
      SELECT e.id, e.notes, w.id AS workout_id, w.name AS workout_name, w.started_at
      FROM exercises e JOIN workouts w ON w.id = e.workout_id
      WHERE e.machine_id = ? AND w.user_id = ?
      ORDER BY w.started_at DESC LIMIT 30`).all(Number(req.params.id), req.user.id);
    const setsFor = db.prepare('SELECT * FROM sets WHERE exercise_id = ? ORDER BY position');
    return exercises.map((e) => ({ ...e, sets: setsFor.all(e.id) }));
  });
}

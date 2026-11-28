import { db } from './db.js';
import { authenticate } from './auth.js';
import { sendErrorsAsBadRequest } from './errors.js';

function parseEntry(body, { partial = false } = {}) {
  const out = {};
  if (body.weight !== undefined || !partial) {
    const weight = Number(body.weight);
    if (!Number.isFinite(weight) || weight < 20 || weight > 700) throw new Error('Enter a body weight between 20 and 700');
    out.weight = weight;
  }
  if (body.unit !== undefined) {
    if (!['kg', 'lb'].includes(body.unit)) throw new Error('Unit must be kg or lb');
    out.unit = body.unit;
  }
  if (body.measured_at !== undefined) {
    const d = new Date(String(body.measured_at));
    if (Number.isNaN(d.getTime()) || d.getFullYear() < 1900) throw new Error("That date isn't valid");
    if (d.getTime() > Date.now() + 5 * 60_000) throw new Error("Weigh-ins can't be in the future");
    out.measured_at = d.toISOString();
  }
  if (body.notes !== undefined) out.notes = String(body.notes ?? '').trim().slice(0, 500) || null;
  return out;
}

export default async function bodyRoutes(app) {
  app.addHook('preHandler', authenticate);
  sendErrorsAsBadRequest(app);

  app.get('/api/body', async (req) => ({
    height_cm: req.user.height_cm,
    entries: db.prepare('SELECT * FROM body_weights WHERE user_id = ? ORDER BY measured_at').all(req.user.id),
  }));

  app.post('/api/body', async (req) => {
    const data = { unit: req.user.unit, measured_at: new Date().toISOString(), notes: null, ...parseEntry(req.body ?? {}) };
    const { lastInsertRowid } = db.prepare('INSERT INTO body_weights (user_id, measured_at, weight, unit, notes) VALUES (?, ?, ?, ?, ?)')
      .run(req.user.id, data.measured_at, data.weight, data.unit, data.notes);
    return db.prepare('SELECT * FROM body_weights WHERE id = ?').get(lastInsertRowid);
  });

  app.patch('/api/body/:id', async (req, reply) => {
    const entry = db.prepare('SELECT * FROM body_weights WHERE id = ? AND user_id = ?').get(Number(req.params.id), req.user.id);
    if (!entry) return reply.code(404).send({ error: 'Weigh-in not found' });
    const data = parseEntry(req.body ?? {}, { partial: true });
    const cols = Object.keys(data);
    if (cols.length) db.prepare(`UPDATE body_weights SET ${cols.map((c) => `${c} = ?`).join(', ')} WHERE id = ?`).run(...cols.map((c) => data[c]), entry.id);
    return db.prepare('SELECT * FROM body_weights WHERE id = ?').get(entry.id);
  });

  app.delete('/api/body/:id', async (req) => {
    db.prepare('DELETE FROM body_weights WHERE id = ? AND user_id = ?').run(Number(req.params.id), req.user.id);
    return { ok: true };
  });
}

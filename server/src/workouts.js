import { db, transaction } from './db.js';
import { authenticate } from './auth.js';

const KINDS = ['warmup', 'working', 'drop', 'failure'];

function defaultWorkoutName(date = new Date()) {
  const hour = date.getHours();
  const part = hour < 12 ? 'Morning' : hour < 17 ? 'Afternoon' : 'Evening';
  return `${part} workout`;
}

function loadWorkout(id, userId) {
  const w = db.prepare('SELECT * FROM workouts WHERE id = ? AND user_id = ?').get(id, userId);
  if (!w) return null;
  const exercises = db.prepare(`
    SELECT e.*, m.name AS machine_name, m.model AS machine_model
    FROM exercises e LEFT JOIN machines m ON m.id = e.machine_id
    WHERE e.workout_id = ? ORDER BY e.position`).all(id);
  const setsFor = db.prepare('SELECT * FROM sets WHERE exercise_id = ? ORDER BY position');
  return { ...w, exercises: exercises.map((e) => ({ ...e, sets: setsFor.all(e.id) })) };
}

// Resolve an exercise or set id to its owner so users can only touch their own data.
function ownedExercise(id, userId) {
  return db.prepare(`
    SELECT e.* FROM exercises e JOIN workouts w ON w.id = e.workout_id
    WHERE e.id = ? AND w.user_id = ?`).get(id, userId);
}
function ownedSet(id, userId) {
  return db.prepare(`
    SELECT s.*, e.workout_id FROM sets s JOIN exercises e ON e.id = s.exercise_id JOIN workouts w ON w.id = e.workout_id
    WHERE s.id = ? AND w.user_id = ?`).get(id, userId);
}

function parseSet(body, { partial = false } = {}) {
  const out = {};
  if (body.weight !== undefined || !partial) {
    const weight = Number(body.weight ?? 0);
    if (!Number.isFinite(weight) || weight < 0 || weight > 2000) throw new Error('Weight must be between 0 and 2000');
    out.weight = weight;
  }
  if (body.reps !== undefined || !partial) {
    const reps = Number(body.reps ?? 0);
    if (!Number.isInteger(reps) || reps < 0 || reps > 1000) throw new Error('Reps must be a whole number');
    out.reps = reps;
  }
  if (body.unit !== undefined) {
    if (!['kg', 'lb'].includes(body.unit)) throw new Error('Unit must be kg or lb');
    out.unit = body.unit;
  }
  if (body.kind !== undefined) {
    if (!KINDS.includes(body.kind)) throw new Error(`Set type must be one of ${KINDS.join(', ')}`);
    out.kind = body.kind;
  }
  if (body.rpe !== undefined) {
    const rpe = body.rpe === null || body.rpe === '' ? null : Number(body.rpe);
    if (rpe !== null && !(rpe >= 1 && rpe <= 10)) throw new Error('RPE must be between 1 and 10');
    out.rpe = rpe;
  }
  if (body.notes !== undefined) out.notes = String(body.notes ?? '').trim() || null;
  return out;
}

function addExercise(workoutId, { machine_id, name }) {
  let exerciseName = String(name ?? '').trim();
  let machineId = null;
  if (machine_id) {
    const m = db.prepare('SELECT id, name FROM machines WHERE id = ?').get(Number(machine_id));
    if (!m) throw new Error('Machine not found');
    machineId = m.id;
    exerciseName ||= m.name;
  }
  if (!exerciseName) throw new Error('Exercise name is required');
  const { pos } = db.prepare('SELECT COALESCE(MAX(position), 0) + 1 AS pos FROM exercises WHERE workout_id = ?').get(workoutId);
  const { lastInsertRowid } = db.prepare('INSERT INTO exercises (workout_id, machine_id, name, position) VALUES (?, ?, ?, ?)')
    .run(workoutId, machineId, exerciseName, pos);
  return Number(lastInsertRowid);
}

export default async function workoutRoutes(app) {
  app.addHook('preHandler', authenticate);

  app.setErrorHandler((err, req, reply) => {
    if (err.validation || err.statusCode) return reply.send(err);
    req.log.warn(err.message);
    reply.code(400).send({ error: err.message });
  });

  app.get('/api/workouts', async (req) => {
    const limit = Math.min(Number(req.query.limit) || 50, 200);
    return db.prepare(`
      SELECT w.*,
        (SELECT COUNT(*) FROM exercises e WHERE e.workout_id = w.id) AS exercise_count,
        (SELECT COUNT(*) FROM sets s JOIN exercises e ON e.id = s.exercise_id WHERE e.workout_id = w.id) AS set_count,
        (SELECT group_concat(name, ' · ') FROM (SELECT name FROM exercises WHERE workout_id = w.id ORDER BY position)) AS exercise_names
      FROM workouts w WHERE w.user_id = ? ORDER BY w.started_at DESC LIMIT ?`).all(req.user.id, limit);
  });

  app.get('/api/workouts/active', async (req) => {
    const w = db.prepare('SELECT id FROM workouts WHERE user_id = ? AND finished_at IS NULL ORDER BY started_at DESC LIMIT 1').get(req.user.id);
    return w ? loadWorkout(w.id, req.user.id) : null;
  });

  app.post('/api/workouts', async (req) => {
    const name = String(req.body?.name ?? '').trim() || defaultWorkoutName();
    const { lastInsertRowid } = db.prepare('INSERT INTO workouts (user_id, name) VALUES (?, ?)').run(req.user.id, name);
    return loadWorkout(lastInsertRowid, req.user.id);
  });

  // Used after a QR scan: add the machine to the in-progress workout, starting one if needed.
  // If the machine is already in that workout, reuse its exercise instead of adding a duplicate.
  app.post('/api/workouts/active/exercises', async (req) => {
    return transaction(() => {
      let w = db.prepare('SELECT id FROM workouts WHERE user_id = ? AND finished_at IS NULL ORDER BY started_at DESC LIMIT 1').get(req.user.id);
      if (!w) {
        const name = String(req.body?.workout_name ?? '').trim() || defaultWorkoutName();
        const { lastInsertRowid } = db.prepare('INSERT INTO workouts (user_id, name) VALUES (?, ?)').run(req.user.id, name);
        w = { id: lastInsertRowid };
      }
      const machineId = Number(req.body?.machine_id) || null;
      const existing = machineId && db.prepare('SELECT id FROM exercises WHERE workout_id = ? AND machine_id = ?').get(w.id, machineId);
      const exerciseId = existing ? existing.id : addExercise(w.id, req.body ?? {});
      return { workout_id: Number(w.id), exercise_id: Number(exerciseId) };
    });
  });

  app.get('/api/workouts/:id', async (req, reply) => {
    return loadWorkout(Number(req.params.id), req.user.id) ?? reply.code(404).send({ error: 'Workout not found' });
  });

  app.patch('/api/workouts/:id', async (req, reply) => {
    const id = Number(req.params.id);
    const w = db.prepare('SELECT * FROM workouts WHERE id = ? AND user_id = ?').get(id, req.user.id);
    if (!w) return reply.code(404).send({ error: 'Workout not found' });
    const { name, notes, finished } = req.body ?? {};
    const finishedAt = finished === true ? (w.finished_at ?? new Date().toISOString()) : finished === false ? null : w.finished_at;
    db.prepare('UPDATE workouts SET name = ?, notes = ?, finished_at = ? WHERE id = ?').run(
      name !== undefined ? (String(name).trim() || w.name) : w.name,
      notes !== undefined ? (String(notes ?? '').trim() || null) : w.notes,
      finishedAt, id);
    return loadWorkout(id, req.user.id);
  });

  app.delete('/api/workouts/:id', async (req) => {
    db.prepare('DELETE FROM workouts WHERE id = ? AND user_id = ?').run(Number(req.params.id), req.user.id);
    return { ok: true };
  });

  app.post('/api/workouts/:id/exercises', async (req, reply) => {
    const id = Number(req.params.id);
    if (!db.prepare('SELECT 1 FROM workouts WHERE id = ? AND user_id = ?').get(id, req.user.id)) {
      return reply.code(404).send({ error: 'Workout not found' });
    }
    const exerciseId = addExercise(id, req.body ?? {});
    return { workout_id: id, exercise_id: exerciseId };
  });

  app.patch('/api/exercises/:id', async (req, reply) => {
    const e = ownedExercise(Number(req.params.id), req.user.id);
    if (!e) return reply.code(404).send({ error: 'Exercise not found' });
    const { name, notes } = req.body ?? {};
    db.prepare('UPDATE exercises SET name = ?, notes = ? WHERE id = ?').run(
      name !== undefined ? (String(name).trim() || e.name) : e.name,
      notes !== undefined ? (String(notes ?? '').trim() || null) : e.notes, e.id);
    return { ok: true };
  });

  app.delete('/api/exercises/:id', async (req, reply) => {
    const e = ownedExercise(Number(req.params.id), req.user.id);
    if (!e) return reply.code(404).send({ error: 'Exercise not found' });
    db.prepare('DELETE FROM exercises WHERE id = ?').run(e.id);
    return { ok: true };
  });

  app.post('/api/exercises/:id/sets', async (req, reply) => {
    const e = ownedExercise(Number(req.params.id), req.user.id);
    if (!e) return reply.code(404).send({ error: 'Exercise not found' });
    const data = { unit: req.user.unit, kind: 'working', rpe: null, notes: null, ...parseSet(req.body ?? {}) };
    const { pos } = db.prepare('SELECT COALESCE(MAX(position), 0) + 1 AS pos FROM sets WHERE exercise_id = ?').get(e.id);
    const { lastInsertRowid } = db.prepare(`
      INSERT INTO sets (exercise_id, position, weight, unit, reps, kind, rpe, notes) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
      .run(e.id, pos, data.weight, data.unit, data.reps, data.kind, data.rpe, data.notes);
    return db.prepare('SELECT * FROM sets WHERE id = ?').get(lastInsertRowid);
  });

  app.patch('/api/sets/:id', async (req, reply) => {
    const s = ownedSet(Number(req.params.id), req.user.id);
    if (!s) return reply.code(404).send({ error: 'Set not found' });
    const data = parseSet(req.body ?? {}, { partial: true });
    const cols = Object.keys(data);
    if (cols.length) db.prepare(`UPDATE sets SET ${cols.map((c) => `${c} = ?`).join(', ')} WHERE id = ?`).run(...cols.map((c) => data[c]), s.id);
    return db.prepare('SELECT * FROM sets WHERE id = ?').get(s.id);
  });

  app.delete('/api/sets/:id', async (req, reply) => {
    const s = ownedSet(Number(req.params.id), req.user.id);
    if (!s) return reply.code(404).send({ error: 'Set not found' });
    db.prepare('DELETE FROM sets WHERE id = ?').run(s.id);
    return { ok: true };
  });

  // Distinct exercise names this user has logged, for autocomplete.
  app.get('/api/exercise-names', async (req) => {
    return db.prepare(`
      SELECT DISTINCT e.name FROM exercises e JOIN workouts w ON w.id = e.workout_id
      WHERE w.user_id = ? ORDER BY e.name`).all(req.user.id).map((r) => r.name);
  });

  // The last sets logged for an exercise name outside a given workout, to prefill weights.
  app.get('/api/exercises/previous', async (req) => {
    const { machine_id, name, exclude_workout } = req.query;
    const e = db.prepare(`
      SELECT e.id FROM exercises e JOIN workouts w ON w.id = e.workout_id
      WHERE w.user_id = ? AND w.id != ? AND (${machine_id ? 'e.machine_id = ?' : 'e.name = ? COLLATE NOCASE'})
        AND EXISTS (SELECT 1 FROM sets s WHERE s.exercise_id = e.id)
      ORDER BY w.started_at DESC LIMIT 1`).get(req.user.id, Number(exclude_workout) || 0, machine_id ? Number(machine_id) : String(name ?? ''));
    return e ? db.prepare('SELECT * FROM sets WHERE exercise_id = ? ORDER BY position').all(e.id) : [];
  });
}

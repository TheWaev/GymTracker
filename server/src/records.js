import { db } from './db.js';

const KG_PER_LB = 0.45359237;
const toKg = (s) => (s.unit === 'lb' ? s.weight * KG_PER_LB : s.weight);
const fromKg = (kg, unit) => (unit === 'lb' ? kg / KG_PER_LB : kg);

// A personal best is the heaviest working set; at the same weight, more reps wins.
function isBetter(a, b) {
  if (!b) return true;
  const diff = toKg(a) - toKg(b);
  return diff > 1e-6 || (Math.abs(diff) <= 1e-6 && a.reps > b.reps);
}

const counts = (s) => s.kind !== 'warmup' && s.reps > 0 && s.weight > 0;

function bestOf(sets) {
  let best = null;
  for (const s of sets) if (counts(s) && isBetter(s, best)) best = s;
  return best;
}

// The best set logged for this exercise before a given time, matching by machine or by name.
function bestBefore(userId, exercise, before) {
  const sets = db.prepare(`
    SELECT s.weight, s.unit, s.reps, s.kind FROM sets s
    JOIN exercises e ON e.id = s.exercise_id JOIN workouts w ON w.id = e.workout_id
    WHERE w.user_id = ? AND w.started_at < ? AND ${exercise.machine_id ? 'e.machine_id = ?' : 'e.name = ? COLLATE NOCASE'}`)
    .all(userId, before, exercise.machine_id ?? exercise.name);
  return bestOf(sets);
}

// Mark the PB set in each exercise of a loaded workout. The first time on an exercise isn't a PB:
// there's nothing to beat yet.
export function markRecords(workout, userId) {
  for (const e of workout.exercises) {
    const previous = bestBefore(userId, e, workout.started_at);
    const best = bestOf(e.sets);
    e.pb_set_id = previous && best && isBetter(best, previous) ? best.id : null;
    e.previous_best = previous ? { weight: previous.weight, unit: previous.unit, reps: previous.reps } : null;
  }
  return workout;
}

function weekStart(date) {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); // Monday
  return d;
}
const dayKey = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export function insights(userId, unit) {
  const rows = db.prepare(`
    SELECT w.id AS workout_id, w.started_at, e.id AS exercise_id, e.name, e.machine_id, m.category,
           s.id AS set_id, s.weight, s.unit, s.reps, s.kind, s.duration_s
    FROM workouts w
    LEFT JOIN exercises e ON e.workout_id = w.id
    LEFT JOIN machines m ON m.id = e.machine_id
    LEFT JOIN sets s ON s.exercise_id = e.id
    WHERE w.user_id = ?
    ORDER BY w.started_at, w.id, e.position, s.position`).all(userId);

  const now = new Date();
  const thisWeek = weekStart(now);
  const weeks = Array.from({ length: 12 }, (_, i) => {
    const start = new Date(thisWeek);
    start.setDate(start.getDate() - 7 * (11 - i));
    return { start: dayKey(start), workouts: 0, sets: 0, volume: 0, cardio_min: 0, prs: 0 };
  });
  const weekIndex = new Map(weeks.map((w, i) => [w.start, i]));

  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const lastMonthStart = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  // Last month up to the same point, so "this month so far" is compared fairly: on the 3rd, against the 1st-3rd of last
  // month rather than all of it. Capped at the end of last month (e.g. on 31 March, all of February).
  const sameDayLastMonth = new Date(Math.min(lastMonthStart.getTime() + (now - monthStart), monthStart.getTime()));
  const empty = () => ({ workouts: 0, sets: 0, volume: 0, cardio_min: 0, prs: 0 });
  const month = empty();
  const lastMonth = empty();
  const lastMonthToDate = empty();
  const periodsFor = (date) => [
    ...(date >= monthStart ? [month] : []),
    ...(date >= lastMonthStart && date < monthStart ? [lastMonth] : []),
    ...(date >= lastMonthStart && date < sameDayLastMonth ? [lastMonthToDate] : []),
  ];
  const since30 = new Date(now.getTime() - 30 * 864e5);
  const categories = new Map();
  const workoutWeeks = new Set();

  // Walk history in date order, one workout at a time, comparing each workout's best set per
  // exercise with the best from all earlier workouts.
  const bests = new Map(); // exercise key -> best set before the current workout
  let current = new Map(); // exercise key -> best set in the current workout
  const records = [];
  const closeWorkout = () => {
    for (const [key, set] of current) {
      const prev = bests.get(key);
      if (prev && isBetter(set, prev)) {
        const date = new Date(set.started_at);
        for (const p of periodsFor(date)) p.prs++;
        const wk = weekIndex.get(dayKey(weekStart(date)));
        if (wk !== undefined) weeks[wk].prs++;
        records.push({ name: set.name, machine_id: set.machine_id, workout_id: set.workout_id, date: set.started_at,
          weight: set.weight, unit: set.unit, reps: set.reps, previous: { weight: prev.weight, unit: prev.unit, reps: prev.reps } });
      }
      if (isBetter(set, prev)) bests.set(key, set);
    }
    current = new Map();
  };
  const workoutsSeen = new Set();
  let total = 0;

  for (const r of rows) {
    const started = new Date(r.started_at);
    const wk = weekIndex.get(dayKey(weekStart(started)));
    const periods = periodsFor(started);
    if (!workoutsSeen.has(r.workout_id)) {
      closeWorkout();
      workoutsSeen.add(r.workout_id);
      total++;
      workoutWeeks.add(dayKey(weekStart(started)));
      if (wk !== undefined) weeks[wk].workouts++;
      for (const p of periods) p.workouts++;
    }
    if (!r.set_id) continue;
    const working = r.kind !== 'warmup';
    // Warm-ups aren't training volume, and aren't counted as sets either.
    const volume = working ? fromKg(toKg(r), unit) * r.reps : 0;
    const cardio = (r.duration_s ?? 0) / 60;
    for (const p of wk !== undefined ? [weeks[wk], ...periods] : periods) {
      p.sets += working ? 1 : 0;
      p.volume += volume;
      p.cardio_min += cardio;
    }
    if (working && started >= since30) {
      const cat = r.category || 'Other';
      categories.set(cat, (categories.get(cat) ?? 0) + 1);
    }

    if (!counts(r)) continue;
    const key = r.machine_id ? `m${r.machine_id}` : `n${r.name.toLowerCase()}`;
    if (isBetter(r, current.get(key))) current.set(key, r);
  }
  closeWorkout();

  // Consecutive weeks with a workout, counting back from this week (or last week if this one is still empty).
  let streak = 0;
  const cursor = new Date(thisWeek);
  if (!workoutWeeks.has(dayKey(cursor))) cursor.setDate(cursor.getDate() - 7);
  while (workoutWeeks.has(dayKey(cursor))) { streak++; cursor.setDate(cursor.getDate() - 7); }

  const round = (o) => ({ ...o, volume: Math.round(o.volume), cardio_min: Math.round(o.cardio_min) });
  return {
    unit,
    total_workouts: total,
    streak_weeks: streak,
    month: round(month),
    last_month: round(lastMonth),
    last_month_to_date: round(lastMonthToDate),
    weeks: weeks.map(round),
    categories: [...categories.entries()].map(([category, sets]) => ({ category, sets })).sort((a, b) => b.sets - a.sets),
    // Latest PB per exercise, newest first.
    records: records.reverse().filter((r, i, all) => all.findIndex((o) => o.machine_id === r.machine_id && o.name === r.name) === i).slice(0, 6),
  };
}

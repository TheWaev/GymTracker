import { getToken, serverUrl, type Unit, type Workout } from './api';

// The Android app's "workout in progress" notification: one tap logs the last set again, "Different…" takes a typed
// set (42.5x10), and "Open" comes back to the app. The native side (WorkoutNotification.kt) draws it and logs sets
// straight to the server, so it keeps working when the app has been closed in the background. Elsewhere (the website,
// desktop, iOS for now) there is no bridge and these do nothing.

interface Bridge { showWorkout(state: string): void; clearWorkout(): void }
const bridge = () => (window as unknown as { RepFoundryNative?: Bridge }).RepFoundryNative;

/** Fired by the native side after it logs a set, so an open workout page can reload. */
export const NATIVE_SET_LOGGED = 'repfoundry:set-logged';

/**
 * Shows or refreshes the notification for a live workout, or removes it when the workout has finished. Its sets go
 * to the open exercise when that's a strength one, otherwise to the strength exercise with the newest set.
 */
export function syncWorkoutNotification(workout: Workout | null, unit: Unit, openId: number | null = null) {
  const native = bridge();
  if (!native) return;
  const token = getToken();
  if (!workout || workout.finished_at || !token) return native.clearWorkout();

  const strength = workout.exercises.filter((e) => e.kind !== 'cardio');
  const newest = (e: (typeof strength)[number]) => Math.max(0, ...e.sets.map((s) => s.id));
  const exercise = strength.find((e) => e.id === openId)
    ?? [...strength].sort((a, b) => newest(b) - newest(a))[0]
    ?? null;
  const last = exercise?.sets[exercise.sets.length - 1] ?? null;
  const allSets = workout.exercises.reduce((n, e) => n + e.sets.length, 0);

  native.showWorkout(JSON.stringify({
    server: serverUrl(),
    token,
    workoutId: workout.id,
    workoutName: workout.name,
    startedAt: new Date(workout.started_at).getTime(),
    exerciseId: exercise?.id ?? null,
    exerciseName: exercise?.name ?? null,
    unit: last?.unit ?? unit,
    // Numbered like the app's set table: warm-ups (W) don't count, so the next working set is this.
    setNumber: (exercise?.sets.filter((x) => x.kind !== 'warmup').length ?? 0) + 1,
    exerciseSets: exercise?.sets.length ?? 0,
    workoutSets: allSets,
    exerciseCount: workout.exercises.length,
    // A repeated warm-up becomes a working set, as in the app's own logger.
    last: last ? { weight: last.weight, reps: last.reps, kind: last.kind === 'warmup' ? 'working' : last.kind } : null,
  }));
}

export function clearWorkoutNotification() {
  bridge()?.clearWorkout();
}

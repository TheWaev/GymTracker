import { isTauri } from '@tauri-apps/api/core';

export type Unit = 'kg' | 'lb';
export type SetKind = 'warmup' | 'working' | 'drop' | 'failure';

export type Provider = 'google' | 'apple';
export interface User {
  id: number; username: string; display_name: string; unit: Unit; height_cm: number | null;
  has_password: boolean; identities: Provider[];
  /** When the profile picture last changed, or null without one. Changes whenever a new picture is saved. */
  avatar_updated_at: string | null;
  /** Whether the optional "about you" questions have been shown (answered or skipped). */
  demographics_asked: boolean;
  is_admin: boolean;
  /** Reps a new set starts at when there's no earlier set of that exercise to copy. */
  default_reps: number;
}

export type DemographicField = 'age_band' | 'region' | 'gender' | 'experience';
export type DemographicValues = Record<DemographicField, string | null>;
export interface Demographics {
  asked: boolean;
  values: DemographicValues;
  options: Record<DemographicField, { label: string; options: { value: string; label: string }[] }>;
}
export interface Analytics {
  /** Groups smaller than this are hidden (their numbers are null). */
  min_group: number;
  active_days: number;
  total_users: number;
  answered: number | null;
  fields: {
    field: DemographicField;
    label: string;
    groups: { value: string | null; label: string; users: number | null; active_share: number | null; workouts_per_user: number | null }[];
  }[];
}
export type ExerciseKind = 'strength' | 'cardio';
export type Equipment = 'barbell' | 'dumbbell' | 'kettlebell' | 'bodyweight';
/** A Precor multi-station: one QR code on every station, so scanning it lists each station's exercises to pick from. */
export interface MultiStation {
  name: string;
  stations: { name: string; machines: Pick<Machine, 'id' | 'name' | 'muscles' | 'category' | 'kind' | 'equipment'>[] }[];
}
export interface Machine {
  id: number;
  name: string;
  brand: string | null;
  qr_value: string | null;
  category: string | null;
  muscles: string | null;
  instructions: string | null;
  info_url: string | null;
  weight_stack: string | null;
  kind: ExerciseKind;
  /** Set for free-weight exercises; null for machines. */
  equipment: Equipment | null;
  /** What "level" means on a cardio machine, e.g. "Incline (%)". */
  level_label: string | null;
  my_notes?: string;
  /** Whether this user may change or delete it: they added it, or they are an admin. */
  can_edit?: boolean;
  last_used?: string | null;
  discovered?: boolean;
}
export interface WorkoutSet {
  id: number;
  exercise_id: number;
  position: number;
  weight: number;
  unit: Unit;
  reps: number;
  kind: SetKind;
  rpe: number | null;
  notes: string | null;
  created_at: string;
  // Cardio sets use these instead of weight and reps.
  duration_s: number | null;
  distance_m: number | null;
  calories: number | null;
  level: number | null;
  heart_rate: number | null;
}
export interface Exercise {
  id: number;
  workout_id: number;
  machine_id: number | null;
  machine_name: string | null;
  name: string;
  position: number;
  notes: string | null;
  kind: ExerciseKind;
  level_label: string | null;
  /** The machine's muscle group and equipment, for its icon. */
  category: string | null;
  equipment: Equipment | null;
  sets: WorkoutSet[];
  /** The set that beat every earlier workout on this exercise, if any. */
  pb_set_id: number | null;
  previous_best: { weight: number; unit: Unit; reps: number } | null;
}
export interface Workout {
  id: number;
  name: string;
  notes: string | null;
  started_at: string;
  finished_at: string | null;
  exercises: Exercise[];
}
export interface WorkoutSummary extends Omit<Workout, 'exercises'> {
  exercise_count: number;
  set_count: number;
  exercise_names: string | null;
}
export interface WeekStats { start: string; workouts: number; sets: number; volume: number; cardio_min: number; prs: number }
/** prs: personal bests set in the period. */
export interface PeriodStats { workouts: number; sets: number; volume: number; cardio_min: number; prs: number }
export interface BodyEntry { id: number; measured_at: string; weight: number; unit: Unit; notes: string | null }
export interface PersonalRecord {
  name: string;
  machine_id: number | null;
  workout_id: number;
  date: string;
  weight: number;
  unit: Unit;
  reps: number;
  previous: { weight: number; unit: Unit; reps: number };
}
export interface Insights {
  unit: Unit;
  total_workouts: number;
  streak_weeks: number;
  month: PeriodStats;
  last_month: PeriodStats;
  /** Last month up to the same day and time as now, for fair comparisons with this month so far. */
  last_month_to_date: PeriodStats;
  weeks: WeekStats[];
  categories: { category: string; sets: number }[];
  records: PersonalRecord[];
}
export interface MachineSession {
  id: number;
  notes: string | null;
  workout_id: number;
  workout_name: string;
  started_at: string;
  kind: ExerciseKind;
  sets: WorkoutSet[];
}

export const inApp = isTauri();

const SERVER_KEY = 'gt.server';
const TOKEN_KEY = 'gt.token';

function read(key: string): string | null {
  try { return localStorage.getItem(key); } catch { return null; }
}
function write(key: string, value: string | null) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch { /* storage unavailable: the session lasts until reload */ }
}

// The web app talks to its own origin. The native apps need the server's address: built in with VITE_API_URL for
// release builds (and then not shown or changeable), or typed on the sign-in screen for builds without one.
const BUILT_IN_SERVER: string | undefined = import.meta.env.VITE_API_URL;
export const serverIsBuiltIn = Boolean(BUILT_IN_SERVER);
export function serverUrl(): string {
  if (!inApp) return '';
  return (BUILT_IN_SERVER ?? read(SERVER_KEY) ?? '').replace(/\/+$/, '');
}
export function setServerUrl(url: string) { write(SERVER_KEY, url.trim().replace(/\/+$/, '') || null); }

let token = read(TOKEN_KEY);
export const getToken = () => token;
export function setToken(t: string | null) { token = t; write(TOKEN_KEY, t); }

export class ApiError extends Error {
  constructor(message: string, public status: number) { super(message); }
}

let onUnauthorised: () => void = () => {};
export function handleUnauthorised(fn: () => void) { onUnauthorised = fn; }

export async function api<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(serverUrl() + path, {
      method: init.method ?? (init.body !== undefined ? 'POST' : 'GET'),
      headers: {
        ...(init.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
    });
  } catch {
    throw new ApiError(inApp && !serverIsBuiltIn ? `Can't reach the server at ${serverUrl() || '(not set)'}` : "Can't reach the server", 0);
  }
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    if (res.status === 401 && token) { setToken(null); onUnauthorised(); }
    throw new ApiError(data?.error ?? `Request failed (${res.status})`, res.status);
  }
  return data as T;
}

/** Binary responses (the profile picture), or null on 404. */
export async function apiBlob(path: string): Promise<Blob | null> {
  const res = await fetch(serverUrl() + path, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
  if (res.status === 404) return null;
  if (!res.ok) throw new ApiError(`Request failed (${res.status})`, res.status);
  return res.blob();
}

export function localWorkoutName(date = new Date()) {
  const hour = date.getHours();
  return `${hour < 12 ? 'Morning' : hour < 17 ? 'Afternoon' : 'Evening'} workout`;
}

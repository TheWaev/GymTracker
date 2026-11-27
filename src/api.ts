import { isTauri } from '@tauri-apps/api/core';

export type Unit = 'kg' | 'lb';
export type SetKind = 'warmup' | 'working' | 'drop' | 'failure';

export interface User { id: number; username: string; display_name: string; unit: Unit }
export interface Machine {
  id: number;
  name: string;
  brand: string | null;
  model: string | null;
  qr_value: string | null;
  category: string | null;
  muscles: string | null;
  instructions: string | null;
  video_url: string | null;
  info_url: string | null;
  weight_stack: string | null;
  my_notes?: string;
  last_used?: string | null;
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
}
export interface Exercise {
  id: number;
  workout_id: number;
  machine_id: number | null;
  machine_name: string | null;
  machine_model: string | null;
  name: string;
  position: number;
  notes: string | null;
  sets: WorkoutSet[];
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
export interface MachineSession {
  id: number;
  notes: string | null;
  workout_id: number;
  workout_name: string;
  started_at: string;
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

// The web app talks to its own origin. The native apps need the server's address.
export function serverUrl(): string {
  if (!inApp) return '';
  return (read(SERVER_KEY) ?? import.meta.env.VITE_API_URL ?? '').replace(/\/+$/, '');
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
    throw new ApiError(inApp ? `Can't reach the server at ${serverUrl() || '(not set)'}` : "Can't reach the server", 0);
  }
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    if (res.status === 401 && token) { setToken(null); onUnauthorised(); }
    throw new ApiError(data?.error ?? `Request failed (${res.status})`, res.status);
  }
  return data as T;
}

export function localWorkoutName(date = new Date()) {
  const hour = date.getHours();
  return `${hour < 12 ? 'Morning' : hour < 17 ? 'Afternoon' : 'Evening'} workout`;
}

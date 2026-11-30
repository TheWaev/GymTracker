import type { Unit, WorkoutSet } from './api';

const KG_PER_LB = 0.45359237;

export function toUnit(weight: number, from: Unit, to: Unit) {
  if (from === to) return weight;
  return from === 'kg' ? weight / KG_PER_LB : weight * KG_PER_LB;
}

export function formatWeight(weight: number, unit: Unit) {
  return `${Number(weight.toFixed(2))} ${unit}`;
}

export function bestSet(sets: WorkoutSet[], unit: Unit) {
  let best: WorkoutSet | null = null;
  for (const s of sets) {
    if (s.kind === 'warmup' || s.reps === 0) continue;
    if (!best || toUnit(s.weight, s.unit, unit) > toUnit(best.weight, best.unit, unit)) best = s;
  }
  return best;
}

// Weight × reps over the working sets; warm-ups don't count.
export function volume(sets: WorkoutSet[], unit: Unit) {
  return sets.reduce((sum, s) => (s.kind === 'warmup' ? sum : sum + toUnit(s.weight, s.unit, unit) * s.reps), 0);
}

const dateFmt = new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
const timeFmt = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit' });

export const formatDate = (iso: string) => dateFmt.format(new Date(iso));
export const formatTime = (iso: string) => timeFmt.format(new Date(iso));

export function formatDuration(startIso: string, endIso: string | null) {
  const mins = Math.max(0, Math.round(((endIso ? new Date(endIso) : new Date()).getTime() - new Date(startIso).getTime()) / 60000));
  return mins < 60 ? `${mins} min` : `${Math.floor(mins / 60)} h ${mins % 60} min`;
}

export function relativeDay(iso: string) {
  const days = Math.floor((Date.now() - new Date(iso).getTime()) / 864e5);
  if (days <= 0) return 'Today';
  if (days === 1) return 'Yesterday';
  if (days < 7) return `${days} days ago`;
  return formatDate(iso);
}

// <input type="datetime-local"> works in local time without a zone: "2026-11-27T18:30".
export function toLocalInput(iso: string | Date) {
  const d = new Date(iso);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}
export const fromLocalInput = (value: string) => new Date(value).toISOString();

// Cardio: distance in km for kg users and miles for lb users.
export const distanceUnit = (unit: Unit) => (unit === 'kg' ? 'km' : 'mi');
export const metresTo = (m: number, unit: Unit) => m / (unit === 'kg' ? 1000 : 1609.344);
export const toMetres = (d: number, unit: Unit) => d * (unit === 'kg' ? 1000 : 1609.344);

export function formatClock(seconds: number) {
  const h = Math.floor(seconds / 3600), m = Math.floor((seconds % 3600) / 60), s = Math.round(seconds % 60);
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}` : `${m}:${String(s).padStart(2, '0')}`;
}

export function cardioSummary(s: WorkoutSet, unit: Unit) {
  return [
    s.duration_s ? formatClock(s.duration_s) : null,
    s.distance_m ? `${Number(metresTo(s.distance_m, unit).toFixed(2))} ${distanceUnit(unit)}` : null,
  ].filter(Boolean).join(' · ');
}

// BMI with the NHS adult ranges. It ignores muscle, so it reads high for many people who lift.
export function bmi(weight: number, unit: Unit, heightCm: number) {
  const kg = toUnit(weight, unit, 'kg');
  return kg / Math.pow(heightCm / 100, 2);
}
export function bmiCategory(value: number) {
  if (value < 18.5) return 'Underweight';
  if (value < 25) return 'Healthy weight';
  if (value < 30) return 'Overweight';
  if (value < 40) return 'Obese';
  return 'Severely obese';
}

export const KIND_LABELS = { warmup: 'Warm-up', working: 'Working', drop: 'Drop', failure: 'To failure' } as const;

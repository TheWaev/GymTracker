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

export function volume(sets: WorkoutSet[], unit: Unit) {
  return sets.reduce((sum, s) => sum + toUnit(s.weight, s.unit, unit) * s.reps, 0);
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

export const KIND_LABELS = { warmup: 'Warm-up', working: 'Working', drop: 'Drop', failure: 'To failure' } as const;

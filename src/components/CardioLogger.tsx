import { useState } from 'react';
import type { Unit, WorkoutSet } from '../api';
import { distanceUnit, metresTo, toMetres } from '../format';
import { Stepper } from './SetLogger';

export interface CardioDraft { minutes: number; distance: number; level: number; calories: number | null; heart_rate: number | null; notes: string }

export function cardioDraftFrom(s: WorkoutSet | undefined, unit: Unit): CardioDraft {
  return s
    ? { minutes: Math.round((s.duration_s ?? 0) / 6) / 10, distance: Math.round(metresTo(s.distance_m ?? 0, unit) * 100) / 100, level: s.level ?? 0, calories: null, heart_rate: null, notes: '' }
    : { minutes: 20, distance: 0, level: 0, calories: null, heart_rate: null, notes: '' };
}

// What the server stores: seconds and metres, and null for anything left at zero.
export function cardioBody(d: CardioDraft, unit: Unit) {
  return {
    duration_s: d.minutes > 0 ? Math.round(d.minutes * 60) : null,
    distance_m: d.distance > 0 ? Math.round(toMetres(d.distance, unit)) : null,
    level: d.level > 0 ? d.level : null,
    calories: d.calories || null,
    heart_rate: d.heart_rate || null,
    notes: d.notes,
  };
}

export function CardioLogger({ initial, unit, levelLabel, editing, onSubmit, onDelete, onCancel }: {
  initial: CardioDraft;
  unit: Unit;
  levelLabel: string | null;
  editing?: WorkoutSet;
  onSubmit: (draft: CardioDraft) => Promise<void>;
  onDelete?: () => Promise<void>;
  onCancel?: () => void;
}) {
  const [draft, setDraft] = useState(initial);
  const [showMore, setShowMore] = useState(Boolean(initial.calories || initial.heart_rate || initial.notes));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run(fn: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try { await fn(); } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }
  const optionalNumber = (v: string) => (v === '' ? null : Math.max(0, Math.round(Number(v)) || 0));

  return (
    <div className="logger">
      <div className="logger-grid">
        <Stepper label="Time" unit="min" value={draft.minutes} step={1} decimals onChange={(minutes) => setDraft({ ...draft, minutes })} />
        <Stepper label="Distance" unit={distanceUnit(unit)} value={draft.distance} step={0.1} decimals
          onChange={(distance) => setDraft({ ...draft, distance })} />
      </div>
      <div className="logger-grid">
        <Stepper label={levelLabel ?? 'Level'} value={draft.level} step={1} decimals onChange={(level) => setDraft({ ...draft, level })} />
        <label className="field">
          <span className="label">Calories</span>
          <input className="input" inputMode="numeric" placeholder="kcal" value={draft.calories ?? ''}
            onChange={(e) => setDraft({ ...draft, calories: optionalNumber(e.target.value) })} />
        </label>
      </div>
      <div className="chips">
        <button type="button" className="chip" aria-expanded={showMore} onClick={() => setShowMore(!showMore)}>
          {showMore ? 'Less' : 'Heart rate / note'}
        </button>
      </div>
      {showMore && (
        <div className="logger-grid" style={{ gridTemplateColumns: '120px 1fr' }}>
          <label className="field">
            <span className="label">Avg heart rate</span>
            <input className="input" inputMode="numeric" placeholder="bpm" value={draft.heart_rate ?? ''}
              onChange={(e) => setDraft({ ...draft, heart_rate: optionalNumber(e.target.value) })} />
          </label>
          <label className="field">
            <span className="label">Note</span>
            <input className="input" placeholder="e.g. intervals" value={draft.notes} onChange={(e) => setDraft({ ...draft, notes: e.target.value })} />
          </label>
        </div>
      )}
      {error && <p className="error" role="alert">{error}</p>}
      {editing ? (
        <div className="row">
          <button className="btn primary grow" disabled={busy} onClick={() => run(() => onSubmit(draft))}>Save</button>
          <button className="btn danger" disabled={busy} onClick={() => onDelete && run(onDelete)}>Delete</button>
          <button className="btn" disabled={busy} onClick={onCancel}>Cancel</button>
        </div>
      ) : (
        <button className="btn accent large block" disabled={busy} onClick={() => run(() => onSubmit(draft))}>Log session</button>
      )}
    </div>
  );
}

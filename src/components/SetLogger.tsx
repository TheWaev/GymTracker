import { useState } from 'react';
import type { SetKind, Unit, WorkoutSet } from '../api';
import { KIND_LABELS } from '../format';

export interface SetDraft { weight: number; reps: number; kind: SetKind; rpe: number | null; notes: string }

export function Stepper({ label, value, step, unit, onChange, decimals }: {
  label: string; value: number; step: number; unit?: string; decimals: boolean; onChange: (v: number) => void;
}) {
  const [text, setText] = useState<string | null>(null);
  const bump = (delta: number) => { setText(null); onChange(Math.max(0, Math.round((value + delta) * 100) / 100)); };
  return (
    <label className="field">
      <span className="label">{label}{unit ? ` (${unit})` : ''}</span>
      <div className="stepper">
        <button type="button" onClick={() => bump(-step)} aria-label={`Less ${label.toLowerCase()}`}>−</button>
        <input className="input" inputMode={decimals ? 'decimal' : 'numeric'} value={text ?? String(value)}
          onFocus={(e) => e.target.select()}
          onChange={(e) => {
            setText(e.target.value);
            const n = Number(e.target.value.replace(',', '.'));
            if (Number.isFinite(n) && n >= 0) onChange(decimals ? n : Math.round(n));
          }}
          onBlur={() => setText(null)} />
        <button type="button" onClick={() => bump(step)} aria-label={`More ${label.toLowerCase()}`}>+</button>
      </div>
    </label>
  );
}

export function SetLogger({ initial, unit, editing, onSubmit, onDelete, onCancel }: {
  initial: SetDraft;
  unit: Unit;
  editing?: WorkoutSet;
  onSubmit: (draft: SetDraft) => Promise<void>;
  onDelete?: () => Promise<void>;
  onCancel?: () => void;
}) {
  const [draft, setDraft] = useState<SetDraft>(initial);
  const [showMore, setShowMore] = useState(Boolean(initial.rpe || initial.notes));
  const [busy, setBusy] = useState(false);
  const shownUnit = editing?.unit ?? unit;

  async function run(fn: () => Promise<void>) {
    setBusy(true);
    try { await fn(); } finally { setBusy(false); }
  }

  return (
    <div className="logger">
      <div className="logger-grid">
        <Stepper label="Weight" unit={shownUnit} value={draft.weight} step={shownUnit === 'kg' ? 2.5 : 5} decimals
          onChange={(weight) => setDraft({ ...draft, weight })} />
        <Stepper label="Reps" value={draft.reps} step={1} decimals={false}
          onChange={(reps) => setDraft({ ...draft, reps })} />
      </div>

      <div className="chips" role="group" aria-label="Set type">
        {(Object.keys(KIND_LABELS) as SetKind[]).map((k) => (
          <button key={k} type="button" className="chip" aria-pressed={draft.kind === k} onClick={() => setDraft({ ...draft, kind: k })}>
            {KIND_LABELS[k]}
          </button>
        ))}
        <button type="button" className="chip" aria-expanded={showMore} onClick={() => setShowMore(!showMore)}>
          {showMore ? 'Less' : 'RPE / note'}
        </button>
      </div>

      {showMore && (
        <div className="logger-grid" style={{ gridTemplateColumns: '96px 1fr' }}>
          <label className="field">
            <span className="label">RPE</span>
            <input className="input" inputMode="decimal" placeholder="1–10" value={draft.rpe ?? ''}
              onChange={(e) => setDraft({ ...draft, rpe: e.target.value === '' ? null : Number(e.target.value) })} />
          </label>
          <label className="field">
            <span className="label">Note</span>
            <input className="input" placeholder="e.g. paused reps" value={draft.notes}
              onChange={(e) => setDraft({ ...draft, notes: e.target.value })} />
          </label>
        </div>
      )}

      {editing ? (
        <div className="row">
          <button className="btn primary grow" disabled={busy} onClick={() => run(() => onSubmit(draft))}>Save set {editing.position}</button>
          <button className="btn danger" disabled={busy} onClick={() => onDelete && run(onDelete)}>Delete</button>
          <button className="btn" disabled={busy} onClick={onCancel}>Cancel</button>
        </div>
      ) : (
        <button className="btn accent large block" disabled={busy} onClick={() => run(() => onSubmit(draft))}>
          Log set
        </button>
      )}
    </div>
  );
}

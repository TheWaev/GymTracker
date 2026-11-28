import { useState } from 'react';
import { Switch } from './Switch';

const CM_PER_INCH = 2.54;

// Height in cm or feet and inches; always reports centimetres.
export function HeightInput({ valueCm, onSave }: { valueCm: number | null; onSave: (cm: number | null) => Promise<void> }) {
  const [mode, setMode] = useState<'cm' | 'ftin'>('cm');
  const totalInches = valueCm ? valueCm / CM_PER_INCH : 0;
  const [cm, setCm] = useState(valueCm ? String(valueCm) : '');
  const [ft, setFt] = useState(valueCm ? String(Math.floor(totalInches / 12)) : '');
  const [inches, setInches] = useState(valueCm ? String(Math.round(totalInches % 12)) : '');
  const [busy, setBusy] = useState(false);

  const current = mode === 'cm'
    ? (cm ? Number(cm) : null)
    : (ft || inches ? Math.round(((Number(ft) || 0) * 12 + (Number(inches) || 0)) * CM_PER_INCH * 10) / 10 : null);

  async function save() {
    setBusy(true);
    try { await onSave(current); } finally { setBusy(false); }
  }

  return (
    <div className="stack" style={{ gap: 8 }}>
      <div><Switch label="Height unit" value={mode} onChange={setMode} options={[{ value: 'cm', label: 'cm' }, { value: 'ftin', label: 'ft / in' }]} /></div>
      <div className="row">
        {mode === 'cm' ? (
          <input className="input grow" inputMode="decimal" placeholder="e.g. 178" aria-label="Height in centimetres" value={cm} onChange={(e) => setCm(e.target.value)} />
        ) : (<>
          <input className="input grow" inputMode="numeric" placeholder="ft" aria-label="Feet" value={ft} onChange={(e) => setFt(e.target.value)} />
          <input className="input grow" inputMode="numeric" placeholder="in" aria-label="Inches" value={inches} onChange={(e) => setInches(e.target.value)} />
        </>)}
        <button type="button" className="btn" onClick={save} disabled={busy || current === valueCm}>Save</button>
      </div>
    </div>
  );
}

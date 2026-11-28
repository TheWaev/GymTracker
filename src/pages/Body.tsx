import { useEffect, useMemo, useState } from 'react';
import { api, type BodyEntry, type Unit, type User } from '../api';
import { useAuth, useUser } from '../auth';
import { LineChart } from '../components/arc/LineChart';
import { MetricCard } from '../components/arc/MetricCard';
import { HeightInput } from '../components/HeightInput';
import { TrashIcon } from '../components/Icons';
import { Header } from '../components/Layout';
import { Stepper } from '../components/SetLogger';
import { bmi, bmiCategory, formatDate, fromLocalInput, relativeDay, toLocalInput, toUnit } from '../format';
import { Switch } from '../components/Switch';

type Range = '1m' | '3m' | '1y' | 'all';
const RANGE_DAYS: Record<Range, number> = { '1m': 31, '3m': 92, '1y': 366, all: Infinity };
const RANGE_LABEL: Record<Range, string> = { '1m': '1M', '3m': '3M', '1y': '1Y', all: 'All' };

const shown = (e: BodyEntry, unit: Unit) => toUnit(e.weight, e.unit, unit);
const fmt1 = (n: number) => n.toFixed(1);

// Where a BMI sits on the NHS adult ranges, drawn from 15 to 40.
function BmiScale({ value }: { value: number }) {
  const pos = (v: number) => `${((Math.min(40, Math.max(15, v)) - 15) / 25) * 100}%`;
  return (
    <div className="bmi-scale" aria-hidden="true">
      <div className="bmi-track">
        {[18.5, 25, 30].map((b) => <span key={b} className="bmi-break" style={{ left: pos(b) }} />)}
        <span className="bmi-marker" style={{ left: pos(value) }} />
      </div>
      <div className="bmi-labels">
        {[18.5, 25, 30].map((b) => <span key={b} className="tick" style={{ left: pos(b) }}>{b}</span>)}
      </div>
    </div>
  );
}

export function Body() {
  const user = useUser();
  const { setUser } = useAuth();
  const [entries, setEntries] = useState<BodyEntry[] | null>(null);
  const [range, setRange] = useState<Range>('3m');
  const [weight, setWeight] = useState(0);
  const [when, setWhen] = useState(toLocalInput(new Date()));
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function load() {
    const data = await api<{ entries: BodyEntry[] }>('/api/body');
    setEntries(data.entries);
    const latest = data.entries[data.entries.length - 1];
    if (latest) setWeight(Math.round(shown(latest, user.unit) * 10) / 10);
  }
  useEffect(() => { load().catch((e) => setError(e.message)); }, []);

  async function add() {
    setBusy(true);
    setError(null);
    try {
      await api('/api/body', { body: { weight, unit: user.unit, measured_at: fromLocalInput(when), notes: note } });
      setNote('');
      setWhen(toLocalInput(new Date()));
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function remove(id: number) {
    if (!confirm('Delete this weigh-in?')) return;
    await api(`/api/body/${id}`, { method: 'DELETE' });
    await load();
  }
  async function saveHeight(cm: number | null) {
    try {
      setUser(await api<User>('/api/me', { method: 'PATCH', body: { height_cm: cm } }));
    } catch (e) {
      setError((e as Error).message);
    }
  }

  const visible = useMemo(() => {
    if (!entries?.length) return [];
    const cutoff = Date.now() - RANGE_DAYS[range] * 864e5;
    return entries.filter((e) => new Date(e.measured_at).getTime() >= cutoff);
  }, [entries, range]);

  const latest = entries?.[entries.length - 1];
  // Change against the last weigh-in at least 30 days before the latest one.
  const monthAgo = latest && entries!.slice().reverse().find((e) => new Date(latest.measured_at).getTime() - new Date(e.measured_at).getTime() >= 30 * 864e5);
  const change = latest && monthAgo ? shown(latest, user.unit) - shown(monthAgo, user.unit) : null;
  const bmiValue = latest && user.height_cm ? bmi(latest.weight, latest.unit, user.height_cm) : null;

  return (
    <>
      <Header title="Body" />
      <main className="page">
        {latest ? (
          <section className="arc-metrics fade-up">
            {/* Weight change is shown neutrally: whether up or down is good depends on your goal. */}
            <MetricCard label="Weight" value={shown(latest, user.unit)} format={fmt1} suffix={user.unit}
              change={change === null ? undefined : `${change > 0 ? '▲' : change < 0 ? '▼' : ''} ${fmt1(Math.abs(change))}`} trend="flat"
              context={change === null ? `Weighed ${relativeDay(latest.measured_at).toLowerCase()}` : 'Change over 30 days'} />
            {bmiValue ? (
              <MetricCard label="BMI" value={bmiValue} format={fmt1} change={bmiCategory(bmiValue)} trend="flat"
                context={<BmiScale value={bmiValue} />} />
            ) : (
              <div className="arc-metric"><div className="arc-metric-top"><span>BMI</span></div>
                <p style={{ marginTop: 0 }}>Add your height below to see your BMI.</p></div>
            )}
          </section>
        ) : entries && (
          <div className="card empty"><p>Log your first weigh-in to start tracking your weight and BMI.</p></div>
        )}
        {bmiValue && (
          <p className="muted" style={{ fontSize: '0.8125rem' }}>
            BMI uses the NHS adult ranges. It doesn't account for muscle, so it can read high if you lift.
          </p>
        )}

        <section className="arc-panel">
          <h3>Log a weigh-in</h3>
          <div className="logger-grid" style={{ gridTemplateColumns: '1fr' }}>
            <Stepper label="Weight" unit={user.unit} value={weight} step={0.1} decimals onChange={setWeight} />
          </div>
          <label className="field">
            <span>When</span>
            <input className="input" type="datetime-local" value={when} max={toLocalInput(new Date())} onChange={(e) => setWhen(e.target.value)} />
          </label>
          <label className="field">
            <span>Note <span className="muted">(optional)</span></span>
            <input className="input" placeholder="e.g. morning, before breakfast" value={note} onChange={(e) => setNote(e.target.value)} />
          </label>
          {error && <p className="error" role="alert">{error}</p>}
          <button className="btn accent large block" onClick={add} disabled={busy || weight <= 0}>Log weight</button>
        </section>

        {!user.height_cm && (
          <section className="arc-panel">
            <h3>Your height</h3>
            <p className="muted" style={{ fontSize: '0.875rem' }}>Used to work out your BMI. You can change it in Settings.</p>
            <HeightInput valueCm={user.height_cm} onSave={saveHeight} />
          </section>
        )}

        {entries && entries.length > 0 && (
          <section className="arc-panel">
            <div className="spread wrap-row">
              <h3>Weight ({user.unit})</h3>
              <Switch label="Time range" value={range} onChange={setRange}
                options={(Object.keys(RANGE_LABEL) as Range[]).map((r) => ({ value: r, label: RANGE_LABEL[r] }))} />
            </div>
            {visible.length >= 2
              ? <LineChart key={range} label="Body weight" unit={user.unit} format={fmt1}
                  points={visible.map((e) => ({ t: new Date(e.measured_at).getTime(), value: shown(e, user.unit), title: formatDate(e.measured_at) }))} />
              : <p className="muted" style={{ fontSize: '0.875rem' }}>Log at least two weigh-ins in this range to see a trend.</p>}
            <details className="table-view">
              <summary className="label">All weigh-ins</summary>
              <ul className="list" style={{ marginTop: 8 }}>
                {entries.slice().reverse().map((e) => (
                  <li key={e.id} className="spread" style={{ padding: '8px 0' }}>
                    <div>
                      <div className="mono" style={{ fontWeight: 500 }}>{fmt1(shown(e, user.unit))} {user.unit}</div>
                      <div className="muted" style={{ fontSize: '0.8125rem' }}>{formatDate(e.measured_at)}{e.notes ? ` · ${e.notes}` : ''}</div>
                    </div>
                    <button className="icon-btn" onClick={() => remove(e.id)} aria-label={`Delete weigh-in from ${formatDate(e.measured_at)}`}><TrashIcon /></button>
                  </li>
                ))}
              </ul>
            </details>
          </section>
        )}
      </main>
    </>
  );
}

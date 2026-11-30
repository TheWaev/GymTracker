import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { api, localWorkoutName, type Machine, type MachineSession, type WorkoutSet } from '../api';
import { useUser } from '../auth';
import { ChevronRight, EditIcon, ExternalIcon, PlusIcon } from '../components/Icons';
import { EQUIPMENT_LABEL, MachineIcon } from '../components/MachineIcons';
import { Header } from '../components/Layout';
import { MetricCard } from '../components/arc/MetricCard';
import { Sparkline } from '../components/arc/Sparkline';
import { bestSet, cardioSummary, distanceUnit, formatClock, formatWeight, KIND_LABELS, metresTo, relativeDay, toUnit } from '../format';


// A cardio session's totals across its entries.
function totals(sets: WorkoutSet[]) {
  return sets.reduce((t, s) => ({ seconds: t.seconds + (s.duration_s ?? 0), metres: t.metres + (s.distance_m ?? 0) }), { seconds: 0, metres: 0 });
}

export function MachineDetail() {
  const { id } = useParams();
  const user = useUser();
  const navigate = useNavigate();
  const { scanned, discovered, workoutId } = (useLocation().state ?? {}) as { scanned?: boolean; discovered?: boolean; workoutId?: number };
  const [machine, setMachine] = useState<Machine | null>(null);
  const [history, setHistory] = useState<MachineSession[]>([]);
  const [notes, setNotes] = useState('');
  const [notesSaved, setNotesSaved] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api<Machine>(`/api/machines/${id}`).then((m) => { setMachine(m); setNotes(m.my_notes ?? ''); }).catch((e) => setError(e.message));
    api<MachineSession[]>(`/api/machines/${id}/history`).then(setHistory).catch(() => {});
  }, [id]);

  async function logSets() {
    setBusy(true);
    try {
      const { workout_id, exercise_id } = await api<{ workout_id: number; exercise_id: number }>(
        workoutId ? `/api/workouts/${workoutId}/exercises` : '/api/workouts/active/exercises',
        { body: { machine_id: Number(id), workout_name: localWorkoutName() } });
      navigate(`/workouts/${workout_id}#exercise-${exercise_id}`);
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  async function saveNotes() {
    await api(`/api/machines/${id}`, { method: 'PATCH', body: { my_notes: notes } });
    setNotesSaved(true);
  }

  if (error && !machine) return (<><Header title="Machine" back /><main className="page"><p className="error">{error}</p></main></>);
  if (!machine) return <Header title="" back />;

  const sessions = history.filter((h) => h.sets.length > 0);
  const tops = sessions.map((s) => bestSet(s.sets, user.unit)).filter((s) => s !== null);
  const allTime = bestSet(tops, user.unit);
  const last = sessions[0];
  const lastTop = last && bestSet(last.sets, user.unit);
  const cardio = machine.kind === 'cardio';
  const cardioTotals = sessions.map((s) => totals(s.sets));
  const byDistance = cardioTotals.some((t) => t.metres > 0);
  const longest = cardioTotals.reduce((best, t) => (byDistance ? t.metres > best.metres : t.seconds > best.seconds) ? t : best, { seconds: 0, metres: 0 });
  const describe = (t: { seconds: number; metres: number }) => [
    t.seconds ? formatClock(t.seconds) : '', t.metres ? `${Number(metresTo(t.metres, user.unit).toFixed(2))} ${distanceUnit(user.unit)}` : '',
  ].filter(Boolean).join(' · ') || '–';
  const steps = (machine.instructions ?? '').split('\n').map((s) => s.trim()).filter(Boolean);

  return (
    <>
      <Header title={machine.name} back actions={machine.can_edit && (
        <Link to={`/machines/${machine.id}/edit`} className="icon-btn" aria-label="Edit machine" style={{ marginRight: -12 }}><EditIcon /></Link>
      )} />
      <main className="page">
        <div className="row" style={{ alignItems: 'flex-start', gap: 16 }}>
          <MachineIcon machine={machine} size="lg" />
          <div className="stack grow" style={{ gap: 6 }}>
            <div className="row wrap" style={{ gap: 8 }}>
              {scanned && <span className="badge good"><span className="lamp" />Scanned</span>}
              {discovered && <span className="badge">Added from Precor</span>}
              {machine.equipment && <span className="badge">{EQUIPMENT_LABEL[machine.equipment]}</span>}
              {machine.category && <span className="badge">{machine.category}</span>}
            </div>
            <h1>{machine.name}</h1>
            {machine.muscles && <p className="muted">{machine.muscles}</p>}
          </div>
        </div>

        <button className="btn accent large block" onClick={logSets} disabled={busy}>
          <PlusIcon />{workoutId ? 'Add to workout' : cardio ? 'Log a session' : machine.equipment ? 'Log sets' : 'Log sets on this machine'}
        </button>
        {error && <p className="error">{error}</p>}

        <section className="stack">
          <span className="label">Your numbers</span>
          {sessions.length === 0 ? (
            <div className="arc-metric"><div className="arc-metric-top"><span>No sessions yet</span></div>
              <p style={{ marginTop: 0 }}>Log {cardio ? 'a session' : 'some sets'} and your numbers will show here.</p></div>
          ) : cardio ? (() => {
            const lastT = cardioTotals[0];
            const dist = (t: { metres: number }) => Math.round(metresTo(t.metres, user.unit) * 100) / 100;
            const fmt2 = (n: number) => String(Number(n.toFixed(2)));
            return (<>
              <div className="arc-metrics">
                <MetricCard label="Last session" value={byDistance ? dist(lastT) : Math.round(lastT.seconds / 60)} format={byDistance ? fmt2 : undefined}
                  suffix={byDistance ? distanceUnit(user.unit) : 'min'} context={`${formatClock(lastT.seconds)} · ${relativeDay(last.started_at)}`} />
                <MetricCard label={byDistance ? 'Furthest' : 'Longest'} value={byDistance ? dist(longest) : Math.round(longest.seconds / 60)}
                  format={byDistance ? fmt2 : undefined} suffix={byDistance ? distanceUnit(user.unit) : 'min'} context={formatClock(longest.seconds)} />
                <MetricCard label="Sessions" value={sessions.length} context={`Last ${relativeDay(last.started_at).toLowerCase()}`} />
              </div>
              {sessions.length >= 2 && (
                <div className="arc-panel arc-spark-panel">
                  <div className="arc-spark-caption"><span>{byDistance ? 'Distance' : 'Time'} per session</span><strong>{describe(lastT)}</strong></div>
                  <Sparkline label={`${byDistance ? 'Distance' : 'Time'} over your last ${sessions.length} sessions`}
                    values={cardioTotals.slice().reverse().map((t) => (byDistance ? t.metres : t.seconds))} />
                </div>
              )}
            </>);
          })() : (<>
            <div className="arc-metrics">
              {lastTop && <MetricCard label="Last top set" value={lastTop.weight} format={(n) => String(Number(n.toFixed(2)))} suffix={lastTop.unit}
                context={`${lastTop.reps} reps · ${relativeDay(last.started_at)}`} />}
              {allTime && <MetricCard label="Best" value={allTime.weight} format={(n) => String(Number(n.toFixed(2)))} suffix={allTime.unit}
                change={tops.length > 1 && allTime === lastTop ? 'PB' : undefined} trend="up" context={`${allTime.reps} reps`} />}
              <MetricCard label="Sessions" value={sessions.length} context={`Last ${relativeDay(last.started_at).toLowerCase()}`} />
            </div>
            {tops.length >= 2 && (
              <div className="arc-panel arc-spark-panel">
                <div className="arc-spark-caption"><span>Top set per session</span><strong>{formatWeight(tops[0].weight, tops[0].unit)}</strong></div>
                <Sparkline label={`Top set weight over your last ${tops.length} sessions`}
                  values={tops.slice().reverse().map((s) => toUnit(s.weight, s.unit, user.unit))} />
              </div>
            )}
          </>)}
        </section>

        <section className="stack">
          <label className="field">
            <span className="label">My setup</span>
            <textarea className="input" placeholder={cardio ? 'Seat height, favourite programme…' : machine.equipment ? 'Grip, stance, bench angle…' : 'Seat position, pad height, range setting…'} value={notes}
              onChange={(e) => { setNotes(e.target.value); setNotesSaved(false); }} onBlur={() => !notesSaved && saveNotes()}
              style={{ minHeight: 72 }} />
          </label>
        </section>

        {/* Setup steps and machine details, folded away until needed. */}
        <details className="card howto">
          <summary>
            <h3>How to use it</h3>
            <span className="row" style={{ gap: 8 }}>
              {steps.length > 0 && <span className="label">{steps.length} steps</span>}
              <ChevronRight className="chev" />
            </span>
          </summary>
          <div className="stack">
            {steps.length > 0 && <ol className="steps">{steps.map((s, i) => <li key={i}>{s}</li>)}</ol>}
            <dl className="facts">
              {machine.brand && <><dt className="label">Brand</dt><dd>{machine.brand}</dd></>}
              {machine.equipment && <><dt className="label">Equipment</dt><dd>{EQUIPMENT_LABEL[machine.equipment]}</dd></>}
              {machine.weight_stack && <><dt className="label">Weight stack</dt><dd>{machine.weight_stack}</dd></>}
            </dl>
            {machine.info_url && (
              <a className="btn small" href={machine.info_url} target="_blank" rel="noreferrer" style={{ justifySelf: 'start' }}>
                <ExternalIcon />Manufacturer page
              </a>
            )}
          </div>
        </details>

        {sessions.length > 0 && (
          <section className="stack">
            <span className="label">Previous sessions</span>
            {sessions.slice(0, 8).map((s) => (
              <Link key={s.id} to={`/workouts/${s.workout_id}`} className="card stack" style={{ textDecoration: 'none', gap: 8 }}>
                <div className="spread">
                  <span style={{ fontWeight: 500 }}>{relativeDay(s.started_at)}</span>
                  <span className="label">{cardio ? describe(totals(s.sets)) : `${s.sets.length} sets`}</span>
                </div>
                <div className="row wrap mono" style={{ gap: '4px 12px', fontSize: '0.8125rem' }}>
                  {s.sets.map((set) => cardio ? (
                    <span key={set.id}>{cardioSummary(set, user.unit)}{set.level ? ` · L${set.level}` : ''}</span>
                  ) : (
                    <span key={set.id} className={set.kind === 'warmup' ? 'muted' : undefined}
                      title={KIND_LABELS[set.kind]}>
                      {Number(set.weight.toFixed(2))}{set.unit} × {set.reps}{set.kind === 'drop' ? ' ↓' : set.kind === 'failure' ? ' F' : ''}
                    </span>
                  ))}
                </div>
              </Link>
            ))}
          </section>
        )}
      </main>
    </>
  );
}

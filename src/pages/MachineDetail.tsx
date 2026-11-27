import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { api, localWorkoutName, type Machine, type MachineSession } from '../api';
import { useUser } from '../auth';
import { EditIcon, ExternalIcon, PlusIcon } from '../components/Icons';
import { Header } from '../components/Layout';
import { bestSet, formatWeight, KIND_LABELS, relativeDay, toUnit } from '../format';

function Sparkline({ values }: { values: number[] }) {
  if (values.length < 2) return null;
  const min = Math.min(...values), max = Math.max(...values);
  const range = max - min || 1;
  const points = values.map((v, i) => [(i / (values.length - 1)) * 100, 28 - ((v - min) / range) * 24] as const);
  const d = points.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(2)},${y.toFixed(2)}`).join(' ');
  const [lx, ly] = points[points.length - 1];
  return (
    <svg className="spark" viewBox="-2 0 104 32" preserveAspectRatio="none" role="img" aria-label="Top set weight over time">
      <path d={d} />
      <circle cx={lx} cy={ly} r="1.6" />
    </svg>
  );
}

export function MachineDetail() {
  const { id } = useParams();
  const user = useUser();
  const navigate = useNavigate();
  const scanned = Boolean((useLocation().state as { scanned?: boolean } | null)?.scanned);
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
        '/api/workouts/active/exercises', { body: { machine_id: Number(id), workout_name: localWorkoutName() } });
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
  const steps = (machine.instructions ?? '').split('\n').map((s) => s.trim()).filter(Boolean);

  return (
    <>
      <Header title={machine.name} back actions={
        <Link to={`/machines/${machine.id}/edit`} className="icon-btn" aria-label="Edit machine" style={{ marginRight: -12 }}><EditIcon /></Link>
      } />
      <main className="page">
        <div className="stack" style={{ gap: 6 }}>
          <div className="row wrap" style={{ gap: 8 }}>
            {scanned && <span className="badge good"><span className="lamp" />Scanned</span>}
            {machine.category && <span className="badge">{machine.category}</span>}
          </div>
          <h1>{machine.name}</h1>
          <p className="muted">{[machine.brand, machine.model].filter(Boolean).join(' ')}</p>
        </div>

        <button className="btn accent large block" onClick={logSets} disabled={busy}>
          <PlusIcon />Log sets on this machine
        </button>
        {error && <p className="error">{error}</p>}

        <section className="stack">
          <span className="label">Your numbers</span>
          <div className="stat-row">
            <div className="stat">
              <span className="label">Last top set</span>
              <span className="value">{lastTop ? formatWeight(lastTop.weight, lastTop.unit) : '–'}</span>
              <span className="label">{lastTop ? `${lastTop.reps} reps` : 'No sessions'}</span>
            </div>
            <div className="stat">
              <span className="label">Best</span>
              <span className="value">{allTime ? formatWeight(allTime.weight, allTime.unit) : '–'}</span>
              <span className="label">{allTime ? `${allTime.reps} reps` : ' '}</span>
            </div>
            <div className="stat">
              <span className="label">Sessions</span>
              <span className="value">{sessions.length}</span>
              <span className="label">{last ? relativeDay(last.started_at) : ' '}</span>
            </div>
          </div>
          <Sparkline values={tops.slice().reverse().map((s) => toUnit(s.weight, s.unit, user.unit))} />
        </section>

        <section className="stack">
          <label className="field">
            <span className="label">My setup</span>
            <textarea className="input" placeholder="Seat position, pad height, range setting…" value={notes}
              onChange={(e) => { setNotes(e.target.value); setNotesSaved(false); }} onBlur={() => !notesSaved && saveNotes()}
              style={{ minHeight: 72 }} />
          </label>
        </section>

        {machine.video_url && (
          <section className="stack">
            <span className="label">How to use it</span>
            <div className="video">
              <iframe src={machine.video_url} title={`${machine.name} instructions video`} loading="lazy"
                allow="autoplay; fullscreen; picture-in-picture" allowFullScreen />
            </div>
          </section>
        )}

        {steps.length > 0 && (
          <section className="card stack">
            <h3>Instructions</h3>
            <ol className="steps">{steps.map((s, i) => <li key={i}>{s}</li>)}</ol>
          </section>
        )}

        <section className="card stack">
          <h3>Machine details</h3>
          <dl className="facts">
            {machine.brand && <><dt className="label">Brand</dt><dd>{machine.brand}</dd></>}
            {machine.model && <><dt className="label">Model</dt><dd>{machine.model}</dd></>}
            {machine.muscles && <><dt className="label">Muscles</dt><dd>{machine.muscles}</dd></>}
            {machine.weight_stack && <><dt className="label">Weight stack</dt><dd>{machine.weight_stack}</dd></>}
            {machine.qr_value && <><dt className="label">QR code</dt><dd className="mono" style={{ wordBreak: 'break-all', fontSize: '0.8125rem' }}>{machine.qr_value}</dd></>}
          </dl>
          {machine.info_url && (
            <a className="btn small" href={machine.info_url} target="_blank" rel="noreferrer" style={{ justifySelf: 'start' }}>
              <ExternalIcon />Manufacturer page
            </a>
          )}
        </section>

        {sessions.length > 0 && (
          <section className="stack">
            <span className="label">Previous sessions</span>
            {sessions.slice(0, 8).map((s) => (
              <Link key={s.id} to={`/workouts/${s.workout_id}`} className="card stack" style={{ textDecoration: 'none', gap: 8 }}>
                <div className="spread">
                  <span style={{ fontWeight: 500 }}>{relativeDay(s.started_at)}</span>
                  <span className="label">{s.sets.length} sets</span>
                </div>
                <div className="row wrap mono" style={{ gap: '4px 12px', fontSize: '0.8125rem' }}>
                  {s.sets.map((set) => (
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

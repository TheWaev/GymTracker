import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, localWorkoutName, type Insights as InsightsData, type Workout, type WorkoutSummary } from '../api';
import { useUser } from '../auth';
import { ChevronRight, HistoryIcon, PlusIcon, ScanIcon } from '../components/Icons';
import { Insights } from '../components/Insights';
import { AboutYouPrompt } from '../components/AboutYou';
import { Header } from '../components/Layout';
import { formatDuration, fromLocalInput, relativeDay, toLocalInput } from '../format';
import { NATIVE_SET_LOGGED, syncWorkoutNotification } from '../workoutNotification';

function PastWorkoutSheet() {
  const dialog = useRef<HTMLDialogElement>(null);
  const navigate = useNavigate();
  const [name, setName] = useState('');
  const [start, setStart] = useState('');
  const [minutes, setMinutes] = useState(60);
  const [error, setError] = useState<string | null>(null);

  function open() {
    const yesterday = new Date(Date.now() - 864e5);
    yesterday.setHours(18, 0, 0, 0);
    setStart(toLocalInput(yesterday));
    setName('');
    setError(null);
    dialog.current?.showModal();
  }
  async function submit(e: FormEvent) {
    e.preventDefault();
    try {
      const started = new Date(fromLocalInput(start));
      const finished = new Date(Math.min(started.getTime() + minutes * 60000, Date.now()));
      const w = await api<Workout>('/api/workouts', {
        body: { name: name.trim() || localWorkoutName(started), started_at: started.toISOString(), finished_at: finished.toISOString() },
      });
      dialog.current?.close();
      navigate(`/workouts/${w.id}`);
    } catch (err) {
      setError((err as Error).message);
    }
  }

  return (
    <>
      <button className="btn block" onClick={open}><HistoryIcon />Log a past workout</button>
      <dialog ref={dialog} className="sheet" onClick={(e) => e.target === dialog.current && dialog.current?.close()}>
        <form className="stack" onSubmit={submit}>
          <div className="spread">
            <h2>Log a past workout</h2>
            <button type="button" className="btn small" onClick={() => dialog.current?.close()}>Close</button>
          </div>
          <label className="field">
            <span>When did you start?</span>
            <input className="input" type="datetime-local" value={start} max={toLocalInput(new Date())}
              onChange={(e) => setStart(e.target.value)} required />
          </label>
          <label className="field">
            <span>How long did it last? (minutes)</span>
            <input className="input" type="number" inputMode="numeric" min={1} max={600} value={minutes}
              onChange={(e) => setMinutes(Number(e.target.value))} required />
          </label>
          <label className="field">
            <span>Name <span className="muted">(optional)</span></span>
            <input className="input" placeholder={start ? localWorkoutName(new Date(start)) : ''} value={name}
              onChange={(e) => setName(e.target.value)} />
          </label>
          {error && <p className="error" role="alert">{error}</p>}
          <button className="btn primary block">Add exercises</button>
        </form>
      </dialog>
    </>
  );
}

export function Home() {
  const user = useUser();
  const navigate = useNavigate();
  const [active, setActive] = useState<Workout | null | undefined>(undefined);
  const [recent, setRecent] = useState<WorkoutSummary[]>([]);
  const [insights, setInsights] = useState<InsightsData | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const load = () => {
      // Also puts back the workout notification after the app restarts (or removes a stale one).
      api<Workout | null>('/api/workouts/active')
        .then((w) => { setActive(w); syncWorkoutNotification(w, user.unit); })
        .catch((e) => setError(e.message));
      api<WorkoutSummary[]>('/api/workouts?limit=5').then(setRecent).catch(() => {});
      api<InsightsData>('/api/insights').then(setInsights).catch(() => {});
    };
    load();
    // Sets may have been logged from the notification meanwhile: reload when the app comes back or it says so.
    const reload = () => { if (!document.hidden) load(); };
    window.addEventListener(NATIVE_SET_LOGGED, reload);
    document.addEventListener('visibilitychange', reload);
    return () => {
      window.removeEventListener(NATIVE_SET_LOGGED, reload);
      document.removeEventListener('visibilitychange', reload);
    };
  }, []);

  async function start() {
    const w = await api<Workout>('/api/workouts', { body: { name: localWorkoutName() } });
    navigate(`/workouts/${w.id}`);
  }

  const setCount = active?.exercises.reduce((n, e) => n + e.sets.length, 0) ?? 0;
  const done = recent.filter((w) => w.finished_at);

  return (
    <>
      <Header title="Today" />
      {!user.demographics_asked && <AboutYouPrompt />}
      <main className="page">
        <div className="stack" style={{ gap: 4 }}>
          <span className="label">Hi {user.display_name}</span>
          <h1>Ready to train?</h1>
        </div>

        {error && <p className="error">{error}</p>}

        {active ? (
          <Link to={`/workouts/${active.id}`} className="live-card">
            <div className="grow stack" style={{ gap: 4 }}>
              <span className="badge live" style={{ justifySelf: 'start' }}><span className="lamp" />In progress</span>
              <h3>{active.name}</h3>
              <span className="muted mono" style={{ fontSize: '0.8125rem' }}>
                {formatDuration(active.started_at, null)} · {active.exercises.length} exercises · {setCount} sets
              </span>
            </div>
            <ChevronRight className="chevron" />
          </Link>
        ) : active === null && (
          <div className="stack">
            <Link to="/scan" className="btn primary large block"><ScanIcon />Scan a machine</Link>
            <button className="btn large block" onClick={start}><PlusIcon />Start an empty workout</button>
          </div>
        )}

        {active && (
          <Link to="/scan" className="btn primary large block"><ScanIcon />Scan next machine</Link>
        )}
        {active !== undefined && <PastWorkoutSheet />}

        {insights && <Insights data={insights} />}

        <section className="stack">
          <div className="spread">
            <span className="label">Recent workouts</span>
            {done.length > 0 && <Link to="/history" className="label">See all</Link>}
          </div>
          {done.length === 0 ? (
            <div className="card empty">
              <p>No finished workouts yet. Scan the QR code on a machine to get started.</p>
            </div>
          ) : (
            <ul className="card flush list">
              {done.map((w) => (
                <li key={w.id}>
                  <Link to={`/workouts/${w.id}`} className="list-item">
                    <div className="grow">
                      <div className="primary">{w.name}</div>
                      <div className="secondary">{relativeDay(w.started_at)} · {w.exercise_names ?? 'No exercises'}</div>
                    </div>
                    <span className="label">{w.set_count} sets</span>
                    <ChevronRight className="chevron" />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      </main>
    </>
  );
}

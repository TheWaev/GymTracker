import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, localWorkoutName, type Workout, type WorkoutSummary } from '../api';
import { useUser } from '../auth';
import { ChevronRight, PlusIcon, ScanIcon } from '../components/Icons';
import { Header } from '../components/Layout';
import { formatDuration, relativeDay } from '../format';

export function Home() {
  const user = useUser();
  const navigate = useNavigate();
  const [active, setActive] = useState<Workout | null | undefined>(undefined);
  const [recent, setRecent] = useState<WorkoutSummary[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api<Workout | null>('/api/workouts/active').then(setActive).catch((e) => setError(e.message));
    api<WorkoutSummary[]>('/api/workouts?limit=5').then(setRecent).catch(() => {});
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

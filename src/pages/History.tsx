import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, type WorkoutSummary } from '../api';
import { ChevronRight } from '../components/Icons';
import { Header } from '../components/Layout';
import { formatDate, formatDuration } from '../format';

const monthFmt = new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric' });

export function History() {
  const [workouts, setWorkouts] = useState<WorkoutSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api<WorkoutSummary[]>('/api/workouts?limit=200').then(setWorkouts).catch((e) => setError(e.message));
  }, []);

  const months = useMemo(() => {
    const groups = new Map<string, WorkoutSummary[]>();
    for (const w of workouts ?? []) {
      const key = monthFmt.format(new Date(w.started_at));
      groups.set(key, [...(groups.get(key) ?? []), w]);
    }
    return [...groups.entries()];
  }, [workouts]);

  return (
    <>
      <Header title="History" />
      <main className="page">
        {error && <p className="error">{error}</p>}
        {workouts && workouts.length === 0 && (
          <div className="card empty"><p>Your workouts will show up here.</p></div>
        )}
        {months.map(([month, list]) => (
          <section key={month} className="stack">
            <div className="spread">
              <span className="label">{month}</span>
              <span className="label">{list.length} workouts</span>
            </div>
            <ul className="card flush list">
              {list.map((w) => (
                <li key={w.id}>
                  <Link to={`/workouts/${w.id}`} className="list-item">
                    <div className="grow">
                      <div className="row" style={{ gap: 8 }}>
                        <span className="primary">{w.name}</span>
                        {!w.finished_at && <span className="badge live"><span className="lamp" />Live</span>}
                      </div>
                      <div className="secondary">
                        {formatDate(w.started_at)} · {formatDuration(w.started_at, w.finished_at)} · {w.exercise_names ?? 'No exercises'}
                      </div>
                    </div>
                    <span className="label">{w.set_count} sets</span>
                    <ChevronRight className="chevron" />
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </main>
    </>
  );
}

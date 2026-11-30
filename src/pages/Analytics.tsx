import { useEffect, useState } from 'react';
import { api, type Analytics as AnalyticsData } from '../api';
import { Header } from '../components/Layout';

const percent = (share: number) => `${Math.round(share * 100)}%`;

// Admin-only: how many members fall in each age band, region and so on, and how active each group is.
// The server hides any group smaller than min_group, so no single person can be picked out.
export function Analytics() {
  const [data, setData] = useState<AnalyticsData | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => { api<AnalyticsData>('/api/admin/analytics').then(setData).catch((e) => setError((e as Error).message)); }, []);

  return (
    <>
      <Header title="Member statistics" back />
      <main className="page">
        {error && <p className="error" role="alert">{error}</p>}
        {data && (
          <>
            <section className="card stack">
              <div className="row wrap" style={{ gap: 24 }}>
                <div className="stack" style={{ gap: 2 }}>
                  <span className="label">Members</span>
                  <strong style={{ fontSize: '1.5rem' }}>{data.total_users}</strong>
                </div>
                {data.answered !== null && (
                  <div className="stack" style={{ gap: 2 }}>
                    <span className="label">Answered "about you"</span>
                    <strong style={{ fontSize: '1.5rem' }}>{data.answered}</strong>
                  </div>
                )}
              </div>
              <p className="muted" style={{ fontSize: '0.875rem' }}>
                Groups of fewer than {data.min_group} people show as "–", and sometimes one more group is hidden so a small
                group can't be worked out from the others. "Active" means at least one workout in the last {data.active_days} days, and "workouts each" counts workouts in that time.
              </p>
            </section>

            {data.fields.length === 0 && (
              <p className="muted">Statistics appear once there are at least {data.min_group} members.</p>
            )}

            {data.fields.map((f) => (
              <section key={f.field} className="card stack">
                <h3>{f.label}</h3>
                <table className="set-table">
                  <thead>
                    <tr className="label"><th>Group</th><th>Members</th><th>Active</th><th>Workouts each</th></tr>
                  </thead>
                  <tbody>
                    {f.groups.map((g) => (
                      <tr key={g.value ?? 'none'}>
                        <td className={g.value === null ? 'muted' : undefined}>{g.label}</td>
                        <td>{g.users ?? '–'}</td>
                        <td>{g.active_share === null ? '–' : percent(g.active_share)}</td>
                        <td>{g.workouts_per_user ?? '–'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </section>
            ))}
          </>
        )}
      </main>
    </>
  );
}

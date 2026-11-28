import { useState } from 'react';
import { Link } from 'react-router-dom';
import type { Insights as InsightsData } from '../api';
import { formatWeight, relativeDay } from '../format';
import { BarChart } from './arc/BarChart';
import { MetricCard } from './arc/MetricCard';
import { Switch } from './Switch';

type Measure = 'volume' | 'workouts' | 'sets' | 'cardio_min';

const TITLES: Record<Measure, string> = {
  volume: 'Volume per week', sets: 'Working sets per week', workouts: 'Workouts per week', cardio_min: 'Cardio per week',
};
const SHORT: Record<Measure, string> = { volume: 'Volume', sets: 'Sets', workouts: 'Workouts', cardio_min: 'Cardio' };

const weekFmt = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short' });
const weekLabel = (start: string) => weekFmt.format(new Date(`${start}T00:00:00`));
const compact = (n: number) => (n >= 10000 ? `${Math.round(n / 1000)}K` : n >= 1000 ? `${(n / 1000).toFixed(1).replace(/\.0$/, '')}K` : String(Math.round(n)));

// "▲ 2 vs last month". A drop stays neutral: mid-month, less than last month is normal.
function change(now: number, before: number, fmt = compact) {
  const d = now - before;
  if (d === 0) return { change: 'Same', trend: 'flat' as const };
  return { change: `${d > 0 ? '▲' : '▼'} ${fmt(Math.abs(d))}`, trend: d > 0 ? 'up' as const : 'down' as const };
}

export function Insights({ data }: { data: InsightsData }) {
  const [measure, setMeasure] = useState<Measure>('volume');

  if (data.total_workouts === 0) {
    return (
      <section className="stack">
        <span className="label">Insights</span>
        <div className="card empty"><p>Your progress charts appear here after your first workout.</p></div>
      </section>
    );
  }

  const maxCat = Math.max(...data.categories.map((c) => c.sets), 1);
  const unitFor = measure === 'volume' ? data.unit : measure === 'cardio_min' ? 'min' : measure === 'sets' ? 'sets' : 'workouts';

  return (
    <section className="stack fade-up">
      <span className="label">Insights</span>
      <div className="arc-metrics">
        <MetricCard label="Workouts" value={data.month.workouts} context="This month, against last month"
          {...change(data.month.workouts, data.last_month.workouts)} />
        <MetricCard label="Volume" value={data.month.volume} format={compact} suffix={data.unit} context="Weight × reps this month"
          {...change(data.month.volume, data.last_month.volume)} />
        <MetricCard label="Week streak" value={data.streak_weeks} suffix={data.streak_weeks === 1 ? 'week' : 'weeks'}
          context={data.streak_weeks ? 'Keep it going' : 'Train this week to start one'} />
      </div>

      <div className="arc-panel">
        <div className="arc-panel-head">
          <h3>{TITLES[measure]}</h3>
          <Switch label="Measure" value={measure} onChange={setMeasure} size="sm"
            options={(Object.keys(SHORT) as Measure[]).map((m) => ({ value: m, label: SHORT[m] }))} />
        </div>
        <BarChart heading="Weekly average, last 12 weeks" unit={unitFor}
          bars={data.weeks.map((w, i) => ({
            key: w.start,
            label: i === data.weeks.length - 1 ? 'This wk' : weekLabel(w.start),
            detail: i === data.weeks.length - 1 ? 'This week' : `Week of ${weekLabel(w.start)}`,
            value: w[measure],
          }))} />
        <details className="table-view">
          <summary className="label">Show as table</summary>
          <table className="set-table">
            <thead><tr><th className="label">Week of</th><th className="label">Workouts</th><th className="label">Sets</th><th className="label">Volume</th><th className="label">Cardio</th></tr></thead>
            <tbody>
              {data.weeks.slice().reverse().map((w) => (
                <tr key={w.start}><td>{weekLabel(w.start)}</td><td>{w.workouts}</td><td>{w.sets}</td><td>{w.volume.toLocaleString('en-GB')} {data.unit}</td><td>{w.cardio_min} min</td></tr>
              ))}
            </tbody>
          </table>
        </details>
      </div>

      {data.categories.length > 0 && (
        <div className="arc-panel">
          <h3>Working sets by muscle group <span className="muted">· 30 days</span></h3>
          <ul className="hbars">
            {data.categories.map((c) => (
              <li key={c.category}>
                <span className="hbar-label">{c.category}</span>
                <span className="hbar-track">
                  <span className="hbar" style={{ width: `${(c.sets / maxCat) * 100}%` }} />
                </span>
                <span className="hbar-value mono">{c.sets}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {data.records.length > 0 && (
        <div className="arc-panel" style={{ padding: 0, gap: 0 }}>
          <div style={{ padding: '20px 20px 4px' }}><h3>Recent personal bests</h3></div>
          <ul className="list">
            {data.records.map((r) => (
              <li key={`${r.workout_id}-${r.name}`}>
                <Link to={`/workouts/${r.workout_id}`} className="list-item" style={{ minHeight: 56, padding: '12px 20px' }}>
                  <div className="grow">
                    <div className="primary">{r.name}</div>
                    <div className="secondary">
                      {relativeDay(r.date)} · up from {formatWeight(r.previous.weight, r.previous.unit)} × {r.previous.reps}
                    </div>
                  </div>
                  <span className="pb-tag">PB</span>
                  <span className="mono" style={{ fontWeight: 500 }}>{formatWeight(r.weight, r.unit)} × {r.reps}</span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

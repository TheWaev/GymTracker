import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api, type Machine } from '../api';
import { ChevronRight, PlusIcon } from '../components/Icons';
import { Header } from '../components/Layout';
import { BarbellIcon, DumbbellIcon, EQUIPMENT_LABEL, HeartPulseIcon, MachineIcon } from '../components/MachineIcons';
import { Switch, useTravel } from '../components/Switch';
import { relativeDay } from '../format';

export type Tab = 'weights' | 'cardio';
export type Sub = 'machines' | 'free';

// Which list an exercise belongs in: cardio, weight machines, or free weights.
export const inTab = (m: Machine, tab: Tab, sub: Sub) =>
  tab === 'cardio' ? m.kind === 'cardio' : m.kind === 'strength' && (sub === 'free' ? Boolean(m.equipment) : !m.equipment);

// Left-to-right order of the lists, so content slides in from the side you switched towards.
export const listPosition = (tab: Tab, sub: Sub) => (tab === 'cardio' ? 2 : sub === 'free' ? 1 : 0);

export const TAB_OPTIONS = [
  { value: 'weights' as const, label: <><DumbbellIcon />Weights</> },
  { value: 'cardio' as const, label: <><HeartPulseIcon />Cardio</> },
];
export const SUB_OPTIONS = [
  { value: 'machines' as const, label: 'Machines' },
  { value: 'free' as const, label: <><BarbellIcon />Free weights</> },
];

export function Machines() {
  const [machines, setMachines] = useState<Machine[] | null>(null);
  const [query, setQuery] = useState('');
  // The tabs live in the URL so Back returns to the same list.
  const [params, setParams] = useSearchParams();
  const tab: Tab = params.get('tab') === 'cardio' ? 'cardio' : 'weights';
  const sub: Sub = params.get('sub') === 'free' ? 'free' : 'machines';
  const [error, setError] = useState<string | null>(null);
  const dir = useTravel(listPosition(tab, sub));

  useEffect(() => {
    api<Machine[]>('/api/machines').then(setMachines).catch((e) => setError(e.message));
  }, []);

  function go(nextTab: Tab, nextSub: Sub) {
    const p: Record<string, string> = {};
    if (nextTab === 'cardio') p.tab = 'cardio';
    else if (nextSub === 'free') p.sub = 'free';
    setParams(p, { replace: true });
  }

  const groups = useMemo(() => {
    const q = query.trim().toLowerCase();
    const filtered = (machines ?? []).filter((m) => inTab(m, tab, sub) &&
      (!q || [m.name, m.muscles, m.category, m.equipment].some((v) => v?.toLowerCase().includes(q))));
    const byCategory = new Map<string, Machine[]>();
    for (const m of filtered) {
      const key = m.category || 'Other';
      byCategory.set(key, [...(byCategory.get(key) ?? []), m]);
    }
    return [...byCategory.entries()];
  }, [machines, query, tab, sub]);

  const newLink = `/machines/new${tab === 'cardio' ? '?kind=cardio' : sub === 'free' ? '?equipment=dumbbell' : ''}`;
  const hint = tab === 'cardio' ? 'No scanning needed: pick a machine to log a session.'
    : sub === 'free' ? 'Barbell, dumbbell, kettlebell and bodyweight exercises.' : null;

  return (
    <>
      <Header title="Exercises" actions={
        <Link to={newLink} className="icon-btn" aria-label="Add exercise or machine"><PlusIcon /></Link>
      } />
      <main className="page">
        <div className="stack" style={{ gap: 8 }}>
          <Switch label="Exercise type" block value={tab} onChange={(t) => go(t, sub)} options={TAB_OPTIONS} />
          {tab === 'weights' && (
            <Switch label="Equipment" block size="sm" value={sub} onChange={(s) => go(tab, s)} options={SUB_OPTIONS} />
          )}
        </div>
        <input className="input" type="search" value={query} onChange={(e) => setQuery(e.target.value)}
          placeholder={tab === 'cardio' ? 'Search cardio machines' : sub === 'free' ? 'Search free-weight exercises' : 'Search machines or muscles'} />
        {error && <p className="error">{error}</p>}

        {/* Re-keyed on every switch so the new list slides in. */}
        <div key={`${tab}-${sub}`} className="stack switch-panel" style={{ gap: 20, '--dir': dir } as React.CSSProperties}>
          {hint && <p className="muted" style={{ fontSize: '0.875rem', marginTop: -8 }}>{hint}</p>}
          {machines && groups.length === 0 && (
            <div className="card empty"><p>{query ? `Nothing matches “${query}”.` : 'Nothing here yet.'}</p></div>
          )}
          {groups.map(([category, list]) => (
            <section key={category} className="stack">
              {tab === 'weights' && <span className="label">{category}</span>}
              <ul className="card flush list">
                {list.map((m) => (
                  <li key={m.id}>
                    <Link to={`/machines/${m.id}`} className="list-item">
                      <MachineIcon machine={m} />
                      <div className="grow">
                        <div className="primary">{m.name}</div>
                        <div className="secondary">{[m.equipment && EQUIPMENT_LABEL[m.equipment], m.muscles].filter(Boolean).join(' · ')}</div>
                      </div>
                      {m.last_used && <span className="label">{relativeDay(m.last_used)}</span>}
                      <ChevronRight className="chevron" />
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          ))}
          <Link to={newLink} className="btn block"><PlusIcon />{sub === 'free' && tab === 'weights' ? 'Add an exercise' : 'Add a machine'}</Link>
        </div>
      </main>
    </>
  );
}

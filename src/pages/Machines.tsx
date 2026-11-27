import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, type Machine } from '../api';
import { ChevronRight, PlusIcon } from '../components/Icons';
import { Header } from '../components/Layout';
import { relativeDay } from '../format';

export function Machines() {
  const [machines, setMachines] = useState<Machine[] | null>(null);
  const [query, setQuery] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api<Machine[]>('/api/machines').then(setMachines).catch((e) => setError(e.message));
  }, []);

  const groups = useMemo(() => {
    const q = query.trim().toLowerCase();
    const filtered = (machines ?? []).filter((m) =>
      !q || [m.name, m.model, m.muscles, m.category].some((v) => v?.toLowerCase().includes(q)));
    const byCategory = new Map<string, Machine[]>();
    for (const m of filtered) {
      const key = m.category || 'Other';
      byCategory.set(key, [...(byCategory.get(key) ?? []), m]);
    }
    return [...byCategory.entries()];
  }, [machines, query]);

  return (
    <>
      <Header title="Machines" actions={
        <Link to="/machines/new" className="icon-btn" aria-label="Add machine"><PlusIcon /></Link>
      } />
      <main className="page">
        <input className="input" type="search" placeholder="Search machines or muscles" value={query}
          onChange={(e) => setQuery(e.target.value)} />
        {error && <p className="error">{error}</p>}
        {machines && groups.length === 0 && (
          <div className="card empty"><p>No machines match “{query}”.</p></div>
        )}
        {groups.map(([category, list]) => (
          <section key={category} className="stack">
            <span className="label">{category}</span>
            <ul className="card flush list">
              {list.map((m) => (
                <li key={m.id}>
                  <Link to={`/machines/${m.id}`} className="list-item">
                    <div className="grow">
                      <div className="primary">{m.name}</div>
                      <div className="secondary">{[m.model, m.muscles].filter(Boolean).join(' · ')}</div>
                    </div>
                    {m.last_used && <span className="label">{relativeDay(m.last_used)}</span>}
                    <ChevronRight className="chevron" />
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ))}
        <Link to="/machines/new" className="btn block"><PlusIcon />Add a machine</Link>
      </main>
    </>
  );
}

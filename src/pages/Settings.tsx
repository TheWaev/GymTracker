import { useState, type FormEvent } from 'react';
import { api, inApp, serverUrl, type Unit, type User } from '../api';
import { useAuth, useUser } from '../auth';
import { Header } from '../components/Layout';
import { applyTheme, getThemeSetting, type ThemeSetting } from '../theme';

export function Settings() {
  const user = useUser();
  const { setUser, signOut } = useAuth();
  const [theme, setTheme] = useState<ThemeSetting>(getThemeSetting());
  const [displayName, setDisplayName] = useState(user.display_name);
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  async function save(body: Record<string, unknown>, success: string) {
    try {
      setUser(await api<User>('/api/me', { method: 'PATCH', body }));
      setMessage({ ok: true, text: success });
    } catch (e) {
      setMessage({ ok: false, text: (e as Error).message });
    }
  }

  async function changePassword(e: FormEvent) {
    e.preventDefault();
    await save({ current_password: current, new_password: next }, 'Password changed. Other devices have been signed out.');
    setCurrent('');
    setNext('');
  }

  return (
    <>
      <Header title="Settings" back />
      <main className="page">
        <section className="card stack">
          <span className="label">Signed in as @{user.username}</span>
          <label className="field">
            <span>Display name</span>
            <div className="row">
              <input className="input grow" value={displayName} onChange={(e) => setDisplayName(e.target.value)} />
              <button className="btn" onClick={() => save({ display_name: displayName }, 'Name saved.')}
                disabled={!displayName.trim() || displayName === user.display_name}>Save</button>
            </div>
          </label>
          <div className="field">
            <span>Weight unit for new sets</span>
            <div className="segmented" role="group" aria-label="Weight unit">
              {(['kg', 'lb'] as Unit[]).map((u) => (
                <button key={u} aria-pressed={user.unit === u} onClick={() => save({ unit: u }, `New sets will be logged in ${u}.`)}>{u}</button>
              ))}
            </div>
          </div>
          <div className="field">
            <span>Theme</span>
            <div className="segmented" role="group" aria-label="Theme">
              {([['dark', 'Dark'], ['light', 'Light'], ['system', 'Match device']] as const).map(([value, label]) => (
                <button key={value} aria-pressed={theme === value} onClick={() => { setTheme(value); applyTheme(value); }}>{label}</button>
              ))}
            </div>
          </div>
        </section>

        <form className="card stack" onSubmit={changePassword}>
          <h3>Change password</h3>
          <label className="field">
            <span>Current password</span>
            <input className="input" type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} required />
          </label>
          <label className="field">
            <span>New password</span>
            <input className="input" type="password" autoComplete="new-password" minLength={8} value={next} onChange={(e) => setNext(e.target.value)} required />
          </label>
          <button className="btn" style={{ justifySelf: 'start' }}>Change password</button>
        </form>

        {message && <p className={message.ok ? 'muted' : 'error'} role="status">{message.text}</p>}

        {inApp && <p className="label">Server: {serverUrl()}</p>}
        <button className="btn block" onClick={signOut}>Sign out</button>
      </main>
    </>
  );
}

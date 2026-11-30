import { useState, type FormEvent } from 'react';
import { api } from '../api';
import { PublicPage } from '../components/PublicPage';
import { usePublicConfig } from '../publicConfig';

// Account deletion that works without the app installed, as Google Play requires.
export function DeleteAccount() {
  const { privacy_contact } = usePublicConfig();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!confirm('Delete your RepFoundry account and all your data for good?')) return;
    setBusy(true);
    setError(null);
    try {
      await api('/api/auth/delete-account', { body: { username, password } });
      setDone(true);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <PublicPage title="Delete my account">
      <h1>Delete your RepFoundry account</h1>
      {done ? (
        <div className="card stack" role="status">
          <h3>Your account is deleted</h3>
          <p className="muted">Your account and all your data have been removed. If the app is on your phone, it will sign you out.</p>
        </div>
      ) : (<>
        <p>This deletes, straight away and for good:</p>
        <ul>
          <li>your account: username, display name, password, height and profile picture</li>
          <li>your "about you" answers (age band, region, gender, training experience)</li>
          <li>every workout, set and cardio session you've logged</li>
          <li>your weigh-ins and machine setup notes</li>
          <li>any Google or Apple sign-in linked to it</li>
        </ul>
        <p className="muted">Machines you added to the shared list stay for other members, without your name.</p>

        <form className="card stack" onSubmit={submit}>
          <label className="field">
            <span>Username</span>
            <input className="input" autoComplete="username" autoCapitalize="none" value={username} onChange={(e) => setUsername(e.target.value)} required />
          </label>
          <label className="field">
            <span>Password</span>
            <input className="input" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
          </label>
          {error && <p className="error" role="alert">{error}</p>}
          <button className="btn danger block" disabled={busy}>Delete my account for good</button>
        </form>

        <p className="muted">Signed up with Google or Apple and never set a password? Open the app and go to
          Settings → Delete my account{privacy_contact ? <>, or email <a href={`mailto:${privacy_contact}`}>{privacy_contact}</a> from the address on your account</> : ''}.</p>
      </>)}
    </PublicPage>
  );
}

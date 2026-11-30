import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { api, inApp, serverIsBuiltIn, serverUrl, type Provider, type Unit, type User } from '../api';
import { useAuth, useUser } from '../auth';
import { HeightInput } from '../components/HeightInput';
import { AboutYouCard } from '../components/AboutYou';
import { Avatar, preparePicture } from '../avatar';
import { AppleIcon, CameraIcon, CheckIcon, ChevronRight, GoogleIcon, TrashIcon } from '../components/Icons';
import { Header } from '../components/Layout';
import { applyTheme, getThemeSetting, type ThemeSetting } from '../theme';
import { Switch } from '../components/Switch';
import { DEFAULT_REPS_MAX, DEFAULT_REPS_MIN, DISPLAY_NAME_MAX, PASSWORD_MAX, PASSWORD_MIN, passwordProblem } from '../validation';

// Delete my account (Google Play requires it in the app). Confirmed with the password, or the username
// for accounts made through Google or Apple that have no password.
function DeleteAccountSheet() {
  const user = useUser();
  const { signOut } = useAuth();
  const dialog = useRef<HTMLDialogElement>(null);
  const [secret, setSecret] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function remove(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api('/api/me', { method: 'DELETE', body: user.has_password ? { password: secret } : { confirm: secret } });
      dialog.current?.close();
      await signOut({ remote: false }); // the session went with the account
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  return (
    <section id="delete" className="card stack">
      <h3>Delete my account</h3>
      <p className="muted" style={{ fontSize: '0.875rem' }}>Removes your account and everything you've logged, for good.</p>
      <button className="btn danger" style={{ justifySelf: 'start' }} onClick={() => { setSecret(''); setError(null); dialog.current?.showModal(); }}>
        <TrashIcon />Delete my account
      </button>
      <dialog ref={dialog} className="sheet" onClick={(e) => e.target === dialog.current && dialog.current?.close()}>
        <form className="stack" onSubmit={remove}>
          <h2>Delete your account?</h2>
          <p>This deletes, straight away and for good, your account (@{user.username}), every workout, set and cardio session,
            your weigh-ins and height, your machine setup notes, your profile picture and "about you" answers, and any Google or Apple sign-in linked to it.</p>
          <p className="muted" style={{ fontSize: '0.875rem' }}>Machines you added to the shared list stay for other members, without your name.</p>
          <label className="field">
            <span>{user.has_password ? 'Your password' : `Type your username (${user.username}) to confirm`}</span>
            <input className="input" type={user.has_password ? 'password' : 'text'} autoComplete={user.has_password ? 'current-password' : 'off'}
              autoCapitalize="none" value={secret} onChange={(e) => setSecret(e.target.value)} required />
          </label>
          {error && <p className="error" role="alert">{error}</p>}
          <button className="btn danger block" disabled={busy || !secret}>Delete my account for good</button>
          <button type="button" className="btn block" onClick={() => dialog.current?.close()}>Keep my account</button>
        </form>
      </dialog>
    </section>
  );
}

// The reps a new set starts at, when there's no earlier set of that exercise to copy.
function DefaultReps({ onSave }: { onSave: (reps: number) => void }) {
  const user = useUser();
  const [text, setText] = useState(String(user.default_reps));
  const reps = Number(text);
  const valid = text.trim() !== '' && Number.isInteger(reps) && reps >= DEFAULT_REPS_MIN && reps <= DEFAULT_REPS_MAX;
  return (
    <label className="field">
      <span>Default reps per set</span>
      <div className="row">
        <input className="input grow" inputMode="numeric" type="number" min={DEFAULT_REPS_MIN} max={DEFAULT_REPS_MAX} step={1}
          value={text} onChange={(e) => setText(e.target.value)} />
        <button type="button" className="btn" disabled={!valid || reps === user.default_reps} onClick={() => onSave(reps)}>Save</button>
      </div>
      <span className={valid ? 'muted' : 'error'} style={{ fontSize: '0.875rem' }}>
        {valid ? 'New sets start here when there is no earlier set of that exercise to copy.' : `Choose a whole number from ${DEFAULT_REPS_MIN} to ${DEFAULT_REPS_MAX}.`}
      </span>
    </label>
  );
}

// Choose, change or remove the profile picture. Only you see it.
function ProfilePicture({ onMessage }: { onMessage: (m: { ok: boolean; text: string }) => void }) {
  const user = useUser();
  const { setUser } = useAuth();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);

  async function choose(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    try {
      const image = await preparePicture(file);
      setUser(await api<User>('/api/me/avatar', { method: 'PUT', body: { image } }));
      onMessage({ ok: true, text: 'Profile picture saved.' });
    } catch (e) {
      onMessage({ ok: false, text: (e as Error).message });
    } finally {
      setBusy(false);
      if (input.current) input.current.value = '';
    }
  }

  async function remove() {
    try {
      setUser(await api<User>('/api/me/avatar', { method: 'DELETE' }));
      onMessage({ ok: true, text: 'Profile picture removed.' });
    } catch (e) {
      onMessage({ ok: false, text: (e as Error).message });
    }
  }

  return (
    <div className="row">
      <Avatar user={user} size={64} />
      <div className="row wrap" style={{ gap: 8 }}>
        <input ref={input} type="file" accept="image/jpeg,image/png,image/webp,image/heic,image/heif" hidden
          onChange={(e) => choose(e.target.files?.[0])} />
        <button type="button" className="btn small" disabled={busy} onClick={() => input.current?.click()}>
          <CameraIcon />{busy ? 'Saving…' : user.avatar_updated_at ? 'Change picture' : 'Add a picture'}
        </button>
        {user.avatar_updated_at && <button type="button" className="btn small danger" onClick={remove}>Remove</button>}
      </div>
    </div>
  );
}

export function Settings() {
  const user = useUser();
  const { setUser, signOut } = useAuth();
  const [theme, setTheme] = useState<ThemeSetting>(getThemeSetting());
  const [displayName, setDisplayName] = useState(user.display_name);
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [providers, setProviders] = useState<Provider[]>([]);

  useEffect(() => {
    api<{ providers: Provider[] }>('/api/auth/config').then((c) => setProviders(c.providers ?? [])).catch(() => {});
    // Back from connecting Google or Apple.
    const params = new URLSearchParams(location.search);
    const linked = params.get('linked');
    const authError = params.get('auth_error');
    if (!linked && !authError) return;
    history.replaceState(null, '', location.pathname);
    if (authError) setMessage({ ok: false, text: authError });
    else {
      setMessage({ ok: true, text: `${linked === 'google' ? 'Google' : 'Apple'} is connected. You can use it to sign in.` });
      api<User>('/api/me').then(setUser).catch(() => {});
    }
  }, [setUser]);

  async function connect(provider: Provider) {
    try {
      const { url } = await api<{ url: string }>(`/api/auth/oauth/${provider}/start`, { body: { link: true } });
      location.href = url;
    } catch (e) {
      setMessage({ ok: false, text: (e as Error).message });
    }
  }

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
    const problem = passwordProblem(next, 'New password');
    if (problem) return setMessage({ ok: false, text: problem });
    await save({ current_password: current, new_password: next },
      user.has_password ? 'Password changed. Other devices have been signed out.' : 'Password set.');
    setCurrent('');
    setNext('');
  }

  return (
    <>
      <Header title="Settings" back />
      <main className="page">
        <section className="card stack">
          <span className="label">Signed in as @{user.username}</span>
          <ProfilePicture onMessage={setMessage} />
          <label className="field">
            <span>Display name</span>
            <div className="row">
              <input className="input grow" maxLength={DISPLAY_NAME_MAX} value={displayName} onChange={(e) => setDisplayName(e.target.value)} />
              <button className="btn" onClick={() => save({ display_name: displayName }, 'Name saved.')}
                disabled={!displayName.trim() || displayName === user.display_name}>Save</button>
            </div>
          </label>
          <div className="field">
            <span>Weight unit for new sets</span>
            <Switch label="Weight unit" value={user.unit} onChange={(u: Unit) => save({ unit: u }, `New sets will be logged in ${u}.`)}
              options={[{ value: 'kg', label: 'kg' }, { value: 'lb', label: 'lb' }]} />
          </div>
          <DefaultReps onSave={(reps) => save({ default_reps: reps }, `New sets will start at ${reps} reps.`)} />
          <div className="field">
            <span>Height <span className="muted">(for BMI)</span></span>
            <HeightInput valueCm={user.height_cm} onSave={(cm) => save({ height_cm: cm }, 'Height saved.')} />
          </div>
          <div className="field">
            <span>Theme</span>
            <Switch label="Theme" value={theme} onChange={(t) => { setTheme(t); applyTheme(t); }}
              options={[{ value: 'dark', label: 'Dark' }, { value: 'light', label: 'Light' }, { value: 'system', label: 'Match device' }]} />
          </div>
        </section>

        <AboutYouCard />

        {user.is_admin && (
          <Link to="/analytics" className="card spread" style={{ textDecoration: 'none' }}>
            <span className="stack" style={{ gap: 2 }}>
              <strong>Member statistics</strong>
              <span className="muted" style={{ fontSize: '0.875rem' }}>Who uses RepFoundry, in groups of 5 or more. Admins only.</span>
            </span>
            <ChevronRight width={20} />
          </Link>
        )}

        {!inApp && providers.length > 0 && (
          <section className="card stack">
            <h3>Sign-in options</h3>
            {providers.map((p) => (
              <div key={p} className="spread">
                <span className="row" style={{ gap: 10 }}>
                  {p === 'google' ? <GoogleIcon className="brand-icon" width={18} /> : <AppleIcon className="brand-icon" width={18} />}
                  {p === 'google' ? 'Google' : 'Apple'}
                </span>
                {user.identities.includes(p)
                  ? <span className="badge good"><CheckIcon width={14} />Connected</span>
                  : <button className="btn small" onClick={() => connect(p)}>Connect</button>}
              </div>
            ))}
          </section>
        )}

        <form className="card stack" onSubmit={changePassword}>
          <h3>{user.has_password ? 'Change password' : 'Set a password'}</h3>
          {!user.has_password && <p className="muted">You signed up with Google or Apple. Add a password to sign in with your username too.</p>}
          {user.has_password && (
            <label className="field">
              <span>Current password</span>
              <input className="input" type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} required />
            </label>
          )}
          <label className="field">
            <span>New password</span>
            <input className="input" type="password" autoComplete="new-password" minLength={PASSWORD_MIN} maxLength={PASSWORD_MAX} value={next} onChange={(e) => setNext(e.target.value)} required />
          </label>
          <button className="btn" style={{ justifySelf: 'start' }}>{user.has_password ? 'Change password' : 'Set password'}</button>
        </form>

        {message && <p className={message.ok ? 'muted' : 'error'} role="status">{message.text}</p>}

        {inApp && !serverIsBuiltIn && <p className="label">Server: {serverUrl()}</p>}
        <button className="btn block" onClick={() => signOut()}>Sign out</button>

        <DeleteAccountSheet />
        <p className="label" style={{ textAlign: 'center' }}><Link to="/privacy">Privacy policy</Link></p>
      </main>
    </>
  );
}

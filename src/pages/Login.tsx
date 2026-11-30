import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { api, inApp, serverUrl, setServerUrl, type Provider, type User } from '../api';
import { useAuth } from '../auth';
import { ShineBorder } from '../components/Effects';
import { AppleIcon, GoogleIcon, LogoMark } from '../components/Icons';
import { DISPLAY_NAME_MAX, PASSWORD_MAX, PASSWORD_MIN, USERNAME_MAX, passwordProblem, usernameProblem } from '../validation';

type Mode = 'signin' | 'register';

export function Login() {
  const { signIn } = useAuth();
  const [mode, setMode] = useState<Mode>('signin');
  const [registration, setRegistration] = useState<'open' | 'invite' | 'closed'>('open');
  const [providers, setProviders] = useState<Provider[]>([]);
  const [server, setServer] = useState(serverUrl());
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [invite, setInvite] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (inApp && !server) return;
    api<{ registration: typeof registration; providers: Provider[] }>('/api/auth/config')
      .then((c) => { setRegistration(c.registration); setProviders(c.providers ?? []); })
      .catch(() => {});
  }, [server]);

  // Back from Google or Apple: swap the one-time code for a session, then tidy the address bar.
  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const code = params.get('login_code');
    const authError = params.get('auth_error');
    if (!code && !authError) return;
    history.replaceState(null, '', location.pathname);
    if (authError) { setError(authError); return; }
    setBusy(true);
    api<{ token: string; user: User }>('/api/auth/oauth/redeem', { body: { code } })
      .then((res) => signIn(res.token, res.user))
      .catch((err) => { setError((err as Error).message); setBusy(false); });
  }, [signIn]);

  async function social(provider: Provider) {
    setError(null);
    if (mode === 'register' && registration === 'invite' && !invite) {
      setError('Enter your invite code first');
      return;
    }
    try {
      const { url } = await api<{ url: string }>(`/api/auth/oauth/${provider}/start`, { body: { invite_code: invite } });
      location.href = url;
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (mode === 'register') {
      const problem = usernameProblem(username) ?? passwordProblem(password);
      if (problem) return setError(problem);
    }
    setBusy(true);
    try {
      if (inApp) setServerUrl(server);
      const res = await api<{ token: string; user: User }>(
        mode === 'signin' ? '/api/auth/login' : '/api/auth/register',
        { body: mode === 'signin' ? { username: username.trim(), password } : { username: username.trim(), password, display_name: displayName, invite_code: invite } },
      );
      signIn(res.token, res.user);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="auth">
      <ShineBorder className="auth-card card">
      <form className="stack" style={{ gap: 24 }} onSubmit={submit}>
        <div className="stack" style={{ gap: 16 }}>
          <div className="auth-mark"><LogoMark /></div>
          <div className="stack" style={{ gap: 4 }}>
            <h1>RepFoundry</h1>
            <p className="muted">
              {mode === 'signin' ? 'Sign in to log your sets.' : 'Create an account to start logging.'}
            </p>
          </div>
        </div>

        <div className="stack">
          {inApp && (
            <label className="field">
              <span>Server address</span>
              <input className="input" type="url" inputMode="url" placeholder="http://192.168.1.250:3930"
                value={server} onChange={(e) => setServer(e.target.value)} onBlur={() => setServerUrl(server)} required />
            </label>
          )}
          <label className="field">
            <span>Username</span>
            <input className="input" autoComplete="username" autoCapitalize="none" spellCheck={false} maxLength={USERNAME_MAX}
              value={username} onChange={(e) => setUsername(e.target.value)} required />
          </label>
          {mode === 'register' && (
            <label className="field">
              <span>Display name <span className="muted">(optional)</span></span>
              <input className="input" autoComplete="name" maxLength={DISPLAY_NAME_MAX} value={displayName} onChange={(e) => setDisplayName(e.target.value)} />
            </label>
          )}
          <label className="field">
            <span>Password</span>
            <input className="input" type="password" minLength={mode === 'register' ? PASSWORD_MIN : undefined}
              maxLength={mode === 'register' ? PASSWORD_MAX : undefined}
              autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
              value={password} onChange={(e) => setPassword(e.target.value)} required />
          </label>
          {mode === 'register' && registration === 'invite' && (
            <label className="field">
              <span>Invite code</span>
              <input className="input" autoCapitalize="none" value={invite} onChange={(e) => setInvite(e.target.value)} required />
            </label>
          )}
          {error && <p className="error" role="alert">{error}</p>}
        </div>

        <div className="stack">
          <button className="btn primary large block" disabled={busy}>
            {busy ? 'Please wait…' : mode === 'signin' ? 'Sign in' : 'Create account'}
          </button>
          {registration !== 'closed' && (
            <button type="button" className="btn block" onClick={() => { setMode(mode === 'signin' ? 'register' : 'signin'); setError(null); }}>
              {mode === 'signin' ? 'Create an account' : 'I already have an account'}
            </button>
          )}
        </div>

        {/* Providers block sign-in inside app webviews, so the native apps use username and password. */}
        {!inApp && providers.length > 0 && (
          <div className="stack">
            <div className="divider">or</div>
            {providers.includes('google') && (
              <button type="button" className="btn block" onClick={() => social('google')}>
                <GoogleIcon className="brand-icon" />Continue with Google
              </button>
            )}
            {providers.includes('apple') && (
              <button type="button" className="btn block" onClick={() => social('apple')}>
                <AppleIcon className="brand-icon" />Continue with Apple
              </button>
            )}
          </div>
        )}
      </form>
      </ShineBorder>
      <p className="auth-footer"><Link to="/privacy">Privacy policy</Link> · <Link to="/delete-account">Delete an account</Link></p>
    </main>
  );
}

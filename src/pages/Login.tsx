import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { api, inApp, serverIsBuiltIn, serverUrl, setServerUrl, type Provider, type User } from '../api';
import { useAuth } from '../auth';
import { ShineBorder } from '../components/Effects';
import { AppleIcon, BackIcon, GoogleIcon, LogoMark } from '../components/Icons';
import frontDoorVideo from '../assets/front-door/front-door.mp4';
import frontDoorPoster from '../assets/front-door/front-door.jpg';
import { DISPLAY_NAME_MAX, PASSWORD_MAX, PASSWORD_MIN, USERNAME_MAX, passwordProblem, usernameProblem } from '../validation';

type Mode = 'signin' | 'register';

// Stock clips from Pexels (free to use, no credit needed), cut into one muted loop. Its first frame is the poster,
// shown while it loads and instead of the video when the phone asks for reduced motion.
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export function Login() {
  const { signIn } = useAuth();
  const route = useLocation();
  const navigate = useNavigate();
  // In the app: the front door (video, logo, two buttons) until one is tapped, then the form. Kept in the history
  // entry so the phone's back button returns to the front door. The website goes straight to the form.
  const mode: Mode | null = (route.state as { auth?: Mode } | null)?.auth ?? (inApp ? null : 'signin');
  const showForm = (m: Mode, replace = false) => navigate(route.pathname, { state: { auth: m }, replace });
  // Back to the front door: pop the form's history entry, or replace it when the form was opened without one
  // (returning from Google or Apple with an error), so we don't leave the app.
  const back = () => ((history.state?.idx ?? 0) > 0 ? navigate(-1) : navigate(route.pathname, { replace: true }));
  const [registration, setRegistration] = useState<'open' | 'invite' | 'closed'>('open');
  const [providers, setProviders] = useState<Provider[]>([]);
  const [server, setServer] = useState(serverUrl());
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [invite, setInvite] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Start the video whenever the screen is visible. The autoplay attribute alone only tries once, at load: when the
  // app opened behind the lock screen the page was hidden then, and the video sat paused on its black first frame.
  const video = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    if (reducedMotion) return;
    const play = () => { if (!document.hidden) video.current?.play().catch(() => {}); };
    play();
    document.addEventListener('visibilitychange', play);
    return () => document.removeEventListener('visibilitychange', play);
  }, [mode]);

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
    if (authError) { setError(authError); showForm('signin', true); return; }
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
      if (inApp && !serverIsBuiltIn) setServerUrl(server);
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

  const footer = <p className="auth-footer"><Link to="/privacy">Privacy policy</Link> · <Link to="/delete-account">Delete an account</Link></p>;

  return (
    <main className={inApp ? `auth front-door${mode ? ' with-form' : ''}` : 'auth'}>
      {inApp && (
        <div className="front-door-media" aria-hidden="true">
          <video ref={video} src={frontDoorVideo} poster={frontDoorPoster} autoPlay={!reducedMotion} muted loop playsInline preload="auto" />
        </div>
      )}

      {!mode ? (
        <div className="front-door-welcome">
          <div className="front-door-brand fade-up">
            <LogoMark filling />
            <h1>RepFoundry</h1>
          </div>
          <div className="stack fade-up">
            <button className="btn primary large block" onClick={() => showForm('signin')}>Sign in</button>
            {registration !== 'closed' && (
              <button className="btn large block front-door-ghost" onClick={() => showForm('register')}>Create an account</button>
            )}
            {footer}
          </div>
        </div>
      ) : (
      <>
      <ShineBorder className="auth-card card">
      <form className="stack" style={{ gap: 24 }} onSubmit={submit}>
        <div className="stack" style={{ gap: 16 }}>
          {inApp ? (
            <button type="button" className="icon-btn" onClick={back} aria-label="Back" style={{ margin: '-8px 0 -8px -12px' }}>
              <BackIcon />
            </button>
          ) : <div className="auth-mark"><LogoMark filling /></div>}
          <div className="stack" style={{ gap: 4 }}>
            {/* The app's front door already shows the name, so its form says what it's for instead. */}
            <h1>{!inApp ? 'RepFoundry' : mode === 'signin' ? 'Sign in' : 'Create an account'}</h1>
            <p className="muted">
              {mode === 'signin' ? 'Sign in to log your sets.' : 'Create an account to start logging.'}
            </p>
          </div>
        </div>

        <div className="stack">
          {inApp && !serverIsBuiltIn && (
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
            <button type="button" className="btn block" onClick={() => { showForm(mode === 'signin' ? 'register' : 'signin', true); setError(null); }}>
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
      {footer}
      </>
      )}
    </main>
  );
}

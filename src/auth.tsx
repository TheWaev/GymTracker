import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { api, ApiError, getToken, handleUnauthorised, setToken, type User } from './api';
import { clearWorkoutNotification } from './workoutNotification';

interface AuthState {
  user: User | null;
  loading: boolean;
  /** Signed in, but the server couldn't be reached to load the account yet: retrying. */
  offline: boolean;
  signIn: (token: string, user: User) => void;
  /** Ends the session on the server too, unless it's already gone (e.g. after deleting the account). */
  signOut: (options?: { remote?: boolean }) => Promise<void>;
  setUser: (user: User) => void;
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(Boolean(getToken()));
  const [offline, setOffline] = useState(false);

  // Load the account for a saved session. Only the server saying the session is over signs out. No connection (no
  // signal at the gym, or a phone that was locked) or a server error keeps the session and tries again, rather than
  // showing the sign-in screen as if the user had been signed out.
  useEffect(() => {
    handleUnauthorised(() => { clearWorkoutNotification(); setUser(null); });
    if (!getToken()) return;
    let done = false;
    let timer = 0;
    const load = () => {
      window.clearTimeout(timer);
      api<User>('/api/me')
        .then((u) => { done = true; setUser(u); setOffline(false); setLoading(false); })
        .catch((e) => {
          if (done) return;
          // 401: api() has already cleared the session, so show the sign-in screen. Anything else (no connection, or
          // the server restarting) is temporary.
          if (e instanceof ApiError && e.status === 401) { done = true; setOffline(false); setLoading(false); return; }
          setOffline(true);
          timer = window.setTimeout(load, 5000);
        });
    };
    const retry = () => { if (!done && !document.hidden) load(); };
    load();
    window.addEventListener('online', retry);
    document.addEventListener('visibilitychange', retry);
    return () => {
      done = true;
      window.clearTimeout(timer);
      window.removeEventListener('online', retry);
      document.removeEventListener('visibilitychange', retry);
    };
  }, []);

  const signIn = useCallback((token: string, u: User) => { setToken(token); setUser(u); }, []);
  const signOut = useCallback(async ({ remote = true }: { remote?: boolean } = {}) => {
    if (remote) await api('/api/auth/logout', { method: 'POST', body: {} }).catch(() => {});
    clearWorkoutNotification();
    setToken(null);
    setUser(null);
  }, []);

  return <AuthContext.Provider value={{ user, loading, offline, signIn, signOut, setUser }}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth outside AuthProvider');
  return ctx;
}

// Pages below the sign-in gate always have a user.
export function useUser() {
  return useAuth().user!;
}

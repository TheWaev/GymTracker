import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { api, getToken, handleUnauthorised, setToken, type User } from './api';
import { clearWorkoutNotification } from './workoutNotification';

interface AuthState {
  user: User | null;
  loading: boolean;
  signIn: (token: string, user: User) => void;
  /** Ends the session on the server too, unless it's already gone (e.g. after deleting the account). */
  signOut: (options?: { remote?: boolean }) => Promise<void>;
  setUser: (user: User) => void;
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(Boolean(getToken()));

  useEffect(() => {
    handleUnauthorised(() => { clearWorkoutNotification(); setUser(null); });
    if (!getToken()) return;
    api<User>('/api/me')
      .then(setUser)
      .catch(() => { /* offline or expired: show the sign-in screen */ })
      .finally(() => setLoading(false));
  }, []);

  const signIn = useCallback((token: string, u: User) => { setToken(token); setUser(u); }, []);
  const signOut = useCallback(async ({ remote = true }: { remote?: boolean } = {}) => {
    if (remote) await api('/api/auth/logout', { method: 'POST', body: {} }).catch(() => {});
    clearWorkoutNotification();
    setToken(null);
    setUser(null);
  }, []);

  return <AuthContext.Provider value={{ user, loading, signIn, signOut, setUser }}>{children}</AuthContext.Provider>;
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

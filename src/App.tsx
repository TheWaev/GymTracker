import { BrowserRouter, HashRouter, Navigate, Route, Routes } from 'react-router-dom';
import { inApp } from './api';
import { useAuth } from './auth';
import { Layout } from './components/Layout';
import { Analytics } from './pages/Analytics';
import { Body } from './pages/Body';
import { DeleteAccount } from './pages/DeleteAccount';
import { History } from './pages/History';
import { Home } from './pages/Home';
import { Login } from './pages/Login';
import { MachineDetail } from './pages/MachineDetail';
import { MachineEdit } from './pages/MachineEdit';
import { Machines } from './pages/Machines';
import { Privacy } from './pages/Privacy';
import { Scan } from './pages/Scan';
import { Settings } from './pages/Settings';
import { WorkoutPage } from './pages/Workout';

// The native shells load from a fixed index.html, so they use hash URLs.
const Router = inApp ? HashRouter : BrowserRouter;

export function App() {
  const { user, loading, offline } = useAuth();
  if (loading) {
    return offline ? (
      <main className="auth">
        <p className="muted" role="status" style={{ textAlign: 'center' }}>Can't reach the server. Trying again…</p>
      </main>
    ) : null;
  }

  // The privacy policy and account deletion pages work signed out: Google Play links to them.
  if (!user) {
    return (
      <Router>
        <Routes>
          <Route path="privacy" element={<Privacy />} />
          <Route path="delete-account" element={<DeleteAccount />} />
          <Route path="*" element={<Login />} />
        </Routes>
      </Router>
    );
  }

  return (
    <Router>
      <Routes>
        <Route path="privacy" element={<Privacy />} />
        <Route path="delete-account" element={<Navigate to="/settings#delete" replace />} />
        <Route element={<Layout />}>
          <Route index element={<Home />} />
          <Route path="scan" element={<Scan />} />
          <Route path="machines" element={<Machines />} />
          <Route path="machines/new" element={<MachineEdit />} />
          <Route path="machines/:id" element={<MachineDetail />} />
          <Route path="machines/:id/edit" element={<MachineEdit />} />
          <Route path="workouts/:id" element={<WorkoutPage />} />
          <Route path="history" element={<History />} />
          <Route path="body" element={<Body />} />
          <Route path="settings" element={<Settings />} />
          {user.is_admin && <Route path="analytics" element={<Analytics />} />}
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </Router>
  );
}

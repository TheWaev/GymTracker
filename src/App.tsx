import { BrowserRouter, HashRouter, Navigate, Route, Routes } from 'react-router-dom';
import { inApp } from './api';
import { useAuth } from './auth';
import { Layout } from './components/Layout';
import { History } from './pages/History';
import { Home } from './pages/Home';
import { Login } from './pages/Login';
import { MachineDetail } from './pages/MachineDetail';
import { MachineEdit } from './pages/MachineEdit';
import { Machines } from './pages/Machines';
import { Scan } from './pages/Scan';
import { Settings } from './pages/Settings';
import { WorkoutPage } from './pages/Workout';

// The native shells load from a fixed index.html, so they use hash URLs.
const Router = inApp ? HashRouter : BrowserRouter;

export function App() {
  const { user, loading } = useAuth();
  if (loading) return null;
  if (!user) return <Login />;

  return (
    <Router>
      <Routes>
        <Route element={<Layout />}>
          <Route index element={<Home />} />
          <Route path="scan" element={<Scan />} />
          <Route path="machines" element={<Machines />} />
          <Route path="machines/new" element={<MachineEdit />} />
          <Route path="machines/:id" element={<MachineDetail />} />
          <Route path="machines/:id/edit" element={<MachineEdit />} />
          <Route path="workouts/:id" element={<WorkoutPage />} />
          <Route path="history" element={<History />} />
          <Route path="settings" element={<Settings />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </Router>
  );
}

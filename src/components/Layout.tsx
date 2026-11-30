import type { ReactNode } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth';
import { Avatar } from '../avatar';
import { BackIcon, DumbbellIcon, HistoryIcon, HomeIcon, LogoMark, ScaleIcon, ScanIcon, SettingsIcon } from './Icons';

export function Layout() {
  return (
    <div className="app">
      <Outlet />
      <nav className="bottom-nav" aria-label="Main">
        <NavLink to="/" end><HomeIcon />Today</NavLink>
        <NavLink to="/scan"><ScanIcon />Scan</NavLink>
        <NavLink to="/machines"><DumbbellIcon />Exercises</NavLink>
        <NavLink to="/body"><ScaleIcon />Body</NavLink>
        <NavLink to="/history"><HistoryIcon />History</NavLink>
      </nav>
    </div>
  );
}

export function Header({ title, back, actions }: { title: ReactNode; back?: boolean; actions?: ReactNode }) {
  const navigate = useNavigate();
  const { user } = useAuth();
  return (
    <header className="header">
      {back ? (
        <button className="icon-btn" onClick={() => navigate(-1)} aria-label="Back" style={{ marginLeft: -12 }}>
          <BackIcon />
        </button>
      ) : (
        <LogoMark className="logo" />
      )}
      <div className="title">{title}</div>
      {actions}
      {!back && (
        <NavLink to="/settings" className="icon-btn" aria-label="Settings" style={{ marginRight: -12 }}>
          {user?.avatar_updated_at ? <Avatar user={user} size={30} /> : <SettingsIcon />}
        </NavLink>
      )}
    </header>
  );
}

export function Toast({ message }: { message: string | null }) {
  if (!message) return null;
  return <div className="toast" role="status">{message}</div>;
}

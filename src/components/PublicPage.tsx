import type { ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { BackIcon, LogoMark } from './Icons';

// A plain page for content that has to work signed out: the privacy policy and account deletion.
export function PublicPage({ title, children }: { title: string; children: ReactNode }) {
  const navigate = useNavigate();
  return (
    <div className="public-page">
      <header className="header">
        <button className="icon-btn" onClick={() => (history.length > 1 ? navigate(-1) : navigate('/'))} aria-label="Back" style={{ marginLeft: -12 }}>
          <BackIcon />
        </button>
        <div className="title">{title}</div>
        <LogoMark className="logo" />
      </header>
      <main className="page prose">{children}</main>
    </div>
  );
}

export type ThemeSetting = 'dark' | 'light' | 'system';

const KEY = 'gt.theme';

export function getThemeSetting(): ThemeSetting {
  try {
    const v = localStorage.getItem(KEY);
    return v === 'light' || v === 'system' ? v : 'dark';
  } catch { return 'dark'; }
}

export function applyTheme(setting: ThemeSetting) {
  try { localStorage.setItem(KEY, setting); } catch { /* not persisted */ }
  const resolved = setting === 'system'
    ? (matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark')
    : setting;
  document.documentElement.dataset.theme = resolved;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', resolved === 'light' ? '#FFFFFF' : '#08090A');
}

import confetti from 'canvas-confetti';
import type { ReactNode } from 'react';

// An animated gradient border, like Magic UI's shine border.
export function ShineBorder({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <div className={`shine ${className}`}>{children}</div>;
}

const BRAND = ['#C44900', '#FF7A2E', '#F7F8F8', '#8A8F98'];

// Side cannons, like Magic UI's confetti demo. canvas-confetti skips it for reduced motion.
export function celebrate() {
  const end = Date.now() + 1200;
  const frame = () => {
    if (Date.now() > end) return;
    for (const [x, angle] of [[0, 60], [1, 120]] as const) {
      confetti({ particleCount: 3, angle, spread: 55, startVelocity: 60, origin: { x, y: 0.6 }, colors: BRAND, disableForReducedMotion: true });
    }
    requestAnimationFrame(frame);
  };
  frame();
}

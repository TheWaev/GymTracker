import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { Odometer } from './Odometer';

export interface Bar { key: string; label: string; detail: string; value: number }

const TOP = 12; // headroom above the top gridline, px
const compact = (n: number) => (n >= 10000 ? `${Math.round(n / 1000)}K` : n >= 1000 ? `${(n / 1000).toFixed(1).replace(/\.0$/, '')}K` : String(Math.round(n)));

// Gridline step of 1, 2, 3 or 5 times a power of ten, giving at most four rows.
export function scale(max: number) {
  if (max <= 0) return { top: 4, step: 1 };
  // Whole-number steps only: everything charted here is a count, kilos or minutes.
  for (let p = Math.max(1, Math.pow(10, Math.floor(Math.log10(max)) - 1)); ; p *= 10) {
    for (const m of [1, 2, 3, 5]) {
      const step = m * p;
      if (Math.ceil(max / step) <= 4) return { top: Math.ceil(max / step) * step, step };
    }
  }
}

// Arc UI's Bar chart (uiarc.dev/components/bar-chart), rebuilt without its animation library.
// At rest the headline shows the average; scrub a bar (pointer or arrow keys) and the headline rolls to
// that bar while the others dim. Bars grow in left to right the first time, then glide to new values.
export function BarChart({ bars, heading, unit, format = (n) => Math.round(n).toLocaleString('en-GB'), height = 176 }: {
  bars: Bar[];
  heading: string;
  unit?: string;
  format?: (n: number) => string;
  height?: number;
}) {
  const [active, setActive] = useState<number | null>(null);
  const [revealed, setRevealed] = useState(false);
  const plot = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const frame = requestAnimationFrame(() => setRevealed(true));
    return () => cancelAnimationFrame(frame);
  }, []);

  const values = bars.map((b) => b.value);
  const average = values.reduce((a, b) => a + b, 0) / Math.max(1, values.length);
  const { top, step } = useMemo(() => scale(Math.max(...values, 0)), [values.join()]);
  const pct = (v: number) => (v / top) * 100;
  const rows = Array.from({ length: Math.round(top / step) }, (_, i) => (i + 1) * step);
  const revealStep = Math.min(35, 360 / Math.max(1, bars.length));
  // Thin the date labels to about one per 80px.
  const every = Math.max(1, Math.ceil(bars.length / 4));

  function pick(e: PointerEvent<HTMLDivElement>) {
    const rect = e.currentTarget.getBoundingClientRect();
    const i = Math.floor(((e.clientX - rect.left) / rect.width) * bars.length);
    setActive(Math.max(0, Math.min(bars.length - 1, i)));
  }
  function onKey(e: KeyboardEvent) {
    const last = bars.length - 1;
    const cur = active ?? last;
    const next = e.key === 'ArrowLeft' ? Math.max(0, cur - 1) : e.key === 'ArrowRight' ? Math.min(last, cur + 1)
      : e.key === 'Home' ? 0 : e.key === 'End' ? last : e.key === 'Escape' ? null : undefined;
    if (next === undefined) return;
    e.preventDefault();
    setActive(next);
  }

  const shown = active === null ? average : values[active];
  return (
    <figure className="arc-bar-chart">
      <header className="arc-readout">
        <span className="arc-kind">{active === null ? heading : bars[active].detail}</span>
        <span className="arc-value"><Odometer value={shown} format={format} />{unit && <span className="arc-unit">{unit}</span>}</span>
      </header>
      <div className="arc-chart" data-scrubbing={active !== null || undefined}>
        <div ref={plot} className="arc-plot" style={{ height }} tabIndex={0} role="slider"
          aria-label={`${heading}. Use the arrow keys to read each bar.`}
          aria-valuemin={0} aria-valuemax={top} aria-valuenow={shown} aria-valuetext={active === null ? `Average ${format(average)}` : `${bars[active].detail}: ${format(values[active])}`}
          onPointerMove={pick} onPointerDown={pick} onPointerLeave={() => setActive(null)} onKeyDown={onKey} onBlur={() => setActive(null)}>
          <div className="arc-area" style={{ top: TOP }}>
            {rows.map((r) => <span key={r} className="arc-grid" style={{ bottom: `${pct(r)}%` }} />)}
            <span className="arc-baseline" />
            {average > 0 && <span className="arc-mean" style={{ bottom: `${pct(average)}%` }} />}
            <div className="arc-bars">
              {bars.map((b, i) => (
                <span key={b.key} className="arc-slot">
                  <span className="arc-bar" data-active={active === i || undefined}
                    style={{
                      height: `${pct(b.value)}%`,
                      transform: `scaleY(${revealed ? 1 : 0})`,
                      transitionDelay: revealed ? `${i * revealStep}ms, 0ms, 0ms` : '0ms',
                    }} />
                </span>
              ))}
            </div>
            {active !== null && <span className="arc-cursor" style={{ left: `${((active + 0.5) / bars.length) * 100}%` }} />}
          </div>
        </div>
        <div className="arc-gutter" style={{ height }} aria-hidden="true">
          <div className="arc-area" style={{ top: TOP }}>
            {rows.map((r) => <span key={r} className="arc-tick" style={{ bottom: `${pct(r)}%` }}>{compact(r)}</span>)}
            {average > 0 && <span className="arc-tick arc-mean-label" style={{ bottom: `${pct(average)}%` }}>Avg {compact(average)}</span>}
          </div>
        </div>
        <div className="arc-axis" aria-hidden="true">
          {bars.map((b, i) => (i % every === (bars.length - 1) % every) && (
            <span key={b.key} className="arc-axis-label" style={{ left: `${((i + 0.5) / bars.length) * 100}%` }}>{b.label}</span>
          ))}
        </div>
      </div>
    </figure>
  );
}

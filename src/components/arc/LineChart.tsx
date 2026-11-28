import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';

export interface Point { t: number; value: number; title: string }

const TOP = 12;

// Monotone cubic (Fritsch–Carlson) through the points, as Arc's "smooth" curve: no overshoot between weigh-ins.
function monotonePath(xs: number[], ys: number[]) {
  const n = xs.length;
  if (n < 2) return '';
  const d = xs.slice(1).map((x, i) => (ys[i + 1] - ys[i]) / (x - xs[i] || 1));
  const m = xs.map((_, i) => (i === 0 ? d[0] : i === n - 1 ? d[n - 2] : d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) / 2));
  for (let i = 0; i < n - 1; i++) {
    if (d[i] === 0) { m[i] = 0; m[i + 1] = 0; continue; }
    const a = m[i] / d[i], b = m[i + 1] / d[i], s = a * a + b * b;
    if (s > 9) { const t = 3 / Math.sqrt(s); m[i] = t * a * d[i]; m[i + 1] = t * b * d[i]; }
  }
  let path = `M${xs[0]},${ys[0]}`;
  for (let i = 0; i < n - 1; i++) {
    const h = (xs[i + 1] - xs[i]) / 3;
    path += ` C${xs[i] + h},${ys[i] + m[i] * h} ${xs[i + 1] - h},${ys[i + 1] - m[i + 1] * h} ${xs[i + 1]},${ys[i + 1]}`;
  }
  return path;
}

// Arc UI's Line chart (uiarc.dev/components/line-chart), single series, rebuilt without its animation library:
// the line draws in left to right, a crosshair snaps to the nearest point, and a floating tooltip follows it.
export function LineChart({ points, unit, format = (n) => n.toFixed(1), height = 200, label }: {
  points: Point[];
  unit: string;
  format?: (n: number) => string;
  height?: number;
  label: string;
}) {
  const clipId = `arc-reveal-${useId().replace(/:/g, '')}`;
  const box = useRef<HTMLDivElement>(null);
  const tip = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [active, setActive] = useState<number | null>(null);
  const [drawn, setDrawn] = useState(false);
  const [tipWidth, setTipWidth] = useState(140);

  useLayoutEffect(() => {
    const el = box.current!;
    const ro = new ResizeObserver(() => setWidth(el.clientWidth));
    ro.observe(el);
    setWidth(el.clientWidth);
    return () => ro.disconnect();
  }, []);
  useEffect(() => {
    if (!width) return;
    const frame = requestAnimationFrame(() => setDrawn(true));
    return () => cancelAnimationFrame(frame);
  }, [width > 0]);
  useLayoutEffect(() => { if (tip.current) setTipWidth(tip.current.offsetWidth); }, [active]);

  const values = points.map((p) => p.value);
  const lo = Math.floor(Math.min(...values) - 1), hi = Math.ceil(Math.max(...values) + 1);
  const ticks = [lo, Math.round((lo + hi) / 2), hi];
  const t0 = points[0].t, t1 = points[points.length - 1].t;
  const plotH = height - TOP;
  const x = (t: number) => (t1 === t0 ? width / 2 : ((t - t0) / (t1 - t0)) * width);
  const y = (v: number) => TOP + plotH - ((v - lo) / (hi - lo)) * plotH;
  const xs = points.map((p) => x(p.t)), ys = values.map(y);
  const line = width ? monotonePath(xs, ys) : '';
  const area = line ? `${line} L${xs[xs.length - 1]},${height} L${xs[0]},${height} Z` : '';
  const last = points.length - 1;

  function pick(e: PointerEvent<HTMLDivElement>) {
    const px = e.clientX - e.currentTarget.getBoundingClientRect().left;
    let best = 0;
    xs.forEach((v, i) => { if (Math.abs(v - px) < Math.abs(xs[best] - px)) best = i; });
    setActive(best);
  }
  function onKey(e: KeyboardEvent) {
    const cur = active ?? last;
    const next = e.key === 'ArrowLeft' ? Math.max(0, cur - 1) : e.key === 'ArrowRight' ? Math.min(last, cur + 1)
      : e.key === 'Home' ? 0 : e.key === 'End' ? last : e.key === 'Escape' ? null : undefined;
    if (next === undefined) return;
    e.preventDefault();
    setActive(next);
  }

  // Tooltip sits beside the point, flipping to the left near the right edge.
  const preferred = active === null ? 0 : xs[active] + 14 + tipWidth > width ? xs[active] - 14 - tipWidth : xs[active] + 14;
  const tipX = Math.max(0, Math.min(width - tipWidth, preferred));
  const tipY = active === null ? 0 : Math.max(0, Math.min(height - 64, ys[active] - 32));

  return (
    <figure className="arc-line-chart">
      <div className="arc-chart" data-scrubbing={active !== null || undefined}>
        <div ref={box} className="arc-plot" style={{ height }} tabIndex={0} role="slider" aria-label={`${label}. Use the arrow keys to read each point.`}
          aria-valuetext={active === null ? `${points.length} points` : `${points[active].title}: ${format(values[active])} ${unit}`}
          onPointerMove={pick} onPointerDown={pick} onPointerLeave={() => setActive(null)} onKeyDown={onKey} onBlur={() => setActive(null)}>
          {width > 0 && (
            <svg width={width} height={height} className="arc-svg" aria-hidden="true">
              {ticks.slice(1).map((t) => <line key={t} className="arc-svg-grid" x1={0} x2={width} y1={y(t)} y2={y(t)} />)}
              <line className="arc-svg-baseline" x1={0} x2={width} y1={y(lo)} y2={y(lo)} />
              <clipPath id={clipId}><rect className="arc-reveal" x={0} y={0} height={height} width={width} style={{ transform: `scaleX(${drawn ? 1 : 0})` }} /></clipPath>
              <path className="arc-svg-area" d={area} clipPath={`url(#${clipId})`} />
              <path className="arc-svg-line" d={line} pathLength={1} style={{ strokeDashoffset: drawn ? 0 : 1 }} />
              {active !== null && <line className="arc-svg-crosshair" x1={xs[active]} x2={xs[active]} y1={TOP} y2={height} />}
              <circle className="arc-svg-dot" cx={xs[active ?? last]} cy={ys[active ?? last]} r={4} data-rest={active === null || undefined} />
            </svg>
          )}
          <div ref={tip} className="arc-tooltip" style={{ transform: `translate(${tipX}px, ${tipY}px)` }} aria-hidden="true">
            {active !== null && <>
              <p className="arc-tip-title">{points[active].title}</p>
              <p className="arc-tip-row"><span className="arc-tip-swatch" /><span className="arc-tip-name">{label}</span><span className="arc-tip-value">{format(values[active])} {unit}</span></p>
            </>}
          </div>
        </div>
        <div className="arc-gutter" style={{ height }} aria-hidden="true">
          {ticks.map((t) => <span key={t} className="arc-tick" style={{ top: y(t) }}>{t}</span>)}
        </div>
        <div className="arc-axis" aria-hidden="true">
          <span className="arc-axis-label start" style={{ left: 0 }}>{points[0].title}</span>
          {last > 0 && <span className="arc-axis-label end" style={{ right: 0, left: 'auto' }}>{points[last].title}</span>}
        </div>
      </div>
    </figure>
  );
}

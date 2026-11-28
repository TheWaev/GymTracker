import { useEffect, useLayoutEffect, useRef, useState } from 'react';

const H = 52, INSET = 5, PAD = 6;

// Arc UI's Sparkline (uiarc.dev/components/sparkline): a 2.5px line that draws itself in over a soft
// area wash, a hairline baseline, and a round end dot that appears once the line lands.
// The SVG is drawn at its real pixel width so strokes stay crisp without scaling.
export function Sparkline({ values, label }: { values: number[]; label: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [drawn, setDrawn] = useState(false);
  const [landed, setLanded] = useState(false);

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
    const done = setTimeout(() => setLanded(true), 630);
    return () => { cancelAnimationFrame(frame); clearTimeout(done); };
  }, [width > 0]);

  const W = Math.max(0, width - PAD * 2);
  const min = Math.min(...values), max = Math.max(...values), range = max - min || 1;
  const pts = values.map((v, i) => [PAD + (i / Math.max(1, values.length - 1)) * W, INSET + (1 - (v - min) / range) * (H - INSET * 2)] as const);
  const line = pts.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
  const [ex, ey] = pts[pts.length - 1] ?? [0, 0];

  return (
    <div ref={box} className="arc-sparkline-box">
      {width > 0 && values.length >= 2 && (
        <svg className="arc-sparkline" width={width} height={H} role="img" aria-label={label}>
          <line className="arc-spark-baseline" x1={PAD} x2={PAD + W} y1={H - 0.5} y2={H - 0.5} />
          <polygon className="arc-spark-area" points={`${PAD},${H} ${line} ${PAD + W},${H}`} style={{ opacity: drawn ? 1 : 0 }} />
          <polyline className="arc-spark-line" points={line} pathLength={1} style={{ strokeDashoffset: drawn ? 0 : 1 }} />
          <polyline className="arc-spark-end" points={`${ex},${ey} ${ex},${ey}`} style={{ strokeWidth: landed ? 7 : 0, opacity: landed ? 1 : 0 }} />
        </svg>
      )}
    </div>
  );
}

import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from 'react';

export interface SwitchOption<T extends string> { value: T; label: ReactNode }

// Segmented switch modelled on Arc UI's Segmented control (uiarc.dev/components/segmented-control):
// a raised pill glides to the chosen option on a critically damped curve and resizes to fit its label.
// Arrow keys, Home and End move the selection; only the selected option is a tab stop.
export function Switch<T extends string>({ options, value, onChange, label, block = false, size = 'md' }: {
  options: SwitchOption<T>[];
  value: T;
  onChange: (value: T) => void;
  label: string;
  block?: boolean;
  size?: 'sm' | 'md';
}) {
  const track = useRef<HTMLDivElement>(null);
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  const [pill, setPill] = useState<{ x: number; w: number } | null>(null);
  const [ready, setReady] = useState(false); // no glide on first paint
  const [fade, setFade] = useState({ start: false, end: false });
  const index = Math.max(0, options.findIndex((o) => o.value === value));

  const measure = () => {
    const b = buttons.current[index];
    if (b) setPill({ x: b.offsetLeft, w: b.offsetWidth });
    const t = track.current;
    if (t) setFade({ start: t.scrollLeft > 1, end: t.scrollLeft + t.clientWidth < t.scrollWidth - 1 });
  };

  useLayoutEffect(measure, [index, options.length]);
  useEffect(() => {
    const t = track.current;
    if (!t) return;
    const ro = new ResizeObserver(measure);
    ro.observe(t);
    const frame = requestAnimationFrame(() => setReady(true));
    return () => { ro.disconnect(); cancelAnimationFrame(frame); };
  }, []);
  // Keep the selected option visible when the switch is wider than the screen.
  useEffect(() => {
    buttons.current[index]?.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: ready ? 'smooth' : 'auto' });
  }, [index]);

  function onKey(e: KeyboardEvent) {
    const last = options.length - 1;
    const next = e.key === 'ArrowRight' ? (index === last ? 0 : index + 1)
      : e.key === 'ArrowLeft' ? (index === 0 ? last : index - 1)
      : e.key === 'Home' ? 0 : e.key === 'End' ? last : null;
    if (next === null) return;
    e.preventDefault();
    onChange(options[next].value);
    buttons.current[next]?.focus();
  }

  return (
    <div className={`switch ${size}${block ? ' block' : ''}`}>
      <div ref={track} className="switch-track" role="group" aria-label={label} onKeyDown={onKey} onScroll={measure}
        data-fade-start={fade.start || undefined} data-fade-end={fade.end || undefined}>
        {pill && (
          <span className={`switch-selection${ready ? ' glide' : ''}`} aria-hidden="true"
            style={{ width: pill.w, transform: `translateX(${pill.x}px)` } as CSSProperties} />
        )}
        {options.map((o, i) => (
          <button key={o.value} ref={(el) => { buttons.current[i] = el; }} type="button"
            aria-pressed={i === index} tabIndex={i === index ? 0 : -1} onClick={() => onChange(o.value)}>
            <span className="switch-label">{o.label}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

// Which way the selection moved (+1 right, -1 left), so the content below can slide in from that side,
// like Arc UI's Tabs panels.
export function useTravel(position: number) {
  const previous = useRef(position);
  const direction = useRef(0);
  if (position !== previous.current) {
    direction.current = position > previous.current ? 1 : -1;
    previous.current = position;
  }
  return direction.current;
}

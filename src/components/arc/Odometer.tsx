import { useEffect, useState } from 'react';

const DIGITS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];

// Arc UI's Animated counter (uiarc.dev/components/animated-counter): each digit is a wheel that rolls
// to its new value rather than the number counting up. On first show the wheels roll up from 0,
// staggered 35ms per digit.
export function Odometer({ value, format = (n) => Math.round(n).toLocaleString('en-GB') }: {
  value: number;
  format?: (n: number) => string;
}) {
  const text = format(value);
  const [revealed, setRevealed] = useState(false);
  const [first, setFirst] = useState(true);
  useEffect(() => {
    const frame = requestAnimationFrame(() => setRevealed(true));
    const done = setTimeout(() => setFirst(false), 900);
    return () => { cancelAnimationFrame(frame); clearTimeout(done); };
  }, []);

  const chars = [...text];
  let order = 0;
  return (
    <span className="odometer" role="img" aria-label={text}>
      {chars.map((c, i) => {
        // Key from the right so the units column stays the same element as the number grows.
        const key = chars.length - i;
        if (!/\d/.test(c)) return <span key={`s${key}`} className="odo-symbol" aria-hidden="true">{c}</span>;
        const delay = first ? Math.min(order++ * 35, 250) : 0;
        return (
          <span key={`d${key}`} className="odo-column" aria-hidden="true">
            <span className="odo-sizer">0</span>
            <span className="odo-wheel" style={{ transform: `translateY(calc(${-(revealed ? Number(c) : 0)} * var(--cell)))`, transitionDelay: `${delay}ms` }}>
              {DIGITS.map((d) => <span key={d}>{d}</span>)}
            </span>
          </span>
        );
      })}
    </span>
  );
}

import type { ReactNode } from 'react';
import { Odometer } from './Odometer';

// Arc UI's Metric card (uiarc.dev/components/metric-card): label and change pill on top,
// a rolling number, then a quiet line of context.
export function MetricCard({ label, value, format, suffix, change, trend, context }: {
  label: string;
  value: number;
  format?: (n: number) => string;
  suffix?: ReactNode;
  change?: string;
  trend?: 'up' | 'down' | 'flat';
  context?: ReactNode;
}) {
  return (
    <div className="arc-metric">
      <div className="arc-metric-top">
        <span>{label}</span>
        {change && <small data-trend={trend}>{change}</small>}
      </div>
      <div className="arc-metric-value"><Odometer value={value} format={format} />{suffix && <span className="arc-unit">{suffix}</span>}</div>
      {context && <div className="arc-metric-context">{context}</div>}
    </div>
  );
}

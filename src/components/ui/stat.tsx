import type { ReactNode } from "react";

/** Big light-weight KPI number with a small label (use inside a <dl>). */
export function Stat({ label, value, note }: { label: string; value: ReactNode; note?: string }) {
  return (
    <div className="min-w-0">
      <dd className="text-5xl font-light leading-none tracking-tight tabular-nums sm:text-6xl">{value}</dd>
      <dt className="mt-2 text-sm text-ink">{label}</dt>
      {note && <dd className="mt-0.5 text-xs text-ink-muted">{note}</dd>}
    </div>
  );
}

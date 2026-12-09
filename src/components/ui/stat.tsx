import type { ReactNode } from "react";

/** Big light-weight KPI number with a small label (use inside a <dl>). */
export function Stat({ label, value, note }: { label: string; value: ReactNode; note?: string }) {
  return (
    <div className="flex min-w-0 flex-col">
      <dt className="order-2 mt-2 text-sm text-ink">{label}</dt>
      <dd className="order-1 text-4xl font-light leading-none tracking-tight tabular-nums sm:text-5xl">{value}</dd>
      {note && <dd className="order-3 mt-1 text-xs leading-normal text-ink-muted">{note}</dd>}
    </div>
  );
}

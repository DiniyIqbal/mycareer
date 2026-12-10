import Link from "next/link";

/** Shared empty-state block with icon, concise message and optional action link. */
export function EmptyState({
  title,
  description,
  actionHref,
  actionLabel,
}: {
  title: string;
  description: string;
  actionHref?: string;
  actionLabel?: string;
}) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center rounded-2xl border border-dashed border-line bg-surface-muted/40 px-5 py-7 text-center">
      <svg aria-hidden viewBox="0 0 24 24" className="size-6 text-accent" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="12" cy="12" r="9" />
        <path d="M12 8v4m0 4h.01" />
      </svg>
      <p className="mt-2.5 text-sm font-medium text-ink">{title}</p>
      <p className="mt-1 max-w-md text-sm leading-relaxed text-ink-muted">{description}</p>
      {actionHref && actionLabel && (
        <Link
          href={actionHref}
          className="mt-4 inline-flex min-h-11 items-center rounded-full bg-accent px-5 text-sm font-medium text-ink-inverse transition-colors hover:bg-accent-strong"
        >
          {actionLabel}
        </Link>
      )}
    </div>
  );
}

/** Loading skeleton for the HR recruiter dashboard. */
export function DashboardSkeleton() {
  return (
    <div role="status" aria-busy="true" className="animate-pulse space-y-6">
      <span className="sr-only">Loading dashboard…</span>
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-3">
          <div className="h-9 w-72 max-w-full rounded-full bg-surface-muted" />
          <div className="h-4 w-xl max-w-full rounded-full bg-surface-muted" />
        </div>
        <div className="flex gap-2">
          <div className="h-11 w-28 rounded-full bg-surface-muted" />
          <div className="h-11 w-24 rounded-full bg-surface-muted" />
        </div>
      </div>
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="h-28 rounded-3xl border border-line bg-surface p-5">
            <div className="h-9 w-16 rounded-xl bg-surface-muted" />
            <div className="mt-3 h-4 w-24 rounded-full bg-surface-muted" />
          </div>
        ))}
      </div>
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="h-56 rounded-3xl border border-line bg-surface lg:col-span-7" />
        <div className="h-56 rounded-3xl border border-line bg-surface-muted lg:col-span-5" />
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="h-64 rounded-3xl border border-line bg-surface" />
        <div className="h-64 rounded-3xl border border-line bg-surface" />
      </div>
      <div className="h-56 rounded-3xl border border-line bg-surface" />
    </div>
  );
}

/** Loading skeleton for the Kanban pipeline board. */
export function PipelineSkeleton() {
  return (
    <div role="status" aria-busy="true" className="animate-pulse space-y-6">
      <span className="sr-only">Loading pipeline…</span>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="h-8 w-64 max-w-full rounded-full bg-surface-muted" />
        <div className="flex gap-2">
          <div className="h-11 w-32 rounded-full bg-surface-muted" />
          <div className="h-11 w-28 rounded-full bg-surface-muted" />
        </div>
      </div>
      <div className="flex gap-4 overflow-hidden">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="h-80 w-72 shrink-0 rounded-3xl border border-line bg-surface-muted/60 p-3">
            <div className="h-6 w-28 rounded-full bg-surface-muted" />
            <div className="mt-4 space-y-3">
              <div className="h-24 rounded-2xl bg-surface" />
              <div className="h-24 rounded-2xl bg-surface" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/** Loading skeleton for list and workspace content pages. */
export function ListSkeleton() {
  return (
    <div role="status" aria-busy="true" className="animate-pulse space-y-5">
      <span className="sr-only">Loading…</span>
      <div className="flex items-center justify-between gap-4">
        <div className="h-8 w-44 rounded-full bg-surface-muted" />
        <div className="h-11 w-28 rounded-full bg-surface-muted" />
      </div>
      <div className="h-12 w-full rounded-2xl bg-surface-muted/70" />
      <div className="space-y-2 rounded-3xl border border-line bg-surface p-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="h-14 rounded-2xl bg-surface-muted/60" />
        ))}
      </div>
    </div>
  );
}

/** Loading skeleton for candidate-facing careers pages. */
export function CareersSkeleton() {
  return (
    <div role="status" aria-busy="true" className="mx-auto w-full max-w-5xl animate-pulse space-y-8 px-4 py-12">
      <span className="sr-only">Loading…</span>
      <div className="space-y-3">
        <div className="h-4 w-32 rounded-full bg-zinc-200 dark:bg-zinc-800" />
        <div className="h-10 w-80 max-w-full rounded-xl bg-zinc-200 dark:bg-zinc-800" />
        <div className="h-4 w-md max-w-full rounded-full bg-zinc-200 dark:bg-zinc-800" />
      </div>
      <div className="h-14 rounded-xl bg-zinc-200/80 dark:bg-zinc-800" />
      <div className="grid gap-4 sm:grid-cols-2">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="h-44 rounded-xl border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900" />
        ))}
      </div>
    </div>
  );
}

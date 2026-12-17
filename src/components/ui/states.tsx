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
        <div className="h-11 w-28 rounded-full bg-surface-muted" />
      </div>
      {/* Same order as the dashboard: interviews + Needs attention, figures, spread + top matches, by job. */}
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="h-64 rounded-3xl border border-line bg-surface lg:col-span-7" />
        <div className="h-64 rounded-3xl border border-line bg-surface-muted lg:col-span-5" />
      </div>
      <div className="grid grid-cols-2 gap-px overflow-hidden rounded-3xl border border-line bg-line lg:grid-cols-5">
        {[0, 1, 2, 3, 4].map((i) => (
          <div key={i} className={`h-28 bg-surface p-5 sm:p-6 ${i === 0 ? "col-span-2 lg:col-span-1" : ""}`}>
            <div className="h-9 w-16 rounded-xl bg-surface-muted" />
            <div className="mt-3 h-4 w-24 rounded-full bg-surface-muted" />
          </div>
        ))}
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
const bone = "rounded-full bg-zinc-200 dark:bg-zinc-800";
const bandBone = "rounded-full bg-white/25";

/** Loading skeleton for the careers landing page: hero, labelled search, count and job cards. */
export function CareersSkeleton() {
  return (
    <div role="status" aria-busy="true" className="animate-pulse motion-reduce:animate-none">
      <span className="sr-only">Loading…</span>
      <div className="bg-band">
        <div className="mx-auto w-full max-w-5xl px-4 pb-6 pt-6 sm:pb-10 sm:pt-12">
          <div className="h-8 w-72 max-w-full rounded-xl bg-white/25 sm:h-10 sm:w-96" />
          <div className={`mt-4 hidden h-4 w-md max-w-full sm:block ${bandBone}`} />
          <div className="mt-4 grid grid-cols-2 gap-2 rounded-xl bg-surface p-2 sm:mt-8 sm:grid-cols-[1.4fr_1fr_1fr_auto] sm:gap-3 sm:p-3">
            {["col-span-2 sm:col-span-1", "", ""].map((span, i) => (
              <div key={i} className={span}>
                <div className={`mb-2 h-3 w-16 ${bone}`} />
                <div className="h-11 rounded-lg bg-zinc-200/70 dark:bg-zinc-800/70" />
              </div>
            ))}
            <div className="col-span-2 h-11 self-end rounded-lg bg-zinc-200 sm:col-span-1 sm:w-24 dark:bg-zinc-800" />
          </div>
        </div>
      </div>
      <div className="mx-auto w-full max-w-5xl px-4 py-6 sm:py-10">
        <div className={`mb-4 h-4 w-36 ${bone}`} />
        <div className="grid gap-5 sm:grid-cols-2">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="h-48 rounded-xl bg-white ring-1 ring-zinc-200 dark:bg-zinc-900 dark:ring-zinc-800" />
          ))}
        </div>
      </div>
    </div>
  );
}

/** Loading skeleton for the application form (sits inside the form's card). */
export function ApplySkeleton() {
  return (
    <div role="status" aria-busy="true" className="animate-pulse motion-reduce:animate-none">
      <span className="sr-only">Loading…</span>
      <div className={`h-4 w-36 ${bone}`} />
      <div className="mt-5 h-8 w-72 max-w-full rounded-xl bg-zinc-200 dark:bg-zinc-800" />
      <div className={`mb-8 mt-3 h-4 w-48 ${bone}`} />
      <div className="space-y-6">
        {["w-24", "w-16", "w-32", "w-20"].map((w) => (
          <div key={w}>
            <div className={`mb-2 h-4 ${w} ${bone}`} />
            <div className="h-11 rounded-lg bg-zinc-200/70 dark:bg-zinc-800/70" />
          </div>
        ))}
        <div className="h-32 rounded-lg bg-zinc-200/70 dark:bg-zinc-800/70" />
        <div className="h-12 w-full rounded-lg bg-zinc-200 sm:w-48 dark:bg-zinc-800" />
      </div>
    </div>
  );
}

/** Loading skeleton for a careers job page: title band, description and summary panel. */
export function JobDetailSkeleton() {
  return (
    <div role="status" aria-busy="true" className="animate-pulse motion-reduce:animate-none">
      <span className="sr-only">Loading…</span>
      <div className="bg-band">
        <div className="mx-auto w-full max-w-5xl px-4 py-8 sm:py-10">
          <div className={`h-4 w-40 ${bandBone}`} />
          <div className="mt-5 h-8 w-80 max-w-full rounded-xl bg-white/25 sm:h-10" />
          <div className={`mt-3 h-4 w-56 ${bandBone}`} />
          <div className="mt-4 flex gap-2">
            {["w-20", "w-16", "w-28"].map((w) => <div key={w} className={`h-7 ${w} ${bandBone}`} />)}
          </div>
          <div className={`mt-4 h-4 w-60 lg:hidden ${bandBone}`} />
          <div className="mt-4 h-12 rounded-lg bg-white/40 lg:hidden" />
        </div>
      </div>
      <div className="mx-auto grid w-full max-w-5xl gap-8 px-4 py-10 lg:grid-cols-[1fr_300px]">
        <div className="space-y-3 rounded-xl bg-white p-6 ring-1 ring-zinc-200 sm:p-8 dark:bg-zinc-900 dark:ring-zinc-800">
          {["w-full", "w-11/12", "w-full", "w-4/5", "w-full", "w-2/3"].map((w, i) => <div key={i} className={`h-4 ${w} ${bone}`} />)}
        </div>
        <div className="hidden h-56 rounded-xl bg-white ring-1 ring-zinc-200 lg:block dark:bg-zinc-900 dark:ring-zinc-800" />
      </div>
    </div>
  );
}

import Link from "next/link";
import type { ReactNode } from "react";

/** Surface panel: 24px radius, card shadow (a border in dark mode), 20px title and optional ↗ link. */
export function Card({ id, title, hint, href, hrefLabel, className = "", children }: {
  id: string;
  title: string;
  hint?: string;
  /** Top-right ↗ link to the full page. */
  href?: string;
  hrefLabel?: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <section aria-labelledby={id} className={`flex flex-col rounded-3xl border border-line bg-surface p-5 shadow-card sm:p-6 ${className}`}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 id={id} className="text-xl font-medium leading-snug tracking-tight">{title}</h2>
          {hint && <p className="mt-1 text-sm leading-relaxed text-ink-muted">{hint}</p>}
        </div>
        {href && (
          <Link href={href} aria-label={hrefLabel ?? `Open ${title}`}
            className="inline-flex size-11 shrink-0 items-center justify-center rounded-full border border-line text-ink transition-colors outline-offset-2 hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-accent">
            <svg aria-hidden viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <path d="M7 17 17 7M8 7h9v9" />
            </svg>
          </Link>
        )}
      </div>
      <div className="mt-5 flex flex-1 flex-col">{children}</div>
    </section>
  );
}

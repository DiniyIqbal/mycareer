"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";

/**
 * Error state for every HR page. Sits inside the workspace layout, so the
 * header and navigation stay and HR can move on. Plain words, nothing
 * technical; the details go to the console for whoever is debugging.
 */
export default function WorkspaceError({ error, retry }: { error: unknown; retry: () => void }) {
  const heading = useRef<HTMLHeadingElement>(null);
  const pathname = usePathname();

  useEffect(() => {
    console.error(error);
    heading.current?.focus(); // screen readers and keyboard users land on the message
  }, [error]);

  return (
    <main className="mx-auto max-w-md py-12 text-center sm:py-20">
      <svg aria-hidden viewBox="0 0 24 24" className="mx-auto size-10 text-accent" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
        <path d="M12 9v4m0 4h.01M10.3 3.9 2.4 17.5A2 2 0 0 0 4.1 20.5h15.8a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z" />
      </svg>
      <h1 ref={heading} tabIndex={-1} className="mt-4 text-[28px] font-medium leading-tight tracking-tight text-balance outline-none">
        This page couldn’t load
      </h1>
      <p className="mt-2 text-ink-muted">
        We couldn’t get this information just now. Try again in a moment. If it keeps happening, check your connection.
      </p>
      <div className="mt-6 flex flex-col items-center justify-center gap-3 sm:flex-row">
        <button type="button" onClick={() => retry()}
          className="inline-flex min-h-11 cursor-pointer items-center rounded-full bg-accent px-5 text-sm font-medium text-ink-inverse transition-colors hover:bg-accent-strong">
          Try again
        </button>
        {pathname !== "/app" && (
          <Link href="/app"
            className="inline-flex min-h-11 items-center rounded-full border border-line bg-surface px-5 text-sm font-medium text-ink transition-colors hover:bg-surface-muted">
            Go to dashboard
          </Link>
        )}
      </div>
    </main>
  );
}

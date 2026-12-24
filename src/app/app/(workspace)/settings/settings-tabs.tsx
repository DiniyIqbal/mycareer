"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const TABS = [
  { href: "/app/settings/team", label: "Team" },
  { href: "/app/settings/templates", label: "Email templates" },
  { href: "/app/settings/psychometrics", label: "Psychometrics", prefix: true },
  { href: "/app/settings/privacy", label: "Privacy" },
  // Kept at /app/requests (links in emails and bookmarks still work); shown as part of Settings.
  { href: "/app/requests", label: "Data requests", counts: true },
];

/** `openRequests` is left out while the count loads; the badge then appears without moving the tabs. */
export function SettingsTabs({ openRequests }: { openRequests?: number }) {
  const pathname = usePathname();
  return (
    <nav aria-label="Settings" className="mb-6 flex gap-4 overflow-x-auto border-b border-line">
      {TABS.map((t) => {
        // Data requests and Psychometrics stay current on their detail pages.
        const current = t.counts || t.prefix ? pathname.startsWith(t.href) : pathname === t.href;
        return (
          <Link key={t.href} href={t.href} aria-current={current ? "page" : undefined}
            className="-mb-px inline-flex min-h-11 shrink-0 items-center gap-1.5 whitespace-nowrap border-b-2 border-transparent px-1 text-sm text-ink-muted outline-offset-2 transition-colors hover:text-ink focus-visible:outline-2 focus-visible:outline-accent aria-[current=page]:border-ink aria-[current=page]:font-medium aria-[current=page]:text-ink">
            {t.label}
            {t.counts && openRequests ? (
              <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold tabular-nums text-amber-900">
                {openRequests}
                <span className="sr-only"> open</span>
              </span>
            ) : null}
          </Link>
        );
      })}
    </nav>
  );
}

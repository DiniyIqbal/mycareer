"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

/**
 * `match`: other path prefixes that also mark this item current (Settings covers Data requests).
 * `badgeLabel`: what the badge counts, read after the number by screen readers ("2 open data requests").
 */
export type NavItem = { href: string; label: string; badge?: number; badgeLabel?: string; match?: string[] };

/** Pill navigation on the teal band; the current section is the white pill. */
export function NavLinks({ items }: { items: NavItem[] }) {
  const path = usePathname();
  return (
    <ul className="flex items-center gap-1.5">
      {items.map((i) => {
        const prefixes = i.match ?? [i.href];
        const active = i.href === "/app" ? path === "/app" : prefixes.some((p) => path.startsWith(p));
        return (
          <li key={i.href}>
            <Link href={i.href} aria-current={active ? "page" : undefined}
              className={`inline-flex min-h-11 items-center gap-1.5 whitespace-nowrap rounded-full px-4 text-sm font-medium outline-offset-2 transition-colors focus-visible:outline-2 focus-visible:outline-band-ink ${
                active ? "bg-white text-brand-ink" : "text-band-ink hover:bg-white/10"}`}>
              {i.label}
              {i.badge ? (
                <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold tabular-nums text-amber-900 dark:bg-amber-950 dark:text-amber-200">
                  {i.badge}
                  {i.badgeLabel && <span className="sr-only"> {i.badgeLabel}</span>}
                </span>
              ) : null}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

/**
 * `match`: other path prefixes that also mark this item current (Settings covers Data requests).
 * `badgeLabel`: what the badge counts, read after the number by screen readers ("2 open data requests").
 */
export type NavItem = {
  href: string;
  label: string;
  icon: keyof typeof ICONS;
  badge?: number;
  badgeLabel?: string;
  match?: string[];
};

/** 20px outline icons; decorative, the label is always written next to or under them. */
const ICONS = {
  home: <path d="M3.5 9.2 10 3.8l6.5 5.4V16a1 1 0 0 1-1 1h-3.25v-4.5h-4.5V17H4.5a1 1 0 0 1-1-1Z" />,
  jobs: <><rect x="2.75" y="6" width="14.5" height="10.5" rx="2" /><path d="M7 6V4.75A1.25 1.25 0 0 1 8.25 3.5h3.5A1.25 1.25 0 0 1 13 4.75V6M2.75 10.5h14.5" /></>,
  candidates: <><circle cx="8" cy="7" r="2.75" /><path d="M2.75 16.5c.6-2.9 2.7-4.5 5.25-4.5s4.65 1.6 5.25 4.5M13 4.6a2.6 2.6 0 0 1 0 4.8M15 12.4c1.2.6 2 1.9 2.25 4.1" /></>,
  settings: <><circle cx="10" cy="10" r="2.5" /><path d="M10 2.75v2M10 15.25v2M17.25 10h-2M4.75 10h-2M15.1 4.9l-1.4 1.4M6.3 13.7l-1.4 1.4M15.1 15.1l-1.4-1.4M6.3 6.3 4.9 4.9" /></>,
} as const;

/**
 * Navigation on the darker teal strip; the current section is the white pill.
 * Phones: an even row of tabs, icon above label, so every section fits at 375px without scrolling.
 * Tablet and up: one row of pills, icon beside label.
 */
export function NavLinks({ items }: { items: NavItem[] }) {
  const path = usePathname();
  return (
    <ul className="grid auto-cols-fr grid-flow-col gap-1 sm:flex sm:gap-1.5">
      {items.map((i) => {
        const prefixes = i.match ?? [i.href];
        const active = i.href === "/app" ? path === "/app" : prefixes.some((p) => path.startsWith(p));
        return (
          <li key={i.href} className="min-w-0">
            <Link href={i.href} aria-current={active ? "page" : undefined}
              className={`relative flex min-h-14 flex-col items-center justify-center gap-0.5 rounded-2xl px-1 text-xs font-medium outline-offset-2 transition-colors focus-visible:outline-2 focus-visible:outline-band-ink sm:min-h-11 sm:flex-row sm:gap-2 sm:rounded-full sm:px-4 sm:text-sm ${
                active ? "bg-white text-brand-ink" : "text-band-ink hover:bg-white/10"}`}>
              <span className="relative">
                <svg aria-hidden viewBox="0 0 20 20" className="size-5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
                  {ICONS[i.icon]}
                </svg>
                {/* Phones: the count sits on the icon's corner. */}
                {i.badge ? (
                  <span aria-hidden className="absolute -right-2.5 -top-1.5 min-w-4 rounded-full bg-amber-100 px-1 text-center text-[10px] font-semibold leading-4 tabular-nums text-amber-900 sm:hidden">
                    {i.badge > 9 ? "9+" : i.badge}
                  </span>
                ) : null}
              </span>
              <span className="max-w-full truncate">{i.label}</span>
              {i.badge ? (
                <span className="sr-only sm:not-sr-only sm:rounded-full sm:bg-amber-100 sm:px-2 sm:py-0.5 sm:text-xs sm:font-semibold sm:tabular-nums sm:text-amber-900">
                  <span className="sr-only">, </span>{i.badge}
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

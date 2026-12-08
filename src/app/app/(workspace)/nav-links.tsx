"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export type NavItem = { href: string; label: string; badge?: number };

/** Pill navigation; the current section is the dark pill. */
export function NavLinks({ items }: { items: NavItem[] }) {
  const path = usePathname();
  return (
    <ul className="flex items-center gap-1">
      {items.map((i) => {
        const active = i.href === "/app" ? path === "/app" : path.startsWith(i.href);
        return (
          <li key={i.href}>
            <Link href={i.href} aria-current={active ? "page" : undefined}
              className={`inline-flex min-h-11 items-center gap-1.5 whitespace-nowrap rounded-full px-4 text-sm font-medium outline-offset-2 focus-visible:outline-2 focus-visible:outline-accent ${
                active ? "bg-ink text-ink-inverse" : "text-ink-muted hover:text-ink"}`}>
              {i.label}
              {i.badge ? <span className="rounded-full bg-amber-100 px-1.5 text-xs font-semibold text-amber-900">{i.badge}</span> : null}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import type { Lang } from "@/lib/i18n/careers";

type NavLink = { href: string; label: string; match: "jobs" | "my" | "privacy" };

function section(pathname: string): NavLink["match"] {
  if (/\/careers\/[^/]+\/my(\/|$)/.test(pathname)) return "my";
  if (/\/careers\/[^/]+\/privacy(\/|$)/.test(pathname)) return "privacy";
  return "jobs";
}

/** Candidate navigation: links + language switch; collapses to a menu on phones. */
export function CareersNav({ lang, links, switchLabel, switchShort, menuLabel }: {
  lang: Lang; links: NavLink[]; switchLabel: string; switchShort: string; menuLabel: string;
}) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const active = section(pathname);
  const base = pathname.replace(/^\/(ms|en)(?=\/careers)/, "");
  const switchHref = lang === "ms" ? base : `/ms${base}`;
  const other = lang === "ms" ? "en" : "ms";

  const item = (l: NavLink, mobile = false) => (
    <Link key={l.href} href={l.href} aria-current={active === l.match ? "page" : undefined} onClick={() => setOpen(false)}
      className={mobile
        ? "block rounded-md px-3 py-2.5 text-base aria-[current=page]:bg-brand-soft aria-[current=page]:font-semibold aria-[current=page]:text-brand-ink dark:aria-[current=page]:bg-teal-950 dark:aria-[current=page]:text-teal-200"
        : "rounded-md px-3 py-2 text-sm text-zinc-700 hover:bg-zinc-100 aria-[current=page]:font-semibold aria-[current=page]:text-brand dark:text-zinc-300 dark:hover:bg-zinc-900 dark:aria-[current=page]:text-teal-400"}>
      {l.label}
    </Link>
  );
  const switcher = (
    <Link href={switchHref} hrefLang={other} lang={other} title={switchLabel} aria-label={switchLabel}
      className="rounded-full border border-zinc-300 px-3 py-1 text-sm font-medium hover:bg-zinc-50 dark:border-zinc-700 dark:hover:bg-zinc-900">
      {switchShort}
    </Link>
  );

  return (
    <>
      <nav aria-label={menuLabel} className="hidden items-center gap-1 sm:flex">
        {links.map((l) => item(l))}
        <span className="ml-2">{switcher}</span>
      </nav>
      <div className="flex items-center gap-2 sm:hidden">
        {switcher}
        <button type="button" aria-expanded={open} aria-controls="careers-menu" onClick={() => setOpen((o) => !o)}
          className="rounded-md border border-zinc-300 px-3 py-1.5 text-sm font-medium dark:border-zinc-700">
          {menuLabel}
        </button>
      </div>
      {open && (
        <nav id="careers-menu" aria-label={menuLabel}
          className="absolute inset-x-0 top-16 border-b border-zinc-200 bg-white p-3 shadow-sm sm:hidden dark:border-zinc-800 dark:bg-zinc-950">
          {links.map((l) => item(l, true))}
        </nav>
      )}
    </>
  );
}

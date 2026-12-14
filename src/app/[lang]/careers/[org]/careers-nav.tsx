"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { switchLangPath, type Lang } from "@/lib/i18n/careers";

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
  const switchHref = switchLangPath(pathname, lang);
  const other = lang === "ms" ? "en" : "ms";

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open]);

  const item = (l: NavLink, mobile = false) => (
    <Link key={l.href} href={l.href} aria-current={active === l.match ? "page" : undefined} onClick={() => setOpen(false)}
      className={mobile
        ? "flex min-h-11 items-center rounded-lg px-3 py-2 text-base text-ink outline-offset-2 focus-visible:outline-2 focus-visible:outline-brand aria-[current=page]:bg-accent-soft aria-[current=page]:font-semibold aria-[current=page]:text-accent-ink"
        : "inline-flex min-h-11 items-center rounded-full px-4 text-sm font-medium text-band-ink outline-offset-2 transition-colors hover:bg-band-strong focus-visible:outline-2 focus-visible:outline-band-ink aria-[current=page]:bg-white aria-[current=page]:font-semibold aria-[current=page]:text-brand-ink"}>
      {l.label}
    </Link>
  );
  const switcher = (
    <Link href={switchHref} hrefLang={other} lang={other} title={switchLabel} aria-label={switchLabel}
      className="inline-flex min-h-11 items-center rounded-full border border-band-line px-3.5 text-sm font-medium text-band-ink outline-offset-2 transition-colors hover:bg-band-strong focus-visible:outline-2 focus-visible:outline-band-ink">
      {switchShort}
    </Link>
  );

  return (
    <>
      <nav aria-label={menuLabel} className="hidden items-center gap-2 sm:flex">
        {links.map((l) => item(l))}
        <span className="ml-1">{switcher}</span>
      </nav>
      <div className="flex items-center gap-2 sm:hidden">
        {switcher}
        <button type="button" aria-expanded={open} aria-controls="careers-menu" onClick={() => setOpen((o) => !o)}
          className="inline-flex min-h-11 cursor-pointer items-center rounded-full border border-band-line px-3.5 text-sm font-medium text-band-ink outline-offset-2 transition-colors hover:bg-band-strong focus-visible:outline-2 focus-visible:outline-band-ink">
          {menuLabel}
        </button>
      </div>
      {open && (
        <nav id="careers-menu" aria-label={menuLabel}
          className="absolute inset-x-0 top-16 space-y-1 border-b border-line bg-surface p-3 shadow-pop sm:hidden">
          {links.map((l) => item(l, true))}
        </nav>
      )}
    </>
  );
}

"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";
import { signOut } from "@/app/login/actions";

/**
 * Account button on the teal band: who you're signed in as, the careers page
 * (on phones, where there's no room for it in the bar) and Sign out.
 * Closes on Escape (focus returns to the button) and on a click outside.
 */
export function AccountMenu({ orgName, roleLabel, careersHref }: { orgName: string; roleLabel: string; careersHref: string }) {
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const menuId = useId();

  useEffect(() => {
    if (!open) return;
    const onClick = (e: MouseEvent) => { if (!wrap.current?.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") { setOpen(false); button.current?.focus(); } };
    document.addEventListener("mousedown", onClick);
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("mousedown", onClick); document.removeEventListener("keydown", onKey); };
  }, [open]);

  const initials = orgName.split(/[\s-]+/).filter(Boolean).slice(0, 2).map((w) => w[0]?.toUpperCase()).join("") || "?";
  const item = "flex min-h-11 w-full items-center gap-3 rounded-xl px-3 text-left text-sm font-medium text-ink outline-offset-[-2px] transition-colors hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-accent";

  return (
    <div ref={wrap} className="relative">
      <button ref={button} type="button" aria-expanded={open} aria-controls={menuId} onClick={() => setOpen((o) => !o)}
        className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-full border border-band-line p-1 pr-1 text-band-ink outline-offset-2 transition-colors hover:bg-band-strong focus-visible:outline-2 focus-visible:outline-band-ink sm:pr-3">
        <span aria-hidden className="grid size-9 place-items-center rounded-full bg-white text-xs font-semibold text-brand-ink">{initials}</span>
        <span className="hidden text-sm font-medium sm:inline">Account</span>
        <span className="sr-only sm:hidden">Account</span>
        <svg aria-hidden viewBox="0 0 20 20" className={`hidden size-4 transition-transform motion-reduce:transition-none sm:block ${open ? "rotate-180" : ""}`} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="m5 8 5 5 5-5" /></svg>
      </button>
      <div id={menuId} hidden={!open}
        className="absolute right-0 top-full z-40 mt-2 w-64 rounded-2xl border border-line bg-surface p-1.5 text-ink shadow-pop">
        <div className="border-b border-line px-3 pb-3 pt-2">
          <p className="truncate text-sm font-medium">{orgName}</p>
          <p className="text-xs text-ink-muted">Signed in as {roleLabel}</p>
        </div>
        <div className="pt-1.5">
          <Link href={careersHref} className={`${item} md:hidden`} onClick={() => setOpen(false)}>
            <svg aria-hidden viewBox="0 0 20 20" className="size-5 shrink-0 text-ink-muted" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d="M11.5 3.5h5v5M8.5 11.5l8-8M16.5 11v4.5a1 1 0 0 1-1 1h-11a1 1 0 0 1-1-1v-11a1 1 0 0 1 1-1H9" /></svg>
            Careers page
          </Link>
          <form action={signOut}>
            <button className={`${item} cursor-pointer`}>
              <svg aria-hidden viewBox="0 0 20 20" className="size-5 shrink-0 text-ink-muted" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d="M8 16.5H4.5a1 1 0 0 1-1-1v-11a1 1 0 0 1 1-1H8M13 13.5 16.5 10 13 6.5M16.5 10H8" /></svg>
              Sign out
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}

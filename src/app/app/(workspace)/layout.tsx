import type { Metadata, Viewport } from "next";
import Image from "next/image";
import Link from "next/link";
import { Suspense } from "react";
import { isHr, requireMembership } from "@/lib/auth/membership";
import { orgLogo } from "@/lib/branding";
import { createClient } from "@/lib/supabase/server";
import { ROLE_LABEL } from "@/lib/team/roles";
import { PwaRegister } from "@/components/pwa/register";
import { SkipLink } from "@/components/skip-link";
import { ListSkeleton } from "@/components/ui/states";
import { AccountMenu } from "./account-menu";
import { NavLinks, type NavItem } from "./nav-links";

/** Installable HR app (PWA): manifest and icons on HR pages only. */
export const metadata: Metadata = {
  manifest: "/pwa/manifest.webmanifest",
  appleWebApp: { capable: true, title: "Al-Farhain Career", statusBarStyle: "default" },
  icons: { apple: "/pwa/apple-touch-icon.png" },
};
export const viewport: Viewport = { themeColor: "#0a7c8a" };


export default function WorkspaceLayout({ children }: LayoutProps<"/app">) {
  return (
    <div className="flex min-h-full flex-1 flex-col bg-canvas text-ink">
      <PwaRegister />
      <SkipLink />
      {/* The teal band (Al-Farhain brand): a top bar with the logo, then the navigation strip. */}
      <Suspense
        fallback={
          <div className="bg-band" aria-hidden>
            <div className="mx-auto flex h-16 w-full max-w-7xl items-center justify-between px-4 sm:h-[72px] sm:px-6">
              <div className="h-11 w-36 animate-pulse rounded-full bg-white/25" />
              <div className="flex gap-2">
                <div className="size-11 animate-pulse rounded-full bg-white/25" />
                <div className="h-11 w-11 animate-pulse rounded-full bg-white/25 sm:w-32" />
              </div>
            </div>
            <div className="bg-band-strong"><div className="mx-auto h-[4.25rem] max-w-7xl sm:h-[3.75rem]" /></div>
          </div>
        }
      >
        <WorkspaceHeader />
      </Suspense>
      <div id="content" tabIndex={-1} className="mx-auto w-full max-w-7xl flex-1 px-4 pb-12 pt-6 outline-none sm:px-6 sm:pt-8">
        <Suspense fallback={<ListSkeleton />}>{children}</Suspense>
      </div>
    </div>
  );
}

// Controls on the teal band: white text, light outline, darker teal on hover.
const iconBtn = "relative inline-flex size-11 shrink-0 items-center justify-center rounded-full border border-band-line text-band-ink outline-offset-2 transition-colors hover:bg-band-strong focus-visible:outline-2 focus-visible:outline-band-ink";
const pillBtn = "min-h-11 shrink-0 items-center rounded-full border border-band-line px-4 text-sm font-medium text-band-ink outline-offset-2 transition-colors hover:bg-band-strong focus-visible:outline-2 focus-visible:outline-band-ink";

async function WorkspaceHeader() {
  const m = await requireMembership();
  const supabase = await createClient();
  const [{ count }, { count: openRequests }] = await Promise.all([
    supabase.from("notifications").select("id", { count: "exact", head: true }).eq("user_id", m.userId).is("read_at", null),
    // RLS: HR only; hiring managers get 0.
    supabase.from("data_requests").select("id", { count: "exact", head: true }).eq("org_id", m.orgId).eq("status", "open"),
  ]);
  const unread = count ?? 0;
  const logo = orgLogo(m.orgSlug);
  const items: NavItem[] = [
    { href: "/app", label: "Dashboard", icon: "home" },
    { href: "/app/jobs", label: "Jobs", icon: "jobs" },
    { href: "/app/candidates", label: "Candidates", icon: "candidates" },
    ...(isHr(m)
      ? [
          // Data requests live under Settings (a Settings tab); the open count stays on the
          // Settings item so the 21-day PDPA deadline is never out of sight.
          {
            href: "/app/settings/team", label: "Settings", icon: "settings" as const, match: ["/app/settings", "/app/requests"],
            badge: openRequests ?? 0, badgeLabel: openRequests === 1 ? "open data request" : "open data requests",
          },
        ]
      : []),
  ];
  const careersHref = `/careers/${m.orgSlug}`;
  return (
    <div className="bg-band text-band-ink">
      <header className="mx-auto flex h-16 w-full max-w-7xl items-center gap-3 px-4 sm:h-[72px] sm:px-6">
        {logo ? (
          // White badge: the teal wordmark would disappear on the teal band.
          <Link href="/app" className="inline-flex min-h-11 shrink-0 items-center rounded-full bg-white px-3.5 outline-offset-2 transition-colors hover:bg-brand-soft focus-visible:outline-2 focus-visible:outline-band-ink sm:px-4">
            <Image src={logo.src} width={logo.width} height={logo.height} alt={`${m.orgName} dashboard`} priority
              sizes="160px" className="h-5 w-auto sm:h-6" />
          </Link>
        ) : (
          <Link href="/app" className="inline-flex min-h-11 min-w-0 max-w-[12rem] items-center rounded-full border border-band-line px-4 text-base font-medium tracking-tight outline-offset-2 transition-colors hover:bg-band-strong focus-visible:outline-2 focus-visible:outline-band-ink sm:max-w-xs">
            <span aria-hidden className="mr-2.5 size-2.5 shrink-0 rounded-full bg-accent-bright" />
            <span className="truncate">{m.orgName}</span>
          </Link>
        )}
        {/* Product name: says which tool this is, next to whose logo. Hidden on phones to keep one row. */}
        <p className="hidden border-l border-band-line pl-3 text-sm sm:block">
          <span className="font-semibold">MyCareer</span> <span className="opacity-90">for HR</span>
        </p>
        <div className="ml-auto flex items-center gap-2">
          <Link href={careersHref} className={`hidden md:inline-flex ${pillBtn}`}>
            Careers page
            <svg aria-hidden viewBox="0 0 20 20" className="ml-1.5 size-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M7 13 13 7M8 7h5v5" /></svg>
          </Link>
          <Link href="/app/notifications" className={iconBtn} aria-label={unread ? `Notifications, ${unread} unread` : "Notifications"}>
            <svg aria-hidden viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="1.8">
              <path d="M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10.3 21a1.94 1.94 0 0 0 3.4 0" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            {unread > 0 && (
              <span className="absolute -right-1 -top-1 min-w-5 rounded-full bg-brand-bright px-1.5 text-center text-[11px] font-semibold leading-5 tabular-nums text-ink">
                {unread > 99 ? "99+" : unread}
              </span>
            )}
          </Link>
          <AccountMenu orgName={m.orgName} roleLabel={ROLE_LABEL[m.role]} careersHref={careersHref} />
        </div>
      </header>
      {/* Darker strip for the sections: full width on phones (even tabs), pills from tablet up. */}
      <div className="bg-band-strong">
        <nav aria-label="Main" className="mx-auto w-full max-w-7xl px-2 py-1.5 sm:px-6 sm:py-2">
          <NavLinks items={items} />
        </nav>
      </div>
    </div>
  );
}

import type { Metadata, Viewport } from "next";
import Image from "next/image";
import Link from "next/link";
import { Suspense } from "react";
import { SkipLink } from "@/components/skip-link";
import { orgLogo } from "@/lib/branding";
import { LoginForm } from "./login-form";

export const metadata: Metadata = {
  title: "Sign in · Al-Farhain Career",
  // The installed HR app (PWA) can be added from here too.
  manifest: "/pwa/manifest.webmanifest",
  appleWebApp: { capable: true, title: "Al-Farhain Career", statusBarStyle: "default" },
  icons: { apple: "/pwa/apple-touch-icon.png" },
};
export const viewport: Viewport = { themeColor: "#0a7c8a" };

/** The organisation whose careers site opens at "/" (same check as next.config.ts). */
function homeOrg() {
  const slug = process.env.DEFAULT_CAREERS_ORG ?? "";
  return /^[a-z0-9][a-z0-9-]{1,62}$/.test(slug) ? slug : null;
}

const onBand = "rounded-full outline-offset-2 focus-visible:outline-2 focus-visible:outline-band-ink";

export default function LoginPage(props: PageProps<"/login">) {
  const home = homeOrg();
  const logo = home ? orgLogo(home) : null;
  return (
    <div className="flex min-h-full flex-1 flex-col bg-canvas text-ink">
      <SkipLink />
      <header className="bg-band text-band-ink">
        <div className="mx-auto flex h-16 w-full max-w-5xl items-center justify-between gap-4 px-4">
          {logo ? (
            <Link href="/" translate="no" className="flex min-h-11 items-center rounded-lg outline-offset-2 focus-visible:outline-2 focus-visible:outline-band-ink">
              {/* White badge: the teal wordmark would disappear on the teal band. */}
              <span className="flex h-11 items-center rounded-lg bg-white px-2.5">
                <Image src={logo.src} width={logo.width} height={logo.height} alt="Al-Farhain careers" priority
                  sizes="(min-width: 640px) 172px, 140px" className="h-[26px] w-auto sm:h-8" />
              </span>
            </Link>
          ) : (
            <span translate="no" className="font-semibold">Al-Farhain Career</span>
          )}
          {home && (
            <Link href="/" className={`inline-flex min-h-11 items-center gap-1.5 px-3 text-sm font-medium transition-colors hover:bg-band-strong ${onBand}`}>
              <svg aria-hidden viewBox="0 0 20 20" className="size-5 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                <path d="M16 10H4m5-5-5 5 5 5" />
              </svg>
              Back to careers
            </Link>
          )}
        </div>
      </header>

      <div className="relative flex flex-1 flex-col">
        {/* The teal carries on behind the top of the card, like the careers hero. */}
        <div aria-hidden className="absolute inset-x-0 top-0 h-36 bg-band sm:h-44" />
        <main id="content" tabIndex={-1} className="relative mx-auto w-full max-w-md px-4 pb-12 pt-6 outline-none sm:px-6 sm:pt-10">
          {/* The heading and form live together in LoginForm: both change with the mode. */}
          <div className="rounded-3xl bg-surface p-6 shadow-pop sm:p-8">
            <Suspense fallback={<LoginForm />}>
              <LoginWithNext searchParams={props.searchParams} />
            </Suspense>
          </div>
        </main>
      </div>
    </div>
  );
}

async function LoginWithNext({ searchParams }: Pick<PageProps<"/login">, "searchParams">) {
  const { next, mode, email } = await searchParams;
  return (
    <LoginForm
      next={typeof next === "string" ? next : undefined}
      initialMode={mode === "signup" ? "signup" : "signin"}
      email={typeof email === "string" ? email.slice(0, 254) : undefined}
    />
  );
}

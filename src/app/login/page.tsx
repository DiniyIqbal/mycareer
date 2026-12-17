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
  const logoChip = logo && (
    // White chip: the teal wordmark would disappear on the teal band.
    <span className="flex h-11 items-center rounded-full bg-white px-4">
      <Image src={logo.src} width={logo.width} height={logo.height} alt="Al-Farhain careers" priority
        sizes="(min-width: 640px) 172px, 140px" className="h-[24px] w-auto sm:h-7" />
    </span>
  );
  return (
    <div className="flex min-h-full flex-1 flex-col bg-canvas text-ink lg:grid lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
      <SkipLink />

      {/* Phones and tablets: a compact teal header. */}
      <header className="bg-band text-band-ink lg:hidden">
        <div className="mx-auto flex h-[4.5rem] w-full max-w-5xl items-center justify-between gap-4 px-4 sm:px-6">
          {logo ? (
            <Link href="/" translate="no" className={`flex min-h-11 items-center ${onBand}`}>{logoChip}</Link>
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

      {/* Desktop: the brand panel fills the left. */}
      <aside aria-label="About MyCareer" className="hidden flex-col bg-band px-10 py-10 text-band-ink lg:flex xl:px-14">
        <div>
          {logo ? (
            <Link href="/" translate="no" className={`inline-flex min-h-11 items-center ${onBand}`}>{logoChip}</Link>
          ) : (
            <span translate="no" className="font-semibold">Al-Farhain Career</span>
          )}
          <p className="mt-4 text-sm"><span className="font-semibold">MyCareer</span> for HR</p>
        </div>
        <div className="my-auto max-w-md py-12">
          <p className="text-[40px] font-medium leading-[1.1] tracking-tight text-balance xl:text-5xl">
            Every applicant read. Every reply sent. Every record kept.
          </p>
          <ul className="mt-10 divide-y divide-band-line rounded-3xl bg-band-strong px-6 py-2 text-[15px]">
            {["Hiring pipeline per job", "CV match to help you sort — not decide", "PDPA consent, data requests and audit log"].map((f) => (
              <li key={f} className="flex items-center justify-between gap-4 py-3.5">
                {f}
                <svg aria-hidden viewBox="0 0 20 20" className="size-5 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="m4.5 10.5 3.5 3.5 7.5-8" /></svg>
              </li>
            ))}
          </ul>
        </div>
        {home && (
          <p className="text-sm">
            Looking for a job? <Link href="/" className="font-medium underline underline-offset-4 outline-offset-2 focus-visible:outline-2 focus-visible:outline-band-ink">Open the careers site</Link>
          </p>
        )}
      </aside>

      <main id="content" tabIndex={-1} className="mx-auto flex w-full max-w-md flex-1 flex-col px-4 py-10 outline-none sm:px-6 sm:py-16 lg:justify-center">
        {/* The heading and form live together in LoginForm: both change with the mode. */}
        <Suspense fallback={<LoginForm />}>
          <LoginWithNext searchParams={props.searchParams} />
        </Suspense>
      </main>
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

import type { Metadata, Viewport } from "next";
import { Suspense } from "react";
import { SkipLink } from "@/components/skip-link";
import { LoginForm } from "./login-form";

export const metadata: Metadata = {
  title: "Sign in · Al-Farhain Career",
  // The installed HR app (PWA) can be added from here too.
  manifest: "/pwa/manifest.webmanifest",
  appleWebApp: { capable: true, title: "Al-Farhain Career", statusBarStyle: "default" },
  icons: { apple: "/pwa/apple-touch-icon.png" },
};
export const viewport: Viewport = { themeColor: "#0a7c8a" };

export default function LoginPage(props: PageProps<"/login">) {
  return (
    <div className="flex min-h-full flex-1 flex-col bg-canvas text-ink">
      <SkipLink />
      <main id="content" tabIndex={-1} className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-4 py-12 outline-none sm:px-6">
        <div className="rounded-3xl border border-line bg-surface p-6 shadow-card sm:p-8">
          <span className="inline-flex items-center gap-2 rounded-full bg-accent-soft px-3 py-1 text-xs font-semibold text-accent-ink">
            <span aria-hidden className="size-2 rounded-full bg-accent-bright" />
            Staff sign in
          </span>
          <h1 className="mt-4 text-2xl font-semibold leading-tight tracking-tight sm:text-3xl">Al-Farhain Career</h1>
          <p className="mt-1.5 text-sm leading-relaxed text-ink-muted">Sign in to manage jobs, candidates, and interviews.</p>
          <div className="mt-6">
            <Suspense fallback={<LoginForm />}>
              <LoginWithNext searchParams={props.searchParams} />
            </Suspense>
          </div>
        </div>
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

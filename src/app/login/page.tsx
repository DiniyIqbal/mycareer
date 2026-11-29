import type { Metadata, Viewport } from "next";
import { Suspense } from "react";
import { LoginForm } from "./login-form";

export const metadata: Metadata = {
  title: "Sign in · MyCareer",
  // The installed HR app (PWA) can be added from here too.
  manifest: "/pwa/manifest.webmanifest",
  appleWebApp: { capable: true, title: "MyCareer", statusBarStyle: "default" },
  icons: { apple: "/pwa/apple-touch-icon.png" },
};
export const viewport: Viewport = { themeColor: "#18181b" };

export default function LoginPage(props: PageProps<"/login">) {
  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center px-4 py-16">
      <h1 className="mb-6 text-2xl font-semibold tracking-tight">MyCareer for HR</h1>
      <Suspense fallback={<LoginForm />}>
        <LoginWithNext searchParams={props.searchParams} />
      </Suspense>
    </main>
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

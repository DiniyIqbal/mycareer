import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { createClient } from "@/lib/supabase/server";
import { ResetForm } from "./reset-form";

export const metadata: Metadata = { title: "Choose a new password · Al-Farhain Career", robots: { index: false } };

export default function ResetPasswordPage(props: PageProps<"/reset-password">) {
  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center px-4 py-16">
      <h1 className="mb-6 text-2xl font-semibold tracking-tight">Choose a new password</h1>
      <Suspense fallback={<p className="text-zinc-500 dark:text-zinc-400">Loading…</p>}>
        <Reset searchParams={props.searchParams} />
      </Suspense>
    </main>
  );
}

async function Reset({ searchParams }: Pick<PageProps<"/reset-password">, "searchParams">) {
  const { token_hash } = await searchParams;
  const token = typeof token_hash === "string" && /^[A-Za-z0-9_-]{10,200}$/.test(token_hash) ? token_hash : null;
  if (!token) {
    // Signed in already (e.g. changing password)? Otherwise the link is broken.
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      return (
        <p>
          This link is not valid. <Link href="/forgot-password" className="underline">Request a new reset link</Link>.
        </p>
      );
    }
  }
  return <ResetForm tokenHash={token} />;
}

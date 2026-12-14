import type { Metadata } from "next";
import Link from "next/link";
import { ForgotForm } from "./forgot-form";

export const metadata: Metadata = { title: "Forgot password · Al-Farhain Career", robots: { index: false } };

export default function ForgotPasswordPage() {
  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center px-4 py-16">
      <h1 className="text-2xl font-semibold tracking-tight">Forgot your password?</h1>
      <p className="mb-6 mt-2 text-zinc-600 dark:text-zinc-400">Enter the email you sign in with and we will email you a link to choose a new password.</p>
      <ForgotForm />
      <p className="mt-6 text-sm"><Link href="/login" className="underline">Back to sign in</Link></p>
    </main>
  );
}

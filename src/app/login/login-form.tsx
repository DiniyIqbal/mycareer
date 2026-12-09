"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { signIn, signUp, type AuthState } from "./actions";

const input = "min-h-11 w-full rounded-xl border border-line bg-surface px-3.5 text-sm text-ink transition-colors placeholder:text-ink-muted";

export function LoginForm({ next, initialMode = "signin", email }: {
  next?: string;
  initialMode?: "signin" | "signup";
  email?: string;
}) {
  const [mode, setMode] = useState<"signin" | "signup">(initialMode);
  const [state, action, pending] = useActionState<AuthState, FormData>(
    mode === "signin" ? signIn : signUp,
    {},
  );

  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="next" value={next ?? ""} />
      {mode === "signup" && (
        <div className="space-y-1.5">
          <label htmlFor="full_name" className="block text-sm font-medium">Full name</label>
          <input id="full_name" name="full_name" autoComplete="name" required className={input} />
        </div>
      )}
      <div className="space-y-1.5">
        <label htmlFor="email" className="block text-sm font-medium">Work email</label>
        <input id="email" name="email" type="email" autoComplete="email" required defaultValue={email} className={input} />
      </div>
      <div className="space-y-1.5">
        <label htmlFor="password" className="block text-sm font-medium">Password</label>
        <input id="password" name="password" type="password" minLength={10} required
          aria-describedby="password-hint"
          autoComplete={mode === "signin" ? "current-password" : "new-password"} className={input} />
        <p id="password-hint" className="text-xs text-ink-muted">At least 10 characters.</p>
      </div>

      {mode === "signin" && (
        <div className="flex justify-end">
          <Link href="/forgot-password" className="inline-flex min-h-11 items-center rounded-full px-2 text-sm text-ink-muted underline underline-offset-2 hover:text-ink">Forgot password?</Link>
        </div>
      )}
      {state.error && <p role="alert" className="rounded-xl bg-red-100 px-3.5 py-2.5 text-sm text-red-800 dark:bg-red-950 dark:text-red-200">{state.error}</p>}
      {state.message && <p role="status" className="rounded-xl bg-emerald-100 px-3.5 py-2.5 text-sm text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200">{state.message}</p>}

      <button disabled={pending}
        className="min-h-11 w-full cursor-pointer rounded-full bg-accent px-5 text-sm font-medium text-ink-inverse transition-colors hover:bg-accent-strong disabled:cursor-not-allowed disabled:opacity-60">
        {mode === "signin" ? "Sign in" : "Create account"}
      </button>
      <button type="button" className="min-h-11 w-full cursor-pointer rounded-full px-3 text-sm text-ink-muted underline underline-offset-2 hover:text-ink"
        onClick={() => setMode(mode === "signin" ? "signup" : "signin")}>
        {mode === "signin" ? "New here? Create an account" : "Already have an account? Sign in"}
      </button>
    </form>
  );
}

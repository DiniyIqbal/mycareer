"use client";

import Link from "next/link";
import { unstable_rethrow } from "next/navigation";
import { startTransition, useActionState, useEffect, useRef, useState, type FormEvent } from "react";
import { signIn, signUp, type AuthField, type AuthState } from "./actions";

type Mode = "signin" | "signup";
/** `network`: the failure was the connection or the server, not what was typed. */
type FormState = AuthState & { network?: boolean };

/** Calls the server; a dropped connection or server failure becomes a message in the form. */
async function attempt(run: typeof signIn, prev: FormState, data: FormData): Promise<FormState> {
  try {
    return await run(prev, data);
  } catch (e) {
    unstable_rethrow(e); // a successful sign-in redirects by throwing; let Next handle it
    const offline = typeof navigator !== "undefined" && !navigator.onLine;
    return {
      network: true,
      error: offline || e instanceof TypeError
        ? "Couldn’t reach the server. Check your connection and try again."
        : "Something went wrong on our side. Try again in a moment.",
    };
  }
}

const COPY: Record<Mode, { heading: string; lead: string; submit: string; busy: string; switchTo: string }> = {
  signin: {
    heading: "Staff sign in",
    lead: "Manage jobs, candidates and interviews.",
    submit: "Sign in",
    busy: "Signing in…",
    switchTo: "New here? Create an account",
  },
  signup: {
    heading: "Create your account",
    lead: "Use your work email to get started.",
    submit: "Create account",
    busy: "Creating account…",
    switchTo: "Already have an account? Sign in",
  },
};

// 16px on phones so iOS does not zoom in when a field is tapped.
const input = "min-h-11 w-full rounded-xl border border-line bg-surface px-3.5 text-base text-ink transition-colors placeholder:text-ink-muted aria-[invalid=true]:border-red-700 sm:text-sm";

export function LoginForm({ next, initialMode = "signin", email }: {
  next?: string;
  initialMode?: Mode;
  email?: string;
}) {
  const [mode, setMode] = useState<Mode>(initialMode);
  const [state, action, pending] = useActionState<FormState, FormData>(
    (prev, data) => attempt(mode === "signin" ? signIn : signUp, prev, data),
    {},
  );
  // Switching mode hides the previous attempt's message (the state itself stays).
  const [dismissed, setDismissed] = useState<FormState | null>(null);
  const shown: FormState = state === dismissed ? {} : state;
  const [announce, setAnnounce] = useState("");
  const formRef = useRef<HTMLFormElement>(null);
  const t = COPY[mode];

  // Which inputs the message is about: one field, or email and password together.
  const invalid = (field: AuthField) =>
    !!shown.error && !shown.network && (shown.field === field || (shown.field === "credentials" && field !== "full_name"));

  // After a failed attempt, move to the first field it is about.
  useEffect(() => {
    if (!state.error || state.network) return;
    const order: AuthField[] = ["full_name", "email", "password"];
    const first = order.find((f) => state.field === f || (state.field === "credentials" && f === "email"));
    if (first) formRef.current?.querySelector<HTMLInputElement>(`#${first}`)?.focus();
  }, [state]);

  function switchMode() {
    const to: Mode = mode === "signin" ? "signup" : "signin";
    setDismissed(state);
    setMode(to);
    setAnnounce(COPY[to].heading);
    // The first field of the new form; it exists after this render.
    requestAnimationFrame(() => formRef.current?.querySelector<HTMLInputElement>(to === "signup" ? "#full_name" : "#email")?.focus());
  }

  // Submit here instead of through the form's action prop, so a failed attempt
  // keeps what was typed (a form action clears the fields when it finishes).
  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const data = new FormData(event.currentTarget);
    startTransition(() => action(data));
  }

  const describe = (field: AuthField, hint?: string) =>
    [hint, invalid(field) ? "form-error" : null].filter(Boolean).join(" ") || undefined;

  return (
    <>
      <h1 className="text-2xl font-semibold leading-tight tracking-tight text-balance sm:text-3xl">{t.heading}</h1>
      <p className="mt-1.5 text-sm leading-relaxed text-ink-muted">{t.lead}</p>

      {/* method="post": if it is ever submitted before the script loads, the
          password must never end up in the address bar (the browser default, GET). */}
      <form ref={formRef} method="post" onSubmit={onSubmit} className="mt-6 space-y-4">
        <input type="hidden" name="next" value={next ?? ""} />
        {mode === "signup" && (
          <div className="space-y-1.5">
            <label htmlFor="full_name" className="block text-sm font-medium">Full name</label>
            <input id="full_name" name="full_name" autoComplete="name" required className={input}
              aria-invalid={invalid("full_name")} aria-describedby={describe("full_name")} />
          </div>
        )}
        <div className="space-y-1.5">
          <label htmlFor="email" className="block text-sm font-medium">Work email</label>
          <input id="email" name="email" type="email" autoComplete="email" spellCheck={false} required
            defaultValue={email} className={input}
            aria-invalid={invalid("email")} aria-describedby={describe("email")} />
        </div>
        <div className="space-y-1.5">
          <label htmlFor="password" className="block text-sm font-medium">Password</label>
          <input id="password" name="password" type="password" minLength={10} required className={input}
            autoComplete={mode === "signin" ? "current-password" : "new-password"}
            aria-invalid={invalid("password")}
            aria-describedby={describe("password", mode === "signup" ? "password-hint" : undefined)} />
          {mode === "signup" && <p id="password-hint" className="text-xs text-ink-muted">At least 10 characters.</p>}
        </div>

        {mode === "signin" && (
          <div className="flex justify-end">
            <Link href="/forgot-password" className="inline-flex min-h-11 items-center rounded-full px-2 text-sm text-ink-muted underline underline-offset-2 hover:text-ink">Forgot password?</Link>
          </div>
        )}
        {shown.error && <p id="form-error" role="alert" className="rounded-xl bg-red-100 px-3.5 py-2.5 text-sm text-red-800">{shown.error}</p>}
        {shown.message && <p role="status" className="rounded-xl bg-emerald-100 px-3.5 py-2.5 text-sm text-emerald-900">{shown.message}</p>}

        {/* While waiting the button keeps its colour and says what is happening;
            the live region tells screen readers too. */}
        <button disabled={pending} aria-disabled={pending}
          className="inline-flex min-h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-accent px-5 text-sm font-medium text-ink-inverse transition-colors hover:bg-accent-strong disabled:cursor-wait disabled:bg-accent-strong">
          {pending && (
            <svg aria-hidden viewBox="0 0 20 20" className="size-4 shrink-0 motion-safe:animate-spin" fill="none">
              <circle cx="10" cy="10" r="7.5" stroke="currentColor" strokeOpacity="0.35" strokeWidth="2.5" />
              <path d="M17.5 10A7.5 7.5 0 0 0 10 2.5" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
            </svg>
          )}
          {pending ? t.busy : t.submit}
        </button>
        <p aria-live="polite" className="sr-only">{pending ? t.busy : announce}</p>
        <button type="button" onClick={switchMode}
          className="min-h-11 w-full cursor-pointer rounded-full px-3 text-sm text-ink-muted underline underline-offset-2 hover:text-ink">
          {t.switchTo}
        </button>
      </form>
    </>
  );
}

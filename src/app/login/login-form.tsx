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
    heading: "Sign in to MyCareer",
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
const input = "min-h-12 w-full rounded-xl border border-line bg-surface px-4 text-base text-ink transition-colors placeholder:text-ink-muted outline-offset-2 focus-visible:outline-2 focus-visible:outline-accent aria-[invalid=true]:border-red-700 sm:text-sm";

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
  const [showPassword, setShowPassword] = useState(false);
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
      <h1 className="text-[28px] font-medium leading-tight tracking-tight text-balance">{t.heading}</h1>
      <p className="mt-2 text-ink-muted">{t.lead}</p>

      {/* method="post": if it is ever submitted before the script loads, the
          password must never end up in the address bar (the browser default, GET). */}
      <form ref={formRef} method="post" onSubmit={onSubmit} className="mt-8 space-y-5">
        <input type="hidden" name="next" value={next ?? ""} />
        {shown.error && (
          <p id="form-error" role="alert" className="flex gap-2.5 rounded-2xl bg-red-100 px-4 py-3 text-sm text-red-800">
            <svg aria-hidden viewBox="0 0 20 20" className="mt-px size-5 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><circle cx="10" cy="10" r="7.5" /><path d="M10 6.5v4m0 3h.01" /></svg>
            {shown.error}
          </p>
        )}
        {shown.message && <p role="status" className="rounded-2xl bg-emerald-100 px-4 py-3 text-sm text-emerald-900">{shown.message}</p>}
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
          <div className="flex items-end justify-between gap-3">
            <label htmlFor="password" className="block text-sm font-medium">Password</label>
            {mode === "signin" && (
              <Link href="/forgot-password" className="-my-3 inline-flex min-h-11 items-center rounded-full text-sm font-medium text-accent underline underline-offset-2 outline-offset-2 hover:text-accent-strong focus-visible:outline-2 focus-visible:outline-accent">Forgot password?</Link>
            )}
          </div>
          <div className="relative">
            <input id="password" name="password" type={showPassword ? "text" : "password"} minLength={10} required className={`${input} pr-12`}
              autoComplete={mode === "signin" ? "current-password" : "new-password"}
              aria-invalid={invalid("password")}
              aria-describedby={describe("password", mode === "signup" ? "password-hint" : undefined)} />
            <button type="button" onClick={() => setShowPassword((v) => !v)} aria-pressed={showPassword}
              aria-label={showPassword ? "Hide password" : "Show password"}
              className="absolute inset-y-0 right-0 grid w-12 cursor-pointer place-items-center rounded-r-xl text-ink-muted outline-offset-[-2px] hover:text-ink focus-visible:outline-2 focus-visible:outline-accent">
              <svg aria-hidden viewBox="0 0 20 20" className="size-5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
                <path d="M1.75 10S4.75 4.5 10 4.5 18.25 10 18.25 10 15.25 15.5 10 15.5 1.75 10 1.75 10Z" /><circle cx="10" cy="10" r="2.5" />
                {showPassword && <path d="M3 17 17 3" />}
              </svg>
            </button>
          </div>
          {mode === "signup" && <p id="password-hint" className="text-xs text-ink-muted">At least 10 characters.</p>}
        </div>


        {/* While waiting the button keeps its colour and says what is happening;
            the live region tells screen readers too. */}
        <button disabled={pending} aria-disabled={pending}
          className="inline-flex min-h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-ink px-5 text-base font-medium text-ink-inverse transition-colors outline-offset-2 hover:bg-ink/85 focus-visible:outline-2 focus-visible:outline-accent disabled:cursor-wait disabled:bg-ink/85">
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
          className="min-h-11 w-full cursor-pointer rounded-full px-3 text-sm text-ink-muted underline underline-offset-2 outline-offset-2 hover:text-ink focus-visible:outline-2 focus-visible:outline-accent">
          {t.switchTo}
        </button>
      </form>
    </>
  );
}

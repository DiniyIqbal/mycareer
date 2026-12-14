"use client";

import { useActionState } from "react";
import { requestPasswordReset, type ForgotState } from "./actions";

const input = "w-full rounded-md border border-zinc-300 px-3 py-2 dark:border-zinc-700 dark:bg-zinc-900";

export function ForgotForm() {
  const [state, action, pending] = useActionState<ForgotState, FormData>(requestPasswordReset, { status: "idle" });
  if (state.status === "sent") {
    return (
      <p role="status" className="rounded-md border border-green-300 bg-green-50 p-4 text-sm dark:border-green-900 dark:bg-green-950">
        If <strong>{state.email}</strong> has an Al-Farhain Career account, we have sent it a reset link. It works once and expires in
        1 hour. Check your spam folder if it does not arrive.
      </p>
    );
  }
  return (
    <form action={action} className="space-y-4">
      <div className="space-y-1">
        <label htmlFor="email" className="text-sm font-medium">Work email</label>
        <input id="email" name="email" type="email" autoComplete="email" required className={input} />
      </div>
      {state.status === "error" && <p role="alert" className="text-sm text-red-700 dark:text-red-400">{state.message}</p>}
      <button disabled={pending}
        className="w-full rounded-md bg-zinc-900 px-4 py-2 font-medium text-white disabled:opacity-60 dark:bg-white dark:text-zinc-900">
        {pending ? "Sending…" : "Email me a reset link"}
      </button>
    </form>
  );
}

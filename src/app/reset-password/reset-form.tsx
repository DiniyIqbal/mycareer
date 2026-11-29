"use client";

import Link from "next/link";
import { useActionState } from "react";
import { resetPassword, type ResetState } from "./actions";

const input = "w-full rounded-md border border-zinc-300 px-3 py-2 dark:border-zinc-700 dark:bg-zinc-900";

export function ResetForm({ tokenHash }: { tokenHash: string | null }) {
  const [state, action, pending] = useActionState<ResetState, FormData>(resetPassword, {});
  return (
    <form action={action} className="space-y-4">
      {tokenHash && <input type="hidden" name="token_hash" value={tokenHash} />}
      <div className="space-y-1">
        <label htmlFor="password" className="text-sm font-medium">New password</label>
        <input id="password" name="password" type="password" minLength={10} required autoComplete="new-password" className={input} />
        <p className="text-xs text-zinc-500 dark:text-zinc-400">At least 10 characters.</p>
      </div>
      <div className="space-y-1">
        <label htmlFor="confirm" className="text-sm font-medium">New password again</label>
        <input id="confirm" name="confirm" type="password" minLength={10} required autoComplete="new-password" className={input} />
      </div>
      {state.error && (
        <p role="alert" className="text-sm text-red-700 dark:text-red-400">
          {state.error}{" "}
          {/expired|invalid/.test(state.error) && <Link href="/forgot-password" className="underline">Request a new link</Link>}
        </p>
      )}
      <button disabled={pending}
        className="w-full rounded-md bg-zinc-900 px-4 py-2 font-medium text-white disabled:opacity-60 dark:bg-white dark:text-zinc-900">
        {pending ? "Saving…" : "Save new password"}
      </button>
    </form>
  );
}

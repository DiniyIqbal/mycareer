"use client";

import { useActionState } from "react";
import { dict, type Lang } from "@/lib/i18n/careers";
import { confirmRequest, type VerifyState } from "./actions";

export function ConfirmForm({ token, kindLabel, email, lang }: { token: string; kindLabel: string; email: string; lang: Lang }) {
  const t = dict(lang).verify;
  const [state, action, pending] = useActionState<VerifyState, FormData>(confirmRequest, { status: "idle" });

  if (state.status === "confirmed") {
    const due = state.dueLabel;
    return (
      <div role="status" className="rounded-lg border border-green-300 bg-green-50 p-5 dark:border-green-900 dark:bg-green-950">
        <h2 className="font-semibold">{t.confirmed}</h2>
        <p className="mt-1">
          {state.noData ? t.noData : t.willReply(email, due)}
        </p>
      </div>
    );
  }

  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="token" value={token} />
      <input type="hidden" name="lang" value={lang} />
      <p>{t.request} <strong>{kindLabel}</strong> {t.for} <strong>{email}</strong></p>
      <button disabled={pending}
        className="rounded-md bg-zinc-900 px-5 py-3 font-medium text-white disabled:opacity-60 dark:bg-white dark:text-zinc-900">
        {pending ? t.confirming : t.confirm}
      </button>
      {state.status === "error" && <p role="alert" className="text-red-700 dark:text-red-400">{state.message}</p>}
    </form>
  );
}

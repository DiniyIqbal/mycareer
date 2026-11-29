"use client";

import { useActionState, useRef, useState, useTransition } from "react";
import { RESUME_ACCEPT, resumeProblem } from "@/lib/applications/validate";
import { dict, type Lang } from "@/lib/i18n/careers";
import { redeemLogin, replaceResume, requestPortalLink, setTalentPool, withdrawApplication, type PortalState } from "./actions";

const field = "block w-full rounded-md border border-zinc-300 bg-white px-3 py-2.5 text-base dark:border-zinc-700 dark:bg-brand hover:bg-brand-strong";
const primary = "rounded-md bg-brand hover:bg-brand-strong px-5 py-3 font-medium text-white disabled:opacity-60";

function Message({ state }: { state: PortalState }) {
  if (state.status === "error") return <p role="alert" className="text-sm text-red-700 dark:text-red-400">{state.message}</p>;
  if (state.status === "done") return <p role="status" className="text-sm text-green-700 dark:text-green-500">{state.message}</p>;
  return null;
}

export function SignInForm({ lang, orgSlug }: { lang: Lang; orgSlug: string }) {
  const t = dict(lang).portal;
  const [state, action, pending] = useActionState<PortalState, FormData>(requestPortalLink, { status: "idle" });
  if (state.status === "sent") {
    return (
      <div role="status" className="rounded-lg border border-green-300 bg-green-50 p-5 dark:border-green-900 dark:bg-green-950">
        <h2 className="font-semibold">{t.sentHeading}</h2>
        <p className="mt-1">{t.sentBody(state.email)}</p>
      </div>
    );
  }
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="lang" value={lang} />
      <input type="hidden" name="org_slug" value={orgSlug} />
      <div aria-hidden="true" className="absolute -left-[9999px] h-px w-px overflow-hidden">
        <label>Website<input type="text" name="website" tabIndex={-1} autoComplete="off" /></label>
      </div>
      <label className="block">
        <span className="mb-1 block font-medium">{t.email}</span>
        <input name="email" type="email" required autoComplete="email" inputMode="email" className={field} />
      </label>
      <button disabled={pending} className={`${primary} w-full sm:w-auto`}>{pending ? t.sending : t.send}</button>
      <Message state={state} />
    </form>
  );
}

export function LoginButton({ lang, orgSlug, token }: { lang: Lang; orgSlug: string; token: string }) {
  const t = dict(lang).portal;
  const [state, action, pending] = useActionState<PortalState, FormData>(redeemLogin, { status: "idle" });
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="lang" value={lang} />
      <input type="hidden" name="org_slug" value={orgSlug} />
      <input type="hidden" name="token" value={token} />
      <button disabled={pending} className={primary}>{pending ? t.signingIn : t.loginButton}</button>
      <Message state={state} />
    </form>
  );
}

export function ApplicationActions({ lang, orgSlug, applicationId, jobTitle }: {
  lang: Lang; orgSlug: string; applicationId: string; jobTitle: string;
}) {
  const t = dict(lang);
  const [replaceState, replaceAction, uploading] = useActionState<PortalState, FormData>(replaceResume, { status: "idle" });
  const [withdrawState, setWithdrawState] = useState<PortalState>({ status: "idle" });
  const [withdrawing, start] = useTransition();
  const [fileError, setFileError] = useState<string | null>(null);
  const formRef = useRef<HTMLFormElement>(null);

  return (
    <div className="mt-4 space-y-4 border-t border-zinc-200 pt-4 dark:border-zinc-800">
      <form ref={formRef} action={replaceAction} className="space-y-2">
        <input type="hidden" name="lang" value={lang} />
        <input type="hidden" name="org_slug" value={orgSlug} />
        <input type="hidden" name="application_id" value={applicationId} />
        <label className="block text-sm">
          <span className="mb-1 block font-medium">{t.portal.replace}</span>
          <span className="mb-2 block text-zinc-600 dark:text-zinc-400">{t.portal.replaceHint}</span>
          <input name="resume" type="file" required accept={RESUME_ACCEPT}
            onChange={(e) => {
              const f = e.currentTarget.files?.[0] ?? null;
              const problem = f ? resumeProblem(f, t.errors) : null;
              setFileError(problem);
              if (f && !problem) formRef.current?.requestSubmit();
            }}
            className="block w-full text-sm file:mr-3 file:rounded-md file:border-0 file:bg-zinc-200 file:px-3 file:py-2 dark:file:bg-zinc-800" />
        </label>
        {uploading && <p className="text-sm text-zinc-500 dark:text-zinc-400">{t.portal.uploading}</p>}
        {fileError ? <p role="alert" className="text-sm text-red-700 dark:text-red-400">{fileError}</p> : <Message state={replaceState} />}
      </form>

      <div className="space-y-2">
        <button type="button" disabled={withdrawing}
          onClick={() => {
            if (!confirm(t.portal.withdrawConfirm(jobTitle))) return;
            start(async () => setWithdrawState(await withdrawApplication({ lang, orgSlug, applicationId })));
          }}
          className="rounded-md border border-red-300 px-4 py-2 text-sm font-medium text-red-800 disabled:opacity-60 dark:border-red-900 dark:text-red-300">
          {withdrawing ? t.portal.withdrawing : t.portal.withdraw}
        </button>
        <Message state={withdrawState} />
      </div>
    </div>
  );
}

export function TalentPool({ lang, orgSlug, inPool, sinceLabel, noticeBody }: {
  lang: Lang; orgSlug: string; inPool: boolean; sinceLabel: string | null; noticeBody: string | null;
}) {
  const t = dict(lang).portal;
  const [state, setState] = useState<PortalState>({ status: "idle" });
  const [pending, start] = useTransition();
  const run = (join: boolean) => start(async () => setState(await setTalentPool({ lang, orgSlug, join })));
  return (
    <section aria-labelledby="pool" className="mt-8 rounded-lg border border-zinc-200 p-5 dark:border-zinc-800">
      <h2 id="pool" className="text-lg font-semibold">{t.poolHeading}</h2>
      <p className="mt-1 text-sm text-zinc-700 dark:text-zinc-300">{inPool && sinceLabel ? t.poolIn(sinceLabel) : t.poolOut}</p>
      {!inPool && noticeBody && <p className="mt-2 whitespace-pre-line text-sm leading-6 text-zinc-600 dark:text-zinc-400">{noticeBody}</p>}
      <div className="mt-3 flex flex-wrap items-center gap-3">
        {inPool ? (
          <button type="button" disabled={pending} onClick={() => confirm(t.poolLeaveConfirm) && run(false)}
            className="rounded-md border border-zinc-300 px-4 py-2 text-sm font-medium disabled:opacity-60 dark:border-zinc-700">
            {pending ? t.poolSaving : t.poolLeave}
          </button>
        ) : (
          <button type="button" disabled={pending || !noticeBody} onClick={() => run(true)}
            className="rounded-md bg-brand hover:bg-brand-strong px-4 py-2 text-sm font-medium text-white disabled:opacity-60">
            {pending ? t.poolSaving : t.poolJoin}
          </button>
        )}
        <Message state={state} />
      </div>
    </section>
  );
}

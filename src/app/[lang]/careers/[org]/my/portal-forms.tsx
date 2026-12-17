"use client";

import { useActionState, useRef, useState, useTransition } from "react";
import { RESUME_ACCEPT, resumeProblem } from "@/lib/applications/validate";
import { dict, type Lang } from "@/lib/i18n/careers";
import { redeemLogin, replaceResume, requestPortalLink, setTalentPool, withdrawApplication, type PortalState } from "./actions";

const field = "block min-h-12 w-full rounded-xl border border-line bg-surface px-4 py-3 text-base text-ink outline-offset-2 focus-visible:outline-2 focus-visible:outline-brand";
const primary = "inline-flex min-h-12 cursor-pointer items-center justify-center rounded-full bg-brand px-6 font-medium text-white transition-colors hover:bg-brand-strong disabled:cursor-wait disabled:opacity-60 outline-offset-2 focus-visible:outline-2 focus-visible:outline-brand";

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
      <div role="status" className="rounded-2xl bg-emerald-100 p-5 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-100">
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
    <div className="mt-4 space-y-4 border-t border-line pt-4">
      <form ref={formRef} action={replaceAction} className="space-y-2">
        <input type="hidden" name="lang" value={lang} />
        <input type="hidden" name="org_slug" value={orgSlug} />
        <input type="hidden" name="application_id" value={applicationId} />
        <label className="block text-sm">
          <span className="mb-1 block font-medium">{t.portal.replace}</span>
          <span className="mb-2 block text-ink-muted">{t.portal.replaceHint}</span>
          <input name="resume" type="file" required accept={RESUME_ACCEPT}
            onChange={(e) => {
              const f = e.currentTarget.files?.[0] ?? null;
              const problem = f ? resumeProblem(f, t.errors) : null;
              setFileError(problem);
              if (f && !problem) formRef.current?.requestSubmit();
            }}
            className="block w-full text-sm file:mr-3 file:min-h-11 file:cursor-pointer file:rounded-full file:border file:border-line file:bg-surface file:px-4 file:font-medium file:text-ink" />
        </label>
        {uploading && <p className="text-sm text-ink-muted">{t.portal.uploading}</p>}
        {fileError ? <p role="alert" className="text-sm text-red-700 dark:text-red-400">{fileError}</p> : <Message state={replaceState} />}
      </form>

      <div className="space-y-2">
        <button type="button" disabled={withdrawing}
          onClick={() => {
            if (!confirm(t.portal.withdrawConfirm(jobTitle))) return;
            start(async () => setWithdrawState(await withdrawApplication({ lang, orgSlug, applicationId })));
          }}
          className="inline-flex min-h-11 cursor-pointer items-center rounded-full border border-red-300 px-5 text-sm font-medium text-red-800 transition-colors hover:bg-red-50 disabled:opacity-60 dark:border-red-900 dark:text-red-300 outline-offset-2 focus-visible:outline-2 focus-visible:outline-brand">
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
    <section aria-labelledby="pool" className="mt-8 rounded-3xl border border-line bg-surface p-5 shadow-card sm:p-6">
      <h2 id="pool" className="text-lg font-semibold">{t.poolHeading}</h2>
      <p className="mt-1 text-sm text-ink">{inPool && sinceLabel ? t.poolIn(sinceLabel) : t.poolOut}</p>
      {!inPool && noticeBody && <p className="mt-2 whitespace-pre-line text-sm leading-6 text-ink-muted">{noticeBody}</p>}
      <div className="mt-3 flex flex-wrap items-center gap-3">
        {inPool ? (
          <button type="button" disabled={pending} onClick={() => confirm(t.poolLeaveConfirm) && run(false)}
            className="inline-flex min-h-11 cursor-pointer items-center rounded-full border border-line bg-surface px-5 text-sm font-medium transition-colors hover:bg-surface-muted disabled:opacity-60 outline-offset-2 focus-visible:outline-2 focus-visible:outline-brand">
            {pending ? t.poolSaving : t.poolLeave}
          </button>
        ) : (
          <button type="button" disabled={pending || !noticeBody} onClick={() => run(true)}
            className="inline-flex min-h-11 cursor-pointer items-center rounded-full bg-brand px-5 text-sm font-medium text-white transition-colors hover:bg-brand-strong disabled:opacity-60 outline-offset-2 focus-visible:outline-2 focus-visible:outline-brand">
            {pending ? t.poolSaving : t.poolJoin}
          </button>
        )}
        <Message state={state} />
      </div>
    </section>
  );
}

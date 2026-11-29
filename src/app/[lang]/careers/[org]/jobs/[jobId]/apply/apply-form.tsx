"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useActionState, useEffect, useRef, useState, startTransition, type FormEvent } from "react";
import { answerField, RESUME_ACCEPT, resumeProblem } from "@/lib/applications/validate";
import { careersHref, dict, type CareersDict, type Lang } from "@/lib/i18n/careers";
import type { ScreeningQuestion } from "@/lib/jobs/schema";
import type { ConsentNotice } from "@/lib/jobs/types";
import { applyForJob, type ApplyState } from "./actions";

type Props = {
  lang: Lang;
  orgSlug: string;
  orgName: string;
  jobId: string;
  jobTitle: string;
  questions: ScreeningQuestion[];
  notice: ConsentNotice;
  poolNotice: ConsentNotice | null;
};

const input =
  "block w-full rounded-md border border-zinc-300 bg-white px-3 py-2.5 text-base aria-[invalid=true]:border-red-600 dark:border-zinc-700 dark:bg-zinc-900";

export function ApplyForm({ lang, orgSlug, orgName, jobId, jobTitle, questions, notice, poolNotice }: Props) {
  const t = dict(lang);
  const [state, formAction, pending] = useActionState<ApplyState, FormData>(applyForJob, { status: "idle" });
  const [fileError, setFileError] = useState<string | null>(null);
  const [fileLabel, setFileLabel] = useState<string | null>(null);
  const searchParams = useSearchParams();
  const summaryRef = useRef<HTMLDivElement>(null);
  const doneRef = useRef<HTMLHeadingElement>(null);

  const errors = state.status === "error" ? state.fieldErrors : {};
  const errorFor = (field: string) => (field === "resume" ? fileError ?? errors.resume : errors[field]);

  useEffect(() => {
    if (state.status === "error") summaryRef.current?.focus();
    if (state.status === "success") doneRef.current?.focus();
  }, [state]);

  // Submitting through onSubmit (not the form's action prop) keeps what the
  // applicant typed, including the chosen file, when the server finds a problem.
  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const file = data.get("resume");
    const problem = resumeProblem(file instanceof File ? file : null, t.errors);
    if (problem) {
      setFileError(problem);
      return;
    }
    data.set("timezone", Intl.DateTimeFormat().resolvedOptions().timeZone ?? "");
    data.set("source", searchParams.get("src") ?? "");
    startTransition(() => formAction(data));
  }

  if (state.status === "success") {
    return (
      <section aria-live="polite" className="rounded-lg border border-green-300 bg-green-50 p-6 dark:border-green-900 dark:bg-green-950">
        <h2 ref={doneRef} tabIndex={-1} className="text-xl font-semibold outline-none">{t.apply.sentHeading}</h2>
        <p className="mt-2">{t.apply.sentBody(jobTitle, orgName, state.email)}</p>
        <p className="mt-4 flex flex-wrap gap-4">
          <Link href={careersHref(lang, orgSlug, "/my")} className="font-medium underline">{t.apply.track}</Link>
          <Link href={careersHref(lang, orgSlug)} className="underline">{t.apply.otherJobs(orgName)}</Link>
        </p>
      </section>
    );
  }

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-6">
      <input type="hidden" name="job_id" value={jobId} />
      <input type="hidden" name="lang" value={lang} />
      <input type="hidden" name="org_slug" value={orgSlug} />
      <input type="hidden" name="notice_id" value={notice.id} />
      {/* Honeypot for bots; hidden from people and screen readers. */}
      <div aria-hidden="true" className="absolute -left-[9999px] h-px w-px overflow-hidden">
        <label>Website<input type="text" name="website" tabIndex={-1} autoComplete="off" /></label>
      </div>

      {state.status === "error" && (
        <div ref={summaryRef} tabIndex={-1} role="alert"
          className="rounded-md border border-red-300 bg-red-50 p-4 text-red-800 outline-none dark:border-red-900 dark:bg-red-950 dark:text-red-200">
          {state.message}
        </div>
      )}

      <Field id="full_name" label={t.apply.fullName} error={errorFor("full_name")}>
        <input id="full_name" name="full_name" required autoComplete="name" maxLength={200} className={input}
          aria-invalid={!!errorFor("full_name")} aria-describedby={errorFor("full_name") ? "full_name-error" : undefined} />
      </Field>

      <Field id="email" label={t.apply.email} hint={t.apply.emailHint} error={errorFor("email")}>
        <input id="email" name="email" type="email" required autoComplete="email" inputMode="email" maxLength={254}
          className={input} aria-invalid={!!errorFor("email")}
          aria-describedby={`email-hint${errorFor("email") ? " email-error" : ""}`} />
      </Field>

      <Field id="phone" label={t.apply.phone} error={errorFor("phone")}>
        <input id="phone" name="phone" type="tel" autoComplete="tel" inputMode="tel" maxLength={30}
          placeholder={t.apply.phonePlaceholder} className={input} aria-invalid={!!errorFor("phone")}
          aria-describedby={errorFor("phone") ? "phone-error" : undefined} />
      </Field>

      <Field id="resume" label={t.apply.resume} hint={t.apply.resumeHint} error={errorFor("resume")}>
        <input id="resume" name="resume" type="file" required accept={RESUME_ACCEPT}
          className="block w-full text-base file:mr-3 file:rounded-md file:border-0 file:bg-zinc-900 file:px-4 file:py-2.5 file:text-white dark:file:bg-white dark:file:text-zinc-900"
          aria-invalid={!!errorFor("resume")}
          aria-describedby={`resume-hint${errorFor("resume") ? " resume-error" : ""}`}
          onChange={(e) => {
            const f = e.currentTarget.files?.[0] ?? null;
            setFileError(f ? resumeProblem(f, t.errors) : null);
            setFileLabel(f ? `${f.name} (${(f.size / 1024 / 1024).toFixed(1)} MB)` : null);
          }} />
        {fileLabel && !errorFor("resume") && <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">{fileLabel}</p>}
      </Field>

      {questions.length > 0 && (
        <fieldset className="space-y-6 border-t border-zinc-200 pt-6 dark:border-zinc-800">
          <legend className="sr-only">{t.apply.questionsFrom(orgName)}</legend>
          {questions.map((q) => <Question key={q.id} q={q} error={errors[answerField(q.id)]} t={t} />)}
        </fieldset>
      )}

      <div className="border-t border-zinc-200 pt-6 dark:border-zinc-800">
        <h2 id="notice-heading" className="font-medium">{t.apply.notice}</h2>
        <div tabIndex={0} aria-labelledby="notice-heading"
          className="mt-2 max-h-48 overflow-y-auto whitespace-pre-line rounded-md border border-zinc-200 bg-zinc-50 p-3 text-sm leading-6 dark:border-zinc-800 dark:bg-zinc-900">
          {notice.body}
        </div>
        <label className="mt-3 flex items-start gap-3">
          <input type="checkbox" name="consent" required className="mt-1 size-5 shrink-0"
            aria-invalid={!!errors.consent} aria-describedby={errors.consent ? "consent-error" : undefined} />
          <span>{t.apply.consent(orgName)}</span>
        </label>
        {errors.consent && <p id="consent-error" className="mt-1 text-sm text-red-700 dark:text-red-400">{errors.consent}</p>}
        <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400">
          {t.apply.rightsBefore}
          <Link href={careersHref(lang, orgSlug, "/privacy")} className="underline">{t.apply.rightsLink}</Link>
          {t.apply.rightsAfter}
        </p>
        {poolNotice && (
          // Optional and separate from the application consent (PDPA: consent must be freely given).
          <div className="mt-4 rounded-md border border-zinc-200 p-3 dark:border-zinc-800">
            <label className="flex items-start gap-3">
              <input type="checkbox" name="talent_pool" value={poolNotice.id} className="mt-1 size-5 shrink-0" />
              <span>{t.apply.poolLabel}</span>
            </label>
            <details className="mt-2 text-sm">
              <summary className="cursor-pointer text-zinc-600 underline dark:text-zinc-400">{t.apply.poolNotice}</summary>
              <p className="mt-2 whitespace-pre-line leading-6">{poolNotice.body}</p>
            </details>
          </div>
        )}
      </div>

      <button type="submit" disabled={pending}
        className="w-full rounded-md bg-zinc-900 px-5 py-3 text-base font-medium text-white disabled:opacity-60 sm:w-auto dark:bg-white dark:text-zinc-900">
        {pending ? t.apply.sending : t.apply.submit}
      </button>
    </form>
  );
}

function Field({ id, label, hint, error, children }: {
  id: string; label: string; hint?: string; error?: string; children: React.ReactNode;
}) {
  return (
    <div>
      <label htmlFor={id} className="mb-1 block font-medium">{label}</label>
      {hint && <p id={`${id}-hint`} className="mb-2 text-sm text-zinc-600 dark:text-zinc-400">{hint}</p>}
      {children}
      {error && <p id={`${id}-error`} className="mt-1 text-sm text-red-700 dark:text-red-400">{error}</p>}
    </div>
  );
}

function Question({ q, error, t }: { q: ScreeningQuestion; error?: string; t: CareersDict }) {
  const name = answerField(q.id);
  const label = `${q.label}${q.required ? "" : t.apply.optional}`;
  const described = error ? `${name}-error` : undefined;
  const errorText = error && <p id={`${name}-error`} className="mt-1 text-sm text-red-700 dark:text-red-400">{error}</p>;

  if (q.type === "text") {
    return (
      <div>
        <label htmlFor={name} className="mb-1 block font-medium">{label}</label>
        <textarea id={name} name={name} rows={3} maxLength={2000} required={q.required} className={input}
          aria-invalid={!!error} aria-describedby={described} />
        {errorText}
      </div>
    );
  }

  const options = q.type === "yes_no" ? [{ value: "yes", label: t.apply.yes }, { value: "no", label: t.apply.no }]
    : (q.options ?? []).map((o) => ({ value: o, label: o }));
  return (
    <fieldset aria-describedby={described} aria-invalid={!!error}>
      <legend className="mb-2 font-medium">{label}</legend>
      <div className={q.type === "yes_no" ? "flex gap-6" : "space-y-2"}>
        {options.map((o) => (
          <label key={o.value} className="flex items-center gap-3 py-1">
            <input type="radio" name={name} value={o.value} required={q.required} className="size-5" />
            {o.label}
          </label>
        ))}
      </div>
      {errorText}
    </fieldset>
  );
}

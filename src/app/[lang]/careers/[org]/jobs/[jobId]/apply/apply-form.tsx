"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useActionState, useEffect, useRef, useState, startTransition, type FormEvent } from "react";
import { answerField, applicantInput, RESUME_ACCEPT, resumeProblem, validateAnswers } from "@/lib/applications/validate";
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

const focusRing = "outline-offset-2 focus-visible:outline-2 focus-visible:outline-brand";
const input =
  `block min-h-12 w-full scroll-mt-24 rounded-xl border border-line bg-surface px-4 py-3 text-base text-ink placeholder:text-ink-muted ${focusRing} aria-[invalid=true]:border-red-600 dark:aria-[invalid=true]:border-red-400`;
const choice = `size-5 shrink-0 scroll-mt-24 accent-brand ${focusRing}`;
const link = `rounded-sm underline underline-offset-2 ${focusRing} hover:text-brand dark:hover:text-accent`;

/** The element a summary link should move to: the field itself, or a group's first option. */
function fieldTarget(field: string) {
  return document.getElementById(field) ?? document.getElementById(`${field}-0`);
}

/** Which step of the form holds a field: details, CV and questions, or privacy. */
function stepOf(field: string): number {
  if (field === "full_name" || field === "email" || field === "phone") return 0;
  if (field === "consent") return 2;
  return 1;
}

const STEPS = 3;

function focusField(field: string) {
  const el = fieldTarget(field);
  if (!el) return;
  el.scrollIntoView({ block: "center", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  el.focus({ preventScroll: true });
}

export function ApplyForm({ lang, orgSlug, orgName, jobId, jobTitle, questions, notice, poolNotice }: Props) {
  const t = dict(lang);
  const [state, formAction, pending] = useActionState<ApplyState, FormData>(applyForJob, { status: "idle" });
  const [fileError, setFileError] = useState<string | null>(null);
  const [file, setFile] = useState<{ name: string; size: string } | null>(null);
  const searchParams = useSearchParams();
  const summaryRef = useRef<HTMLDivElement>(null);
  const doneRef = useRef<HTMLHeadingElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const stepHeadingRef = useRef<HTMLHeadingElement>(null);
  const [step, setStep] = useState(0);
  // Problems found in the browser before moving on; replaced by the server's on submit.
  const [checked, setChecked] = useState<Record<string, string> | null>(null);
  // A field to focus once its step is showing, or "heading" for the step's heading.
  const focusNext = useRef<string | null>(null);
  // The result the step was last matched to, so a new server answer can show its step.
  const [seen, setSeen] = useState(state);

  const errors = checked ?? (state.status === "error" ? state.fieldErrors : {});
  const errorFor = (field: string) => (field === "resume" ? fileError ?? errors.resume : errors[field]);

  const stepNames = [t.apply.stepNames[0], questions.length > 0 ? t.apply.stepNames[1] : t.apply.resume, t.apply.stepNames[2]];
  const stepLeads = [t.apply.stepLeads[0], questions.length > 0 ? t.apply.stepLeads[1] : t.apply.stepLeadsNoQuestions, t.apply.stepLeads[2]];

  // Names for the error summary, in the order the fields appear.
  const fieldNames: [string, string][] = [
    ["full_name", t.apply.fullName],
    ["email", t.apply.email],
    ["phone", t.apply.phone],
    ["resume", t.apply.resume],
    ...questions.map((q): [string, string] => [answerField(q.id), q.label]),
    ["consent", t.apply.consentLabel],
  ];
  const problems = fieldNames.filter(([field]) => errors[field]);

  // When the server finds a problem, show the step holding the first one;
  // the summary sits above every step and takes focus below.
  if (state !== seen) {
    setSeen(state);
    if (state.status === "error") {
      const first = fieldNames.find(([field]) => state.fieldErrors[field]);
      if (first) setStep(stepOf(first[0]));
    }
  }

  useEffect(() => {
    if (state.status === "error") summaryRef.current?.focus();
    if (state.status === "success") doneRef.current?.focus();
  }, [state]);

  useEffect(() => {
    const target = focusNext.current;
    focusNext.current = null;
    if (target === "heading") {
      stepHeadingRef.current?.focus({ preventScroll: true });
      stepHeadingRef.current?.scrollIntoView({ block: "start", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    } else if (target) focusField(target);
  }, [step]);

  /** Moves to the field, showing its step first if it is on another one. */
  function goToField(field: string) {
    if (stepOf(field) === step) return focusField(field);
    focusNext.current = field;
    setStep(stepOf(field));
  }

  /** Checks the fields of one step in the browser, with the same rules the server uses. */
  function problemsIn(n: number, data: FormData): Record<string, string> {
    const found: Record<string, string> = {};
    if (n === 0) {
      const parsed = applicantInput(t.errors).pick({ full_name: true, email: true, phone: true }).safeParse({
        full_name: data.get("full_name") ?? "", email: data.get("email") ?? "", phone: data.get("phone") ?? "",
      });
      if (!parsed.success) for (const issue of parsed.error.issues) {
        const field = String(issue.path[0]);
        found[field] ??= issue.message;
      }
    } else if (n === 1) {
      const chosen = data.get("resume");
      const problem = resumeProblem(chosen instanceof File ? chosen : null, t.errors);
      if (problem) found.resume = problem;
      const get = (field: string) => { const v = data.get(field); return typeof v === "string" ? v : null; };
      Object.assign(found, validateAnswers(questions, get, t.errors).errors);
    } else if (data.get("consent") !== "on") {
      found.consent = t.errors.consent;
    }
    return found;
  }

  const size = new Intl.NumberFormat(lang === "ms" ? "ms-MY" : "en-MY", { maximumFractionDigits: 1 });

  // KB below 1 MB, so a small file never reads as "0 MB".
  function fileSize(bytes: number) {
    const mb = bytes / 1024 / 1024;
    return mb >= 1 ? `${size.format(mb)} MB` : `${size.format(Math.max(1, Math.round(bytes / 1024)))} KB`;
  }

  function pickFile(f: File | null) {
    setFileError(f ? resumeProblem(f, t.errors) : null);
    setFile(f ? { name: f.name, size: fileSize(f.size) } : null);
  }

  function removeFile() {
    if (fileRef.current) fileRef.current.value = "";
    pickFile(null);
    fileRef.current?.focus();
  }

  // Submitting through onSubmit (not the form's action prop) keeps what the
  // applicant typed, including the chosen file, when the server finds a problem.
  // Enter in a field, or the step's main button, also lands here: earlier steps
  // are checked and then move on; only the last step sends.
  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const data = new FormData(event.currentTarget);
    const found = problemsIn(step, data);
    const first = fieldNames.find(([field]) => found[field]);
    if (first) {
      setChecked(found);
      if (found.resume) setFileError(found.resume);
      focusField(first[0]);
      return;
    }
    if (step < STEPS - 1) {
      // This step is fine now, so earlier problems from the server no longer apply.
      setChecked({});
      focusNext.current = "heading";
      setStep(step + 1);
      return;
    }
    setChecked(null);
    data.set("timezone", Intl.DateTimeFormat().resolvedOptions().timeZone ?? "");
    data.set("source", searchParams.get("src") ?? "");
    startTransition(() => formAction(data));
  }

  if (state.status === "success") {
    return <ApplySent lang={lang} orgSlug={orgSlug} orgName={orgName} jobTitle={jobTitle} email={state.email} headingRef={doneRef} />;
  }

  // A problem found before moving on goes away once that field changes.
  function clearOnChange(event: FormEvent<HTMLFormElement>) {
    const name = (event.target as HTMLInputElement).name;
    if (checked?.[name]) setChecked({ ...checked, [name]: "" });
  }

  function back() {
    focusNext.current = "heading";
    setStep(step - 1);
  }

  const resumeError = errorFor("resume");
  const showSummary = state.status === "error" && !checked;

  return (
    <form onSubmit={onSubmit} onChange={clearOnChange} noValidate className="space-y-6">
      <input type="hidden" name="job_id" value={jobId} />
      <input type="hidden" name="lang" value={lang} />
      <input type="hidden" name="org_slug" value={orgSlug} />
      <input type="hidden" name="notice_id" value={notice.id} />
      {/* Honeypot for bots; hidden from people and screen readers. */}
      <div aria-hidden="true" className="absolute -left-[9999px] h-px w-px overflow-hidden">
        <label>Website<input type="text" name="website" tabIndex={-1} autoComplete="off" /></label>
      </div>

      {/* Progress: the words are the record; the bar only repeats them. */}
      <div>
        <p className="flex flex-wrap items-baseline gap-x-2 text-sm">
          <span className="font-mono text-xs font-semibold uppercase tracking-wider text-brand">{t.apply.stepOf(step + 1, STEPS)}</span>
          <span className="sr-only">: {stepNames[step]}</span>
        </p>
        <ol aria-label={t.apply.stepProgress} className="mt-2 grid grid-cols-3 gap-2">
          {stepNames.map((name, i) => (
            <li key={name} aria-current={i === step ? "step" : undefined} className="min-w-0">
              <span aria-hidden="true" className={`block h-1.5 rounded-full ${i <= step ? "bg-brand" : "bg-line"}`} />
              <span className={`mt-2 hidden text-sm sm:block ${i === step ? "font-medium text-ink" : "text-ink-muted"}`}>
                {name}
                <span className="sr-only"> ({i < step ? t.apply.stepDone : i === step ? "" : t.apply.stepUpcoming})</span>
              </span>
              <span className="sr-only sm:hidden">{name}</span>
            </li>
          ))}
        </ol>
      </div>

      {showSummary && (
        <div ref={summaryRef} tabIndex={-1} role="alert" aria-labelledby="error-summary"
          className="scroll-mt-24 rounded-2xl bg-red-100 p-4 text-red-800 outline-none dark:bg-red-950 dark:text-red-200">
          <p id="error-summary" className="font-medium">{state.message}</p>
          {problems.length > 0 && (
            <ul className="mt-2 list-disc space-y-1 pl-5">
              {problems.map(([field, name]) => (
                <li key={field}>
                  <a href={`#${field}`} className={link}
                    onClick={(e) => { e.preventDefault(); goToField(field); }}>
                    {name}: {errors[field]}
                  </a>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      <StepHeading n={0} step={step} name={stepNames[0]} lead={stepLeads[0]} headingRef={stepHeadingRef} />
      <div hidden={step !== 0} className="space-y-6">
      <Field id="full_name" label={t.apply.fullName} error={errorFor("full_name")}>
        <input id="full_name" name="full_name" required autoComplete="name" maxLength={200} className={input}
          aria-invalid={!!errorFor("full_name")} aria-describedby={errorFor("full_name") ? "full_name-error" : undefined} />
      </Field>

      <Field id="email" label={t.apply.email} hint={t.apply.emailHint} error={errorFor("email")}>
        <input id="email" name="email" type="email" required autoComplete="email" inputMode="email" maxLength={254}
          spellCheck={false} className={input} aria-invalid={!!errorFor("email")}
          aria-describedby={`email-hint${errorFor("email") ? " email-error" : ""}`} />
      </Field>

      <Field id="phone" label={t.apply.phone} error={errorFor("phone")}>
        <input id="phone" name="phone" type="tel" autoComplete="tel" inputMode="tel" maxLength={30}
          placeholder={t.apply.phonePlaceholder} className={input} aria-invalid={!!errorFor("phone")}
          aria-describedby={errorFor("phone") ? "phone-error" : undefined} />
      </Field>
      </div>

      <StepHeading n={1} step={step} name={stepNames[1]} lead={stepLeads[1]} headingRef={stepHeadingRef} />
      <div hidden={step !== 1} className="space-y-6">

      <Field id="resume" label={t.apply.resume} hint={t.apply.resumeHint} error={resumeError}>
        {/* The native control stays for keyboard and screen readers; its
            browser-language text is replaced by our own, in the page's language. */}
        <div className={`flex flex-wrap items-center gap-x-4 gap-y-2 rounded-2xl border p-3 sm:p-4 ${file ? "border-line bg-surface" : "border-dashed border-line bg-surface-muted/60"}`}>
          {file && (
            <span aria-hidden="true" className="grid size-11 shrink-0 place-items-center rounded-xl bg-brand-soft font-mono text-[11px] font-semibold uppercase text-brand-ink">
              {file.name.split(".").pop()?.slice(0, 4)}
            </span>
          )}
          <input ref={fileRef} id="resume" name="resume" type="file" required accept={RESUME_ACCEPT}
            className="peer sr-only scroll-mt-24"
            aria-invalid={!!resumeError}
            aria-describedby={`resume-hint resume-status${resumeError ? " resume-error" : ""}`}
            onChange={(e) => pickFile(e.currentTarget.files?.[0] ?? null)} />
          <label htmlFor="resume" aria-hidden="true"
            className="order-last inline-flex min-h-11 cursor-pointer items-center rounded-full border border-line bg-surface px-5 font-medium text-ink transition-colors hover:bg-surface-muted peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-brand peer-aria-[invalid=true]:border-red-600 dark:peer-aria-[invalid=true]:border-red-400 sm:order-none">
            {file ? t.apply.changeFile : t.apply.chooseFile}
          </label>
          <p id="resume-status" aria-live="polite" className="min-w-0 flex-1 text-sm text-ink-muted">
            {file ? <><span className="break-all font-medium text-ink">{file.name}</span> <span className="whitespace-nowrap">({file.size})</span></> : t.apply.noFile}
          </p>
          {file && (
            <button type="button" onClick={removeFile}
              className={`min-h-11 cursor-pointer rounded-full px-3 text-sm font-medium text-ink-muted underline underline-offset-2 hover:text-ink ${focusRing}`}>
              {t.apply.removeFile}
            </button>
          )}
        </div>
      </Field>

      {questions.length > 0 && (
        <fieldset className="space-y-6 border-t border-line pt-6">
          <legend className="sr-only">{t.apply.questionsFrom(orgName)}</legend>
          {questions.map((q) => <Question key={q.id} q={q} error={errors[answerField(q.id)]} t={t} />)}
        </fieldset>
      )}
      </div>

      <StepHeading n={2} step={step} name={stepNames[2]} lead={stepLeads[2]} headingRef={stepHeadingRef} />
      <div hidden={step !== 2}>
        <h3 id="notice-heading" className="font-medium">{t.apply.notice}</h3>
        <div tabIndex={0} role="region" aria-labelledby="notice-heading"
          className={`mt-2 max-h-48 overflow-y-auto whitespace-pre-line rounded-2xl border border-line bg-surface-muted p-4 text-sm leading-6 ${focusRing}`}>
          {notice.body}
        </div>
        <label className="mt-3 flex min-h-11 cursor-pointer items-start gap-3 rounded-2xl border border-line p-4 has-[:checked]:border-brand has-[:checked]:bg-brand-soft/60">
          <input id="consent" type="checkbox" name="consent" required className={`mt-0.5 ${choice}`}
            aria-invalid={!!errors.consent} aria-describedby={errors.consent ? "consent-error" : undefined} />
          <span>{t.apply.consent(orgName)}</span>
        </label>
        {errors.consent && <p id="consent-error" className="mt-1 text-sm text-red-700 dark:text-red-400">{errors.consent}</p>}
        <p className="mt-2 text-sm text-ink-muted">
          {t.apply.rightsBefore}
          <Link href={careersHref(lang, orgSlug, "/privacy")} className={link}>{t.apply.rightsLink}</Link>
          {t.apply.rightsAfter}
        </p>
        {poolNotice && (
          // Optional and separate from the application consent (PDPA: consent must be freely given).
          <div className="mt-4 rounded-2xl border border-line p-4">
            <label className="flex min-h-11 cursor-pointer items-start gap-3 py-1">
              <input type="checkbox" name="talent_pool" value={poolNotice.id} className={`mt-0.5 ${choice}`} />
              <span>{t.apply.poolLabel}</span>
            </label>
            <details className="mt-2 text-sm">
              <summary className={`inline-flex min-h-11 cursor-pointer items-center text-ink-muted underline underline-offset-2 ${focusRing} rounded-sm`}>{t.apply.poolNotice}</summary>
              <p className="mt-2 whitespace-pre-line leading-6">{poolNotice.body}</p>
            </details>
          </div>
        )}
      </div>

      {/* Phone: the main button first and full width, Back under it. */}
      <div className="flex flex-col gap-3 border-t border-line pt-6 sm:flex-row-reverse sm:items-center sm:justify-end">
        <button type="submit" disabled={pending} aria-disabled={pending}
          className={`min-h-12 w-full cursor-pointer rounded-full bg-brand px-8 py-3 text-base font-medium text-white transition-colors hover:bg-brand-strong disabled:cursor-wait disabled:opacity-50 sm:w-auto ${focusRing}`}>
          {step < STEPS - 1 ? t.apply.continue : pending ? t.apply.sending : t.apply.submit}
        </button>
        {step > 0 && (
          <button type="button" onClick={back} disabled={pending}
            className={`min-h-12 w-full cursor-pointer rounded-full border border-line bg-surface px-6 py-3 text-base font-medium text-ink transition-colors hover:bg-surface-muted disabled:opacity-50 sm:w-auto ${focusRing}`}>
            {t.apply.backStep}
          </button>
        )}
      </div>
    </form>
  );
}

/** Shown in place of the form once the application is in. */
export function ApplySent({ lang, orgSlug, orgName, jobTitle, email, headingRef }: {
  lang: Lang; orgSlug: string; orgName: string; jobTitle: string; email: string;
  headingRef?: React.Ref<HTMLHeadingElement>;
}) {
  const t = dict(lang);
  const steps = [
    { title: t.apply.stepReceived, body: t.apply.stepReceivedBody(orgName), done: true },
    { title: t.apply.stepReview, body: t.apply.stepReviewBody, done: false },
    { title: t.apply.stepReply, body: t.apply.stepReplyBody, done: false },
  ];
  return (
    // Sits inside the apply page's own card, so it needs no panel of its own.
    <section aria-live="polite" aria-labelledby="sent-heading" className="border-t border-line pt-8">
      <div className="flex items-start gap-4">
        <span aria-hidden="true" className="grid size-12 shrink-0 place-items-center rounded-full bg-accent-soft text-brand">
          <svg viewBox="0 0 24 24" className="size-6" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
            <path d="M5 12.5l4.5 4.5L19 7.5" pathLength={24} strokeDasharray={24}
              className="motion-safe:animate-[draw-check_450ms_ease-out_150ms_both]" />
          </svg>
        </span>
        <div className="min-w-0">
          <h2 id="sent-heading" ref={headingRef} tabIndex={-1} className="text-2xl font-medium tracking-tight outline-none sm:text-[28px]">
            {t.apply.sentHeading}
          </h2>
          <p className="mt-1 text-ink-muted">{t.apply.sentThanks(jobTitle, orgName)}</p>
        </div>
      </div>

      <p className="mt-6 max-w-prose">
        {t.apply.sentEmailBefore}
        <span className="font-semibold break-words">{email}</span>
        {t.apply.sentEmailAfter}
      </p>

      <div className="mt-8 border-t border-line pt-6">
        <h3 className="font-semibold">{t.apply.nextHeading}</h3>
        <ol className="mt-4">
          {steps.map((s, i) => (
            <li key={s.title} className="relative flex gap-4 pb-6 last:pb-0">
              {/* The line joining this step to the next. */}
              {i < steps.length - 1 && (
                <span aria-hidden="true" className={`absolute left-[11px] top-7 -bottom-1 w-0.5 rounded-full ${s.done ? "bg-brand" : "bg-line"}`} />
              )}
              <span aria-hidden="true"
                className={`relative mt-0.5 grid size-6 shrink-0 place-items-center rounded-full ${s.done ? "bg-brand text-white" : "border-2 border-line bg-surface"}`}>
                {s.done && (
                  <svg viewBox="0 0 24 24" className="size-3.5" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M5 12.5l4.5 4.5L19 7.5" />
                  </svg>
                )}
              </span>
              <div className="min-w-0">
                <p className="font-medium">
                  {s.title}
                  <span className="sr-only"> ({s.done ? t.apply.stepDone : t.apply.stepUpcoming})</span>
                </p>
                <p className="mt-0.5 text-sm text-ink-muted">{s.body}</p>
              </div>
            </li>
          ))}
        </ol>
      </div>

      {/* Phone: button, its hint, then the link. Wider: button and link side by side, hint below. */}
      <div className="mt-8 grid gap-x-6 gap-y-2 sm:grid-cols-[auto_1fr] sm:items-center">
        <Link href={careersHref(lang, orgSlug, "/my")} aria-describedby="track-hint"
          className={`inline-flex min-h-12 items-center justify-center rounded-full bg-brand px-8 py-3 text-base font-medium text-white transition-colors hover:bg-brand-strong ${focusRing}`}>
          {t.apply.track}
        </Link>
        <p id="track-hint" className="text-sm text-ink-muted sm:col-span-2 sm:row-start-2">{t.apply.trackHint}</p>
        <Link href={careersHref(lang, orgSlug)}
          className={`mt-2 inline-flex min-h-12 items-center justify-center justify-self-center font-medium text-brand sm:col-start-2 sm:row-start-1 sm:mt-0 sm:justify-self-start ${link}`}>
          {t.apply.otherJobs(orgName)}
        </Link>
      </div>
    </section>
  );
}

/** The heading of one step; only the current step's is shown, and it takes focus on each move. */
function StepHeading({ n, step, name, lead, headingRef }: {
  n: number; step: number; name: string; lead: string; headingRef: React.Ref<HTMLHeadingElement>;
}) {
  if (n !== step) return null;
  return (
    <div>
      <h2 ref={headingRef} tabIndex={-1} className="scroll-mt-24 text-xl font-medium tracking-tight outline-none">{name}</h2>
      <p className="mt-1 text-ink-muted">{lead}</p>
    </div>
  );
}

function Field({ id, label, hint, error, children }: {
  id: string; label: string; hint?: string; error?: string; children: React.ReactNode;
}) {
  return (
    <div>
      <label htmlFor={id} className="mb-1 block font-medium">{label}</label>
      {hint && <p id={`${id}-hint`} className="mb-2 text-sm text-ink-muted">{hint}</p>}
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
    <fieldset aria-describedby={described}>
      <legend className="mb-2 font-medium">{label}</legend>
      <div className={q.type === "yes_no" ? "grid grid-cols-2 gap-3 sm:max-w-sm" : "space-y-2"}>
        {options.map((o, i) => (
          <label key={o.value} className={`flex min-h-12 cursor-pointer items-center gap-3 rounded-full border border-line px-5 transition-colors hover:bg-surface-muted has-[:checked]:border-brand has-[:checked]:bg-brand-soft has-[:checked]:text-brand-ink has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-brand ${q.type === "yes_no" ? "justify-center font-medium" : ""}`}>
            <input id={`${name}-${i}`} type="radio" name={name} value={o.value} required={q.required}
              className={q.type === "yes_no" ? "sr-only scroll-mt-24" : `${choice} focus-visible:outline-none`} />
            {o.label}
          </label>
        ))}
      </div>
      {errorText}
    </fieldset>
  );
}

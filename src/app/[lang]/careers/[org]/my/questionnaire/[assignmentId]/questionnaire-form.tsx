"use client";

import Link from "next/link";
import { useEffect, useRef, useState, useTransition } from "react";
import { dict, type Lang } from "@/lib/i18n/careers";
import { SCALE, SCALE_LABELS, type Answers } from "@/lib/psychometrics/score";
import { answerQuestionnaire, type AnswerState } from "../actions";

const focusRing = "outline-offset-2 focus-visible:outline-2 focus-visible:outline-brand";

export function QuestionnaireForm({ lang, orgSlug, orgName, assignmentId, backHref, statements, initial }: {
  lang: Lang;
  orgSlug: string;
  orgName: string;
  assignmentId: string;
  backHref: string;
  statements: { id: string; text: string }[];
  initial: Answers;
}) {
  const t = dict(lang).psy;
  const labels = SCALE_LABELS[lang];
  const [answers, setAnswers] = useState<Answers>(initial);
  const [state, setState] = useState<AnswerState>({ status: "idle" });
  const [pending, startTransition] = useTransition();
  const [submitting, setSubmitting] = useState(false);
  const messageRef = useRef<HTMLDivElement>(null);
  const doneRef = useRef<HTMLHeadingElement>(null);

  const answered = statements.filter((s) => answers[s.id] !== undefined).length;
  const missing = new Set(state.status === "error" ? state.missing ?? [] : []);

  useEffect(() => {
    if (state.status === "submitted") doneRef.current?.focus();
    else if (state.status === "error" && state.missing?.length) document.getElementById(`s-${state.missing[0]}`)?.focus();
    else if (state.status === "error" || state.status === "saved") messageRef.current?.focus();
  }, [state]);

  function send(submit: boolean) {
    setSubmitting(submit);
    startTransition(async () => {
      try {
        setState(await answerQuestionnaire({ lang, orgSlug, assignmentId, answers, submit }));
      } catch {
        setState({ status: "error", message: t.errGeneric });
      }
    });
  }

  if (state.status === "submitted") {
    return (
      <section aria-labelledby="sent-heading" className="mt-8 rounded-3xl border border-line bg-surface p-6 shadow-card">
        <h2 id="sent-heading" ref={doneRef} tabIndex={-1} className="text-xl font-medium tracking-tight outline-none">{t.doneHeading}</h2>
        <p className="mt-2 text-ink-muted">{t.doneBody(orgName)}</p>
        <Link href={backHref} className={`mt-5 inline-flex min-h-12 items-center rounded-full bg-brand px-6 font-semibold text-white transition-colors hover:bg-brand-strong ${focusRing}`}>
          {t.back}
        </Link>
      </section>
    );
  }

  return (
    <form noValidate className="mt-8" onSubmit={(e) => { e.preventDefault(); send(true); }}>
      <p className="text-sm font-medium tabular-nums text-ink-muted" aria-live="polite">{t.progress(answered, statements.length)}</p>
      <div aria-hidden className="mt-2 h-1.5 overflow-hidden rounded-full bg-surface-muted">
        <div className="h-full rounded-full bg-brand transition-[width] motion-reduce:transition-none" style={{ width: `${statements.length ? (100 * answered) / statements.length : 0}%` }} />
      </div>

      <ol className="mt-6 space-y-5">
        {statements.map((s, i) => {
          const isMissing = missing.has(s.id) && answers[s.id] === undefined;
          return (
            <li key={s.id}>
              <fieldset id={`s-${s.id}`} tabIndex={-1} aria-describedby={isMissing ? `s-${s.id}-missing` : undefined}
                className={`rounded-3xl border bg-surface p-5 shadow-card outline-none focus:ring-2 focus:ring-brand sm:p-6 ${isMissing ? "border-red-700" : "border-line"}`}>
                <legend className="sr-only">{t.statement(i + 1, statements.length)}: {s.text}</legend>
                <p aria-hidden className="text-sm font-medium text-ink-muted">{t.statement(i + 1, statements.length)}</p>
                <p aria-hidden className="mt-1 text-lg leading-snug">{s.text}</p>
                {isMissing && <p id={`s-${s.id}-missing`} className="mt-2 text-sm font-medium text-red-700">{t.unanswered}</p>}
                {/* Phones: a stacked list of large options. Wider screens: one row, strongly disagree to strongly agree. */}
                <div className="mt-4 grid gap-2 sm:grid-cols-5">
                  {SCALE.map((v) => (
                    <label key={v}
                      className="flex min-h-12 cursor-pointer items-center gap-3 rounded-2xl border border-line px-4 py-2 text-sm transition-colors hover:bg-surface-muted has-[:checked]:border-brand has-[:checked]:bg-brand-soft has-[:checked]:font-semibold has-[:checked]:text-brand-ink has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-brand sm:flex-col sm:justify-center sm:gap-1.5 sm:px-2 sm:text-center">
                      <input type="radio" name={`s-${s.id}`} value={v} checked={answers[s.id] === v}
                        onChange={() => setAnswers((a) => ({ ...a, [s.id]: v }))}
                        className="size-5 shrink-0 cursor-pointer accent-[var(--color-brand)]" />
                      <span>{labels[v - 1]}</span>
                    </label>
                  ))}
                </div>
              </fieldset>
            </li>
          );
        })}
      </ol>

      {(state.status === "error" || state.status === "saved") && (
        <div ref={messageRef} tabIndex={-1} role={state.status === "error" ? "alert" : "status"}
          className={`mt-6 rounded-2xl border px-4 py-3 outline-none ${state.status === "error" ? "border-red-300 bg-red-50 text-red-800" : "border-line bg-brand-soft text-brand-ink"}`}>
          {state.message}
        </div>
      )}

      <div className="mt-6 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
        <button type="button" onClick={() => send(false)} disabled={pending} aria-disabled={pending}
          className={`inline-flex min-h-12 cursor-pointer items-center justify-center rounded-full border border-line bg-surface px-6 font-medium text-ink transition-colors hover:bg-surface-muted disabled:cursor-wait disabled:opacity-50 ${focusRing}`}>
          {pending && !submitting ? t.saving : t.save}
        </button>
        <button type="submit" disabled={pending} aria-disabled={pending}
          className={`inline-flex min-h-12 cursor-pointer items-center justify-center rounded-full bg-brand px-6 font-semibold text-white transition-colors hover:bg-brand-strong disabled:cursor-wait disabled:opacity-50 ${focusRing}`}>
          {pending && submitting ? t.submitting : t.submit}
        </button>
      </div>
      <p className="sr-only" aria-live="polite">{pending ? (submitting ? t.submitting : t.saving) : ""}</p>
    </form>
  );
}

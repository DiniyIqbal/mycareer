"use client";

import Link from "next/link";
import { useRef, useState, useTransition } from "react";
import { STATUS_LABEL, traitBand, type ShownStatus, type TraitScore } from "@/lib/psychometrics/score";
import { extendQuestionnaire, sendQuestionnaire, waiveQuestionnaire, type PsyResult } from "./psychometric-actions";

export type QuestionnaireView = {
  id: string;
  status: ShownStatus;
  testName: string;
  sentLabel: string;
  dueLabel: string;
  submittedLabel: string | null;
  waived: { by: string; when: string; reason: string } | null;
  answered: number;
  total: number;
  traits: TraitScore[];
  answers: { text: string; trait: string; reverse: boolean; answer: string | null }[];
};

const TONE: Record<ShownStatus, string> = {
  sent: "bg-sky-100 text-sky-900",
  in_progress: "bg-sky-100 text-sky-900",
  overdue: "bg-amber-100 text-amber-900",
  submitted: "bg-emerald-100 text-emerald-900",
  waived: "bg-surface-muted text-ink",
  cancelled: "bg-surface-muted text-ink",
};
const BAND_WORDS = { lower: "Leans lower", middle: "Middle of the scale", higher: "Leans higher" } as const;

const btn = "inline-flex min-h-11 cursor-pointer items-center justify-center rounded-full border border-line bg-surface px-4 text-sm font-medium text-ink outline-offset-2 transition-colors hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-50";
const primary = "inline-flex min-h-11 cursor-pointer items-center justify-center rounded-full bg-ink px-5 text-sm font-medium text-ink-inverse outline-offset-2 focus-visible:outline-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-50";
const field = "block min-h-11 w-full rounded-xl border border-line bg-surface px-3 text-base text-ink outline-offset-2 focus-visible:outline-2 focus-visible:outline-accent aria-[invalid=true]:border-red-700 sm:text-sm";

export function Questionnaire({ applicationId, view, jobTest, tests, canManage, closed }: {
  applicationId: string;
  view: QuestionnaireView | null;
  /** The questionnaire the job sends at Assessment, if any. */
  jobTest: { id: string; name: string } | null;
  /** Live questionnaires HR can send by hand. */
  tests: { id: string; name: string }[];
  canManage: boolean;
  closed: boolean;
}) {
  const [pending, start] = useTransition();
  const [result, setResult] = useState<PsyResult | null>(null);
  const [mode, setMode] = useState<"extend" | "skip" | null>(null);
  const [reasonError, setReasonError] = useState<string | null>(null);
  const reasonRef = useRef<HTMLTextAreaElement>(null);
  const run = (fn: () => Promise<PsyResult>) => start(async () => {
    const r = await fn();
    setResult(r);
    if (r.ok) setMode(null);
  });

  const open = view && (view.status === "sent" || view.status === "in_progress" || view.status === "overdue");
  const canSend = canManage && !closed && (!view || view.status === "waived" || view.status === "cancelled");

  return (
    <div className="space-y-4 text-sm">
      {!view ? (
        <p className="text-ink-muted">
          {jobTest
            ? <>Not sent yet. <span className="text-ink">{jobTest.name}</span> is sent when the candidate moves to Assessment, and must be submitted before Interview.</>
            : "This job doesn't use a questionnaire, so there is no check before Interview."}
        </p>
      ) : (
        <div className="space-y-1">
          <p className="flex flex-wrap items-center gap-2">
            <span className="font-medium">{view.testName}</span>
            <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${TONE[view.status]}`}>{STATUS_LABEL[view.status]}</span>
          </p>
          {view.status === "waived" && view.waived ? (
            <p className="text-ink-muted">Skipped by {view.waived.by} on {view.waived.when}. Reason: <span className="text-ink">{view.waived.reason}</span></p>
          ) : view.status === "cancelled" ? (
            <p className="text-ink-muted">Closed when the application was closed. Moving the candidate back to Assessment reopens it.</p>
          ) : (
            <p className="text-ink-muted tabular-nums">
              Sent {view.sentLabel}
              {view.submittedLabel ? `, submitted ${view.submittedLabel}` : `, due ${view.dueLabel}`}
              {open && ` · ${view.answered} of ${view.total} answered`}
            </p>
          )}
          {view.status === "overdue" && <p className="font-medium text-amber-900">Past the due date. Give more time, or skip it with a reason.</p>}
        </div>
      )}

      {view?.status === "submitted" && (
        <>
          <p className="rounded-2xl bg-surface-muted px-3.5 py-2.5 text-ink">
            How the candidate described themselves, on a 1–5 scale. Use it to plan interview questions. It is not a pass mark or a decision.
          </p>
          <ul aria-label="Results by trait" className="space-y-3">
            {view.traits.map((t) => (
              <li key={t.trait}>
                <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                  <span className="font-medium">{t.trait}</span>
                  <span className="tabular-nums text-ink">
                    {t.average === null ? "No answers" : <>{t.average.toFixed(1)} of 5 <span className="text-ink-muted">· {BAND_WORDS[traitBand(t.average)]}</span></>}
                  </span>
                </div>
                {t.average !== null && (
                  <div aria-hidden className="mt-1.5 h-2 overflow-hidden rounded-full bg-surface-muted">
                    <div className="h-full rounded-full bg-accent" style={{ width: `${((t.average - 1) / 4) * 100}%` }} />
                  </div>
                )}
                <p className="mt-0.5 text-xs text-ink-muted">{t.statements} {t.statements === 1 ? "statement" : "statements"}</p>
              </li>
            ))}
          </ul>
          <details className="group rounded-2xl border border-line">
            <summary className="flex min-h-11 cursor-pointer items-center justify-between gap-2 rounded-2xl px-3.5 font-medium outline-offset-2 focus-visible:outline-2 focus-visible:outline-accent">
              See each answer
              <svg aria-hidden viewBox="0 0 20 20" className="size-5 transition-transform group-open:rotate-180 motion-reduce:transition-none" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d="m5 8 5 5 5-5" /></svg>
            </summary>
            <ol className="divide-y divide-line border-t border-line">
              {view.answers.map((a, i) => (
                <li key={i} className="px-3.5 py-2.5">
                  <p>{a.text}</p>
                  <p className="mt-0.5 text-xs text-ink-muted">
                    <span className="font-medium text-ink">{a.answer ?? "Not answered"}</span> · {a.trait}{a.reverse ? " (reverse-scored)" : ""}
                  </p>
                </li>
              ))}
            </ol>
          </details>
        </>
      )}

      {canManage && (
        <div className="flex flex-wrap gap-2">
          {open && mode !== "extend" && <button type="button" className={btn} onClick={() => { setResult(null); setMode("extend"); }}>Give more time</button>}
          {canSend && jobTest && (
            <button type="button" className={btn} disabled={pending}
              onClick={() => run(() => sendQuestionnaire({ applicationId }))}>
              {view ? "Send again" : "Send now"}
            </button>
          )}
          {!closed && view?.status !== "submitted" && view?.status !== "waived" && (jobTest || open) && mode !== "skip" && (
            <button type="button" className={btn} onClick={() => { setResult(null); setReasonError(null); setMode("skip"); }}>Skip for this candidate</button>
          )}
        </div>
      )}

      {canManage && canSend && !jobTest && tests.length > 0 && (
        <form className="flex flex-wrap items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            const testId = String(new FormData(e.currentTarget).get("test") ?? "");
            run(() => sendQuestionnaire({ applicationId, testId }));
          }}>
          <div className="min-w-0 flex-1 basis-48">
            <label htmlFor={`send-${applicationId}`} className="mb-1.5 block font-medium">Send a questionnaire anyway</label>
            <select id={`send-${applicationId}`} name="test" className={field}>
              {tests.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
          </div>
          <button type="submit" disabled={pending} className={primary}>{pending ? "Sending…" : "Send"}</button>
        </form>
      )}

      {canManage && mode === "extend" && view && (
        <form className="space-y-3 rounded-2xl border border-line p-3.5"
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            run(() => extendQuestionnaire({ assignmentId: view.id, applicationId, days: Number(f.get("days")), remind: f.get("remind") === "on" }));
          }}>
          <div>
            <label htmlFor={`days-${applicationId}`} className="mb-1.5 block font-medium">New due date</label>
            <select id={`days-${applicationId}`} name="days" defaultValue="7" className={field}>
              {[3, 7, 14, 30].map((d) => <option key={d} value={d}>{d} days from today</option>)}
            </select>
          </div>
          <label className="flex min-h-11 cursor-pointer items-center gap-2.5">
            <input type="checkbox" name="remind" defaultChecked className="size-5 cursor-pointer accent-[var(--color-accent)]" />
            Email the candidate a reminder
          </label>
          <div className="flex flex-wrap justify-end gap-2">
            <button type="button" className={btn} onClick={() => setMode(null)}>Cancel</button>
            <button type="submit" disabled={pending} className={primary}>{pending ? "Saving…" : "Save due date"}</button>
          </div>
        </form>
      )}

      {canManage && mode === "skip" && (
        <form noValidate className="space-y-3 rounded-2xl border border-line p-3.5"
          onSubmit={(e) => {
            e.preventDefault();
            const reason = reasonRef.current?.value.trim() ?? "";
            if (reason.length < 3) {
              setReasonError("Say briefly why the questionnaire is being skipped.");
              reasonRef.current?.focus();
              return;
            }
            setReasonError(null);
            run(() => waiveQuestionnaire({ applicationId, reason }));
          }}>
          <div>
            <label htmlFor={`skip-${applicationId}`} className="mb-1.5 block font-medium">Reason for skipping</label>
            <textarea id={`skip-${applicationId}`} ref={reasonRef} rows={3} maxLength={500} required
              aria-invalid={reasonError ? true : undefined}
              aria-describedby={[`skip-${applicationId}-hint`, reasonError ? `skip-${applicationId}-error` : ""].filter(Boolean).join(" ")}
              className={`${field} py-2`} />
            <p id={`skip-${applicationId}-hint`} className="mt-1 text-xs text-ink-muted">Saved in the audit log. The candidate can then move to Interview.</p>
            {reasonError && <p id={`skip-${applicationId}-error`} role="alert" className="mt-1.5 text-red-700">{reasonError}</p>}
          </div>
          <div className="flex flex-wrap justify-end gap-2">
            <button type="button" className={btn} onClick={() => setMode(null)}>Cancel</button>
            <button type="submit" disabled={pending} className={primary}>{pending ? "Saving…" : "Skip questionnaire"}</button>
          </div>
        </form>
      )}

      {result && (
        <p role={result.ok ? "status" : "alert"} className={result.ok ? "text-emerald-800" : "text-red-700"}>
          {result.ok ? result.message : result.error}
        </p>
      )}
      {canManage && !jobTest && !view && tests.length === 0 && (
        <p className="text-ink-muted">
          <Link href="/app/settings/psychometrics" className="font-medium text-accent-ink underline underline-offset-2">Create a questionnaire</Link> to use one for this job.
        </p>
      )}
    </div>
  );
}

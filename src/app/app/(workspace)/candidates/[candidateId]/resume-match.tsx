"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import type { Segment } from "@/lib/resume/keywords";
import { Badge } from "@/components/ui/badge";
import { STATUS_LABEL, type PartStatus, type ScorePart } from "@/lib/resume/requirements";
import { resumeHighlights, type HighlightResult } from "../../jobs/[jobId]/insights/actions";

export type MatchSummary =
  | { state: "done"; overall: number; parts: Omit<ScorePart, "evidence">[]; missingMustHaves: string[]; matched: { term: string; count: number }[]; missing: string[] }
  | { state: "none" | "pending" | "empty" | "failed" | "no-criteria" };

// Up to 8 keyword colours; each mark also carries its keyword as a tooltip and in the legend.
const MARKS = [
  "bg-yellow-200 dark:bg-yellow-700/60", "bg-sky-200 dark:bg-sky-700/60", "bg-lime-200 dark:bg-lime-700/60", "bg-pink-200 dark:bg-pink-700/60",
  "bg-orange-200 dark:bg-orange-700/60", "bg-violet-200 dark:bg-violet-700/60", "bg-teal-200 dark:bg-teal-700/60", "bg-rose-200 dark:bg-rose-700/60",
];
const mark = (i: number) => MARKS[i % MARKS.length];

/** Candidate scorecard for one application, and the CV text with evidence and keywords on request (audited). */
export function ResumeMatch({ applicationId, jobId, summary }: { applicationId: string; jobId: string; summary: MatchSummary }) {
  const [view, setView] = useState<HighlightResult | null>(null);
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();

  if (summary.state === "no-criteria") {
    return <p className="text-sm text-ink-muted">No requirements set for this job yet, so there&apos;s nothing to compare. <Link href={`/app/jobs/${jobId}/insights`} className={link}>Set requirements</Link></p>;
  }
  if (summary.state !== "done") {
    const text = {
      none: "No CV to read.",
      pending: "The CV text hasn't been read yet.",
      empty: "No text found in this CV (it may be a scanned image). Open the file to read it.",
      failed: "This CV's text could not be read. Open the file to read it.",
    }[summary.state];
    return (
      <p className="text-sm text-ink-muted">
        {text}{summary.state === "pending" && <> <Link href={`/app/jobs/${jobId}/insights`} className={link}>Read CVs</Link></>}
      </p>
    );
  }

  const toggle = () => {
    if (open) { setOpen(false); return; }
    setOpen(true);
    if (!view || !view.ok) start(async () => setView(await resumeHighlights({ applicationId })));
  };
  const evidence = view?.ok && view.state === "done" ? view.card?.parts.filter((p) => p.evidence.length) ?? [] : [];

  const required = summary.parts.filter((p) => p.required);
  const optional = summary.parts.filter((p) => !p.required);
  const met = (ps: typeof summary.parts) => ps.filter((p) => p.status === "met").length;
  const [tone, band] = summary.overall >= 70 ? (["success", "High"] as const) : summary.overall >= 40 ? (["warning", "Mid"] as const) : (["neutral", "Low"] as const);
  const totalKeywords = summary.matched.length + summary.missing.length;

  return (
    <div className="space-y-5 text-sm">
      <div className="grid gap-6 sm:grid-cols-[8.5rem_1fr] sm:items-start">
        <Ring value={summary.overall} />
        <div className="min-w-0">
          <p className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-base">
            <Badge tone={tone}>{band} match · {summary.overall}</Badge>
            <span>
              {required.length > 0 && <>Meets <strong className="font-semibold">{met(required)} of {required.length}</strong> must-{required.length === 1 ? "have" : "haves"}</>}
              {required.length > 0 && optional.length > 0 && " and "}
              {optional.length > 0 && <><strong className="font-semibold">{met(optional)} of {optional.length}</strong> nice-to-{optional.length === 1 ? "have" : "haves"}</>}
              .
            </span>
          </p>
          <ul aria-label="Requirements" className="mt-3 divide-y divide-line border-t border-line">
            {summary.parts.map((p) => (
              <li key={p.key} className="flex gap-3 py-3">
                <StatusIcon status={p.status} />
                <div className="min-w-0">
                  <p>
                    <span className="font-medium">{p.label}</span>
                    <span className="text-ink-muted"> · {p.required ? "Must have" : "Nice to have"}</span>
                    <span className="sr-only"> · {STATUS_LABEL[p.status]}</span>
                  </p>
                  <p className="mt-0.5 text-ink-muted">Needed: {p.needed}</p>
                  <p className="mt-0.5 text-ink-muted">
                    In CV: {p.found}
                    {(p.status === "missing" || p.status === "unknown") && p.required && <span className="text-ink"> Ask at interview.</span>}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        </div>
      </div>

      {totalKeywords > 0 && (
        <div className="border-t border-line pt-4">
          <div className="flex items-baseline justify-between gap-3">
            <h4 className="font-medium">Keywords found</h4>
            <span className="tabular-nums text-ink-muted">{summary.matched.length} of {totalKeywords}</span>
          </div>
          <ul aria-label="Keywords" className="mt-2.5 flex flex-wrap gap-2">
            {summary.matched.map((k) => (
              <li key={k.term} className="rounded-full bg-accent-soft px-3 py-1 font-medium text-accent-ink">
                {k.term}<span className="sr-only">, found {k.count} {k.count === 1 ? "time" : "times"}</span>
              </li>
            ))}
            {summary.missing.map((k) => (
              <li key={k} className="rounded-full bg-surface-muted px-3 py-1 text-ink-muted line-through">
                {k}<span className="sr-only">, not found</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <button type="button" onClick={toggle} aria-expanded={open} aria-controls={`resume-text-${applicationId}`}
        className="inline-flex min-h-11 cursor-pointer items-center rounded-full border border-line bg-surface px-5 font-medium transition-colors hover:bg-surface-muted outline-offset-2 focus-visible:outline-2 focus-visible:outline-accent">
        {open ? "Hide CV evidence" : "Show CV evidence and highlights"}
      </button>
      {open && (
        <div id={`resume-text-${applicationId}`} className="space-y-3">
          {pending && <p role="status">Loading…</p>}
          {view && !view.ok && <p role="alert" className="text-red-700 dark:text-red-400">{view.error}</p>}
          {view?.ok && view.state !== "done" && <p>The CV text is not available.</p>}
          {evidence.length > 0 && (
            <div>
              <h4 className="font-medium">Where we found it</h4>
              <dl className="mt-1 space-y-2">
                {evidence.map((p) => (
                  <div key={p.key}>
                    <dt className="text-xs text-ink-muted">{p.label}</dt>
                    {p.evidence.map((line, i) => <dd key={i} className="border-l-2 border-accent-bright pl-2 font-mono text-xs">{line}</dd>)}
                  </div>
                ))}
              </dl>
            </div>
          )}
          {view?.ok && view.state === "done" && (
            <>
              {view.keywords.length > 0 && (
                <ul aria-label="Highlight colours" className="flex flex-wrap gap-2 text-xs">
                  {view.keywords.map((k, i) => <li key={i} className={`rounded px-1.5 py-0.5 text-ink ${mark(i)}`}>{k.term}</li>)}
                </ul>
              )}
              <div tabIndex={0} aria-label="CV text with keywords highlighted"
                className="max-h-[32rem] overflow-y-auto whitespace-pre-wrap break-words rounded-2xl border border-line bg-surface-muted p-4 font-mono text-xs leading-relaxed outline-offset-2 focus-visible:outline-2 focus-visible:outline-accent">
                {view.segments.map((s: Segment, i) => s.keyword === undefined ? s.text : (
                  <mark key={i} title={view.keywords[s.keyword]?.term} className={`rounded-sm px-0.5 text-ink ${mark(s.keyword)}`}>{s.text}</mark>
                ))}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}

const link = "font-medium text-accent underline underline-offset-2 hover:text-accent-strong";

/** Decorative score ring: the sentence and badge beside it carry the meaning. */
function Ring({ value }: { value: number }) {
  const r = 52, c = 2 * Math.PI * r;
  return (
    <div className="relative mx-auto size-34 sm:mx-0" aria-hidden>
      <svg viewBox="0 0 120 120" className="size-full -rotate-90">
        <circle cx="60" cy="60" r={r} fill="none" strokeWidth="10" className="stroke-accent-soft" />
        <circle cx="60" cy="60" r={r} fill="none" strokeWidth="10" strokeLinecap="round" className="stroke-accent"
          strokeDasharray={c} strokeDashoffset={c * (1 - Math.max(0, Math.min(100, value)) / 100)} />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="text-[40px] font-light leading-none tabular-nums">{value}</span>
        <span className="mt-1 text-xs text-ink-muted">out of 100</span>
      </div>
    </div>
  );
}

const STATUS_ICON: Record<PartStatus, { cls: string; path: string }> = {
  met: { cls: "bg-emerald-100 text-emerald-800", path: "m5 12.5 4.5 4.5L19 7.5" },
  partly: { cls: "bg-amber-100 text-amber-900", path: "M12 7v6m0 4h.01" },
  missing: { cls: "bg-red-100 text-red-800", path: "M7 7l10 10M17 7 7 17" },
  unknown: { cls: "bg-amber-100 text-amber-900", path: "M12 7v6m0 4h.01" },
};

function StatusIcon({ status }: { status: PartStatus }) {
  const s = STATUS_ICON[status];
  return (
    <span aria-hidden className={`mt-0.5 grid size-7 shrink-0 place-items-center rounded-full ${s.cls}`}>
      <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d={s.path} /></svg>
    </span>
  );
}

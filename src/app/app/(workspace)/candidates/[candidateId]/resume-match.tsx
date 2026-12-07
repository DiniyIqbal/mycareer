"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { scoreTone, type Segment } from "@/lib/resume/keywords";
import { resumeHighlights, type HighlightResult } from "../../jobs/[jobId]/insights/actions";

export type MatchSummary =
  | { state: "done"; score: number; mustHaves: { met: number; total: number }; matched: { term: string; count: number }[]; missing: string[] }
  | { state: "none" | "pending" | "empty" | "failed" | "no-keywords" };

// Up to 8 keyword colours; each mark also carries its keyword as a tooltip and in the legend.
const MARKS = [
  "bg-yellow-200 dark:bg-yellow-700/60", "bg-sky-200 dark:bg-sky-700/60", "bg-lime-200 dark:bg-lime-700/60", "bg-pink-200 dark:bg-pink-700/60",
  "bg-orange-200 dark:bg-orange-700/60", "bg-violet-200 dark:bg-violet-700/60", "bg-teal-200 dark:bg-teal-700/60", "bg-rose-200 dark:bg-rose-700/60",
];
const mark = (i: number) => MARKS[i % MARKS.length];

/** Score summary for one application, and the resume text with keywords highlighted on request. */
export function ResumeMatch({ applicationId, jobId, summary }: { applicationId: string; jobId: string; summary: MatchSummary }) {
  const [view, setView] = useState<HighlightResult | null>(null);
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();

  if (summary.state === "no-keywords") {
    return <p className="text-sm text-zinc-600 dark:text-zinc-400">No keywords set for this job. <Link href={`/app/jobs/${jobId}/insights`} className="underline">Add keywords</Link></p>;
  }
  if (summary.state !== "done") {
    const text = {
      none: "No resume to read.",
      pending: "The resume text hasn't been read yet.",
      empty: "No text found in this resume (it may be a scanned image). Open the file to read it.",
      failed: "This resume's text could not be read. Open the file to read it.",
    }[summary.state];
    return (
      <p className="text-sm text-zinc-600 dark:text-zinc-400">
        {text}{summary.state === "pending" && <> <Link href={`/app/jobs/${jobId}/insights`} className="underline">Read resumes</Link></>}
      </p>
    );
  }

  const toggle = () => {
    if (open) { setOpen(false); return; }
    setOpen(true);
    if (!view || !view.ok) start(async () => setView(await resumeHighlights({ applicationId })));
  };

  return (
    <div className="space-y-3 text-sm">
      <div className="flex flex-wrap items-center gap-3">
        <span className={`rounded-full px-2.5 py-0.5 font-semibold tabular-nums ${scoreTone(summary.score)}`}>{summary.score}% match</span>
        {summary.mustHaves.total > 0 && (
          summary.mustHaves.met === summary.mustHaves.total
            ? <span className="text-emerald-700 dark:text-emerald-400">All {summary.mustHaves.total} must-haves found</span>
            : <span className="text-red-700 dark:text-red-400">{summary.mustHaves.met} of {summary.mustHaves.total} must-haves found</span>
        )}
      </div>
      <p><span className="text-zinc-600 dark:text-zinc-400">Found: </span>
        {summary.matched.length ? summary.matched.map((k) => `${k.term} (${k.count}×)`).join(", ") : "none"}</p>
      <p><span className="text-zinc-600 dark:text-zinc-400">Missing: </span>{summary.missing.join(", ") || "none"}</p>
      <button type="button" onClick={toggle} aria-expanded={open} aria-controls={`resume-text-${applicationId}`}
        className="rounded-md border border-zinc-300 px-3 py-1.5 font-medium hover:bg-zinc-50 dark:border-zinc-700 dark:hover:bg-zinc-900">
        {open ? "Hide highlighted resume" : "Show highlighted resume"}
      </button>
      {open && (
        <div id={`resume-text-${applicationId}`}>
          {pending && <p role="status">Loading…</p>}
          {view && !view.ok && <p role="alert" className="text-red-700 dark:text-red-400">{view.error}</p>}
          {view?.ok && view.state !== "done" && <p>The resume text is not available.</p>}
          {view?.ok && view.state === "done" && (
            <>
              <ul aria-label="Highlight colours" className="mb-2 flex flex-wrap gap-2 text-xs">
                {view.keywords.map((k, i) => <li key={i} className={`rounded px-1.5 py-0.5 text-zinc-900 dark:text-zinc-50 ${mark(i)}`}>{k.term}</li>)}
              </ul>
              <div tabIndex={0} aria-label="Resume text with keywords highlighted"
                className="max-h-[32rem] overflow-y-auto whitespace-pre-wrap break-words rounded-md border border-zinc-200 bg-zinc-50 p-3 font-mono text-xs leading-relaxed dark:border-zinc-800 dark:bg-zinc-900">
                {view.segments.map((s: Segment, i) => s.keyword === undefined ? s.text : (
                  <mark key={i} title={view.keywords[s.keyword]?.term} className={`rounded-sm px-0.5 text-zinc-900 dark:text-zinc-50 ${mark(s.keyword)}`}>{s.text}</mark>
                ))}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}

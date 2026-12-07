"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { scoreTone, type Segment } from "@/lib/resume/keywords";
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

const PILL: Record<PartStatus, string> = {
  met: "bg-emerald-100 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200",
  partly: "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200",
  missing: "bg-red-100 text-red-900 dark:bg-red-950 dark:text-red-200",
  unknown: "bg-zinc-100 text-zinc-800 dark:bg-zinc-800 dark:text-zinc-200",
};
const ICON: Record<PartStatus, string> = { met: "✓", partly: "◐", missing: "✗", unknown: "?" };

/** Candidate scorecard for one application, and the CV text with evidence and keywords on request (audited). */
export function ResumeMatch({ applicationId, jobId, summary }: { applicationId: string; jobId: string; summary: MatchSummary }) {
  const [view, setView] = useState<HighlightResult | null>(null);
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();

  if (summary.state === "no-criteria") {
    return <p className="text-sm text-zinc-600 dark:text-zinc-400">No requirements set for this job. <Link href={`/app/jobs/${jobId}/insights`} className="underline">Set requirements</Link></p>;
  }
  if (summary.state !== "done") {
    const text = {
      none: "No CV to read.",
      pending: "The CV text hasn't been read yet.",
      empty: "No text found in this CV (it may be a scanned image). Open the file to read it.",
      failed: "This CV's text could not be read. Open the file to read it.",
    }[summary.state];
    return (
      <p className="text-sm text-zinc-600 dark:text-zinc-400">
        {text}{summary.state === "pending" && <> <Link href={`/app/jobs/${jobId}/insights`} className="underline">Read CVs</Link></>}
      </p>
    );
  }

  const toggle = () => {
    if (open) { setOpen(false); return; }
    setOpen(true);
    if (!view || !view.ok) start(async () => setView(await resumeHighlights({ applicationId })));
  };
  const evidence = view?.ok && view.state === "done" ? view.card?.parts.filter((p) => p.evidence.length) ?? [] : [];

  return (
    <div className="space-y-3 text-sm">
      <div className="flex flex-wrap items-center gap-3">
        <span className={`rounded-full px-2.5 py-0.5 font-semibold tabular-nums ${scoreTone(summary.overall)}`}>{summary.overall}% match</span>
        {summary.parts.some((p) => p.required) && (summary.missingMustHaves.length === 0
          ? <span className="text-emerald-700 dark:text-emerald-400">All must-haves met</span>
          : <span className="text-red-700 dark:text-red-400">Missing must-have: {summary.missingMustHaves.join(", ")}</span>)}
      </div>

      <table className="w-full">
        <caption className="sr-only">Requirement match</caption>
        <thead className="text-left text-xs text-zinc-600 dark:text-zinc-400">
          <tr><th scope="col" className="pb-1 font-medium">Requirement</th><th scope="col" className="pb-1 font-medium">Needed</th><th scope="col" className="pb-1 font-medium">In CV</th></tr>
        </thead>
        <tbody>
          {summary.parts.map((p) => (
            <tr key={p.key} className="border-t border-zinc-200 align-top dark:border-zinc-800">
              <th scope="row" className="py-2 pr-2 text-left font-medium">
                {p.label}{p.required && <span className="ml-1 whitespace-nowrap text-xs font-normal text-zinc-600 dark:text-zinc-400">must-have</span>}
              </th>
              <td className="py-2 pr-2 text-zinc-700 dark:text-zinc-300">{p.needed}</td>
              <td className="py-2">
                <span className={`mr-1.5 inline-block rounded-full px-1.5 text-xs font-semibold ${PILL[p.status]}`}>
                  <span aria-hidden>{ICON[p.status]} </span>{STATUS_LABEL[p.status]}
                </span>
                <span className="block text-zinc-700 dark:text-zinc-300">{p.found}</span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      {(summary.matched.length > 0 || summary.missing.length > 0) && (
        <>
          <p><span className="text-zinc-600 dark:text-zinc-400">Keywords found: </span>
            {summary.matched.length ? summary.matched.map((k) => `${k.term} (${k.count}×)`).join(", ") : "none"}</p>
          <p><span className="text-zinc-600 dark:text-zinc-400">Keywords missing: </span>{summary.missing.join(", ") || "none"}</p>
        </>
      )}

      <button type="button" onClick={toggle} aria-expanded={open} aria-controls={`resume-text-${applicationId}`}
        className="rounded-md border border-zinc-300 px-3 py-1.5 font-medium hover:bg-zinc-50 dark:border-zinc-700 dark:hover:bg-zinc-900">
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
                    <dt className="text-xs text-zinc-600 dark:text-zinc-400">{p.label}</dt>
                    {p.evidence.map((line, i) => <dd key={i} className="border-l-2 border-zinc-300 pl-2 font-mono text-xs dark:border-zinc-700">{line}</dd>)}
                  </div>
                ))}
              </dl>
            </div>
          )}
          {view?.ok && view.state === "done" && (
            <>
              {view.keywords.length > 0 && (
                <ul aria-label="Highlight colours" className="flex flex-wrap gap-2 text-xs">
                  {view.keywords.map((k, i) => <li key={i} className={`rounded px-1.5 py-0.5 text-zinc-900 dark:text-zinc-50 ${mark(i)}`}>{k.term}</li>)}
                </ul>
              )}
              <div tabIndex={0} aria-label="CV text with keywords highlighted"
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

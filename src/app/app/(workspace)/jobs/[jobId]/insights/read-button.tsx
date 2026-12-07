"use client";

import { useState, useTransition } from "react";
import { readJobResumes, type ActionResult } from "./actions";

/** Reads resumes received before keyword scanning existed (or whose read was cut short). */
export function ReadResumesButton({ jobId, count }: { jobId: string; count: number }) {
  const [result, setResult] = useState<ActionResult | null>(null);
  const [pending, start] = useTransition();
  return (
    <div className="flex flex-wrap items-center gap-3">
      <button type="button" disabled={pending} onClick={() => start(async () => setResult(await readJobResumes({ jobId })))}
        className="rounded-md border border-zinc-300 bg-white px-3 py-1.5 text-sm font-medium disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-900">
        {pending ? "Reading resumes…" : `Read ${count} ${count === 1 ? "resume" : "resumes"} now`}
      </button>
      {result && (
        <p role={result.ok ? "status" : "alert"} className={`text-sm ${result.ok ? "text-green-700 dark:text-green-500" : "text-red-700 dark:text-red-400"}`}>
          {result.ok ? result.message : result.error}
        </p>
      )}
    </div>
  );
}

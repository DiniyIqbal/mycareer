"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { setJobQuestionnaire, type PsyResult } from "../../candidates/[candidateId]/psychometric-actions";

type Option = { id: string; name: string; statements: number };

/** Picks the questionnaire this job sends at the Assessment stage. */
export function PsychometricPanel({ jobId, current, options, canManage }: {
  jobId: string;
  current: Option | null;
  options: Option[];
  canManage: boolean;
}) {
  const [selected, setSelected] = useState(current?.id ?? "");
  const [result, setResult] = useState<PsyResult | null>(null);
  const [pending, start] = useTransition();
  const changed = selected !== (current?.id ?? "");

  return (
    <section aria-labelledby="psychometric" className="rounded-lg border border-line p-4">
      <h2 id="psychometric" className="font-semibold">Psychometric questionnaire</h2>
      <p className="mb-3 mt-0.5 text-sm text-ink-muted">
        Candidates moved to Assessment are emailed this questionnaire. They must submit it (or you skip it, with a reason)
        before they can move to Interview. Choose &ldquo;None&rdquo; for no questionnaire and no check.
      </p>
      {!canManage ? (
        <p className="text-sm">{current ? <>Uses <span className="font-medium">{current.name}</span></> : "No questionnaire."}</p>
      ) : options.length === 0 && !current ? (
        <p className="text-sm text-ink-muted">
          No questionnaires yet. <Link href="/app/settings/psychometrics/new" className="font-medium text-accent-ink underline underline-offset-2">Create one in Settings</Link>, then pick it here.
        </p>
      ) : (
        <form className="flex flex-wrap items-end gap-2 text-sm"
          onSubmit={(e) => { e.preventDefault(); start(async () => setResult(await setJobQuestionnaire({ jobId, testId: selected || null }))); }}>
          <div className="min-w-0 flex-1 basis-64">
            <label htmlFor={`psy-${jobId}`} className="mb-1.5 block font-medium">Questionnaire for this job</label>
            <select id={`psy-${jobId}`} value={selected} onChange={(e) => { setSelected(e.target.value); setResult(null); }}
              aria-describedby={result ? `psy-${jobId}-result` : undefined}
              className="block min-h-11 w-full rounded-xl border border-line bg-surface px-3 text-base text-ink outline-offset-2 focus-visible:outline-2 focus-visible:outline-accent sm:text-sm">
              <option value="">None</option>
              {current && !options.some((o) => o.id === current.id) && <option value={current.id}>{current.name} (archived)</option>}
              {options.map((o) => <option key={o.id} value={o.id}>{o.name} ({o.statements} {o.statements === 1 ? "statement" : "statements"})</option>)}
            </select>
          </div>
          <button type="submit" disabled={pending || !changed} aria-disabled={pending || !changed}
            className="inline-flex min-h-11 cursor-pointer items-center rounded-full bg-ink px-5 font-medium text-ink-inverse outline-offset-2 focus-visible:outline-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-50">
            {pending ? "Saving…" : "Save"}
          </button>
          <Link href="/app/settings/psychometrics" className="inline-flex min-h-11 items-center rounded-full px-2 font-medium text-accent-ink underline underline-offset-2">
            Manage questionnaires
          </Link>
        </form>
      )}
      {result && (
        <p id={`psy-${jobId}-result`} role={result.ok ? "status" : "alert"} className={`mt-2 text-sm ${result.ok ? "text-emerald-800" : "text-red-700"}`}>
          {result.ok ? result.message : result.error}
        </p>
      )}
    </section>
  );
}

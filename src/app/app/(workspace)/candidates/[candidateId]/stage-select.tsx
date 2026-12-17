"use client";

import { useState, useTransition } from "react";
import { moveApplication } from "../../jobs/[jobId]/pipeline/actions";

type StageOption = { id: string; name: string; kind: string };

export function StageSelect({
  applicationId,
  currentStageId,
  stages,
}: {
  applicationId: string;
  currentStageId: string;
  stages: StageOption[];
}) {
  // The next step in the main hiring path (never Rejected or Withdrawn), for the one-click button.
  const flow = stages.filter((s) => s.kind !== "rejected" && s.kind !== "withdrawn");
  const [stageId, setStageId] = useState(currentStageId);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();

  function onChange(nextStageId: string) {
    if (nextStageId === stageId) return;
    const next = stages.find((s) => s.id === nextStageId);
    if (next?.kind === "rejected" && !confirm("Move this candidate to Rejected? Scheduled interviews will be cancelled.")) {
      return;
    }
    const prev = stageId;
    setStageId(nextStageId);
    setFeedback(null);
    start(async () => {
      const r = await moveApplication({ applicationId, fromStageId: prev, toStageId: nextStageId });
      if (!r.ok) {
        setStageId(prev);
        setFeedback({ ok: false, text: r.error });
        return;
      }
      setFeedback({
        ok: true,
        text: `Moved to ${next?.name ?? "new stage"}.${r.notice ? ` ${r.notice}` : ""}`,
      });
    });
  }

  const at = flow.findIndex((s) => s.id === stageId);
  const next = at >= 0 ? flow[at + 1] : undefined;

  return (
    <div className="flex flex-col items-start gap-1 sm:items-end">
      <div className="flex flex-wrap items-center gap-2">
      {next && (
        <button type="button" disabled={pending} onClick={() => onChange(next.id)}
          className="inline-flex min-h-11 cursor-pointer items-center rounded-full bg-accent px-5 text-sm font-medium text-ink-inverse transition-colors hover:bg-accent-strong outline-offset-2 focus-visible:outline-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-50">
          Move to {next.name}
        </button>
      )}
      <label className="flex items-center gap-2 text-sm">
        <span className="text-ink-muted">Stage</span>
        <select
          value={stageId}
          disabled={pending}
          onChange={(e) => onChange(e.target.value)}
          className="min-h-11 cursor-pointer rounded-full border border-line bg-surface px-4 text-sm text-ink outline-offset-2 transition-colors hover:border-ink/30 focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-50"
        >
          {stages.map((s) => (
            <option key={s.id} value={s.id}>{s.name}</option>
          ))}
        </select>
      </label>
      </div>
      {feedback && (
        <p role={feedback.ok ? "status" : "alert"} className={`max-w-xs text-xs sm:text-right ${feedback.ok ? "text-emerald-700 dark:text-emerald-400" : "text-red-700 dark:text-red-400"}`}>
          {feedback.text}
        </p>
      )}
    </div>
  );
}

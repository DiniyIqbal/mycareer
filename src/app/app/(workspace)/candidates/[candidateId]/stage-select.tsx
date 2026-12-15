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

  return (
    <div className="flex flex-col items-end gap-1">
      <label className="flex items-center gap-2 text-xs">
        <span className="sr-only">Application stage</span>
        <select
          value={stageId}
          disabled={pending}
          onChange={(e) => onChange(e.target.value)}
          className="min-h-11 rounded-xl border border-line bg-surface px-3 text-sm text-ink outline-offset-2 transition-colors hover:border-ink/30 focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-50"
        >
          {stages.map((s) => (
            <option key={s.id} value={s.id}>{s.name}</option>
          ))}
        </select>
      </label>
      {feedback && (
        <p role={feedback.ok ? "status" : "alert"} className={`max-w-xs text-right text-xs ${feedback.ok ? "text-emerald-700 dark:text-emerald-400" : "text-red-700 dark:text-red-400"}`}>
          {feedback.text}
        </p>
      )}
    </div>
  );
}

"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useOptimistic, useRef, useState, useTransition } from "react";
import { scoreTone } from "@/lib/resume/keywords";
import { getBrowserClient } from "@/lib/supabase/browser";
import { StageBadge } from "../../../candidates/stage-badge";
import { scheduleInterview } from "../../../candidates/[candidateId]/interview-actions";
import { moveApplication } from "./actions";

export type BoardCard = {
  id: string;
  candidateId: string;
  stageId: string;
  name: string;
  email: string;
  applied: string;
  daysInStage: number;
  /** Keyword match 0–100, when the job has keywords and the resume was read. */
  score: number | null;
};
type Stage = { id: string; name: string; kind: string };
type Member = { id: string; name: string };
type Move = { id: string; from: string; to: string };
type Toast = { tone: "ok" | "error"; text: string; undo?: Move; action?: { href: string; label: string } };

const fieldClass = "block min-h-11 w-full rounded-xl border border-line bg-surface px-3 text-sm text-ink outline-offset-2 focus-visible:outline-2 focus-visible:outline-accent";

export function Board({ jobId, stages, cards, members, canMove }: {
  jobId: string;
  stages: Stage[];
  cards: BoardCard[];
  members: Member[];
  canMove: boolean;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [optimistic, applyMove] = useOptimistic(cards, (state, move: Move) =>
    state.map((c) => (c.id === move.id ? { ...c, stageId: move.to, daysInStage: 0 } : c)),
  );
  const [toast, setToast] = useState<Toast | null>(null);
  const [dragging, setDragging] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<string | null>(null);
  const [rejecting, setRejecting] = useState<Move | null>(null);
  const [scheduling, setScheduling] = useState<Move | null>(null);
  const [scheduleError, setScheduleError] = useState<string | null>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const interviewDialogRef = useRef<HTMLDialogElement>(null);
  const interviewFormRef = useRef<HTMLFormElement>(null);
  const reasonRef = useRef<HTMLTextAreaElement>(null);

  const stageById = new Map(stages.map((s) => [s.id, s]));

  // HR-06: other people's moves appear without reloading.
  useEffect(() => {
    const supabase = getBrowserClient();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const channel = supabase
      .channel(`pipeline:${jobId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "applications", filter: `job_id=eq.${jobId}` }, () => {
        clearTimeout(timer);
        timer = setTimeout(() => router.refresh(), 300);
      })
      .subscribe();
    return () => {
      clearTimeout(timer);
      supabase.removeChannel(channel);
    };
  }, [jobId, router]);

  useEffect(() => {
    if (rejecting) dialogRef.current?.showModal();
    else dialogRef.current?.close();
  }, [rejecting]);

  useEffect(() => {
    if (scheduling) interviewDialogRef.current?.showModal();
    else interviewDialogRef.current?.close();
  }, [scheduling]);

  function request(move: Move) {
    if (!canMove || move.from === move.to) return;
    const targetKind = stageById.get(move.to)?.kind;
    if (targetKind === "rejected") setRejecting(move);
    else if (targetKind === "interview") {
      setScheduleError(null);
      setScheduling(move);
    } else perform(move);
  }

  function perform(move: Move, reason?: string, isUndo = false) {
    const card = optimistic.find((c) => c.id === move.id);
    const target = stageById.get(move.to);
    startTransition(async () => {
      applyMove(move);
      const result = await moveApplication({
        applicationId: move.id, fromStageId: move.from, toStageId: move.to, reason,
      });
      if (!result.ok) {
        setToast({ tone: "error", text: result.error });
        return;
      }
      const to = target?.name ?? "the new stage";
      setToast({
        tone: "ok",
        text: `${card?.name ?? "Candidate"} moved to ${to}.${result.notice ? ` ${result.notice}` : ""}`,
        undo: isUndo ? undefined : { id: move.id, from: move.to, to: move.from },
        action: !isUndo && target?.kind === "interview" && card
          ? { href: `/app/candidates/${card.candidateId}#application-${card.id}`, label: "Schedule interview →" }
          : undefined,
      });
    });
  }

  function performInterviewMove(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!scheduling) return;
    const move = scheduling;
    const card = optimistic.find((c) => c.id === move.id);
    const f = new FormData(e.currentTarget);
    const get = (k: string) => String(f.get(k) ?? "");
    const date = get("date");
    const time = get("time");
    if (!date || !time) {
      setScheduleError("Choose both a date and start time, or select Move without scheduling.");
      return;
    }
    setScheduleError(null);
    startTransition(async () => {
      applyMove(move);
      const moved = await moveApplication({ applicationId: move.id, fromStageId: move.from, toStageId: move.to });
      if (!moved.ok) {
        setScheduleError(moved.error);
        return;
      }
      const scheduled = await scheduleInterview({
        applicationId: move.id,
        date,
        time,
        minutes: Number(get("minutes")) || 60,
        mode: (get("mode") as "in_person" | "video" | "phone") || "in_person",
        location: get("location") || undefined,
        interviewerId: get("interviewer") || undefined,
      });
      const to = stageById.get(move.to)?.name ?? "Interview";
      if (!scheduled.ok) {
        setScheduling(null);
        interviewFormRef.current?.reset();
        setToast({
          tone: "error",
          text: `${card?.name ?? "Candidate"} moved to ${to}, but the interview was not saved: ${scheduled.error}`,
          action: card ? { href: `/app/candidates/${card.candidateId}#application-${card.id}`, label: "Schedule interview →" } : undefined,
        });
        return;
      }
      setScheduling(null);
      interviewFormRef.current?.reset();
      setToast({
        tone: "ok",
        text: `${card?.name ?? "Candidate"} moved to ${to} and interview scheduled.${moved.notice ? ` ${moved.notice}` : ""}`,
        undo: { id: move.id, from: move.to, to: move.from },
      });
    });
  }

  return (
    <>
      <div aria-live="polite" className="min-h-0">
        {toast && (
          <div role={toast.tone === "error" ? "alert" : "status"}
            className={`mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border p-3 text-sm ${
              toast.tone === "error"
                ? "border-red-300 bg-red-50 text-red-800 dark:border-red-900 dark:bg-red-950 dark:text-red-200"
                : "border-line bg-surface"}`}>
            <span>{toast.text}</span>
            <span className="flex flex-wrap items-center gap-2">
              {toast.action && (
                <Link href={toast.action.href}
                  className="inline-flex min-h-11 items-center rounded-full bg-accent px-4 font-medium text-ink-inverse transition-colors hover:bg-accent-strong">
                  {toast.action.label}
                </Link>
              )}
              {toast.undo && (
                <button type="button" className="inline-flex min-h-11 cursor-pointer items-center rounded-full px-3 font-medium underline underline-offset-2 transition-colors hover:bg-surface-muted" disabled={pending}
                  onClick={() => toast.undo && perform(toast.undo, undefined, true)}>
                  Undo
                </button>
              )}
              <button type="button" aria-label="Dismiss" onClick={() => setToast(null)}
                className="inline-flex size-11 cursor-pointer items-center justify-center rounded-full transition-colors hover:bg-surface-muted">
                ✕
              </button>
            </span>
          </div>
        )}
      </div>

      <div role="region" aria-label="Hiring stages" tabIndex={0} className="-mx-4 flex snap-x scroll-px-4 gap-4 overflow-x-auto px-4 pb-4 outline-offset-4 focus-visible:outline-2 focus-visible:outline-accent sm:-mx-6 sm:scroll-px-6 sm:px-6">
        {stages.map((stage) => {
          const column = optimistic.filter((c) => c.stageId === stage.id);
          return (
            <section key={stage.id} aria-labelledby={`stage-${stage.id}`}
              className={`flex w-72 shrink-0 snap-start flex-col rounded-3xl border bg-surface-muted/60 p-1.5 transition-colors sm:w-80 ${
                dropTarget === stage.id ? "border-accent bg-accent-soft/30 ring-2 ring-accent/30" : "border-line"}`}
              onDragOver={canMove ? (e) => { e.preventDefault(); setDropTarget(stage.id); } : undefined}
              onDragLeave={canMove ? () => setDropTarget((t) => (t === stage.id ? null : t)) : undefined}
              onDrop={canMove ? (e) => {
                e.preventDefault();
                setDropTarget(null);
                const id = e.dataTransfer.getData("text/plain");
                const card = optimistic.find((c) => c.id === id);
                if (card) request({ id, from: card.stageId, to: stage.id });
              } : undefined}>
              <h2 id={`stage-${stage.id}`} className="flex items-center justify-between px-3 py-2.5 text-sm font-semibold">
                <StageBadge name={stage.name} kind={stage.kind} />
                <span className="text-lg font-light tabular-nums text-ink">{column.length}<span className="sr-only"> candidates</span></span>
              </h2>
              <ul className="flex min-h-28 flex-1 flex-col gap-2.5 px-1.5 pb-2">
                {column.length === 0 ? (
                  <li className="flex flex-1 items-center justify-center rounded-2xl border border-dashed border-line/80 px-3 py-6 text-center text-xs text-ink-muted">
                    No candidates in this stage
                  </li>
                ) : column.map((card) => (
                  <li key={card.id} draggable={canMove}
                    onDragStart={(e) => { e.dataTransfer.setData("text/plain", card.id); e.dataTransfer.effectAllowed = "move"; setDragging(card.id); }}
                    onDragEnd={() => { setDragging(null); setDropTarget(null); }}
                    className={`rounded-2xl border border-line bg-surface p-3.5 shadow-card transition-shadow hover:shadow-md sm:p-4 ${
                      canMove ? "cursor-grab active:cursor-grabbing" : ""} ${dragging === card.id ? "opacity-50" : ""}`}>
                    <div className="flex items-start justify-between gap-2">
                      <Link href={`/app/candidates/${card.candidateId}#application-${card.id}`} className="text-sm font-medium leading-snug text-ink hover:text-accent-strong hover:underline dark:hover:text-accent">
                        {card.name}
                      </Link>
                      {card.score !== null && (
                        <span title="Match with the job requirements" className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold tabular-nums ${scoreTone(card.score)}`}>
                          <span className="sr-only">Match </span>{card.score}%
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 truncate text-xs text-ink-muted">{card.email}</p>
                    <p className="mt-1.5 text-xs text-ink-muted">
                      Applied {card.applied} · {card.daysInStage === 0 ? "today" : `${card.daysInStage}d`} in stage
                    </p>
                    {canMove && (
                      <label className="mt-2.5 block text-xs">
                        <span className="sr-only">Move {card.name} to</span>
                        <select value={card.stageId} disabled={pending}
                          onChange={(e) => request({ id: card.id, from: card.stageId, to: e.target.value })}
                          className="min-h-11 w-full rounded-xl border border-line bg-surface px-3 text-sm text-ink transition-colors outline-offset-2 hover:border-ink/30 focus-visible:outline-2 focus-visible:outline-accent">
                          {stages.map((s) => (
                            <option key={s.id} value={s.id}>{s.id === card.stageId ? `In ${s.name}` : `Move to ${s.name}`}</option>
                          ))}
                        </select>
                      </label>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
      </div>

      <dialog ref={dialogRef} onClose={() => setRejecting(null)}
        aria-labelledby="reject-dialog-title" aria-describedby="reject-dialog-desc"
        className="mx-4 my-auto w-[calc(100%-2rem)] max-w-md rounded-3xl border border-line bg-surface p-0 text-ink shadow-pop backdrop:bg-black/40 sm:mx-auto">
        <form method="dialog" className="space-y-4 p-5 sm:p-6"
          onSubmit={(e) => {
            if ((e.nativeEvent as SubmitEvent).submitter?.getAttribute("value") !== "confirm" || !rejecting) return;
            perform(rejecting, reasonRef.current?.value.trim() || undefined);
            if (reasonRef.current) reasonRef.current.value = "";
          }}>
          <h2 id="reject-dialog-title" className="text-lg font-semibold leading-snug">
            Reject {optimistic.find((c) => c.id === rejecting?.id)?.name ?? "candidate"}?
          </h2>
          <p id="reject-dialog-desc" className="text-sm leading-relaxed text-ink-muted">
            If automatic emails are on, they will get a polite rejection email after a delay (48 hours by
            default). Moving them back before then cancels it.
          </p>
          <label className="block text-sm">
            <span className="mb-1.5 block font-medium">Reason (internal, optional)</span>
            <textarea ref={reasonRef} rows={3} maxLength={500}
              className="block w-full rounded-xl border border-line bg-surface px-3 py-2 outline-offset-2 focus-visible:outline-2 focus-visible:outline-accent" />
          </label>
          <div className="flex justify-end gap-3 pt-1">
            <button value="cancel" className="min-h-11 cursor-pointer rounded-full border border-line bg-surface px-5 text-sm font-medium transition-colors hover:bg-surface-muted">Cancel</button>
            <button value="confirm" className="min-h-11 cursor-pointer rounded-full bg-danger px-5 text-sm font-medium text-white transition-colors hover:bg-danger-strong">Reject</button>
          </div>
        </form>
      </dialog>

      <dialog ref={interviewDialogRef} onClose={() => { setScheduling(null); setScheduleError(null); }}
        aria-labelledby="interview-dialog-title" aria-describedby="interview-dialog-desc"
        className="mx-4 my-auto w-[calc(100%-2rem)] max-w-lg rounded-3xl border border-line bg-surface p-0 text-ink shadow-pop backdrop:bg-black/40 sm:mx-auto">
        <form ref={interviewFormRef} onSubmit={performInterviewMove} className="space-y-4 p-5 sm:p-6">
          <div>
            <h2 id="interview-dialog-title" className="text-lg font-semibold leading-snug">
              Schedule interview for {optimistic.find((c) => c.id === scheduling?.id)?.name ?? "candidate"}
            </h2>
            <p id="interview-dialog-desc" className="mt-1 text-sm leading-relaxed text-ink-muted">
              Set a date and time so this candidate appears with a scheduled slot on the dashboard, or move them now and schedule later.
            </p>
          </div>
          <div className="grid gap-3 sm:grid-cols-3 text-sm">
            <label className="block"><span className="mb-1 block font-medium">Date</span>
              <input name="date" type="date" className={fieldClass} /></label>
            <label className="block"><span className="mb-1 block font-medium">Start time</span>
              <input name="time" type="time" className={fieldClass} /></label>
            <label className="block"><span className="mb-1 block font-medium">Length</span>
              <select name="minutes" defaultValue="60" className={fieldClass}>
                {[30, 45, 60, 90, 120].map((n) => <option key={n} value={n}>{n} minutes</option>)}
              </select></label>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 text-sm">
            <label className="block"><span className="mb-1 block font-medium">Type</span>
              <select name="mode" defaultValue="in_person" className={fieldClass}>
                <option value="in_person">In person</option>
                <option value="video">Video call</option>
                <option value="phone">Phone call</option>
              </select></label>
            <label className="block"><span className="mb-1 block font-medium">Interviewer (optional)</span>
              <select name="interviewer" defaultValue="" className={fieldClass}>
                <option value="">Not set</option>
                {members.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
              </select></label>
          </div>
          <label className="block text-sm"><span className="mb-1 block font-medium">Location or meeting link (optional)</span>
            <input name="location" maxLength={300} placeholder="Clinic room, address, or meeting URL" className={fieldClass} /></label>
          {scheduleError && <p role="alert" className="text-sm text-red-700 dark:text-red-400">{scheduleError}</p>}
          <div className="flex flex-wrap justify-end gap-2 pt-1">
            <button type="button" onClick={() => setScheduling(null)}
              className="min-h-11 cursor-pointer rounded-full border border-line bg-surface px-4 text-sm font-medium transition-colors hover:bg-surface-muted">
              Cancel
            </button>
            <button type="button" disabled={pending}
              onClick={() => {
                if (!scheduling) return;
                const move = scheduling;
                setScheduling(null);
                interviewFormRef.current?.reset();
                perform(move);
              }}
              className="min-h-11 cursor-pointer rounded-full border border-line bg-surface-muted px-4 text-sm font-medium text-ink transition-colors hover:bg-surface disabled:opacity-50">
              Move without scheduling
            </button>
            <button type="submit" disabled={pending}
              className="min-h-11 cursor-pointer rounded-full bg-accent px-5 text-sm font-medium text-ink-inverse transition-colors hover:bg-accent-strong disabled:opacity-50">
              {pending ? "Saving…" : "Move & schedule"}
            </button>
          </div>
        </form>
      </dialog>
    </>
  );
}

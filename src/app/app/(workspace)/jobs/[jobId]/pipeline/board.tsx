"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useOptimistic, useRef, useState, useTransition, type DragEvent } from "react";
import { STATUS_LABEL, type ShownStatus } from "@/lib/psychometrics/score";
import { scoreTone } from "@/lib/resume/keywords";
import { getBrowserClient } from "@/lib/supabase/browser";
import { scheduleInterview } from "../../../candidates/[candidateId]/interview-actions";
import { waiveQuestionnaire } from "../../../candidates/[candidateId]/psychometric-actions";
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
  /** Must-haves the CV is missing; null when the job sets none or the CV wasn't scored. */
  missing: string[] | null;
  /** Whether the CV text has been read ("pending" = not yet, "empty" = no readable text). */
  cv: "none" | "pending" | "done" | "empty" | "failed";
  /** Psychometric questionnaire state, or null when none was sent or skipped. */
  psy: ShownStatus | null;
};
type Stage = { id: string; name: string; kind: string };
type Member = { id: string; name: string };
type Move = { id: string; from: string; to: string };
type Toast = { tone: "ok" | "error"; text: string; undo?: Move; action?: { href: string; label: string } };

const fieldClass = "block min-h-11 w-full rounded-xl border border-line bg-surface px-3 text-sm text-ink outline-offset-2 focus-visible:outline-2 focus-visible:outline-accent";

/** Stages that end an application: shown as narrow, collapsed columns after the active ones. */
const CLOSED_KINDS = new Set(["rejected", "withdrawn"]);
/** Days in one stage after which a card is flagged as waiting long. */
const STALE_DAYS = 7;
/** Stages a candidate can't enter from an earlier one until the questionnaire is submitted or skipped (DB gate, MC412). */
const GATED_KINDS = new Set(["interview", "offer", "hired"]);
const PSY_TONE: Record<ShownStatus, string> = {
  sent: "bg-sky-100 text-sky-900",
  in_progress: "bg-sky-100 text-sky-900",
  overdue: "bg-amber-100 text-amber-900",
  submitted: "bg-emerald-100 text-emerald-900",
  waived: "bg-surface-muted text-ink",
  cancelled: "bg-surface-muted text-ink",
};

export function Board({ jobId, stages, cards, members, canMove, scored, mustHaves, hasQuestionnaire }: {
  jobId: string;
  stages: Stage[];
  cards: BoardCard[];
  members: Member[];
  canMove: boolean;
  /** The job has requirements or keywords, so CVs get a match score. */
  scored: boolean;
  /** The job marks at least one requirement or keyword as a must-have. */
  mustHaves: boolean;
  /** The job sends a psychometric questionnaire at Assessment (and so gates Interview). */
  hasQuestionnaire: boolean;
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
  const [gating, setGating] = useState<Move | null>(null);
  const [gateError, setGateError] = useState<string | null>(null);
  const gateDialogRef = useRef<HTMLDialogElement>(null);
  const gateReasonRef = useRef<HTMLTextAreaElement>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const interviewDialogRef = useRef<HTMLDialogElement>(null);
  const interviewFormRef = useRef<HTMLFormElement>(null);
  const reasonRef = useRef<HTMLTextAreaElement>(null);
  // Filters and sort are view-only: they never change anyone's stage.
  const [query, setQuery] = useState("");
  const [highOnly, setHighOnly] = useState(false);
  const [allMustHaves, setAllMustHaves] = useState(false);
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [sort, setSort] = useState<"waiting" | "match">("waiting");
  const [openClosed, setOpenClosed] = useState<Set<string>>(new Set());
  // Phones show one stage at a time, picked from the tabs above the board.
  const [phoneStage, setPhoneStage] = useState<string | null>(null);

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

  useEffect(() => {
    if (gating) gateDialogRef.current?.showModal();
    else gateDialogRef.current?.close();
  }, [gating]);

  /** Mirrors the database gate, so HR gets the choice before the move instead of an error after it. */
  function needsQuestionnaire(move: Move) {
    const card = optimistic.find((c) => c.id === move.id);
    const to = stageById.get(move.to)?.kind ?? "";
    const from = stageById.get(move.from)?.kind ?? "";
    if (!card || !GATED_KINDS.has(to) || GATED_KINDS.has(from)) return false;
    if (card.psy === "submitted" || card.psy === "waived") return false;
    return hasQuestionnaire || card.psy === "sent" || card.psy === "in_progress" || card.psy === "overdue";
  }

  function openGate(move: Move) {
    setGateError(null);
    if (gateReasonRef.current) gateReasonRef.current.value = "";
    setGating(move);
  }

  function request(move: Move) {
    if (!canMove || move.from === move.to) return;
    if (needsQuestionnaire(move)) openGate(move);
    else proceed(move);
  }

  /** The skip is saved first (with its reason), then the move carries on as usual. */
  function skipAndMove(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!gating) return;
    const move = gating;
    const reason = gateReasonRef.current?.value.trim() ?? "";
    if (reason.length < 3) {
      setGateError("Say briefly why the questionnaire is being skipped, e.g. “Internal transfer”.");
      gateReasonRef.current?.focus();
      return;
    }
    startTransition(async () => {
      const r = await waiveQuestionnaire({ applicationId: move.id, reason });
      if (!r.ok) {
        setGateError(r.error);
        return;
      }
      setGating(null);
      proceed(move);
    });
  }

  function proceed(move: Move) {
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
        // Someone else's view was out of date (e.g. the questionnaire was just reopened): offer the choice now.
        if (result.code === "needs_questionnaire" && !isUndo) openGate(move);
        else setToast({ tone: "error", text: result.error });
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
        if (moved.code === "needs_questionnaire") {
          setScheduling(null);
          openGate(move);
          return;
        }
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

  const q = query.trim().toLowerCase();
  const filtered = q !== "" || highOnly || allMustHaves || unreadOnly;
  const visible = (c: BoardCard) =>
    (!q || c.name.toLowerCase().includes(q) || c.email.toLowerCase().includes(q)) &&
    (!highOnly || (c.score ?? -1) >= 70) &&
    (!allMustHaves || (c.missing !== null && c.missing.length === 0)) &&
    (!unreadOnly || c.cv === "pending");
  const order = (a: BoardCard, b: BoardCard) =>
    sort === "match" ? (b.score ?? -1) - (a.score ?? -1) : b.daysInStage - a.daysInStage;
  const shown = optimistic.filter(visible);
  const clear = () => { setQuery(""); setHighOnly(false); setAllMustHaves(false); setUnreadOnly(false); };
  const active = stages.filter((s) => !CLOSED_KINDS.has(s.kind));
  const currentPhone = phoneStage && stages.some((s) => s.id === phoneStage) ? phoneStage : active[0]?.id ?? stages[0]?.id;
  const draggingName = dragging ? optimistic.find((c) => c.id === dragging)?.name : undefined;

  const chip = (on: boolean) =>
    `inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-full border px-4 text-sm font-medium outline-offset-2 transition-colors focus-visible:outline-2 focus-visible:outline-accent ${
      on ? "border-transparent bg-accent-soft text-accent-ink dark:text-accent" : "border-line bg-surface text-ink hover:bg-surface-muted"}`;

  return (
    <>
      {/* Toolbar: name filter, view-only filters, sort, and how many are showing. */}
      <div className="mt-5 flex flex-wrap items-center gap-2">
        <label className="relative min-w-0 flex-1 basis-56 sm:max-w-72 sm:flex-none">
          <span className="sr-only">Filter candidates by name or email</span>
          <svg aria-hidden viewBox="0 0 20 20" className="pointer-events-none absolute left-3.5 top-1/2 size-5 -translate-y-1/2 text-ink-muted" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round"><circle cx="9" cy="9" r="5.5" /><path d="m13.5 13.5 3 3" /></svg>
          <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Filter by name"
            className="min-h-11 w-full rounded-full border border-line bg-surface pl-10 pr-4 text-sm text-ink placeholder:text-ink-muted outline-offset-2 focus-visible:outline-2 focus-visible:outline-accent" />
        </label>
        {scored && <button type="button" aria-pressed={highOnly} onClick={() => setHighOnly((v) => !v)} className={chip(highOnly)}>High match (70+)</button>}
        {mustHaves && <button type="button" aria-pressed={allMustHaves} onClick={() => setAllMustHaves((v) => !v)} className={chip(allMustHaves)}>Meets all must-haves</button>}
        {scored && optimistic.some((c) => c.cv === "pending") && (
          <button type="button" aria-pressed={unreadOnly} onClick={() => setUnreadOnly((v) => !v)} className={chip(unreadOnly)}>CV not read yet</button>
        )}
        <label className="inline-flex min-h-11 items-center gap-2 text-sm text-ink-muted sm:ml-auto">
          Sort
          <select value={sort} onChange={(e) => setSort(e.target.value as "waiting" | "match")}
            className="min-h-11 rounded-full border border-line bg-surface px-3 text-sm text-ink outline-offset-2 focus-visible:outline-2 focus-visible:outline-accent">
            <option value="waiting">Longest in stage</option>
            {scored && <option value="match">Highest match</option>}
          </select>
        </label>
      </div>
      <p aria-live="polite" className="mt-2 flex min-h-6 flex-wrap items-center gap-x-3 text-xs text-ink-muted">
        {filtered ? (
          <>
            <span>Showing {shown.length} of {optimistic.length}</span>
            <button type="button" onClick={clear} className="min-h-6 cursor-pointer rounded font-medium text-accent-ink underline underline-offset-2 outline-offset-2 focus-visible:outline-2 focus-visible:outline-accent dark:text-accent">Clear filters</button>
          </>
        ) : scored ? <span>Match scores help you sort — they are not a decision.</span> : null}
      </p>

      <div aria-live="polite" className="min-h-0">
        {toast && (
          <div role={toast.tone === "error" ? "alert" : "status"}
            className={`mb-4 mt-2 flex flex-wrap items-center justify-between gap-3 rounded-2xl border p-3 text-sm ${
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
                <svg aria-hidden viewBox="0 0 20 20" className="size-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><path d="M5 5l10 10M15 5 5 15" /></svg>
              </button>
            </span>
          </div>
        )}
      </div>

      {filtered && shown.length === 0 ? (
        // No results: the filters hide everyone.
        <div className="mt-2 flex flex-col items-center rounded-3xl border border-dashed border-line bg-surface-muted/40 px-5 py-10 text-center">
          <p className="text-sm font-medium">No candidates match these filters</p>
          <p className="mt-1 text-sm text-ink-muted">Try a different name, or clear the filters to see everyone.</p>
          <button type="button" onClick={clear} className="mt-4 inline-flex min-h-11 cursor-pointer items-center rounded-full border border-line bg-surface px-5 text-sm font-medium outline-offset-2 transition-colors hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-accent">Clear filters</button>
        </div>
      ) : (
        <>
          {/* Phones: one stage at a time, chosen here. Tablet and up: every column side by side. */}
          <div role="group" aria-label="Choose a stage" className="-mx-4 mb-3 mt-1 flex gap-2 overflow-x-auto px-4 pb-1 sm:hidden">
            {stages.map((s) => {
              const n = shown.filter((c) => c.stageId === s.id).length;
              const on = s.id === currentPhone;
              return (
                <button key={s.id} type="button" aria-pressed={on} onClick={() => setPhoneStage(s.id)}
                  className={`inline-flex min-h-11 shrink-0 cursor-pointer items-center gap-1.5 rounded-full border px-4 text-sm font-medium outline-offset-2 focus-visible:outline-2 focus-visible:outline-accent ${
                    on ? "border-ink bg-ink text-ink-inverse" : "border-line bg-surface text-ink"}`}>
                  {s.name}<span className="tabular-nums opacity-80">{n}</span>
                </button>
              );
            })}
          </div>

          <div role="region" aria-label="Hiring stages" tabIndex={0} className="relative flex gap-3 outline-offset-4 focus-visible:outline-2 focus-visible:outline-accent sm:-mx-6 sm:snap-x sm:scroll-px-6 sm:overflow-x-auto sm:px-6 sm:pb-4">
            {stages.map((stage) => {
              const all = optimistic.filter((c) => c.stageId === stage.id);
              const column = all.filter(visible).sort(order);
              const closed = CLOSED_KINDS.has(stage.kind);
              const collapsed = closed && !openClosed.has(stage.id);
              const isDrop = dropTarget === stage.id;
              return (
                <section key={stage.id} aria-labelledby={`stage-${stage.id}`}
                  className={`${stage.id === currentPhone ? "flex" : "hidden"} w-full shrink-0 snap-start flex-col rounded-3xl border p-1.5 transition-colors sm:flex ${
                    collapsed ? "sm:w-52 border-dashed bg-surface" : "sm:w-72 bg-surface-muted/70 lg:w-[17.5rem]"} ${
                    isDrop ? "border-accent bg-accent-soft/40 ring-2 ring-accent/30" : collapsed ? "border-line" : "border-transparent"}`}
                  onDragOver={canMove ? (e) => { e.preventDefault(); setDropTarget(stage.id); } : undefined}
                  onDragLeave={canMove ? () => setDropTarget((t) => (t === stage.id ? null : t)) : undefined}
                  onDrop={canMove ? (e) => {
                    e.preventDefault();
                    setDropTarget(null);
                    const id = e.dataTransfer.getData("text/plain");
                    const card = optimistic.find((c) => c.id === id);
                    if (card) request({ id, from: card.stageId, to: stage.id });
                  } : undefined}>
                  <h2 id={`stage-${stage.id}`} className="flex items-center gap-2 px-3 pb-2 pt-2.5 text-sm font-semibold">
                    <span className="truncate">{stage.name}</span>
                    <span className="rounded-full bg-surface px-2 py-0.5 text-xs font-semibold tabular-nums text-ink-muted ring-1 ring-line">
                      {filtered && all.length ? `${column.length} of ${all.length}` : all.length}<span className="sr-only"> candidates</span>
                    </span>
                  </h2>
                  {collapsed ? (
                    <div className="px-3 pb-3">
                      <p className="text-xs leading-relaxed text-ink-muted">Out of the active flow. Drop a card here to move it.</p>
                      {all.length > 0 && (
                        <button type="button" aria-expanded={false} onClick={() => setOpenClosed((o) => new Set(o).add(stage.id))}
                          className="mt-2 inline-flex min-h-11 cursor-pointer items-center rounded-full px-1 text-sm font-medium text-accent-ink underline underline-offset-2 outline-offset-2 focus-visible:outline-2 focus-visible:outline-accent dark:text-accent">
                          Show {all.length === 1 ? "candidate" : `${all.length} candidates`}
                        </button>
                      )}
                    </div>
                  ) : (
                    <ul className="flex min-h-28 flex-1 flex-col gap-2 px-1.5 pb-1.5">
                      {column.length === 0 && !isDrop ? (
                        <li className="flex flex-1 flex-col items-center justify-center gap-1.5 rounded-2xl border border-dashed border-line px-3 py-6 text-center text-xs text-ink-muted">
                          <svg aria-hidden viewBox="0 0 20 20" className="size-5 text-accent" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round"><circle cx="10" cy="7" r="2.75" /><path d="M4.75 16.5c.6-2.9 2.7-4.5 5.25-4.5s4.65 1.6 5.25 4.5" /></svg>
                          {filtered && all.length ? "No one here matches the filters" : "No candidates in this stage"}
                        </li>
                      ) : column.map((card) => (
                        <Card key={card.id} card={card} stages={stages} canMove={canMove} pending={pending}
                          dragging={dragging === card.id} onMove={request}
                          onDragStart={(e) => { e.dataTransfer.setData("text/plain", card.id); e.dataTransfer.effectAllowed = "move"; setDragging(card.id); }}
                          onDragEnd={() => { setDragging(null); setDropTarget(null); }} />
                      ))}
                      {isDrop && dragging && (
                        <li aria-hidden className="grid min-h-16 place-items-center rounded-2xl border-2 border-dashed border-accent bg-surface/70 px-3 text-center text-sm font-medium text-accent-ink dark:text-accent">
                          Drop to move {draggingName ?? "candidate"} to {stage.name}
                        </li>
                      )}
                      {closed && (
                        <li>
                          <button type="button" aria-expanded onClick={() => setOpenClosed((o) => { const n = new Set(o); n.delete(stage.id); return n; })}
                            className="inline-flex min-h-11 cursor-pointer items-center rounded-full px-2 text-sm font-medium text-accent-ink underline underline-offset-2 outline-offset-2 focus-visible:outline-2 focus-visible:outline-accent dark:text-accent">
                            Collapse {stage.name}
                          </button>
                        </li>
                      )}
                    </ul>
                  )}
                </section>
              );
            })}
          </div>
        </>
      )}

      <dialog ref={gateDialogRef} onClose={() => { setGating(null); setGateError(null); }}
        aria-labelledby="gate-dialog-title" aria-describedby="gate-dialog-desc"
        className="mx-4 my-auto w-[calc(100%-2rem)] max-w-md rounded-3xl border border-line bg-surface p-0 text-ink shadow-pop backdrop:bg-black/40 sm:mx-auto">
        {(() => {
          const card = optimistic.find((c) => c.id === gating?.id);
          const to = gating ? stageById.get(gating.to)?.name ?? "the next stage" : "";
          const state = card?.psy;
          return (
            <form onSubmit={skipAndMove} noValidate className="space-y-4 p-5 sm:p-6">
              <h2 id="gate-dialog-title" className="text-lg font-semibold leading-snug">
                {card?.name ?? "This candidate"} hasn&apos;t finished the questionnaire
              </h2>
              <p id="gate-dialog-desc" className="text-sm leading-relaxed text-ink-muted">
                {state === "sent" || state === "in_progress" || state === "overdue"
                  ? `Their psychometric questionnaire is ${STATUS_LABEL[state].toLowerCase()}. `
                  : "This job asks candidates to answer a psychometric questionnaire at the Assessment stage, and none has been submitted yet. "}
                They need to submit it before moving to {to}. You can wait, or skip it for this candidate.
              </p>
              <div>
                <label htmlFor="gate-reason" className="mb-1.5 block text-sm font-medium">Reason for skipping</label>
                <textarea id="gate-reason" ref={gateReasonRef} rows={3} maxLength={500} required
                  aria-invalid={gateError ? true : undefined} aria-describedby={gateError ? "gate-hint gate-error" : "gate-hint"}
                  className="block w-full rounded-xl border border-line bg-surface px-3 py-2 text-base outline-offset-2 focus-visible:outline-2 focus-visible:outline-accent aria-[invalid=true]:border-red-700 sm:text-sm" />
                <p id="gate-hint" className="mt-1 text-xs text-ink-muted">Saved in the audit log, e.g. &ldquo;Internal transfer, assessed last year&rdquo;.</p>
                {gateError && <p id="gate-error" role="alert" className="mt-1.5 text-sm text-red-700">{gateError}</p>}
              </div>
              <div className="flex flex-wrap justify-end gap-2 pt-1">
                <button type="button" onClick={() => setGating(null)}
                  className="min-h-11 cursor-pointer rounded-full border border-line bg-surface px-5 text-sm font-medium transition-colors hover:bg-surface-muted">
                  Keep in current stage
                </button>
                <button type="submit" disabled={pending}
                  className="min-h-11 cursor-pointer rounded-full bg-ink px-5 text-sm font-medium text-ink-inverse transition-opacity disabled:opacity-50">
                  {pending ? "Saving…" : `Skip and move to ${to}`}
                </button>
              </div>
            </form>
          );
        })()}
      </dialog>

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

/** One candidate: name and match, must-haves, how long they've waited, and a Move to control. */
function Card({ card, stages, canMove, pending, dragging, onMove, onDragStart, onDragEnd }: {
  card: BoardCard;
  stages: Stage[];
  canMove: boolean;
  pending: boolean;
  dragging: boolean;
  onMove: (move: Move) => void;
  onDragStart: (e: DragEvent<HTMLLIElement>) => void;
  onDragEnd: () => void;
}) {
  const stale = card.daysInStage >= STALE_DAYS;
  return (
    <li draggable={canMove} onDragStart={onDragStart} onDragEnd={onDragEnd}
      className={`rounded-2xl border border-line bg-surface p-3.5 shadow-card transition-[box-shadow,transform] motion-reduce:transition-none ${
        canMove ? "cursor-grab active:cursor-grabbing" : ""} ${dragging ? "-rotate-1 opacity-80 shadow-pop" : "hover:shadow-md"}`}>
      <div className="flex items-start justify-between gap-2">
        <Link href={`/app/candidates/${card.candidateId}#application-${card.id}`}
          className="rounded text-sm font-medium leading-snug text-ink outline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-accent">
          {card.name}
        </Link>
        {card.score !== null && (
          <span title="Match with the job requirements — a sorting aid, not a decision" className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold tabular-nums ${scoreTone(card.score)}`}>
            <span className="sr-only">Match </span>{card.score}%
          </span>
        )}
      </div>
      <p className={`mt-1 text-xs ${stale ? "font-medium text-amber-800 dark:text-amber-300" : "text-ink-muted"}`}>
        {card.daysInStage === 0 ? "In stage since today" : `In stage ${card.daysInStage} ${card.daysInStage === 1 ? "day" : "days"}`}
        <span className="font-normal text-ink-muted"> · applied {card.applied}</span>
      </p>
      {(card.missing !== null || card.cv === "pending" || card.cv === "empty" || (card.psy && card.psy !== "cancelled")) && (
        <p className="mt-2 flex flex-wrap gap-1.5">
          {card.psy && card.psy !== "cancelled" && (
            <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${PSY_TONE[card.psy]}`}>
              Questionnaire: {STATUS_LABEL[card.psy].toLowerCase()}
            </span>
          )}
          {card.missing !== null && (card.missing.length === 0
            ? <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-semibold text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200">All must-haves met</span>
            : <span title={`Missing: ${card.missing.join(", ")}`} className="max-w-full truncate rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-900 dark:bg-amber-950 dark:text-amber-200">
                Missing {card.missing.length}: {card.missing.join(", ")}
              </span>)}
          {card.cv === "pending" && <span className="rounded-full bg-surface-muted px-2 py-0.5 text-xs font-semibold text-ink">CV not read yet</span>}
          {card.cv === "empty" && <span className="rounded-full bg-surface-muted px-2 py-0.5 text-xs font-semibold text-ink">No readable CV text</span>}
        </p>
      )}
      {canMove && (
        // Keyboard and touch alternative to dragging.
        <label className="mt-3 block">
          <span className="sr-only">Move {card.name} to</span>
          <select value={card.stageId} disabled={pending}
            onChange={(e) => onMove({ id: card.id, from: card.stageId, to: e.target.value })}
            className="min-h-11 w-full cursor-pointer rounded-full border border-line bg-surface px-3.5 text-sm font-medium text-ink outline-offset-2 transition-colors hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-50">
            {stages.map((s) => (
              <option key={s.id} value={s.id}>{s.id === card.stageId ? `In ${s.name} · Move to…` : `Move to ${s.name}`}</option>
            ))}
          </select>
        </label>
      )}
    </li>
  );
}

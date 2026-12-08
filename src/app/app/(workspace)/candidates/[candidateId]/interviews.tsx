"use client";

import { useId, useState, useTransition } from "react";
import { cancelInterview, scheduleInterview } from "./interview-actions";

export type InterviewView = {
  id: string;
  whenLabel: string;
  mode: "in_person" | "video" | "phone";
  location: string | null;
  interviewerName: string | null;
  status: "scheduled" | "completed" | "cancelled" | "no_show";
};

const MODE: Record<InterviewView["mode"], string> = { in_person: "In person", video: "Video call", phone: "Phone call" };
const STATUS: Record<InterviewView["status"], string> = { scheduled: "Scheduled", completed: "Completed", cancelled: "Cancelled", no_show: "No-show" };
const field = "block min-h-11 w-full rounded-xl border border-line bg-surface px-3 text-sm outline-offset-2 focus-visible:outline-2 focus-visible:outline-accent";

export function Interviews({ applicationId, interviews, members, canSchedule }: {
  applicationId: string;
  interviews: InterviewView[];
  members: { id: string; name: string }[];
  canSchedule: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const uid = useId();

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const get = (k: string) => String(f.get(k) ?? "");
    setError(null);
    start(async () => {
      const r = await scheduleInterview({
        applicationId, date: get("date"), time: get("time"), minutes: Number(get("minutes")),
        mode: get("mode") as InterviewView["mode"], location: get("location") || undefined,
        interviewerId: get("interviewer") || undefined,
      });
      if (r.ok) setOpen(false);
      else setError(r.error);
    });
  }

  return (
    <div className="space-y-3 text-sm">
      {interviews.length === 0 && <p className="text-ink-muted">No interviews yet.</p>}
      <ul className="space-y-2">
        {interviews.map((i) => (
          <li key={i.id} className="flex flex-wrap items-start justify-between gap-2 rounded-2xl border border-line bg-surface p-3">
            <div className="min-w-0">
              <p className="font-medium tabular-nums">{i.whenLabel}</p>
              <p className="text-xs text-ink-muted">
                {MODE[i.mode]}{i.location ? ` · ${i.location}` : ""}{i.interviewerName ? ` · with ${i.interviewerName}` : ""}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <span className="rounded-full bg-surface-muted px-2.5 py-0.5 text-xs font-semibold">{STATUS[i.status]}</span>
              {canSchedule && i.status === "scheduled" && (
                <button type="button" disabled={pending} aria-disabled={pending}
                  className="min-h-11 rounded-full px-3 text-xs underline disabled:opacity-50"
                  onClick={() => start(async () => { const r = await cancelInterview({ interviewId: i.id }); if (!r.ok) setError(r.error); })}>
                  Cancel interview
                </button>
              )}
            </div>
          </li>
        ))}
      </ul>

      {canSchedule && !open && (
        <button type="button" onClick={() => setOpen(true)}
          className="min-h-11 rounded-full bg-ink px-5 font-medium text-ink-inverse outline-offset-2 focus-visible:outline-2 focus-visible:outline-accent">
          Schedule interview
        </button>
      )}
      {error && !open && <p role="alert" className="text-red-700 dark:text-red-400">{error}</p>}

      {canSchedule && open && (
        <form onSubmit={submit} className="space-y-3 rounded-2xl border border-line bg-surface-muted/50 p-4">
          <div className="grid gap-3 sm:grid-cols-3">
            <label className="block"><span className="mb-1 block font-medium">Date</span>
              <input name="date" type="date" required className={field} aria-describedby={`${uid}-tz`} /></label>
            <label className="block"><span className="mb-1 block font-medium">Start time</span>
              <input name="time" type="time" required className={field} /></label>
            <label className="block"><span className="mb-1 block font-medium">Length</span>
              <select name="minutes" defaultValue="60" className={field}>
                {[30, 45, 60, 90, 120].map((n) => <option key={n} value={n}>{n} minutes</option>)}
              </select></label>
          </div>
          <p id={`${uid}-tz`} className="text-xs text-ink-muted">Times use your organisation&apos;s time zone.</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block"><span className="mb-1 block font-medium">Type</span>
              <select name="mode" defaultValue="in_person" className={field}>
                <option value="in_person">In person</option><option value="video">Video call</option><option value="phone">Phone call</option>
              </select></label>
            <label className="block"><span className="mb-1 block font-medium">Interviewer (optional)</span>
              <select name="interviewer" defaultValue="" className={field}>
                <option value="">Not set</option>
                {members.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
              </select></label>
          </div>
          <label className="block"><span className="mb-1 block font-medium">Location or meeting link (optional)</span>
            <input name="location" maxLength={300} className={field} /></label>
          {error && <p role="alert" className="text-red-700 dark:text-red-400">{error}</p>}
          <div className="flex gap-2">
            <button disabled={pending} aria-disabled={pending}
              className="min-h-11 rounded-full bg-ink px-5 font-medium text-ink-inverse disabled:opacity-50">
              {pending ? "Saving…" : "Save interview"}
            </button>
            <button type="button" onClick={() => { setOpen(false); setError(null); }}
              className="min-h-11 rounded-full border border-line bg-surface px-5">Cancel</button>
          </div>
        </form>
      )}
    </div>
  );
}

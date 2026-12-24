import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { isHr, requireMembership } from "@/lib/auth/membership";
import { formatDate } from "@/lib/dates";
import { readSnapshot } from "@/lib/psychometrics/score";
import { createClient } from "@/lib/supabase/server";
import { Badge } from "@/components/ui/badge";
import { EmptyState, ListSkeleton } from "@/components/ui/states";

export default function PsychometricsPage() {
  return (
    <main className="max-w-4xl">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[28px] font-medium leading-tight tracking-tight">Psychometric questionnaires</h1>
          <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-ink-muted">
            Agree/disagree statements candidates answer at the Assessment stage, before an interview. Pick one per job on
            the job&apos;s page. Results help you prepare interview questions — they are not a pass mark or a decision.
          </p>
        </div>
        <Link href="/app/settings/psychometrics/new"
          className="inline-flex min-h-11 shrink-0 items-center rounded-full bg-accent px-5 text-sm font-medium text-ink-inverse outline-offset-2 transition-colors hover:bg-accent-strong focus-visible:outline-2 focus-visible:outline-accent">
          New questionnaire
        </Link>
      </div>
      <Suspense fallback={<div className="mt-6"><ListSkeleton /></div>}>
        <Tests />
      </Suspense>
    </main>
  );
}

async function Tests() {
  const m = await requireMembership();
  if (!isHr(m)) redirect("/app");
  const supabase = await createClient();
  const [tests, jobs] = await Promise.all([
    supabase.from("psychometric_tests").select("id, name, questions, due_days, archived_at, updated_at")
      .eq("org_id", m.orgId).order("archived_at", { nullsFirst: true }).order("name"),
    supabase.from("jobs").select("id, title, psychometric_test_id").eq("org_id", m.orgId).not("psychometric_test_id", "is", null),
  ]);
  if (tests.error) throw tests.error;
  if (jobs.error) throw jobs.error;

  if (!tests.data.length) {
    return (
      <div className="mt-6">
        <EmptyState
          title="No questionnaires yet"
          description="Create one, then pick it on a job so candidates answer it before their interview."
          actionHref="/app/settings/psychometrics/new"
          actionLabel="New questionnaire"
        />
      </div>
    );
  }

  const usedBy = (id: string) => jobs.data.filter((j) => j.psychometric_test_id === id);
  return (
    <ul className="mt-6 divide-y divide-line overflow-hidden rounded-3xl border border-line bg-surface shadow-card">
      {tests.data.map((t) => {
        const questions = readSnapshot({ questions: t.questions }).questions;
        const traits = [...new Set(questions.map((q) => q.trait.trim() || "General"))];
        const jobsUsing = usedBy(t.id);
        return (
          <li key={t.id} className="flex flex-wrap items-start justify-between gap-3 p-5 sm:p-6">
            <div className="min-w-0 flex-1">
              <h2 className="flex flex-wrap items-center gap-2 text-base font-medium">
                <Link href={`/app/settings/psychometrics/${t.id}`} className="rounded underline-offset-4 outline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-accent">
                  {t.name}
                </Link>
                {t.archived_at && <Badge>Archived</Badge>}
              </h2>
              <p className="mt-1 text-sm text-ink-muted">
                {questions.length} {questions.length === 1 ? "statement" : "statements"} · {t.due_days} {t.due_days === 1 ? "day" : "days"} to answer · updated {formatDate(t.updated_at, m.orgTimezone)}
              </p>
              {traits.length > 0 && <p className="mt-1 text-sm text-ink">Traits: {traits.join(", ")}</p>}
              <p className="mt-1 text-sm text-ink-muted">
                {jobsUsing.length === 0 ? "Not used by any job" : <>Used by {jobsUsing.map((j, i) => (
                  <span key={j.id}>{i > 0 && ", "}<Link href={`/app/jobs/${j.id}`} className="font-medium text-accent-ink underline underline-offset-2">{j.title}</Link></span>
                ))}</>}
              </p>
            </div>
            <Link href={`/app/settings/psychometrics/${t.id}`}
              className="inline-flex min-h-11 shrink-0 items-center rounded-full border border-line bg-surface px-4 text-sm font-medium outline-offset-2 transition-colors hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-accent">
              Edit<span className="sr-only"> {t.name}</span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

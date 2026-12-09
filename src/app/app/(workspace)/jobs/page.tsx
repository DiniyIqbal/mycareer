import { Suspense } from "react";
import Link from "next/link";
import { isHr, requireMembership } from "@/lib/auth/membership";
import { formatDate } from "@/lib/dates";
import type { JobStatus } from "@/lib/jobs/schema";
import { createClient } from "@/lib/supabase/server";
import { EmptyState, ListSkeleton } from "@/components/ui/states";
import { StatusBadge } from "./status-panel";

const TABS = [
  { key: "active", label: "Active", statuses: ["draft", "published", "closed"] },
  { key: "archived", label: "Archived", statuses: ["archived"] },
] as const;

export default function JobsPage(props: PageProps<"/app/jobs">) {
  return (
    <Suspense fallback={<ListSkeleton />}>
      <Jobs searchParams={props.searchParams} />
    </Suspense>
  );
}

async function Jobs(props: Pick<PageProps<"/app/jobs">, "searchParams">) {
  const m = await requireMembership();
  const { tab: tabParam } = await props.searchParams;
  const tab = TABS.find((t) => t.key === tabParam) ?? TABS[0];

  const supabase = await createClient();
  const { data: jobs, error } = await supabase
    .from("jobs")
    .select("id, title, status, location, updated_at, closes_at, departments(name), applications(count)")
    .eq("org_id", m.orgId)
    .in("status", [...tab.statuses])
    .order("updated_at", { ascending: false });
  if (error) throw error;

  return (
    <main>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-[28px] font-medium leading-tight tracking-tight sm:text-3xl">Jobs</h1>
        {isHr(m) && (
          <Link href="/app/jobs/new"
            className="inline-flex min-h-11 items-center rounded-full bg-accent px-5 text-sm font-medium text-ink-inverse transition-colors hover:bg-accent-strong">
            New job
          </Link>
        )}
      </div>

      <nav aria-label="Job status" className="mb-6 inline-flex rounded-full border border-line bg-surface p-1">
        {TABS.map((t) => (
          <Link key={t.key} href={t.key === "active" ? "/app/jobs" : `/app/jobs?tab=${t.key}`}
            aria-current={t.key === tab.key ? "page" : undefined}
            className="inline-flex min-h-11 items-center rounded-full px-4 text-sm font-medium text-ink-muted transition-colors hover:text-ink aria-[current=page]:bg-ink aria-[current=page]:text-ink-inverse">
            {t.label}
          </Link>
        ))}
      </nav>

      {jobs.length === 0 ? (
        <EmptyState
          title={tab.key === "active" ? "No active jobs" : "No archived jobs"}
          description={
            tab.key === "active"
              ? isHr(m)
                ? "Create your first job to start receiving applications."
                : "No jobs are assigned to you yet."
              : "Jobs you archive later will appear here."
          }
          actionHref={tab.key === "active" && isHr(m) ? "/app/jobs/new" : undefined}
          actionLabel={tab.key === "active" && isHr(m) ? "Create first job" : undefined}
        />
      ) : (
        <ul className="divide-y divide-line overflow-hidden rounded-3xl border border-line bg-surface shadow-card">
          {jobs.map((job) => {
            const applicants = (job.applications as unknown as { count: number }[])[0]?.count ?? 0;
            const department = (job.departments as unknown as { name: string } | null)?.name;
            return (
              <li key={job.id}>
                <Link href={`/app/jobs/${job.id}`}
                  className="flex min-h-16 flex-wrap items-center justify-between gap-3 px-5 py-4 transition-colors hover:bg-surface-muted/50 sm:px-6">
                  <div className="min-w-0">
                    <p className="truncate font-medium text-ink">{job.title}</p>
                    <p className="mt-0.5 text-sm text-ink-muted">
                      {[department, job.location, job.closes_at && `Closes ${formatDate(job.closes_at, m.orgTimezone)}`]
                        .filter(Boolean).join(" · ") || "—"}
                    </p>
                  </div>
                  <div className="flex items-center gap-4 text-sm">
                    <span className="tabular-nums text-ink-muted">{applicants} {applicants === 1 ? "applicant" : "applicants"}</span>
                    <StatusBadge status={job.status as JobStatus} />
                  </div>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </main>
  );
}

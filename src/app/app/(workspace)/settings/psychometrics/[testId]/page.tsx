import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { isHr, requireMembership } from "@/lib/auth/membership";
import { readSnapshot } from "@/lib/psychometrics/score";
import { createClient } from "@/lib/supabase/server";
import { TestEditor, type EditableTest } from "../test-editor";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Props = PageProps<"/app/settings/psychometrics/[testId]">;

export default function TestPage(props: Props) {
  return (
    <main className="max-w-4xl">
      <nav aria-label="Breadcrumb" className="text-sm text-ink-muted">
        <Link href="/app/settings/psychometrics" className="inline-flex min-h-11 items-center gap-1.5 rounded underline-offset-2 hover:text-ink hover:underline focus-visible:outline-2 focus-visible:outline-accent">
          <svg aria-hidden viewBox="0 0 20 20" className="size-5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d="M12 5 7 10l5 5" /></svg>
          All questionnaires
        </Link>
      </nav>
      <Suspense fallback={<EditorSkeleton />}>
        <Editor params={props.params} />
      </Suspense>
    </main>
  );
}

async function Editor({ params }: Pick<Props, "params">) {
  const { testId } = await params;
  const m = await requireMembership();
  if (!isHr(m)) redirect("/app");

  if (testId === "new") {
    const blank: EditableTest = { id: null, name: "", name_ms: "", intro_en: "", intro_ms: "", due_days: 7, archived: false, questions: [], sent: 0, jobs: [] };
    return <TestEditor test={blank} />;
  }
  if (!UUID.test(testId)) notFound();

  const supabase = await createClient();
  const [test, sent, jobs] = await Promise.all([
    supabase.from("psychometric_tests").select("id, name, name_ms, intro_en, intro_ms, due_days, archived_at, questions")
      .eq("id", testId).eq("org_id", m.orgId).maybeSingle(),
    supabase.from("psychometric_assignments").select("id", { count: "exact", head: true }).eq("org_id", m.orgId).eq("test_id", testId),
    supabase.from("jobs").select("id, title").eq("org_id", m.orgId).eq("psychometric_test_id", testId),
  ]);
  if (test.error) throw test.error;
  if (!test.data) notFound();
  const t = test.data;
  return (
    <TestEditor test={{
      id: t.id, name: t.name, name_ms: t.name_ms ?? "", intro_en: t.intro_en, intro_ms: t.intro_ms ?? "",
      due_days: t.due_days, archived: !!t.archived_at,
      questions: readSnapshot({ questions: t.questions }).questions.map((q) => ({ ...q, text_ms: q.text_ms ?? "" })),
      sent: sent.count ?? 0, jobs: jobs.data ?? [],
    }} />
  );
}

function EditorSkeleton() {
  return (
    <div role="status" aria-busy="true" className="mt-2 animate-pulse space-y-4">
      <span className="sr-only">Loading questionnaire…</span>
      <div className="h-9 w-80 max-w-full rounded-full bg-surface-muted" />
      <div className="h-48 rounded-3xl border border-line bg-surface" />
      <div className="h-64 rounded-3xl border border-line bg-surface" />
    </div>
  );
}

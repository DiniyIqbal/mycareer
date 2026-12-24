import "server-only";
import { cleanAnswers, readSnapshot, type Answers, type Snapshot } from "@/lib/psychometrics/score";
import { createAdminClient } from "@/lib/supabase/admin";

export type PortalQuestionnaire = {
  id: string;
  applicationId: string;
  jobTitle: string;
  status: string;
  dueAt: string;
  submittedAt: string | null;
  snapshot: Snapshot;
  answers: Answers;
  /** Open and before the due date: the candidate can still save and submit. */
  editable: boolean;
};

/**
 * A questionnaire the signed-in candidate may answer: it must belong to one of
 * their own applications in this organisation. Uses the service role (the
 * candidate has no database account), so the ownership check here is the gate.
 */
export async function loadOwnQuestionnaire(orgId: string, email: string, assignmentId: string): Promise<PortalQuestionnaire | null> {
  const db = createAdminClient();
  const { data } = await db
    .from("psychometric_assignments")
    .select("id, application_id, status, due_at, submitted_at, snapshot, answers, applications!inner(candidates!inner(email), jobs(title))")
    .eq("id", assignmentId)
    .eq("org_id", orgId)
    .eq("applications.candidates.email", email)
    .maybeSingle();
  if (!data || data.status === "waived" || data.status === "cancelled") return null;
  const app = data.applications as unknown as { jobs: { title: string } | null };
  const snapshot = readSnapshot(data.snapshot);
  const open = data.status === "sent" || data.status === "in_progress";
  return {
    id: data.id,
    applicationId: data.application_id,
    jobTitle: app.jobs?.title ?? "",
    status: data.status,
    dueAt: data.due_at,
    submittedAt: data.submitted_at,
    snapshot,
    answers: cleanAnswers(snapshot.questions, data.answers),
    editable: open && Date.parse(data.due_at) >= Date.now(),
  };
}

/**
 * Saves answers (and submits when `submit`), only while the questionnaire is
 * open and not past due. The status guard in the update stops a double submit
 * or a save racing an HR skip.
 */
export async function saveOwnAnswers(q: PortalQuestionnaire, answers: Answers, submit: boolean): Promise<"ok" | "closed" | "error"> {
  if (!q.editable) return "closed";
  const now = new Date().toISOString();
  const { data, error } = await createAdminClient()
    .from("psychometric_assignments")
    .update({
      answers,
      ...(submit ? { status: "submitted", submitted_at: now } : { status: "in_progress" }),
      ...(q.status === "sent" ? { started_at: now } : {}),
    })
    .eq("id", q.id)
    .in("status", ["sent", "in_progress"])
    .gte("due_at", now)
    .select("id");
  if (error) {
    console.error("[portal] questionnaire save failed:", error);
    return "error";
  }
  return data?.length ? "ok" : "closed";
}

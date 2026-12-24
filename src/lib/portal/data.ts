import "server-only";
import { cleanAnswers, progress, readSnapshot } from "@/lib/psychometrics/score";
import { createAdminClient } from "@/lib/supabase/admin";

/** How long a rejection stays hidden: HR's undo window (default rejection delay). */
const REJECTION_HOLD_MS = 48 * 3600_000;

export type PortalApplication = {
  id: string;
  jobId: string;
  jobTitle: string;
  submittedAt: string;
  stageKind: string;
  stagePublicLabel: string;
  shownSince: string;
  closed: boolean;
  resumeName: string | null;
  emails: { subject: string; sentAt: string }[];
  interviews: { scheduledAt: string; mode: string; location: string | null }[];
  /** Psychometric questionnaire to answer (or already submitted). Skipped or cancelled ones are not shown. */
  questionnaire: {
    id: string; name: string; nameMs: string | null; status: string; dueAt: string; submittedAt: string | null;
    answered: number; total: number;
  } | null;
};

/**
 * What a candidate may see about their own applications: candidate-facing
 * stage names, emails actually sent to them, their resume's file name. No
 * notes, reasons, history actors or anything HR-internal.
 */
export async function loadPortal(orgId: string, email: string): Promise<{
  candidateId: string | null;
  applications: PortalApplication[];
  poolSince: string | null;
}> {
  const db = createAdminClient();
  const { data: candidate } = await db.from("candidates").select("id").eq("org_id", orgId).eq("email", email).maybeSingle();
  if (!candidate) return { candidateId: null, applications: [], poolSince: null };

  const { data: apps, error } = await db
    .from("applications")
    .select(`id, job_id, submitted_at, stage_changed_at,
             jobs(title), pipeline_stages(kind, public_label, is_terminal),
             candidate_files(original_name),
             messages(subject, status, sent_at, template_key),
             interviews(scheduled_at, ends_at, mode, location, status),
             psychometric_assignments(id, status, due_at, submitted_at, snapshot, answers)`)
    .eq("org_id", orgId)
    .eq("candidate_id", candidate.id)
    .order("submitted_at", { ascending: false });
  if (error) throw error;

  const [{ data: stages }, { data: pool }] = await Promise.all([
    db.from("pipeline_stages").select("kind, public_label").eq("org_id", orgId),
    db.from("consent_records").select("given_at").eq("candidate_id", candidate.id).eq("purpose", "talent_pool")
      .is("withdrawn_at", null).order("given_at", { ascending: false }).limit(1),
  ]);
  const underReview = stages?.find((s) => s.kind === "under_review")?.public_label ?? "Under review";

  return {
    candidateId: candidate.id,
    poolSince: pool?.[0]?.given_at ?? null,
    applications: (apps ?? []).map((a) => {
      const stage = a.pipeline_stages as unknown as { kind: string; public_label: string; is_terminal: boolean };
      const msgs = (a.messages ?? []) as { subject: string | null; status: string; sent_at: string | null; template_key: string | null }[];
      const rawInterviews = (a.interviews ?? []) as { scheduled_at: string; ends_at: string; mode: string; location: string | null; status: string }[];
      // A rejection is shown only once its email has gone out (or the undo
      // window has passed), so HR can still take back a mistaken move.
      const rejectionPending = stage.kind === "rejected"
        && !msgs.some((m) => m.template_key === "rejected" && m.status === "sent")
        && Date.now() - Date.parse(a.stage_changed_at) < REJECTION_HOLD_MS;
      type RawPsy = { id: string; status: string; due_at: string; submitted_at: string | null; snapshot: unknown; answers: unknown };
      const rawPsy = a.psychometric_assignments as unknown as RawPsy | RawPsy[] | null;
      const psy = Array.isArray(rawPsy) ? rawPsy[0] : rawPsy;
      // Hidden while a rejection is held back (it would give the rejection away), and once skipped or closed.
      const showPsy = psy && !rejectionPending && !["waived", "cancelled"].includes(psy.status);
      const snap = showPsy ? readSnapshot(psy.snapshot) : null;
      return {
        id: a.id,
        jobId: a.job_id,
        jobTitle: (a.jobs as unknown as { title: string } | null)?.title ?? "",
        submittedAt: a.submitted_at,
        stageKind: rejectionPending ? "under_review" : stage.kind,
        stagePublicLabel: rejectionPending ? underReview : stage.public_label,
        shownSince: a.stage_changed_at,
        // While a rejection is hidden the application must also act open,
        // or refusing a withdrawal would give it away.
        closed: rejectionPending ? false : stage.is_terminal,
        resumeName: (a.candidate_files as unknown as { original_name: string } | null)?.original_name ?? null,
        emails: msgs
          .filter((m) => m.status === "sent" && m.sent_at)
          .sort((x, y) => Date.parse(y.sent_at!) - Date.parse(x.sent_at!))
          .map((m) => ({ subject: m.subject ?? "", sentAt: m.sent_at! })),
        interviews: rawInterviews
          .filter((i) => i.status === "scheduled" && Date.parse(i.ends_at) >= Date.now())
          .sort((x, y) => Date.parse(x.scheduled_at) - Date.parse(y.scheduled_at))
          .map((i) => ({ scheduledAt: i.scheduled_at, mode: i.mode, location: i.location })),
        questionnaire: showPsy && snap ? {
          id: psy.id, name: snap.name, nameMs: snap.name_ms, status: psy.status, dueAt: psy.due_at, submittedAt: psy.submitted_at,
          ...progress(snap.questions, cleanAnswers(snap.questions, psy.answers)),
        } : null,
      };
    }),
  };
}

"use server";

import { z } from "zod";
import { dict, isLang, type Lang } from "@/lib/i18n/careers";
import { notifyUsers } from "@/lib/notify";
import { loadOwnQuestionnaire, saveOwnAnswers } from "@/lib/portal/questionnaire";
import { getPortalSession } from "@/lib/portal/session";
import { cleanAnswers, progress } from "@/lib/psychometrics/score";
import { allow, HOUR } from "@/lib/rate-limit";
import { createAdminClient } from "@/lib/supabase/admin";

export type AnswerState =
  | { status: "idle" }
  | { status: "saved"; message: string }
  | { status: "submitted" }
  /** missing: ids of statements still unanswered (on submit). */
  | { status: "error"; message: string; missing?: string[] };

const input = z.object({
  lang: z.string(),
  orgSlug: z.string().max(80),
  assignmentId: z.uuid(),
  answers: z.record(z.string().max(64), z.number().int().min(1).max(5)),
  submit: z.boolean(),
});

/** Save (draft) or submit the candidate's answers to their own questionnaire. */
export async function answerQuestionnaire(raw: z.input<typeof input>): Promise<AnswerState> {
  const parsed = input.safeParse(raw);
  const lang: Lang = parsed.success && isLang(parsed.data.lang) ? parsed.data.lang : "en";
  const t = dict(lang);
  if (!parsed.success) return { status: "error", message: t.psy.errGeneric };
  const { orgSlug, assignmentId, submit } = parsed.data;

  const session = await getPortalSession(orgSlug);
  if (!session) return { status: "error", message: t.portal.errSession };
  if (!(await allow("portal:psy", session.email, 120, HOUR))) return { status: "error", message: t.portal.errRate };

  const q = await loadOwnQuestionnaire(session.orgId, session.email, assignmentId);
  if (!q || !q.editable) return { status: "error", message: t.psy.errClosed };

  // Merge with what was saved before, keeping only valid answers to these statements.
  const answers = cleanAnswers(q.snapshot.questions, { ...q.answers, ...parsed.data.answers });
  if (submit) {
    const { complete } = progress(q.snapshot.questions, answers);
    if (!complete) {
      const missing = q.snapshot.questions.filter((x) => answers[x.id] === undefined).map((x) => x.id);
      // Keep what they did answer, then point them at what's left.
      await saveOwnAnswers(q, answers, false);
      return { status: "error", message: t.psy.errMissing(missing.length), missing };
    }
  }

  const saved = await saveOwnAnswers(q, answers, submit);
  if (saved === "closed") return { status: "error", message: t.psy.errClosed };
  if (saved === "error") return { status: "error", message: t.psy.errGeneric };
  if (!submit) return { status: "saved", message: t.psy.saved };

  // Tell whoever sent it (or HR, if it was sent automatically by no one in particular).
  const db = createAdminClient();
  const { data: info } = await db.from("psychometric_assignments")
    .select("sent_by, test_name, applications(candidate_id, job_id, candidates(full_name), jobs(title))")
    .eq("id", q.id).maybeSingle();
  const app = info?.applications as unknown as { candidate_id: string; job_id: string; candidates: { full_name: string } | null; jobs: { title: string } | null } | null;
  let recipients = info?.sent_by ? [info.sent_by] : [];
  if (!recipients.length) {
    const { data: hr } = await db.from("members").select("user_id").eq("org_id", session.orgId).in("role", ["admin", "recruiter"]);
    recipients = (hr ?? []).map((x) => x.user_id);
  }
  await notifyUsers({
    orgId: session.orgId, userIds: recipients, kind: "questionnaire_submitted",
    payload: { candidate_id: app?.candidate_id, application_id: q.applicationId, candidate_name: app?.candidates?.full_name ?? "",
      job_title: app?.jobs?.title ?? q.jobTitle, test_name: info?.test_name ?? "" },
    push: { title: "Questionnaire submitted", body: `A candidate for ${app?.jobs?.title ?? q.jobTitle} submitted their questionnaire.` },
  });
  return { status: "submitted" };
}

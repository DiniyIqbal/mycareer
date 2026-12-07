"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { normalizePhone } from "@/lib/applications/validate";
import { writeAudit } from "@/lib/audit";
import { isHr, requireMembership, type Membership } from "@/lib/auth/membership";
import { sendEmail } from "@/lib/email";
import { publicEnv } from "@/lib/env";
import { careersHref, dateLocale, dict, type Lang } from "@/lib/i18n/careers";
import { addDays } from "@/lib/privacy/dates";
import { buildCandidateExport } from "@/lib/privacy/export";
import { EXPORT_LINK_DAYS } from "@/lib/privacy/requests";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { newToken } from "@/lib/tokens";

export type HandleResult = { ok: true; message: string } | { ok: false; error: string };

type OpenRequest = { id: string; org_id: string; email: string; kind: string; candidate_id: string | null; locale: Lang };

/** HR-only, and the request must be open (verified, not yet handled). RLS scopes it to the org. */
async function loadOpen(requestId: string, kind?: string): Promise<{ m: Membership; req: OpenRequest } | HandleResult> {
  const m = await requireMembership();
  if (!isHr(m)) return { ok: false, error: "Only recruiters and admins can handle data requests." };
  if (!z.uuid().safeParse(requestId).success) return { ok: false, error: "Invalid request." };
  const supabase = await createClient();
  const { data: req } = await supabase.from("data_requests").select("id, org_id, email, kind, candidate_id, status, locale")
    .eq("id", requestId).eq("org_id", m.orgId).maybeSingle();
  if (!req) return { ok: false, error: "This request no longer exists." };
  if (req.status !== "open") return { ok: false, error: "This request has already been handled." };
  if (kind && req.kind !== kind) return { ok: false, error: "That action does not fit this request." };
  return { m, req: { ...req, locale: req.locale === "ms" ? "ms" : "en" } };
}

/** Emails the candidate in the language they made the request in. */
async function tellCandidate(req: OpenRequest, orgName: string, subject: string, lines: string[]) {
  try {
    await sendEmail({ to: req.email, subject, text: [dict(req.locale).emails.hi, "", ...lines, "", orgName].join("\n") });
    return true;
  } catch (e) {
    console.error("[requests] email to candidate failed:", e);
    return false;
  }
}

const emailWarning = (sent: boolean) => (sent ? "" : " The email to the candidate failed; please contact them directly.");

/** Access request: email the candidate a 7-day link to download their data. */
export async function sendExport(input: { requestId: string }): Promise<HandleResult> {
  const loaded = await loadOpen(input.requestId, "export");
  if ("ok" in loaded) return loaded;
  const { m, req } = loaded;
  if (!req.candidate_id || !(await buildCandidateExport(m.orgId, req.candidate_id))) {
    return { ok: false, error: "We no longer hold data for this candidate. Close the request with a note instead." };
  }

  const { token, hash } = newToken();
  const expires = addDays(new Date(), EXPORT_LINK_DAYS);
  const t = dict(req.locale).emails;
  const until = new Intl.DateTimeFormat(dateLocale(req.locale), { timeZone: m.orgTimezone, day: "numeric", month: "long", year: "numeric" }).format(expires);
  const resolution = t.exportResolution(until);
  const { error } = await createAdminClient().from("data_requests").update({
    export_token_hash: hash, export_expires_at: expires.toISOString(),
    status: "completed", handled_by: m.userId, handled_at: new Date().toISOString(), resolution,
  }).eq("id", req.id).eq("status", "open");
  if (error) {
    console.error("[requests] export failed:", error);
    return { ok: false, error: "Could not create the download link. Please try again." };
  }
  await writeAudit({ orgId: m.orgId, actorId: m.userId, action: "data_request.export", entity: "data_request", entityId: req.id });

  const link = `${publicEnv.siteUrl()}${careersHref(req.locale, m.orgSlug, `/privacy/export/${token}`)}`;
  const sent = await tellCandidate(req, m.orgName, t.exportSubject(m.orgName), t.exportBody(m.orgName, link, EXPORT_LINK_DAYS));
  refresh();
  return { ok: true, message: `Download link sent to ${req.email}.${emailWarning(sent)}` };
}

/** Deletion request: erase the candidate, their applications and resume files. */
export async function eraseData(input: { requestId: string; confirmEmail: string }): Promise<HandleResult> {
  const loaded = await loadOpen(input.requestId, "delete");
  if ("ok" in loaded) return loaded;
  const { m, req } = loaded;
  if (input.confirmEmail.trim().toLowerCase() !== req.email) {
    return { ok: false, error: "Type the candidate's email address exactly to confirm." };
  }

  const supabase = await createClient();
  const { data: paths, error } = await supabase.rpc("erase_candidate", { p_request: req.id });
  if (error) {
    console.error("[requests] erase failed:", error);
    return { ok: false, error: "The data could not be deleted. Please try again." };
  }
  const files = (paths ?? []) as string[];
  if (files.length) {
    const { error: storageError } = await createAdminClient().storage.from("resumes").remove(files);
    if (storageError) console.error("[requests] resume removal failed (records already deleted):", storageError, files);
  }
  const te = dict(req.locale).emails;
  const sent = await tellCandidate(req, m.orgName, te.deletedSubject(m.orgName), te.deletedBody(m.orgName));
  refresh();
  return { ok: true, message: `All data for ${req.email} has been deleted.${emailWarning(sent)}` };
}

const correction = z.object({
  requestId: z.uuid(),
  fullName: z.string().trim().min(2, "Enter the candidate's name").max(200),
  phone: z.string().trim().max(30).transform((v, ctx) => {
    if (!v) return "";
    const phone = normalizePhone(v);
    if (!phone) ctx.addIssue({ code: "custom", message: "Enter a valid phone number, e.g. 012-345 6789 or +60 12-345 6789" });
    return phone ?? "";
  }),
  note: z.string().trim().min(1, "Tell the candidate what was changed").max(2000),
});

/** Correction request: update the candidate's details and tell them what changed. */
export async function completeCorrection(input: z.input<typeof correction>): Promise<HandleResult> {
  const parsed = correction.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid correction." };
  const loaded = await loadOpen(parsed.data.requestId, "correct");
  if ("ok" in loaded) return loaded;
  const { m, req } = loaded;
  if (!req.candidate_id) return { ok: false, error: "We no longer hold data for this candidate. Close the request with a note instead." };

  const supabase = await createClient();
  const { error } = await supabase.from("candidates")
    .update({ full_name: parsed.data.fullName, phone: parsed.data.phone || null })
    .eq("id", req.candidate_id).eq("org_id", m.orgId);
  if (error) return { ok: false, error: "The details could not be updated. Please try again." };
  const { error: closeError } = await supabase.from("data_requests").update({
    status: "completed", handled_by: m.userId, handled_at: new Date().toISOString(), resolution: parsed.data.note,
  }).eq("id", req.id).eq("status", "open");
  if (closeError) return { ok: false, error: "Details updated, but the request could not be closed. Please try again." };
  await writeAudit({ orgId: m.orgId, actorId: m.userId, action: "data_request.correct", entity: "data_request", entityId: req.id,
    metadata: { candidate_id: req.candidate_id } });

  const tc = dict(req.locale).emails;
  const sent = await tellCandidate(req, m.orgName, tc.correctedSubject, [tc.correctedIntro, "", parsed.data.note]);
  refresh();
  return { ok: true, message: `Correction saved and ${req.email} has been told.${emailWarning(sent)}` };
}

/** Close a request without the usual action, e.g. nothing held or not possible. Tells the candidate why. */
export async function closeRequest(input: { requestId: string; outcome: "completed" | "rejected"; note: string }): Promise<HandleResult> {
  const note = z.string().trim().min(5, "Explain to the candidate (at least a sentence)").max(2000).safeParse(input.note);
  if (!note.success) return { ok: false, error: note.error.issues[0]?.message ?? "Add a note." };
  if (input.outcome !== "completed" && input.outcome !== "rejected") return { ok: false, error: "Invalid outcome." };
  const loaded = await loadOpen(input.requestId);
  if ("ok" in loaded) return loaded;
  const { m, req } = loaded;

  const supabase = await createClient();
  const { error } = await supabase.from("data_requests").update({
    status: input.outcome, handled_by: m.userId, handled_at: new Date().toISOString(), resolution: note.data,
  }).eq("id", req.id).eq("status", "open");
  if (error) return { ok: false, error: "The request could not be closed. Please try again." };
  await writeAudit({ orgId: m.orgId, actorId: m.userId, action: `data_request.${input.outcome === "rejected" ? "decline" : "close"}`,
    entity: "data_request", entityId: req.id });

  const tx = dict(req.locale).emails;
  const sent = await tellCandidate(req, m.orgName, tx.closedSubject(m.orgName), [
    input.outcome === "rejected" ? tx.declinedIntro : tx.closedIntro, "", note.data,
  ]);
  refresh();
  return { ok: true, message: `Request closed and ${req.email} has been told.${emailWarning(sent)}` };
}

"use server";

import { randomUUID } from "node:crypto";
import { redirect } from "next/navigation";
import { refresh } from "next/cache";
import { after } from "next/server";
import { storeResumeText } from "@/lib/resume/extract";
import { z } from "zod";
import { detectResumeKind, MAX_RESUME_BYTES, RESUME_TYPES, resumeProblem } from "@/lib/applications/validate";
import { sendEmail } from "@/lib/email";
import { publicEnv } from "@/lib/env";
import { careersHref, dict, isLang, type Lang } from "@/lib/i18n/careers";
import { getConsentNotice } from "@/lib/jobs/queries";
import { loadPortal } from "@/lib/portal/data";
import { endPortalSession, getPortalSession, startPortalSession } from "@/lib/portal/session";
import { allow, clientIp, DAY, HOUR } from "@/lib/rate-limit";
import { createAdminClient } from "@/lib/supabase/admin";
import { newToken } from "@/lib/tokens";
import { notifyUsers } from "@/lib/notify";

export type PortalState =
  | { status: "idle" }
  | { status: "error"; message: string }
  | { status: "sent"; email: string }
  | { status: "done"; message: string };

const langOf = (v: FormDataEntryValue | null): Lang => {
  const s = String(v ?? "en");
  return isLang(s) ? s : "en";
};

/**
 * Step 1: email a one-time sign-in link. The reply is the same whether or not
 * the address has applied, so the form cannot be used to find out who did.
 */
export async function requestPortalLink(_prev: PortalState, formData: FormData): Promise<PortalState> {
  const lang = langOf(formData.get("lang"));
  const t = dict(lang);
  const orgSlug = String(formData.get("org_slug") ?? "");
  const email = z.string().trim().toLowerCase().pipe(z.email()).safeParse(formData.get("email") ?? "");
  if (!email.success) return { status: "error", message: t.portal.errEmail };
  const sent: PortalState = { status: "sent", email: email.data };
  if (String(formData.get("website") ?? "") !== "") return sent; // honeypot

  if (!(await allow("portal:ip", await clientIp(), 20, HOUR)) || !(await allow("portal:email", email.data, 5, HOUR))) {
    return { status: "error", message: t.portal.errRate };
  }

  const db = createAdminClient();
  const { data: org } = await db.from("organisations").select("id, name, slug").eq("slug", orgSlug).maybeSingle();
  if (!org) return { status: "error", message: t.privacy.errors.noSite };
  const { data: candidate } = await db.from("candidates").select("id").eq("org_id", org.id).eq("email", email.data).maybeSingle();
  if (!candidate) return sent; // nothing to sign in to; same reply

  const { token, hash } = newToken();
  const { error } = await db.from("applicant_login_tokens").insert({ org_id: org.id, email: email.data, locale: lang, token_hash: hash });
  if (error) {
    console.error("[portal] token insert failed:", error);
    return { status: "error", message: t.errors.generic };
  }
  const link = `${publicEnv.siteUrl()}${careersHref(lang, org.slug, `/my/login/${token}`)}`;
  const subject = lang === "ms" ? `Pautan log masuk ke Permohonan saya · ${org.name}` : `Your sign-in link for ${org.name}`;
  const text = lang === "ms"
    ? `Hai,\n\nBuka pautan ini untuk melihat permohonan anda di ${org.name}. Pautan ini boleh digunakan sekali sahaja dalam tempoh 30 minit:\n${link}\n\nJika anda tidak meminta pautan ini, abaikan e-mel ini.\n\n${org.name}`
    : `Hi,\n\nOpen this link to see your applications at ${org.name}. It works once, for 30 minutes:\n${link}\n\nIf you did not ask for this, you can ignore this email.\n\n${org.name}`;
  try {
    await sendEmail({ to: email.data, subject, text });
  } catch (e) {
    console.error("[portal] sign-in email failed:", e);
    return { status: "error", message: t.privacy.errors.emailFailed };
  }
  return sent;
}

/** Step 2: the button on the emailed link's page. Single use. */
export async function redeemLogin(_prev: PortalState, formData: FormData): Promise<PortalState> {
  const lang = langOf(formData.get("lang"));
  const orgSlug = String(formData.get("org_slug") ?? "");
  const ok = await startPortalSession(orgSlug, String(formData.get("token") ?? ""));
  if (!ok) return { status: "error", message: dict(lang).portal.loginInvalid };
  redirect(careersHref(lang, orgSlug, "/my"));
}

export async function signOutPortal(formData: FormData) {
  const lang = langOf(formData.get("lang"));
  const orgSlug = String(formData.get("org_slug") ?? "");
  await endPortalSession(orgSlug);
  redirect(careersHref(lang, orgSlug, "/my"));
}

/** Loads the signed-in candidate's application, or why they cannot change it. */
async function ownApplication(orgSlug: string, applicationId: string, lang: Lang) {
  const t = dict(lang).portal;
  const session = await getPortalSession(orgSlug);
  if (!session) return { error: t.errSession } as const;
  if (!z.uuid().safeParse(applicationId).success) return { error: t.errNotAllowed } as const;
  const portal = await loadPortal(session.orgId, session.email);
  const app = portal.applications.find((a) => a.id === applicationId);
  if (!app || app.closed || !portal.candidateId) return { error: t.errNotAllowed } as const;
  return { session, app, candidateId: portal.candidateId } as const;
}

/** Withdraw: moves the application to Withdrawn and tells the hiring team. */
export async function withdrawApplication(input: { lang: string; orgSlug: string; applicationId: string }): Promise<PortalState> {
  const lang: Lang = isLang(input.lang) ? input.lang : "en";
  const t = dict(lang).portal;
  const own = await ownApplication(input.orgSlug, input.applicationId, lang);
  if ("error" in own) return { status: "error", message: own.error ?? dict(lang).portal.errNotAllowed };
  const { session, app, candidateId } = own;

  const db = createAdminClient();
  const { data: withdrawn } = await db.from("pipeline_stages").select("id").eq("org_id", session.orgId).eq("kind", "withdrawn").single();
  // The stage trigger records history and cancels any emails still waiting.
  const { data: moved, error } = await db.from("applications").update({ stage_id: withdrawn!.id })
    .eq("id", app.id).eq("org_id", session.orgId).eq("candidate_id", candidateId).neq("stage_id", withdrawn!.id).select("id, job_id");
  if (error || !moved?.length) {
    if (error) console.error("[portal] withdraw failed:", error);
    return { status: "error", message: t.errNotAllowed };
  }

  const [{ data: cand }, { data: hr }, { data: assigned }] = await Promise.all([
    db.from("candidates").select("full_name").eq("id", candidateId).single(),
    db.from("members").select("user_id").eq("org_id", session.orgId).in("role", ["admin", "recruiter"]),
    db.from("job_assignments").select("user_id").eq("org_id", session.orgId).eq("job_id", moved[0].job_id),
  ]);
  const recipients = [...new Set([...(hr ?? []), ...(assigned ?? [])].map((x) => x.user_id))];
  await notifyUsers({
    orgId: session.orgId, userIds: recipients, kind: "candidate_withdrew",
    payload: { candidate_id: candidateId, application_id: app.id, candidate_name: cand?.full_name ?? "", job_title: app.jobTitle },
    push: { title: "Application withdrawn", body: `A candidate withdrew from ${app.jobTitle}.` },
  });
  await db.from("audit_log").insert({ org_id: session.orgId, actor_id: null, action: "application.withdraw",
    entity: "application", entity_id: app.id, metadata: { by: "candidate" } });
  refresh();
  return { status: "done", message: t.withdrawn };
}

/** Replace the resume on an open application. The old file is deleted if nothing else uses it. */
export async function replaceResume(_prev: PortalState, formData: FormData): Promise<PortalState> {
  const lang = langOf(formData.get("lang"));
  const t = dict(lang);
  const orgSlug = String(formData.get("org_slug") ?? "");
  const own = await ownApplication(orgSlug, String(formData.get("application_id") ?? ""), lang);
  if ("error" in own) return { status: "error", message: own.error ?? dict(lang).portal.errNotAllowed };
  const { session, app, candidateId } = own;
  if (!(await allow("portal:resume", session.id, 10, DAY))) return { status: "error", message: t.portal.errRate };

  const file = formData.get("resume");
  const resume = file instanceof File ? file : null;
  const problem = resumeProblem(resume, t.errors);
  if (problem) return { status: "error", message: problem };
  const bytes = new Uint8Array(await resume!.arrayBuffer());
  const kind = bytes.byteLength <= MAX_RESUME_BYTES ? detectResumeKind(bytes) : null;
  if (!kind) return { status: "error", message: t.errors.resumeContent };

  const db = createAdminClient();
  const path = `${session.orgId}/${app.jobId}/${randomUUID()}.${kind}`;
  const upload = await db.storage.from("resumes").upload(path, bytes, { contentType: RESUME_TYPES[kind], upsert: false });
  if (upload.error) return { status: "error", message: t.errors.upload };

  const { data: current } = await db.from("applications").select("resume_file_id").eq("id", app.id).single();
  const { data: newFile, error: fileError } = await db.from("candidate_files").insert({
    org_id: session.orgId, candidate_id: candidateId, kind: "resume", storage_path: path,
    original_name: resume!.name.slice(0, 255), mime_type: RESUME_TYPES[kind], size_bytes: bytes.byteLength,
  }).select("id").single();
  if (fileError) {
    await db.storage.from("resumes").remove([path]);
    console.error("[portal] file insert failed:", fileError);
    return { status: "error", message: t.errors.generic };
  }
  await db.from("applications").update({ resume_file_id: newFile.id }).eq("id", app.id);
  // Resume text for HR's keyword search, after the response.
  after(() => storeResumeText(db, { id: newFile.id, org_id: session.orgId }, bytes, kind).catch((e) => console.error("[portal] resume text error:", e)));

  // Data minimisation: drop the old file unless another application uses it.
  const oldId = current?.resume_file_id;
  if (oldId) {
    const { count } = await db.from("applications").select("id", { count: "exact", head: true }).eq("resume_file_id", oldId);
    if (!count) {
      const { data: old } = await db.from("candidate_files").delete().eq("id", oldId).select("storage_path, preview_path").single();
      const paths = [old?.storage_path, old?.preview_path].filter(Boolean) as string[];
      if (paths.length) await db.storage.from("resumes").remove(paths);
    }
  }
  await db.from("audit_log").insert({ org_id: session.orgId, actor_id: null, action: "candidate.resume_replace",
    entity: "application", entity_id: app.id, metadata: { by: "candidate" } });
  refresh();
  return { status: "done", message: t.portal.replaced };
}

/** Join or leave the talent pool. Each join is a fresh consent record; leaving withdraws it. */
export async function setTalentPool(input: { lang: string; orgSlug: string; join: boolean }): Promise<PortalState> {
  const lang: Lang = isLang(input.lang) ? input.lang : "en";
  const t = dict(lang).portal;
  const session = await getPortalSession(input.orgSlug);
  if (!session) return { status: "error", message: t.errSession };
  const db = createAdminClient();
  const { data: candidate } = await db.from("candidates").select("id").eq("org_id", session.orgId).eq("email", session.email).maybeSingle();
  if (!candidate) return { status: "error", message: t.errNotAllowed };

  if (input.join) {
    const notice = await getConsentNotice(session.orgId, lang, "talent_pool");
    if (!notice) return { status: "error", message: t.errNotAllowed };
    const { count } = await db.from("consent_records").select("id", { count: "exact", head: true })
      .eq("candidate_id", candidate.id).eq("purpose", "talent_pool").is("withdrawn_at", null);
    if (!count) {
      const { error } = await db.from("consent_records").insert({ org_id: session.orgId, candidate_id: candidate.id, notice_id: notice.id, purpose: "talent_pool" });
      if (error) {
        console.error("[portal] pool join failed:", error);
        return { status: "error", message: dict(lang).errors.generic };
      }
    }
  } else {
    await db.from("consent_records").update({ withdrawn_at: new Date().toISOString() })
      .eq("candidate_id", candidate.id).eq("purpose", "talent_pool").is("withdrawn_at", null);
  }
  await db.from("audit_log").insert({ org_id: session.orgId, actor_id: null, action: input.join ? "talent_pool.join" : "talent_pool.leave",
    entity: "candidate", entity_id: candidate.id, metadata: { by: "candidate" } });
  refresh();
  return { status: "done", message: input.join ? t.poolJoined : t.poolLeft };
}

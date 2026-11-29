"use server";

import { z } from "zod";
import { sendEmail } from "@/lib/email";
import { publicEnv } from "@/lib/env";
import { careersHref, dict, isLang, type CareersDict, type Lang } from "@/lib/i18n/careers";
import { MAX_REQUESTS_PER_DAY, REQUEST_KINDS, VERIFY_HOURS } from "@/lib/privacy/requests";
import { allow, clientIp, HOUR } from "@/lib/rate-limit";
import { createAdminClient } from "@/lib/supabase/admin";
import { newToken } from "@/lib/tokens";

export type RequestState =
  | { status: "idle" }
  | { status: "error"; message: string; fieldErrors: Record<string, string> }
  | { status: "sent"; email: string };

const input = (e: CareersDict["privacy"]["errors"]) => z.object({
  email: z.string({ error: e.email }).trim().toLowerCase().pipe(z.email(e.email)),
  kind: z.enum(REQUEST_KINDS.map((k) => k.value) as ["export", "correct", "delete"], { error: e.kind }),
  details: z.string().trim().max(2000, e.long).default(""),
}).refine((v) => v.kind !== "correct" || v.details.length > 0, {
  message: e.details, path: ["details"],
});

/**
 * AP-05: a candidate asks to access, correct or delete their data. The reply
 * is the same whether or not we hold data for the address, so the form cannot
 * be used to find out who applied. A link is emailed to prove the person owns
 * the address; only then does HR see the request.
 */
export async function requestData(_prev: RequestState, formData: FormData): Promise<RequestState> {
  const orgSlug = String(formData.get("org_slug") ?? "");
  const rawLang = String(formData.get("lang") ?? "en");
  const lang: Lang = isLang(rawLang) ? rawLang : "en";
  const t = dict(lang);
  const e = t.privacy.errors;
  const parsed = input(e).safeParse({
    email: formData.get("email") ?? undefined,
    kind: formData.get("kind") ?? undefined,
    details: formData.get("details") ?? undefined,
  });
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const [k, v] of Object.entries(z.flattenError(parsed.error).fieldErrors)) if (v?.[0]) fieldErrors[k] = v[0];
    return { status: "error", message: t.errors.fixFields, fieldErrors };
  }
  const { email, kind, details } = parsed.data;
  const sent: RequestState = { status: "sent", email };
  if (String(formData.get("website") ?? "") !== "") return sent; // honeypot

  if (!(await allow("data-request:ip", await clientIp(), 10, HOUR))) {
    return { status: "error", message: e.rate, fieldErrors: {} };
  }

  const db = createAdminClient();
  const { data: org } = await db.from("organisations").select("id, name, slug").eq("slug", orgSlug).maybeSingle();
  if (!org) return { status: "error", message: e.noSite, fieldErrors: {} };

  // Anti-abuse: at most a few emails per address per day.
  const since = new Date(Date.now() - 24 * 3600_000).toISOString();
  const { count } = await db.from("data_requests").select("id", { count: "exact", head: true })
    .eq("org_id", org.id).eq("email", email).gte("created_at", since);
  if ((count ?? 0) >= MAX_REQUESTS_PER_DAY) return sent;

  const { token, hash } = newToken();
  const { error } = await db.from("data_requests").insert({
    org_id: org.id, email, kind, details: details || null, locale: lang,
    token_hash: hash, token_expires_at: new Date(Date.now() + VERIFY_HOURS * 3600_000).toISOString(),
  });
  if (error) {
    console.error("[privacy] request insert failed:", error);
    return { status: "error", message: t.errors.generic, fieldErrors: {} };
  }

  const link = `${publicEnv.siteUrl()}${careersHref(lang, org.slug, `/privacy/verify/${token}`)}`;
  try {
    await sendEmail({
      to: email,
      subject: t.emails.verifySubject(org.name),
      text: t.emails.verifyBody(t.privacy.kindShort[kind], org.name, email, link, VERIFY_HOURS),
    });
  } catch (err) {
    console.error("[privacy] verification email failed:", err);
    return { status: "error", message: e.emailFailed, fieldErrors: {} };
  }
  return sent;
}

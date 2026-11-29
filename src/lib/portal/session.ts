import "server-only";
import { cookies } from "next/headers";
import { createAdminClient } from "@/lib/supabase/admin";
import { hashToken, isTokenShaped, newToken } from "@/lib/tokens";

/**
 * Applicant portal sessions. Candidates have no account: an emailed one-time
 * link becomes a 7-day session cookie for one organisation's careers site.
 * The cookie holds a random token; the database stores only its hash.
 */
const SESSION_DAYS = 7;
export const portalCookie = (orgSlug: string) => `mc_portal_${orgSlug.replace(/[^a-z0-9-]/g, "")}`;

export type PortalSession = { id: string; orgId: string; orgName: string; orgSlug: string; email: string };

export async function getPortalSession(orgSlug: string): Promise<PortalSession | null> {
  const token = (await cookies()).get(portalCookie(orgSlug))?.value;
  if (!token || !isTokenShaped(token)) return null;
  const { data } = await createAdminClient()
    .from("applicant_sessions")
    .select("id, org_id, email, expires_at, organisations!inner(name, slug)")
    .eq("token_hash", hashToken(token))
    .eq("organisations.slug", orgSlug)
    .maybeSingle();
  if (!data || Date.parse(data.expires_at) < Date.now()) return null;
  const org = data.organisations as unknown as { name: string; slug: string };
  return { id: data.id, orgId: data.org_id, orgName: org.name, orgSlug: org.slug, email: data.email };
}

/** Exchanges a login token for a session and sets the cookie. Server actions only. */
export async function startPortalSession(orgSlug: string, loginToken: string): Promise<boolean> {
  if (!isTokenShaped(loginToken)) return false;
  const session = newToken();
  const { data, error } = await createAdminClient().rpc("redeem_applicant_login", {
    p_token_hash: hashToken(loginToken),
    p_session_hash: session.hash,
  });
  const row = (data as { org_id: string }[] | null)?.[0];
  if (error || !row) return false;
  (await cookies()).set(portalCookie(orgSlug), session.token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_DAYS * 86_400,
  });
  return true;
}

export async function endPortalSession(orgSlug: string) {
  const store = await cookies();
  const token = store.get(portalCookie(orgSlug))?.value;
  if (token && isTokenShaped(token)) {
    await createAdminClient().from("applicant_sessions").delete().eq("token_hash", hashToken(token));
  }
  store.delete(portalCookie(orgSlug));
}

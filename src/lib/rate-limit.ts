import "server-only";
import { createHmac } from "node:crypto";
import { headers } from "next/headers";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Visitor's IP. On Vercel `x-real-ip` / `x-forwarded-for` are set by the
 * platform, not the client.
 */
export async function clientIp(): Promise<string> {
  const h = await headers();
  return h.get("x-real-ip") ?? h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
}

/** Keyed hash, so stored keys cannot be turned back into IPs or emails. */
function hashed(value: string) {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "dev";
  return createHmac("sha256", key).update(value).digest("base64url").slice(0, 32);
}

/**
 * Counts one hit for `scope` + `value` and returns whether it is allowed.
 * If the check itself fails, it allows the request (and logs) rather than
 * locking every candidate out.
 */
export async function allow(scope: string, value: string, limit: number, windowSeconds: number): Promise<boolean> {
  const { data, error } = await createAdminClient().rpc("hit_rate_limit", {
    p_key: `${scope}:${hashed(value.toLowerCase())}`,
    p_limit: limit,
    p_window_seconds: windowSeconds,
  });
  if (error) {
    console.error(`[rate-limit] ${scope} check failed, allowing:`, error);
    return true;
  }
  return data === true;
}

export const HOUR = 3600;
export const DAY = 86_400;

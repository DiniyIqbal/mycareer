"use server";

import { z } from "zod";
import { requireMembership } from "@/lib/auth/membership";
import { sendPush } from "@/lib/push";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export type PushResult = { ok: true; message: string } | { ok: false; error: string };

const subscription = z.object({
  endpoint: z.url().startsWith("https://").max(2000),
  keys: z.object({ p256dh: z.string().min(10).max(200), auth: z.string().min(10).max(100) }),
});

/** Saves this device's push subscription for the signed-in user. */
export async function savePushSubscription(input: { subscription: unknown; userAgent: string }): Promise<PushResult> {
  const m = await requireMembership();
  const parsed = subscription.safeParse(input.subscription);
  if (!parsed.success) return { ok: false, error: "This browser returned an invalid subscription." };
  const { endpoint, keys } = parsed.data;

  // A shared device may have been subscribed by a colleague; it now belongs to this user.
  await createAdminClient().from("push_subscriptions").delete().eq("endpoint", endpoint);
  const supabase = await createClient();
  const { error } = await supabase.from("push_subscriptions").insert({
    user_id: m.userId, endpoint, p256dh: keys.p256dh, auth: keys.auth, user_agent: input.userAgent.slice(0, 300),
  });
  if (error) {
    console.error("[push] save failed:", error);
    return { ok: false, error: "Could not turn on notifications. Please try again." };
  }
  return { ok: true, message: "Notifications are on for this device." };
}

export async function deletePushSubscription(input: { endpoint: string }): Promise<PushResult> {
  await requireMembership();
  const supabase = await createClient();
  await supabase.from("push_subscriptions").delete().eq("endpoint", input.endpoint); // RLS: own only
  return { ok: true, message: "Notifications are off for this device." };
}

export async function sendTestPush(): Promise<PushResult> {
  const m = await requireMembership();
  const supabase = await createClient();
  const { count } = await supabase.from("push_subscriptions").select("id", { count: "exact", head: true }).eq("user_id", m.userId);
  if (!count) return { ok: false, error: "Turn on notifications first." };
  await sendPush(m.userId, { title: "Al-Farhain Career", body: "Test notification: push is working on this device.", url: "/app/notifications" });
  return { ok: true, message: "Test sent. It should appear in a few seconds." };
}

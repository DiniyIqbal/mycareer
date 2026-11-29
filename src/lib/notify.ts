import "server-only";
import { after } from "next/server";
import { sendPush } from "@/lib/push";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * In-app notification for each user, plus a push to their installed app.
 * The push text is deliberately general (no candidate names): it can appear
 * on a locked phone. Opening it marks the notification read and goes to
 * the right page. Pushes are sent after the response.
 */
export async function notifyUsers(opts: {
  orgId: string;
  userIds: string[];
  kind: string;
  payload: Record<string, unknown>;
  push: { title: string; body: string };
}) {
  const userIds = [...new Set(opts.userIds)];
  if (!userIds.length) return;
  const { data, error } = await createAdminClient()
    .from("notifications")
    .insert(userIds.map((user_id) => ({ org_id: opts.orgId, user_id, kind: opts.kind, payload: opts.payload })))
    .select("id, user_id");
  if (error) {
    console.error(`[notify] ${opts.kind} failed:`, error);
    return;
  }
  after(async () => {
    await Promise.all((data ?? []).map((n) =>
      sendPush(n.user_id, { ...opts.push, url: `/app/notifications/${n.id}/open`, tag: n.id })));
  });
}

import { Suspense } from "react";
import { requireMembership } from "@/lib/auth/membership";
import { createClient } from "@/lib/supabase/server";
import { SettingsTabs } from "./settings-tabs";

/** Settings tabs with the open data-request count; used by the Settings and Data requests layouts. */
export function SettingsNav() {
  return (
    <Suspense fallback={<SettingsTabs />}>
      <SettingsTabsWithCount />
    </Suspense>
  );
}

async function SettingsTabsWithCount() {
  const m = await requireMembership();
  const supabase = await createClient();
  // RLS: HR only; anyone else gets 0. A failed count just hides the badge.
  const { count } = await supabase.from("data_requests").select("id", { count: "exact", head: true })
    .eq("org_id", m.orgId).eq("status", "open");
  return <SettingsTabs openRequests={count ?? 0} />;
}

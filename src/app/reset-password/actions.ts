"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";

export type ResetState = { error?: string };

const input = z.object({
  password: z.string({ error: "Enter a new password" }).min(10, "Password must be at least 10 characters").max(200),
  confirm: z.string({ error: "Type the new password again" }),
  token_hash: z.string().max(200).optional(),
}).refine((v) => v.password === v.confirm, { message: "The two passwords do not match", path: ["confirm"] });

/**
 * Sets a new password. From the emailed link, the token is verified here (on
 * the button press, so email scanners cannot use it up), which signs the user
 * in; then the password is changed. Without a token, a signed-in user changes
 * their own password.
 */
export async function resetPassword(_prev: ResetState, formData: FormData): Promise<ResetState> {
  const parsed = input.safeParse({
    password: formData.get("password") ?? undefined,
    confirm: formData.get("confirm") ?? undefined,
    token_hash: (formData.get("token_hash") as string | null) || undefined,
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check the form." };

  const supabase = await createClient();
  if (parsed.data.token_hash) {
    const { error } = await supabase.auth.verifyOtp({ type: "recovery", token_hash: parsed.data.token_hash });
    if (error) return { error: "This reset link is invalid or has expired. Request a new one." };
  } else {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return { error: "Your reset link has expired. Request a new one." };
  }

  const { error } = await supabase.auth.updateUser({ password: parsed.data.password });
  if (error) {
    return { error: /different from the old/i.test(error.message) ? "Choose a password different from your old one." : "Could not change the password. Please try again." };
  }
  redirect("/app?password=changed");
}

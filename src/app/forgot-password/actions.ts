"use server";

import { z } from "zod";
import { sendEmail } from "@/lib/email";
import { publicEnv } from "@/lib/env";
import { allow, clientIp, HOUR } from "@/lib/rate-limit";
import { createAdminClient } from "@/lib/supabase/admin";

export type ForgotState = { status: "idle" } | { status: "sent"; email: string } | { status: "error"; message: string };

/**
 * HR "forgot password". The recovery link is generated with the admin API and
 * sent through our own email provider (not Supabase's mailer). The reply is
 * the same whether or not the account exists.
 */
export async function requestPasswordReset(_prev: ForgotState, formData: FormData): Promise<ForgotState> {
  const email = z.string().trim().toLowerCase().pipe(z.email()).safeParse(formData.get("email") ?? "");
  if (!email.success) return { status: "error", message: "Enter the email address you sign in with." };
  const sent: ForgotState = { status: "sent", email: email.data };

  if (!(await allow("reset:ip", await clientIp(), 10, HOUR)) || !(await allow("reset:email", email.data, 3, HOUR))) {
    return { status: "error", message: "Too many reset requests. Please try again later." };
  }

  const { data, error } = await createAdminClient().auth.admin.generateLink({ type: "recovery", email: email.data });
  const tokenHash = data?.properties?.hashed_token;
  if (error || !tokenHash) return sent; // no such account (or not allowed): same reply

  const link = `${publicEnv.siteUrl()}/reset-password?token_hash=${encodeURIComponent(tokenHash)}`;
  try {
    await sendEmail({
      to: email.data,
      subject: "Reset your Al-Farhain Career password",
      text: [
        "Hi,",
        "",
        "Someone asked to reset the password for your Al-Farhain Career account. To choose a new password, open this link and follow the steps:",
        link,
        "",
        "The link works once and expires in 1 hour. If you did not ask for this, you can ignore this email; your password stays the same.",
        "",
        "Al-Farhain Career",
      ].join("\n"),
    });
  } catch (e) {
    console.error("[reset] email failed:", e);
    return { status: "error", message: "We could not send the email. Please try again later." };
  }
  return sent;
}

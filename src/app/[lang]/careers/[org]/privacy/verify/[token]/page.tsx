import type { Metadata } from "next";
import { Suspense } from "react";
import { careersHref, dict, isLang, type Lang } from "@/lib/i18n/careers";
import { createAdminClient } from "@/lib/supabase/admin";
import { hashToken, isTokenShaped } from "@/lib/tokens";
import { ConfirmForm } from "./confirm-form";
import { LangScope } from "@/app/[lang]/lang-scope";

type Props = PageProps<"/[lang]/careers/[org]/privacy/verify/[token]">;

export async function generateMetadata(props: Props): Promise<Metadata> {
  const { lang } = await props.params;
  return { title: dict(isLang(lang) ? lang : "en").meta.verify, robots: { index: false } };
}

export default function VerifyPage(props: Props) {
  return (
    <main className="mx-auto my-6 w-full max-w-xl bg-white px-5 py-10 shadow-sm ring-1 ring-zinc-200 sm:my-16 sm:rounded-2xl sm:px-8 dark:bg-zinc-900 dark:ring-zinc-800">
      <Suspense fallback={<p className="text-zinc-500 dark:text-zinc-400">…</p>}>
        <LangScope params={props.params}><Verify params={props.params} /></LangScope>
      </Suspense>
    </main>
  );
}

async function Verify({ params }: Pick<Props, "params">) {
  const { org, token, lang: raw } = await params;
  const lang: Lang = isLang(raw) ? raw : "en";
  const t = dict(lang);
  const heading = <h1 className="mb-4 text-2xl font-semibold tracking-tight">{t.verify.heading}</h1>;
  const again = <a href={careersHref(lang, org, "/privacy")} className="underline">{t.verify.newRequest}</a>;
  if (!isTokenShaped(token)) return <>{heading}<p>{t.verify.invalid} {again}.</p></>;

  const { data: req } = await createAdminClient().from("data_requests")
    .select("email, kind, status, organisations!inner(slug)")
    .eq("token_hash", hashToken(token)).eq("organisations.slug", org).maybeSingle();
  if (!req) return <>{heading}<p>{t.verify.invalidUsed} {again}.</p></>;

  const kind = req.kind as keyof typeof t.privacy.kindShort;
  return (
    <>
      {heading}
      <ConfirmForm token={token} kindLabel={t.privacy.kindShort[kind] ?? req.kind} email={req.email} lang={lang} />
    </>
  );
}

import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { careersHref, dict, isLang, type Lang } from "@/lib/i18n/careers";
import { isTokenShaped } from "@/lib/tokens";
import { LoginButton } from "../../portal-forms";
import { LangScope } from "@/app/[lang]/lang-scope";

type Props = PageProps<"/[lang]/careers/[org]/my/login/[token]">;

export const metadata: Metadata = { robots: { index: false } };

export default function PortalLoginPage(props: Props) {
  return (
    <main className="mx-auto my-6 w-full max-w-xl bg-white px-5 py-10 shadow-sm ring-1 ring-zinc-200 sm:my-16 sm:rounded-2xl sm:px-8 dark:bg-zinc-900 dark:ring-zinc-800">
      <Suspense fallback={<p className="text-zinc-500 dark:text-zinc-400">…</p>}>
        <LangScope params={props.params}><Login params={props.params} /></LangScope>
      </Suspense>
    </main>
  );
}

// A button, not an automatic sign-in: email scanners open links, and must not
// use up (or start) the session.
async function Login({ params }: Pick<Props, "params">) {
  const { org, token, lang: raw } = await params;
  const lang: Lang = isLang(raw) ? raw : "en";
  const t = dict(lang).portal;
  return (
    <>
      <h1 className="mb-4 text-2xl font-semibold tracking-tight">{t.loginHeading}</h1>
      {isTokenShaped(token) ? (
        <LoginButton lang={lang} orgSlug={org} token={token} />
      ) : (
        <p>{t.loginInvalid}</p>
      )}
      <p className="mt-6 text-sm"><Link href={careersHref(lang, org, "/my")} className="underline">{t.requestNew}</Link></p>
    </>
  );
}

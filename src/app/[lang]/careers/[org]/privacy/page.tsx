import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { careersHref, dict, isLang } from "@/lib/i18n/careers";
import { getConsentNotice, getOrganisationBySlug } from "@/lib/jobs/queries";
import { RequestForm } from "./request-form";
import { LangScope } from "@/app/[lang]/lang-scope";

type Props = PageProps<"/[lang]/careers/[org]/privacy">;

export async function generateMetadata(props: Props): Promise<Metadata> {
  const { org: slug, lang } = await props.params;
  if (!isLang(lang)) return {};
  const org = await getOrganisationBySlug(slug);
  return org ? { title: dict(lang).meta.privacy(org.name), robots: { index: false } } : {};
}

export default function PrivacyPage(props: Props) {
  return (
    <main className="mx-auto my-6 w-full max-w-2xl bg-white px-5 py-8 shadow-sm ring-1 ring-zinc-200 sm:my-10 sm:rounded-2xl sm:px-8 dark:bg-zinc-900 dark:ring-zinc-800">
      <Suspense fallback={<p className="text-zinc-500 dark:text-zinc-400">…</p>}>
        <LangScope params={props.params}><Privacy params={props.params} /></LangScope>
      </Suspense>
    </main>
  );
}

async function Privacy({ params }: Pick<Props, "params">) {
  const { org: slug, lang } = await params;
  if (!isLang(lang)) notFound();
  const org = await getOrganisationBySlug(slug);
  if (!org) notFound();
  const t = dict(lang);
  const notice = await getConsentNotice(org.id, lang);

  return (
    <>
      <Link href={careersHref(lang, org.slug)} className="text-sm text-zinc-500 dark:text-zinc-400 hover:underline">{t.privacy.allJobs(org.name)}</Link>
      <h1 className="mt-4 text-2xl font-semibold tracking-tight sm:text-3xl">{t.privacy.heading}</h1>
      <p className="mt-2 text-zinc-600 dark:text-zinc-400">{t.privacy.intro(org.name)}</p>

      {notice && (
        <details className="mt-6 rounded-md border border-zinc-200 p-4 text-sm dark:border-zinc-800">
          <summary className="cursor-pointer font-medium">{t.privacy.notice}</summary>
          <p className="mt-2 whitespace-pre-line leading-6">{notice.body}</p>
        </details>
      )}

      <section aria-labelledby="request" className="mt-8">
        <h2 id="request" className="mb-4 text-lg font-semibold">{t.privacy.makeRequest}</h2>
        <RequestForm orgSlug={org.slug} lang={lang} />
      </section>
    </>
  );
}

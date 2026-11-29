import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { careersHref, dict, isLang } from "@/lib/i18n/careers";
import { getConsentNotice, getOrganisationBySlug, getPublishedJob } from "@/lib/jobs/queries";
import { ApplyForm } from "./apply-form";
import { LangScope } from "@/app/[lang]/lang-scope";

type Props = PageProps<"/[lang]/careers/[org]/jobs/[jobId]/apply">;

async function load(params: Props["params"]) {
  const { org: slug, jobId, lang } = await params;
  if (!isLang(lang)) return null;
  const org = await getOrganisationBySlug(slug);
  if (!org) return null;
  const [job, notice, poolNotice] = await Promise.all([
    getPublishedJob(org.id, jobId), getConsentNotice(org.id, lang), getConsentNotice(org.id, lang, "talent_pool"),
  ]);
  return job ? { lang, org, job, notice, poolNotice } : null;
}

export async function generateMetadata(props: Props): Promise<Metadata> {
  const data = await load(props.params);
  if (!data) return {};
  // The job page is the one to index; this is just its form.
  return { title: dict(data.lang).meta.apply(data.job.title, data.org.name), robots: { index: false } };
}

export default function ApplyPage(props: Props) {
  return (
    <main className="mx-auto my-6 w-full max-w-2xl bg-white px-5 py-8 shadow-sm ring-1 ring-zinc-200 sm:my-10 sm:rounded-2xl sm:px-8 dark:bg-zinc-900 dark:ring-zinc-800">
      <Suspense fallback={<p className="text-zinc-500 dark:text-zinc-400">…</p>}>
        <LangScope params={props.params}><Apply params={props.params} /></LangScope>
      </Suspense>
    </main>
  );
}

async function Apply({ params }: Pick<Props, "params">) {
  const data = await load(params);
  if (!data) notFound();
  const { lang, org, job, notice, poolNotice } = data;
  const t = dict(lang);

  return (
    <>
      <Link href={careersHref(lang, org.slug, `/jobs/${job.id}`)} className="text-sm text-zinc-500 dark:text-zinc-400 hover:underline">
        {t.apply.back}
      </Link>
      <h1 className="mt-4 text-2xl font-semibold tracking-tight sm:text-3xl">{t.apply.heading(job.title)}</h1>
      <p className="mb-8 mt-1 text-zinc-600 dark:text-zinc-400">{org.name} · {job.location}</p>
      {notice ? (
        <ApplyForm
          lang={lang}
          orgSlug={org.slug}
          orgName={org.name}
          jobId={job.id}
          jobTitle={job.title}
          questions={job.screening_questions ?? []}
          notice={notice}
          poolNotice={poolNotice}
        />
      ) : (
        // PDPA: no notice, no collection.
        <p role="alert" className="rounded-md border border-amber-300 bg-amber-50 p-4 dark:border-amber-900 dark:bg-amber-950">
          {t.apply.unavailable}
        </p>
      )}
    </>
  );
}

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
  const [job, notice] = await Promise.all([getPublishedJob(org.id, jobId), getConsentNotice(org.id, lang)]);
  return job ? { lang, org, job, notice } : null;
}

export async function generateMetadata(props: Props): Promise<Metadata> {
  const data = await load(props.params);
  if (!data) return {};
  // The job page is the one to index; this is just its form.
  return { title: dict(data.lang).meta.apply(data.job.title, data.org.name), robots: { index: false } };
}

export default function ApplyPage(props: Props) {
  return (
    <main className="mx-auto w-full max-w-2xl px-4 py-10">
      <Suspense fallback={<p className="text-zinc-500">…</p>}>
        <LangScope params={props.params}><Apply params={props.params} /></LangScope>
      </Suspense>
    </main>
  );
}

async function Apply({ params }: Pick<Props, "params">) {
  const data = await load(params);
  if (!data) notFound();
  const { lang, org, job, notice } = data;
  const t = dict(lang);

  return (
    <>
      <Link href={careersHref(lang, org.slug, `/jobs/${job.id}`)} className="text-sm text-zinc-500 hover:underline">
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

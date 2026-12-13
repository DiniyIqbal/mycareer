import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { careersHref, dict, isLang } from "@/lib/i18n/careers";
import { getConsentNotice, getOrganisationBySlug, getPublishedJob } from "@/lib/jobs/queries";
import { ApplySkeleton } from "@/components/ui/states";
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
    <main className="mx-auto my-6 w-full max-w-2xl bg-surface px-5 py-8 shadow-sm ring-1 ring-line sm:my-10 sm:rounded-xl sm:px-8 dark:shadow-none">
      <Suspense fallback={<ApplySkeleton />}>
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
      <Link href={careersHref(lang, org.slug, `/jobs/${job.id}`)}
        className="-ml-1 inline-flex min-h-11 items-center gap-1.5 rounded-md px-1 text-sm text-ink-muted outline-offset-2 hover:text-brand hover:underline focus-visible:outline-2 focus-visible:outline-brand dark:hover:text-accent">
        <svg aria-hidden viewBox="0 0 20 20" className="size-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M16 10H4m5-5-5 5 5 5" /></svg>
        {t.apply.back}
      </Link>
      <h1 className="mt-3 text-2xl font-semibold tracking-tight text-balance break-words sm:text-3xl">{t.apply.heading(job.title)}</h1>
      <p className="mb-8 mt-1 text-ink-muted">{[org.name, job.location].filter(Boolean).join(" · ")}</p>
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
        <p role="alert" className="rounded-lg border border-amber-300 bg-amber-50 p-4 text-amber-900 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-100">
          {t.apply.unavailable}
        </p>
      )}
    </>
  );
}

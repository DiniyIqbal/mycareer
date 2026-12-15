import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { careersHref, dateLocale, dict, isLang, type Lang } from "@/lib/i18n/careers";
import { getConsentNotice, getOrganisationBySlug } from "@/lib/jobs/queries";
import { loadPortal } from "@/lib/portal/data";
import { getPortalSession } from "@/lib/portal/session";
import { signOutPortal } from "./actions";
import { ApplicationActions, SignInForm, TalentPool } from "./portal-forms";
import { LangScope } from "@/app/[lang]/lang-scope";

type Props = PageProps<"/[lang]/careers/[org]/my">;

export async function generateMetadata(props: Props): Promise<Metadata> {
  const { org: slug, lang } = await props.params;
  if (!isLang(lang)) return {};
  const org = await getOrganisationBySlug(slug);
  return org ? { title: dict(lang).meta.portal(org.name), robots: { index: false } } : {};
}

export default function PortalPage(props: Props) {
  return (
    <main className="mx-auto my-6 w-full max-w-2xl bg-white px-5 py-8 shadow-sm ring-1 ring-zinc-200 sm:my-10 sm:rounded-2xl sm:px-8 dark:bg-zinc-900 dark:ring-zinc-800">
      <Suspense fallback={<p className="text-zinc-500 dark:text-zinc-400">…</p>}>
        <LangScope params={props.params}><Portal params={props.params} /></LangScope>
      </Suspense>
    </main>
  );
}

async function Portal({ params }: Pick<Props, "params">) {
  const { org: slug, lang: raw } = await params;
  if (!isLang(raw)) notFound();
  const lang: Lang = raw;
  const t = dict(lang);
  const org = await getOrganisationBySlug(slug);
  if (!org) notFound();
  const session = await getPortalSession(org.slug);
  const fmt = new Intl.DateTimeFormat(dateLocale(lang), { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kuala_Lumpur" });
  const fmtTime = new Intl.DateTimeFormat(dateLocale(lang), { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit", timeZone: "Asia/Kuala_Lumpur" });
  const date = (iso: string) => fmt.format(new Date(iso));
  const dateTime = (iso: string) => fmtTime.format(new Date(iso));
  const modeLabel = (mode: string) => (lang === "ms"
    ? { in_person: "Bersemuka", video: "Panggilan video", phone: "Panggilan telefon" }[mode] ?? "Temu duga"
    : { in_person: "In person", video: "Video call", phone: "Phone call" }[mode] ?? "Interview");

  if (!session) {
    return (
      <>
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">{t.portal.heading}</h1>
        <p className="mb-6 mt-2 text-zinc-600 dark:text-zinc-400">{t.portal.signInIntro(org.name)}</p>
        <SignInForm lang={lang} orgSlug={org.slug} />
      </>
    );
  }

  const [{ applications, poolSince, candidateId }, poolNotice] = await Promise.all([
    loadPortal(session.orgId, session.email),
    getConsentNotice(session.orgId, lang, "talent_pool"),
  ]);
  return (
    <>
      <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">{t.portal.heading}</h1>
          <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">{t.portal.signedInAs(session.email)} · {org.name}</p>
        </div>
        <form action={signOutPortal}>
          <input type="hidden" name="lang" value={lang} />
          <input type="hidden" name="org_slug" value={org.slug} />
          <button className="text-sm underline">{t.portal.signOut}</button>
        </form>
      </div>

      {applications.length === 0 ? (
        <p className="text-zinc-600 dark:text-zinc-400">{t.portal.none}</p>
      ) : (
        <ul className="space-y-6">
          {applications.map((a) => {
            const label = lang === "ms" ? t.stage[a.stageKind as keyof typeof t.stage] ?? a.stagePublicLabel : a.stagePublicLabel;
            return (
              <li key={a.id} className="rounded-lg border border-zinc-200 p-5 dark:border-zinc-800">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="text-lg font-semibold">
                      <Link href={careersHref(lang, org.slug, `/jobs/${a.jobId}`)} className="hover:underline">{a.jobTitle}</Link>
                    </h2>
                    <p className="text-sm text-zinc-500 dark:text-zinc-400">{t.portal.applied(date(a.submittedAt))}</p>
                  </div>
                  <p className="text-right">
                    <span className="sr-only">{t.portal.status}: </span>
                    <span className={`inline-block rounded-full px-3 py-1 text-sm font-medium ${
                      a.closed ? "bg-zinc-200 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300" : "bg-sky-100 text-sky-900 dark:bg-sky-950 dark:text-sky-200"}`}>
                      {label}
                    </span>
                    <span className="mt-1 block text-xs text-zinc-500 dark:text-zinc-400">{t.portal.updated(date(a.shownSince))}</span>
                  </p>
                </div>

                {a.interviews.length > 0 && (
                  <div className="mt-4 rounded-xl border border-line bg-accent-soft/50 p-4 text-sm">
                    <h3 className="font-semibold text-accent-ink">
                      {lang === "ms" ? "Temu duga akan datang" : "Upcoming interview"}
                    </h3>
                    <ul className="mt-2 space-y-1.5">
                      {a.interviews.map((iv, idx) => (
                        <li key={idx} className="text-ink">
                          <span className="font-medium tabular-nums">{dateTime(iv.scheduledAt)}</span>
                          <span className="text-ink-muted"> · {modeLabel(iv.mode)}{iv.location ? ` · ${iv.location}` : ""}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                <div className="mt-4 grid gap-4 text-sm sm:grid-cols-2">
                  <div>
                    <h3 className="mb-1 font-medium">{t.portal.emailsHeading}</h3>
                    {a.emails.length === 0 ? (
                      <p className="text-zinc-500 dark:text-zinc-400">{t.portal.noEmails}</p>
                    ) : (
                      <ul className="space-y-1">
                        {a.emails.map((e, i) => (
                          <li key={i}>{e.subject} <span className="text-zinc-500 dark:text-zinc-400">· {date(e.sentAt)}</span></li>
                        ))}
                      </ul>
                    )}
                  </div>
                  <div>
                    <h3 className="mb-1 font-medium">{t.portal.resume}</h3>
                    <p className="break-all text-zinc-600 dark:text-zinc-400">{a.resumeName ?? "—"}</p>
                  </div>
                </div>

                {a.closed ? (
                  <p className="mt-4 text-sm text-zinc-500 dark:text-zinc-400">{t.portal.closedNote}</p>
                ) : (
                  <ApplicationActions lang={lang} orgSlug={org.slug} applicationId={a.id} jobTitle={a.jobTitle} />
                )}
              </li>
            );
          })}
        </ul>
      )}
      {candidateId && (
        <TalentPool lang={lang} orgSlug={org.slug} inPool={!!poolSince} sinceLabel={poolSince ? date(poolSince) : null}
          noticeBody={poolNotice?.body ?? null} />
      )}
      <p className="mt-8"><Link href={careersHref(lang, org.slug)} className="underline">{t.portal.viewJobs(org.name)}</Link></p>
    </>
  );
}

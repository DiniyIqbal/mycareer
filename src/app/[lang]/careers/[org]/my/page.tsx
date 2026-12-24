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
    <main>
      <Suspense fallback={<PortalSkeleton />}>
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
  const fmtTime = new Intl.DateTimeFormat(dateLocale(lang), { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: "Asia/Kuala_Lumpur" });
  const date = (iso: string) => fmt.format(new Date(iso));
  const dateTime = (iso: string) => fmtTime.format(new Date(iso));
  const modeLabel = (mode: string) => (lang === "ms"
    ? { in_person: "Bersemuka", video: "Panggilan video", phone: "Panggilan telefon" }[mode] ?? "Temu duga"
    : { in_person: "In person", video: "Video call", phone: "Phone call" }[mode] ?? "Interview");

  if (!session) {
    return (
      <>
        <Band>
          <h1 className={h1}>{t.portal.heading}</h1>
          <p className="mt-2 text-lg">{t.portal.signInIntro(org.name)}</p>
        </Band>
        <div className={body}>
          <div className="rounded-3xl border border-line bg-surface p-5 shadow-card sm:p-7">
            <SignInForm lang={lang} orgSlug={org.slug} />
          </div>
        </div>
      </>
    );
  }

  const [{ applications, poolSince, candidateId }, poolNotice] = await Promise.all([
    loadPortal(session.orgId, session.email),
    getConsentNotice(session.orgId, lang, "talent_pool"),
  ]);
  return (
    <>
      <Band>
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="min-w-0">
            <h1 className={h1}>{t.portal.heading}</h1>
            <p className="mt-2 break-words">{t.portal.signedInAs(session.email)} · {org.name}</p>
          </div>
          <form action={signOutPortal}>
            <input type="hidden" name="lang" value={lang} />
            <input type="hidden" name="org_slug" value={org.slug} />
            <button className="inline-flex min-h-11 cursor-pointer items-center rounded-full border border-band-line px-5 text-sm font-medium transition-colors hover:bg-band-strong outline-offset-2 focus-visible:outline-2 focus-visible:outline-band-ink">{t.portal.signOut}</button>
          </form>
        </div>
      </Band>
      <div className={body}>

      {applications.length === 0 ? (
        <p className="rounded-3xl border border-dashed border-line bg-surface-muted/40 p-8 text-center text-ink-muted">{t.portal.none}</p>
      ) : (
        <ul className="space-y-5">
          {applications.map((a) => {
            const label = lang === "ms" ? t.stage[a.stageKind as keyof typeof t.stage] ?? a.stagePublicLabel : a.stagePublicLabel;
            return (
              <li key={a.id} className="rounded-3xl border border-line bg-surface p-5 shadow-card sm:p-6">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="text-xl font-medium tracking-tight">
                      <Link href={careersHref(lang, org.slug, `/jobs/${a.jobId}`)} className="rounded-sm underline-offset-4 outline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-brand">{a.jobTitle}</Link>
                    </h2>
                    <p className="mt-0.5 text-sm text-ink-muted">{t.portal.applied(date(a.submittedAt))}</p>
                  </div>
                  <p className="text-right">
                    <span className="sr-only">{t.portal.status}: </span>
                    <span className={`inline-block rounded-full px-3 py-1 text-sm font-medium ${
                      a.closed ? "bg-surface-muted text-ink" : "bg-brand-soft text-brand-ink"}`}>
                      {label}
                    </span>
                    <span className="mt-1 block text-xs text-ink-muted">{t.portal.updated(date(a.shownSince))}</span>
                  </p>
                </div>

                {a.interviews.length > 0 && (
                  <div className="mt-4 rounded-2xl bg-accent-soft/60 p-4 text-sm">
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

                {a.questionnaire && (() => {
                  const qn = a.questionnaire;
                  const open = qn.status === "sent" || qn.status === "in_progress";
                  const overdue = open && Date.parse(qn.dueAt) < Date.now();
                  return (
                    <div className={`mt-4 rounded-2xl p-4 text-sm ${open && !overdue ? "border border-brand bg-brand-soft/60" : "bg-surface-muted"}`}>
                      <h3 className="font-semibold text-ink">{t.psy.cardHeading}: {lang === "ms" && qn.nameMs ? qn.nameMs : qn.name}</h3>
                      {qn.status === "submitted" && qn.submittedAt ? (
                        <p className="mt-1 text-ink-muted">{t.psy.submittedOn(date(qn.submittedAt))}</p>
                      ) : overdue ? (
                        <p className="mt-1 text-ink-muted">{t.psy.overdue}</p>
                      ) : (
                        <>
                          <p className="mt-1 text-ink">{t.psy.due(date(qn.dueAt))} <span className="tabular-nums text-ink-muted">{t.psy.progress(qn.answered, qn.total)}</span></p>
                          <Link href={careersHref(lang, org.slug, `/my/questionnaire/${qn.id}`)}
                            className="mt-3 inline-flex min-h-11 items-center rounded-full bg-brand px-5 font-semibold text-white transition-colors hover:bg-brand-strong outline-offset-2 focus-visible:outline-2 focus-visible:outline-brand">
                            {qn.answered > 0 ? t.psy.resume : t.psy.start}<span className="sr-only">: {a.jobTitle}</span>
                          </Link>
                        </>
                      )}
                    </div>
                  );
                })()}

                <div className="mt-5 grid gap-4 border-t border-line pt-4 text-sm sm:grid-cols-2">
                  <div>
                    <h3 className="mb-1 font-medium">{t.portal.emailsHeading}</h3>
                    {a.emails.length === 0 ? (
                      <p className="text-ink-muted">{t.portal.noEmails}</p>
                    ) : (
                      <ul className="space-y-1">
                        {a.emails.map((e, i) => (
                          <li key={i}>{e.subject} <span className="text-ink-muted">· {date(e.sentAt)}</span></li>
                        ))}
                      </ul>
                    )}
                  </div>
                  <div>
                    <h3 className="mb-1 font-medium">{t.portal.resume}</h3>
                    <p className="break-all text-ink-muted">{a.resumeName ?? "—"}</p>
                  </div>
                </div>

                {a.closed ? (
                  <p className="mt-4 text-sm text-ink-muted">{t.portal.closedNote}</p>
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
      <p className="mt-8"><Link href={careersHref(lang, org.slug)} className="inline-flex min-h-11 items-center gap-1.5 rounded-full font-medium text-brand underline-offset-4 outline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-brand dark:text-accent">{t.portal.viewJobs(org.name)} <span aria-hidden>→</span></Link></p>
      </div>
    </>
  );
}

const h1 = "text-[28px] font-medium leading-tight tracking-tight sm:text-4xl";
const body = "mx-auto w-full max-w-2xl px-4 pb-14 pt-8 sm:px-6 sm:pt-10";

/** The teal title band, like the job pages. */
function Band({ children }: { children: React.ReactNode }) {
  return (
    <section className="bg-band text-band-ink">
      <div className="mx-auto w-full max-w-2xl px-4 pb-8 pt-6 sm:px-6 sm:pb-10 sm:pt-10">{children}</div>
    </section>
  );
}

function PortalSkeleton() {
  return (
    <div role="status" aria-busy="true" className="animate-pulse">
      <span className="sr-only">…</span>
      <div className="bg-band"><div className="mx-auto max-w-2xl space-y-3 px-4 pb-10 pt-10 sm:px-6"><div className="h-8 w-56 rounded-full bg-white/25" /><div className="h-4 w-72 max-w-full rounded-full bg-white/25" /></div></div>
      <div className={body}><div className="h-56 rounded-3xl bg-surface-muted" /></div>
    </div>
  );
}

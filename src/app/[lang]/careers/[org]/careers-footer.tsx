import Link from "next/link";
import { careersHref, dict, isLang } from "@/lib/i18n/careers";
import { LanguageSwitch } from "./language-switch";

/** On every careers page: My applications, the PDPA "Your data" link (AP-05) and the language switch. */
export async function CareersFooter({ params }: { params: Promise<{ org: string; lang: string }> }) {
  const { org, lang } = await params;
  if (!isLang(lang)) return <FooterShell />;
  const t = dict(lang);
  const linkClass = "inline-flex min-h-11 items-center rounded-md px-1 outline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-brand";
  return (
    <FooterShell poweredBy={<Link href="/for-employers" className={linkClass}>{t.footer.employers}</Link>} lang={lang}>
      <Link href={careersHref(lang, encodeURIComponent(org), "/my")} className={linkClass}>{t.footer.myApplications}</Link>
      <Link href={careersHref(lang, encodeURIComponent(org), "/privacy")} className={linkClass}>{t.footer.privacy}</Link>
      <LanguageSwitch lang={lang} label={t.footer.switchTo} />
    </FooterShell>
  );
}

export function FooterShell({ children, poweredBy = "MyCareer", lang }: { children?: React.ReactNode; poweredBy?: React.ReactNode; lang?: string }) {
  return (
    <footer lang={lang} className="border-t border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-950">
      <div className="mx-auto flex w-full max-w-5xl flex-wrap items-center justify-between gap-x-5 gap-y-2 px-4 py-4 text-sm text-zinc-600 dark:text-zinc-400">
        <span className="flex flex-wrap items-center gap-x-5 gap-y-2">{children}</span>
        <span>{poweredBy}</span>
      </div>
    </footer>
  );
}

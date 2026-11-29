import Link from "next/link";
import { careersHref, dict, isLang } from "@/lib/i18n/careers";
import { LanguageSwitch } from "./language-switch";

/** On every careers page: language switch and the PDPA "Your data" link (AP-05). */
export async function CareersFooter({ params }: { params: Promise<{ org: string; lang: string }> }) {
  const { org, lang } = await params;
  if (!isLang(lang)) return <FooterShell />;
  const t = dict(lang);
  return (
    <FooterShell poweredBy={t.footer.poweredBy} lang={lang}>
      <Link href={careersHref(lang, encodeURIComponent(org), "/my")} className="underline">{t.footer.myApplications}</Link>
      <Link href={careersHref(lang, encodeURIComponent(org), "/privacy")} className="underline">{t.footer.privacy}</Link>
      <LanguageSwitch lang={lang} label={t.footer.switchTo} />
    </FooterShell>
  );
}

export function FooterShell({ children, poweredBy = "MyCareer", lang }: { children?: React.ReactNode; poweredBy?: string; lang?: string }) {
  return (
    <footer lang={lang} className="border-t border-zinc-200 dark:border-zinc-800">
      <div className="mx-auto flex w-full max-w-3xl flex-wrap items-center justify-between gap-3 px-4 py-6 text-sm text-zinc-600 dark:text-zinc-400">
        <span className="flex flex-wrap items-center gap-4">{children}</span>
        <span>{poweredBy}</span>
      </div>
    </footer>
  );
}

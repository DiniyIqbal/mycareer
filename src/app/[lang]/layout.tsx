import { notFound } from "next/navigation";
import { isLang, LANGS } from "@/lib/i18n/careers";

// Candidate-facing pages in English (/careers/…, rewritten to /en/careers/…)
// and Bahasa Melayu (/ms/careers/…). Known languages are prerendered.
export function generateStaticParams() {
  return LANGS.map((lang) => ({ lang }));
}

export default async function LangLayout({ children, params }: LayoutProps<"/[lang]">) {
  const { lang } = await params;
  if (!isLang(lang)) notFound();
  // The root <html lang> is "en"; this marks Malay pages for screen readers and search engines.
  return <div lang={lang === "ms" ? "ms" : "en"} className="flex min-h-full flex-1 flex-col">{children}</div>;
}

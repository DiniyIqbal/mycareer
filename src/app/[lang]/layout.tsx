import { LANGS } from "@/lib/i18n/careers";

// Candidate-facing pages in English (/careers/…, rewritten to /en/careers/…)
// and Bahasa Melayu (/ms/careers/…). Known languages are prerendered. Each
// page checks the language inside its own <Suspense> (LangScope), because
// reading params here would block instant navigation (Partial Prefetching).
export function generateStaticParams() {
  return LANGS.map((lang) => ({ lang }));
}

export default function LangLayout({ children }: LayoutProps<"/[lang]">) {
  return <div className="flex min-h-full flex-1 flex-col">{children}</div>;
}

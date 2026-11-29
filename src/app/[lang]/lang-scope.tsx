import { notFound } from "next/navigation";
import { isLang } from "@/lib/i18n/careers";

/**
 * Validates the language segment (unknown ones are a 404) and marks the
 * content's language for screen readers and search engines (the root
 * <html lang> is "en"). Render it inside the page's <Suspense>.
 */
export async function LangScope({ params, children }: { params: Promise<{ lang: string }>; children: React.ReactNode }) {
  const { lang } = await params;
  if (!isLang(lang)) notFound();
  return <div lang={lang}>{children}</div>;
}

"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { Lang } from "@/lib/i18n/careers";

/**
 * Same page in the other language. English URLs are /careers/…, Malay ones
 * /ms/careers/…, so switching only adds or removes the /ms prefix.
 */
export function LanguageSwitch({ lang, label }: { lang: Lang; label: string }) {
  const pathname = usePathname();
  const base = pathname.replace(/^\/(ms|en)(?=\/careers)/, "");
  const href = lang === "ms" ? base : `/ms${base}`;
  return (
    <Link href={href} hrefLang={lang === "ms" ? "en" : "ms"} lang={lang === "ms" ? "en" : "ms"}
      className="rounded-full border border-zinc-300 px-3 py-1 font-medium hover:bg-zinc-50 dark:border-zinc-700 dark:hover:bg-zinc-900">
      {label}
    </Link>
  );
}

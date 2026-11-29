"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { switchLangPath, type Lang } from "@/lib/i18n/careers";

/** Same page in the other language (see switchLangPath). */
export function LanguageSwitch({ lang, label }: { lang: Lang; label: string }) {
  const href = switchLangPath(usePathname(), lang);
  return (
    <Link href={href} hrefLang={lang === "ms" ? "en" : "ms"} lang={lang === "ms" ? "en" : "ms"}
      className="rounded-full border border-zinc-300 px-3 py-1 font-medium hover:bg-zinc-50 dark:border-zinc-700 dark:hover:bg-zinc-900">
      {label}
    </Link>
  );
}

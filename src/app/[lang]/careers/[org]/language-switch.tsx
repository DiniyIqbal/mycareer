"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { switchLangPath, type Lang } from "@/lib/i18n/careers";

/** Same page in the other language (see switchLangPath). */
export function LanguageSwitch({ lang, label }: { lang: Lang; label: string }) {
  const href = switchLangPath(usePathname(), lang);
  return (
    <Link href={href} hrefLang={lang === "ms" ? "en" : "ms"} lang={lang === "ms" ? "en" : "ms"}
      className="inline-flex min-h-11 items-center rounded-full border border-band-line px-4 font-medium outline-offset-2 transition-colors hover:bg-band-strong focus-visible:outline-2 focus-visible:outline-band-ink">
      {label}
    </Link>
  );
}

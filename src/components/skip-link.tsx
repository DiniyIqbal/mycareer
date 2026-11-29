/** WCAG 2.4.1: first focusable element; jumps past the header to #content. */
export function SkipLink({ label = "Skip to content" }: { label?: string }) {
  return (
    <a href="#content"
      className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded-md focus:bg-white focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-zinc-900 focus:shadow-lg focus:ring-2 focus:ring-zinc-900 dark:focus:bg-zinc-900 dark:focus:text-zinc-100 dark:focus:ring-zinc-100">
      {label}
    </a>
  );
}

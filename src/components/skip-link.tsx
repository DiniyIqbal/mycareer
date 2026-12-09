/** WCAG 2.4.1: first focusable element; jumps past the header to #content. */
export function SkipLink({ label = "Skip to content" }: { label?: string }) {
  return (
    <a href="#content"
      className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:inline-flex focus:min-h-11 focus:items-center focus:rounded-full focus:border focus:border-line focus:bg-surface focus:px-5 focus:text-sm focus:font-semibold focus:text-ink focus:shadow-pop focus:outline-2 focus:outline-offset-2 focus:outline-accent">
      {label}
    </a>
  );
}

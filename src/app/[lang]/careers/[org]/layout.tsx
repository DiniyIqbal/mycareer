import { Suspense } from "react";
import { CareersFooter, FooterShell } from "./careers-footer";
import { CareersHeader, HeaderShell } from "./careers-header";

/**
 * The applicant interface: its own header, navigation, background and accent
 * colour, separate from the HR app. The org slug and language are URL data,
 * so the header and footer stream behind Suspense (Cache Components).
 */
export default function CareersLayout({ children, params }: LayoutProps<"/[lang]/careers/[org]">) {
  return (
    // Bottom padding = the fixed copyright bar's height, so it never covers content.
    <div className="flex min-h-full flex-1 flex-col bg-canvas pb-[calc(2.75rem+env(safe-area-inset-bottom))] font-sans text-ink">
      <Suspense fallback={<HeaderShell />}>
        <CareersHeader params={params} />
      </Suspense>
      <div id="content" tabIndex={-1} className="flex-1 outline-none">{children}</div>
      <Suspense fallback={<FooterShell />}>
        <CareersFooter params={params} />
      </Suspense>
    </div>
  );
}

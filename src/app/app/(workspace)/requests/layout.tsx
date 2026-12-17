import { SettingsNav } from "../settings/settings-nav";

/** Data requests sit under Settings: same tabs, while the URL stays /app/requests. */
export default function RequestsLayout({ children }: LayoutProps<"/app/requests">) {
  return (
    <div>
      <SettingsNav />
      {children}
    </div>
  );
}
